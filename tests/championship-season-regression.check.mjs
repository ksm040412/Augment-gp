// Opt-in 5-7 E2E: node tests/championship-season-regression.check.mjs [seasonSeed]
// Real 60 Hz official season, fixed schedule, browser-local store shape in Node.
// QA pilot suggests inputs only; it neither replaces the human driver nor injects
// rank, card, position, time, finish or a scoring object.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createChampionship,championshipStandings,upcomingChampionshipRace} from '../js/sim/championship.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref,isCurrentChampionshipAdmission} from '../js/ui/championship-race.js';
import {openChampionshipCheckpoint,readChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {ag07OfficialLegendaryPreset,ag07LegendaryOverrides,ag07StartReactionEnabled} from '../js/ui/ag07-race-options.js';
import {ag07DamagePlan} from '../js/ui/ag07-repair-route.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {sessionView} from '../js/sim/session.js';
import {goTickOf,raceView} from '../js/sim/race.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,damageOf,serializeDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepair,serializeRepair} from '../js/sim/damage-recovery.js';
import {augmentationView} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';

const seed=Number(process.argv[2]??59371);
assert.ok(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff);
const slot=()=>{
  const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
};
const player='car-0',durable=slot(),temporary=slot();
const sizes=new Map(),encoder=new TextEncoder();
const storage={getItem:(...a)=>durable.getItem(...a),setItem(k,v){
  durable.setItem(k,v);sizes.set(k,encoder.encode(v).byteLength);
},removeItem(k){durable.removeItem(k);sizes.delete(k);}};
const access={durable:storage,temporary};
const season=createChampionship({seed,difficulty:'normal',id:'regression-5-7'});
assert.ok(saveChampionship(season,{storage,expectedState:null}).ok);
const branchId=readChampionship(storage).branchId,done=[],roundSeeds=new Set(),launchSeeds=new Set();
const normalize=(values)=>JSON.parse(JSON.stringify(values,(k,v)=>['raceId','offerId'].includes(k)?undefined:v));
function witness({race}){
  return normalize({world:raceView(race),lab:race.cars.map(c=>[
    c.id,c.session.lapTimes,c.session.held,augmentationView(race,c.id),synergyRaceView(race,c.id),race.launchReaction.view(c.id),
  ]),damage:serializeDamage(race),repair:serializeRepair(race),ai:opponentAugmentReport(race).cars,rng:race.aiRng.state});
}

for(let number=1;number<=10;number++){
  const before=readChampionship(storage);
  assert.equal(before.branchId,branchId);assert.equal(before.state.results.length,number-1);
  const params=new URL(championshipRaceHref(before.state,branchId),'https://test.invalid/Augment-gp/').searchParams;
  let admission=admitChampionshipRace(params,{storage});
  assert.equal(admission.kind,'race');const round=admission.round;assert.equal(round.round,number);
  const course=round.trackId, track=courseTrack(course),grid=raceGridSettings(params),setup=parseRaceSetup(params),launch=ag07LaunchPlan(params,null);
  roundSeeds.add(round.raceSeed);launchSeeds.add(round.launchSeed);
  const flags=ag07CatalogRoute({params,track,course,ag07Ready:true,ag07Route:true});
  const preset=ag07OfficialLegendaryPreset(params,flags.catalog30),profile=ag07DamagePlan(params,{race:true,ag07Ready:true,catalog30:flags.catalog30});
  assert.equal(preset,'integrated');assert.ok(ag07StartReactionEnabled(params,{ag07Ready:true,catalog30:flags.catalog30}));
  assert.ok(flags.extendedEvolution);assert.deepEqual(profile,{enabled:true,profile:'guard',recovery:'both',fixture:null});
  const late=[5,10].includes(number),pilot=createAiDriver(player,track,{pace:1}),chosen=[];
  let lastSave,peakBytes=0,measurement=null,rerolled=false,checkpointStore=openStore(admission);
  function openStore(a){return openChampionshipCheckpoint(a,{access,stillCurrent:()=>isCurrentChampionshipAdmission(a)});}
  function save(payload){
    if(!late)return;
    lastSave=checkpointStore.save(payload).then(write=>{
      assert.equal(write.ok,true,course+' checkpoint write '+JSON.stringify(write));
      peakBytes=Math.max(peakBytes,...Array.from(sizes,([k,v])=>k.includes('.checkpoint.')?v:0));
      return write;
    });
  }
  function build(current){
    const drive=createRaceLoop(track,{carId:player,seed:round.raceSeed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,
      selectAugments:true,selectOpponentAugments:true,stage4:flags.stage4,catalog30:flags.catalog30,selectionSeed:raceCardSeed(seed,number,launch.seed),
      legendaryTrial:'candidate',legendaryOverrides:ag07LegendaryOverrides(params,'candidate',preset),evolution:flags.evolution,
      extendedEvolution:flags.extendedEvolution,enableSynergy:enableSynergies,startReaction:{seed:launch.seed,difficulty:setup.difficulty}});
    const race=drive.race;
    assert.deepEqual(race.cars.map(c=>c.id),[...grid.order,player]);assert.equal(race.tick,0);
    assert.ok(enableDamage(race,damageTrialOptions(profile.profile)));
    assert.ok(enableDamageRecovery(race,{mode:profile.recovery,trackLength:track.length,balance:{autoAmount:5}}));
    const finish=championshipFinisher(current,{ag07:true,trackId:course,fullCatalog:flags.catalog30,cardCount:flags.catalogSize+2,
      legendary:preset,synergy:true,extendedEvolution:true,damage:profile.profile,recovery:profile.recovery,stewarding:false,
      launchSeed:launch.seed,race,selection:true,opponentSelection:true});
    const checkpoint=drive.enableLapCheckpoints({onCheckpoint:late?save:undefined,onError:e=>{throw e;}});
    assert.equal(drive.selection.snapshot().remainingRerolls,4);assert.deepEqual(drive.selection.snapshot().owned,[]);
    assert.equal(opponentAugmentReport(race).receipts.length,7);
    for(const c of race.cars){
      assert.equal(c.session.lap,0);assert.deepEqual(c.session.lapTimes,[]);assert.equal(c.spin.count,0);
      assert.deepEqual(synergyRaceView(race,c.id).completed,[]);
      assert.ok(Object.values(damageOf(race,c.id).parts).every(x=>x===0));
      assert.equal(readRepair(race,c.id).emergencyUses,0);assert.equal(readRepair(race,c.id).fraction,0);
    }
    let frames=0;
    return {race,drive,finish,checkpoint,
      step(f){
        assert.equal(race.byId[player].driver.type,'human');
        drive.setInput(f);const tick=race.tick;
        for(let j=0;j<2&&race.tick===tick;j++)drive.frame(++frames*1000/60,true,true);
        assert.equal(race.tick,tick+1);
      }};
  }
  function input(x){
    const r=x.race,c=r.byId[player],tick=r.tick+1;
    const f=pilot.next({carId:c.id,tick,state:sessionView(c.session),lead:carAhead(r,c),traffic:nearbyTraffic(r,c)});
    return tick<=goTickOf(r.lights)+11?{...f,throttle:0}:f;
  }

  let x=build(admission);
  if(late){assert.equal(checkpointStore.initial.kind,'none');save(x.checkpoint.snapshot());}
  while(!x.race.byId[player].finished&&x.race.tick<60_000){
    if(x.drive.selection.held){
      let s=x.drive.selection.snapshot();const o=s.offer;
      assert.ok(o&&!s.error);assert.equal(new Set(o.candidates).size,3);
      if(late&&o.lap===7&&!rerolled){
        const i=o.rerollLocks.findIndex(reason=>!reason);
        if(i>=0){
          assert.ok(x.drive.selection.reroll({offerId:o.id,index:i,expectedCardId:o.candidates[i]}).ok);
          rerolled=true;s=x.drive.selection.snapshot();
        }
      }
      assert.ok(x.drive.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
      chosen.push(o.lap);
    }
    x.step(input(x));
    if(late&&!measurement&&x.drive.session.lap===8){
      // Latest 9th-lap boundary only, no mutation of the archived season points.
      assert.ok(await lastSave);const saved=readChampionshipCheckpoint(admission,access);
      assert.equal(saved.kind,'checkpoint');assert.equal(saved.payload.lap,9);assert.equal(saved.payload.tick,x.race.tick);
      assert.ok(validLapCheckpoint(saved.payload));assert.equal(readChampionship(storage).state.results.length,number-1);
      const rawEnvelopeBytes=Math.max(...Array.from(sizes,([k,v])=>k.includes('.checkpoint.')?v:0));
      admission=admitChampionshipRace(params,{storage});assert.equal(admission.kind,'race');
      checkpointStore=openStore(admission);assert.deepEqual(checkpointStore.initial.payload,saved.payload);
      const resumed=build(admission);
      let yields=0,largestYieldGapMs=0,previousYield=performance.now();
      const start=previousYield;
      await resumed.checkpoint.restore(checkpointStore.initial.payload,{yieldTask(){
        const t=performance.now();largestYieldGapMs=Math.max(largestYieldGapMs,t-previousYield);previousYield=t;yields++;
        return new Promise(resolve=>setTimeout(resolve,0));
      }});
      const restoreMs=Math.round(performance.now()-start);
      assert.equal(resumed.drive.clock.tick,x.race.tick);assert.deepEqual(witness(resumed),witness(x));
      // Compare a further 600 *real* steps with identical frames and outputs.
      for(let k=0;k<600;k++){const f=input(x);x.step(f);resumed.step(f);}
      assert.deepEqual(witness(resumed),witness(x));
      measurement={lap:9,tick:saved.payload.tick,rows:saved.payload.rows.length,bytes:rawEnvelopeBytes,restoreMs,
        yields,largestYieldGapMs:Math.round(largestYieldGapMs),sameNextTicks:600};
      console.log(JSON.stringify({checkpoint:course,...measurement}));
      x=resumed;
    }
  }
  assert.ok(x.race.byId[player].finished,course+' player did not finish');assert.deepEqual(chosen,[1,3,5,7]);
  const finish=createRaceFinish(x.race);
  for(let i=0;i<751&&finish.snapshot().phase==='settling';i++)finish.advance();
  const result=finish.snapshot().result;
  assert.equal(result?.pointsTotal,39,course);assert.ok(x.race.cars.every(c=>c.finished&&c.session.lap===10&&c.session.lapTimes.length===10));
  const ai=opponentAugmentReport(x.race);assert.deepEqual(ai.errors,[]);assert.equal(ai.receipts.length,28);
  assert.ok(result.entries.every(e=>e.augments.length===4));
  if(late)assert.ok(await lastSave);
  const outcomes=await Promise.all([x.finish(result),x.finish(result)]);
  assert.ok(outcomes.every(a=>a.ok&&a.checkpointSettled));
  await checkpointStore.finish();
  assert.equal(admitChampionshipRace(params,{storage}).kind,'archived');
  assert.equal(readChampionshipCheckpoint(admission,access).kind,'none');
  const after=readChampionship(storage);
  assert.equal(after.branchId,branchId);assert.equal(after.state.results.length,number);
  assert.equal(championshipStandings(after.state).reduce((sum,row)=>sum+row.points,0),39*number);
  if(late)assert.ok(measurement);
  const row={round:number,course,finishers:x.race.finishOrder.length,laps:80,points:39,aiChoices:28,playerChoices:chosen.length,
    ...(measurement?{restore:measurement,peakBytes,rerolled}:{})};
  done.push(row);console.log(JSON.stringify(row));
}
const final=readChampionship(storage).state,standings=championshipStandings(final);
assert.equal(upcomingChampionshipRace(final),null);assert.equal(championshipRaceHref(final,branchId),null);
assert.deepEqual(done.map(r=>r.course),final.schedule);
assert.equal(standings.reduce((sum,row)=>sum+row.points,0),390);
assert.ok(standings.every(row=>row.points<=100));
assert.equal(roundSeeds.size,10);assert.equal(launchSeeds.size,10);
assert.equal([...sizes.keys()].filter(k=>k.includes('.checkpoint.')).length,0);
console.log(JSON.stringify({seed,races:10,finishers:80,vehicleLaps:800,points:390,playerChoices:40,aiChoices:280,
  idempotentSettlements:10,verifiedLateRestores:done.filter(r=>r.restore).length,winner:standings[0].carId}));
