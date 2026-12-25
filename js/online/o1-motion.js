// O1 only. Clients predict a visual car, never standings, contact impulses, damage or awards.
// All times passed to this API are monotonic milliseconds; network time has its own origin.
import {DT,DEFAULT_CAR} from '../sim/params.js';
import {moveSession} from '../sim/session.js';
import {CONTACT,overlapAxes} from '../sim/contact.js';
import {planParams} from './o1-drive-plan.js';

const MS=DT*1000;
// 소식이 늦을 때 내 차를 앞으로 계산하는 순번 수와, 상대를 마지막 속도로 더 보내는 시간(ms). 이보다 오래 끊기면 세워 둔다. (제안, tools/online-o0/o1m-rough.mjs)
const MAX_REPLAY=40,MAX_COAST=250;
// 상대를 얼마나 과거로 보여 줄지의 여유(ms). 도착 흔들림(noise)이 CALM 이하인 좋은 통신에서는 전과 같고, 넘은 만큼만 더 늘린다. (제안)
const MARGIN=60,MARGIN_MAX=240,CALM=25;
const marginOf=noise=>MARGIN+Math.min(MARGIN_MAX,2*noise+2*Math.max(0,noise-CALM));
// Impact smoothing is presentation-only. Never replay an impulse.
// 충돌은 서버만 정하므로 화면은 왕복 시간만큼 앞으로 더 나가 있다가 되돌아온다(뒤에서 세게 받으면 1~2.5m).
// 한 장에 되돌리지 않고 IMPACT_TAU로 풀어 준다. 부딪힌 상대는 화면 속 내 차를 기준으로 그려서 겹치지 않는다. (제안)
const IMPACT_TAU=70;
// 보여 주는 시각은 갑자기 멈추거나 건너뛰지 않고 이 비율 안에서만 빨라지거나 느려진다. 크게 어긋나면 바로 맞춘다. (제안)
// 상대 차가 한 장에 HOP_M보다 크게 건너뛰면 그 차이를 HOP_TAU 동안 풀어 준다. HOP_MAX_M보다 크면 풀지 않고 바로 그 자리에 그린다.
// 상대의 복구는 복구 횟수로 따로 안다. 내가 복구한 순간에는 둘레 차의 기준이 바뀌므로 HOP_MAX_OWN_M까지만 푼다. SKIP_M보다 큰 튐은 진단용으로 센다. (제안)
const HOP_M=.12,HOP_TAU=90,HOP_MAX_M=12,HOP_MAX_OWN_M=6,SKIP_M=.3;
const SLEW=.06,CLOCK_SLEW=.02,SNAP_MS=250;
const PAIR_NEAR=8,PAIR_END=18; // metres between centres, presentation only
const APPROACH_NEAR=12,APPROACH_END=45,APPROACH_MS=350;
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
  if(!running(anchor)||!steps&&!alpha)return {pose:car,display:car};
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
    // 서버와 같은 순서: 이 계산을 시작할 때의 번호와 속도로 증강 수치를 고른다.
    moveSession(session,frame,row.plan?planParams(row.plan,anchor.tick+n,Math.hypot(car.vx,car.vy)):params);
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
  return !b||b.recoveries!==a.recoveries?copyPose(a):blendVisualPose(a,b,t);
}

