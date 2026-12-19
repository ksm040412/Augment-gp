import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRace } from '../js/sim/race.js';
import { enableDamage, applyDamage, damageOf, endRaceDamage } from '../js/sim/damage.js';
import { enableDamageRecovery, readRepair, readRepairMode, advanceRepairFrontier, creditRepairDistance,
  resetRepairProgress, previewEmergency, commitEmergency, serializeRepair, restoreRepair,
  endRaceRepair, archivedRepair } from '../js/sim/damage-recovery.js';
import { registerRepairBudget } from '../js/sim/repair-budget.js';
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const car = 'car-0', other = 'car-1', arm = 'frontWing';
const mk = (mode='both', balance) => {
  const r=createRace(track);
  assert.ok(enableDamage(r));
  if(mode!=='off') assert.ok(enableDamageRecovery(r,{mode,trackLength:track.length,balance}));
  assert.equal(readRepairMode(r),mode);
  return r;
};
const half=track.length/2;
const p=(r,id=car)=>damageOf(r,id).parts;
const seed=(r,part=arm,amt=56,id=car)=>assert.ok(applyDamage(r,id,part,amt));
test('healthy drive never accrues; after damage only half-track using largest, stable tie and carry',()=>{
 const r=mk();
 assert.equal(creditRepairDistance(r,car,half),false);
 seed(r); seed(r,'rearWing',56);
 seed(r,arm,15,other);
 assert.ok(creditRepairDistance(r,car,half-1));
 assert.equal(p(r).frontWing,56);
 assert.ok(creditRepairDistance(r,car,3));
 assert.deepEqual(p(r),{frontWing:51,rearWing:56,sidepod:0,suspension:0});
 assert.equal(readRepair(r,car).meters,2);
 creditRepairDistance(r,car,half-2);
 assert.equal(p(r).rearWing,51);
 assert.equal(readRepair(r,other).meters,0);
 assert.equal(p(r,other).frontWing,15);
});
test('only applicable modes, raw damage below 10 repairs; unused capacity cannot transfer or bank',()=>{
 const r=mk('auto');
 seed(r,arm,4); seed(r,'sidepod',2);
 assert.equal(damageOf(r,car).damaged,false);
 creditRepairDistance(r,car,half+30);
 assert.equal(p(r).frontWing,0); assert.equal(p(r).sidepod,2);
 assert.equal(readRepair(r,car).meters,30);
 creditRepairDistance(r,car,half);
 assert.equal(p(r).sidepod,0); assert.equal(readRepair(r,car).meters,0);
 assert.equal(previewEmergency(r,car,3),null);
 assert.equal(creditRepairDistance(mk('off'),car,half),false);
 assert.equal(creditRepairDistance(mk('emergency'),car,half),false);
});
test('receipt is one per distinct 3/5/7 step and two per race; preserve progress except fully healed',()=>{
 const r=mk();
 seed(r,arm,86); creditRepairDistance(r,car,half/3);
 const req=(lap,n)=>({part:arm,before:p(r).frontWing,after:Math.max(0,p(r).frontWing-30),
   offerId:'review-'+lap,remainingRerollsBefore:n,remainingRerollsAfter:n-1,lap,tick:r.tick});
 assert.equal(commitEmergency(r,car,1,req(1,4)),false);
 assert.equal(commitEmergency(r,car,3,{...req(3,4),after:0}),false);
 assert.ok(commitEmergency(r,car,3,req(3,4)));
 assert.equal(readRepair(r,car).meters,half/3);
 assert.equal(commitEmergency(r,car,3,req(3,3)),false);
 r.tick=1;
 assert.ok(commitEmergency(r,car,5,req(5,3)));
 assert.equal(commitEmergency(r,car,7,req(7,2)),false);
 assert.equal(p(r).frontWing,26);
 assert.deepEqual(readRepair(r,car).emergencyLaps,[3,5]);
 assert.equal(p(r,other).frontWing,0);
 const small=mk();
 seed(small,arm,22); creditRepairDistance(small,car,half/2);
 assert.ok(commitEmergency(small,car,3,{part:arm,before:22,after:0,offerId:'a',remainingRerollsBefore:4,remainingRerollsAfter:3,lap:3,tick:0}));
 assert.equal(readRepair(small,car).meters,0);
});
test('reset is per vehicle and archived race does not mutate',()=>{
 const r=mk();
 seed(r); seed(r,arm,56,other);
 creditRepairDistance(r,car,80); creditRepairDistance(r,other,160);
 assert.equal(resetRepairProgress(r,car,'light-contact'),false);
 assert.ok(resetRepairProgress(r,car,'responsible-rear'));
 assert.equal(readRepair(r,car).meters,0);
 assert.equal(readRepair(r,other).meters,160);
 assert.equal(readRepair(r,car).lastReset.reason,'responsible-rear');
 const first=r.cars[0];
 first.finished=true; r.finishOrder.push(first.id);
 assert.equal(endRaceRepair(r),false);
 for(const c of r.cars.slice(1)) { c.finished=true; r.finishOrder.push(c.id); }
 assert.ok(endRaceRepair(r)); assert.ok(endRaceDamage(r));
 assert.equal(archivedRepair(r)[car].history[0].reason,'responsible-rear');
 assert.equal(readRepair(r,car).history.length,0);
 assert.equal(creditRepairDistance(r,car,half),false);
 assert.equal(p(r,other).frontWing,0);
});
test('snapshot validates version, all 8 cars, amounts, finite distances, duplicate receipts, and shared budget before changing damage',()=>{
 const r=mk(); seed(r);
 assert.equal(advanceRepairFrontier(r,car,100),null);
 assert.equal(advanceRepairFrontier(r,car,99),100);
 assert.equal(advanceRepairFrontier(r,car,110),100);
 let selector={remainingRerolls:4,history:[],emergencyLaps:[]};
 registerRepairBudget(r,car,()=>selector);
 creditRepairDistance(r,car,half-2);
 r.tick=3;
 const proof={carId:car,part:arm,before:56,after:26,offerId:'x',remainingRerollsBefore:4,remainingRerollsAfter:3,lap:3,tick:3};
 assert.ok(commitEmergency(r,car,3,proof));
 selector={...selector,remainingRerolls:3,emergencyLaps:[3],serviceReceipts:[proof]};
 const original=serializeRepair(r);
 const edits=[s=>{s.v++;},s=>{delete s.cars['car-7'];},s=>{s.damage.cars['car-7'].sidepod=-1;},
   s=>{s.cars[car].meters=Infinity;},s=>{s.cars[car].meters=half;},s=>{s.cars[car].frontier=1e9;},
   s=>{s.cars[car].history.push(s.cars[car].history[0]);},s=>{s.cars[car].budget.remainingRerolls=4;},
   s=>{s.cars[car].history[0].offerId='foreign';},
   s=>{s.cars[car].history[0].remainingRerollsBefore=1;s.cars[car].history[0].remainingRerollsAfter=0;},
   s=>{s.tick++;},s=>{s.cars[car]=null;},s=>{s.damage.cars={};}];
 for(const edit of edits) {
   const bad=structuredClone(original); edit(bad);
   assert.equal(restoreRepair(r,bad),false,edit.toString());
   assert.deepEqual(serializeRepair(r),original);
 }
 seed(r,arm,15); assert.equal(p(r).frontWing,41);
 assert.ok(restoreRepair(r,JSON.parse(JSON.stringify(original))));
 assert.deepEqual(serializeRepair(r),original);
});
test('a snapshot cannot be restored into a different race seed, grid or damage rules',()=>{
 const r=mk(); seed(r);
 const save=serializeRepair(r);
 for(const [raceOptions,damageOptions] of [
   [{seed:879},{}], [{order:[...r.cars.map(c=>c.id).filter(id=>id!==car)].reverse()},{}], [{},{rearVictim:0.1}],
 ]) {
   const target=createRace(track,raceOptions);
   assert.ok(enableDamage(target,damageOptions));
   assert.ok(enableDamageRecovery(target,{mode:'both',trackLength:track.length}));
   assert.equal(restoreRepair(target,save),false);
   assert.equal(p(target).frontWing,0);
 }
});
