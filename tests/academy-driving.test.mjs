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
function approachStop(r){ // Actual control frames, following the existing AI steering line, no teleports.
  for(let i=0;i<1200&&r.session.dist<252&&!r.lesson.stopped;i++){
    const speed=r.drive.view().forward;
    const input=aiDecide(track,r.session.params,r.drive.view(),AI_BASIC,.65);
    r.step({...input,throttle:speed<39?.6:0,brake:speed>43?.3:0});
  }
  assert.ok(r.session.dist>=250,'arrived in the real stop zone');
}
test('01: requires driven distance, both real steering directions then a brake to standstill',async()=>{
  const r=await rig(1),{lesson,repeat,session}=r;repeat({},240);assert.equal(lesson.snapshot().phase,0);
  repeat(gas,200);assert.equal(lesson.snapshot().phase,1);
  repeat({...gas,steer:-1},12);assert.equal(lesson.snapshot().phase,2);
  repeat({...gas,steer:1},30);assert.equal(lesson.snapshot().phase,3);
  approachStop(r);repeat({brake:1},200);assert.ok(lesson.snapshot().done);assert.ok(session.dist>30);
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
const carState=r=>r.race.cars.map(({id,session:s,contact})=>({
  id,car:{...s.car},s:s.s,dist:s.dist,lap:s.lap,time:s.time,tick:s.tick,contacts:contact.count
}));
test('04: no input or generated auto acceleration leaves all eight cars and their rendered poses frozen',async()=>{
  const r=await rig(4),{race,drive,lesson,repeat}=r;
  const prior=carState(r),pose=drive.poses(),others=drive.others();
  assert.equal(pose.cur.x,r.session.car.x);assert.equal(pose.cur.y,r.session.car.y);
  for(const q of others)assert.deepEqual(q.cur,(({x,y,heading})=>({x,y,heading}))(race.byId[q.id].session.car));
  repeat({},1800);repeat({throttle:1,autoAccel:true,manualThrottle:false},140);repeat({},655);
  assert.equal(race.tick,0);assert.equal(drive.clock.tick,0);assert.deepEqual(carState(r),prior);
  assert.deepEqual(drive.poses(),pose);assert.deepEqual(drive.others(),others);
  assert.equal(race.overtakes.log.length,0);assert.equal(lesson.snapshot().done,false);
  assert.equal(lesson.snapshot().failed,false);assert.equal(lesson.snapshot().waitingForManual,true);
  assert.equal(drive.queueThrottleTap(),false);assert.equal(drive.requestRecover(),false);
});
// Prior one-tick exploit: wait as long as desired, then commit exactly one real
// manual-gas physics tick. It may launch the drill, but cannot count as a pass.
for(const idle of [0,60,120,180,240,300,1800])test(`04: idle ${idle} frames, one genuine throttle tick, then idle earns no stage`,async()=>{
  const r=await rig(4);const {lesson,step,race}=r;
  r.repeat({},idle);assert.equal(race.tick,0);
  step(gas);step(gas);assert.equal(race.tick,1);
  r.repeat({},1600);
  assert.equal(lesson.snapshot().phase,0);assert.equal(lesson.snapshot().done,false);assert.equal(lesson.snapshot().failed,true);
});
test('04: generated throttle after one manual tick cannot earn a pass, later manual gas cannot retroactively credit',async()=>{
  const r=await rig(4);r.step(gas);r.step(gas);assert.equal(r.race.tick,1);
  r.repeat({throttle:1,autoAccel:true,manualThrottle:false},140);r.repeat({},655);
  assert.equal(r.lesson.snapshot().failed,true);assert.equal(r.lesson.snapshot().phase,0);
  r.repeat(gas,200);assert.equal(r.lesson.snapshot().done,false);
});
const drivePass=(r)=>r.repeat(()=>r.lesson.snapshot().phase?{}:aiDecide(track,r.drive.session.params,r.drive.view(),AI_BASIC,.70,null,-4,Infinity,0),84);
test('04: after waiting 30 seconds, real manual driving passes and yields through the actual blue flag',async()=>{
  const r=await rig(4),before=carState(r);r.repeat({},1800);
  assert.deepEqual(carState(r),before);assert.equal(r.race.tick,0);
  drivePass(r);assert.equal(r.lesson.snapshot().phase,1);assert.equal(r.lesson.snapshot().waitingForManual,false);
  r.repeat(gas,15);r.repeat({},1500);
  assert.equal(r.lesson.snapshot().done,true);assert.equal(r.race.byId['car-0'].contact.count,0);
});
test('04: an active launch frame after a long rendering gap does not consume waiting time',async()=>{
  const r=await rig(4);r.drive.setInput(gas);r.drive.frame(30000,true,true);r.lesson.update();
  assert.equal(r.race.tick,0);assert.equal(r.lesson.snapshot().waitingForManual,false);
  r.drive.frame(30000+1000/60,true,true);assert.equal(r.race.tick,1);
});
test('04: after a genuine pass auto-only throttle does not satisfy the manual yielding requirement',async()=>{
  const r=await rig(4);drivePass(r);assert.equal(r.lesson.snapshot().phase,1);
  r.repeat({throttle:1,autoAccel:true,manualThrottle:false},150);r.repeat({},1500);
  assert.equal(r.lesson.snapshot().done,false);assert.equal(r.lesson.snapshot().failed,true);
});
test('04: a genuine pass followed by pure no input does not graduate the blue-flag stage',async()=>{
  for(const taps of [0,1]){
    const r=await rig(4);drivePass(r);assert.equal(r.lesson.snapshot().phase,1);
    r.repeat(gas,taps);r.repeat({},1500);
    assert.ok(r.race.blueFlags,'blue');assert.equal(r.lesson.snapshot().phase,1);
    assert.equal(r.lesson.snapshot().done,false);assert.equal(r.lesson.snapshot().failed,true);
  }
});
test('04: natural yielding needs neither steering nor braking: lift, or keep light throttle on the safe side',async()=>{
  // 2단계에서 조향 0·제동 0. (가) 0.25초 뒤 가속을 놓음 (나) 약한 가속 유지 (다) 깃발을 본 뒤 가속을 놓음
  for(const [name,input] of [
    ['release',(i)=>i<15?gas:{}],
    ['light',()=>({throttle:.2})],
    ['lift-on-flag',(i,r)=>r.race.blueFlags.get('car-0')?{}:{throttle:.3}],
  ]){
    const r=await rig(4);drivePass(r);assert.equal(r.lesson.snapshot().phase,1);
    let flagged=false;r.repeat(i=>{flagged||=Boolean(r.race.blueFlags.get('car-0'));return input(i,r);},1500);
    assert.ok(flagged,name);assert.ok(r.lesson.snapshot().done,name+JSON.stringify(r.lesson.snapshot()));
    assert.equal(r.race.byId['car-0'].contact.count,0,name);
  }
});
test('01: real stopping target stays fixed from lesson start and accepts only asphalt within its bounds',async()=>{
  const r=await rig(1),{lesson,repeat,session}=r;
  const before=lesson.snapshot().target;assert.deepEqual([before.start,before.end],[250,340]);
  repeat(gas,200);repeat({...gas,steer:-1},12);repeat({...gas,steer:1},30);
  const target=lesson.snapshot().target;assert.deepEqual(target,before);assert.equal(lesson.snapshot().phase,3);
  assert.ok(target.startDist>=target.entryDist&&target.endDist>target.startDist);
  repeat({},5);assert.deepEqual(lesson.snapshot().target,target);
  repeat({brake:1},200);assert.equal(lesson.snapshot().done,false,'stopping before target does not pass');
  approachStop(r);repeat({brake:1},200);assert.ok(lesson.snapshot().done);
  assert.ok(session.dist>=target.startDist&&session.dist<=target.endDist);
  assert.equal(session.surface,'asphalt');
});
test('01: speeding through the stop zone requires retry, not completion somewhere further along',async()=>{
  const {lesson,repeat,session,drive}=await rig(1);
  repeat(gas,200);repeat({...gas,steer:-1},12);repeat({...gas,steer:1},30);
  const target=lesson.snapshot().target;repeat(()=>({...aiDecide(track,session.params,drive.view(),AI_BASIC,.65),throttle:1,brake:0}),800);
  assert.ok(session.dist>target.endDist);assert.equal(lesson.snapshot().done,false);
  assert.equal(lesson.snapshot().failed,true);
});
