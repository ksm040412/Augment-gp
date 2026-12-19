// Development-only regression. Exercises the actual AG07 route's models; no
// course or runtime promises are inferred from a browser's software FPS.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { raceCardSeed, raceGridSettings, racePaces, raceStyles, parseRaceSetup } from '../js/ui/race-setup.js';
import { buildTrack, powerZonesForTrack } from '../js/sim/track.js';
import { RACE_CARS, RACE_LAPS, PLAYER_ID, RIVAL_IDS, setDriver } from '../js/sim/race.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish, RACE_POINTS } from '../js/sim/race-results.js';
import { createAiDriver } from '../js/sim/ai.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { TRIAL_SELECTION_LAPS } from '../js/sim/augment-selection.js';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { augmentationView } from '../js/sim/augment.js';
import { DT } from '../js/sim/params.js';

export const HARBOR = 'harbor-ring';
export const CANONICAL_IDS = Object.freeze([
  HARBOR,'aero-field','ridge-park','copper-works','salt-run','crescent-bay',
  'red-quarry','lumen-city','glass-gate','meridian-gp',
]);
export const MATRIX_SCENARIOS = Object.freeze([
  // The first case also exercises AG07's existing visible Harbor L05 fixture.
  { id:'normal-grid9', difficulty:'normal', gridSeed:9, launchSeed:59 },
  { id:'easy-grid42', difficulty:'easy', gridSeed:42, launchSeed:134 },
  { id:'hard-grid2718', difficulty:'hard', gridSeed:2718, launchSeed:86 },
].map(Object.freeze));
const APPROVED_HARBOR_ZONES = Object.freeze([
  { id:'main-hairpin', brakeStart:780, brakeEnd:900, exitS:1100 },
  { id:'return-bend', brakeStart:2020, brakeEnd:2100, exitS:2290 },
].map(Object.freeze));
const IDS = [PLAYER_ID,...RIVAL_IDS];
const NOMINAL_TICK_LIMIT = 60_000;
const readTrackFile = file => JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url)));
const sum = xs => xs.reduce((a,b)=>a+b,0);

export function inspectInventory(){
  const official=readTrackFile('tracks.json'), practice=readTrackFile('ag07-courses.json');
  assert.deepEqual(Object.keys(official.tracks),[HARBOR]);
  assert.deepEqual(AG07_COURSES.map(c=>c.id),CANONICAL_IDS,'AG07 published roster or order changed');
  assert.deepEqual(new Set(Object.keys(practice.tracks)),new Set(CANONICAL_IDS.slice(1)));
  assert.equal(official.unit,'m');
  assert.equal(practice.unit,'m');
  assert.equal(RACE_CARS,8);
  assert.equal(RACE_LAPS,10);
  assert.equal(Object.keys(TRIAL_AUGMENTS).length,17,'Change this baseline gate only after approved catalog rollout');
  assert.deepEqual(TRIAL_SELECTION_LAPS,[1,3,5,7]);
  const courses = AG07_COURSES.map(course=>{
    const isPractice=course.id!==HARBOR;
    const definition=(isPractice?practice:official).tracks[course.id];
    const track=buildTrack(definition);
    assert.equal(track.name,course.ko);
    assert.equal(track.checkpoints.length,16);
    assert.ok(Number.isFinite(track.length)&&track.length>2000);
    assert.deepEqual(powerZonesForTrack(track),isPractice?null:APPROVED_HARBOR_ZONES);
    const file=isPractice?'ag07-courses.json':'tracks.json';
    const sceneryFile=isPractice?'art/ag07/courses/'+course.id+'.glb':null;
    return { id:course.id, ko:course.ko, label:course.label, isPractice, file, sceneryFile,
      length:track.length, checkpoints:track.checkpoints.length, definition };
  });
  assert.equal(new Set(courses.map(c=>c.length)).size,10);
  return courses;
}

