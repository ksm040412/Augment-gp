// AG07 optional start=1. Reuses the authoritative lights edge; no timer/DOM,
// additional lamp RNG draws, change to AI steering, or race-time penalties.
import {streamSeed,createRng,nextFloat} from './rng.js';

// Trial B permits two extra 60 Hz ticks compared with the tighter 9/18 proposal.
// Held early gas gets 20% of requested thrust for 30 ticks, not a time penalty.
export const START_TRIAL=Object.freeze({perfect:11,good:20,boostTicks:60,earlyTicks:30,earlyThrottle:.2});
export const gradeAt=(ticks,policy=START_TRIAL)=>ticks<=policy.perfect?'perfect':ticks<=policy.good?'good':'normal';
export function gridReaction(seed,id,difficulty,style){
 const rng=createRng(streamSeed(seed,'ag07-start-reaction-v1:'+id));
 const range={easy:[10,32],normal:[6,26],hard:[4,21]}[difficulty]??[6,26];
 return Math.max(0,range[0]+Math.floor(nextFloat(rng)*(range[1]-range[0]+1))+
   (style==='attack'?-2:style==='reserved'?2:0));
}
// Events between two animation frames enter the simulation on the SAME fixed
// tick on a 30/60 Hz display. Do not assign stale wall time after suspension.
export function inputTick(tick,alpha,eventMs,lastMs){
 const dt=Number.isFinite(lastMs)&&Number.isFinite(eventMs)?Math.max(0,eventMs-lastMs):0;
 return tick+1+Math.min(4,Math.floor(alpha+dt*60/1000+1e-6));
}
export function createStartReaction(cars,go,seed,difficulty,styles={},policy=START_TRIAL){
 const states=new Map(cars.map(c=>[c.id,{id:c.id,delay:gridReaction(seed,c.id,difficulty,styles?.[c.id]),grade:null,
   startTick:null,offset:null,bonus:0,down:false,auto:false,
   requestedDown:false,requestedAuto:false,lastLift:-Infinity,queue:[]}]));
 const api={
   go,active:true,
   input(id,tick,down,auto=false){
     const s=states.get(id);
     if(!api.active||!s||s.grade)return;
     down=!!down&&!auto;auto=!!auto;
     if(s.requestedDown===down&&s.requestedAuto===auto)return;
     s.requestedDown=down;s.requestedAuto=auto;
     s.queue.push({tick,down,auto});
   },
   clear(id){const s=states.get(id);if(!s||s.grade)return;
     s.down=s.auto=s.requestedAuto=s.requestedDown=false;s.lastLift=-Infinity;s.queue.length=0;
   },
   step(c,tick,frame,pulse=false){
     const s=states.get(c.id);
     s.bonus=0;
     const elapsed=tick-1-go;
     if(elapsed>Math.max(policy.good,35)+policy.boostTicks){api.active=false;return frame;}
     const ai=c.driver.type==='ai';
     const req=frame.kind==='set'?frame:c.session.held;
     const withGas=v=>v===req.throttle?frame:{...frame,kind:'set',steer:req.steer,brake:req.brake,recover:frame.recover??0,throttle:v};
     // Capture held-before-GO BEFORE consuming any edges assigned to the first
     // unlocked tick. A same-tick release cannot erase a real held start.
     const heldAtGo=elapsed===0&&!ai&&s.down&&!s.auto;
     while(s.queue.length&&s.queue[0].tick<=tick){
       const e=s.queue.shift();if(s.down&&!e.down&&!e.auto&&e.tick<=go)s.lastLift=e.tick;
       s.down=e.down;s.auto=e.auto;
     }
     if(elapsed<0)return frame;
     const launchGas=ai?(elapsed>=s.delay?req.throttle:0):s.auto?req.throttle:(s.down||pulse)?req.throttle:0;
     if(ai&&elapsed<s.delay)return withGas(0);
     if(!s.grade){
       if(s.auto&&!ai)s.grade='auto';
       else if(heldAtGo)s.grade='early';
       else if(launchGas>0&&!req.brake)s.grade=!ai&&go-s.lastLift<3?'normal':gradeAt(elapsed,policy);
       else if(elapsed>policy.good)s.grade='normal';
       if(s.grade){s.startTick=tick;s.offset=elapsed;}
     }
     if(!s.grade)return withGas(0);
     const age=tick-s.startTick;
     if(s.grade==='early'&&age<policy.earlyTicks)return withGas(req.throttle*policy.earlyThrottle);
     if(age<policy.boostTicks)s.bonus=s.grade==='perfect'?1000:s.grade==='good'?500:0;
     // Only gate unsampled pedals/delayed AI up to their first application.
     return frame;
   },
   bonus(id){return states.get(id)?.bonus??0;},
   view(id){const s=states.get(id);return s?{grade:s.grade,tick:s.startTick,delayTicks:s.offset}:null;}
 };
 return api;
}
// Same additive acceleration cap as augments; damage is applied AFTER this.
export function withStartBonus(base,effective,rawBonus,bp,cap,floor){
 if(!bp)return effective;
 const sum=typeof rawBonus==='number'?rawBonus:Math.round((effective.engineAccel/base.engineAccel-1)*10000);
 const engineAccel=base.engineAccel*(1+Math.max(floor,Math.min(cap,sum+bp))/10000);
 return Math.abs(engineAccel-effective.engineAccel)<1e-12?effective:{...effective,engineAccel};
}
