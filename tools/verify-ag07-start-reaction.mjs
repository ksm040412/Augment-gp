// Reproducible fixed-step opening analysis; not human reaction or Safari FPS.
import assert from 'node:assert/strict';
import {courseTrack,raceSetup,paramsFor} from './find-synergy-seeds.mjs';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {AI_REACTION_TICKS} from '../js/sim/start-reaction.js';
import {speedOf} from '../js/sim/car.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const P='car-0',frame=1000/60;
const training=[{season:19,launch:59,difficulty:'normal'},{season:97,launch:61,difficulty:'hard'},{season:2718,launch:117,difficulty:'easy'}];
const holdout=process.argv.includes('--holdout');
const refs=holdout?[{season:42,launch:211,difficulty:'normal'},{season:8843,launch:179,difficulty:'hard'},
 {season:173,launch:253,difficulty:'easy'}]:training;
const wide={easy:[18,30],normal:[12,21],hard:[9,16]};
const narrow={easy:[21,26],normal:[14,19],hard:[10,15]};

export function opening(id,{season,launch:launchSeed,difficulty},ranges=null,delay=11,gridOrder=false){
 const p=paramsFor(id,season);p.set('launchSeed',launchSeed);p.set('diff',difficulty);
 const {grid,setup,launch,seed}=raceSetup(p),track=courseTrack(id);
 const d=createRaceLoop(track,{order:grid.order,lights:launch.lights,paces:racePaces(setup),styles:raceStyles(),
   selectAugments:true,selectOpponentAugments:true,selectionSeed:seed,catalog30:true,evolution:true,extendedEvolution:true,
   enableSynergy:enableSynergies,startReaction:ranges?{seed:launch.seed,difficulty,ranges,gridOrder}:null});
 const {offer,actionToken}=d.selection.snapshot();
 assert.ok(d.confirmSelection({offerId:offer.id,cardId:offer.candidates.find(x=>x!=='L03'),actionToken}).ok);
 d.frame(0,true);
 let v2=null;
 for(let tick=0;tick<launch.goTick+900;tick++){
   if(tick===launch.goTick+delay)d.setInput({throttle:1,manualThrottle:true,atMs:tick*frame});
   if(tick===launch.goTick)assert.equal(speedOf(d.session.car),0);
   if(tick===launch.goTick+120)v2=+(speedOf(d.session.car)*3.6).toFixed(2);
   d.frame((tick+1)*frame,true);
 }
 const r=d.race,contacts=r.contact.log.filter(e=>e.type==='start');
 assert.equal(r.cars.length,8);assert.ok(r.cars.every(x=>!x.session.locked));
 if(ranges){
   assert.equal(r.launchReaction?.view(P).delayTicks,delay);
   assert.ok(r.cars.filter(c=>!c.isPlayer).every(c=>r.launchReaction.view(c.id).delayTicks>0));
 }
 const pass=r.overtakes.log;
 return {v2,contacts9:contacts.filter(e=>e.tick<=launch.goTick+540).length,
   contacts15:contacts.length,overtakes15:pass.length,playerPasses15:pass.filter(e=>e.passerId===P).length};
}
const summary=rows=>Object.fromEntries(['contacts9','contacts15','overtakes15','playerPasses15']
 .map(k=>[k,rows.reduce((n,x)=>n+x[k],0)]));
const fast={easy:[18,22],normal:[12,17],hard:[9,14]};
const modes=holdout?{legacy:[null,false],candidate:[AI_REACTION_TICKS,false]}:
 {legacy:[null,false],wide:[wide,false],narrow:[narrow,false],fast:[fast,false],ordered:[fast,true],candidate:[AI_REACTION_TICKS,false]};
const result=[];
for(const x of AG07_COURSES)for(const seed of refs){
 const entries=Object.fromEntries(Object.entries(modes).map(([id,[ranges,order]])=>[id,opening(x.id,seed,ranges,11,order)]));
 result.push({course:x.id,...seed,...entries});
}
console.log(JSON.stringify({seeds:refs,ranges:{wide,narrow,fast,candidate:AI_REACTION_TICKS},
 totals:Object.fromEntries(Object.keys(modes).map(k=>[k,summary(result.map(r=>r[k]))])),races:result},null,2));
