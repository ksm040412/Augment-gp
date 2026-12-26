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
const IMPACT_TAU=75;
// 상대 차의 목표 자리가 스냅샷마다 조금씩 어긋나면, 그 차이를 그린 자리에 남겨 두었다가 속도까지 이어지게 풀어 준다. 작은 어긋남도 버리지 않는다. (제안, tools/online-o0/o1m-jolt.mjs)
// EASE: 되돌리는 빠르기(1/초). 부딪힌 상대는 EASE_HIT로 더 빨리 맞춘다. 방향은 EASE_TURN, 스핀 중에는 EASE_SPIN이고 스핀 자체는 늦추지 않는다.
// 한 번에 BIG_FROM~BIG_TO m보다 크게 어긋나면(통신이 막혔다 풀린 때) 처음부터 빨리 되돌린다. HOP_MAX_M보다 크면 풀지 않고 바로 그 자리에 그린다.
// 상대의 복구는 복구 횟수로 따로 안다. 내가 복구한 순간에는 둘레 차의 기준이 바뀌므로 HOP_MAX_OWN_M까지만 푼다.
const EASE=13,EASE_HIT=25,EASE_TURN=20,EASE_SPIN=40,BIG_FROM=4,BIG_TO=8,HOP_MAX_M=12,HOP_MAX_OWN_M=6;
// 남은 차이 때문에 내 차와 TOUCH_M보다 더 겹쳐 보이게 되면, 통째로 버리지 않고 겹친 만큼만 밀어낸다. (제안)
const TOUCH_M=.005;
// 진단용으로만 센다: SKIP_M보다 큰 튐, 60FPS 한 장에 JOLT_M보다 크게 바뀐 속도(JOLT_NEAR_M 안의 상대).
const SKIP_M=.3,JOLT_M=.05,JOLT_NEAR_M=120;
// 보여 주는 시각은 갑자기 멈추거나 건너뛰지 않는다. 어긋난 만큼에 비례해 CATCH_MS에 걸쳐 따라가고, 이 비율보다 빨라지거나 느려지지 않는다. 크게 어긋나면 바로 맞춘다. (제안)
const SLEW=.06,CLOCK_SLEW=.02,CATCH_MS=120,SNAP_MS=250;
const PAIR_NEAR=8,PAIR_END=18,PAIR_MS=300; // metres between centres, presentation only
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
const REST=Object.freeze({x:0,y:0,h:0,vx:0,vy:0,vh:0}),ZERO=Object.freeze({x:0,y:0});
// 남은 차이를 0으로 되돌린다. 처음 속도까지 이어지고 넘어가지 않는다(임계 감쇠). s초, w는 빠르기(1/초).
const settle=(x,v,s,w)=>{const a=v+w*x,e=Math.exp(-w*s);return [(x+a*s)*e,(v-w*a*s)*e];};
const easedPose=(c,o)=>({...c,x:c.x+o.x,y:c.y+o.y,heading:c.heading+o.h});
// 풀고 있는 차이 때문에 그린 두 차가 목표 자리보다 더 겹치면 그만큼만 떼어 놓는다. 그리기 전용이다.
function apart(self,pose,o,fresh){
  const most=drawnOverlap(self,pose)+TOUCH_M,cut=drawnOverlap(self,easedPose(pose,o));
  // 충돌이 확인된 첫 장인데 서버 자리부터 겹쳐 있으면 떼어 놓을 수 없다. 서버가 본 간격을 그대로 쓴다.
  if(fresh&&cut>TOUCH_M&&most>.04){Object.assign(o,REST);return;}
  if(cut<=most)return;
  for(let n=0;n<4;n++){
    const axes=overlapAxes(box(self),box(easedPose(pose,o)));if(!axes)return;
    const m=axes.reduce((a,b)=>a.depth<b.depth?a:b),need=m.depth-most;if(need<=0)return;
    o.x+=m.nx*(need+1e-6);o.y+=m.ny*(need+1e-6);
    const into=o.vx*m.nx+o.vy*m.ny;if(into<0){o.vx-=into*m.nx;o.vy-=into*m.ny;}
  }
}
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

