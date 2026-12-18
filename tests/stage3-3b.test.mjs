import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createFixedClock } from '../js/sim/clock.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { gridSlotStart, setDriver, goTickOf } from '../js/sim/race.js';
import { createSession, gridPose } from '../js/sim/session.js';
import { createRaceFinish, getRaceResult } from '../js/sim/race-results.js';
import { augmentationView,grantTrialAugment } from '../js/sim/augment.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createTestDriver } from './helpers/driver.mjs';
import { streamSeed } from '../js/sim/rng.js';
import { raceGridSettings,racePaces,raceStyles } from '../js/ui/race-setup.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const go=goTickOf(),ms=1000/60;
const active=(d)=>augmentationView(d.race,'car-0');
const open=(d)=>d.selection.snapshot().offer;
const confirm=(d,cardId,offerId=open(d)?.id)=>d.confirmSelection({offerId,cardId});
const result=(d)=>getRaceResult(d.race);
function race(seed=1){
  const grid=raceGridSettings(new URLSearchParams({seasonSeed:String(seed)}));
  return createRaceLoop(track,{order:grid.order,styles:raceStyles(),paces:racePaces({round:1,difficulty:'normal'}),
    selectAugments:true,selectionSeed:streamSeed(seed,'race-card:1')});
}
const state=d=>JSON.stringify({tick:d.race.tick,rng:d.race.aiRng.state,contact:d.race.contact.log,
  rank:d.raceInfo().standings,cars:d.race.cars.map(c=>[c.id,c.session.tick,c.session.time,c.session.lapTimes,c.session.car,
    c.session.dist,c.session.held,augmentationView(d.race,c.id)]),clock:d.clock.tick});
const near=(a,b)=>Math.abs(a-b)<1e-9;

test('3-3b explicit stop-after-commit cuts a multi-tick RAF and discards accumulated time',()=>{
  const c=createFixedClock(),ticks=[];
  assert.equal(c.advance(100,t=>{ticks.push(t);return false;}),1);
  assert.equal(c.tick,1);assert.equal(c.alpha,0);
  assert.equal(c.advance(ms,t=>ticks.push(t)),1);
  assert.deepEqual(ticks,[1,2]);
});

test('3-3b pre-start freezes every car, stale confirm is inert; L03 after a reroll commits actual grid/budget',()=>{
  const d=race(6),ordinary=createRaceLoop(track);
  assert.equal(ordinary.selection,null);
  const old=d.race.cars.map(c=>({c,driver:c.driver,s:c.session,body:c.session.car}));
  const before=state(d);
  assert.equal(d.frame(10000,true),0);assert.equal(d.frame(20000,true),0);
  assert.equal(state(d),before);assert.equal(open(d).lap,1);
  const first=open(d),i=first.candidates.findIndex(id=>id!=='L03');
  assert.ok(first.candidates.includes('L03')&&i>=0);
  assert.equal(d.selection.reroll({offerId:first.id,index:i,expectedCardId:first.candidates[i]}).ok,true);
  assert.equal(confirm(d,'L03',first.id).ok,false);
  assert.deepEqual(active(d).cards,[]);
  assert.equal(state(d),before);
  const receipt=confirm(d,'L03').receipt;
  assert.equal(receipt.spentRerolls,3);
  assert.equal(d.selection.snapshot().remainingRerolls,0);
  assert.equal(d.race.byId['car-0'].slot,3);
  assert.equal(d.race.tick,0);
  assert.deepEqual(receipt.gridPlan.order,d.race.cars.map(c=>c.id));
  for(const {c,driver,s,body} of old){
    assert.strictEqual(c,d.race.byId[c.id]);assert.strictEqual(c.driver,driver);assert.strictEqual(c.session,s);assert.strictEqual(c.session.car,body);
    const spot=gridSlotStart(track,c.slot),p=gridPose(track,spot.s,spot.lateral);
    assert.ok(near(p.x,body.x)&&near(p.y,body.y)&&near(p.heading,body.heading));
  }
  assert.deepEqual(active(d).cards.map(c=>c.id),['L03']);
  assert.equal(confirm(d,'L03',first.id).ok,false);
  assert.equal(grantTrialAugment(d.race,'car-0','L03'),false);
  const restored=state(d);assert.equal(d.frame(90000,true),0);assert.equal(state(d),restored);
  assert.equal(d.frame(90000+ms,true),1);assert.equal(d.race.tick,1);
  assert.deepEqual(active(race(6)).cards,[]);
});

