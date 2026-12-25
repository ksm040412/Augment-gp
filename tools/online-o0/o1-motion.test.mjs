import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../../js/sim/track.js';
import {createSession,stepSession} from '../../js/sim/session.js';
import {createO1Motion} from '../../js/online/o1-motion.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const ms=1000/60,neutral={steer:0,throttle:0,brake:0},gas={...neutral,throttle:1};
const row=(id='h',delta={})=>({id,...createSession(track).car,input:neutral,speed:0,launched:true,
  awaitRelease:false,recoveries:0,spinning:false,idx:-1,surface:'asphalt',ack:0,lap:1,rank:1,done:false,...delta});
function snap(tick,me=row(),other=row('g'),extra={}){
  return {seq:1,phase:'RACING',go:true,serverNow:tick*ms,tick,cars:[me,other],...extra};
}
const motion=()=>createO1Motion({track,selfId:'h'});
const delta=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
test('pending input immediately drives canonical wall/car physics one fixed tick without authority reply',()=>{
  const m=motion(),s=createSession(track);m.snapshot(snap(0),0);m.input({seq:1,...gas},1);
  for(let tick=1;tick<=12;tick++){
    stepSession(s,{kind:'set',...gas});
    const p=m.frame(tick*ms).self;
    assert.ok(delta(p,s.car)<1e-8);assert.ok(Math.abs(p.vx-s.car.vx)<1e-10);
  }
  assert.ok(m.metrics().firstThrottleFrameMs<ms);
  assert.equal(m.metrics().pending,1);
});
test('new authoritative pose+state rebases unacknowledged edges in order; ACK cannot apply input twice',()=>{
  const m=motion(),s=createSession(track);m.snapshot(snap(0),0);
  m.input({seq:1,...gas},0);m.input({seq:2,...neutral,steer:1},2.5*ms);
  for(let tick=1;tick<=6;tick++)stepSession(s,{kind:'set',...(tick<=2?gas:{...neutral,steer:1})});
  assert.equal(m.input({seq:2,...gas},3*ms),false);
  const at2=createSession(track);for(let i=0;i<2;i++)stepSession(at2,{kind:'set',...gas});
  const r=row('h',{...at2.car,input:gas,ack:1,idx:at2.index,surface:at2.surface});
  m.pong(0,20,10);m.snapshot(snap(2,r),2*ms+10);
  assert.equal(m.metrics().pending,1);assert.ok(delta(m.frame(6*ms).self,s.car)<1e-7);
  m.snapshot(snap(6,row('h',{...s.car,input:{...neutral,steer:1},ack:2,idx:s.index})),6*ms+10);
  assert.equal(m.metrics().pending,0);assert.ok((m.metrics().errorP95M??100)<1e-7);
});
test('pre-GO hold and sole brake never propel a waiting car; release/repress begins normal acceleration',()=>{
  const m=motion(),base=row('h',{launched:false});m.pong(0,0,0);
  m.snapshot(snap(0,base,row('g'),{go:false}),0);m.input({seq:1,...gas},0);
  assert.equal(m.frame(35).self.speed,0);
  m.snapshot(snap(3,{...base,awaitRelease:true,ack:1}),50);
  assert.equal(m.frame(100).self.speed,0);
  m.input({seq:2,...neutral,brake:1},104);
  assert.equal(m.frame(149).self.speed,0);
  m.input({seq:3,...neutral},151);m.input({seq:4,...gas},170);
  assert.ok(m.frame(190).self.speed>0);
});
test('effective params reflect authority rather than inventing bonus; held tap/release starts once',()=>{
  const m=motion(),base=row('h',{launched:false,params:{engineAccel:6.5}});
  m.snapshot(snap(0,base),0);m.input({seq:1,...gas},1);m.input({seq:2,...neutral},3);
  const a=m.frame(ms).self,b=m.frame(2*ms).self;
  assert.ok(Math.abs(a.speed-6.5/60)<1e-8);assert.ok(b.speed<a.speed);
});
test('phase switch and disconnect discard stale prediction, block movement/RNG until new snapshot',()=>{
  const m=motion();m.snapshot(snap(0),0);m.input({seq:1,...gas},1);m.frame(16.7);
  m.freeze('PICK');const held=m.frame(500);
  assert.equal(held.phase,'PICK');assert.equal(held.self.speed,0);assert.equal(m.metrics().pending,0);
  assert.equal(m.snapshot(snap(3),550),false);assert.equal(m.input({seq:2,...gas},560),false);
  m.snapshot(snap(3,row(),row('g'),{seq:2,phase:'PICK'}),600);
  assert.equal(m.frame(1100).self.speed,0);
  m.reset();assert.equal(m.frame(90000).self,null);assert.equal(m.metrics().errorSamples,0);
});
test('remote interpolation crosses ±pi on short arc, extrapolates at most 250ms then holds, counts episode once',()=>{
  const m=motion();m.pong(0,0,0);
  // 내 차에서 멀리 둔다. 가까운 차는 내 차의 시각으로 당겨 그리는 규칙이 따로 있다.
  const remote=(x,h=0)=>row('g',{x,y:900,heading:h,vx:10,vy:0,speed:10});
  m.snapshot(snap(0,row(),remote(0,3.13)),0);
  m.snapshot(snap(3,row(),remote(.5,-3.13)),50);
  const a=m.frame(85).others[0];assert.ok(Math.abs(Math.abs(a.heading)-Math.PI)<.015);assert.ok(Math.abs(a.x-.25)<1e-9);
  assert.ok(m.frame(350).others[0].x<3);assert.equal(m.frame(600).others[0].x,3);assert.equal(m.frame(700).others[0].x,3);
  assert.equal(m.metrics().interpolationStops,1);
});
test('opponent recovery does not lerp across track; authoritative local recovery discards smoothing',()=>{
  const m=motion();m.pong(0,0,0);
  m.snapshot(snap(0,row(),row('g',{x:0})),0);m.frame(16.7);
  const fixed=row('h',{x:row().x+2,y:row().y,recoveries:1});
  m.snapshot(snap(3,fixed,row('g',{x:200,recoveries:1})),50);
  assert.equal(m.frame(90).others[0].x,0);assert.equal(m.frame(110).others[0].x,200);
  assert.equal(m.frame(110).self.x,fixed.x);assert.equal(m.metrics().hardResets,1);
});
test('clock origins may differ, projected tick never advances unbounded through an ordered stall',()=>{
  const m=motion();m.pong(100000,100140,70);m.snapshot(snap(0),100070);
  assert.equal(m.frame(100100).tick,6);assert.equal(m.frame(120000).tick,40);
  assert.equal(m.metrics().meanRttMs,140);
  assert.equal(m.snapshot({...snap(3),cars:[{id:'h',x:0}]},100200),false);
});