// 조향과 충돌 회전으로 셈한 회전 빠르기(rad/s). 두 스냅샷을 잇는 기울기로만 쓴다(증강으로 조금 달라도 이어진다).
function turnRate(c){
  const u=c.vx*Math.cos(c.heading)+c.vy*Math.sin(c.heading),a=Math.abs(u),P=DEFAULT_CAR;
  const limit=a<.05?0:Math.min(P.maxYaw*P.steerSensitivity,a/P.minRadius,P.yawGripMargin*P.grip/a);
  return (c.steer??0)*limit*Math.sign(u)+(c.yaw??0);
}
// 두 자리와 두 기울기를 잇는 3차 곡선. 직선으로 이으면 스냅샷을 지날 때마다 속도가 꺾인다.
const curve=(d,m0,m1,u)=>u*u*(3-2*u)*d+u*(1-u)*((1-u)*m0-u*m1);
const slope=(d,m0,m1,u)=>6*u*(1-u)*d+(1-u)*(1-3*u)*m0+u*(3*u-2)*m1;
function remotePose(a,b,u,s){
  if(!b||b.recoveries!==a.recoveries)return {...copyPose(a),hr:0};
  const p=blendVisualPose(a,b,u),dx=b.x-a.x,dy=b.y-a.y,dh=angle(a.heading,b.heading);
  if(s>.25||impactOf(a)!==impactOf(b)||Math.hypot(dx-(a.vx+b.vx)/2*s,dy-(a.vy+b.vy)/2*s)>.5)return {...p,hr:0,raw:true};
  p.x=a.x+curve(dx,a.vx*s,b.vx*s,u);p.y=a.y+curve(dy,a.vy*s,b.vy*s,u);
  let r0=turnRate(a)*s,r1=turnRate(b)*s;if(Math.abs(dh-(r0+r1)/2)>.1)r0=r1=dh;
  p.heading=a.heading+curve(dh,r0,r1,u);p.hr=slope(dh,r0,r1,u)/s;return p;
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
  if(u===0||!own.launched||!peer.launched)return {pose:buffered,w:0,age:0};
  const span=clamp(age,0,APPROACH_MS)/1000;
  const t=own.done||peer.done?span:approachTime(own,peer,span),weight=smooth(u);
  const dx=peer.x-own.x+(peer.vx-own.vx)*t,dy=peer.y-own.y+(peer.vy-own.vy)*t;
  // 내 차가 도는 동안 둘레 차까지 함께 돌리지 않는다.
  const dh=own.spinning||self.spinning?0:angle(own.heading,self.heading),co=Math.cos(dh),si=Math.sin(dh);
  return {w:weight,age:t<span?0:t,held:t<span,rigid:dh!==0,pose:{...buffered,x:buffered.x+weight*(self.x+co*dx-si*dy-buffered.x),
    y:buffered.y+weight*(self.y+si*dx+co*dy-buffered.y),heading:buffered.heading+weight*angle(buffered.heading,peer.heading+dh)}};
}

// 바퀴를 굴릴 거리(m): 화면에서 앞으로 실제 움직인 만큼(싱글과 같다). 복구나 큰 순간 이동은 속도로 셈한다.
export function rollStep(a,b,dt){
  const fx=Math.cos(b.heading),fy=Math.sin(b.heading),went=(b.x-a.x)*fx+(b.y-a.y)*fy,sped=(b.vx*fx+b.vy*fy)*dt;
  return a.recoveries===b.recoveries&&Math.abs(went)<=2*Math.abs(sped)+.5?went:sped;
}

