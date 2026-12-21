// Actual fixed 60 Hz race and scoring, not fixture ranks. The QA pilot only
// suggests manual input for car-0; the original human controller stays bound.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createChampionship,championshipStandings} from '../js/sim/championship.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref} from '../js/ui/championship-race.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {sessionView} from '../js/sim/session.js';
import {goTickOf} from '../js/sim/race.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {tireSnapshot} from '../js/sim/tires.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';

for (const tiresTrial of [false,true])test('restored '+(tiresTrial?'tire trial':'official')+' race yields one isolated 39-point classification on the original admitted object',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v))};
  const season=createChampionship({seed:93,difficulty:'normal',id:'restore-score'}),scope={tiresTrial};
  if(tiresTrial)assert.ok(saveChampionship(season,{storage,expectedState:null}).ok);
  assert.ok(saveChampionship(season,{storage,...scope,expectedState:null}).ok);
  const params=new URL(championshipRaceHref(season,readChampionship(storage,scope).branchId,scope),'https://example.invalid/').searchParams;
  const admission=admitChampionshipRace(params,{storage});assert.equal(admission.kind,'race');
  const pilot=createAiDriver('car-0',courseTrack(admission.round.trackId),{pace:1});
  const build=(onCheckpoint,a=admission,p=params)=>{
    const r=a.round,track=courseTrack(r.trackId),setup=parseRaceSetup(p),launch=ag07LaunchPlan(p,null);
    const drive=createRaceLoop(track,{carId:'car-0',seed:r.raceSeed,order:raceGridSettings(p).order,paces:racePaces(setup),styles:raceStyles(),
      lights:launch.lights,selectAugments:true,selectOpponentAugments:true,catalog30:true,
      selectionSeed:raceCardSeed(r.seasonSeed,r.round,r.launchSeed),legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'},
      evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,
      tireTrial:tiresTrial?{profile:'balanced',round:r.round,seasonSeed:r.seasonSeed}:null,startReaction:{seed:r.launchSeed,difficulty:setup.difficulty}});
    const race=drive.race;assert.equal(race.tick,0);
    assert.ok(enableDamage(race,damageTrialOptions('guard')));
    assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
    const finish=championshipFinisher(a,{tiresTrial,ag07:true,trackId:r.trackId,fullCatalog:true,cardCount:r.trackId==='harbor-ring'?32:31,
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
  choose(a);if(tiresTrial)assert.equal(a.drive.confirmTires('soft'),true);
  for(let j=0;j<18_000&&!a.drive.selection.held;j++)a.step(ask(a));
  const offer=a.drive.selection.snapshot().offer;assert.equal(offer?.lap,3);
  assert.ok(a.drive.selection.reroll({offerId:offer.id,index:0,expectedCardId:offer.candidates[0]}).ok);
  assert.equal(saved?.lap,3);
  const b=build();
  await b.checkpoint.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}});
  if(tiresTrial){
    assert.deepEqual(tireSnapshot(b.race),tireSnapshot(a.race));
    assert.ok(tireSnapshot(b.race).byId['car-0'].wear>0);
    assert.equal(b.drive.confirmTires('hard'),false,'resume is not a free tire change');
  }
  assert.equal(b.drive.race,b.race);assert.equal(b.race.byId['car-0'].driver.type,'human');
  assert.equal(b.drive.selection.snapshot().remainingRerolls,a.drive.selection.snapshot().remainingRerolls);
  const choices=[];
  for(let j=0;j<60_000&&!b.race.byId['car-0'].finished;j++){
    if(b.drive.selection.held){choices.push(b.drive.selection.snapshot().offer.lap);choose(b);}
    b.step(ask(b));
  }
  assert.deepEqual(choices,[3,5,7]);assert.ok(b.race.byId['car-0'].finished,'QA pilot completed the course');
  const end=createRaceFinish(b.race);
  for(let n=0;n<750&&end.snapshot().phase==='settling';n++)end.advance();
  const result=end.snapshot().result;assert.equal(result?.pointsTotal,39);
  assert.ok(b.race.cars.every(c=>c.finished&&c.session.lap===10));
  assert.equal(opponentAugmentReport(b.race).receipts.length,28);
  assert.ok(result.entries.every(x=>x.augments.length===4));
  const results=await Promise.all([b.finish(result),b.finish(result)]);
  assert.ok(results.every(x=>x.ok));const endState=readChampionship(storage,scope);
  assert.equal(endState.state.results.length,1);
  assert.equal(admitChampionshipRace(params,{storage}).kind,'archived');
  assert.equal(championshipStandings(endState.state).reduce((sum,c)=>sum+c.points,0),39);
  if(tiresTrial){
    assert.equal(readChampionship(storage).state.results.length,0,'official same-ID ledger earns no trial points');
    assert.equal(new URL(results[0].href,'https://example.invalid').searchParams.get('tires'),'1');
    const rows=endState.state.results[0].result.entries;
    for(const e of rows){
      const real=tireSnapshot(b.race).byId[e.carId];
      assert.equal(e.tire.compound,real.compound);assert.equal(e.tire.remaining,100-real.wear);
    }
    const p=new URL(championshipRaceHref(endState.state,endState.branchId,scope),'https://example.invalid').searchParams;
    const a2=admitChampionshipRace(p,{storage});assert.equal(a2.kind,'race');assert.equal(a2.round.trackId,'aero-field');
    const fresh=build(undefined,a2,p);choose(fresh);assert.equal(fresh.drive.tirePending,true);
    assert.equal(tireSnapshot(fresh.race),null);assert.equal(fresh.drive.confirmTires('hard'),true);
    for(const t of Object.values(tireSnapshot(fresh.race).byId))assert.equal(t.wear,0);
  }
});
