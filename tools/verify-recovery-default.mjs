// Native 60 Hz comparison: actual 30/29-card races, evolution on, same grid and seeds.
// No fixture unless --fixture is requested; fixture never modifies pose, clock or inputs.
import assert from 'node:assert/strict';
import { inspectInventory, observeCommittedTicks } from './verify-ag07-races.mjs';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { setDriver, validProgress } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { buildTrack } from '../js/sim/track.js';
import { archivedDamage, applyDamage, damageTrialOptions, enableDamage } from '../js/sim/damage.js';
import { archivedRepair, enableDamageRecovery, readRepair } from '../js/sim/damage-recovery.js';
import { isEvolutionRace, augmentationView } from '../js/sim/augment.js';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { raceGridSettings, raceCardSeed, parseRaceSetup, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { sportingReviewOf } from '../js/sim/sporting-review.js';

const player='car-0', ai='car-2';
const sampleLap=[.20,2.30,4.30,7.25];
const round=(x)=>+x.toFixed(3);

function run(course, on, {fixture=false, autoAmount=5, seed=9}={}) {
  const track=buildTrack(course.definition), query=new URLSearchParams({seasonSeed:String(seed),launchSeed:'59'}),
    grid=raceGridSettings(query), setup=parseRaceSetup(query), launch=ag07LaunchPlan(query,null);
  const drive=createRaceLoop(track,{catalog30:true,evolution:true,selectAugments:true,selectOpponentAugments:true,
    order:grid.order, paces:racePaces(setup), styles:raceStyles(), lights:launch.lights,
    selectionSeed:raceCardSeed(grid.seasonSeed,setup.round,launch.seed)});
  const race=drive.race, a=race.byId[player];
  assert.equal(isEvolutionRace(race),true);
  assert.equal(sportingReviewOf(race,player),null);
  setDriver(race,player,createAiDriver(player,track),{log:false});
  if(on){
    assert.ok(enableDamage(race,damageTrialOptions('guard')));
    assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount}}));
  }
  const trace=observeCommittedTicks(race), choices=[], injections=[];
  let frame=0;
  const resetClock=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};
  resetClock();
  while(!a.finished&&race.tick<60000){
    if(drive.selection.held){
      const s=drive.selection.snapshot(), o=s.offer;
      assert.equal(s.error,null); assert.equal(o.lap,[1,3,5,7][choices.length]);
      assert.equal(o.candidates.length,3);
      const cardId=o.candidates.find(id=>id!=='L03');
      const tick=race.tick; let service=false;
      if(s.emergencyRepair?.canUse&&s.emergencyRepair.before>=35){
        assert.ok(drive.selection.emergencyRepair({offerId:o.id}).ok);
        service=true;
      }
      const next=drive.selection.snapshot();
      assert.deepEqual(next.offer,o);
      assert.equal(next.remainingRerolls,s.remainingRerolls-Number(service));
      assert.ok(drive.confirmSelection({offerId:o.id,cardId,actionToken:next.actionToken}).ok);
      assert.equal(race.tick,tick);
      choices.push({lap:o.lap,cardId,offer:[...o.candidates],service});
      resetClock();
    }
    if(fixture&&injections.length<sampleLap.length&&validProgress(race,a)>=track.length*sampleLap[injections.length]){
      for(const [id,part] of [[player,'frontWing'],[ai,'sidepod']])assert.ok(applyDamage(race,id,part,48,{source:'balance-fixture'}));
      injections.push(race.tick);
    }
    drive.frame(++frame*1000/60,true,true);
  }
  assert.equal(choices.length,4);
  if(fixture)assert.equal(injections.length,sampleLap.length);
  const finish=createRaceFinish(race);
  for(let i=0;i<2000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
  const done=finish.snapshot(), aiReport=opponentAugmentReport(race), archival=archivedRepair(race), damage=archivedDamage(race);
  assert.equal(done.phase,'complete'); assert.equal(done.result.pointsTotal,39);
  assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
  assert.equal(aiReport.receipts.length,28); assert.deepEqual(aiReport.errors,[]);
  if(on){
    assert.ok(archival&&damage);
    for(const {id} of race.cars){const row=readRepair(race,id);assert.equal(row.target,null);assert.equal(row.history.length,0);assert.equal(row.emergencyUses,0);}
  } else assert.equal(archival,null);
  assert.equal(sportingReviewOf(race,player),null);
  const level=(id)=>Object.values(damage?.cars[id]?.parts??{}).reduce((sum,n)=>sum+n,0);
  const repair=(id)=>(archival?.[id]?.history??[]).reduce((sum,e)=>sum+(e.type==='reset'?0:e.before-e.after),0);
  const telemetry=trace();
  return {on,autoAmount,fixture,course:course.id,seed,targets:[player,ai],
     finishes:8,laps:80,points:done.result.pointsTotal,choices,injections,
     evolutionCount:race.cars.reduce((n,c)=>n+(augmentationView(race,c.id).finishedEvolutions??[]).filter(x=>x.evolved).length,0),
     damageHits:damage?.hits??0, recovered:[repair(player),repair(ai)], terminalDamage:[level(player),level(ai)],
     contacts:race.contact.log.filter(e=>e.type==='start').length, spins:race.cars.reduce((n,c)=>n+c.spin.count,0),
     recoveries:race.cars.reduce((n,c)=>n+c.session.recoveries,0), aiEmergency:aiReport.receipts.filter(x=>x.emergencyRepair).length,
     result:done.result.entries.map(e=>({id:e.carId,t:round(e.finishTime),cards:e.augments})),trace:telemetry};
}

const fixture=process.argv.includes('--fixture');
const ids=process.argv.slice(2).filter(s=>!s.startsWith('--'));
for(const course of inspectInventory().filter(c=>!ids.length||ids.includes(c.id))){
  if(fixture) {for(const autoAmount of [8,5])console.log(JSON.stringify(run(course,true,{fixture,autoAmount})));continue;}
  const off=run(course,false), on=run(course,true);
  if(!on.damageHits){assert.deepEqual(on.trace,off.trace);assert.deepEqual(on.result,off.result);}
  console.log(JSON.stringify({course:course.id,identicalNoDamage:!on.damageHits,off,on}));
}
