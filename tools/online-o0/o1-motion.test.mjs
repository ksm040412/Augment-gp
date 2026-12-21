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
test('remote interpolation crosses ±pi on short arc, extrapolates at most 75ms then holds, counts episode once',()=>{
  const m=motion();m.pong(0,0,0);
  const remote=(x,h=0)=>row('g',{x,y:0,heading:h,vx:10,vy:0,speed:10});
  m.snapshot(snap(0,row(),remote(0,3.13)),0);
  m.snapshot(snap(3,row(),remote(.5,-3.13)),50);
  const a=m.frame(85).others[0];assert.ok(Math.abs(Math.abs(a.heading)-Math.PI)<.015);assert.ok(Math.abs(a.x-.25)<1e-9);
  assert.equal(m.frame(350).others[0].x,1.25);assert.equal(m.frame(400).others[0].x,1.25);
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
  assert.equal(m.frame(100100).tick,6);assert.equal(m.frame(120000).tick,15);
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