export function pickerQuery(id,{camera='tcam',difficulty='normal'}={}){
  assert.ok(CANONICAL_IDS.includes(id));
  assert.ok(['tcam','cockpit'].includes(camera));
  assert.ok(['easy','normal','hard'].includes(difficulty));
  const q=new URLSearchParams({view:'3d',race:'1',art:'ag07',track:id});
  if(camera==='cockpit')q.set('cam','cockpit');
  if(difficulty!=='normal')q.set('diff',difficulty);
  return q;
}

export function replayParams(id, scenario, {camera='tcam'}={}){
  const q=pickerQuery(id,{camera,difficulty:scenario.difficulty});
  q.set('seasonSeed',String(scenario.gridSeed));
  q.set('launchSeed',String(scenario.launchSeed));
  return q;
}

export function createReplay(course, scenario) {
  const track=buildTrack(course.definition);
  const params=replayParams(course.id,scenario);
  const setup=parseRaceSetup(params);
  const grid=raceGridSettings(params);
  const launch=ag07LaunchPlan(params,null);
  const drive=createRaceLoop(track,{order:grid.order,lights:launch.lights,
    paces:racePaces(setup),styles:raceStyles(),selectionSeed:raceCardSeed(grid.seasonSeed,setup.round,launch.seed),
    selectAugments:!course.isPractice, selectOpponentAugments:!course.isPractice});
  const {race}=drive;
  setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track),{log:false});
  assert.equal(launch.source,'query');
  assert.deepEqual(setup,{round:1,difficulty:scenario.difficulty});
  assert.equal(race.cars.length,8);
  assert.equal(race.laps,10);
  assert.deepEqual(new Set(race.cars.map(c=>c.id)),new Set(IDS));
  assert.equal(race.byId[PLAYER_ID].slot,8);
  const report=opponentAugmentReport(race);
  if(course.isPractice) {
    assert.equal(drive.selection,null);
    assert.equal(report,null);
  } else {
    assert.equal(drive.selection.snapshot().offer.lap,1);
    assert.equal(report.receipts.length,7);
    assert.ok(report.receipts.every(r=>r.lap===1&&r.tick===0&&r.effectTick===1));
    assert.deepEqual(report.tierOrder,drive.selection.snapshot().tierOrder);
  }
  return {drive,params,setup,launch};
}

export function chooseReplayCard(offer,catalog=TRIAL_AUGMENTS){
  assert.ok(offer && offer.recovery===null && offer.candidates.length===3,'An exact strict three-card offer is required');
  assert.equal(new Set(offer.candidates).size,3);
  assert.ok(offer.candidates.every(id=>catalog[id]?.tier===offer.tier),'Offer mixed tiers or included an unapproved card');
  const pick=offer.candidates.includes('L05')?'L05':offer.candidates.find(id=>id!=='L03');
  assert.ok(pick);
  // No phantom L05; no override of native picks; no reroll. L03 is avoided so
  // grid/slot changes are not confounded with this route/race regression.
  return pick;
}

function gridPose(race){
  return race.cars.map(c=>[c.id,c.slot,c.session.car.x,c.session.car.y,c.session.car.heading,
    c.session.car.vx,c.session.car.vy,c.session.lap]);
}

function witness(race) {
  return race.cars.map(c=>{
    const s=c.session,p=s.car;
    return [c.id,c.slot,s.tick,s.lap,s.lastCp,s.nextCp,s.s,s.lateral,s.dist,s.recoveries,s.surface,
      p.x,p.y,p.heading,p.vx,p.vy,p.steer,!!c.ghost,c.finished,c.contact.count,c.spin.count];
  });
}

