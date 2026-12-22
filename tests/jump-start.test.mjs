import test from 'node:test';
import assert from 'node:assert/strict';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {gridSlotStart,goTickOf} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {carAhead,nearbyTraffic} from '../js/sim/contact.js';
import {sessionView,createSession} from '../js/sim/session.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {raceStyles,racePaces} from '../js/ui/race-setup.js';
import {grantTrialAugment} from '../js/sim/augment.js';
import {enableDamage,damageOf} from '../js/sim/damage.js';
import {LAP_CHECKPOINT_RULES,JUMP_CHECKPOINT_RULES} from '../js/sim/lap-checkpoint.js';

const id='car-0',track=courseTrack('harbor-ring'),lights={count:5,firstTick:2,gapTicks:2,holdTicks:10},go=goTickOf(lights);
function make(extra={}){
 const d=createRaceLoop(track,{lights,startReaction:{seed:59,difficulty:'normal'},jumpStart:true,...extra});
 d.frame(0,true);return d;
}
function run(d,to){while(d.race.tick<to){const before=d.race.tick;d.frame((before+1)*1000/60,true);if(d.race.tick===before)throw Error('clock did not advance');}}
const jump=d=>d.race.launchReaction.jumpStatus(id,d.race.tick);
const reaction=d=>d.race.launchReaction.view(id);
function foul(d){run(d,go-1);d.setInput({throttle:1,manualThrottle:true});run(d,go);assert.equal(jump(d).penalized,true);}
test('last red physics sample is a foul; green boundary and following sample launch normally with unchanged physics, including C02',()=>{
 for(const card of [false,true]){
  const early=make();if(card)grantTrialAugment(early.race,id,'C02');foul(early);
  for(const plus of [0,1]){
   const a=make(),b=make({jumpStart:false});
   for(const d of [a,b]){if(card)grantTrialAugment(d.race,id,'C02');run(d,go+plus);d.setInput({throttle:1});run(d,go+plus+4);}
   assert.equal(jump(a).penalized,false);assert.deepEqual(a.session.car,b.session.car);
   assert.equal(reaction(a).delayTicks,plus);
  }
 }
});
test('cancel or blur before the next update keeps an already received foul, but never keeps launch authorization',()=>{
 const d=make();run(d,go-2);d.setInput({throttle:1});d.clearStartInput();d.setInput({});
 assert.ok(jump(d).penalized);run(d,go+65);assert.equal(reaction(d).tick,null);assert.equal(d.view().forward,0);
 d.setInput({throttle:1});run(d,go+66);assert.equal(reaction(d).tick,go+66);
});
test('60 post-green ticks without engine thrust or reverse; launch on first allowed tick only with new held gas',()=>{
 const d=make();foul(d);const pos=[d.session.car.x,d.session.car.y];
 d.setInput({});run(d,go+1);d.setInput({throttle:1});
 for(let n=2;n<=60;n++){
   run(d,go+n);assert.deepEqual([d.session.car.x,d.session.car.y],pos);
   assert.equal(reaction(d).tick,null);assert.equal(jump(d).remainingTicks,60-n);
 }
 run(d,go+61);assert.equal(reaction(d).tick,go+61);assert.ok(d.view().forward>0);
});
test('red repeats and brake+gas count once, holding across green or releasing a renewed press never auto-launches',()=>{
 for(const mode of ['continuous','release','cancel','hidden']){
  const d=make();run(d,2);
  for(let i=0;i<4;i++){d.setInput({throttle:1,brake:1,manualThrottle:true});run(d,3+i*2);d.setInput({});run(d,4+i*2);}
  d.setInput({throttle:1,manualThrottle:true});run(d,go+5);
  assert.deepEqual(jump(d),{penalized:true,remainingTicks:55});
  if(mode!=='continuous'){
    d.setInput({});run(d,go+6);d.setInput({throttle:1});run(d,go+10);
    if(mode==='cancel')d.clearStartInput();
    if(mode==='hidden'){d.hide();d.show();d.frame(d.race.tick*1000/60,true);}
    d.setInput({});
  }
  run(d,go+90);assert.equal(reaction(d).tick,null);assert.equal(d.view().forward,0);
  d.setInput({});run(d,go+91);d.setInput({throttle:1});run(d,go+92);assert.ok(d.view().forward>0);
 }
});
test('auto-acceleration preference, steering, brake, and opening card controls cannot cause a penalty',()=>{
 for(const controls of [{throttle:1,manualThrottle:false,autoAccel:true},{brake:1},{steer:-1}]){
  const d=make();d.setInput(controls);run(d,go+5);assert.equal(jump(d).penalized,false);assert.equal(reaction(d).tick,null);
 }
 const d=make({selectAugments:true,selectOpponentAugments:true,catalog30:true});
 d.setInput({throttle:1});d.frame(100,true);assert.equal(d.race.tick,0);choose(d);
 d.setInput({});d.frame(0,true);run(d,go+1);assert.equal(jump(d).penalized,false);assert.equal(reaction(d).tick,null);
});
function choose(d){const v=d.selection.snapshot();assert.ok(d.confirmSelection({offerId:v.offer.id,cardId:v.offer.candidates.find(x=>x!=='L03'),actionToken:v.actionToken}).ok);}
test('resume pins old/new rule and refuses cross-version journals without changing stored bytes',async()=>{
 const makeSeason=(jumpStart,resumeCheckpoint)=>{const d=make({jumpStart,selectAugments:true,selectOpponentAugments:true,catalog30:true});const cp=d.enableLapCheckpoints({resumeCheckpoint});return {d,cp};};
 for(const enabled of [false,true]){
  const {d,cp}=makeSeason(enabled);choose(d);const save=cp.snapshot();
  assert.equal(save.rules,enabled?JUMP_CHECKPOINT_RULES:LAP_CHECKPOINT_RULES);
  const resume=makeSeason(true,save);
  await resume.cp.restore(save);assert.deepEqual(resume.cp.snapshot(),save);
  const restored=resume.d;restored.frame(0,true);run(restored,go-1);restored.setInput({throttle:1});run(restored,go);
  assert.equal(jump(restored)?.penalized??false,enabled);
  restored.setInput({});run(restored,go+1);restored.setInput({throttle:1});run(restored,go+2);
  assert.equal(reaction(restored).tick===null,enabled);
  const swapped={...save,rules:enabled?LAP_CHECKPOINT_RULES:JUMP_CHECKPOINT_RULES};
  await assert.rejects(makeSeason(true,swapped).cp.restore(swapped));
 }
});
test('real 8-car 60Hz Harbor grid: no collision with penalized player at slots 1/3/5/8 on all difficulties',()=>{
 for(const stay of [false,true])for(const slot of [1,3,5,8])for(const difficulty of ['easy','normal','hard']){
  const d=make({startReaction:{seed:59,difficulty},styles:raceStyles(),paces:racePaces({difficulty,round:1})});
  // Slots 8 and 3 are attainable; 1 and 5 are stress fixtures on the same official grid.
  // Swap only starting slots/positions, never change controller, hitbox or collision flag.
  const entries=d.race.cars,me=d.race.byId[id],other=entries.find(c=>c.slot===slot);
  if(other!==me){
   for(const [c,n] of [[other,8],[me,slot]]){
    const initial=createSession(track,{carId:c.id,start:gridSlotStart(track,n)});
    Object.assign(c.session.car,initial.car);for(const key of ['index','s','lateral','halfWidth','anchorS'])c.session[key]=initial[key];
    c.slot=n;c.startBehind=track.length-c.session.s;
   }
   entries.sort((a,b)=>a.slot-b.slot);
  }
  enableDamage(d.race);assert.equal(d.race.contacts,true);
  foul(d);d.setInput({});run(d,go+2);if(!stay)d.setInput({throttle:1});run(d,go+61);
  assert.equal(reaction(d).tick,stay?null:go+61);
  run(d,go+(stay?300:120));assert.equal(me.contact.count,0,[slot,difficulty,stay].join(' '));assert.equal(me.spin.active,false);
  assert.ok(Object.values(damageOf(d.race,id).parts).every(v=>v===0));
 }
});

