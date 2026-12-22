import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAcademyDrive,createAcademySession} from '../js/ui/academy-session.js';
import {buildTrack} from '../js/sim/track.js';
import {augmentFeedbackView,enableAugmentFeedback} from '../js/sim/augment-feedback.js';
import {augmentationView} from '../js/sim/augment.js';
import {enableDamage,damageOf,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepair} from '../js/sim/damage-recovery.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {AI_BASIC,aiDecide} from '../js/sim/ai.js';
import {goTickOf} from '../js/sim/race.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const gas={throttle:1};
const opts={paces:racePaces({round:1,difficulty:'easy'}),styles:raceStyles(),
  selectAugments:true,selectOpponentAugments:true,catalog30:true,legendaryTrial:'candidate',
  legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:enableSynergies};
async function rig(n){
  const drive=createAcademyDrive(track,opts,n),{race,session}=drive;
  enableDamage(race,damageTrialOptions('guard'));
  enableDamageRecovery(race,{mode:'both',trackLength:track.length});
  enableAugmentFeedback(race,drive.carId);
  if(n===4){const {installBlueFlags}=await import('../js/sim/blue-flags.js');installBlueFlags(race);}
  const lesson=createAcademySession(n,drive);let now=0;
  drive.frame(now,true,true);lesson.update();
  function step(input={}){
    drive.setInput(input);now+=1000/60;drive.frame(now,true,true);return lesson.update();
  }
  function repeat(input,times){for(let i=0;i<times&&!lesson.stopped;i++)step(typeof input==='function'?input(i):input);return lesson.snapshot();}
  function pick(i){const a=drive.selection.snapshot().offer;assert.ok(drive.confirmSelection({offerId:a.id,cardId:a.candidates[i]}).ok);lesson.update();}
  return {drive,race,session,lesson,step,repeat,pick};
}
test('01: requires driven distance, both real steering directions then a brake to standstill',async()=>{
  const {lesson,repeat,session}=await rig(1);repeat({},240);assert.equal(lesson.snapshot().phase,0);
  repeat(gas,200);assert.equal(lesson.snapshot().phase,1);
  repeat({...gas,steer:-1},12);assert.equal(lesson.snapshot().phase,2);
  repeat({...gas,steer:1},30);assert.equal(lesson.snapshot().phase,3);
  repeat({brake:1},200);assert.ok(lesson.snapshot().done);assert.ok(session.dist>30);
});
test('02: launch needs a fresh post-lights press; the lesson reads the official reaction clock',async()=>{
  const {race,lesson,repeat}=await rig(2);repeat({},goTickOf(race.lights)+4);assert.equal(lesson.snapshot().done,false);
  repeat(gas,12);assert.ok(lesson.snapshot().done);assert.ok(race.launchReaction.view('car-0').delayTicks>=0);
});
test('03: slow on entry, steer across first Harbor apex, then accelerate on asphalt',async()=>{
  const {drive,lesson,repeat}=await rig(3);
  repeat(()=>{const s=drive.session;const planned=aiDecide(track,s.params,drive.view(),AI_BASIC,.57);
    if(s.s>740&&s.s<810&&drive.view().forward>30)return {...planned,throttle:0,brake:.75};
    return planned;
  },1900);
  assert.equal(lesson.snapshot().done,true,JSON.stringify([lesson.snapshot(),drive.view().s]));
});
test('04: honest same-lap confirmed pass, observed blue flag and safely yielded teammate clearance',async()=>{
  const {drive,race,lesson,repeat}=await rig(4);let blueSeen=false;
  repeat(()=>{const v=drive.view(),p=lesson.snapshot().phase;blueSeen ||= Boolean(race.blueFlags.get(drive.carId));
    return aiDecide(track,drive.session.params,v,AI_BASIC,p===0?.70:.23,null,p===0?-4:-7,Infinity,0);
  },1600);
  assert.ok(blueSeen);assert.ok(lesson.snapshot().done,JSON.stringify([lesson.snapshot(),drive.view().s,race.overtakes.log]));
});
test('05: one real reroll, equip and drive under a measured modifier; held offer freezes physics',async()=>{
  const {drive,race,lesson,repeat,pick}=await rig(5);const first=drive.selection.snapshot().offer;
  repeat(gas,65);assert.equal(race.tick,0);assert.equal(first.candidates.length,3);
  assert.ok(drive.selection.reroll({offerId:first.id,index:0,expectedCardId:first.candidates[0]}).ok);
  lesson.update();assert.equal(lesson.snapshot().phase,1);
  pick(0);assert.equal(lesson.snapshot().phase,2);repeat(gas,700);
  assert.ok(lesson.snapshot().done);assert.ok(augmentFeedbackView(race,drive.carId).states.some(x=>x.active||x.passive));
});
test('06: real engine family becomes active; no free evolution during pause or idle observation',async()=>{
  const {drive,race,lesson,repeat}=await rig(6);const e=()=>augmentationView(race,drive.carId).cards.find(c=>c.id==='C01').evolution;
  assert.equal(e().current,0);assert.equal(e().evolved,false);for(let i=0;i<30;i++)lesson.update();assert.equal(e().current,0);
  repeat(gas,850);assert.ok(lesson.snapshot().done,JSON.stringify([lesson.snapshot(),e()]));
  assert.equal(e().evolved,true);assert.ok(synergyRaceView(race,drive.carId).completed.find(x=>x.id==='engine').activeTicks>0);
});
test('07: official damage, remaining clean driving, actual auto repair receipt',async()=>{
  const {drive,race,lesson,repeat}=await rig(7);const before=damageOf(race,drive.carId).parts.frontWing;
  repeat({},80);assert.equal(readRepair(race,drive.carId).history.length,0);assert.equal(lesson.snapshot().done,false);
  repeat(gas,600);assert.equal(lesson.snapshot().done,true,JSON.stringify(readRepair(race,drive.carId)));
  assert.equal(damageOf(race,drive.carId).parts.frontWing,before-5);
});
test('final: easy eight-car one-lap race, actual offer, reaction start, real apex and physical finish, no rank gate',async()=>{
  const {drive,race,lesson,repeat,pick}=await rig(8);pick(0);assert.equal(race.laps,1);
  repeat({},goTickOf(race.lights)+1);
  repeat(()=>aiDecide(track,drive.session.params,drive.view(),AI_BASIC,.45,null,4,Infinity,0),10000);
  assert.equal(drive.race.byId[drive.carId].finished,true);
  assert.equal(drive.session.lapTimes.length,1);
  assert.equal(lesson.snapshot().done,true,JSON.stringify([lesson.snapshot(),race.byId[drive.carId].contact.count]));
});
test('02: early physical gas and a post-GO retry experience the penalty but cannot earn a normal start',async()=>{
  const {race,lesson,repeat}=await rig(2),go=goTickOf(race.lights);repeat({},go-3);repeat(gas,5);repeat({},2);repeat(gas,110);
  assert.equal(race.launchReaction.jumpStatus('car-0',race.tick).penalized,true);assert.equal(lesson.snapshot().done,false);assert.equal(lesson.snapshot().failed,true);
});
test('03: ignoring the braking target does not earn a safe corner by elapsed time',async()=>{
  const {lesson,repeat}=await rig(3);repeat(gas,2000);
  assert.equal(lesson.snapshot().done,false);assert.equal(lesson.snapshot().failed,true);
});
test('04: coasting a positioned car without operating it earns neither the pass nor graduation',async()=>{
  const {lesson,repeat}=await rig(4);repeat({},800);
  assert.equal(lesson.snapshot().done,false);assert.equal(lesson.snapshot().phase,0);
});
