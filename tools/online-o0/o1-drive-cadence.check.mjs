// Deterministic frame delivery, not measured device FPS. Server samples still arrive at 20 Hz.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../../js/sim/track.js';
import {createSession,stepSession} from '../../js/sim/session.js';
const after=await import('../../js/online/o1-motion.js');
const beforePath=process.env.O1_CADENCE_BASELINE;
const before=beforePath?await import(beforePath):null;
const track=buildTrack(JSON.parse(readFileSync(new URL('../../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const MS=1000/60, pedal={kind:'set',steer:0,throttle:.15,brake:0};
const s=createSession(track,{start:{s:450,lateral:0}});
s.car.vx=45*Math.cos(s.car.heading);s.car.vy=45*Math.sin(s.car.heading);
const history=[];
for(let tick=0;tick<=170;tick++){
  const self={...s.car,id:'own',idx:s.index,speed:Math.hypot(s.car.vx,s.car.vy),surface:s.surface,
    impactTick:0,input:pedal,launched:true,done:false,recoveries:0,ack:0};
  const other={...self,id:'other',x:self.x+8*Math.cos(self.heading)-2.8*Math.sin(self.heading),y:self.y+8*Math.sin(self.heading)+2.8*Math.cos(self.heading)};
  history.push({self,other});
  stepSession(s,pedal);
}
const r=v=>Math.round(v*1e6)/1e6, max=v=>Math.max(0,...v);
const irregular=[];
for(let k=0;k<76;k++){
  irregular.push((k+.21)*MS);
  // 44 intentionally paired callbacks inside one physics tick, independently of latency.
  if((k*47)%76<44)irregular.push((k+.68)*MS);
}
assert.equal(irregular.length,120);
const times={irregular,...Object.fromEntries([30,60,120].map(hz=>[hz,Array.from({length:2*hz},(_,i)=>(i+.17)*1000/hz)]))};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function test(module,rtt,cadence){
  const m=module.createO1Motion({track,selfId:'own'});
  m.pong(0,rtt,rtt/2);
  let delivered=-3,last=null,repeated=0,repeatedOpponent=0,dx=[],errors=[];
  for(const t of times[cadence]){
    const local=500+t;
    while((delivered+3)*MS+rtt/2<=local+1e-7){
      const i=delivered+=3,{self,other}=history[i];
      assert.ok(m.snapshot({phase:'RACING',seq:1,go:true,tick:i,serverNow:i*MS,cars:[self,other]},i*MS+rtt/2));
    }
    const f=m.frame(local),physical=Math.floor(local/MS+1e-6),a=history[physical].self,b=history[physical+1].self;
    assert.equal(f.tick,physical,'no extra simulated tick is exposed');
    const alpha=Math.max(0,local/MS-physical);
    errors.push(gap(f.self,{x:a.x+(b.x-a.x)*alpha,y:a.y+(b.y-a.y)*alpha}));
    if(last){
      const d=gap(last.self,f.self);
      if(d<1e-7)repeated++;
      if(gap(last.others[0],f.others[0])<1e-7)repeatedOpponent++;
      dx.push(d);
    }
    last=f;
  }
  return {frames:times[cadence].length,repeated,repeatedOpponent,maxStepM:r(max(dx)),maxOwnVisualErrorM:r(max(errors))};
}
const rows=[];
for(const rtt of [0,119,139])for(const key of Object.keys(times)){
  const old=before?test(before,rtt,key):null, updated=test(after,rtt,key);
  if(old&&key==='irregular')assert.equal(old.repeated,44);
  assert.equal(updated.repeated,0,'moving car repeats a presentation frame');
  assert.equal(updated.repeatedOpponent,0,'nearby moving rival repeats a presentation frame');
  assert.ok(updated.maxOwnVisualErrorM<.02,'fractional pose drifts from official fixed ticks');
  rows.push({rttMs:rtt,cadence:key,old,updated});
}
console.log(JSON.stringify({kind:'fixed 20Hz packets, deterministic rAF times; no WebGL or network I/O',rows},null,2));