test('actual lap-2 replay of a red/green edge trace matches all 8 cars under its original launch rules',async()=>{
 for(const enabled of [false,true]){
  const setup={selectAugments:true,selectOpponentAugments:true,catalog30:true};
  const source=make({...setup,jumpStart:enabled});
  const journal=source.enableLapCheckpoints();choose(source);source.frame(0,true);
  run(source,go-1);source.setInput({throttle:1});run(source,go);
  source.setInput({});run(source,go+1);source.setInput({throttle:1});run(source,go+70);
  assert.equal(reaction(source).tick,go+(enabled?61:2));
  const pilot=createAiDriver(id,track,{pace:1}),entry=source.race.byId[id];
  for(let i=0;i<12000&&source.session.lap<1;i++){
   const r=source.race,tick=r.tick+1,frame=pilot.next({carId:id,tick,state:sessionView(entry.session),lead:carAhead(r,entry),traffic:nearbyTraffic(r,entry)});
   source.setInput(frame);source.frame(tick*1000/60,true);
  }
  const saved=journal.snapshot();assert.equal(saved.lap,2);
  const restored=make({...setup,jumpStart:true});const cj=restored.enableLapCheckpoints({resumeCheckpoint:saved});
  await cj.restore(JSON.parse(JSON.stringify(saved)),{yieldTask:async()=>{}});
  assert.deepEqual(cj.snapshot(),saved);assert.deepEqual(reaction(restored),reaction(source));
  assert.deepEqual(restored.race.cars.map(c=>c.session.car),source.race.cars.map(c=>c.session.car));
 }
});
