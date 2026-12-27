// Opt-in capacity stress (Node 24). No user/profile storage. Only the tenth
// race is driven; earlier ledger rows are fixtures to enter that round.
// node tests/championship-checkpoint-capacity.check.mjs [analog|long-analog|digital] [seed]
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createChampionship,recordChampionshipResult} from '../js/sim/championship.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {openChampionshipCheckpoint,readChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {INTEGRATED_FACTORS} from '../js/ui/ag07-race-options.js';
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
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';

const mode=process.argv[2]??'long-analog',seed=Number(process.argv[3]??81729);
assert.ok(['analog','long-analog','digital'].includes(mode)&&Number.isInteger(seed)&&seed>=0&&seed<=0xffffffff);
if(!process.env.AGP_CAP_ISOLATED){
  const dir=mkdtempSync(join(tmpdir(),'agp-checkpoint-capacity-'));
  try{
    const child=spawnSync(process.execPath,['--experimental-webstorage','--localstorage-file='+join(dir,'storage'),
      fileURLToPath(import.meta.url),mode,String(seed)],{env:{...process.env,AGP_CAP_ISOLATED:'1'},stdio:'inherit'});
    if(child.error)throw child.error;
    process.exitCode=child.status??1;
  }finally{rmSync(dir,{recursive:true,force:true});}
}else{
  assert.equal(localStorage.length,0,'refuse any nonempty test profile');
  assert.equal(sessionStorage.length,0);
  let season=createChampionship({id:'capacity-test',seed});
  const points=[10,8,6,5,4,3,2,1];
  for(let round=1;round<10;round++)season=recordChampionshipResult(season,{round,trackId:season.schedule[round-1],
    result:{pointsTotal:39,entries:points.map((points,i)=>({carId:'car-'+i,rank:i+1,points,
      finishTime:400+i,elapsedTime:395+i,bestLap:34,augments:['C01','C03','R01','R02']}))}});
  assert.ok(saveChampionship(season,{storage:localStorage,expectedState:null,overwrite:true,importCheckpoint:true}).ok);
  const params=new URL(championshipRaceHref(season,readChampionship(localStorage).branchId),'https://example.invalid/').searchParams;
  const a=admitChampionshipRace(params,{storage:localStorage});assert.equal(a.kind,'race');
  const r=a.round,track=courseTrack(r.trackId),setup=parseRaceSetup(params),launch=ag07LaunchPlan(params,null);
  assert.equal(r.trackId,'meridian-gp');
  const pilot=createAiDriver('car-0',track,{pace:mode==='long-analog'?0.78:1});
  const drive=createRaceLoop(track,{carId:'car-0',seed:r.raceSeed,order:raceGridSettings(params).order,paces:racePaces(setup),styles:raceStyles(),
    lights:launch.lights,selectAugments:true,selectOpponentAugments:true,catalog30:true,
    selectionSeed:raceCardSeed(seed,r.round,launch.seed),legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS,
    evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed:launch.seed,difficulty:setup.difficulty}});
  const race=drive.race;assert.ok(enableDamage(race,damageTrialOptions('guard')));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  // Retain a real nonempty fallback as well as a durable checkpoint: refuse
  // one early durable write, then restore normal access for the rest of the race.
  let block=false,key;
  const storage={getItem:k=>localStorage.getItem(k),setItem(k,v){key=k;if(block)throw Error('test transient write denial');localStorage.setItem(k,v);},
    removeItem:k=>localStorage.removeItem(k)};
  const access={durable:storage,temporary:sessionStorage},store=openChampionshipCheckpoint(a,{access});
  const both=()=>[localStorage.getItem(key),sessionStorage.getItem(key)];
  let pending=[],previousSeq=0,previousLap=0,lastSaved,lastFailed,firstFailed,largest=null,sawEach=false;
  async function save(p,why){
    assert.ok(validLapCheckpoint(p));const before=both();
    block=why==='equip'&&p.lap===1;
    const outcome=await store.save(p);block=false;
    const after=both(),len=JSON.stringify(p).length;
    if(!outcome.ok){
      assert.equal(outcome.code,'size');assert.deepEqual(after,before,'both original raw envelopes remain identical');
      assert.ok(after.every(Boolean));
      const prev=JSON.parse(after[0]),attempt=JSON.stringify({...prev,sequence:previousSeq+1,payload:p});
      assert.ok(attempt.length>1_350_000);
      const read=readChampionshipCheckpoint(a,access);
      assert.equal(read.kind,'checkpoint');assert.deepEqual(read.payload,prev.payload);
      assert.equal(prev.payload.lap,previousLap);assert.ok(validLapCheckpoint(read.payload));
      const row={lap:p.lap,tick:p.tick,rows:p.rows.length,rawUnits:attempt.length,utf8Bytes:Buffer.byteLength(attempt),preservedLap:read.payload.lap};
      if(!firstFailed)firstFailed=row;lastFailed=row;return;
    }
    const actual=outcome.temporary?after[1]:after[0],env=JSON.parse(actual);
    assert.equal(env.sequence,previousSeq+1);previousSeq=env.sequence;previousLap=p.lap;
    assert.ok(actual.length>=len&&env.payload.witness===p.witness);
    const row={lap:p.lap,tick:p.tick,rows:p.rows.length,rawUnits:actual.length,utf8Bytes:Buffer.byteLength(actual)};
    if(!largest||largest.rawUnits<row.rawUnits)largest=row;
    sawEach||=after.every(Boolean);lastSaved=row;
  }
  const checkpoints=drive.enableLapCheckpoints({onCheckpoint:(p,why)=>pending.push([p,why]),onError:e=>{throw e;}});
  pending.push([checkpoints.snapshot(),'initial']);
  let now=0,held=null,err=[0,0,0];const choices=[];
  drive.frame(0,true,true);
  for(let i=0;i<100_000&&!race.byId['car-0'].finished;i++){
    if(drive.selection.held){
      const s=drive.selection.snapshot();assert.ok(drive.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
      choices.push(s.offer.lap);
    }
    while(pending.length)await save(...pending.shift());
    const c=race.byId['car-0'],tick=race.tick+1;
    const f=pilot.next({carId:c.id,tick,state:sessionView(c.session),lead:carAhead(race,c),traffic:nearbyTraffic(race,c)});
    // Analog cases are QA stress, not the shipped on-screen button input.
    // Digital case uses button-equivalent states held for 4 ticks; error
    // diffusion preserves sub-full steering and pedals over several samples.
    let input={steer:f.steer,throttle:f.throttle,brake:f.brake};
    if(mode==='digital'){
      if(!held||tick%4===0){
        const quant=(val,i,min,max)=>{const q=Math.min(max,Math.max(min,Math.round(val+err[i])));err[i]=Math.min(1,Math.max(-1,err[i]+val-q));return q;};
        held={steer:quant(f.steer,0,-1,1),throttle:quant(f.throttle,1,0,1),brake:quant(f.brake,2,0,1)};
      }
      input=held;
    }
    if(tick<=goTickOf(race.lights)+11)input={...input,throttle:0};
    drive.setInput(input);for(let j=0;j<2&&race.tick<tick;j++)drive.frame(++now*1000/60,true,true);
    assert.equal(race.tick,tick);
  }
  while(pending.length)await save(...pending.shift());
  assert.equal(race.byId['car-0'].finished,true);assert.deepEqual(choices,[1,3,5,7]);assert.ok(sawEach);
  const finish=createRaceFinish(race);for(let i=0;i<751&&finish.snapshot().phase==='settling';i++)finish.advance();
  assert.equal(finish.snapshot().result?.pointsTotal,39);assert.equal(race.finishOrder.length,8);
  if(mode==='long-analog'&&seed===81729)assert.ok(firstFailed,'long analog trace should cross the application limit');
  console.log(JSON.stringify({seed,mode,course:r.trackId,finishTick:race.byId['car-0'].finishTick??race.tick,
    finishers:race.finishOrder.length,points:finish.snapshot().result.pointsTotal,largestSaved:largest,lastSaved,
    firstRejected:firstFailed??null,lastRejected:lastFailed??null,bothSlotsPreserved:firstFailed?true:null}));
}
