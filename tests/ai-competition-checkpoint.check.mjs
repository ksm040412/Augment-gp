// Cross-version regression, no user storage. Pass a separate pristine tree:
// git archive 21cf414 js data tools/find-synergy-seeds.mjs package.json | tar -x -C "$BASE"
// node tests/ai-competition-checkpoint.check.mjs "$BASE" [seasonSeed]
// Only round 10 is driven. Rounds 1–9 ledger rows solely select the official final round.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const here=new URL('../',import.meta.url);
const seed=Number(isMainThread?(process.argv[3]??81729):workerData.seed);
assert.ok(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff);
const load=async root=>Object.assign({},...await Promise.all([
  'tools/find-synergy-seeds.mjs','js/sim/championship.js','js/ui/championship-race.js',
  'js/ui/ag07-catalog-route.js','js/ui/ag07-race-options.js','js/ui/ag07-launch.js',
  'js/ui/race-setup.js','js/sim/race-loop.js','js/sim/race.js','js/sim/contact.js','js/sim/session.js',
  'js/sim/ai.js','js/sim/synergy-runtime.js','js/sim/augment.js','js/sim/opponent-augments.js',
  'js/sim/damage.js','js/sim/damage-recovery.js','js/sim/lap-checkpoint.js',
].map(path=>import(new URL(path,root)))));
const player='car-0',points=[10,8,6,5,4,3,2,1];
const normalize=x=>JSON.parse(JSON.stringify(x,(k,v)=>['raceId','offerId'].includes(k)?undefined:v));
function build(m){
  let season=m.createChampionship({id:'competition-save-check',seed,difficulty:'normal'});
  for(let round=1;round<10;round++)season=m.recordChampionshipResult(season,{round,trackId:season.schedule[round-1],
    result:{pointsTotal:39,entries:points.map((points,i)=>({carId:'car-'+i,rank:i+1,points,finishTime:400+i,elapsedTime:395+i,
      bestLap:34,augments:['C01','C03','R01','R02']}))}});
  const r=m.upcomingChampionshipRace(season),course=r.trackId,track=m.courseTrack(course);
  assert.equal(course,'meridian-gp');assert.equal(r.round,10);
  const params=new URL(m.championshipRaceHref(season),'https://example.invalid/').searchParams;
  const grid=m.raceGridSettings(params),setup=m.parseRaceSetup(params),launch=m.ag07LaunchPlan(params,null);
  const flags=m.ag07CatalogRoute({params,course,track,ag07Ready:true,ag07Route:true});
  const preset=m.ag07OfficialLegendaryPreset(params,flags.catalog30);
  // No aiPolicy is supplied: this is exactly the default championship AI, not the standalone candidate.
  const d=m.createRaceLoop(track,{carId:player,seed:r.raceSeed,order:grid.order,paces:m.racePaces(setup),styles:m.raceStyles(),
    lights:launch.lights,selectAugments:true,selectOpponentAugments:true,stage4:flags.stage4,catalog30:flags.catalog30,
    selectionSeed:m.raceCardSeed(seed,r.round,launch.seed),legendaryTrial:'candidate',legendaryOverrides:m.ag07LegendaryOverrides(params,'candidate',preset),
    evolution:flags.evolution,extendedEvolution:flags.extendedEvolution,enableSynergy:m.enableSynergies,
    startReaction:{seed:launch.seed,difficulty:setup.difficulty}});
  const {race}=d;
  assert.ok(m.enableDamage(race,m.damageTrialOptions('guard')));assert.ok(m.enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  const cp=d.enableLapCheckpoints(),pilot=m.createAiDriver(player,track,{pace:1});let frame=0;
  return {d,race,cp,
    input(){const c=race.byId[player],tick=race.tick+1;
      const f=pilot.next({carId:player,tick,state:m.sessionView(c.session),lead:m.carAhead(race,c),traffic:m.nearbyTraffic(race,c)});
      return tick<=m.goTickOf(race.lights)+11?{...f,throttle:0}:f;
    },
    step(f){const t=race.tick;d.setInput(f);
      for(let i=0;i<2&&race.tick===t;i++)d.frame(++frame*1000/60,true,true);
      assert.equal(race.tick,t+1);
    },
    // Inspect simulation output, not serialized proof alone. Identifiers regenerated per live offer are not portable.
    state(){const s=d.selection.snapshot();return normalize({world:m.raceView(race),rng:race.aiRng.state,
      owned:s.owned,rerolls:s.remainingRerolls,next:s.nextLap,ai:m.opponentAugmentReport(race).cars,
      damage:m.serializeDamage(race),repair:m.serializeRepair(race),
      cars:race.cars.map(c=>[c.id,c.session.lapTimes,c.session.held,m.augmentationView(race,c.id),
        m.synergyRaceView(race,c.id),race.launchReaction.view(c.id)])});}
  };
}
// Separate fresh V8 isolates for both replays. Measuring a warmed source that
// just produced the checkpoint against a cold candidate would favor the source.
if(!isMainThread){
  const {root,raw,inputs,states}=workerData;
  const m=await load(new URL(root)),x=build(m),copy=JSON.parse(raw);
  assert.ok(m.validLapCheckpoint(copy));
  const start=performance.now(),cpuStart=process.threadCpuUsage();
  await x.cp.restore(copy);
  const cpu=process.threadCpuUsage(cpuStart),ms=Math.round(performance.now()-start);
  const resumedRaw=JSON.stringify(x.cp.snapshot());
  assert.equal(resumedRaw,raw,'same bytes, rules, setup, input rows and witness');
  const check=i=>{
    const value=JSON.stringify(x.state());
    if(value!==states[i])assert.deepEqual(JSON.parse(value),JSON.parse(states[i]),'mismatch on continuation tick '+i);
  };
  check(0);
  for(let i=0;i<inputs.length;i++){x.step(inputs[i]);check(i+1);}
  parentPort.postMessage({wallMs:ms,threadCpuMs:Math.round((cpu.user+cpu.system)/1000),bytes:Buffer.byteLength(resumedRaw)});
}else{
  if(!process.argv[2])throw Error('Pass the path to a separate, pristine 21cf414 checkout');
  const old=pathToFileURL(resolve(process.argv[2])+sep);assert.notEqual(old.href,here.href);
  const base=await load(old),live=build(base),selected=[];
  while(live.d.session.lap<8){
    assert.ok(live.race.tick<60000,'pilot failed to reach ninth lap');
    if(live.d.selection.held){let s=live.d.selection.snapshot();
      if(s.offer.lap===7){const i=s.offer.rerollLocks.findIndex(reason=>!reason);
        if(i>=0){assert.ok(live.d.selection.reroll({offerId:s.offer.id,index:i,expectedCardId:s.offer.candidates[i]}).ok);s=live.d.selection.snapshot();}}
      selected.push(s.offer.lap);assert.ok(live.d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
    }
    live.step(live.input());
  }
  assert.deepEqual(selected,[1,3,5,7]);
  const payload=live.cp.snapshot(),raw=JSON.stringify(payload);assert.equal(payload.lap,9);
  const inputs=[],states=[JSON.stringify(live.state())];
  for(let i=0;i<600;i++){const f=live.input();inputs.push(f);live.step(f);states.push(JSON.stringify(live.state()));}
  const replay=root=>new Promise((res,rej)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{root:root.href,seed,raw,inputs,states}});
    let result;w.once('message',m=>{result=m;});w.once('error',rej);
    w.once('exit',code=>code===0&&result?res(result):rej(Error('replay worker failed, exit '+code)));
  });
  const prior=await replay(old),current=await replay(here);
  console.log(JSON.stringify({course:'meridian-gp',seed,lap:payload.lap,tick:payload.tick,aiCars:7,
    picks:selected,checkedContinuationTicks:600,rows:payload.rows.length,base:prior,branch:current,
    timing:'one fresh Node isolate per replay; thread CPU excludes other tasks, wall time includes competition for CPU; not device FPS'}));
}
