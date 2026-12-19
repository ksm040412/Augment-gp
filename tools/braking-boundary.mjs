// Offline paired measurement, no game-rule changes. Read docs/NIGHT-BRAKING-BOUNDARY.md.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {SCENES,runScene} from './damage-compare.mjs';
import {CONTACT} from '../js/sim/contact.js';
import {damageLog,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {forwardSpeed} from '../js/sim/car.js';
import {poseAt} from '../js/sim/track.js';
import {finalLapTrial} from './damage-final-lap.mjs';
const round=x=>Math.round(x*100)/100;
const ticks=s=>Math.round(s*60);
// Alternative 1: leave room to match a *moving* lead car, with 0.25s reaction time,
// 2m clearance and 75% of available braking. Do NOT let traffic override a corner brake.
// Alternative 2: same regulator with a deliberate outside lane (+/- 1.7 car widths),
// chosen from curvature ahead and clamped to the road. Executes only actual digital inputs.
// Fixed constants for every speed, gap, and unseen control scene. No sampled future trajectory.
function makeDriver(style) {
  if(!['relative','outside'].includes(style)) return undefined;
  let side=0, passed=false;
  return ctx=>{
    const {track,rear,lead,guide,gap,together,fwd,lfwd,Pa}=ctx;
    let steer=guide.steer, intrack=true;
    if(style==='outside'&&!passed){
      if(lead.ghost || gap< -2*CONTACT.length) passed=true;
      else{
        const a=rear.session, b=lead.session;
        const look=poseAt(track,a.s+8+.35*Math.max(0,fwd));
        if(!side){
          let bend=0;for(let d=0;d<=100;d+=10) bend+=track.curvature[poseAt(track,a.s+d).index];
          side=bend>=0?-1:1;
        }
        const offset=side*Math.min(CONTACT.width*1.7,Math.max(0,look.halfWidth-CONTACT.width*.8));
        const angle=Math.atan2(look.y+Math.cos(look.heading)*offset-a.car.y,
          look.x-Math.sin(look.heading)*offset-a.car.x)-a.car.heading;
        const diff=Math.atan2(Math.sin(angle),Math.cos(angle));
        steer=Math.abs(diff)<.02?0:Math.sign(diff);
        intrack=Math.abs(a.lateral-b.lateral)<CONTACT.width*1.4;
      }
    }
    const closing=Math.max(0,fwd-lfwd);
    const buffer=2+.25*closing+closing**2/(2*Pa.brakeDecel*.75);
    const blocked=together&&intrack&&closing>0&&gap<buffer;
    return blocked?{steer,brake:1,throttle:0}:{...guide,steer};
  };
}
export function duel(o,style,{recovery=true,profile='guard'}={}){
  let rearTimes, leadTimes, prevExit=null, postExit=null, positive=0, touching=0, cornerBrake=0, cornerCoast=0, cornerThrottle=0, collision=null, rearGrass=0,leadGrass=0, spins=null, recs=null, previousBox=null;
  const result=runScene(o,{style,damage:true,config:damageTrialOptions(profile),decide:makeDriver(style),
    configure(r){if(recovery)assert.ok(enableDamageRecovery(r,{mode:'both',trackLength:r.track.length,balance:{autoAmount:5}}));},
    sample({race,rear,lead,ticks:tick,hit,tRear,tLead,input,fwdBefore,lfwdBefore}){
      rearTimes=tRear;leadTimes=tLead;
      if(!tRear.length){cornerBrake+=input.brake?1:0;cornerThrottle+=input.throttle?1:0;cornerCoast+=(!input.brake&&!input.throttle)?1:0;
        if(rear.session.surface!=='asphalt')rearGrass++;}
      if(!tLead.length&&lead.session.surface!=='asphalt')leadGrass++;
      if(!postExit&&tRear.length)postExit=prevExit;
      prevExit={rear:round(forwardSpeed(rear.session.car)),lead:round(forwardSpeed(lead.session.car))};
      if(hit){positive++;if(!collision) collision={tick,impulse:round(hit.impulse),
        normalClosing:round(hit.impulse*2/(1+CONTACT.restitution)),rearBefore:round(fwdBefore),leadBefore:round(lfwdBefore),
        rearAfter:prevExit.rear,leadAfter:prevExit.lead,previousHeadingAlignment:previousBox,
        damage:damageLog(race).filter(e=>e.tick===race.tick&&e.source==='car').map(e=>({id:e.carId,kind:e.kind,added:e.added}))};}
      if(rear.contact.active.includes(lead.id))touching++;
      previousBox=round(Math.cos(rear.session.car.heading-lead.session.car.heading));
      spins=[rear.spin.count,lead.spin.count];recs=[rear.session.recoveries,lead.session.recoveries];
    }});
  assert.ok(result.finished);
  return {style, ticks:rearTimes.map(ticks),leadTicks:leadTimes.map(ticks), cornerBrake,cornerCoast,cornerThrottle,speedsAtRearExit:postExit,
    positive,touching,collision,penalty:result.penalty, grassTicks:[rearGrass,leadGrass],spins,recoveries:recs};
}
export function* sweep() {
  for(let u=40;u<=46;u++)for(const gap of [26,30]){
    const o={...SCENES['hairpin-steady'],u,gap};
    yield {scene:'hairpin-steady',u,gap,runs:Object.fromEntries(['clean','exploit','relative','outside'].map(s=>[s,duel(o,s)]))};
  }
  for(const scene of ['return-bend','straight-item1']) {
    const o=SCENES[scene];
    yield {scene,u:o.u,gap:o.gap,runs:Object.fromEntries(['clean','exploit','relative','outside'].map(s=>[s,duel(o,s)]))};
  }
}
// Ablations change one policy at a time. 'control' restores the original victim damage/yaw
// coefficients; physical damage remains enabled for BOTH vehicles.
export function* ablations(){
  for(const u of [40,41,42]) {
    const gap=26,o={...SCENES['hairpin-steady'],u,gap};
    for(const [label,opts] of [['recoveryOff',{recovery:false}],['victimGuardOff',{profile:'control'}]]){
      yield {scene:'hairpin-steady',u,gap,label,safe:duel(o,'clean',opts),attack:duel(o,'exploit',opts)};
    }
  }
}
export function* lateCheck(){
  for(const style of ['clean','relative','ram']){
    yield finalLapTrial({style,trigger:2072,damageOptions:damageTrialOptions('guard'),
      recovery:true,stewards:false,defensivePolicy:makeDriver(style)});
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const runs=process.argv.includes('--final-lap')?lateCheck():process.argv.includes('--ablate')?ablations():sweep();
  for(const row of runs)console.log(JSON.stringify(row));
}