// The input observer runs before movement for every committed physics tick,
// even when one presentation call performs two ticks. Observe, don't drive.
export function observeCommittedTicks(race) {
  const stride=22;
  const buf=Buffer.alloc(8*(1+stride*RACE_CARS));
  const row=new Float64Array(buf.buffer,buf.byteOffset,buf.length/8);
  const digest=createHash('sha256');
  const proxy=race.byId[PLAYER_ID].driver;
  const peek=proxy.peek;
  let seen=0;
  proxy.peek=function(context){
    // Drivers may be read more than once in future; a repeated read should
    // not reset/duplicate a race tick in the observation stream.
    if(context.tick!==seen){
      assert.equal(context.tick,seen+1);
      seen=context.tick;
      let j=0;
      row[j++]=seen;
      for(const c of race.cars){
        const s=c.session,p=s.car;
        row[j++]=c.slot; row[j++]=s.lap; row[j++]=s.lastCp; row[j++]=s.nextCp;
        row[j++]=s.s; row[j++]=s.lateral; row[j++]=s.dist; row[j++]=s.recoveries;
        row[j++]=s.surface==='asphalt'?0:1; row[j++]=p.x; row[j++]=p.y;
        row[j++]=p.heading; row[j++]=p.vx; row[j++]=p.vy; row[j++]=p.steer;
        row[j++]=p.yaw; row[j++]=c.ghost?1:0; row[j++]=c.finished?1:0;
        row[j++]=c.contact.count; row[j++]=c.spin.count; row[j++]=s.pushAhead;
        row[j++]=s.wallContact;
      }
      assert.equal(j,row.length);
      digest.update(buf);
    }
    return peek.call(this,context);
  };
  return ()=>{
    assert.equal(seen,race.tick,'Missing committed-tick observation');
    return {ticks:seen,sha256:digest.digest('hex')};
  };
}

export function validateResult(race, result, isPractice, playerCards, rivalReport=opponentAugmentReport(race)){
  assert.ok(result,'No eligible eight-car result');
  assert.equal(result.pointsTotal,39);
  assert.deepEqual(result.entries.map(r=>r.points),[10,8,6,5,4,3,2,1]);
  assert.deepEqual(result.entries.map(r=>r.points),RACE_POINTS);
  assert.deepEqual(result.entries.map(r=>r.carId),race.finishOrder);
  assert.deepEqual(result.entries.map(r=>r.rank),[1,2,3,4,5,6,7,8]);
  assert.deepEqual(new Set(race.finishOrder),new Set(IDS));
  for(const c of race.cars){
    assert.equal(c.finished,true,c.id);
    assert.equal(c.session.lap,10,c.id);
    assert.equal(c.session.lapTimes.length,10,c.id);
    assert.ok(c.session.lapTimes.every(t=>Number.isFinite(t)&&t>0),c.id+' invalid lap time');
    assert.ok(Number.isInteger(c.finishTick)&&c.finishTick>0);
  }
  assert.ok(result.entries.every(x=>[x.finishTime,x.elapsedTime,x.bestLap].every(t=>Number.isFinite(t)&&t>0)));
  if(isPractice){
    assert.equal(rivalReport,null);
    assert.deepEqual(playerCards,[]);
    assert.ok(result.entries.every(x=>!Object.hasOwn(x,'augments')));
    assert.ok(race.cars.every(c=>augmentationView(race,c.id).finishedIds.length===0));
    return;
  }
  assert.ok(rivalReport?.ended);
  assert.deepEqual(rivalReport.errors,[]);
  assert.equal(rivalReport.receipts.length,28);
  assert.equal(playerCards.length,4);
  assert.equal(new Set(playerCards).size,4);
  for(const entry of result.entries){
    const id=entry.carId;
    if(id===PLAYER_ID){assert.deepEqual(entry.augments,playerCards);continue;}
    const history=rivalReport.cars[id].history;
    assert.deepEqual(history.map(r=>r.lap),TRIAL_SELECTION_LAPS);
    assert.equal(new Set(history.map(r=>r.cardId)).size,4);
    for(const r of history){
      assert.equal(r.carId,id);
      assert.equal(r.tier,r.scheduledTier);
      assert.equal(TRIAL_AUGMENTS[r.cardId]?.tier,r.tier);
      assert.equal(r.recovery,null);
      assert.equal(r.candidates.length,3);
      assert.equal(new Set(r.candidates).size,3);
      assert.ok(r.candidates.every(card=>TRIAL_AUGMENTS[card]?.tier===r.tier));
      assert.ok(r.candidates.includes(r.cardId));
      assert.equal(r.effectTick,r.tick+1);
    }
    assert.deepEqual(entry.augments,history.map(r=>r.cardId));
    assert.deepEqual(augmentationView(race,id).finishedIds,entry.augments);
  }
}

