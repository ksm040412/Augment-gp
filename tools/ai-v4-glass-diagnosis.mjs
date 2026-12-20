// QA ONLY, run with Node 24: instruments the original planner in memory without replacing its outputs.
// On a later checkout the optional source directory can point to an intact #130 worktree.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=resolve(process.argv[2]??fileURLToPath(new URL('..',import.meta.url)));
const src=pathToFileURL(root+'/'), file=n=>new URL(n,src).href, rounded=n=>Number(n.toFixed(5));
const car='car-1', front='car-4', first=471, last=33410, bins={},counts={},modes={},reasons={},flags={};
const count=(o,k,n=1)=>o[k]=(o[k]??0)+n;
function val(k,v){if(!Number.isFinite(v))return;const b=bins[k]??={n:0,sum:0,min:Infinity,max:-Infinity};b.n++;b.sum+=v;b.min=Math.min(b.min,v);b.max=Math.max(b.max,v);}
function rep(s,a,b){assert.equal(s.split(a).length,2,'baseline observation anchor changed: '+a);return s.replace(a,b);}
let frame=null;
const driveBands={};
const tap=globalThis.__glassWatch={
 input:(id,t,u,P,flags)=>{if(t<first||t>last)return;const b=driveBands[id]??={ticks:0,full:0,unused:0,throttle:0,brake:0};const a=P.engineAccel*(1-(Math.max(0,u)/P.vmax)**2);b.ticks++;b.full+=a;b.unused+=a*(1-flags.throttle);b.throttle+=flags.throttle;b.brake+=flags.brake;},
 enabled:(id,t)=>id===car&&t>=first&&t<=last,
 frame:(id,t,d)=>{if(tap.enabled(id,t))frame={tick:t,...d};},
 obs:(r,fronts)=>{
  if(r.tick<first||r.tick>last)return;
  const c=r.byId[car],f=r.byId[front];assert.equal(r.cars[fronts[r.cars.indexOf(c)]].id,front);
  assert.equal(frame?.tick,r.tick,'decision and physical tick do not match');
  const {state,P,pending,near,trace,freedom,ungated,actual,free,cap,racing,thrust}=frame;
  const p=trace.probe,w=r.slipstream.byId[car],h=c.session.held;
  count(counts,'ticks');count(modes,pending.mode);count(reasons,trace.reason);for(const flag of trace.reasons)count(flags,flag);
  assert.ok(p,'missing plan geometry');
  if(near?.id!==front)count(counts,'nearDifferent');if(w.deltaAccel>0)count(counts,'wakeApplied');
  if(w.deltaAccel>0&&pending.mode==='pass')count(counts,'wakeAppliedPass');
  if(ungated.throttle>actual.throttle+1e-7||actual.brake>ungated.brake+1e-7){count(counts,'capChangesPedal');if(w.deltaAccel>0)count(counts,'capChangesPedalWithWake');}
  if(actual.throttle>.999)count(counts,'fullGas');if(actual.brake>.01)count(counts,'braking');
  if(p.retry)count(counts,'retry');if(p.leftOpen||p.rightOpen)count(counts,'candidateSideOpen');if(p.leftExit||p.rightExit)count(counts,'candidateExitOpen');
  if(p.straight>p.stop+40+p.run)count(counts,'plannerRunPlusBrakeLookFits');
  if(p.delta>0)count(counts,'positiveSpeedDifference');if(p.delta>1)count(counts,'positiveSpeedDifferenceOver1');
  if(racing)count(counts,'racingProfileBlend');if(p.run>=399.999)count(counts,'passRunCapped400');
  if(p.returnBlocked)count(counts,'returnCorridorBlocked');if(p.lineBlockedOnReturn)count(counts,'actualBackWithReturnBlocked');
  if(p.delta>.01 && p.straight>p.stop+40+state.forward*(p.ds+7)/p.delta&&(p.leftExit||p.rightExit))count(counts,'currentSpeedPassWithExitAndStopReserve');
  if(h.throttle!==actual.throttle||h.brake!==actual.brake)count(counts,'appliedPedalDiffers');
  for(const [k,v] of Object.entries({centerGapM:p.ds,bumperGapM:p.space,closingMps:p.delta,ownForwardMps:state.forward,
   frontForwardMps:p.vLead,engineFreeAccelMps2:thrust,availableFullThrottleMinusUsedMps2:thrust*(1-h.throttle),
   nearSafetyCapMps:cap,freeLineTargetMps:free,racingProfileShare:freedom,profileSpeedIfBlendedMps:racing,
   actualThrottle:h.throttle,actualBrake:h.brake,noLeadThrottle:ungated.throttle,noLeadBrake:ungated.brake,
   headwayLostThrottle:Math.max(0,ungated.throttle-actual.throttle),wakeMps2:w.deltaAccel,
   leftUsableM:p.left,rightUsableM:p.right,straightRemainingM:p.straight,stopDistanceM:p.stop,
   toNextCornerBrakeM:p.brakeCorner,plannerPassDistanceM:p.run,actualLeadSafetyRoomM:near?.space}))val(k,v);
 }
};
registerHooks({load(url,ctx,next){
 const r=next(url,ctx);
 if(url===file('js/sim/ai.js')){
   let s=String(r.source);
   s=rep(s,'const trace = report && {','const trace = (report || globalThis.__glassWatch.enabled(carId,tick)) && {');
   // nextDiagnostic is intentionally never created for observers which have no committed callback.
   s=rep(s,'if (trace) nextDiagnostic =','if (trace && report) nextDiagnostic =');
   s=rep(s,'const earlyDefenseLane = (rear) => {',`if(trace&&v&&tick>=${first}&&tick<=${last}){
    const f=traffic.find(x=>x.id===${JSON.stringify(front)});
    if(f){
     const st=poseAt(track,v.s).index;let i=st,d=0;const p0=((v.s%track.length)+track.length)%track.length;
     if(Math.abs(track.curvature[i])<=pc.startCurv){d=track.cum[i+1]-p0;i=(i+1)%track.count;
       for(let j=1;j<track.count&&Math.abs(track.curvature[i])<=pc.startCurv;j++,i=(i+1)%track.count)d+=track.cum[i+1]-track.cum[i];
     }
     const ac=P.brakeDecel*cfg.brakeMargin, k=Math.max(1e-6,Math.abs(track.curvature[i])), corner=Math.min(P.vmax,Math.sqrt(P.grip*cfg.cornerMargin/k))*pace;
     const left=f.lateral+pc.offset,right=f.lateral-pc.offset;
     trace.probe={ds:f.ds,space:f.space,vLead:f.speed,delta:u-f.speed,run:passRun(f),stop:u*u/(2*ac),
      straight:d,brakeCorner:Math.max(0,(u*u-corner*corner)/(2*ac)),left:limit-v.lateral,right:limit+v.lateral,
      leftOpen:open(left,f),rightOpen:open(right,f),leftExit:exitOpen(left,f),rightExit:exitOpen(right,f),
      retry:retryTarget===f.id,returnBlocked:aheadBlocked(lane,0),lineBlockedOnReturn:mode==='back'&&aheadBlocked(lane,0)};
    }
   }
   const earlyDefenseLane = (rear) => {`);
   s=rep(s,'return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, P, state, cfg, pace, near, pending.lane, Infinity, freedom) });',`const actual=aiDecide(track,P,state,cfg,pace,near,pending.lane,Infinity,freedom);
    globalThis.__glassWatch.input(carId,tick,state.forward,P,actual);
    if(globalThis.__glassWatch.enabled(carId,tick)){
     const u=Math.max(0,state.forward),rm=near?near.space-cfg.followSpace:null;
     const cap=near?(rm>0?Math.sqrt(near.speed**2+2*P.brakeDecel*cfg.brakeMargin*rm):Math.max(0,near.speed-cfg.brakeBand)):null;
     const weight=freedom>0&&pending.lane===0&&!state.yaw&&Math.abs(state.lateral)<poseAt(track,state.s).halfWidth-CAR_SIZE.width/2 ? freedom*clamp((u-10)/12,0,1):0;
     const profile=weight?racingProfile(track,P,cfg,pace):null;
     const line=profile?weight*sample(track,profile.lane,state.s+cfg.lookBase+cfg.lookPerSpeed*u):pending.lane;
     globalThis.__glassWatch.frame(carId,tick,{P,state,near,pending,trace,freedom:clamp((weight-.75)*4,0,1),
      free:freeTarget(track,P,state,u,cfg,pace,line),racing:weight>.75?sample(track,profile.speed,state.s):null,cap,
      thrust:P.engineAccel*Math.max(0,1-(u/P.vmax)**2),
      ungated:aiDecide(track,P,state,cfg,pace,null,pending.lane,Infinity,freedom),actual});
    }
    return makeInputFrame({carId,tick,seq:seq+1,...actual});`);
   return {...r,source:s};
 }
 if(url===file('tools/slipstream-traffic.mjs')){
  let s=String(r.source);
  if(!/glass30871\s*:/.test(s))s=rep(s,'...V3,',"...V3,glass30871:['glass-gate',30871,'normal','on','independent'],");
  s=rep(s,'const all=r.cars,byId=r.byId;','globalThis.__glassWatch.obs(r,fronts); const all=r.cars,byId=r.byId;');
  return {...r,source:s};
 }return r;
}});
const {runSlipTraffic}=await import(file('tools/slipstream-traffic.mjs'));
const fullRace=runSlipTraffic('glass30871','B');
assert.deepEqual([fullRace.trainSec,fullRace.longestFollowSec,fullRace.confirmed,fullRace.rapid],[775.433,549,14,2]);
assert.equal(counts.ticks,last-first+1);
const stats=Object.fromEntries(Object.entries(bins).map(([k,v])=>[k,{samples:v.n,min:rounded(v.min),mean:rounded(v.sum/v.n),max:rounded(v.max)}]));
console.log(JSON.stringify({method:'test-only observed decisions / normal race inputs preserved; sampled every physics tick of the longest official-follow metric window',car,front,first,last,counts,modes,reasons,flags,stats,perDriverDuringWindow:Object.fromEntries(Object.entries(driveBands).map(([id,b])=>[id,{regularDecisions:b.ticks,meanPoweredAccelerationMps2:rounded(b.full/b.ticks),meanUncommandedPoweredAccelerationMps2:rounded(b.unused/b.ticks),meanThrottle:rounded(b.throttle/b.ticks),meanBrake:rounded(b.brake/b.ticks)}])),fullRace},null,2));
