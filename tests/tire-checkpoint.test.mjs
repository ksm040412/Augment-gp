// Real 60Hz journal replay, no imported poses, RNG or wear overwrites.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {validLapCheckpoint,LAP_CHECKPOINT_RULES,TIRE_LAP_CHECKPOINT_RULES} from '../js/sim/lap-checkpoint.js';
import {tireSnapshot,tireView} from '../js/sim/tires.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {createAiDriver} from '../js/sim/ai.js';
import {raceView,goTickOf} from '../js/sim/race.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {sessionView} from '../js/sim/session.js';
import {enableDamage,damageTrialOptions,serializeDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,serializeRepair} from '../js/sim/damage-recovery.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
const track=courseTrack('harbor-ring');
const trial={profile:'balanced',seasonSeed:86161,round:1};
function build(tireTrial=trial,onCheckpoint){
 const d=createRaceLoop(track,{seed:1,selectionSeed:19,selectAugments:true,selectOpponentAugments:true,catalog30:true,
   legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,
   enableSynergy:enableSynergies,startReaction:{seed:59,difficulty:'normal'},tireTrial});
 enableDamage(d.race,damageTrialOptions('guard'));
 enableDamageRecovery(d.race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
 const cp=d.enableLapCheckpoints({onCheckpoint,onError(error){throw error;}});
 let now=0;
 return {d,cp,step(f){
   const n=d.race.tick;d.setInput(f);
   for(let i=0;i<2&&d.race.tick===n;i++)d.frame(now+=1000/60,true,true);
   assert.equal(d.race.tick,n+1);
 }};
}
function equip(d){
 const s=d.selection.snapshot();
 assert.ok(d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
}
const replay=(x,p)=>x.cp.restore(JSON.parse(JSON.stringify(p)),{yieldTask:async()=>{}});
const world=x=>{const r=x.d.race;return [raceView(r),r.aiRng.state,tireSnapshot(r),serializeDamage(r),serializeRepair(r)];};

test('staging journal allows augment then a single immutable set; its two boundaries restore without consuming any wear',async()=>{
 const x=build();assert.equal(x.cp.snapshot().rules,TIRE_LAP_CHECKPOINT_RULES);assert.ok(x.d.tirePending);
 assert.equal(x.d.confirmTires('soft'),false);
 equip(x.d);const pending=x.cp.snapshot();
 assert.ok(validLapCheckpoint(pending));assert.equal(pending.rows.some(r=>r[0]==='t'),false);
 for(let ms=0;ms<=1000;ms+=100)x.d.frame(ms,true);
 assert.equal(x.d.race.tick,0);
 const y=build();await replay(y,pending);assert.equal(y.d.race.tick,0);assert.ok(y.d.tirePending);
 assert.equal(x.d.confirmTires('bad'),false);
 assert.equal(x.d.confirmTires('hard'),true);
 assert.equal(x.d.confirmTires('soft'),false);
 const p=x.cp.snapshot();
 assert.ok(validLapCheckpoint(p));assert.equal(p.rows.filter(r=>r[0]==='t').length,1);
 const resumed=build();await replay(resumed,p);
 assert.equal(resumed.d.tirePending,false);
 assert.equal(tireView(resumed.d.race,resumed.d.carId).compound,'hard');
 assert.equal(tireView(resumed.d.race,resumed.d.carId).remaining,100);
 assert.deepEqual(world(resumed),world(x));
 for(const rows of [[['t','hard']], [...p.rows,['t','soft']], [...pending.rows,['f',1,0,0,0,0]]])
  assert.equal(validLapCheckpoint({...p,rows}),false);
 const official=build(null), old=official.cp.snapshot();assert.equal(old.rules,LAP_CHECKPOINT_RULES);
 await assert.rejects(replay(build(null),p));
 await assert.rejects(replay(build(),old));
 await assert.rejects(replay(build({...trial,profile:'draft'}),p));
 // Editing a valid compound in the input journal must fail its replay witness.
 await assert.rejects(replay(build(),{...p,rows:p.rows.map(r=>r[0]==='t'?['t','medium']:r)}));
});

test('lap 2 after driving, then 600 identical inputs: all eight compound/wear states and the world match',async()=>{
 let lap;
 const x=build(trial,(p,why)=>{if(p.lap===2&&why==='lap')lap=p;});const d=x.d;
 equip(d);assert.equal(d.confirmTires('soft'),true);
 const pilot=createAiDriver(d.carId,track,{pace:1});
 function input(){
   const r=d.race,c=r.byId[d.carId],tick=r.tick+1;
   const f=pilot.next({carId:c.id,tick,state:sessionView(c.session),lead:carAhead(r,c),traffic:nearbyTraffic(r,c)});
   return tick<=goTickOf(r.lights)+11?{...f,throttle:0}:f;
 }
 while(!lap&&d.race.tick<9000)x.step(input());
 assert.ok(lap);
 assert.ok(tireView(d.race,d.carId).remaining<100);
 const y=build();await replay(y,lap);
 assert.deepEqual(y.cp.snapshot(),lap);
 assert.deepEqual(world(y),world(x));
 for(let n=0;n<600;n++){const f=input();x.step(f);y.step(f);}
 assert.deepEqual(world(y),world(x));
 assert.equal(y.d.confirmTires('hard'),false);
});