test('first legal seq=0 is predicted, kept until applied ack=0, accepted again in new connection epoch',()=>{
  const m=motion(),waiting=row('h',{ack:-1,launched:false});
  m.snapshot(snap(0,waiting),0);assert.equal(m.input({seq:0,...gas},1),true);
  assert.ok(m.frame(ms).self.speed>0);assert.equal(m.metrics().pending,1);
  m.snapshot(snap(3,row('h',{ack:0,input:gas})),50);
  assert.equal(m.metrics().pending,0);assert.equal(m.input({seq:0,...gas},51),false);
  m.reset();m.snapshot(snap(0,waiting),100);assert.equal(m.input({seq:0,...gas},101),true);
});
test('a tap pressed and released inside the same server tick does not create a phantom boost after launch',()=>{
  const m=motion();m.snapshot(snap(0),0);
  m.input({seq:1,...gas},1);m.input({seq:2,...neutral},3);
  assert.equal(m.frame(ms).self.speed,0);
});

test('collision rebase takes absolute position/velocity/yaw, not another impulse; duplicates cannot rewind either rival',()=>{
  const m=motion();m.pong(0,0,0);const before=row('h'),remote=row('g',{x:before.x-1});
  m.snapshot(snap(0,before,remote),0);m.frame(0);
  const me={...before,x:before.x+.7,y:before.y+.6,vx:5,vy:7,speed:Math.hypot(5,7),heading:before.heading+.2,
    yaw:2.3,spinning:true,contacts:1,impactTick:2},other={...remote,x:me.x-2,y:me.y,contacts:1,impactTick:2};
  const hit=snap(3,me,other);assert.ok(m.snapshot(hit,3*ms));const first=m.frame(3*ms);
  const now=first.self;assert.deepEqual([now.vx,now.vy,now.yaw,now.spinning],[5,7,2.3,true]);
  assert.ok(delta(now,before)<1e-6,'the picture starts from where the car was drawn, then eases to the authority');
  const rel=(a,b)=>[(b.x-a.x)*Math.cos(a.heading)+(b.y-a.y)*Math.sin(a.heading),(b.y-a.y)*Math.cos(a.heading)-(b.x-a.x)*Math.sin(a.heading)];
  rel(now,first.others[0]).forEach((v,i)=>assert.ok(Math.abs(v-rel(me,other)[i])<1e-6,'paired snapshot shown instead of old remote approach'));
  assert.equal(m.metrics().impactRebases,1);assert.ok(m.metrics().impactMaxCorrectionM>.5);
  assert.equal(m.snapshot(hit,3*ms+1),false);assert.equal(m.snapshot(snap(1,before,remote),3*ms+2),false);
  assert.deepEqual(m.frame(3*ms),first);assert.equal(m.metrics().impactRebases,1);
  const s=createSession(track);Object.assign(s.car,me);
  for(let i=0;i<6;i++)stepSession(s,{kind:'set',...neutral});
  const gap=delta(before,me);let last=gap;
  for(let tick=4;tick<=9;tick++){const f=m.frame(tick*ms).self,c=createSession(track);Object.assign(c.car,me);
    for(let i=3;i<tick;i++)stepSession(c,{kind:'set',...neutral});
    const left=delta(f,c.car);assert.ok(left<last,'impact-only visual residual only shrinks');last=left;}
  assert.ok(last<gap*.27,'most of the correction is gone 100ms after it was seen');
  m.snapshot(snap(9,{...me,...s.car},other),9*ms);
  assert.equal(m.metrics().impactRebases,1,'same impact tick persists without reinjection');
  m.snapshot(snap(12,{...me,contacts:1,impactTick:11},{...other,impactTick:11}),12*ms);
  assert.equal(m.metrics().impactRebases,2,'a later substantial hit in the same contact is distinct');
});

