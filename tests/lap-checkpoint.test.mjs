import test from 'node:test';
import assert from 'node:assert/strict';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,serializeDamage,applyDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,serializeRepair} from '../js/sim/damage-recovery.js';
import {augmentationView} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {raceView,goTickOf} from '../js/sim/race.js';
import {sessionView} from '../js/sim/session.js';
const track=courseTrack('harbor-ring');
function run(callback,seed=59371,{selectionSeed=19,damageFixture=false}={}){
 const drive=createRaceLoop(track,{seed,selectAugments:true,selectOpponentAugments:true,catalog30:true,evolution:true,
   extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed:59,difficulty:'normal'},selectionSeed});
 enableDamage(drive.race,damageTrialOptions('guard'));enableDamageRecovery(drive.race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
 if(damageFixture)applyDamage(drive.race,drive.carId,'frontWing',95); // explicit Node-only identical initial fixture
 const ctl=drive.enableLapCheckpoints({onCheckpoint:callback,onError(e){throw e;}});
 return {drive,ctl};
}
function pick(d){
 const s=d.selection.snapshot(),o=s.offer;assert.ok(o);
 assert.ok(d.confirmSelection({offerId:o.id,cardId:o.candidates[0],actionToken:s.actionToken}).ok);
}
const clocks=new WeakMap();
function next(d,frame){
 let at=clocks.get(d)||0;
 if(!clocks.has(d)){d.frame(at,true);clocks.set(d,at);}
 d.setInput(frame);const before=d.race.tick;
 for(let i=0;i<2&&d.race.tick===before;i++){at+=1000/60;d.frame(at,true);}
 clocks.set(d,at);assert.equal(d.race.tick,before+1);
}
function state(d){
 const {race:r}=d;
 return JSON.parse(JSON.stringify({world:raceView(r),cards:r.cars.map(c=>[c.id,augmentationView(r,c.id),synergyRaceView(r,c.id),r.launchReaction.view(c.id)]),
  damage:serializeDamage(r),repair:serializeRepair(r),rng:r.aiRng.state,opponents:opponentAugmentReport(r).cars},
  (k,v)=>['raceId','offerId'].includes(k)?undefined:v));
}
const offerKey=d=>{const s=d.selection.snapshot();return [s.offer?.revision,s.offer?.candidates,s.owned,s.remainingRerolls,s.stopTick,s.actionToken!==null];};
test('checkpoint structural bounds and fresh activation/decision scopes; changing setup or witness cannot be accepted',async()=>{
 const d=run(),first=d.ctl.snapshot();assert.ok(validLapCheckpoint(first));
 assert.equal(validLapCheckpoint({...first,rows:[['f',99999999,0,0,0,0]]}),false);
 assert.equal(validLapCheckpoint({...first,rows:[['s',99999,0,0]]}),false);
 assert.equal(validLapCheckpoint({...first,rows:[['e','R01'],['BOGUS']]}),false);
 await assert.rejects(run(null,4).ctl.restore(first));
 await assert.rejects(run().ctl.restore({...first,witness:(first.witness+1)>>>0}));
 const other=run();assert.equal(await other.ctl.restore(JSON.parse(JSON.stringify(first))),true);
 assert.notEqual(other.drive.selection.snapshot().offer.id,d.drive.selection.snapshot().offer.id);
 assert.deepEqual(offerKey(other.drive),offerKey(d.drive));
});
test('authoritative lap 2 and actual lap 3 reroll: normalized human frames preserve all eight cars for 600 ticks',async()=>{
 const fixture=(cb)=>run(cb,59371,{damageFixture:true});
 const markers={};const original=fixture((v,reason)=>{markers[v.lap+':'+reason]=v;});
 const {drive:d}=original,ai=createAiDriver(d.carId,track,{pace:1});
 const input=()=>{
    const r=d.race,c=r.byId[d.carId],tick=r.tick+1;
    const f=ai.next({carId:c.id,tick,state:sessionView(c.session),lead:carAhead(r,c),traffic:nearbyTraffic(r,c)});
    if(tick<=goTickOf(r.lights)+11)return {...f,throttle:0};
    return f;
 };
 pick(d);
 while(d.session.lap<2&&d.race.tick<15000){
    if(d.race.tick===goTickOf(d.race.lights)-3){
      // Event timestamps cross a 30 FPS renderer batch. A cancelled pre-GO
      // edge must not launch the car; re-press is the sole valid edge.
      d.setInput({throttle:1,atMs:clocks.get(d)+45});d.clearStartInput();
    }
    next(d,input());
    if(d.session.lap===1&&markers['2:lap']?.tick===d.race.tick){
      const saved=markers['2:lap'];assert.ok(validLapCheckpoint(saved));const b=fixture();
      assert.ok(await b.ctl.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}}));
      assert.equal(b.drive.clock.tick,d.race.tick);assert.deepEqual(state(d),state(b.drive));
      for(let j=0;j<600;j++){const f=input();next(d,f);next(b.drive,f);}
      assert.deepEqual(state(d),state(b.drive),'all poses (exact), rank, timers, selection and AI');
    }
 }
 assert.ok(markers['2:lap']);assert.equal(d.selection.snapshot().offer?.lap,3);
 const s=d.selection.snapshot(),o=s.offer;const ix=o.rerollLocks.findIndex(l=>!l);assert.ok(ix>=0);
 assert.ok(d.selection.reroll({offerId:o.id,index:ix,expectedCardId:o.candidates[ix]}).ok);
 const saved=markers['3:reroll'];assert.ok(validLapCheckpoint(saved));
 const beforeService=fixture();await beforeService.ctl.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}});
 assert.deepEqual(offerKey(d),offerKey(beforeService.drive));
 const v=d.selection.snapshot(), candidates=[...v.offer.candidates], before=serializeDamage(d.race).cars[d.carId].frontWing;
 assert.ok(d.selection.emergencyRepair({offerId:v.offer.id}).ok);
 assert.equal(serializeDamage(d.race).cars[d.carId].frontWing,Math.max(0,before-30));
 assert.equal(d.selection.snapshot().remainingRerolls,v.remainingRerolls-1);assert.deepEqual(d.selection.snapshot().offer.candidates,candidates);
 const repaired=markers['3:repair'];assert.ok(validLapCheckpoint(repaired));
 const b=fixture();await b.ctl.restore(JSON.parse(JSON.stringify(repaired)),{yieldTask:async()=>{}});
 assert.equal(b.drive.selection.emergencyRepair({offerId:b.drive.selection.snapshot().offer.id}).ok,false);
 assert.deepEqual(offerKey(d),offerKey(b.drive));assert.deepEqual(state(d),state(b.drive));
 pick(d);pick(b.drive);
 for(let j=0;j<600;j++){const f=input();next(d,f);next(b.drive,f);}
 assert.deepEqual(state(d),state(b.drive),'lap 3 selection/RNG/AI replay, 600 identical real 60 Hz inputs');
});

