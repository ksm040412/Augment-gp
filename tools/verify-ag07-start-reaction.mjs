// Fixed-step start experiment, not a human reaction time or Safari performance test.
import assert from 'node:assert/strict';
import {courseTrack,raceSetup,paramsFor} from './find-synergy-seeds.mjs';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {speedOf} from '../js/sim/car.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const P='car-0',frame=1000/60;
function run(id,delay,policy,active=true,auto=false){
 const p=paramsFor(id,19),{grid,setup,launch,seed}=raceSetup(p),track=courseTrack(id);
 const d=createRaceLoop(track,{order:grid.order,lights:launch.lights,paces:racePaces(setup),styles:raceStyles(),
  selectAugments:true,selectOpponentAugments:true,selectionSeed:seed,catalog30:true,evolution:true,extendedEvolution:true,
  enableSynergy:enableSynergies,startReaction:active?{seed:launch.seed,difficulty:setup.difficulty,policy}:null});
 const {offer,actionToken}=d.selection.snapshot();
 assert.ok(d.confirmSelection({offerId:offer.id,cardId:offer.candidates.find(x=>x!=='L03'),actionToken}).ok);
 d.frame(0,true);
 let v2=null;
 for(let tick=0;tick<launch.goTick+540;tick++){
   if(tick===launch.goTick+delay)d.setInput({throttle:1,autoAccel:auto,atMs:tick*frame});
   if(tick===launch.goTick)assert.equal(speedOf(d.session.car),0);
   if(tick===launch.goTick+120)v2=+(speedOf(d.session.car)*3.6).toFixed(2);
   d.frame((tick+1)*frame,true);
 }
 const r=d.race;
 assert.equal(r.cars.length,8);assert.ok(r.cars.every(x=>!x.session.locked));
 const ai=r.cars.filter(x=>x.id!==P);
 const gears=ai.map(x=>r.launchReaction?.view(x.id)?.grade).filter(Boolean);
 if(active)assert.equal(gears.length,7);
 return {lineCrossed:r.cars.filter(x=>x.session.started).length,grade:r.launchReaction?.view(P)?.grade??'old',v2,contacts:r.contact.log.filter(e=>e.type==='start').length,ai:gears};
}
const strict={perfect:9,good:18,boostTicks:60,earlyTicks:30,earlyThrottle:.2};
const relaxed={...strict,perfect:11,good:20};
const harbor=Object.fromEntries([-10,0,10,15,19,24].map(k=>[k,{old:run('harbor-ring',k,strict,false),strict:run('harbor-ring',k,strict),relaxed:run('harbor-ring',k,relaxed)}]));
const courses=AG07_COURSES.map(({id})=>({id,old:run(id,0,relaxed,false,true),trial:run(id,0,relaxed,true,true)}));
assert.equal(courses.length,10);
console.log(JSON.stringify({harbor,courses},null,2));