test('pre-impact input in flight stays pending for ACK but cannot erase a kick; actual post-impact countersteer is immediate',()=>{
  const m=motion(),base=row(),hitTime=6*ms;m.pong(0,20,10);m.snapshot(snap(0,base),10);
  m.input({seq:1,...neutral,steer:1},1); // unacknowledged, known to pre-date contact even with RTT uncertainty
  m.input({seq:2,...neutral,steer:-1},hitTime+3); // pressed after impact, before its snapshot reached us
  const me={...base,impactTick:6,spinning:true,yaw:2.8,vx:16,vy:4,speed:Math.hypot(16,4)};
  m.snapshot(snap(6,me,{...row('g'),impactTick:6}),hitTime+10);
  assert.equal(m.metrics().fencedInputs,1);assert.equal(m.metrics().pending,2);
  const s=createSession(track);Object.assign(s.car,me);let headingLeft=.3;
  for(let i=1;i<=3;i++){
    stepSession(s,{kind:'set',...neutral,steer:-1});
    const actual=m.frame(hitTime+i*ms).self;
    for(const k of ['steer','yaw','vx','vy'])assert.ok(Math.abs(actual[k]-s.car[k])<1e-8,k);
    const turn=Math.abs(actual.heading-s.car.heading);assert.ok(turn<headingLeft,'only the drawn heading eases');headingLeft=turn;
  }
  m.snapshot(snap(9,{...me,...s.car,ack:2,input:{...neutral,steer:-1}},{...row('g'),impactTick:6}),9*ms+10);
  assert.equal(m.metrics().pending,0);assert.equal(m.metrics().impactRebases,1);
});

test('uncertain clock never guesses that a pending control preceded contact; first post-reconnect snapshot is state, not a new kick',()=>{
  const m=motion(),me={...row(),impactTick:2,yaw:2.3,spinning:true};
  m.snapshot(snap(0),0);m.input({seq:1,...neutral,steer:-1},50);
  m.snapshot(snap(3,me,row('g',{impactTick:2})),150);
  assert.equal(m.metrics().fencedInputs,0);
  assert.equal(m.frame(170).self.input.steer,-1);
  m.reset();m.snapshot(snap(3,me,row('g',{impactTick:2})),220);
  assert.equal(m.frame(220).self.yaw,me.yaw);assert.equal(m.metrics().impactRebases,0);
  assert.equal(m.metrics().pending,0);assert.equal(m.metrics().fencedInputs,0);
});