test('natural L03 first offer restores owner-bound grid move and reroll spend once at tick zero',async()=>{
 // The seed is found from real, non-rerolled offers; no card or grid injection.
 let drive,selectionSeed;
 for(let i=1;i<=256;i++){
   const v=run(null,59371,{selectionSeed:i});
   if(v.drive.selection.snapshot().offer.candidates.includes('L03')){drive=v;selectionSeed=i;break;}
 }
 assert.ok(drive);const a=drive.drive,s=a.selection.snapshot();
 assert.ok(a.confirmSelection({offerId:s.offer.id,cardId:'L03',actionToken:s.actionToken}).ok);
 const saved=drive.ctl.snapshot();assert.equal(saved.tick,0);assert.equal(a.race.byId[a.carId].slot,3);
 const b=run(null,59371,{selectionSeed});await b.ctl.restore(JSON.parse(JSON.stringify(saved)));
 assert.equal(b.drive.race.byId[b.drive.carId].slot,3);assert.deepEqual(state(a),state(b.drive));
 assert.equal(b.drive.selection.snapshot().remainingRerolls,0);assert.deepEqual(b.drive.selection.snapshot().owned,['L03']);
 assert.equal(b.drive.confirmSelection({offerId:s.offer.id,cardId:'L03'}).ok,false);
});