function normalizedRivalReport(report){
  if(!report)return null;
  // Cross-run transaction lifetimes are deliberately unique in this process;
  // retain each offer's actual car/lap/revision and all game/effect facts.
  return {
    tierOrder:report.tierOrder, ended:report.ended, errors:[...report.errors],
    receipts:report.receipts.map(({raceId,offerId,...rest})=>{
      const [scope,car,lap,revision]=JSON.parse(offerId);
      assert.equal(scope,raceId);
      assert.equal(car,rest.carId);
      assert.equal(lap,rest.lap);
      assert.equal(revision,rest.reroll?1:0);
      return {...rest,revision};
    }),
  };
}

export function replayRace(course,scenario,{stride=1,settleBatch=48}={}){
  assert.ok(stride===1||stride===2);
  assert.ok(settleBatch===1||settleBatch===48);
  const {drive,launch,setup}=createReplay(course,scenario);
  const {race}=drive, initialGrid=gridPose(race), committedTrace=observeCommittedTicks(race);
  const anchorTicks=[launch.goTick,launch.goTick+1,1800,3600,7200,10800,14400,18000,21600,25200,28800,32400];
  const keyframes=[],playerReceipts=[];
  let anchor=0,framesInSegment=0;
  const resetFrameClock=()=>{
    drive.hide(); drive.show(); framesInSegment=0;
    assert.equal(drive.frame(0,true,true),0);
  };
  resetFrameClock();
  while (!race.byId[PLAYER_ID].finished && race.tick<NOMINAL_TICK_LIMIT){
    if(drive.selection?.held){
      const v=drive.selection.snapshot(), tick=race.tick;
      assert.equal(v.error,null);
      assert.equal(v.stopTick,tick);
      assert.equal(v.offer.lap,TRIAL_SELECTION_LAPS[playerReceipts.length]);
      assert.equal(drive.session.lapTimes.length,v.offer.lap-1);
      // An offered lap is an actual stop, even if a new clock frame arrives.
      const frozen=witness(race);
      assert.equal(drive.frame(1000,true,true),0);
      assert.deepEqual(witness(race),frozen);
      const cardId=chooseReplayCard(v.offer);
      const x=drive.confirmSelection({offerId:v.offer.id,cardId});
      assert.ok(x.ok,x.error);
      assert.equal(x.receipt.cardId,cardId);
      assert.equal(x.receipt.lap,v.offer.lap);
      assert.equal(x.receipt.scheduledTier,v.offer.tier);
      assert.equal(x.gridChanged,false);
      assert.equal(race.tick,tick);
      assert.deepEqual(augmentationView(race,PLAYER_ID).cards.map(c=>c.id),[...v.owned,cardId]);
      playerReceipts.push({lap:v.offer.lap,tick,tier:v.offer.tier,offered:[...v.offer.candidates],cardId});
      resetFrameClock();
    }
    const before=race.tick;
    const delta=Math.min(stride,(anchorTicks[anchor]??Infinity)-before);
    assert.ok(delta>=1);
    framesInSegment+=delta;
    drive.frame(framesInSegment*DT*1000,true,true);
    assert.ok(race.tick>before&&race.tick<=before+delta,'A live frame did not advance expected physics ticks');
    if(race.tick===launch.goTick)assert.deepEqual(gridPose(race),initialGrid,'Grid moved before GO tick ended');
    if(race.tick===anchorTicks[anchor]){
      keyframes.push({tick:race.tick,cars:witness(race)});
      anchor++;
    }
  }
  assert.ok(race.byId[PLAYER_ID].finished,'Player proxy did not complete the race before the guard');
  const finish=createRaceFinish(race);
  while(finish.snapshot().phase==='settling'){
    assert.ok(finish.advance(settleBatch)>0,'Result settling stalled');
  }
  const complete=finish.snapshot();
  assert.equal(complete.phase,'complete');
  const rival=opponentAugmentReport(race);
  validateResult(race,complete.result,course.isPractice,playerReceipts.map(x=>x.cardId),rival);
  assert.deepEqual(playerReceipts.map(x=>x.lap),course.isPractice?[]:TRIAL_SELECTION_LAPS);
  const final={
    track:course.id, setup, launchSeed:launch.seed, goTick:launch.goTick, gridSeed:scenario.gridSeed,
    grid:initialGrid, keyframes, committedTrace:committedTrace(), tick:race.tick, playerFinishTick:race.byId[PLAYER_ID].finishTick,
    terminal:witness(race), raceResult:complete.result,
    lapTimes:race.cars.map(c=>[c.id,[...c.session.lapTimes]]),
    contacts:structuredClone(race.contact.log), overtakes:structuredClone(race.overtakes.log),
    playerReceipts, opponent:normalizedRivalReport(rival),
    recoveries:sum(race.cars.map(c=>c.session.recoveries)),
  };
  return final;
}

