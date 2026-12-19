// Fixed-step integration rehearsal for the nightly AG07 candidate. The 8th
// driver uses the native AI for repeatability; this is not a human or FPS test.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {setDriver} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {augmentationView, isEvolutionRace} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {applyDamage, archivedDamage, damageTrialOptions, enableDamage} from '../js/sim/damage.js';
import {archivedRepair, enableDamageRecovery, readRepair} from '../js/sim/damage-recovery.js';
import {enableSynergies, synergyRaceView, IMPLEMENTED_SYNERGIES} from '../js/sim/synergy-runtime.js';
import {observeCommittedTicks} from './verify-ag07-races.mjs';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {parseRaceSetup,raceCardSeed,raceGridSettings,racePaces,raceStyles} from '../js/ui/race-setup.js';

const read=(n)=>JSON.parse(readFileSync(new URL('../data/'+n,import.meta.url))).tracks;
const tracks={...read('tracks.json'),...read('ag07-courses.json')};
const augLaps=[1,3,5,7];
const me='car-0', fixtureOpponent='car-2';
const safeSeconds = n => Math.round(n*1000)/1000;

function run(trackId,{seed,night,damage,fixture=false}){
 const t=buildTrack(tracks[trackId]);
 const p=new URLSearchParams({seasonSeed:String(seed),launchSeed:'59'});
 const grid=raceGridSettings(p),settings=parseRaceSetup(p),launch=ag07LaunchPlan(p,null);
 const loop=createRaceLoop(t,{order:grid.order,lights:launch.lights, paces:racePaces(settings),styles:raceStyles(),
  catalog30:true,evolution:true,extendedEvolution:night,enableSynergy:night?enableSynergies:null,selectAugments:true,
  selectOpponentAugments:true,selectionSeed:raceCardSeed(grid.seasonSeed,settings.round,launch.seed)});
 const r=loop.race;
 assert.equal(isEvolutionRace(r),true);
 setDriver(r,me,createAiDriver(me,t),{log:false});
 if(damage){
  assert.equal(enableDamage(r,damageTrialOptions('guard')),true);
  assert.equal(enableDamageRecovery(r,{mode:'both',trackLength:t.length,balance:{autoAmount:5}}),true);
 }
 if(fixture){
  assert.ok(damage);
  assert.equal(applyDamage(r,me,'frontWing',75,{source:'night-test-fixture'}),true);
  assert.equal(applyDamage(r,fixtureOpponent,'sidepod',75,{source:'night-test-fixture'}),true);
 }
 const trace=observeCommittedTicks(r),picks=[];
 const reset=()=>{loop.hide();loop.show();loop.frame(0,true,true);};
 reset();
 let frame=0;
 while(!r.byId[me].finished&&r.tick<65000){
  if(loop.selection.held){
   const first=loop.selection.snapshot(),o=first.offer,tick=r.tick;
   assert.equal(first.error,null);assert.equal(o.lap,augLaps[picks.length]);assert.equal(o.candidates.length,3);
   let service=null;
   if(first.emergencyRepair?.canUse&&first.emergencyRepair.before>=35){
    const res=loop.selection.emergencyRepair({offerId:o.id});assert.ok(res.ok);
    service=res.receipt?.part??true;
   }
   const s=loop.selection.snapshot(),cardId=o.candidates.find(x=>x!=='L03');
   assert.deepEqual(s.offer,o);
   assert.equal(first.remainingRerolls-s.remainingRerolls,Number(!!service));
   assert.ok(loop.confirmSelection({offerId:o.id,cardId,actionToken:s.actionToken}).ok);
   assert.equal(r.tick,tick);
   picks.push({lap:o.lap,cardId,offered:[...o.candidates],service});
   reset();frame=0;
  }
  loop.frame(++frame*1000/60,true,true);
 }
 assert.equal(picks.length,4);
 const finish=createRaceFinish(r);
 for(let i=0;i<2000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
 const res=finish.snapshot(),ai=opponentAugmentReport(r);
 assert.equal(res.phase,'complete'); assert.equal(res.result.pointsTotal,39);
 assert.ok(r.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
 assert.deepEqual(ai.errors,[]);assert.equal(ai.receipts.length,28);
 assert.ok(res.result.entries.every(e=>e.augments?.length===4));
 if(trackId!=='harbor-ring')assert.ok(res.result.entries.every(e=>!e.augments.includes('L05')));
 const end=r.cars.map(c=>{
  if(damage){
   const repair=readRepair(r,c.id);
   assert.ok(!repair.target&&!repair.history.length&&!repair.emergencyUses);
  }
  const synergy=synergyRaceView(r,c.id),evolution=augmentationView(r,c.id).finishedEvolutions??[];
  if(night) {
   assert.equal(synergy?.finished,true);
   assert.ok(Object.isFrozen(synergy));
   assert.ok(synergy.completed.every(m=>Object.hasOwn(IMPLEMENTED_SYNERGIES,m.id)&&!m.active));
   assert.ok(new Set(synergy.completed.map(m=>m.id)).size===synergy.completed.length);
   for(const type of ['family','ultimate'])assert.ok(synergy.completed.filter(m=>m.type===type).length<=1);
  }else assert.equal(synergy,null);
  return {id:c.id,evolution,synergy};
 });
 return {track:trackId,night,damage,fixture,seed,cars:r.cars.length,totalLaps:80,points:39,picks,end,
   finishes:res.result.entries.map(e=>({id:e.carId,seconds:safeSeconds(e.finishTime),cards:e.augments})),
   contacts:r.contact.log.filter(e=>e.type==='start').length,damageEvents:archivedDamage(r)?.hits??null,
   serviceUses:archivedRepair(r)?Object.entries(archivedRepair(r)).map(([id,data])=>[id,data.emergencyUses]):[],trace:trace()};
}
const args=process.argv.slice(2), fixture=args.includes('--fixture');
const ident=args.filter(x=>!x.startsWith('--'));
const seedFlag=args.find(x=>x.startsWith('--seed='));
const seed=seedFlag?Number(seedFlag.split('=')[1]):9;
assert.ok(Number.isSafeInteger(seed));
assert.ok(ident.every(x=>Object.hasOwn(tracks,x)));
for(const id of ident.length?ident:Object.keys(tracks)){
 if(args.includes('--pair')){
  const off=run(id,{seed,night:false,damage:false});
  const on=run(id,{seed,night:true,damage:true,fixture});
  console.log(JSON.stringify({id,off,on}));
 }else console.log(JSON.stringify(run(id,{seed,night:true,damage:true,fixture})));
}
