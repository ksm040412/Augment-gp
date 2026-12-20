import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_REACTION_TICKS,gridReaction,inputTick,formatReactionTime} from '../js/sim/start-reaction.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {grantTrialAugment} from '../js/sim/augment.js';
import {speedOf} from '../js/sim/car.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {raceStyles} from '../js/ui/race-setup.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
const P='car-0',t=courseTrack('harbor-ring'),step=1000/60,lights={count:5,firstTick:2,gapTicks:2,holdTicks:10},go=20;
function loop(extra={}){const d=createRaceLoop(t,{lights,startReaction:{seed:59,difficulty:'normal'},...extra});d.race.contacts=false;d.frame(0,true);return d;}
function run(d,to){while(d.race.tick<to)d.frame((d.race.tick+1)*step,true);}
const view=d=>d.race.launchReaction.view(P),speed=d=>speedOf(d.session.car);
test('hold before GO stays still indefinitely; real release and new press are required',()=>{
 const d=loop();
 d.setInput({throttle:1});run(d,go);assert.equal(speed(d),0);
 run(d,go+300);assert.equal(speed(d),0);assert.equal(view(d).awaitRelease,true);
 d.setInput({throttle:1});run(d,go+320);assert.equal(speed(d),0);
 d.setInput({});run(d,go+321);assert.equal(view(d).awaitRelease,false);
 d.setInput({throttle:1});run(d,go+322);
 assert.ok(speed(d)>0);assert.deepEqual(view(d),{tick:go+322,delayTicks:321,awaitRelease:false});
});
test('first valid tap is a normal tick; held gas plus brake or brake-only release is never a start',()=>{
 const d=loop();run(d,go+9);
 d.setInput({throttle:1,brake:1,manualThrottle:true});run(d,go+10);
 d.setInput({throttle:1,brake:0,manualThrottle:true});run(d,go+11);assert.equal(speed(d),0);
 d.setInput({});run(d,go+12);
 d.setInput({throttle:1});d.setInput({});run(d,go+13);
 assert.equal(view(d).delayTicks,12);assert.ok(speed(d)>0);
 assert.equal(formatReactionTime(11),'0.183s');assert.equal(formatReactionTime(0),'0.000s');
});
test('auto gas cannot initiate a start, applies after first manual touch, and preserves brake',()=>{
 const d=loop(),auto={throttle:1,autoAccel:true};
 d.setInput(auto);run(d,go+25);assert.equal(speed(d),0);assert.equal(view(d).tick,null);
 d.setInput({...auto,manualThrottle:true});run(d,go+26);
 assert.equal(view(d).delayTicks,25);assert.ok(speed(d)>0);
 const first=speed(d);d.setInput(auto);run(d,go+29);assert.ok(speed(d)>first);
 const prior=speed(d);d.setInput({autoAccel:true,brake:1,throttle:0});run(d,go+32);
 assert.ok(speed(d)<prior);
});
test('red release, safety clear and held augment selection cannot leak a stale press',()=>{
 const cleared=loop();cleared.setInput({throttle:1});run(cleared,go-1);cleared.clearStartInput();
 cleared.setInput({});run(cleared,go+2);assert.equal(view(cleared).awaitRelease,false);assert.equal(speed(cleared),0);
 const fresh=loop();fresh.setInput({throttle:1});run(fresh,go-2);fresh.setInput({});run(fresh,go);
 fresh.setInput({throttle:1});run(fresh,go+1);assert.equal(view(fresh).delayTicks,0);
 const pick=loop({selectAugments:true,selectOpponentAugments:true,catalog30:true});
 pick.setInput({throttle:1});pick.frame(30,true);assert.equal(pick.race.tick,0);
 const s=pick.selection.snapshot();
 assert.ok(pick.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates.find(x=>x!=='L03'),actionToken:s.actionToken}).ok);
 pick.setInput({});pick.frame(0,true);run(pick,go+1);assert.equal(view(pick).tick,null);
});
test('cancel before a new press is committed cannot leave one tick of ghost throttle',()=>{
 const d=loop();run(d,go+10);
 d.setInput({throttle:1});d.clearStartInput();d.setInput({});
 run(d,go+11);assert.equal(view(d).tick,null);assert.equal(speed(d),0);
 d.setInput({throttle:1});run(d,go+12);assert.equal(view(d).delayTicks,11);
});
test('same timestamped input gets identical first gas, delay and pose at 30/60 Hz',()=>{
 for(const delay of [0,.2,8.3,10.9,11.9,12,17.2,20,21.1,47]){
  const one=fps=>{
    const d=loop();let sent=false;const at=(go+delay)*step;
    for(let i=1;i<=fps*3;i++){
      const now=i*1000/fps;
      if(!sent&&at<=now+1e-8){d.setInput({throttle:1,atMs:at});sent=true;}
      d.frame(now,true);
    }
    return [view(d),d.session.car.x,d.session.car.y,speed(d)];
  };
  assert.deepEqual(one(30),one(60),'reaction '+delay);
 }
 assert.equal(inputTick(40,0,1e8,0),45);
});
test('C02 and unaugmented motion are identical to legacy when first valid throttle is at the same tick',()=>{
 for(const c02 of [false,true]){
   const a=loop(),b=loop({startReaction:null});
   for(const d of [a,b]){
     if(c02)assert.ok(grantTrialAugment(d.race,P,'C02'));
     run(d,go+11);d.setInput({throttle:1});run(d,go+220);
   }
   assert.deepEqual(a.session.car,b.session.car);
 }
});
test('all seven AI receive deterministic nonzero delays in the configured bounds; signal is unchanged',()=>{
 for(const [difficulty,[lo,hi]] of Object.entries(AI_REACTION_TICKS)){
   const d=loop({styles:raceStyles(),startReaction:{seed:59,difficulty}});run(d,go+55);
   const rows=d.race.cars.filter(c=>c.id!==P).map(c=>{
     const delay=d.race.launchReaction.view(c.id).delayTicks;
     assert.equal(delay,gridReaction(59,c.id,difficulty,raceStyles()[c.id]));
     assert.ok(delay>=lo&&delay<=hi);return delay;
   });
   assert.ok(new Set(rows).size>1);
 }
 const a=ag07LaunchPlan(new URLSearchParams('launchSeed=59'));
 assert.deepEqual(a,ag07LaunchPlan(new URLSearchParams('launchSeed=59&start=1')));
 assert.ok(a.holdTicks>=42&&a.holdTicks<=102);
});
test('waiting brake, combined pedals, and auto gas never build reverse or move the car',()=>{
 for(const [label,command] of [
   ['brake',{brake:1}],
   ['combined',{throttle:1,brake:1}],
   ['automatic',{autoAccel:true,brake:1,manualThrottle:false}],
   ['automatic and manual combined',{autoAccel:true,brake:1,manualThrottle:true}],
 ]){
   const d=loop(),{x,y}=d.session.car;
   d.setInput(command);run(d,go+120);
   assert.equal(view(d).tick,null,label);assert.equal(speed(d),0,label);
   assert.deepEqual([d.session.car.x,d.session.car.y,d.session.car.reverseHold],[x,y,0],label);
   d.setInput({...command,brake:0});run(d,go+130);
   assert.equal(view(d).tick,null,label+' brake release is not a new gas press');
   d.clearStartInput(); // pointercancel/blur discards uncommitted press provenance.
   d.setInput({autoAccel:command.autoAccel,throttle:command.autoAccel?1:0,manualThrottle:false});
   run(d,go+131);assert.equal(speed(d),0,label);
   d.setInput({autoAccel:command.autoAccel,manualThrottle:true,throttle:1});
   run(d,go+132);assert.equal(view(d).delayTicks,131,label);assert.ok(speed(d)>0,label);
 }
});
test('the wait guard leaves imparted motion intact instead of pinning or zeroing the vehicle',()=>{
 const neutral=loop(),braking=loop();
 for(const d of [neutral,braking]){
   run(d,go+2);
   const c=d.session.car;
   // Model an impulse already imparted to the car; the ordinary subsequent physics must still run.
   c.vx=2*Math.cos(c.heading);c.vy=2*Math.sin(c.heading);
 }
 const original={...braking.session.car};
 braking.setInput({brake:1});
 run(neutral,go+12);run(braking,go+12);
 assert.deepEqual(braking.session.car,neutral.session.car);
 assert.ok(Math.hypot(braking.session.car.x-original.x,braking.session.car.y-original.y)>0);
 assert.ok(speed(braking)>0);assert.equal(view(braking).tick,null);
});
test('ordinary brake and reverse are restored immediately after valid launch',()=>{
 const a=loop(),b=loop({startReaction:null});
 for(const d of [a,b]){
   run(d,go+11);d.setInput({throttle:1});run(d,go+40);
   const v=speed(d);d.setInput({brake:1});run(d,go+44);
   assert.ok(speed(d)<v);
   run(d,go+240);
   assert.ok(d.view().forward<0);assert.ok(d.session.car.reverseHold>0);
 }
 assert.deepEqual(a.session.car,b.session.car);
});
