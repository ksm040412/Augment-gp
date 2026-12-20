// Stage 6 observation only. Reuse the exact V2/V3 scenario/driver, receipts and settlement.
// Explicit fixture arms install real cards at legal acquisition times, never overwrite car motion.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {runRace} from './ai-competition-v2-benchmark.mjs';
import {archivedDamage} from '../js/sim/damage.js';
import {CASES as V3} from './ai-competition-v3-benchmark.mjs';
import {enableCatalog30,enableEvolution,grantTrialAugment} from '../js/sim/augment.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
export const CASES=Object.freeze({...V3,
 glass30871:['glass-gate',30871,'normal','on','independent'],
 copper68143:['copper-works',68143,'normal','on','specified'],
 aero328751:['aero-field',328751,'hard','on','prespecified-holdout']});
const round=n=>+n.toFixed(4),mean=ls=>ls.length?round(ls.reduce((s,x)=>s+x,0)/ls.length):null;
const arms={A:['legacy',false],B:['legacy',true],C:['competition-v3-hold',false],D:['competition-v3-hold',true],E:['competition-v4',true],F:['competition-v4',false]};
// Stable ownership is by vehicle ID, independent of grid / current ranking.
const holderMap={one:['car-0'],hunt:['car-0'],ai1:['car-3'],playerAi:['car-0','car-3'],ai2:['car-3','car-6']};
const fixtures=['natural','none','all','packhunt',...Object.keys(holderMap)];
export function runSlipTraffic(caseId,arm,fixture='natural',strength=.15){
 assert.ok(Object.hasOwn(arms,arm)&&Object.hasOwn(CASES,caseId)&&fixtures.includes(fixture));
 const [policy,on]=arms[arm],spec=[...CASES[caseId]],slipstream=on?strength:0;
 assert.ok([.1,.15,.2].includes(strength));if(fixture!=='natural')spec[3]='off';
 const following=new Map();let longestPair=null,predictiveSingle=0,actualWakePassTicks=0;
 const grants=[],episodes=[],open=new Map(),last=new Map(),rankEnds=new Map(),retention=[],perCar={};
 let race=null,lastO=0,focus={now:0,max:0,boostTicksInLongest:0},focusBoost=0,focusStart=0,focusNow=0;
 let activeTicks=0,appliedTicks=0,linkedTicks=0,frontRearClosingSum=0,chainTicks=0,maxSpeed=0,followBrakeTicks=0,lowGasTicks=0,activeInPass=0,anyExposure=false;
 const pkey=(a,b)=>a+'>'+b;
 function install(c,id){assert.ok(grantTrialAugment(race,c.id,id),'failed controlled grant '+id);
  const lap=c.session.lap+1;grants.push({car:c.id,id,tick:race.tick,lap});
  race.synergyTrial.receipt({raceId:'wake-fixture',carId:c.id,cardId:id,lap,offerId:'wake-fixture-'+lap});}
 function start(r){race=r;
  if(on)assert.ok(r.slipstream,'wake gate not installed');else assert.ok(!r.slipstream,'OFF leaked wake state');
  if(fixture==='natural'||fixture==='none')return;
  enableCatalog30(r,'candidate',{l04:'c',l08:'17'});assert.ok(enableEvolution(r,true));assert.ok(enableSynergies(r));
  for(const c of r.cars.filter(c=>fixture==='all'||fixture==='packhunt'||holderMap[fixture]?.includes(c.id))){r.synergyTrial.register(c.id,'wake-fixture');install(c,'L02');}
 }
 function closeEpisode(id){let e=open.get(id);if(e){open.delete(id);last.set(pkey(id,e.source),e);}}
 function obs(r,frames,fronts){
  const all=r.cars,byId=r.byId;
  for(const [i,c] of all.entries()){
   const front=all[fronts[i]]?.id;
   if(!front){following.delete(c.id);continue;}
   const prev=following.get(c.id),begin=prev?.front===front?prev.begin:r.tick;
   following.set(c.id,{front,begin});const ticks=r.tick-begin+1;
   if(ticks>(longestPair?.ticks??0))longestPair={car:c.id,front,begin,end:r.tick,ticks};
  }
  if(frames)for(const d of frames.values())if(d.tick===r.tick&&d.flags?.includes('predictive-single'))predictiveSingle++;
  const focusFront=all[fronts[all.indexOf(byId['car-5'])]];
  if(!byId['car-5'].finished&&focusFront?.id==='car-6'){if(!focusNow){focusStart=r.tick;focusBoost=0;}focusNow++;if(r.slipstream?.byId['car-5']?.deltaAccel>0)focusBoost++;
   if(focusNow>focus.max)focus={start:focusStart,end:r.tick,max:focusNow,boostTicksInLongest:focusBoost};
  }else focusNow=0;
  for(const c of all){
   if((fixture==='packhunt'||fixture==='hunt'&&c.isPlayer)&&!c.finished){const id=({3:'R02',5:'R01'})[c.session.lap+1];if(id&&!grants.some(x=>x.id===id&&x.car===c.id))install(c,id);}
   if(c.finished){if(!rankEnds.has(c.id))rankEnds.set(c.id,r.tick);closeEpisode(c.id);continue;}
   const speed=Math.hypot(c.session.car.vx,c.session.car.vy),wake=r.slipstream?.byId[c.id];
   maxSpeed=Math.max(maxSpeed,speed*3.6);
   const own=perCar[c.id]??={peakKph:0,positiveTicks:0,deltaAccelSum:0,peakDelta:0};
   own.peakKph=Math.max(own.peakKph,speed*3.6);
   if(wake?.reduction>0){
    activeTicks++;anyExposure=true;own.positiveTicks++;own.deltaAccelSum+=wake.deltaAccel;own.peakDelta=Math.max(own.peakDelta,wake.deltaAccel);
    if(wake.deltaAccel>0){appliedTicks++;if(c.driver.plan?.mode==='pass')actualWakePassTicks++;}
    if(c.session.held.brake>.1)followBrakeTicks++;if(c.session.held.throttle<.5)lowGasTicks++;
    if(c.driver.plan?.mode==='pass')activeInPass++;
   }
   const target=wake?.deltaAccel>0?wake.targetId:null;
   if(!target||open.get(c.id)?.source!==target)closeEpisode(c.id);
   if(target){
    const targetC=byId[target];assert.ok(targetC&&target!==c.id);
    let e=open.get(c.id);
    if(!e){e={car:c.id,source:target,begin:r.tick,end:r.tick,hit:false};episodes.push(e);open.set(c.id,e);}
    e.end=r.tick;linkedTicks++;frontRearClosingSum+=speed-Math.hypot(targetC.session.car.vx,targetC.session.car.vy);
    if(r.slipstream.byId[target]?.deltaAccel>0&&r.slipstream.byId[target].targetId)chainTicks++;
   }
  }
  for(const e of r.overtakes.log.slice(lastO)){
   const key=pkey(e.passerId,e.passedId),recent=open.get(e.passerId),closing=recent?.source===e.passedId?recent:last.get(key);
   if(closing&&!closing.hit&&closing.begin<=e.passTick&&closing.end>=e.passTick-300)closing.hit=true;
   const rev=pkey(e.passedId,e.passerId),prev=retention.findLast(x=>x.key===rev&&!x.end);if(prev)prev.end=e.tick;
   retention.push({key,car:e.passerId,target:e.passedId,begin:e.tick,end:null});
  }
  lastO=r.overtakes.log.length;
 }
 const raw=runRace(caseId,policy==='legacy'?'A':'D',{caseSpec:spec,policyOverride:policy,traceLong:false,slipstream,onSetup:start,onObservation:obs});
 if(on)assert.ok(anyExposure,'never entered wake');else assert.equal(activeTicks,0);
 const cur=race.tick,rights=retention.map(e=>((e.end??Math.min(rankEnds.get(e.car)??cur,rankEnds.get(e.target)??cur))-e.begin)/60);
 const success=episodes.filter(x=>x.hit).length;
 const completedByCar=Object.fromEntries(race.cars.map(c=>[c.id,synergyRaceView(race,c.id)?.completed.map(e=>({id:e.id,activeTicks:e.activeTicks}))??[]]));
 if(fixture==='packhunt'){assert.equal(grants.length,24);assert.ok(Object.values(completedByCar).every(s=>s.some(e=>e.id==='hunting-season')));}
 const subject=raw.standings.find(e=>e.id==='car-0');
 if(fixture==='all')assert.equal(grants.length,8);
 if(fixture==='one')assert.equal(grants.length,1);
 if(fixture==='hunt'){assert.equal(grants.length,3);assert.ok(synergyRaceView(race,'car-0')?.completed.some(e=>e.id==='hunting-season'),'related synergy not actually completed');}
 // Capture all IDs: pass retention is the duration of the pair order, not holding overall rank.
 const carMetrics=Object.fromEntries(race.cars.map(c=>{
  const mine=retention.flatMap((e,i)=>e.car===c.id?[rights[i]]:[]), peaks=raw.contactEpisodes.filter(e=>e.pair.split('/').includes(c.id));
  return [c.id,{meanLap:mean(c.session.lapTimes),meanFlyingLap:mean(c.session.lapTimes.slice(1)),passAttempts:raw.teams[c.id].attempts,
   cleared:raw.teams[c.id].cleared,confirmed:mine.length,meanHoldSec:mean(mine),censored:retention.filter(e=>e.car===c.id&&!e.end).length,
   contacts:peaks.length,peakImpulse:Math.max(0,...peaks.map(e=>e.peakImpulse)),spins:c.spin.count,damageHits:archivedDamage(race)?.cars?.[c.id]?.hits??null}];
 }));
 if(holderMap[fixture])assert.deepEqual(grants.filter(g=>g.id==='L02').map(g=>g.car).sort(),[...holderMap[fixture]].sort());
 return {caseId,arm,policy,fixture,slipstream,carMetrics,longestPair,predictiveSingle,predictiveCounterVersion:1,actualWakePassCarSec:round(actualWakePassTicks/60),profiles:raw.profiles,meanAiDecisionUs:raw.meanAiDecisionUs,...Object.fromEntries(('course seasonSeed launchSeed raceSeed round difficulty cards playerProxy grid ticks vehicleLaps points aiReceipts playerPicks trainSec longestFollowSec attempts cleared clearRate confirmed rapid notQuicklyReversed repeatedPairPasses contacts hardContacts severeContacts contactRepeat peakContactImpulse spins stops offRoadEntries recoveries damageEvents automaticRepairs emergencyRepairs meanRivalFlyingLap bestRivalLap standings nodeStepMsP50 nodeStepMsP95 wallSec').split(' ').map(k=>[k,raw[k]])),
 focus56LongestSeconds:round(focus.max/60),focus56Start:focus.start??null,focus56End:focus.end??null,focus56BoostSec:round(focus.boostTicksInLongest/60),
 grants,...(fixture==='packhunt'?{completedByCar}:{}),completedSynergies:synergyRaceView(race,'car-0')?.completed.map(x=>({id:x.id,activeTicks:x.activeTicks}))??[],
 maxSpeedKph:round(maxSpeed),subjectFinishSec:subject.elapsed,subjectRank:subject.rank,
 wake:{envelopeCarSec:round(activeTicks/60),appliedCarSec:round(appliedTicks/60),linkedCarSec:round(linkedTicks/60),
    positiveEpisodes:episodes.length,linkedPassEpisodes:success,conversion:episodes.length?round(success/episodes.length):null,
    tripleLinkedCarSec:round(chainTicks/60),meanClosingMps:linkedTicks?round(frontRearClosingSum/linkedTicks):null,
    brakeCarSec:round(followBrakeTicks/60),lowThrottleCarSec:round(lowGasTicks/60),passModeCarSec:round(activeInPass/60),
    perCar:Object.fromEntries(Object.entries(perCar).map(([id,v])=>[id,{peakKph:round(v.peakKph),wakeSec:round(v.positiveTicks/60),meanDeltaAccel:v.positiveTicks?round(v.deltaAccelSum/v.positiveTicks):null,peakDelta:round(v.peakDelta)}]))},
 officialLeadHold:{meanSec:mean(rights),reverseObserved:retention.filter(e=>e.end).length,censoredAtFinish:retention.filter(e=>!e.end).length}};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [arm='B',ids='harbor43921',fixtures='natural',s='.15']=process.argv.slice(2);
 for(const id of ids.split(','))for(const fixture of fixtures.split(','))console.log(JSON.stringify(runSlipTraffic(id,arm,fixture,+s)));
}
