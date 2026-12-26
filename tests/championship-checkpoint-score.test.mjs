// Actual fixed 60 Hz race and scoring, not fixture ranks. The QA pilot only
// suggests manual input for car-0; the original human controller stays bound.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createChampionship,championshipStandings} from '../js/sim/championship.js';
import {createChampionshipMemoryStorage,readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref} from '../js/ui/championship-race.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {INTEGRATED_FACTORS} from '../js/ui/ag07-race-options.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {sessionView} from '../js/sim/session.js';
import {goTickOf,setDriver} from '../js/sim/race.js';
import {createStationaryDriver} from '../js/sim/drivers.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';

// late: 마지막 랩에 멈춰 세운 AI. 플레이어 완주 뒤 30초 안에 못 들어와 리타이어한다.
for(const late of [[],['car-1','car-2']])test('restored official race yields exactly one '+(late.length?'39-point classification with two retirements':'39-point classification')+' with the original admitted object',async()=>{
  const storage=createChampionshipMemoryStorage(), season=createChampionship({seed:93,difficulty:'normal',id:'restore-score'});
  assert.ok(saveChampionship(season,{storage,expectedState:null}).ok);
  const params=new URL(championshipRaceHref(season,readChampionship(storage).branchId),'https://example.invalid/').searchParams;
  const admission=admitChampionshipRace(params,{storage});assert.equal(admission.kind,'race');
  const r=admission.round,track=courseTrack(r.trackId),setup=parseRaceSetup(params),launch=ag07LaunchPlan(params,null),pilot=createAiDriver('car-0',track,{pace:1});
  const build=onCheckpoint=>{
    const drive=createRaceLoop(track,{carId:'car-0',seed:r.raceSeed,order:raceGridSettings(params).order,paces:racePaces(setup),styles:raceStyles(),
      lights:launch.lights,selectAugments:true,selectOpponentAugments:true,catalog30:true,
      selectionSeed:raceCardSeed(r.seasonSeed,r.round,r.launchSeed),legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS,
      evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed:r.launchSeed,difficulty:setup.difficulty}});
    const race=drive.race;assert.equal(race.tick,0);
    assert.ok(enableDamage(race,damageTrialOptions('guard')));
    assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
    const finish=championshipFinisher(admission,{ag07:true,trackId:r.trackId,fullCatalog:true,cardCount:32,
      legendary:'integrated',synergy:true,extendedEvolution:true,damage:'guard',recovery:'both',stewarding:false,
      launchSeed:launch.seed,race,selection:true,opponentSelection:true});
    const checkpoint=drive.enableLapCheckpoints({onCheckpoint,onError:e=>{throw e;}});
    let now=0;drive.frame(0,true,true);
    return {drive,race,finish,checkpoint,step(f){drive.setInput(f);drive.frame(++now*1000/60,true,true);}};
  };
  const ask=(x)=>{
    const c=x.race.byId['car-0'], tick=x.race.tick+1;
    const f=pilot.next({carId:c.id,tick,state:sessionView(c.session),lead:carAhead(x.race,c),traffic:nearbyTraffic(x.race,c)});
    return tick<=goTickOf(x.race.lights)+11?{...f,throttle:0}:f;
  };
  const choose=(x)=>{const s=x.drive.selection.snapshot();assert.ok(s.offer);assert.ok(x.drive.confirmSelection({
    offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken,
  }).ok);};
  let saved;
  const a=build((p,reason)=>{if(reason==='reroll')saved=p;});
  choose(a);
  for(let j=0;j<18_000&&!a.drive.selection.held;j++)a.step(ask(a));
  const offer=a.drive.selection.snapshot().offer;assert.equal(offer?.lap,3);
  assert.ok(a.drive.selection.reroll({offerId:offer.id,index:0,expectedCardId:offer.candidates[0]}).ok);
  assert.equal(saved?.lap,3);
  const b=build();
  await b.checkpoint.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}});
  assert.equal(b.drive.race,b.race);assert.equal(b.race.byId['car-0'].driver.type,'human');
  assert.equal(b.drive.selection.snapshot().remainingRerolls,a.drive.selection.snapshot().remainingRerolls);
  const choices=[];
  for(let j=0;j<60_000&&!b.race.byId['car-0'].finished;j++){
    if(b.drive.selection.held){choices.push(b.drive.selection.snapshot().offer.lap);choose(b);}
    if(b.race.byId['car-0'].session.lap===9)for(const id of late)if(b.race.byId[id].driver.type==='ai')setDriver(b.race,id,createStationaryDriver(id),{log:false});
    b.step(ask(b));
  }
  assert.deepEqual(choices,[3,5,7]);assert.ok(b.race.byId['car-0'].finished,'QA pilot completed the course');
  const end=createRaceFinish(b.race);
  for(let n=0;n<750&&end.snapshot().phase==='settling';n++)end.advance();
  const result=end.snapshot().result;assert.equal(result?.pointsTotal,39);
  assert.ok(b.race.cars.every(c=>late.includes(c.id)?!c.finished:c.finished&&c.session.lap===10));
  assert.deepEqual(result.entries.filter(e=>e.retired).map(e=>[e.points,e.finishTime]),late.length?[[2,null],[1,null]]:[]);assert.deepEqual(result.entries.filter(e=>e.retired).map(e=>e.carId).sort(),late);
  if(late.length){assert.deepEqual(result.entries.slice(6).map(e=>e.retired),[true,true]);assert.equal(b.race.tick,b.race.byId['car-0'].finishTick+1800);}
  assert.equal(opponentAugmentReport(b.race).receipts.length,28);
  assert.ok(result.entries.every(x=>x.augments.length===4));
  const results=await Promise.all([b.finish(result),b.finish(result)]);
  assert.ok(results.every(x=>x.ok));assert.equal(readChampionship(storage).state.results.length,1);
  const playerPoints=championshipStandings(readChampionship(storage).state).find(c=>c.carId==='car-0').points;
  assert.ok(results.every(x=>x.seasonPoints===playerPoints),'display receipt must reflect confirmed cumulative player points');
  assert.equal(admitChampionshipRace(params,{storage}).kind,'archived');
  assert.equal(championshipStandings(readChampionship(storage).state).reduce((sum,c)=>sum+c.points,0),39);
  assert.deepEqual(readChampionship(storage).state.results[0].result.entries.map(e=>[e.carId,e.rank,e.points,e.finishTime,!!e.retired]),result.entries.map(e=>[e.carId,e.rank,e.points,e.finishTime,!!e.retired]));
});
