// Replayable QA matrix. Uses real race selection/settlement; no grants, teleportation,
// shortened laps or outcome overrides. Player proxy always uses unchanged legacy AI.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {readFileSync} from 'node:fs';
import {courseTrack,paramsFor,raceSetup} from './find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver,racingProfileMetrics} from '../js/sim/ai.js';
import {setDriver,stepRace,PLAYER_ID,goTickOf} from '../js/sim/race.js';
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
export const CASES=[
 // Locked before evaluating competition-v1: one common anchor and two track contrasts.
 ['harbor-ring',42,'normal'],['aero-field',31,'normal'],['lumen-city',2718,'normal'],
 ['harbor-ring',31337,'hard'],['lumen-city',65535,'hard'],
 ['harbor-ring',730183,'easy'],['harbor-ring',730183,'normal'],['harbor-ring',730183,'hard'],
 ['aero-field',730183,'normal'],['lumen-city',730183,'normal'],
 // Unseen course compatibility subset. Staged after the core matrix only.
 ...['ridge-park','copper-works','salt-run','crescent-bay','red-quarry','glass-gate','meridian-gp'].map(course=>[course,730183,'normal'])
];
function traffic(race,track) {
 const h=race.cars.map(()=>({front:-1,ticks:0,moving:false,pass:null,off:false}));let train=0,longest=0,attempts=0,passed=0,stops=0,offRoadEntries=0;
 const team=Object.fromEntries(race.cars.map(c=>[c.id,{attempts:0,cleared:0,defenses:0}]));
 return {observe(){
   const fronts=race.cars.map((c,i)=>{
     if(c.finished)return -1;
     const s=c.session,b=h[i],p=c.driver.plan,u=Math.hypot(s.car.vx,s.car.vy);
     if(u>5)b.moving=true;if(u<1&&b.moving){stops++;b.moving=false;}
     if(!b.off&&s.surface==='grass')offRoadEntries++;b.off=s.surface==='grass';
     const defense=p.mode==='defend'?p.tactic?.id:null;if(defense&&defense!==b.defense)team[c.id].defenses++;b.defense=defense;
     const ahead=o=>deltaS(track,s.s,o.session.s);
     if(b.pass){const o=race.byId[b.pass];if(!o.finished&&ahead(o)<-7){passed++;team[c.id].cleared++;b.pass=null;}else if(p.target!==b.pass||p.mode!=='pass')b.pass=null;}
     if(!b.pass&&p.target&&p.mode==='pass'&&!p.dodge&&!p.crawl&&ahead(race.byId[p.target])>0){b.pass=p.target;attempts++;team[c.id].attempts++;}
     let front=-1,nearest=Math.min(40,u);
     race.cars.forEach((o,j)=>{if(i===j||o.finished)return;const ds=ahead(o);if(ds>=5&&ds<=nearest&&Math.abs(s.lateral-o.session.lateral)<2.4){front=j;nearest=ds;}});
     b.ticks=front<0?0:front===b.front?b.ticks+1:1;b.front=front;longest=Math.max(longest,b.ticks);return front;
   });
   if(fronts.some(f=>f>=0&&fronts[f]>=0))train++;
 },report(){
   const log=race.overtakes.log,pairs=new Map();let rapid=0;
   for(const e of log){const k=[e.passerId,e.passedId].sort().join('/'),last=pairs.get(k);if(last&&last.passerId!==e.passerId&&e.tick-last.tick<=300)rapid++;pairs.set(k,e);}
   return {trainSec:round(train/60),longestFollowSec:round(longest/60),attempts,cleared:passed,clearRate:attempts?round(passed/attempts):null,
    confirmed:log.length,rapid,notQuicklyReversed:log.length-rapid,repeatedPairPasses:log.length-pairs.size,
    contacts:race.contact.log.filter(e=>e.type==='start').length,spins:sum(race.cars.map(c=>c.spin.count)),offRoadEntries,stops,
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
export function runRace(course,seasonSeed,difficulty,cards,policy){
 const track=courseTrack(course),params=paramsFor(course,seasonSeed);params.set('diff',difficulty);params.set('round','3');
 const {grid,setup,seed,launch}=raceSetup(params),paces=racePaces(setup),styles=raceStyles(),yes=cards==='on';
 const drive=createRaceLoop(track,{seed:1,order:grid.order,paces,styles,lights:launch.lights,startReaction:{seed:launch.seed,difficulty},
    aiPolicy:policy,aiDifficulty:difficulty,...(yes?{catalog30:true,legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,selectAugments:true,selectOpponentAugments:true,selectionSeed:seed}:{})});
 const race=drive.race,player=race.byId[PLAYER_ID];
 if(policy==='competition-v1')assert.ok(race.cars.filter(c=>!c.isPlayer).every(c=>c.driver.policy===policy),'candidate was not actually installed');
 setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track,{pace:1}),{log:false});assert.equal(player.slot,8);
 assert.ok(enableDamage(race,damageTrialOptions('guard')));assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
 const mon=traffic(race,track),timed=timeDrivers(race,track),go=goTickOf(race.lights),stepTime=[],picks=[];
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
 return {course,seasonSeed,launchSeed:59,raceSeed:1,round:3,difficulty,cards,policy,playerProxy:'legacy pace=1',grid:grid.order,ticks:race.tick,vehicleLaps:80,points:39,aiReceipts,playerPicks:picks,
  ...mon.report(),...timed(),meanRivalFlyingLap:mean(lapTimes),bestRivalLap:round(Math.min(...lapTimes)),
  standings:r.entries.map(e=>({id:e.carId,rank:e.rank,elapsed:round(e.elapsedTime),best:round(e.bestLap),cards:e.augments??[]})),
  damageEvents:archivedDamage(race)?.hits??damageLog(race).length,automaticRepairs:repairs.filter(e=>e.type==='auto').length,emergencyRepairs:repairs.filter(e=>e.type==='emergency').length,
  profiles:racingProfileMetrics(track),nodeStepMsP50:percentile(stepTime,.50),nodeStepMsP95:percentile(stepTime,.95),wallSec:round((performance.now()-start)/1000)};
}
// Paired CPU check on identical authoritative legacy-observed views, unlike full
// races where traffic diverges. Measures decision+commit, NOT rendering, physics, or device FPS.
function cpuPair(){
 const params=paramsFor('harbor-ring',42);params.set('round','3');
 const {grid,setup,launch}=raceSetup(params),styles=raceStyles(),paces=racePaces(setup),track=courseTrack('harbor-ring');
 const {race}=createRaceLoop(track,{order:grid.order,paces,styles,lights:launch.lights,startReaction:{seed:launch.seed,difficulty:'normal'}});
 setDriver(race,PLAYER_ID,createAiDriver(PLAYER_ID,track,{pace:1}),{log:false});
 const frames=[],go=goTickOf(race.lights);
 for(const c of race.cars.filter(c=>!c.isPlayer)){const original=c.driver.peek.bind(c.driver);c.driver.peek=v=>{if(v.tick>go)frames.push([c.id,v]);return original(v);};}
 while(race.tick<go+2400)stepRace(race);assert.equal(frames.length,2400*7);
 function run(policy){
  const ds=Object.fromEntries(race.cars.filter(c=>!c.isPlayer).map(c=>[c.id,createAiDriver(c.id,track,{pace:paces[c.id],style:styles[c.id],aiPolicy:policy==='legacy'?null:policy,difficulty:'normal'})]));
  const cpu=process.cpuUsage();let checksum=0;
  for(const [id,v] of frames){const f=ds[id].peek(v);ds[id].commit();checksum+=f.throttle+f.brake+f.steer;}
  const elapsed=process.cpuUsage(cpu);return {policy,cpuUsPerDecision:round((elapsed.user+elapsed.system)/frames.length),checksum:round(checksum,6)};
 }
 run('legacy');run('competition-v1');
 const rows=['legacy','competition-v1','competition-v1','legacy','legacy','competition-v1'].map(run);
 for(const policy of ['legacy','competition-v1'])assert.equal(new Set(rows.filter(x=>x.policy===policy).map(x=>x.checksum)).size,1);
 return {course:'harbor-ring',seasonSeed:42,round:3,difficulty:'normal',cards:'off',observedPolicy:'legacy',goAfterTicks:2400,drivers:7,
   decisionsPerPass:frames.length,unit:'process user+system microseconds per driver decision+commit; warmed AB/BA/AB; synthetic no-render replay',rows};
}
// Print tables from completed paired rows only; never treat an incomplete run as zero.
function printSummary(files){
 const groups=new Map(), key=x=>[x.course,x.seasonSeed,x.difficulty,x.cards,x.round,x.launchSeed].join('/');
 for(const name of files)for(const line of readFileSync(name,'utf8').trim().split('\n').filter(Boolean)){
  const x=JSON.parse(line),k=key(x);const group=groups.get(k)??{};if(group[x.policy])throw Error('duplicate '+k+' '+x.policy);
  group[x.policy]=x;groups.set(k,group);
 }
 const all=[...groups.values()].filter(x=>x.legacy&&x['competition-v1']);
 if(!all.length)throw Error('No matched pairs');
 for(const p of all){
  const a=p.legacy,b=p['competition-v1'];
  for(const k of ['grid','course','round','seasonSeed','launchSeed','raceSeed','difficulty','playerProxy','cards','vehicleLaps','points','aiReceipts'])assert.deepEqual(a[k],b[k],'noncomparable race options: '+k);
  assert.equal(a.points,39);assert.equal(a.vehicleLaps,80);
 }
 for(const cards of ['off','on']){
  const pairs=all.filter(x=>x.legacy.cards===cards);if(!pairs.length)continue;
  for(const policy of ['legacy','competition-v1']){
   const rs=pairs.map(p=>p[policy]);
   const avg=k=>mean(rs.map(r=>r[k])),total=k=>sum(rs.map(r=>r[k]));
   console.log(JSON.stringify({cards,policy,pairs:rs.length,vehicleLaps:total('vehicleLaps'),
    avgTrainSec:avg('trainSec'),avgLongestFollowSec:avg('longestFollowSec'),nonRapidPasses:total('notQuicklyReversed'),rapid:total('rapid'),
    confirmed:total('confirmed'),attempts:total('attempts'),cleared:total('cleared'),contacts:total('contacts'),spins:total('spins'),offRoad:total('offRoadEntries'),stops:total('stops'),recoveries:total('recoveries'),
    meanRivalFlyingLap:avg('meanRivalFlyingLap'),meanDriverRank:Object.fromEntries([...Array(8)].map((_,i)=>'car-'+i).map(id=>[id,mean(rs.map(r=>r.standings.find(e=>e.id===id).rank))])),
    meanAiDecisionUs:avg('meanAiDecisionUs'),meanNodeStepP95Ms:avg('nodeStepMsP95'),maxProfileBuilds:Math.max(...rs.map(x=>x.profiles.builds))}));
  }
 }
 console.log('paired race deltas: competition-v1 minus legacy');
 for(const p of all){const a=p.legacy,b=p['competition-v1'];const d=k=>round(b[k]-a[k]);console.log([key(a),...['trainSec','longestFollowSec','notQuicklyReversed','rapid','contacts','spins','stops','recoveries','meanRivalFlyingLap'].map(d)].join(' '));}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv[2]==='--cpu'){console.log(JSON.stringify(cpuPair()));}else if(process.argv[2]==='--summary'){printSummary(process.argv.slice(3));}else{
 const [policy='legacy',indices='0',cards='off']=process.argv.slice(2);
 if(!['legacy','competition-v1'].includes(policy)||!['on','off'].includes(cards))throw Error('policy: legacy | competition-v1; cards: on | off');
 for(const i of indices.split(',').map(Number)){assert.ok(CASES[i]);console.log(JSON.stringify(runRace(...CASES[i],cards,policy)));}
}
}
