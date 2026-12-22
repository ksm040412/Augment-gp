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
test('final: easy eight-car one-lap race, actual offer, reaction start, real apex and physical finish, no rank gate',async()=>{
  const {drive,race,lesson,repeat,pick}=await rig(8);pick(0);assert.equal(race.laps,1);
  repeat({},goTickOf(race.lights)+1);
  repeat(()=>aiDecide(track,drive.session.params,drive.view(),AI_BASIC,.45,null,4,Infinity,0),10000);
  assert.equal(drive.race.byId[drive.carId].finished,true);
  assert.equal(drive.session.lapTimes.length,1);
  assert.equal(lesson.snapshot().done,true,JSON.stringify([lesson.snapshot(),race.byId[drive.carId].contact.count]));
});