test('isolated remote impact is shown without a one-frame jump and settles on the authoritative pose',()=>{
  const m=motion();m.pong(0,0,0);const a=row('g',{x:0,y:900,heading:0,vx:0,vy:0,speed:0,impactTick:0});
  const b={...a,x:2,heading:.8,yaw:0,spinning:true,impactTick:2};
  m.snapshot(snap(0,row(),a),0);m.snapshot(snap(3,row(),b),50);
  let last=m.frame(60).others[0].x;
  for(let t=60;t<=700;t+=ms){
    if(t>100)m.snapshot(snap(Math.floor(t/50)*3,row(),b),t);
    const x=m.frame(t).others[0].x;assert.ok(x>=last-1e-9&&x-last<.45,t+': '+(x-last));last=x;
  }
  assert.ok(Math.abs(last-2)<.01);assert.ok(Math.abs(m.frame(701).others[0].heading-.8)<1e-9);
  assert.equal(m.metrics().impactRebases,0,'remote-only event does not reset own controls');
});

test('delayed pre-impact brake does not replay into an impact branch until the authority actually receives it',()=>{
  const m=motion(),base=row(),impactTime=9*ms;
  m.pong(0,10,5);m.snapshot(snap(0,base),5);
  m.input({seq:1,...neutral,brake:1},30);
  const hit={...base,vx:12,vy:1,yaw:1.7,spinning:true,impactTick:9};
  m.snapshot(snap(9,hit,row('g',{impactTick:9})),impactTime+5);
  assert.equal(m.frame(impactTime+ms).self.input.brake,0);
  assert.equal(m.metrics().pending,1);
  const s=createSession(track);Object.assign(s.car,hit);
  for(let i=0;i<3;i++)stepSession(s,{kind:'set',...neutral});
  m.snapshot(snap(12,{...hit,...s.car,input:{...neutral,brake:1},ack:1},row('g',{impactTick:9})),12*ms+5);
  assert.equal(m.frame(13*ms).self.input.brake,1);
  assert.equal(m.metrics().pending,0);assert.equal(m.metrics().impactRebases,1);
});

test('nearby paired clocks do not keep the old confirmed-impact lock armed after opening the gap',()=>{
  const m=motion(),s=createSession(track),h=s.car.heading,dx=Math.cos(h),dy=Math.sin(h);
  Object.assign(s.car,{vx:35*dx,vy:35*dy});
  m.pong(0,140,70);
  const state=(tick,impactTick,range,closing=0)=>{
    const self=row('h',{...s.car,speed:Math.hypot(s.car.vx,s.car.vy),idx:s.index,impactTick});
    const peer={...self,id:'g',x:self.x+dx*range,y:self.y+dy*range,vx:self.vx+dx*closing,vy:self.vy+dy*closing};
    m.snapshot(snap(tick,self,peer),tick*ms+70);
  };
  const step=()=>{for(let n=0;n<3;n++)stepSession(s,{kind:'set',...neutral});};
  state(0,0,4);step();state(3,0,4);
  const distance=f=>delta(f.self,f.others[0]);
  assert.ok(Math.abs(distance(m.frame(3*ms+70))-4)<1e-8,'same-speed nearby rival uses the common clock');
  step();state(6,6,4);step();state(9,6,4);
  assert.ok(Math.abs(distance(m.frame(9*ms+70))-4)<1e-8,'authoritative relative spacing, no local contact test');
  step();state(12,6,24);
  step();state(15,6,6,8);step();state(18,6,6,8);step();state(21,6,6,8);
  assert.ok(distance(m.frame(21*ms+70))>6.7,'separating rival advances beyond the sampled gap; old impact lock is off');
});