test('3-3b real GO schedules C02 and canonical Harbor grants L05 only after confirmation',()=>{
  const d=race(16),x=race(0);
  assert.ok(open(d).candidates.includes('C02'));assert.ok(open(x).candidates.includes('L05'));
  const la=confirm(d,'C02');const lb=confirm(x,'L05');
  assert.ok(la.ok&&lb.ok);
  const launch=active(d).cards[0].progress[0];
  assert.equal(launch.startsAt,go+1);assert.equal(launch.remainingTicks,360);
  const power=active(x).cards[0].progress.find(e=>e.chargeMps!==undefined);
  assert.equal(power.chargeMps,0);assert.equal(power.armed,false);
  let samples={};
  const human=d.race.byId['car-0'].driver;
  const peek=human.peek;
  human.peek=v=>{if([go,go+1,go+360,go+361].includes(v.tick))samples[v.tick]=v.effectiveParams?.engineAccel??DEFAULT_CAR.engineAccel;return peek(v);};
  d.frame(0,true);
  for(let tick=1;tick<=go+361;tick++)d.frame(ms*tick+0.001,true);
  const a=DEFAULT_CAR.engineAccel;
  assert.deepEqual(samples,{[go]:a,[go+1]:a*1.4,[go+360]:a*1.4,[go+361]:a});
});

test('3-3b real 10-lap loop opens four offers, freezes field and effect state, and keeps only player cards in results',()=>{
  const d=race(),pilot=createTestDriver(track,DEFAULT_CAR),picked=[],ticks=[],inputs=[];
  let now=0;
  while(!d.race.byId['car-0'].finished&&d.race.tick<45000){
    if(d.selection.held){
      const o=open(d);assert.ok(o);
      const snapshot=state(d),deadline=now+6500;
      assert.equal(d.frame(deadline,true),0);assert.equal(state(d),snapshot);
      assert.equal(d.race.tick,d.selection.snapshot().stopTick);
      assert.equal(d.clock.tick,d.race.tick);
      picked.push(o.lap);ticks.push(d.race.tick);
      const id=o.candidates.find(k=>k!=='L02'&&k!=='L03')??o.candidates[0];
      const poses=d.race.cars.map(c=>[c.session.car.x,c.session.car.y,c.session.car.vx,c.session.car.vy]);
      assert.ok(confirm(d,id).ok);
      assert.deepEqual(d.race.cars.map(c=>[c.session.car.x,c.session.car.y,c.session.car.vx,c.session.car.vy]),poses);
      assert.equal(confirm(d,id,o.id).ok,false);
      now=deadline;assert.equal(d.frame(now,true),0);
      if(o.lap>1)assert.equal(d.poses().prev,d.poses().cur);
    }
    const command=pilot(d.session);inputs.push(command);d.playInputs([command]);
    now+=ms;d.frame(now,true,true);
  }
  assert.deepEqual(picked,[1,3,5,7]);assert.equal(ticks[0],0);
  assert.equal(d.session.lap,10);assert.equal(inputs.length,d.race.tick);
  const finish=createRaceFinish(d.race);
  while(finish.snapshot().phase==='settling')finish.advance();
  assert.equal(d.race.finishOrder.length,8);assert.equal(result(d).pointsTotal,39);
  assert.strictEqual(result(d),result(d));
  assert.equal(result(d).entries.find(c=>c.carId==='car-0').augments.length,4);
  assert.ok(result(d).entries.filter(c=>c.carId!=='car-0').every(c=>!c.augments));
  assert.equal(active(d).cards.length,0);
  assert.equal(d.selection.held,false);
});

test('3-3b invalid seam/reverse/recovery are inert; a valid close checks the actual lap ledger',()=>{
  const d=race(16);assert.ok(confirm(d,'C02').ok);
  let t=0;d.frame(0,true);
  for(let i=0;i<go;i++){t+=ms;d.frame(t,true);}
  const s=d.session;
  function put(sAt,speed,nextCp){
    const p=poseAt(track,sAt);
    Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*speed,vy:Math.sin(p.heading)*speed,yaw:0});
    Object.assign(s,{s:sAt,index:p.index,lateral:0,halfWidth:p.halfWidth,nextCp,lastCp:(nextCp+15)%16,started:true,lap:1,lapTimes:[40]});
  }
  function one(delta=ms){
    t+=delta;return d.frame(t,true,true);
  }
  put(track.length-.25,27,10);one();
  assert.equal(s.lap,1);assert.equal(d.selection.held,false);
  put(.25,-27,0);one();
  assert.equal(s.lap,1);assert.equal(d.selection.held,false);
  put(track.length-.25,27,0);d.requestRecover();one();
  assert.equal(s.lap,1);assert.equal(d.selection.held,false);
  put(track.length-.25,27,0);
  assert.equal(one(5*ms),1);
  assert.equal(s.lap,2);assert.equal(open(d).lap,3);assert.equal(d.clock.tick,d.race.tick);
  assert.equal(one(5*ms),0);
});
