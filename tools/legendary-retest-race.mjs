// Deterministic Node 60 Hz balance benchmark. Inputs only; never set positions, speeds, laps or results.
// Eligible subject cards are installed by the real grant boundary for controlled comparison.
// Roles/ranks are produced by AI driving. Pace overrides are bench-only pilot controls; rival AI is unchanged.
import assert from 'node:assert/strict';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRace,stepRace,setDriver,PLAYER_ID,goTickOf,raceStandings} from '../js/sim/race.js';
import {getRaceResult} from '../js/sim/race-results.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createStartReaction} from '../js/sim/start-reaction.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {AUGMENT_STAT_CAPS,enableCatalog30,enableEvolution,grantTrialAugment,prepareAugmentStep,augmentationView} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,archivedRepair} from '../js/sim/damage-recovery.js';
import {deltaS} from '../js/sim/track.js';
import {pairMetrics} from './legendary-race-bench.mjs';

const P=PLAYER_ID;
const round=(n)=>+n.toFixed(3), rankOf=(r)=>raceStandings(r).find(x=>x.id===P).position;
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
export function runCase({course,seasonSeed=9,raceSeed=1,launchSeed=59,difficulty='normal',raceRound=1,pace=1,spec='-',overrides={},focus=null,
 group='one-card',arm=null,role=null,scoutLap=null}){
 const cards=spec==='-'?[]:spec.split(',').map(x=>{const [id,lap]=x.split(':');return [id,+lap];});
 const slot=new Map(cards.map(([id,lap])=>[lap,id]));
 assert.equal(cards.length,slot.size);
 const track=courseTrack(course),params=paramsFor(course,seasonSeed);params.set('diff',difficulty);params.set('round',raceRound);params.set('launchSeed',launchSeed);
 const {grid,setup,launch}=raceSetup(params),race=createRace(track,{seed:raceSeed,order:grid.order,lights:launch.lights});
 const player=race.byId[P],styles=raceStyles(),paces=racePaces(setup),go=goTickOf(race.lights);
 assert.equal(player.slot,8);
 // Assert the mode actually consumes each supplied override. A mis-plumbed benchmark is worse than no data.
 enableCatalog30(race,'candidate',overrides);
 assert.ok(enableEvolution(race,true));assert.ok(enableSynergies(race));race.synergyTrial.register(P,'retest');
 assert.ok(enableAugmentFeedback(race,P));assert.ok(enableDamage(race,damageTrialOptions('guard')));
 assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
 for(const c of race.cars)setDriver(race,c.id,createAiDriver(c.id,track,{pace:c.id===P?pace:paces[c.id],style:styles[c.id]??null}),{log:false});
 race.launchReaction=createStartReaction(race.cars,go,launch.seed,setup.difficulty,styles);

 const acquisition=[],acquired=new Set(),stats=Object.keys(AUGMENT_STAT_CAPS),clip=[0,0,0,0];
 const effects=Object.fromEntries(cards.map(([id])=>[id,{held:0,actual:0,positive:0,fullyClippedSamples:0,capLostBpSamples:0,projectionSamples:0,
  maxStacks:0,firstPositiveTick:null,firstAppliedTick:null,rankTicks:[0,0,0,0,0,0,0,0]}]));
 let clippingSamples=0,active=0,trainTicks=0,grassTicks=0,grassEpisodes=0,wallHitTicks=0,wallEpisodes=0,lastGrass=false,lastWall=-9999,totalKmh=0,brakes=0,high=0;
 let l04First=null,l04PeakAccel=0,l04ActualT10=0,l04SuppressionSample=null,l04RedzoneSample=null;
 while(race.finishOrder.length!==8&&race.tick<105000){
  const lap=player.session.lap+1,id=slot.get(lap);
  if(scoutLap!==null&&lap>=scoutLap){
   return {course,seasonSeed,difficulty,raceRound,pace,role,rank:rankOf(race),lap,tick:race.tick};
  }
  if(!player.finished&&id&&!acquired.has(lap)){
   const rank=rankOf(race);assert.ok(grantTrialAugment(race,P,id), 'Unusable card grant '+[group,course,id,lap]);
   if(cards.length>1)race.synergyTrial.receipt({raceId:'retest',carId:P,lap,cardId:id,offerId:'retest-'+lap});
   acquisition.push({id,lap,rank,tick:race.tick,source:race.tick<=go?'grid':'official-race'});acquired.add(lap);
   // This verifies what the run actually applied, not merely what the URL parsing expected.
   if(id==='L04'&&overrides.l04)assert.equal(augmentationView(race,P).cards.at(-1)?.id,'L04');
  }
  if(race.tick>go&&!player.finished&&acquired.size&&race.tick%60===0){
   const row=prepareAugmentStep(race,race.tick+1,raceStandings,false)?.rows[player.slot-1];
   if(row?.feedbackTotals){for(let i=0;i<4;i++){const v=row.feedbackTotals[i];clip[i]+=Math.abs(v-Math.min(AUGMENT_STAT_CAPS[stats[i]],Math.max(-2000,v)));}clippingSamples++;}
   if(row?.catalog30)for(const prog of row.catalog30.values()){
    if(!prog?.legendary)continue;
    const id=prog.rank!==undefined?'L12':'L13', q=effects[id];
    if(!q)continue;
    const values=Object.entries(prog.stats??{}),loss=values.reduce((n,[k,bp])=>n+Math.abs(bp-(prog.actualBp?.[k]??0)),0);
    q.projectionSamples++;q.capLostBpSamples+=loss;
    if(values.some(([,bp])=>bp)&&values.every(([k])=>!prog.actualBp?.[k]))q.fullyClippedSamples++;
    if(prog.rank)q.rankTicks[prog.rank-1]++;
   }
   if(row?.synergy?.suppressL04&&!l04SuppressionSample)l04SuppressionSample={tick:race.tick,lap,combinedBp:row.feedbackTotals, l04Bp:row.feedback.find(c=>c.id==='L04')?.reactive??null};
   if(row?.synergy?.relieveL04&&!l04RedzoneSample)l04RedzoneSample={tick:race.tick,lap,combinedBp:row.feedbackTotals,l04Bp:row.feedback.find(c=>c.id==='L04')?.reactive??null};
  }
  stepRace(race);
  if(race.tick<=go)continue;
  if(race.tick%6===0&&train(race))trainTicks+=6;
  if(player.finished)continue;
  const s=player.session,speed=Math.hypot(s.car.vx,s.car.vy)*3.6,grass=s.surface==='grass';
  active++;totalKmh+=speed;if(s.held.brake>0)brakes++;if(speed>=180)high++;
  if(grass){grassTicks++;if(!lastGrass)grassEpisodes++;}
  lastGrass=grass;
  if(s.wallHit?.tick===s.tick){wallHitTicks++;if(race.tick>lastWall+1)wallEpisodes++;lastWall=race.tick;}
  for(const x of augmentFeedbackView(race,P).states){
   const q=effects[x.id];if(!q)continue;
   q.held++;
   if(x.active||x.passive){q.actual++;q.firstAppliedTick??=race.tick;}
   if(x.benefit){q.positive++;q.firstPositiveTick??=race.tick;}
   if(x.id==='L04'&&x.active){
    l04First??={tick:race.tick,delta:x.delta,duration:x.durationTicks};
    l04PeakAccel=Math.max(l04PeakAccel,x.delta[1]);if(s.lap===9)l04ActualT10++;
   }
  }
  if(effects.L13&&race.tick%6===0){const p=augmentationView(race,P).cards.find(c=>c.id==='L13')?.progress[0];if(p)effects.L13.maxStacks=Math.max(effects.L13.maxStacks,p.stacks??0);}
 }
 const result=getRaceResult(race),entry=result?.entries.find(c=>c.carId===P),damage=archivedDamage(race),repairs=archivedRepair(race);
 assert.equal(result?.pointsTotal,39);assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
 assert.equal(acquisition.length,cards.length);
 if(focus==='L04'&&overrides.l04){
  assert.ok(l04First,'L04 never entered effect window');
  const want=overrides.l04==='c'?4000:3500,duration=overrides.l04==='b'?720:600;
  assert.equal(l04First.duration,duration,'comparison setting did not reach physical L04');
  assert.equal(l04First.delta[1],want,'comparison setting used incorrect initial L04 contribution');
 }
 return {course,seasonSeed,raceSeed,launchSeed,go,difficulty,raceRound,pace,group,arm,role,spec,focus,overrides,acquisition,
  elapsed:round(entry.elapsedTime),rank:entry.rank,finishers:8,vehicleLaps:80,points:result.pointsTotal, laps:player.session.lapTimes.map(round),
  ...pairMetrics(race.overtakes.log), playerPasses:race.overtakes.log.filter(x=>x.passerId===P).length,
  contacts:race.contact.log.filter(x=>x.type==='start').length,contactsSubject:race.contact.log.filter(x=>x.type==='start'&&(x.a===P||x.b===P)).length,
  spins:race.cars.reduce((n,c)=>n+c.spin.count,0),damageHits:damage?.hits??0,damageHitsSubject:damage?.cars[P]?.hits??0,
  recovery:race.cars.reduce((n,c)=>n+c.session.recoveries,0),recoverySubject:player.session.recoveries,
  repaired:round(Object.values(repairs??{}).flatMap(x=>x.history).reduce((n,h)=>n+(h.type==='reset'?0:(h.before-h.after)),0)),
  avgKmh:round(totalKmh/active),brakeShare:round(brakes/active),over180Share:round(high/active),
  grassTicks,grassEpisodes,wallHitTicks,wallEpisodes,trainSeconds:round(trainTicks/60),clipSamples:clippingSamples,
  clipMeanBp:clip.map(n=>clippingSamples?round(n/clippingSamples):0),effects,
  ...(l04First?{l04First,l04PeakAccel,l04ActualT10,l04SuppressionSample,l04RedzoneSample}:{}),
  synergies: (synergyRaceView(race,P)?.completed??[]).map(x=>({id:x.id,activeTicks:x.activeTicks,
   ...(x.id==='final-sprint'?{suppressedTicks:x.suppressedTicks,rewardActiveTicks:x.rewardActiveTicks,rewardTick:x.rewardTick}: {})})),
 };
}
