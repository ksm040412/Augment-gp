// V3 recovery experiment reuses the exact V2 race setup, pass, safety and
// traffic measurement. Its added witness consumes committed diagnostic data
// plus post-step physical positions; it does not modify inputs or simulation.
import assert from 'node:assert/strict';
import {runRace,CASES as V2_CASES,grouped} from './ai-competition-v2-benchmark.mjs';
import {deltaS,poseAt} from '../js/sim/track.js';
import {pathToFileURL} from 'node:url';

export const POLICIES=Object.freeze({
 A:null,B:'competition-v2',C:'competition-v3-release',D:'competition-v3-hold',
});
export const CASES=Object.freeze({
 harbor43921:V2_CASES.harbor43921,
 meridian59371:V2_CASES.meridian59371,
 salt81729:V2_CASES.salt81729,
 aero90613:['aero-field',90613,'hard','on','independent'],
 lumen288713009:V2_CASES.lumen288713009,
 // Fixed and checked against tracked Augment GP history before results were seen.
 ridge91284767:['ridge-park',91284767,'hard','on','v3-holdout'],
});
const round=(x,n=3)=>+x.toFixed(n);
const add=(result,k)=>{result[k]=(result[k]??0)+1;};
const FLAGS=['holdDelay','flank','aheadBlocked','sweptRisk','laneViable','rivalEligible','passDeniedByBack','released','positionSettled','yielding','returning'];
const fresh=()=>({ticks:0,withRecovery:0,backTicks:0,backWithRecovery:0,opportunity:0,matchingTarget:0,
 states:{},maneuvers:{},reasons:{},backFlags:{},backFlagKnown:{},allFlags:{},allFlagKnown:{},longestBackTicks:0});
function countDecision(s,d){
 s.ticks++;
 if(d.mode==='back')s.backTicks++;
 if(d.opportunity)s.opportunity++;
 add(s.reasons,d.reason??'unspecified');
 const r=d.recovery;if(!r)return;
 s.withRecovery++;add(s.states,r.state??'unspecified');if(r.maneuver)add(s.maneuvers,r.maneuver);
 if(d.mode==='back')s.backWithRecovery++;
 for(const k of FLAGS)if(r[k]!==null&&r[k]!==undefined){
  add(s.allFlagKnown,k);if(r[k])add(s.allFlags,k);
  if(d.mode==='back'){add(s.backFlagKnown,k);if(r[k])add(s.backFlags,k);}
 }
}
function rearWitness(caseId){
 const id='car-3',wanted='car-4',focus=caseId==='harbor43921';
 const byCar={},streaks={},followEpisodes=[],timeline=[];
 let current=null,previousAction=null;
 function close(){if(!current)return;if(current.followTicks>600)followEpisodes.push(current);current=null;}
 return {observe(race,frames,fronts){
  for(const c of race.cars.filter(x=>!x.isPlayer)){
   const s=byCar[c.id]??=fresh(),d=frames?.get(c.id);
   if(c.finished||d?.tick!==race.tick){streaks[c.id]=0;continue;}
   countDecision(s,d);
   streaks[c.id]=d.mode==='back'?(streaks[c.id]??0)+1:0;s.longestBackTicks=Math.max(s.longestBackTicks,streaks[c.id]);
  }
  if(!focus)return;
  const i=race.cars.findIndex(c=>c.id===id),c=race.cars[i],ahead=race.cars[fronts[i]],t=race.byId[wanted];
  const d=frames?.get(id),s=c.session,other=t.session,track=s.track;
  const same=!t.finished&&!c.finished&&ahead?.id===wanted;
  if(same){
   current??={carId:id,targetId:wanted,startTick:race.tick,followTicks:0,endTick:race.tick,tail:fresh(),missing:0};
   current.followTicks++;current.endTick=race.tick;
   if(current.followTicks>600){
    if(d?.tick===race.tick){
     countDecision(current.tail,d);
     if(d.target===wanted)current.tail.matchingTarget++;
     current.tail.longestBackTicks=Math.max(current.tail.longestBackTicks,Math.min(streaks[id]??0,current.followTicks-600));
    }else current.missing++;
   }
  }else close();
  const action=d?.recovery?.maneuver??(d?.recovery?.released?'release':d?.recovery?.state==='adopted'?'adopt':null);
  if(!c.finished&&!t.finished&&d?.tick===race.tick&&(race.tick%60===0||action&&action!==previousAction)){
   const row=[race.tick,round(deltaS(track,s.s,other.s)),round(s.lateral),round(other.lateral),
    round(s.car.steer),round(c.driver.plan.lane),round(Math.hypot(s.car.vx,s.car.vy)),
    round(poseAt(track,s.s).halfWidth-Math.abs(s.lateral)),d.mode,d.target,d.reason,d.recovery?.state??null,action];
   timeline.push(row);
  }
  previousAction=action;
 },finish(){
  close();
  const top=followEpisodes.sort((a,b)=>b.followTicks-a.followTicks);
  return {focus:focus?id+'>'+wanted:null,byCar,
   maxBackTicks:Math.max(0,...Object.values(byCar).map(r=>r.longestBackTicks)),
   focusEpisodes:top,
   timelineColumns:['tick','signedArcGapM','actualLateralM','otherLateralM','actualSteer','planLaneM','actualSpeedMps','centerToRoadEdgeM','mode','plannerTarget','reason','recoveryState','action'],
   trajectory:focus?timeline:null};
 }};
}
export function runV3(caseId,arm){
 assert.ok(Object.hasOwn(CASES,caseId),'unknown case '+caseId);
 assert.ok(Object.hasOwn(POLICIES,arm),'unknown arm '+arm);
 const witness=rearWitness(caseId);
 const result=runRace(caseId,arm,{caseSpec:CASES[caseId],policyOverride:POLICIES[arm],traceLong:caseId==='harbor43921'||arm==='A',onObservation:witness.observe});
 const recovery=witness.finish();
 assert.ok(Object.values(recovery.byCar).every(r=>r.ticks>0),'committed decision telemetry missing');
 if(['C','D'].includes(arm))assert.ok(Object.values(recovery.byCar).some(r=>r.withRecovery>0),'v3 recovery telemetry missing');
 return {...result,recovery};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const [arm='A',caseIds='harbor43921',...files]=process.argv.slice(2);
 if(arm==='--summary'){
  for(const [id,group] of Object.entries(grouped([caseIds,...files])))for(const [a,r] of Object.entries(group)){
   const f=r.recovery.focusEpisodes[0];
   console.log(JSON.stringify({id,arm:a,train:r.trainSec,longest:r.longestFollowSec,focused:f?round(f.followTicks/60):null,
    after10s:f?.tail,backMax:round(r.recovery.maxBackTicks/60),passes:r.confirmed,nonQuick:r.notQuicklyReversed,quick:r.rapid,
    contacts:r.contacts,repeatContacts:r.contactRepeat,severeContacts:r.severeContacts,impulse:r.peakContactImpulse,
    spins:r.spins,stops:r.stops,recovery:r.recoveries,damageEvents:r.damageEvents,lapSec:r.meanRivalFlyingLap}));
  }
 }else for(const id of caseIds.split(','))console.log(JSON.stringify(runV3(id,arm)));
}
