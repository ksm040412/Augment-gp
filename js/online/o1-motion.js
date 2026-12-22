// O1 only. Clients predict a visual car, never standings, contact impulses, damage or awards.
// All times passed to this API are monotonic milliseconds; network time has its own origin.
import {DT,DEFAULT_CAR} from '../sim/params.js';
import {moveSession} from '../sim/session.js';
import {CONTACT} from '../sim/contact.js';

const MS=DT*1000, MAX_REPLAY=15, MAX_COAST=75;
// Impact smoothing is presentation-only. Never replay an impulse or interpolate through it.
// A small residual *tangent* to separation softens the camera without undoing the server's
// separation along the collision normal. After three 28ms time constants it is under 1cm.
const IMPACT_TAU=28,IMPACT_SKIN=.18;
const PAIR_NEAR=8,PAIR_END=18; // metres between centres, presentation only
const APPROACH_NEAR=12,APPROACH_END=26,APPROACH_MS=220;
const impactOf=c=>Number.isSafeInteger(c?.impactTick)&&c.impactTick>0?c.impactTick:0;
const STOP=Object.freeze({steer:0,throttle:0,brake:0});
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const validRow=c=>typeof c?.id==='string'&&[c.x,c.y,c.heading,c.vx,c.vy].every(Number.isFinite);
const controls=m=>({steer:clamp(Number(m?.steer)||0,-1,1),throttle:clamp(Number(m?.throttle)||0,0,1),brake:clamp(Number(m?.brake)||0,0,1)});
const sorted=a=>[...a].sort((a,b)=>a-b);
const quantile=(a,q)=>a.length?a[Math.ceil(q*a.length)-1]:null;
const mean=a=>a.length?a.reduce((sum,v)=>sum+v,0)/a.length:null;
const push=(a,v,cap)=>{if(a.length===cap)a.shift();a.push(v);};
const running=s=>s?.phase==='RACING'&&s.go===true;
const copyPose=c=>({...c,input:c.input??STOP});
const modeKey=s=>s.phase+'/'+s.seq+'/'+Boolean(s.go);
const cleanOffset=()=>({x:0,y:0,h:0,at:0,tau:65});

// Use the SAME fixed-step car and wall code as an authoritative session; take the track
// projection from that routine. No settleSession: lap, recovery and collisions are authoritative.
function predict(anchor,steps,pending,anchorLocal,track,alpha=0,renderAt=Infinity){
  const row=anchor.self,car=copyPose(row);
  if(!running(anchor)||row.done||!steps&&!alpha)return {pose:car,display:car};
  const session={track,car,tick:anchor.tick,s:0,index:row.idx??-1,surface:row.surface??'asphalt',
    wallContact:Infinity,lastSeq:row.ack??0};
  const params=anchor.params;
  let held=controls(row.input),launched=Boolean(row.launched),down=held.throttle>0||row.awaitRelease,i=0;
  const complete=p=>{p.speed=Math.hypot(p.vx,p.vy);p.input=held;p.launched=launched;return p;};
  let tickPose;
  for(let n=1;n<=steps+Number(alpha>0);n++){
    if(n>steps)tickPose=complete({...car});
    let press=false;
    // The fractional endpoint is display-only. It may use inputs already observed at
    // this render instant, but never our later inputs or the next server state.
    const inputCutoff=n>steps?renderAt:anchorLocal+n*MS;
    while(i<pending.length && pending[i].at<=inputCutoff+1e-6){
      const input=pending[i++];
      if(input.fenced)continue; // retained in sequence ledger; only the server consumes it
      if(!launched&&input.go&&!down&&input.throttle>0&&input.brake===0)press=true;
      held=input;down=held.throttle>0;
    }
    if(press&&!held.brake)launched=true;
    const applied=launched?held:{steer:held.steer,throttle:0,brake:0};
    // A sampled tap can begin and finish in the same tick; launch still gets one throttle tick.
    const frame={...applied,kind:'set',throttle:press&&launched&&!held.throttle?1:applied.throttle};
    moveSession(session,frame,params);
    const p=session.pending.p;
    session.index=p.index;session.s=p.s;session.surface=Math.abs(p.lateral)<=p.halfWidth?'asphalt':'grass';
  }
  const end=complete(car);
  if(!tickPose)return {pose:end,display:end};
  // Same linear / shortest-angle pose interpolation as the single-player render.
  // Integer pose stays exact for ACK, correction and trace metrics.
  return {pose:tickPose,display:blendVisualPose(tickPose,end,alpha)};
}

