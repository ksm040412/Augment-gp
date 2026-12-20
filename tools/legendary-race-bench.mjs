// Offline matched experiment. No imports by gameplay. No position/time/result injection.
// node tools/legendary-race-bench.mjs COURSE MODE CARDS [SEASON_SEED [PROBE]]
// e.g. harbor-ring candidate L04:1,R05:3 9 ; MODE = official | balance | reference | candidate.
// CARDS "-" = no card Control. Opponents use the real race AI, but no cards in this isolating arm.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRace,stepRace,setDriver,PLAYER_ID,goTickOf,raceStandings} from '../js/sim/race.js';
import {getRaceResult} from '../js/sim/race-results.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createStartReaction} from '../js/sim/start-reaction.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,prepareAugmentStep,augmentationView} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,archivedRepair} from '../js/sim/damage-recovery.js';
import {deltaS} from '../js/sim/track.js';

const P=PLAYER_ID;
const f=n=>+n.toFixed(3);
export function pairMetrics(log){
 const pairs=new Map();let quick=0;
 for(const e of log){const k=[e.passerId,e.passedId].sort().join('/'),prev=pairs.get(k);
  if(prev&&prev.passerId===e.passedId&&e.tick-prev.tick<=300)quick++; pairs.set(k,e);}
 return {passes:log.length,quick,repeat:log.length-pairs.size};
}
function train(race){
 const fronts=new Map();
 for(const a of race.cars){if(a.finished)continue;
  const s=a.session;let best=Math.min(40,Math.hypot(s.car.vx,s.car.vy)),found=null;
  for(const b of race.cars){if(a===b||b.finished||Math.abs(s.lateral-b.session.lateral)>=2.4)continue;
   const gap=deltaS(race.track,s.s,b.session.s);if(gap>=5&&gap<=best){best=gap;found=b.id;}}
  fronts.set(a.id,found);
 }
 return [...fronts.values()].some(a=>a&&fronts.get(a));
}
export function runBench(course,mode,spec='-',seasonSeed=9,probe='normal'){
 assert.ok(['official','balance','candidate','reference'].includes(mode));
 const slot=new Map(),cards=spec==='-'?[]:spec.split(',').map(x=>{const [id,n]=x.split(':');return [id,+n];});
 for(const [id,l] of cards){assert.ok([1,3,5,7].includes(l)&&!slot.has(l));slot.set(l,id);}
 assert.ok(['normal','yield','coast','wall','positionDrop'].includes(probe));
 const track=courseTrack(course),{grid,setup,launch}=raceSetup(paramsFor(course,seasonSeed));
 const race=createRace(track,{seed:1,order:grid.order,lights:launch.lights});
 const player=race.byId[P],styles=raceStyles(),paces=racePaces(setup);
 assert.equal(player.slot,8);
 enableCatalog30(race,mode==='official'?undefined:mode);enableEvolution(race,true);
 assert.ok(enableSynergies(race));race.synergyTrial.register(P,'bench');assert.ok(enableAugmentFeedback(race,P));
 assert.ok(enableDamage(race,damageTrialOptions('guard')));
 assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
 let feed=0,interventionStart=null,interventionRank=null,interventionWorst=null;
 let wallHitTicks=0,wallIncidents=0,lastWall=-1;const wallSamples=[];
 const acquisition=[],seen=new Set(),effects=Object.fromEntries(cards.map(([id])=>[id,{equipped:0,applied:0,benefit:0}]));
 const caps=[3000,5000,3000,3000],clippedBpTicks=[0,0,0,0];let clipSamples=0;
 for(const c of race.cars){const ai=createAiDriver(c.id,track,{pace:paces[c.id]??1,style:styles[c.id]??null});
  if(c.id===P&&probe!=='normal'){
   const peek=ai.peek.bind(ai);
   ai.peek=v=>{const frame=peek(v);if(c.session.lap!==(probe==='positionDrop'?0:2))return frame;
    if(interventionStart==null&&(probe==='positionDrop'?(race.tick>go+120&&raceStandings(race).find(q=>q.id===P).position<=4):c.session.s>track.length*.15)){interventionStart=race.tick;interventionRank=raceStandings(race).find(q=>q.id===P).position;}
    const n=race.tick-interventionStart;
    if(interventionStart===null||n>=(probe==='yield'?240:probe==='positionDrop'?150:probe==='wall'?95:600))return frame;
    if(probe==='positionDrop')return {...frame,kind:'set',throttle:0,brake:0.6};
    if(probe==='yield')return {...frame,kind:'set',throttle:0,brake:.35};
    if(probe==='wall')return {...frame,kind:'set',throttle:.80,brake:0,steer:1};
    return {...frame,kind:'set',brake:0};
   };
  }
  setDriver(race,c.id,ai,{log:false});
 }
 race.launchReaction=createStartReaction(race.cars,goTickOf(race.lights),launch.seed,setup.difficulty,styles);
 const go=goTickOf(race.lights);let trainTicks=0,trainSampleTicks=0,activeSpeed=0,over180=0,mid=0,brakes=0;
 while(race.finishOrder.length!==8&&race.tick<90000){
  const lap=player.session.lap+1,id=slot.get(lap);
  if(!player.finished&&id&&!seen.has(lap)){
   assert.ok(grantTrialAugment(race,P,id),'Illegal designated install '+[course,id,lap,race.tick]);
   // Actual card installed; only multi-card fixture records, in 1/3/5/7 order, get synergy membership.
   if(cards.length>1)race.synergyTrial.receipt({raceId:'bench',carId:P,lap,cardId:id,offerId:'designated-'+lap});
   seen.add(lap);acquisition.push({id,lap,tick:race.tick});
  }
  // Read-only pre-step projection sampled every 60th active tick (not an exact tick integral).
  if(race.tick>go&&!player.finished&&seen.size&&race.tick%60===0){
    const projected=prepareAugmentStep(race,race.tick+1,raceStandings,false);
    const row=projected?.rows[race.cars.indexOf(player)];
    if(row?.feedbackTotals){for(let i=0;i<4;i++){const x=row.feedbackTotals[i];clippedBpTicks[i]+=Math.abs(x-Math.max(-2000,Math.min(caps[i],x)));}clipSamples++;}
  }
  stepRace(race);
  if(race.tick<=go)continue;
  if(race.tick%6===0){trainSampleTicks++;if(train(race))trainTicks++;}
  if(!player.finished){
   const speed=Math.hypot(player.session.car.vx,player.session.car.vy)*3.6;
   activeSpeed+=speed;feed++;if(speed>=180)over180++;else if(speed>=150)mid++;if(player.session.held.brake>0)brakes++;
   if(probe!=='normal'&&player.session.wallHit?.tick===player.session.tick){
    wallHitTicks++;
    if(race.tick>lastWall+1){wallIncidents++;if(wallSamples.length<6)wallSamples.push({tick:race.tick,kmh:f(speed),normalMps:f(player.session.wallHit.vn),stack:augmentationView(race,P).cards.find(c=>c.id==='L13')?.progress?.[0]?.stacks??null});}
    lastWall=race.tick;
   }
   const s=augmentFeedbackView(race,P);
   for(const x of s.states){const e=effects[x.id];if(!e)continue;e.equipped++;if(x.active||x.passive)e.applied++;if(x.benefit||x.passive)e.benefit++;}
   if(interventionStart!==null&&race.tick-interventionStart<=900&&race.tick%6===0){
    const rank=raceStandings(race).find(q=>q.id===P).position;interventionWorst=Math.max(interventionWorst??0,rank);
   }
  }
 }
 const result=getRaceResult(race),entry=result?.entries.find(c=>c.carId===P);
 assert.equal(result?.pointsTotal,39);assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));assert.equal(seen.size,cards.length);
 const manifest=synergyRaceView(race,P)?.completed??[],damage=archivedDamage(race),repairs=archivedRepair(race);
 return {course,mode,spec,seasonSeed,probe,source:'designated; seven opponents with no cards',grid:player.slot,acquisition,
  time:f(entry.elapsedTime),rank:entry.rank,finishers:8,vehicleLaps:80,points:result.pointsTotal,
  ...pairMetrics(race.overtakes.log),contacts:race.contact.log.filter(x=>x.type==='start').length,
  spins:race.cars.reduce((n,c)=>n+c.spin.count,0),damageHits:damage?.hits??0,
  playerDamage:damage?.cars?.[P]?.hits??0,teleportRecoveries:race.cars.reduce((n,c)=>n+c.session.recoveries,0),
  repaired:Object.values(repairs??{}).flatMap(x=>x.history).reduce((n,h)=>n+(h.type==='reset'?0:(h.before-h.after)),0),
  trainSecSampled:f(trainTicks*.1),trainSamples:trainSampleTicks,effects,clipSamples,clippedBpMean:clippedBpTicks.map(n=>clipSamples?f(n/clipSamples):0),
  avgKmh:f(activeSpeed/feed),over180:f(over180/feed),band150to180:f(mid/feed),brakeShare:f(brakes/feed),
  synergies:manifest.map(x=>({id:x.id,...(x.activeTicks===undefined?{}:{ticks:x.activeTicks}),...(x.bankCredits?{credits:x.bankCredits}:{}),...(x.rewardTick?{reward:x.rewardTick}:{})})),
  ...(interventionStart!==null?{interventionStart,interventionRank,interventionWorst,wallHitTicks,wallIncidents,wallSamples}: {})};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [course='harbor-ring',mode='official',spec='-',seed='9',probe='normal']=process.argv.slice(2);
 console.log(JSON.stringify(runBench(course,mode,spec,+seed,probe)));
}
