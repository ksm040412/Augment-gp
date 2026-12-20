import test from 'node:test';
import assert from 'node:assert/strict';
import {START_TRIAL,gradeAt,gridReaction,inputTick,withStartBonus} from '../js/sim/start-reaction.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {setDriver} from '../js/sim/race.js';
import {createStationaryDriver} from '../js/sim/drivers.js';
import {grantTrialAugment} from '../js/sim/augment.js';
import {speedOf} from '../js/sim/car.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {raceStyles} from '../js/ui/race-setup.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
const P='car-0',t=courseTrack('harbor-ring'),step=1000/60,lights={count:5,firstTick:2,gapTicks:2,holdTicks:10},go=20;
function loop(extra={}){const d=createRaceLoop(t,{lights,startReaction:{seed:59,difficulty:'normal'},...extra});d.race.contacts=false;d.frame(0,true);return d;}
function run(d,to){while(d.race.tick<to)d.frame((d.race.tick+1)*step,true);}
const view=d=>d.race.launchReaction.view(P),speed=d=>speedOf(d.session.car);
test('strict 60Hz windows and normal base; no movement on red or time penalty',()=>{
 for(const [delay,grade] of [[-1,'early'],[0,'perfect'],[9,'perfect'],[11,'perfect'],[12,'good'],[20,'good'],[21,'normal']]){
  const d=loop();run(d,go+Math.min(0,delay));assert.equal(speed(d),0);run(d,go+delay);
  d.setInput({throttle:1});run(d,Math.max(go+1,go+delay+1));
  assert.equal(view(d).grade,grade);assert.equal(d.race.byId[P].finishTime,null);
 }
});
test('twitch immediately before GO cannot turn early held gas into free boost; real earlier release still eligible',()=>{
 for(const [release,expected] of [[1,'normal'],[6,'perfect']]){
  const d=loop();d.setInput({throttle:1});run(d,go-release);d.setInput({});run(d,go);d.setInput({throttle:1});
  run(d,go+1);assert.equal(view(d).grade,expected);
  const prior=view(d);d.setInput({});d.setInput({throttle:1});run(d,go+90);assert.deepEqual(view(d),prior);
 }
});
test('auto starts with identical original physics; stale selection, pause/cancel, same-tick flapping cannot award early',()=>{
 const a=loop(),b=loop({startReaction:null});for(const d of [a,b]){d.setInput({throttle:1,autoAccel:true});run(d,go+120);}
 assert.equal(view(a).grade,'auto');assert.equal(speed(a),speed(b));assert.deepEqual(a.session.car,b.session.car);
 const d=loop();d.setInput({throttle:1});run(d,go-1);d.clearStartInput();d.setInput({});
 run(d,go+2);assert.equal(view(d).grade,null);d.setInput({throttle:1});d.setInput({});run(d,go+3);assert.equal(view(d).grade,null);
 d.setInput({throttle:1});run(d,go+4);assert.equal(view(d).grade,'perfect');
 const pick=loop({selectAugments:true,selectOpponentAugments:true,catalog30:true});
 pick.setInput({throttle:1});pick.frame(30,true);assert.equal(pick.race.tick,0);
 const s=pick.selection.snapshot(); const result=pick.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates.find(x=>x!=='L03'),actionToken:s.actionToken});
 assert.ok(result.ok);pick.setInput({});pick.frame(0,true);run(pick,go+1);assert.equal(view(pick).grade,null);
});
test('wall-timestamped genuine input yields identical first gas and grade across 30 vs 60Hz including between-frame edges',()=>{
 for(const delay of [0.2,8.3,10.9,11.9,12,17.2,19.9,20,21.1]){
  const one=fps=>{const d=loop();let sent=false;const at=(go+delay)*step;
   for(let i=1;i<=fps*3;i++){const now=i*1000/fps;
    if(!sent&&at<=now+1e-8){d.setInput({throttle:1,atMs:at});sent=true;}
    d.frame(now,true);}
   return [view(d),d.session.car.x,d.session.car.y,speed(d)];
  };
  assert.deepEqual(one(30),one(60),'reaction '+delay);
 }
 assert.equal(inputTick(40,0,1e8,0),45);
});
test('engine bonus additive, no second multiplier or cap bypass; measured actual C02 and clean post-window baseline',()=>{
 const a=loop(),b=loop({startReaction:null});for(const d of [a,b]){assert.ok(grantTrialAugment(d.race,P,'C02'));run(d,go);d.setInput({throttle:1});run(d,go+1);}
 assert.ok(Math.abs(speed(a)/speed(b)-1.5/1.4)<1e-8);
 const base={engineAccel:10},x={engineAccel:14.9};
 assert.equal(withStartBonus(base,x,4900,1000,5000,-2000).engineAccel,15);
 assert.equal(withStartBonus(base,x,4900,0,5000,-2000),x);
 run(a,go+61);assert.equal(a.race.launchReaction.bonus(P),0);
});
test('per-car AI delays depend on independent seed, style and difficulty; actual seven cars launch under same bounds',()=>{
 const d=loop({styles:raceStyles()});run(d,go+45);
 const rows=d.race.cars.filter(c=>c.id!==P).map(c=>{
  const s=d.race.launchReaction.view(c.id);
  assert.equal(s.delayTicks,gridReaction(59,c.id,'normal',raceStyles()[c.id]));
  assert.equal(s.grade,gradeAt(s.delayTicks));return s;
 });
 assert.ok(new Set(rows.map(x=>x.grade)).size>1);
 assert.ok(gridReaction(59,'car-1','easy','reserved')>gridReaction(59,'car-1','hard','attack'));
 const a=ag07LaunchPlan(new URLSearchParams('launchSeed=59'));
 const b=ag07LaunchPlan(new URLSearchParams('launchSeed=59&start=1'));assert.deepEqual(a,b);
 assert.ok(a.holdTicks>=42&&a.holdTicks<=102);
});