// A delayed remote car and a predicted local car are normally shown on different clocks.
// At close quarters this can place the opponent *behind* its actual bumper by a car length.
// After a real paired impact, present the observed relative pose in one rigid frame. This
// does not perform a local overlap test, move a physics car or synthesize an impulse. Fade
// back to normal world-space interpolation as the pair opens; once apart, disarm until
// another server-confirmed contact. No effect on an ordinary close pass.
function nearPairPose(own,peer,self,weight,base){
  const dh=angle(own.heading,self.heading),co=Math.cos(dh),si=Math.sin(dh);
  const dx=peer.x-own.x,dy=peer.y-own.y;
  return {...base,x:base.x+weight*(self.x+co*dx-si*dy-base.x),
    y:base.y+weight*(self.y+si*dx+co*dy-base.y),heading:base.heading+weight*angle(base.heading,peer.heading+dh)};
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
// 그린 두 차가 겹친 깊이(m). 그림을 고르는 데만 쓴다.
const box=c=>{const fx=Math.cos(c.heading),fy=Math.sin(c.heading);return {x:c.x,y:c.y,fx,fy,rx:-fy,ry:fx};};
function drawnOverlap(a,b){
  if(dist(a,b)>=Math.hypot(CONTACT.length,CONTACT.width))return 0;
  const axes=overlapAxes(box(a),box(b));return axes?Math.min(...axes.map(k=>k.depth)):0;
}
function approachPose(own,peer,self,age,buffered){
  const range=dist(own,peer),u=clamp((APPROACH_END-range)/(APPROACH_END-APPROACH_NEAR),0,1);
  if(u===0||!own.launched||!peer.launched)return buffered;
  const span=clamp(age,0,APPROACH_MS)/1000;
  const t=own.done||peer.done?span:approachTime(own,peer,span),weight=smooth(u);
  const dx=peer.x-own.x+(peer.vx-own.vx)*t,dy=peer.y-own.y+(peer.vy-own.vy)*t;
  // 내 차가 도는 동안 둘레 차까지 함께 돌리지 않는다.
  const dh=own.spinning||self.spinning?0:angle(own.heading,self.heading),co=Math.cos(dh),si=Math.sin(dh);
  return {...buffered,x:buffered.x+weight*(self.x+co*dx-si*dy-buffered.x),
    y:buffered.y+weight*(self.y+si*dx+co*dy-buffered.y),heading:buffered.heading+weight*angle(buffered.heading,peer.heading+dh)};
}

export function createO1Motion({track,selfId,now=()=>performance.now()}){
  if(!track||typeof selfId!=='string')throw new TypeError('track and selfId required');
  let anchor=null,blocked=null,lastSeq=-1,offset=cleanOffset(),history=[],pending=[],trace=new Map();
  let clockSamples=[],rtts=[],arrivalNoise=0,cursor=-Infinity,starved=false,underruns=0,resets=0;
  let errors=[],maxCorrection=0,totalCorrections=0,correctionsOver10cm=0,lastCorrectionM=null,frames=[],lastFrame=null,overflow=0,sameTickSamples=0;
  let firstInput=null,responseMs=null,shownAt=null,tuned=null,tunedAt=null;
  let skips=0,maxSkip=0;
  const drawn=new Map(); // 상대 차 → 직전에 그린 모습 (튐 세기)
  const shown=new Map(); // 상대 차 → 직전 목표 자리와 아직 풀지 않은 차이
  const pairs=new Map(); // 부딪힌 상대 → {hit, floor, recoveries, otherRecoveries}
  let impactRebases=0,impactMaxCorrectionM=0,impactResidualM=0,fencedInputs=0;
  const measured=()=>clockSamples.length?clockSamples.reduce((a,b)=>a.rtt<b.rtt?a:b).offset:null;
  const clock=()=>tuned;
  // 더 좋은 왕복 측정이 들어와도 달리는 중에는 시계를 조금씩만 옮긴다. 10ms만 건너뛰어도 고속에서는 0.8m가 튄다.
  function tune(t){
    const want=measured();
    if(want===null||tuned===null||tunedAt===null||!running(anchor)||Math.abs(want-tuned)>SNAP_MS)tuned=want;
    else{const most=CLOCK_SLEW*Math.max(0,t-tunedAt);tuned+=clamp(want-tuned,-most,most);}
    tunedAt=tunedAt===null?t:Math.max(t,tunedAt);
  }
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
    pending=[];history=[];trace.clear();offset=cleanOffset();starved=false;cursor=-Infinity;shownAt=null;arrivalNoise=0;
    firstInput=null;pairs.clear();shown.clear();drawn.clear();
  }
  function ease(c,t,self){
    const p=shown.get(c.id),dt=p?t-p.t:0;let x=0,y=0;
    if(p&&dt>=0&&dt<200&&p.c.recoveries===c.recoveries){
      const f=Math.exp(-dt/HOP_TAU);x=p.x*f;y=p.y*f;
      const jx=c.x-p.c.x-(c.vx+p.c.vx)*dt/2000,jy=c.y-p.c.y-(c.vy+p.c.vy)*dt/2000,jump=Math.hypot(jx,jy);
      // 자료가 끊겨 세워 둔 차는 속도만큼 밀지 않는다. 끊김 동안 앞으로 나가는 거리는 MAX_COAST까지다.
      if(!starved&&jump>HOP_M&&jump<(p.own===self.recoveries?HOP_MAX_M:HOP_MAX_OWN_M)){x-=jx;y-=jy;}
    }
    let out=x||y?{...c,x:c.x+x,y:c.y+y}:c;
    // 부드럽게 푸느라 내 차와 겹쳐 보이게 되면 풀지 않고 바로 제자리에 그린다.
    if(out!==c&&!c.done&&!self.done&&drawnOverlap(self,out)>drawnOverlap(self,c)+.02){x=y=0;out=c;}
    shown.set(c.id,{c,t,x,y,own:self.recoveries});return out;
  }
  // 그린 상대 차가 자기 속도로 설명되지 않게 한 장에 SKIP_M 넘게 움직인 횟수. 재기만 하고 그림은 바꾸지 않는다.
  function countSkip(c,t){
    const p=drawn.get(c.id),dt=p?t-p.t:0;
    if(p&&dt>0&&dt<200&&p.c.recoveries===c.recoveries){
      const d=Math.hypot(c.x-p.c.x-(c.vx+p.c.vx)*dt/2000,c.y-p.c.y-(c.vy+p.c.vy)*dt/2000);
      if(d>SKIP_M)skips++;maxSkip=Math.max(maxSkip,d);
    }
    drawn.set(c.id,{c,t});return c;
  }
  function snapshot(m,t=now()){
    if(!Number.isFinite(t)||!Number.isFinite(m?.serverNow)||!Number.isSafeInteger(m.tick)||!Array.isArray(m.cars)||
      !m.cars.every(validRow))return false;
    const self=m.cars.find(c=>c.id===selfId);if(!self)return false;
    if(anchor&&(m.tick<anchor.tick||m.serverNow<anchor.serverNow))return false;
    const next={...m,arrival:t,self,params:self.params?{...DEFAULT_CAR,...self.params}:DEFAULT_CAR};
    tune(t);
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
    for(const c of m.cars){
      if(c.id===selfId)continue;
      const hit=impactOf(self),near=dist(self,c)<PAIR_END;let p=pairs.get(c.id);
      // On reconnect the first state is an absolute baseline, not a second impulse.
      // Show the rival no earlier than this authoritative post-contact sample; every other car keeps its own time.
      if(running(next)&&near&&hit>0&&hit===impactOf(c)&&(impact||(changed&&m.tick-hit<=60)))
        pairs.set(c.id,p={hit:p?.hit??hit,floor:m.serverNow,recoveries:self.recoveries,otherRecoveries:c.recoveries});
      if(p&&(!running(next)||!near||self.done||c.done||p.recoveries!==self.recoveries||p.otherRecoveries!==c.recoveries))pairs.delete(c.id);
    }
    if(impact){
      impactRebases++;trace.clear();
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
      }else offset={x:prior.x-corrected.x,y:prior.y-corrected.y,h:angle(corrected.heading,prior.heading),at:t,
        tau:impactOf(self)&&m.tick-impactOf(self)<9?IMPACT_TAU:65};
      if(impact)impactResidualM=Math.hypot(offset.x,offset.y);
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
    push(clockSamples,{rtt,offset:serverNow-(sent+received)/2},16);push(rtts,rtt,256);tune(received);
    return true;
  }
  function frame(t=now()){
    if(lastFrame!==null&&t>lastFrame)push(frames,t-lastFrame,256);
    lastFrame=t;
    if(!anchor)return {self:null,others:[],phase:blocked??'LOBBY',tick:0};
    tune(t);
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
      const delay=oneWay+marginOf(arrivalNoise);
      const serverT=t+localToServer,want=serverT-delay,passed=shownAt===null?0:Math.max(0,t-shownAt);
      const behind=want-cursor-passed;
      // never reverse presentation time after a jitter spike, and never stall it for a frame either
      cursor=!Number.isFinite(cursor)||Math.abs(behind)>SNAP_MS?Math.max(cursor,want):cursor+passed+clamp(behind,-SLEW*passed,SLEW*passed);
      shownAt=t;
      const at=when=>{let a=history[0],b=null;for(const s of history){if(s.serverNow<=when)a=s;else{b=s;break;}}return {a,b,dt:Math.max(0,when-a.serverNow)};};
      const main=at(cursor),drought=!main.b&&main.dt>MAX_COAST;
      if(drought&&!starved)underruns++;
      starved=drought;
      const sample=(c,{a,b,dt})=>{
        if(b)return remotePose(c,b.cars.find(x=>x.id===c.id),clamp(dt/Math.max(1,b.serverNow-a.serverNow),0,1));
        const secs=Math.min(dt,MAX_COAST)/1000;
        return {...c,x:c.x+c.vx*secs,y:c.y+c.vy*secs,heading:c.heading+(c.yaw??0)*secs};
      };
      others=anchor.cars.filter(c=>c.id!==selfId).map(latest=>{
        const pair=pairs.get(latest.id),view=pair&&pair.floor>cursor?at(pair.floor):main,{a,b}=view;
        const row=a.cars.find(c=>c.id===latest.id)??latest,peer=sample(row,view),own=sample(a.self,view);
        if(row.recoveries!==latest.recoveries||a.self.recoveries!==anchor.self.recoveries)return peer;
        // If the buffer ran dry, sweep from the last *observed* pair, not from peers
        // that have already coasted through each other in the ordinary far-view path.
        // 보여 주는 시각과 최신 스냅샷 사이에 충돌이 있었으면 충돌 뒤의 최신 자료에서 이어 간다.
        const old=impactOf(a.self)!==impactOf(anchor.self)||impactOf(row)!==impactOf(latest);
        const base=old?approachPose(anchor.self,latest,self,serverT-anchor.serverNow,peer):
          approachPose(b?own:a.self,b?peer:row,self,serverT-(b?Math.max(cursor,a.serverNow):a.serverNow),peer);
        if(!pair||a.tick<pair.hit)return base;
        const range=dist(own,peer),u=clamp((PAIR_END-range)/(PAIR_END-PAIR_NEAR),0,1);
        return u>0?nearPairPose(own,peer,self,smooth(u),base):base;
      }).map(c=>countSkip(ease(c,t,self),t));
    }
    return {self,others,phase:blocked??anchor.phase,tick:pred.tick};
  }
  function freeze(phase){blocked=phase??'PAUSED';clearMotion();}
  function reset(){
    anchor=null;blocked=null;lastSeq=-1;clearMotion();clockSamples=[];tuned=tunedAt=null;rtts=[];errors=[];frames=[];
    lastFrame=null;responseMs=lastCorrectionM=null;correctionsOver10cm=0;impactRebases=impactMaxCorrectionM=impactResidualM=fencedInputs=0;skips=maxSkip=maxCorrection=totalCorrections=underruns=resets=overflow=sameTickSamples=0;
  }
  function metrics(){
    const er=sorted(errors),rs=sorted(rtts),f=mean(frames);
    return {errorMeanM:mean(er),errorP95M:quantile(er,0.95),errorSamples:sameTickSamples,maxCorrectionM:maxCorrection,
      corrections:totalCorrections,correctionsOver10cm,lastCorrectionM,impactRebases,impactMaxCorrectionM,impactResidualM,fencedInputs,interpolationStops:underruns,rivalSkips:skips,rivalMaxSkipM:maxSkip,hardResets:resets,meanRttMs:mean(rs),p95RttMs:quantile(rs,0.95),
      fps:f?1000/f:null,firstThrottleFrameMs:responseMs,pending:pending.length,droppedInputs:overflow};
  }
  return {snapshot,input,pong,frame,freeze,reset,metrics};
}