function blendVisualPose(a,b,t){
  const lerp=(p,q)=>p+(q-p)*t;
  return {...a,x:lerp(a.x,b.x),y:lerp(a.y,b.y),heading:a.heading+angle(a.heading,b.heading)*t,
    vx:lerp(a.vx,b.vx),vy:lerp(a.vy,b.vy),speed:lerp(a.speed,b.speed),steer:lerp(a.steer,b.steer)};
}

function remotePose(a,b,t){
  return !b||b.recoveries!==a.recoveries||impactOf(b)!==impactOf(a)?copyPose(a):blendVisualPose(a,b,t);
}

// A delayed remote car and a predicted local car are normally shown on different clocks.
// At close quarters this can place the opponent *behind* its actual bumper by a car length.
// After a real paired impact, present the observed relative pose in one rigid frame. This
// does not perform a local overlap test, move a physics car or synthesize an impulse. Fade
// back to normal world-space interpolation as the pair opens; once apart, disarm until
// another server-confirmed contact. No effect on an ordinary close pass.
function nearPairPose(own,peer,self,weight){
  const dh=angle(own.heading,self.heading),co=Math.cos(dh),si=Math.sin(dh);
  const dx=peer.x-own.x,dy=peer.y-own.y;
  return {...peer,x:peer.x+weight*(self.x+co*dx-si*dy-peer.x),
    y:peer.y+weight*(self.y+si*dx+co*dy-peer.y),heading:peer.heading+weight*dh};
}

// Presentation only: find the first time two fixed-heading render footprints would
// overlap if their *observed* relative velocity persisted. Do not compute a contact
// normal, change a velocity, predict damage or feed this position into the race.
function approachTime(own,peer,seconds){
  const a=own.heading,b=peer.heading,ac=Math.cos(a),as=Math.sin(a),bc=Math.cos(b),bs=Math.sin(b);
  const x=peer.x-own.x,y=peer.y-own.y,vx=peer.vx-own.vx,vy=peer.vy-own.vy;
  let enter=0,leave=seconds;
  for(let i=0;i<4;i++){
    const nx=i===0?ac:i===1?-as:i===2?bc:-bs,ny=i===0?as:i===1?ac:i===2?bs:bc;
    const gap=x*nx+y*ny,rate=vx*nx+vy*ny;
    const support=(CONTACT.length*(Math.abs(ac*nx+as*ny)+Math.abs(bc*nx+bs*ny))+
      CONTACT.width*(Math.abs(-as*nx+ac*ny)+Math.abs(-bs*nx+bc*ny)))*.5;
    if(Math.abs(rate)<1e-6){if(Math.abs(gap)>=support)return seconds;continue;}
    const first=(-support-gap)/rate,last=(support-gap)/rate;
    enter=Math.max(enter,Math.min(first,last));leave=Math.min(leave,Math.max(first,last));
    if(enter>=leave)return seconds;
  }
  // A reported shallow overlap that is already opening must not pin the rival.
  return enter===0&&x*vx+y*vy>0?seconds:enter;
}
const smooth=x=>x*x*(3-2*x);
function approachPose(own,peer,self,age,buffered){
  const range=dist(own,peer),u=clamp((APPROACH_END-range)/(APPROACH_END-APPROACH_NEAR),0,1);
  if(u===0||!own.launched||!peer.launched||own.done||peer.done||own.spinning||peer.spinning)return buffered;
  const span=clamp(age,0,APPROACH_MS)/1000;
  const t=approachTime(own,peer,span),weight=smooth(u);
  const dx=peer.x-own.x+(peer.vx-own.vx)*t,dy=peer.y-own.y+(peer.vy-own.vy)*t;
  const dh=angle(own.heading,self.heading),co=Math.cos(dh),si=Math.sin(dh);
  return {...buffered,x:buffered.x+weight*(self.x+co*dx-si*dy-buffered.x),
    y:buffered.y+weight*(self.y+si*dx+co*dy-buffered.y),heading:buffered.heading+weight*angle(buffered.heading,peer.heading+dh)};
}