export function compareCase(course,scenario){
  // All physics is always 60Hz. Only input-frame delivery and result-settle batching differ.
  const individual=replayRace(course,scenario,{stride:1,settleBatch:1});
  const batched=replayRace(course,scenario,{stride:2,settleBatch:48});
  assert.deepEqual(batched,individual,'Same seed diverged under different frame/finish batching');
  return individual;
}

export function proofSummary(full){
  return { track:full.track, scenario:{gridSeed:full.gridSeed,launchSeed:full.launchSeed,difficulty:full.setup.difficulty},
    goTick:full.goTick, finalTick:full.tick, completed:full.raceResult.entries.length,
    laps:sum(full.lapTimes.map(x=>x[1].length)), points:full.raceResult.pointsTotal,
    order:full.raceResult.entries.map(x=>x.carId), playerCards:full.playerReceipts.map(x=>x.cardId),
    rivalReceipts:full.opponent?.receipts.length??0, contacts:full.contacts.filter(x=>x.type==='start').length,
    spins:full.contacts.filter(x=>x.type==='spin').length, recoveries:full.recoveries,
    checkpointsCompared:full.keyframes.length, observedTicks:full.committedTrace.ticks,
    tickTraceSha256:full.committedTrace.sha256, determinismSha256:createHash('sha256').update(JSON.stringify(full)).digest('hex') };
}

if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const raw=process.argv.slice(2);
  const allowed=arg=>arg==='--full'||CANONICAL_IDS.includes(arg)||MATRIX_SCENARIOS.some(s=>s.id===arg);
  assert.ok(raw.every(allowed)&&new Set(raw).size===raw.length,'Usage: node tools/verify-ag07-races.mjs [course-id ...] [scenario-id ...] [--full]');
  const roster=inspectInventory();
  const requestedCourses=raw.filter(x=>CANONICAL_IDS.includes(x));
  const requestedSettings=raw.filter(x=>MATRIX_SCENARIOS.some(s=>s.id===x));
  const selected=roster.filter(c=>!requestedCourses.length||requestedCourses.includes(c.id));
  const scenarios=MATRIX_SCENARIOS.filter(c=>!requestedSettings.length||requestedSettings.includes(c.id));
  for(const course of selected)for(const scenario of scenarios){
    try{
      const proof=compareCase(course,scenario);
      console.log(JSON.stringify(raw.includes('--full')?proof:proofSummary(proof)));
    }catch(e){
      process.exitCode=1;
      console.error(JSON.stringify({failed:true,track:course.id,scenario:scenario.id,reason:e.message.slice(0,1000)}));
    }
  }
}
