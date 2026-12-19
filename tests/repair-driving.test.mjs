import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRace, setDriver, stepRace, validProgress } from '../js/sim/race.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createSession } from '../js/sim/session.js';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { enableDamage, applyDamage, damageOf, damageTrialOptions } from '../js/sim/damage.js';
import { enableDamageRecovery, readRepair, creditRepairDistance } from '../js/sim/damage-recovery.js';
import { enableSportingReview, sportingReviewOf } from '../js/sim/sporting-review.js';
const courses = Object.assign({},...['tracks','ag07-courses'].map(file =>
  JSON.parse(readFileSync(new URL('../data/'+file+'.json',import.meta.url))).tracks));
const harbor = buildTrack(courses['harbor-ring']);
const id = 'car-0';
const run = (r, n) => { for (let i=0;i<n;i++) stepRace(r); };
const stats = (r,c=id) => readRepair(r,c);
function enable(r, balance={}) {
  assert.ok(enableDamage(r,damageTrialOptions('guard')));
  assert.ok(enableDamageRecovery(r,{mode:'both',trackLength:r.track.length,balance}));
}
function place(r, who, at, speed, lateral=0) {
  const c=r.byId[who], t=r.track;
  const s=createSession(t,{carId:who,start:{s:at,lateral}});
  s.tick=r.tick;s.time=r.tick/60;s.started=true;
  let last=t.checkpoints.findLastIndex(x=>x<=s.s);
  s.lastCp=last;s.nextCp=(last+1)%t.checkpoints.length;s.anchorS=t.checkpoints[last];
  s.dist=s.s;s.anchorDist=s.anchorS;
  const p=poseAt(t,at);
  s.car.vx=Math.cos(p.heading)*speed;s.car.vy=Math.sin(p.heading)*speed;
  c.session=s; return c;
}
function fixture(opts={}) {
  const r=createRace(harbor,{startLights:false});
  enable(r,opts.balance);
  for(const [i,c] of r.cars.entries()){
    place(r,c.id,1000+i*125,0);
    setDriver(r,c.id,createHumanDriver(c.id));
  }
  return r;
}
test('10 courses: from untouched grid, first automatic repair after half real progress, preserving overflow',()=>{
  for(const [name,def] of Object.entries(courses)){
    const t=buildTrack(def), {race:r}=createRaceLoop(t);
    setDriver(r,id,createAiDriver(id,t,{})); enable(r);
    applyDamage(r,id,'frontWing',20);
    run(r,120);assert.equal(stats(r).meters,0,name+' start lock');
    let prev=null;
    while(!stats(r).history.length && r.tick<7500) { prev=stats(r); stepRace(r); }
    const row=stats(r), e=row.history[0]; assert.ok(e,name+' no event');
    assert.equal(e.type,'auto',name);assert.deepEqual([e.before,e.after],[20,15],name);
    assert.ok(prev.remainingMeters>0&&prev.remainingMeters<4,name);
    assert.ok(row.meters>=0&&row.meters<4,name);
    assert.ok(validProgress(r,r.byId[id])>=t.length*.50-0.01,name+' early');
    assert.ok(validProgress(r,r.byId[id])<=t.length*.53,name+' excessive legitimate distance was dropped');
  }
});
test('first damage earns no retroactive credit, racing backward over the same ground cannot pay twice',()=>{
  const r=fixture(),c=place(r,id,420,28);
  c.driver.setInput({throttle:.25});run(r,40);
  assert.equal(stats(r).meters,0);
  applyDamage(r,id,'frontWing',20);
  run(r,20);const old=stats(r).meters,front=validProgress(r,c);
  assert.ok(old>5&&old<20);
  place(r,id,front-12,18); // externally repositioned BACK (also models reverse/recovery)
  c.driver.setInput({throttle:.4});
  while(validProgress(r,c)<front-1) { stepRace(r);assert.equal(stats(r).meters,old); }
  while(validProgress(r,c)<front+2) stepRace(r);
  assert.ok(Math.abs(stats(r).meters - (old + validProgress(r,c)-front))<1e-5);
});
test('grass, manual recover, active ghost and stationary ticks never advance repair; fake checkpoint crossing is clamped',()=>{
  const r=fixture(),c=place(r,id,460,20,10);
  applyDamage(r,id,'frontWing',23);c.session.surface='grass';
  run(r,10);assert.equal(stats(r).meters,0);
  c.driver.setInput({recover:1});stepRace(r);assert.ok(c.ghost);
  c.driver.setInput({throttle:1});run(r,4);assert.equal(stats(r).meters,0);
  c.ghost=false;place(r,id,380,0);c.driver.setInput({});run(r,20);assert.equal(stats(r).meters,0);
  place(r,id,500,30);c.session.lastCp=0;c.session.nextCp=1;
  c.session.anchorDist=0;c.session.dist=500;
  c.driver.setInput({throttle:1});run(r,8);assert.equal(stats(r).meters,0);
});
test('a normal official lap boundary preserves progress; a finished vehicle earns nothing',()=>{
  const r=fixture(),c=place(r,id,harbor.length-3,30);
  applyDamage(r,id,'frontWing',12);creditRepairDistance(r,id,200);
  run(r,18);assert.ok(c.session.lap===1);assert.ok(stats(r).meters>205);
  c.finished=true;const m=stats(r).meters;run(r,20);assert.equal(stats(r).meters,m);
});
test('confirmed rear violation erases only aggressor progress, even with actual timed stewards disabled',()=>{
  for(const [rear,front] of [['car-0','car-1'],['car-1','car-0']])for(const review of [false,true]) {
    const r=fixture();if(review) enableSportingReview(r,{finishReview:true});
    const attacker=place(r,rear,450,45);place(r,front,478,23);
    // No significant performance reduction from 4, yet all 4 points are repairable.
    for(const car of [rear,front]){applyDamage(r,car,'sidepod',4);creditRepairDistance(r,car,100);}
    attacker.driver.setInput({throttle:1});run(r,55);
    assert.ok(r.contact.log.some(x=>x.tick===55&&x.type==='start'));
    assert.equal(stats(r,rear).meters,0);
    assert.equal(stats(r,rear).lastReset.reason,'responsible-rear');
    assert.equal(stats(r,front).lastReset,null);assert.ok(stats(r,front).meters>=100);
    assert.equal(sportingReviewOf(r,rear)?.seconds??0,review?1:0);
  }
});
test('dedicated wall setting is opt-in and uses wall-normal speed, never grass travel; secondary hit is shielded',()=>{
  for(const [limit,pushed] of [[null,false],[20,false],[20,true]]){
    const r=fixture({balance:{wallThreshold:limit}}), c=place(r,id,430,20,harbor.grass+5);
    const s=c.session,h=s.car.heading,p=poseAt(harbor,430);s.surface='grass';
    s.car.vx=Math.cos(h)*10-Math.sin(p.heading)*36;s.car.vy=Math.sin(h)*10+Math.cos(p.heading)*36;
    applyDamage(r,id,'frontWing',12);creditRepairDistance(r,id,200);
    if(pushed)c.contact.last={tick:0};
    run(r,8);
    assert.equal(stats(r).lastReset?.reason??null,limit&&!pushed?'severe-wall':null);
    assert.equal(stats(r).meters,limit&&!pushed?0:200);
  }
});
test('20 oscillations beyond a missed checkpoint cannot refill; clean re-crossing unlocks only new distance',()=>{
  const r=fixture(), cp=harbor.checkpoints[1], c=place(r,id,cp+4,0);
  c.session.lastCp=0;c.session.nextCp=1;c.session.anchorS=0;
  c.session.anchorDist=0;c.session.dist=c.session.s;
  applyDamage(r,id,'frontWing',16);
  // Only the test driver velocity is set here. Keep the same session, car,
  // checkpoints, tick, ledger and world; step the real contact+lap code.
  function travel(target,sign) {
    let n=0;
    while(sign*(target-c.session.s)>0&&n++<200) {
      const p=poseAt(harbor,c.session.s),v=sign*12;
      c.session.car.heading=p.heading;c.session.car.vx=Math.cos(p.heading)*v;c.session.car.vy=Math.sin(p.heading)*v;
      stepRace(r);
    }
    assert.ok(n<200);
  }
  for(let i=0;i<20;i++){travel(cp+7,1);travel(cp+2,-1);}
  assert.equal(c.session.nextCp,1);
  assert.equal(stats(r).meters,0);
  travel(cp-3,-1);
  travel(cp+5,1);
  assert.equal(c.session.lastCp,1);
  assert.ok(stats(r).meters>0&&stats(r).meters<5.3);
  const watermark=validProgress(r,c),paid=stats(r).meters;
  travel(cp+1,-1);travel(watermark-.4,1);
  assert.equal(stats(r).meters,paid);
});
test('a same-tick severe impact cannot use a practically complete half-lap',()=>{
  const r=fixture();
  const a=place(r,id,450,45);place(r,'car-1',478,23);
  applyDamage(r,id,'sidepod',4);
  a.driver.setInput({throttle:1});run(r,54);
  creditRepairDistance(r,id,stats(r).remainingMeters-0.001);
  stepRace(r);
  assert.ok(r.contact.log.some(x=>x.tick===55&&x.type==='start'));
  assert.ok(stats(r).history.every(e=>e.type!=='auto'));
  assert.equal(stats(r).meters,0);
});
