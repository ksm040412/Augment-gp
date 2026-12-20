// Matched, genuine play-throughs. Race pace, opponents, car physics, candidate and bot RNG are untouched.
// The official car-0 seat uses a deterministic AI proxy for reproducibility, NOT human/iOS evidence.
// Run: node tools/verify-night-synergy-races.mjs [redzone|engine|final-sprint|hunting-season] [--off-only]
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver,PLAYER_ID} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {damageTrialOptions,enableDamage,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {augmentationView} from '../js/sim/augment.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {paramsFor,raceSetup,courseTrack} from './find-synergy-seeds.mjs';

export const DEMOS=Object.freeze({
  redzone:{course:'harbor-ring',seed:19,picks:['L04','R05']},
  engine:{course:'harbor-ring',seed:22,picks:['C01','R04','L08']},
  'final-sprint':{course:'harbor-ring',seed:92,picks:['R04','L04','L06']},
  'hunting-season':{course:'harbor-ring',seed:116,picks:['L02','R02','R01']},
});

// Secondary proofs are opt-in, not part of the default four paired races.
export const MORE_DEMOS=Object.freeze({
 acceleration:{course:'harbor-ring',seed:5,picks:['C09','L04','C07']},
 cornering:{course:'harbor-ring',seed:5,picks:['C16','L07','C05']},
 defense:{course:'harbor-ring',seed:44,picks:['R08','C03','R06']},
 growth:{course:'harbor-ring',seed:7,picks:['R21','R19','L05']},
 comeback:{course:'harbor-ring',seed:40,picks:['R02','R04']},
 'perfect-machine':{course:'harbor-ring',seed:3,picks:['L07','R03']},
 overcharge:{course:'harbor-ring',seed:10,picks:['L05','R08','C04']},
 gambling:{course:'harbor-ring',seed:72,picks:['L04','L01','L06']},
 'corner-master':{course:'harbor-ring',seed:52,picks:['C12','L05','C16']},
});
export async function raceExample(key,config,on){
  const runtime=on?await import('../js/sim/synergy-runtime.js'):null;
  const params=paramsFor(config.course,config.seed,on?'1':'0');
  if(config.difficulty)params.set('diff',config.difficulty);
  const {grid,setup,seed,launch}=raceSetup(params),track=courseTrack(config.course);
  const drive=createRaceLoop(track,{catalog30:true,evolution:true,selectAugments:true,selectOpponentAugments:true,
    order:grid.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,
    selectionSeed:seed,...(on?{enableSynergy:runtime.enableSynergies}:{})});
  const race=drive.race,player=race.byId[PLAYER_ID],choices=[],laps=[1,3,5,7];
  const human=player.driver,proxy=createAiDriver(PLAYER_ID,track),grassProof={start:null,end:null,grass:false};
  setDriver(race,PLAYER_ID,proxy,{log:false});
  assert.ok(enableDamage(race,damageTrialOptions('guard')));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  let frame=0,lap10Tick=null;const bankDischarges=new Set();
  const clock=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);}; clock();
  while(!player.finished&&race.tick<65000){
    if(drive.selection.held){
      const s=drive.selection.snapshot(),o=s.offer;
      assert.equal(o.lap,laps[choices.length]);assert.equal(o.candidates.length,3);
      const cardId=config.picks[choices.length]??o.candidates.find(id=>id!=='L03');
      assert.ok(o.candidates.includes(cardId),JSON.stringify({key,config,lap:o.lap,draw:o.candidates,requested:cardId}));
      const tick=race.tick;
      assert.ok(drive.confirmSelection({offerId:o.id,cardId,actionToken:s.actionToken}).ok);
      assert.equal(race.tick,tick);
      assert.equal(s.remainingRerolls,4);
      choices.push({lap:o.lap,tick,offer:[...o.candidates],pick:cardId});
      clock();
    }
    // Optional input-only 'first mistake' demonstration. Never edit the vehicle, surface or card.
    if(config.steerToGrass&&key==='perfect-machine'&&grassProof.start===null&&player.session.lap===2&&player.session.s>150){
      grassProof.start=race.tick;setDriver(race,PLAYER_ID,human);drive.setInput({steer:1,steerHeld:true,throttle:0.35});
    }
    if(grassProof.start!==null&&grassProof.end===null&&(player.session.surface==='grass'||race.tick-grassProof.start>=180)){
      grassProof.end=race.tick;grassProof.grass=player.session.surface==='grass';drive.setInput({});
      setDriver(race,PLAYER_ID,proxy);
    }
    drive.frame(++frame*1000/60,true,true);
    if(key==='corner-master'){
      const bank=augmentationView(race,PLAYER_ID).cards.find(c=>c.id==='L05')?.progress[0];
      if(bank?.active&&bank.startsAt>0)bankDischarges.add(bank.startsAt);
    }
    if(lap10Tick===null&&player.session.lap===9)lap10Tick=race.tick;
  }
  assert.ok(player.finished&&choices.length===4);
  const finish=createRaceFinish(race);
  for(let i=0;i<1000&&finish.snapshot().phase==='settling';i++)assert.ok(finish.advance(48)>0);
  const result=finish.snapshot().result, opponents=opponentAugmentReport(race);
  assert.ok(result&&race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
  assert.equal(result.pointsTotal,39);assert.equal(opponents.receipts.length,28);assert.deepEqual(opponents.errors,[]);
  assert.ok(result.entries.every(r=>r.augments.length===4&&new Set(r.augments).size===4));
  if(config.steerToGrass)assert.ok(grassProof.grass,'The witnessed input must physically cross onto grass');
  const classified=result.entries.find(e=>e.carId===PLAYER_ID);
  // Read the verdicts from the actual simulation; never treat completing a recipe as a conditional hit.
  const synergies=on?Object.fromEntries(race.cars.map(c=>[c.id,runtime.synergyRaceView(race,c.id)?.completed??[]])):{};
  if(on)assert.ok(synergies[PLAYER_ID].some(a=>a.id===key),'No actual player completion for '+key);
  const completions=Object.fromEntries(Object.entries(synergies).filter(([,xs])=>xs.length)
    .map(([id,xs])=>[id,xs.map(x=>({id:x.id,lap:x.completedLap,activeTicks:x.activeTicks,activations:x.activations,
      ...(x.id==='corner-master'?{credits:x.bankCredits,kmh:x.bankCreditKmh}:{}),
      ...(x.id==='final-sprint'?{suppressedTicks:x.suppressedTicks,rewardTick:x.rewardTick,rewardReason:x.rewardReason,rewardActiveTicks:x.rewardActiveTicks}:{})}))]));
  const time=v=>Number(v.toFixed(3));
  if(config.observeFinished)config.observeFinished({race,result,choices,completions});
  return {key,enabled:on,url:'?'+params.toString(),choices,finishers:8,vehicleLaps:80,points:39,aiReceipts:opponents.receipts.length,
    playerRank:classified.rank,playerTime:time(classified.elapsedTime),playerLaps:player.session.lapTimes.map(time),
    contacts:race.contact.log.filter(e=>e.type==='start').length,damageHits:archivedDamage(race)?.hits,
    spins:race.cars.reduce((n,c)=>n+c.spin.count,0),recoveries:race.cars.reduce((n,c)=>n+c.session.recoveries,0),
    passes:race.overtakes.log.length,lap10Tick,
    playerPassesOnLap10:race.overtakes.log.filter(e=>e.tick>=lap10Tick&&e.tick<=player.finishTick&&e.lap===10&&e.passerId===PLAYER_ID).length,
    completions,...(key==='corner-master'?{bankDischarges:[...bankDischarges]}:{}),...(config.steerToGrass?{controlledInput:grassProof}:{}), evolved:race.cars.flatMap(c=>(augmentationView(race,c.id)?.finishedEvolutions??[]).filter(e=>e.evolved).map(e=>({car:c.id,id:e.id??e.cardId}))),
    aiDecks:Object.fromEntries(result.entries.filter(e=>e.carId!==PLAYER_ID).map(e=>[e.carId,e.augments]))};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=process.argv.slice(2), ids=args.filter(a=>!a.startsWith('--'));
  for(const key of (ids.length?ids:Object.keys(DEMOS))){
    const demo=Object.hasOwn(DEMOS,key)?DEMOS[key]:MORE_DEMOS[key];
    if(!demo)throw Error('Unknown demo: '+key);
    const config={...demo,...(args.includes('--steer-to-grass')?{steerToGrass:true}:{})};
    if(config.steerToGrass&&key!=='perfect-machine')throw Error('--steer-to-grass is only valid for perfect-machine');
    if(args.includes('--on-only')){console.log(JSON.stringify(await raceExample(key,config,true)));continue;}
    const off=await raceExample(key,config,false);
    if(args.includes('--off-only')){console.log(JSON.stringify(off));continue;}
    const on=await raceExample(key,config,true);
    assert.deepEqual(off.choices.map(c=>[c.offer,c.pick]),on.choices.map(c=>[c.offer,c.pick]),'Matched draws and player actions');
    console.log(JSON.stringify({key,off,on,changedAiDecks:Object.keys(off.aiDecks).filter(id=>JSON.stringify(off.aiDecks[id])!==JSON.stringify(on.aiDecks[id]))}));
  }
}