test('nearby same-clock presentation preserves a clear passing lane and does not change controls or emit an impact',()=>{
  const m=motion(),me=row('h',{impactTick:0});
  const h=me.heading,fx=Math.cos(h),fy=Math.sin(h);
  Object.assign(me,{vx:43*fx,vy:43*fy,speed:43});
  m.pong(0,170,85);
  const check=(lateral)=>{
    const peer={...me,id:'g',x:me.x+7*fx-lateral*fy,y:me.y+7*fy+lateral*fx,vx:8*fx,vy:8*fy,speed:8};
    m.reset();m.pong(0,170,85);m.snapshot(snap(0,me,peer),85);
    const f=m.frame(220),dx=f.others[0].x-f.self.x,dy=f.others[0].y-f.self.y;
    assert.equal(f.self.impactTick,0);assert.equal(f.others[0].vx,peer.vx);
    assert.equal(m.metrics().impactRebases,0);
    return {f,forward:dx*fx+dy*fy,right:-dx*fy+dy*fx};
  };
  const same=check(0),different=check(2.65);
  assert.deepEqual(same.f.self,different.f.self,'render limits cannot affect the local car or camera input');
  assert.ok(same.forward>=4.8 && same.forward<=5.1,'do not display a guessed crossover through the bumper');
  assert.ok(different.forward<0 && Math.abs(different.right-2.65)<.12,'a clear lane allows a pass, with no lateral attraction');
});

test('fractional display consumes only already sampled controls and does not advance the public fixed-step tick',()=>{
  const m=motion(),base=row('h',{launched:true});
  m.pong(0,0,0);
  m.snapshot(snap(0,base),0);
  m.input({seq:1,...gas},12);
  const before=m.frame(6),part=m.frame(13),exact=m.frame(ms);
  assert.equal(before.tick,0);assert.equal(before.self.speed,0);
  assert.equal(part.tick,0);assert.ok(part.self.speed>0&&delta(part.self,base)>0);
  const s=createSession(track);stepSession(s,{kind:'set',...gas});
  assert.equal(exact.tick,1);assert.ok(delta(exact.self,s.car)<1e-8);
  assert.equal(m.metrics().pending,1,'a visual subframe cannot acknowledge an input');
  m.freeze('PAUSED');
  assert.deepEqual(m.frame(300).self,m.frame(301).self);
});

test('eight cars: a contact with one rival never moves the shown time of the other six',()=>{
  const m=motion();m.pong(0,100,50);
  const h=row().heading,fx=Math.cos(h),fy=Math.sin(h),v=40;
  const car=(id,ahead,tick,more={})=>{const r=row(id),d=ahead+v*tick/60;return {...r,x:r.x+fx*d,y:r.y+fy*d,vx:fx*v,vy:fy*v,speed:v,...more};};
  const ids=['b','c','d','e','f','g2'],prev=new Map();
  for(let tick=0;tick<=60;tick+=3){
    const hit=tick>=30?{impactTick:29,contacts:1}:{};
    assert.ok(m.snapshot({...snap(tick),cars:[car('h',0,tick,hit),car('a',5,tick,hit),...ids.map((id,i)=>car(id,20+12*i,tick))]},tick*ms+50));
    for(let k=0;k<3;k++){
      const f=m.frame((tick+k)*ms+50);assert.equal(f.others.length,7);
      for(const o of f.others){
        const p=prev.get(o.id);if(p&&tick>=12)assert.ok(Math.abs(delta(o,p)-v/60)<.12,o.id+' '+tick+' '+delta(o,p));prev.set(o.id,o);
      }
    }
  }
  assert.equal(m.metrics().impactRebases,1);
});
test('a better clock sample arriving while racing is absorbed slowly, never as a jump of the drawn world',()=>{
  const m=motion(),v=70;m.pong(0,200,100+30); // 첫 측정은 30ms 틀렸다
  const far=t=>row('g',{x:v*t/60,y:900,heading:0,vx:v,vy:0,speed:v});let last=null;
  for(let tick=0;tick<=90;tick+=3){
    m.snapshot(snap(tick,row(),far(tick)),tick*ms+60);
    if(tick===45)m.pong(740,780,760);
    for(let k=0;k<3;k++){const x=m.frame((tick+k)*ms+60).others[0].x;if(last!==null&&tick>=12)assert.ok(Math.abs(x-last-v/60)<.2,tick+' '+(x-last));last=x;}
  }
});
