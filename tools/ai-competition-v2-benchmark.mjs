// Replayable QA matrix. Uses real race selection/settlement; no grants, teleportation,
// shortened laps or outcome overrides. Player proxy always uses unchanged legacy AI.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver,racingProfileMetrics} from '../js/sim/ai.js';
import {setDriver,PLAYER_ID,goTickOf} from '../js/sim/race.js';
import {CONTACT} from '../js/sim/contact.js';
import {REVIEW_TRIAL} from '../js/sim/sporting-review.js';
import {deltaS,poseAt} from '../js/sim/track.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {enableDamage,damageTrialOptions,damageLog,archivedDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,archivedRepair} from '../js/sim/damage-recovery.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {racePaces,raceStyles} from '../js/ui/race-setup.js';
import {pathToFileURL} from 'node:url';

const round=(x,n=3)=>+x.toFixed(n);
const sum=(xs)=>xs.reduce((a,b)=>a+b,0);
const mean=xs=>xs.length?round(sum(xs)/xs.length):null;
const percentile=(xs,p)=>xs.length?round(xs.toSorted((a,b)=>a-b)[Math.floor((xs.length-1)*p)]):null;
// Lock before observing candidate outcomes. Three rows were requested independently.
export const CASES={
 'harbor42':['harbor-ring',42,'normal','on','v1-regression'],
 'harbor43921':['harbor-ring',43921,'normal','on','independent'],
 'salt81729':['salt-run',81729,'hard','on','independent'],
 'meridian59371':['meridian-gp',59371,'normal','on','independent'],
 'lumen288713009':['lumen-city',288713009,'hard','on','holdout'],
 'harbor42off':['harbor-ring',42,'normal','off','no-card-control'],
 'lumen65535off':['lumen-city',65535,'hard','off','v1-regression-no-cards'],
};
export const ARMS=['A','V1','B','C','D'];
const keyFor=(a,b)=>a<b?a+'/'+b:b+'/'+a;
const increment=(obj,k)=>{obj[k]=(obj[k]??0)+1;};
// Diagnostic only: same normal-speed conversion as sporting review; >=18m/s
// is a high-impact proxy, not fault/race penalty. Check pair peak over all ticks.
function contactSummary(race){
 const counts={}, episodes=[],ends=new Map();
 for(const e of race.contact.log)if(e.type==='end')ends.set(keyFor(e.a,e.b)+'/'+e.startTick,e);
 for(const e of race.contact.log)if(e.type==='start'){
   const pair=keyFor(e.a,e.b),end=ends.get(pair+'/'+e.tick);
   const peak=Math.max(e.impulse,end?.peak??0),closing=peak*2/(1+CONTACT.restitution);
   increment(counts,pair);episodes.push({pair,start:e.tick,soft:e.soft,peakImpulse:round(peak),closing:round(closing)});
 }
 const massive=episodes.filter(e=>!e.soft&&e.closing>=REVIEW_TRIAL.strongClosing).length;
 return {contactPairs:counts,contactRepeat:episodes.length-Object.keys(counts).length,hardContacts:episodes.filter(x=>!x.soft).length,
   severeContacts:massive,peakContactImpulse:round(Math.max(0,...episodes.map(e=>e.peakImpulse))),
   totalContactPeakImpulse:round(sum(episodes.map(e=>e.peakImpulse))),contactEpisodes:episodes};
}
function diagnostics(race) {
 const frame=new Map();
 const byCar=Object.fromEntries(race.cars.filter(c=>!c.isPlayer).map(c=>[c.id,{seen:0,opportunities:0,eligible:0,attempts:0,
  reasonTicks:{},blockedFlags:{},denialEpisodes:{},targets:{},aborts:0,completions:0,last:null}]));
 return {frame,accept(d){
  const s=byCar[d.carId],c=race.byId[d.carId];if(!s||c.finished||d.tick<=goTickOf(race.lights))return;s.seen++;frame.set(d.carId,d);
  const reason=d.reason??'unspecified',flags=Array.isArray(d.flags)?d.flags:[],opportunity=d.opportunity??d.eligible??false;
  if(d.attempted)s.attempts++;
  if(flags.includes('abort'))s.aborts++;
  if(flags.includes('completion'))s.completions++;
  if(!opportunity){s.last=null;return;}
  s.opportunities++;if(d.eligible)s.eligible++;increment(s.reasonTicks,reason);
  if(d.target)increment(s.targets,d.target);
  for(const f of new Set(flags))increment(s.blockedFlags,f);
  if(!d.eligible&&!d.attempted){
    const chain=d.target+'/'+reason;
    if(s.last!==chain)increment(s.denialEpisodes,reason);
    s.last=chain;
  }else s.last=null;
 },results(){
  const rows=Object.fromEntries(Object.entries(byCar).map(([id,{last,...row}])=>[id,row]));
  const accumulate=key=>{const out={};for(const r of Object.values(rows))for(const [n,v] of Object.entries(r[key]))out[n]=(out[n]??0)+v;return out;};
  return {byCar:rows,totalDecisions:sum(Object.values(rows).map(r=>r.seen)),totalOpportunities:sum(Object.values(rows).map(r=>r.opportunities)),
   totalEligible:sum(Object.values(rows).map(r=>r.eligible)),totalAttempts:sum(Object.values(rows).map(r=>r.attempts)),
   reasons:accumulate('reasonTicks'),flags:accumulate('blockedFlags'),episodes:accumulate('denialEpisodes')};
 }};
}
function traffic(race,track,diag=null,traceLong=false,onObservation=null) {
 const h=race.cars.map(()=>({front:-1,ticks:0,moving:false,pass:null,off:false,long:null}));let train=0,longest=0,attempts=0,passed=0,stops=0,offRoadEntries=0;
 const tail=[],TAIL=600;
 function follow(index,car,front){
  const b=h[index],id=front>=0?race.cars[front].id:null;
  if(b.long&&(front!==b.front||car.finished)){tail.push(b.long);b.long=null;}
  if(car.finished||front<0||b.ticks<=TAIL)return;
  const r=b.long??={car:car.id,front:id,startTick:race.tick-TAIL,ticksAfter10s:0,modeTicks:{},primary:{},flags:{},matchingOpportunityTicks:0,leadMismatch:0,missingDiag:0};
  r.ticksAfter10s++;increment(r.modeTicks,car.driver.plan.mode);
  const d=diag?.frame.get(car.id);
  if(!d||d.tick!==race.tick){r.missingDiag++;return;}
  if(d.target!==id){r.leadMismatch++;return;}
  if(d.opportunity)r.matchingOpportunityTicks++;
  increment(r.primary,d.reason??'unspecified');for(const f of new Set(d.flags??[]))increment(r.flags,f);
 }
 const team=Object.fromEntries(race.cars.map(c=>[c.id,{attempts:0,cleared:0,defenses:0}]));
 return {observe(){
   const fronts=race.cars.map((c,i)=>{
     if(c.finished){if(traceLong)follow(i,c,-1);return -1;}
     const s=c.session,b=h[i],p=c.driver.plan,u=Math.hypot(s.car.vx,s.car.vy);
     if(u>5)b.moving=true;if(u<1&&b.moving){stops++;b.moving=false;}
     if(!b.off&&s.surface==='grass')offRoadEntries++;b.off=s.surface==='grass';
     const defense=p.mode==='defend'?p.tactic?.id:null;if(defense&&defense!==b.defense)team[c.id].defenses++;b.defense=defense;
     const ahead=o=>deltaS(track,s.s,o.session.s);
     if(b.pass){const o=race.byId[b.pass];if(!o.finished&&ahead(o)<-7){passed++;team[c.id].cleared++;b.pass=null;}else if(p.target!==b.pass||p.mode!=='pass')b.pass=null;}
     if(!b.pass&&p.target&&p.mode==='pass'&&!p.dodge&&!p.crawl&&ahead(race.byId[p.target])>0){b.pass=p.target;attempts++;team[c.id].attempts++;}
     let front=-1,nearest=Math.min(40,u);
     race.cars.forEach((o,j)=>{if(i===j||o.finished)return;const ds=ahead(o);if(ds>=5&&ds<=nearest&&Math.abs(s.lateral-o.session.lateral)<2.4){front=j;nearest=ds;}});
     b.ticks=front<0?0:front===b.front?b.ticks+1:1;if(traceLong)follow(i,c,front);b.front=front;longest=Math.max(longest,b.ticks);return front;
   });
   if(fronts.some(f=>f>=0&&fronts[f]>=0))train++;
   onObservation?.(race,diag?.frame,fronts);
 },report(){
   const log=race.overtakes.log,pairs=new Map(),passCounts={},rapidCounts={};let rapid=0;
   for(const b of h)if(b.long)tail.push(b.long);
   const longFollows=traceLong?tail.sort((a,b)=>b.ticksAfter10s-a.ticksAfter10s).map(x=>({...x,sec:round(10+x.ticksAfter10s/60)})):null;
   for(const e of log){const k=[e.passerId,e.passedId].sort().join('/'),last=pairs.get(k);if(last&&last.passerId!==e.passerId&&e.tick-last.tick<=300)rapid++;pairs.set(k,e);}
   return {trainSec:round(train/60),longestFollowSec:round(longest/60),attempts,cleared:passed,clearRate:attempts?round(passed/attempts):null,
    confirmed:log.length,rapid,notQuicklyReversed:log.length-rapid,repeatedPairPasses:log.length-pairs.size,
    passCounts,rapidCounts,longFollows, ...contactSummary(race), contacts:race.contact.log.filter(e=>e.type==='start').length,spins:sum(race.cars.map(c=>c.spin.count)),offRoadEntries,stops,
    recoveries:sum(race.cars.map(c=>c.session.recoveries)),teams:team};
 }};
}
function timeDrivers(race,track){
 let decisions=0,sampled=0,wallMs=0,entry=[],exit=[],unopposedStraightBrake=0,windowTicks=0;
 for(const car of race.cars.filter(c=>!c.isPlayer)){
   const d=car.driver,peek=d.peek.bind(d);let inside=null;
   d.peek=function(view){
     decisions++;const sample=(view.tick&7)===0,t0=sample?performance.now():0;
     const f=peek(view);if(sample){wallMs+=performance.now()-t0;sampled++;}
     if(sample&&!car.session.locked&&!car.finished){
       const s=view.state.s,u=view.state.forward; if(u>5){
         const k=dist=>Math.abs(track.curvature[poseAt(track,s+dist).index]);
         const corner=k(0)>.007;
         if(inside!==null&&corner!==inside)(corner?entry:exit).push(u*3.6);inside=corner;
         if(k(0)<.002&&k(25)<.002&&k(60)<.002&&k(100)<.002&&!view.lead&&!(view.traffic??[]).some(x=>x.ds>0&&x.ds<110)){
           windowTicks++;if(f.brake>.1)unopposedStraightBrake++;
         }
       }
     }
     return f;
   };
 }
 return ()=>({aiDecisions:decisions,sampledDecisions:sampled,meanAiDecisionUs:sampled?round(wallMs*1000/sampled):null,meanCornerEntryKph:mean(entry),meanCornerExitKph:mean(exit),cornerEntries:entry.length,cornerExits:exit.length,clearStraightBrakeSamples:unopposedStraightBrake,clearStraightSamples:windowTicks});
}
export function runRace(caseId,arm,{traceLong=false,gates=null,caseSpec=CASES[caseId],policyOverride=null,onObservation=null,slipstream=0,onSetup=null}={}){
 const [course,seasonSeed,difficulty,cards,cohort]=caseSpec;
 const policy=policyOverride??(arm==='A'?'legacy':arm==='V1'?'competition-v1':'competition-v2');
 const track=courseTrack(course),params=paramsFor(course,seasonSeed);params.set('diff',difficulty);params.set('round','3');
 const {grid,setup,seed,launch}=raceSetup(params),paces=racePaces(setup),styles=raceStyles(),yes=cards==='on';
 const drive=createRaceLoop(track,{seed:1,order:grid.order,paces,styles,lights:launch.lights,startReaction:{seed:launch.seed,difficulty},
    aiPolicy:arm==='V1'?policy:'legacy',aiDifficulty:difficulty,...(slipstream?{slipstream}:{}),...(yes?{catalog30:true,legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,selectAugments:true,selectOpponentAugments:true,selectionSeed:seed}:{})});
 const race=drive.race,player=race.byId[PLAYER_ID],diag=!traceLong&&(arm==='A'||arm==='V1')?null:diagnostics(race);
 if(diag)for(const c of race.cars.filter(c=>!c.isPlayer)){
   const d=createAiDriver(c.id,track,{pace:paces[c.id],style:styles[c.id],aiPolicy:policy,difficulty,competitionArm:arm,competitionGates:gates,onAiDecision:d=>diag.accept(d)});
   assert.equal(d.policy,policyOverride??({V1:'competition-v1',B:'competition-v2',C:'competition-v2-personality',D:'competition-v2-blend'})[arm],'requested AI arm not installed');
   setDriver(race,c.id,d,{log:false});
 }
 if(policy==='competition-v1')assert.ok(race.cars.filter(c=>!c.isPlayer).every(c=>c.driver.policy===policy),'candidate was not actually installed');
 setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track,{pace:1}),{log:false});assert.equal(player.slot,8);
 assert.ok(enableDamage(race,damageTrialOptions('guard')));assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
 onSetup?.(race);
 const mon=traffic(race,track,diag,traceLong,onObservation),timed=timeDrivers(race,track),go=goTickOf(race.lights),stepTime=[],picks=[];
 let frame=0;const reset=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};reset();
 const start=performance.now();
 function measured(step){const before=race.tick,sample=before%16===0,t0=sample?performance.now():0;step();if(race.tick!==before){
    assert.equal(race.tick,before+1,'observer missed a physical step');if(sample)stepTime.push(performance.now()-t0);if(race.tick>go)mon.observe();}}
 while(!player.finished&&race.tick<85000){
   if(drive.selection?.held){const s=drive.selection.snapshot(),o=s.offer,id=o.candidates.find(x=>x!=='L03')??o.candidates[0];assert.ok(drive.confirmSelection({offerId:o.id,cardId:id,actionToken:s.actionToken}).ok);picks.push(id);reset();}
   measured(()=>drive.frame((++frame+.125)*1000/60,true,true));
 }
 const finish=createRaceFinish(race);while(finish.snapshot().phase==='settling')measured(()=>finish.advance(1));
 const r=finish.snapshot().result;assert.equal(r?.pointsTotal,39);assert.ok(race.cars.every(c=>c.finished&&c.session.lapTimes.length===10));
 const aiReceipts=yes?opponentAugmentReport(race).receipts.length:0;assert.equal(picks.length,yes?4:0);assert.equal(aiReceipts,yes?28:0);
 const lapTimes=race.cars.filter(c=>!c.isPlayer).flatMap(c=>c.session.lapTimes.slice(1)),repairs=Object.values(archivedRepair(race)??{}).flatMap(r=>r.history);
 const diagnostic=diag?.results()??null;
 if(diagnostic)assert.ok(diagnostic.totalDecisions>0,'requested diagnostic hook produced no decision data');
 return {caseId,arm,gates,cohort,course,seasonSeed,launchSeed:59,raceSeed:1,round:3,difficulty,cards,policy,playerProxy:'legacy pace=1',grid:grid.order,ticks:race.tick,vehicleLaps:80,points:39,aiReceipts,playerPicks:picks,
  ...mon.report(),...timed(),diagnostic,meanRivalFlyingLap:mean(lapTimes),bestRivalLap:round(Math.min(...lapTimes)),
  standings:r.entries.map(e=>({id:e.carId,rank:e.rank,elapsed:round(e.elapsedTime),best:round(e.bestLap),cards:e.augments??[]})),
  damageEvents:archivedDamage(race)?.hits??damageLog(race).length,automaticRepairs:repairs.filter(e=>e.type==='auto').length,emergencyRepairs:repairs.filter(e=>e.type==='emergency').length,
  profiles:racingProfileMetrics(track),nodeStepMsP50:percentile(stepTime,.50),nodeStepMsP95:percentile(stepTime,.95),wallSec:round((performance.now()-start)/1000)};
}
export function grouped(files){
 const byCase={};
 for(const path of files)for(const line of readFileSync(path,'utf8').split('\n').filter(Boolean)){
  const r=JSON.parse(line);assert.ok(!r.gates,'gate ablations are not canonical matrix rows');const row=byCase[r.caseId]??={};assert.ok(!row[r.arm],'duplicate '+r.caseId+' '+r.arm);row[r.arm]=r;
 }
 for(const row of Object.values(byCase)){
  if(!row.A)continue;
  for(const b of Object.values(row))for(const key of ['grid','course','round','seasonSeed','launchSeed','raceSeed','difficulty','playerProxy','cards','vehicleLaps','points','aiReceipts'])assert.deepEqual(row.A[key],b[key],'unmatched option '+key);
 }
 return byCase;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv[2]==='--summary'){
  const groups=grouped(process.argv.slice(3));
  const fields=['trainSec','longestFollowSec','confirmed','notQuicklyReversed','rapid','contacts','contactRepeat','severeContacts','peakContactImpulse','spins','stops','recoveries','damageEvents','meanRivalFlyingLap'];
  for(const [name,rs] of Object.entries(groups))for(const [arm,r] of Object.entries(rs))console.log(JSON.stringify({name,arm,...Object.fromEntries(fields.map(k=>[k,r[k]])),opportunities:r.diagnostic?.totalOpportunities??null,eligible:r.diagnostic?.totalEligible??null,reasons:r.diagnostic?.reasons??null}));
 }else{
  const [arm='A',ids='harbor42']=process.argv.slice(2);const traceLong=process.argv.includes('--follow'),override=process.argv.find(x=>x.startsWith('--gates='));
  const gates=override?JSON.parse(override.slice(8)):null;
  if(gates)assert.ok(['B','D'].includes(arm),'gate overrides only apply to tactical arms');
  assert.ok(ARMS.includes(arm));
  for(const id of ids.split(',')){assert.ok(Object.hasOwn(CASES,id),'unknown case '+id);console.log(JSON.stringify(runRace(id,arm,{traceLong,gates})));}
 }
}