export function createO1Motion({track,selfId,now=()=>performance.now()}){
  if(!track||typeof selfId!=='string')throw new TypeError('track and selfId required');
  let anchor=null,blocked=null,lastSeq=-1,offset=cleanOffset(),history=[],pending=[],trace=new Map();
  let clockSamples=[],rtts=[],arrivalNoise=0,cursor=-Infinity,starved=false,underruns=0,resets=0;
  let errors=[],maxCorrection=0,totalCorrections=0,correctionsOver10cm=0,lastCorrectionM=null,frames=[],lastFrame=null,overflow=0,sameTickSamples=0;
  let firstInput=null,responseMs=null,shownAt=null,tuned=null,tunedAt=null;
  let skips=0,maxSkip=0,jolts=0,joltFrames=0;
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
    else{const passed=Math.max(0,t-tunedAt),most=CLOCK_SLEW*passed;tuned+=clamp((want-tuned)*Math.min(1,passed/CATCH_MS),-most,most);}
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
  // c.pose: 이번 장의 목표 자리. ev·hr: 그 자리가 저절로 움직이는 속도와 회전, w: 내 차에 붙어 움직이는 몫, wa·age·rel: 앞질러 그린 몫·시간·상대 속도.
  // 이것들로 설명되지 않는 이동만 어긋남으로 보고 푼다.
  function ease(c,t,self){
    const {pose,w,wa,ev,rel,age,hr,fresh,near}=c,p=shown.get(pose.id),dt=p?t-p.t:0;let o={...REST},ahead=ZERO;
    const own=self.recoveries,mine={x:self.x,y:self.y};
    if(p&&dt>=0&&dt<200&&p.pose.recoveries===pose.recoveries){
      const s=dt/1000,ride=p.own===own?(w+p.w)/2:0,rate=near?EASE_HIT:EASE;
      // 앞질러 그린 몫은 상대 속도가 바뀌면 그만큼 움직인다. 속도 변화로 보고 이어 준다.
      if(s>0){const k=(wa+p.wa)/2*age/s;ahead={x:k*(rel.x-p.rel.x),y:k*(rel.y-p.rel.y)};}else ahead=p.ahead;
      const jx=pose.x-p.pose.x-(ev.x+p.ev.x)/2*s-ride*(mine.x-p.mine.x)-ahead.x*s,jy=pose.y-p.pose.y-(ev.y+p.ev.y)/2*s-ride*(mine.y-p.mine.y)-ahead.y*s;
      const jh=angle(p.pose.heading,pose.heading)-(hr+p.hr)/2*s,jump=Math.hypot(jx,jy),kick=starved?0:1;
      [o.x,o.vx]=settle(p.o.x,p.o.vx-kick*(ahead.x-p.ahead.x),s,rate);[o.y,o.vy]=settle(p.o.y,p.o.vy-kick*(ahead.y-p.ahead.y),s,rate);
      [o.h,o.vh]=settle(p.o.h,p.o.vh,s,pose.spinning?EASE_SPIN:EASE_TURN);
      if(Math.hypot(o.x,o.y)<1e-3&&Math.hypot(o.vx,o.vy)<1e-2)o.x=o.y=o.vx=o.vy=0;
      if(Math.abs(o.h)<1e-3&&Math.abs(o.vh)<1e-2)o.h=o.vh=0;
      // 자료가 끊겨 세워 둔 차는 속도만큼 밀지 않는다. 끊김 동안 앞으로 나가는 거리는 MAX_COAST까지다.
      if(!starved&&jump<(p.own===own?HOP_MAX_M:HOP_MAX_OWN_M)){
        const big=rate*clamp((jump-BIG_FROM)/(BIG_TO-BIG_FROM),0,1);
        o.x-=jx;o.y-=jy;o.vx+=big*jx;o.vy+=big*jy;
        // 충돌로 바뀐 방향과 스핀은 바로 보여 준다.
        if(Math.abs(jh)<1&&!pose.raw&&!p.pose.raw&&!pose.spinning&&impactOf(pose)===impactOf(p.pose))o.h-=jh;
      }
      if(!pose.done&&!self.done&&(o.x||o.y||o.h))apart(self,pose,o,fresh);
    }
    shown.set(pose.id,{pose,t,o,ahead,w,wa,ev,rel,hr,mine,own});
    return o.x||o.y||o.h?easedPose(pose,o):pose;
  }
  // 그린 상대 차가 자기 속도로 설명되지 않게 한 장에 SKIP_M 넘게 움직인 횟수와, 속도가 갑자기 바뀐 작은 덜컥임. 재기만 하고 그림은 바꾸지 않는다.
  function countSkip(c,t,self){
    const p=drawn.get(c.id),dt=p?t-p.t:0;let v=null;
    if(p&&dt>0&&dt<200&&p.c.recoveries===c.recoveries){
      const d=Math.hypot(c.x-p.c.x-(c.vx+p.c.vx)*dt/2000,c.y-p.c.y-(c.vy+p.c.vy)*dt/2000);
      if(d>SKIP_M)skips++;maxSkip=Math.max(maxSkip,d);
      v={x:(c.x-p.c.x)/dt,y:(c.y-p.c.y)/dt};
      if(p.v&&dist(c,self)<JOLT_NEAR_M){joltFrames++;if(Math.hypot(v.x-p.v.x,v.y-p.v.y)*MS>JOLT_M)jolts++;}
    }
    if(!p||dt>0)drawn.set(c.id,{c,t,v});return c;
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
        pairs.set(c.id,p={fresh:true,hit:p?.hit??hit,floor:m.serverNow,recoveries:self.recoveries,otherRecoveries:c.recoveries});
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
      cursor=!Number.isFinite(cursor)||Math.abs(behind)>SNAP_MS?Math.max(cursor,want):cursor+passed+clamp(behind*Math.min(1,passed/CATCH_MS),-SLEW*passed,SLEW*passed);
      shownAt=t;
      const at=when=>{let a=history[0],b=null;for(const s of history){if(s.serverNow<=when)a=s;else{b=s;break;}}return {a,b,dt:Math.max(0,when-a.serverNow)};};
      const main=at(cursor),drought=!main.b&&main.dt>MAX_COAST;
      if(drought&&!starved)underruns++;
      starved=drought;
      const sample=(c,{a,b,dt})=>{
        if(b){const span=Math.max(1,b.serverNow-a.serverNow);return remotePose(c,b.cars.find(x=>x.id===c.id),clamp(dt/span,0,1),span/1000);}
        const secs=Math.min(dt,MAX_COAST)/1000;
        return {...c,x:c.x+c.vx*secs,y:c.y+c.vy*secs,heading:c.heading+(c.yaw??0)*secs,hr:c.yaw??0};
      };
      others=anchor.cars.filter(c=>c.id!==selfId).map(latest=>{
        const pair=pairs.get(latest.id),view=pair&&pair.floor>cursor?at(pair.floor):main,{a,b}=view;
        const row=a.cars.find(c=>c.id===latest.id)??latest,peer=sample(row,view),own=sample(a.self,view);
        const go=starved||cursor<a.serverNow&&view===main?0:1,free=pose=>({pose,w:0,wa:0,age:0,ev:{x:pose.vx*go,y:pose.vy*go},rel:ZERO,hr:peer.hr*go});
        if(row.recoveries!==latest.recoveries||a.self.recoveries!==anchor.self.recoveries)return free(peer);
        // If the buffer ran dry, sweep from the last *observed* pair, not from peers
        // that have already coasted through each other in the ordinary far-view path.
        // 보여 주는 시각과 최신 스냅샷 사이에 충돌이 있었으면 충돌 뒤의 최신 자료에서 이어 간다.
        const old=impactOf(a.self)!==impactOf(anchor.self)||impactOf(row)!==impactOf(latest);
        const base=old?approachPose(anchor.self,latest,self,serverT-anchor.serverNow,peer):
          approachPose(b?own:a.self,b?peer:row,self,serverT-(b?Math.max(cursor,a.serverNow):a.serverNow),peer);
        const p=old?latest:b?peer:row,q=old?anchor.self:b?own:a.self,rate=x=>x.hr??turnRate(x);
        // k: 충돌 뒤 서버가 본 간격을 그대로 쓰는 몫. floor를 기다리는 동안 그 간격은 멈춰 있다.
        const wait=view!==main,full=(pose,k)=>{
          const wb=base.w,g=base.held?0:1,rel={x:p.vx-q.vx,y:p.vy-q.vy},m=(1-k)*wb*g+(wait?0:k),l=(1-k)*(1-wb)*(wait?0:go);
          return {pose,w:1-(1-k)*(1-wb),wa:(1-k)*wb,age:base.held?0:base.age,rel,ev:{x:l*pose.vx+m*rel.x,y:l*pose.vy+m*rel.y},
            hr:wait?0:l*peer.hr+(1-l)*rate(p),fresh:pair?.fresh,near:Boolean(pair)};};
        if(!pair||a.tick<pair.hit)return full(base.pose,0);
        const range=dist(own,peer),u=clamp((PAIR_END-range)/(PAIR_END-PAIR_NEAR),0,1);
        if(u===0)return full(base.pose,0);
        // 서버가 본 간격은 이미 지난 것이다. 부딪힌 지 PAIR_MS에 걸쳐 지금 속도로 이어 그린 간격으로 넘어간다. 그러면 겹쳐 보일 때는 넘어가지 않는다.
        const near=k=>nearPairPose(own,peer,self,k,base.pose),most=smooth(u);
        const since=serverT-anchor.serverNow+(anchor.tick-Math.max(impactOf(latest),impactOf(anchor.self)))*MS;
        const k=most*(1-clamp(since/PAIR_MS,0,1)),pose=near(k);
        return k<most&&drawnOverlap(self,pose)>TOUCH_M?full(near(most),most):full(pose,k);
      }).map(c=>countSkip(ease(c,t,self),t,self));
      for(const p of pairs.values())p.fresh=false;
    }
    return {self,others,phase:blocked??anchor.phase,tick:pred.tick};
  }
  function freeze(phase){blocked=phase??'PAUSED';clearMotion();}
  function reset(){
    anchor=null;blocked=null;lastSeq=-1;clearMotion();clockSamples=[];tuned=tunedAt=null;rtts=[];errors=[];frames=[];
    lastFrame=null;responseMs=lastCorrectionM=null;correctionsOver10cm=0;impactRebases=impactMaxCorrectionM=impactResidualM=fencedInputs=0;jolts=joltFrames=skips=maxSkip=maxCorrection=totalCorrections=underruns=resets=overflow=sameTickSamples=0;
  }
  function metrics(){
    const er=sorted(errors),rs=sorted(rtts),f=mean(frames);
    return {errorMeanM:mean(er),errorP95M:quantile(er,0.95),errorSamples:sameTickSamples,maxCorrectionM:maxCorrection,
      corrections:totalCorrections,correctionsOver10cm,lastCorrectionM,impactRebases,impactMaxCorrectionM,impactResidualM,fencedInputs,interpolationStops:underruns,rivalSkips:skips,rivalMaxSkipM:maxSkip,rivalJolts:jolts,rivalJoltFrames:joltFrames,hardResets:resets,meanRttMs:mean(rs),p95RttMs:quantile(rs,0.95),
      fps:f?1000/f:null,firstThrottleFrameMs:responseMs,pending:pending.length,droppedInputs:overflow};
  }
  return {snapshot,input,pong,frame,freeze,reset,metrics};
}