export function createO1Motion({track,selfId,now=()=>performance.now()}){
  if(!track||typeof selfId!=='string')throw new TypeError('track and selfId required');
  let anchor=null,blocked=null,lastSeq=-1,offset=cleanOffset(),history=[],pending=[],trace=new Map();
  let clockSamples=[],rtts=[],arrivalNoise=0,cursor=-Infinity,starved=false,underruns=0,resets=0;
  let errors=[],maxCorrection=0,totalCorrections=0,correctionsOver10cm=0,lastCorrectionM=null,frames=[],lastFrame=null,overflow=0,sameTickSamples=0;
  let firstInput=null,responseMs=null,pair=null;
  let impactRebases=0,impactMaxCorrectionM=0,impactResidualM=0,fencedInputs=0;
  const clock=()=>clockSamples.length?clockSamples.reduce((a,b)=>a.rtt<b.rtt?a:b).offset:null;
  function anchorTime(s){return s.serverNow-(clock()??(s.serverNow-s.arrival));}
  function projectAt(s,t){
    if(!s)return null;
    const time=anchorTime(s);
    const elapsed=clamp((t-time)/MS,0,MAX_REPLAY);
    const steps=Math.min(MAX_REPLAY,Math.floor(elapsed+1e-6)),alpha=Math.max(0,elapsed-steps);
    return {...predict(s,steps,pending,time,track,alpha,t),tick:s.tick+(running(s)?steps:0)};
  }
  function offsetPose(p,t){
    const f=Math.exp(-Math.max(0,t-offset.at)/offset.tau);
    return {...p,x:p.x+offset.x*f,y:p.y+offset.y*f,heading:p.heading+offset.h*f};
  }
  function clearMotion(){
    pending=[];history=[];trace.clear();offset=cleanOffset();starved=false;cursor=-Infinity;arrivalNoise=0;
    firstInput=null;pair=null;
  }
  function snapshot(m,t=now()){
    if(!Number.isFinite(t)||!Number.isFinite(m?.serverNow)||!Number.isSafeInteger(m.tick)||!Array.isArray(m.cars)||
      !m.cars.every(validRow))return false;
    const self=m.cars.find(c=>c.id===selfId);if(!self)return false;
    if(anchor&&(m.tick<anchor.tick||m.serverNow<anchor.serverNow))return false;
    const next={...m,arrival:t,self,params:self.params?{...DEFAULT_CAR,...self.params}:DEFAULT_CAR};
    // A late RACING sample cannot undo an explicitly observed freeze.
    if(blocked&&blocked!==m.phase)return false;
    const changed=!anchor||anchor.phase!==m.phase||anchor.seq!==m.seq||blocked!==null;
    // During running physics one tick has exactly one canonical pose; a duplicate delivery
    // (e.g. an immediate status + scheduled snapshot) is not a second reconciliation.
    if(!changed&&running(anchor)&&running(next)&&m.tick===anchor.tick)return false;
    const old=anchor,impact=!changed&&running(next)&&impactOf(self)>impactOf(old?.self);
    const oldProjected=!changed&&running(anchor)&&running(next)?projectAt(anchor,t):null;
    let prior=oldProjected?offsetPose(oldProjected.display,t):null;
    const tickRef=trace.get(m.tick);
    if(!changed&&running(next)&&tickRef){
      push(errors,dist(tickRef,self),4096);sameTickSamples++;
    }
    if(changed)clearMotion();
    if(old && modeKey(old)!==modeKey(next))history=[];
    anchor=next;blocked=null;
    if(!running(next)||changed){offset=cleanOffset();prior=null;}
    pending=pending.filter(e=>e.seq>(self.ack??-1));
    const partner=m.cars.find(c=>c.id!==selfId);
    if(partner&&running(next)){
      const hit=impactOf(self),same=hit>0&&hit===impactOf(partner);
      // On reconnect the first state is an absolute baseline, not a second impulse.
      if(same&&(impact||(changed&&m.tick-hit<=60)))pair={id:partner.id,recoveries:self.recoveries,otherRecoveries:partner.recoveries};
      if(!same||pair&&(pair.recoveries!==self.recoveries||pair.otherRecoveries!==partner.recoveries||
        dist(self,partner)>=PAIR_END)||self.done||partner.done)pair=null;
    }else pair=null;
    if(impact){
      impactRebases++;trace.clear();
      // Do not render a pre-contact rival beside a locally rebased post-contact car.
      // Advance the presentation cursor just to this authoritative paired sample; never rewind it.
      cursor=Math.max(cursor,m.serverNow);
      // ACK, not local time, is the durable input fence. An unACKed control demonstrably
      // sampled before impact stays pending for server acknowledgement but cannot be replayed
      // into this new visual trajectory. The half-RTT uncertainty is intentional: do not
      // discard a real post-impact counter-steer merely because this snapshot arrived late.
      if(clockSamples.length){
        const halfRtt=Math.min(...clockSamples.map(p=>p.rtt))*.5;
        const earliest=anchorTime(next)-(m.tick-impactOf(self))*MS-halfRtt;
        for(const p of pending)if(!p.fenced&&p.at<earliest){p.fenced=true;fencedInputs++;}
      }
    }
    if(prior){
      const projected=projectAt(anchor,t),corrected=projected.display,correction=dist(oldProjected.pose,projected.pose);
      maxCorrection=Math.max(maxCorrection,correction);totalCorrections++;
      lastCorrectionM=correction;if(correction>.10)correctionsOver10cm++;
      if(impact)impactMaxCorrectionM=Math.max(impactMaxCorrectionM,correction);
      if(old.self.recoveries!==self.recoveries||correction>5||Math.abs(angle(corrected.heading,prior.heading))>0.65){
        offset=cleanOffset();resets++;trace.clear();if(impact)impactResidualM=0;
      }else if(impact){
        // O1-c has exactly two human cars. Use their canonical separation direction, not an
        // independently computed local collision. No radial leftover, no pre-spin heading blend.
        const peer=m.cars.find(c=>c.id!==selfId&&impactOf(c)===impactOf(self));
        const nx=peer?self.x-peer.x:0,ny=peer?self.y-peer.y:0,len=Math.hypot(nx,ny);
        const dx=prior.x-corrected.x,dy=prior.y-corrected.y;
        const tangent=len>1e-6?clamp((-ny*dx+nx*dy)/len,-IMPACT_SKIN,IMPACT_SKIN):0;
        offset={x:len?-ny*tangent/len:0,y:len?nx*tangent/len:0,h:0,at:t,tau:IMPACT_TAU};
        impactResidualM=Math.abs(tangent);
      }else offset={x:prior.x-corrected.x,y:prior.y-corrected.y,h:angle(corrected.heading,prior.heading),at:t,
        tau:impactOf(self)&&m.tick-impactOf(self)<9?IMPACT_TAU:65};
    }
    if(!changed && old && t>=old.arrival){
      const variation=Math.abs((t-old.arrival)-(m.serverNow-old.serverNow));
      arrivalNoise+=0.15*(Math.min(variation,150)-arrivalNoise);
    }
    push(history,next,32);
    lastSeq=Math.max(lastSeq,self.ack??-1);
    for(const k of trace.keys())if(k<=m.tick)trace.delete(k);
    return true;
  }
  function input(cmd,t=now()){
    if(!anchor||blocked||anchor.phase!=='RACING'||!Number.isSafeInteger(cmd?.seq)||cmd.seq<=lastSeq||!Number.isFinite(t))return false;
    lastSeq=cmd.seq;
    if(pending.length>=128){pending.shift();overflow++;}
    const c=controls(cmd);
    pending.push({...c,seq:cmd.seq,at:t,go:anchor.go===true});
    if(c.throttle>0&&anchor.go&&!firstInput&&responseMs===null)firstInput={t,x:anchor.self.x,y:anchor.self.y};
    return true;
  }
  function pong(sent,received,serverNow){
    if(![sent,received,serverNow].every(Number.isFinite)||received<sent||received-sent>5000)return false;
    const rtt=received-sent;
    push(clockSamples,{rtt,offset:serverNow-(sent+received)/2},16);push(rtts,rtt,256);
    return true;
  }
  function frame(t=now()){
    if(lastFrame!==null&&t>lastFrame)push(frames,t-lastFrame,256);
    lastFrame=t;
    if(!anchor)return {self:null,others:[],phase:blocked??'LOBBY',tick:0};
    const dynamic=running(anchor)&&!blocked;
    const pred=dynamic?projectAt(anchor,t):{pose:copyPose(anchor.self),tick:anchor.tick};
    if(dynamic&&!trace.has(pred.tick)){trace.set(pred.tick,pred.pose);if(trace.size>64)trace.delete(trace.keys().next().value);}
    const self=dynamic?offsetPose(pred.display,t):pred.pose;
    if(firstInput&&t>=firstInput.t&&dist(firstInput,self)>0.0001){responseMs=t-firstInput.t;firstInput=null;}
    let others;
    if(!dynamic||!history.length)others=anchor.cars.filter(c=>c.id!==selfId).map(copyPose);
    else{
      const localToServer=clock()??(anchor.serverNow-anchor.arrival);
      const oneWay=clockSamples.length?Math.min(...clockSamples.map(s=>s.rtt))/2:0;
      const delay=oneWay+60+Math.min(75,2*arrivalNoise);
      cursor=Math.max(cursor,t+localToServer-delay); // never reverse presentation time after a jitter spike
      let a=history[0],b=null;
      for(const s of history){if(s.serverNow<=cursor)a=s;else{b=s;break;}}
      const dt=Math.max(0,cursor-a.serverNow);
      const drought=!b&&dt>MAX_COAST;
      if(drought&&!starved)underruns++;
      starved=drought;
      const sample=c=>{
        if(b)return remotePose(c,b.cars.find(x=>x.id===c.id),clamp(dt/Math.max(1,b.serverNow-a.serverNow),0,1));
        const secs=c.done?0:Math.min(dt,MAX_COAST)/1000;
        return {...c,x:c.x+c.vx*secs,y:c.y+c.vy*secs,heading:c.heading+(c.yaw??0)*secs};
      };
      const sampledOwn=sample(a.self);
      others=a.cars.filter(c=>c.id!==selfId).map(c=>{
        const peer=sample(c);
        if(!pair||c.id!==pair.id||!impactOf(c)||impactOf(c)!==impactOf(sampledOwn)||
          c.recoveries!==pair.otherRecoveries||sampledOwn.recoveries!==pair.recoveries){
          const latestPeer=anchor.cars.length===2?anchor.cars.find(r=>r.id===peer.id):null;
          if(!latestPeer||!Number.isSafeInteger(a.self.impactTick)||!Number.isSafeInteger(c.impactTick)||
            impactOf(sampledOwn)!==impactOf(anchor.self)||impactOf(c)!==impactOf(latestPeer)||
            a.self.recoveries!==anchor.self.recoveries||peer.recoveries!==latestPeer.recoveries||
            b&&(impactOf(b.self)!==impactOf(a.self)||b.self.recoveries!==a.self.recoveries))return peer;
          // If the buffer ran dry, sweep from the last *observed* pair, not from peers
          // that have already coasted through each other in the ordinary far-view path.
          return approachPose(b?sampledOwn:a.self,b?peer:c,self,t+localToServer-(b?Math.max(cursor,a.serverNow):a.serverNow),peer);
        }
        const range=dist(sampledOwn,peer),u=clamp((PAIR_END-range)/(PAIR_END-PAIR_NEAR),0,1);
        return u>0?nearPairPose(sampledOwn,peer,self,u*u*(3-2*u)):peer;
      });
    }
    return {self,others,phase:blocked??anchor.phase,tick:pred.tick};
  }
  function freeze(phase){blocked=phase??'PAUSED';clearMotion();}
  function reset(){
    anchor=null;blocked=null;lastSeq=-1;clearMotion();clockSamples=[];rtts=[];errors=[];frames=[];
    lastFrame=null;responseMs=lastCorrectionM=null;correctionsOver10cm=0;impactRebases=impactMaxCorrectionM=impactResidualM=fencedInputs=0;maxCorrection=totalCorrections=underruns=resets=overflow=sameTickSamples=0;
  }
  function metrics(){
    const er=sorted(errors),rs=sorted(rtts),f=mean(frames);
    return {errorMeanM:mean(er),errorP95M:quantile(er,0.95),errorSamples:sameTickSamples,maxCorrectionM:maxCorrection,
      corrections:totalCorrections,correctionsOver10cm,lastCorrectionM,impactRebases,impactMaxCorrectionM,impactResidualM,fencedInputs,interpolationStops:underruns,hardResets:resets,meanRttMs:mean(rs),p95RttMs:quantile(rs,0.95),
      fps:f?1000/f:null,firstThrottleFrameMs:responseMs,pending:pending.length,droppedInputs:overflow};
  }
  return {snapshot,input,pong,frame,freeze,reset,metrics};
}
