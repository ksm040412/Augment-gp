// Opt-in end-to-end simulation: real 60 Hz physics for 10 consecutive championship races.
// The test delegates steering to the existing AI; no ranks, splits, offers or clock are injected.
import assert from 'node:assert/strict';
import {createChampionship,championshipStandings,upcomingChampionshipRace} from '../js/sim/championship.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref} from '../js/ui/championship-race.js';
import {createChampionshipMemoryStorage,readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {courseTrack} from './find-synergy-seeds.mjs';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {ag07OfficialLegendaryPreset,ag07LegendaryOverrides,ag07StartReactionEnabled} from '../js/ui/ag07-race-options.js';
import {ag07DamagePlan} from '../js/ui/ag07-repair-route.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {setDriver} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,damageOf} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepair} from '../js/sim/damage-recovery.js';
import {augmentationView} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';

const storage=createChampionshipMemoryStorage(), seed=Number(process.argv[2]??982041);
const driver='car-0', season=createChampionship({seed,difficulty:'normal',id:'verify-season'});
assert.ok(saveChampionship(season,{storage,expectedState:null}).ok);
const checks=[], raceSeeds=new Set(), launchSeeds=new Set();
for(let round=1;round<=10;round++){
  const state=readChampionship(storage).state;
  assert.equal(state.results.length,round-1);
  const entry=new URL(championshipRaceHref(state),'https://example.invalid/subpath/');
  const params=entry.searchParams;
  const admission=admitChampionshipRace(params,{storage});
  assert.equal(admission.kind,'race');assert.equal(admission.round.round,round);
  const r=admission.round, track=courseTrack(r.trackId);
  const grid=raceGridSettings(params), setup=parseRaceSetup(params), launch=ag07LaunchPlan(params,null);
  assert.equal(grid.seasonSeed,seed);
  assert.equal(launch.seed,r.launchSeed);
  raceSeeds.add(r.raceSeed);launchSeeds.add(r.launchSeed);
  const flags=ag07CatalogRoute({params,track,course:r.trackId,ag07Ready:true,ag07Route:true});
  const preset=ag07OfficialLegendaryPreset(params,flags.catalog30);
  const mode='candidate', mods=ag07LegendaryOverrides(params,mode,preset);
  assert.equal(preset,'integrated');assert.ok(flags.extendedEvolution);
  assert.ok(ag07StartReactionEnabled(params,{ag07Ready:true,catalog30:flags.catalog30}));
  const damage=ag07DamagePlan(params,{race:true,ag07Ready:true,catalog30:flags.catalog30});
  assert.deepEqual(damage,{enabled:true,profile:'guard',recovery:'both',fixture:null});
  const drive=createRaceLoop(track,{carId:driver,seed:r.raceSeed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),
    lights:launch.lights,selectAugments:true,selectOpponentAugments:true,stage4:flags.stage4,catalog30:flags.catalog30,
    selectionSeed:raceCardSeed(seed,round,r.launchSeed),legendaryTrial:mode,legendaryOverrides:mods,evolution:flags.evolution,extendedEvolution:flags.extendedEvolution,
    enableSynergy:enableSynergies,startReaction:{seed:r.launchSeed,difficulty:setup.difficulty}});
  const race=drive.race;
  assert.deepEqual(race.cars.map(c=>c.id),[...grid.order,driver]);
  assert.ok(enableDamage(race,damageTrialOptions(damage.profile)));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  const finisher=championshipFinisher(admission,{ag07:true,trackId:r.trackId,fullCatalog:flags.catalog30,cardCount:flags.catalogSize+2,
    legendary:preset,synergy:true,extendedEvolution:true,damage:damage.profile,recovery:damage.recovery,stewarding:false,
    launchSeed:launch.seed,race,selection:true,opponentSelection:true});
  assert.equal(race.tick,0);assert.equal(race.finishOrder.length,0);
  assert.equal(drive.selection.snapshot().remainingRerolls,4);
  assert.deepEqual(drive.selection.snapshot().owned,[]);
  assert.equal(opponentAugmentReport(race).receipts.length,7); // each AI owns only its legitimate lap-one pick
  for(const c of race.cars){
    assert.equal(c.session.lap,0);assert.deepEqual(c.session.lapTimes,[]);assert.equal(c.spin.count,0);
    assert.equal(augmentationView(race,c.id).finishedEvolutions?.length??0,0);
    assert.deepEqual(synergyRaceView(race,c.id).completed,[]);
    assert.ok(Object.values(damageOf(race,c.id).parts).every(x=>x===0));
    assert.equal(readRepair(race,c.id).emergencyUses,0);
    assert.equal(readRepair(race,c.id).fraction,0);
  }
  setDriver(race,driver,createAiDriver(driver,track,{pace:1}),{log:false});
  const pickLaps=[];let frame=0, frames=0;
  const reset=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};
  reset();
  while(!race.byId[driver].finished&&race.tick<63000&&++frames<64000){
    if(drive.selection.held){
      const s=drive.selection.snapshot(),o=s.offer;
      assert.ok(o&&!s.error,r.trackId+JSON.stringify(s));
      assert.equal(new Set(o.candidates).size,3);
      pickLaps.push(o.lap);
      assert.ok(drive.confirmSelection({offerId:o.id,cardId:o.candidates[0],actionToken:s.actionToken}).ok);
      reset();
    }
    drive.frame(++frame*1000/60,true,true);
  }
  assert.ok(race.byId[driver].finished,r.trackId+': no player finish at tick '+race.tick);
  assert.deepEqual(pickLaps,[1,3,5,7]);
  const end=createRaceFinish(race);
  for(let j=0;j<751&&end.snapshot().phase==='settling';j++) assert.ok(end.advance()>0);
  const outcome=end.snapshot();
  assert.equal(outcome.phase,'complete',r.trackId);
  const report=opponentAugmentReport(race);
  assert.equal(report.receipts.length,28);assert.deepEqual(report.errors,[]);
  for(const [carId,count] of Object.entries(Object.groupBy(report.receipts,x=>x.carId))) assert.equal(count.length,4,carId);
  const result=outcome.result;
  assert.equal(result.pointsTotal,39);assert.ok(result.entries.every(e=>e.augments.length===4));
  const [a,b]=await Promise.all([finisher(result),finisher(result)]);
  assert.ok(a.ok&&b.ok,r.trackId+JSON.stringify([a,b]));
  assert.equal(admitChampionshipRace(params,{storage}).kind,'archived');
  const saved=readChampionship(storage).state;
  assert.equal(saved.results.length,round);
  assert.equal(championshipStandings(saved).reduce((n,row)=>n+row.points,0),39*round);
  checks.push({round,course:r.trackId,grid:[...grid.order,driver],finishers:8,laps:80,points:39,player:result.entries.find(e=>e.carId===driver),seed:r.raceSeed,launch:launch.seed});
  console.log(JSON.stringify(checks.at(-1)));
}
const done=readChampionship(storage).state, standings=championshipStandings(done);
assert.equal(upcomingChampionshipRace(done),null);assert.equal(championshipRaceHref(done),null);
assert.equal(raceSeeds.size,10);assert.equal(launchSeeds.size,10);
assert.equal(standings.reduce((n,row)=>n+row.points,0),390);
assert.ok(standings.every(e=>e.points<=100));
assert.deepEqual(checks.map(x=>x.course),done.schedule);
console.log(JSON.stringify({season:seed,races:10,finishers:80,vehicleLaps:800,points:390,naturalPlayerChoices:40,aiChoices:280,winner:standings[0].carId}));
