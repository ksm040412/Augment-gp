// Optional AG07 start=1. Only gates the first throttle input: no parameter,
// extra RNG/lamp draw, collision, or race-time changes.
import {streamSeed,createRng,nextFloat} from './rng.js';

export const REACTION_HZ=60;
export const AI_REACTION_TICKS=Object.freeze({
 easy:Object.freeze([18,30]),normal:Object.freeze([14,19]),hard:Object.freeze([9,14]),
});
export function gridReaction(seed,id,difficulty,style,ranges=AI_REACTION_TICKS){
 const [lo,hi]=ranges[difficulty]??ranges.normal;
 const rng=createRng(streamSeed(seed,'ag07-start-reaction-v2:'+id));
 const sample=lo+Math.floor(nextFloat(rng)*(hi-lo+1));
 const shift=style==='attack'?-1:style==='reserved'?1:0;
 return Math.max(1,lo,Math.min(hi,sample+shift));
}
// Relate a trusted control edge to the next committed tick, including when it
// lands between render frames. Hide/pause clears this projection's origin.
export function inputTick(tick,alpha,eventMs,lastMs){
 const dt=Number.isFinite(lastMs)&&Number.isFinite(eventMs)?Math.max(0,eventMs-lastMs):0;
 return tick+1+Math.min(4,Math.floor(alpha+dt*REACTION_HZ/1000+1e-6));
}
export const formatReactionTime=ticks=>(ticks/REACTION_HZ).toFixed(3)+'s';

export function createStartReaction(cars,go,seed,difficulty,styles={},ranges=AI_REACTION_TICKS,gridOrder=false){
 const states=new Map(cars.map(c=>[c.id,{delay:gridReaction(seed,c.id,difficulty,styles?.[c.id],ranges),
   tick:null,delayTicks:null,down:false,wantsDown:false,wantsBrake:false,awaitRelease:false,queue:[]}]));
 if(gridOrder){
   // Optional trial: preserve the actual sampled delays but assign later
   // delays farther back in the AI grid, preventing early rear launch into
   // a nearby still-stationary AI. This does not change either driver's plan.
   const ais=cars.filter(c=>c.driver.type==='ai').sort((a,b)=>a.slot-b.slot);
   const delays=ais.map(c=>states.get(c.id).delay).sort((a,b)=>a-b);
   ais.forEach((c,i)=>{states.get(c.id).delay=delays[i];});
 }
 const api={
   active:true,
   input(id,tick,down,brake=false){
     const s=states.get(id);
     if(!api.active||!s||s.tick!==null)return;
     down=!!down;brake=!!brake;
     if(s.wantsDown===down&&s.wantsBrake===brake)return;
     s.wantsDown=down;s.wantsBrake=brake;
     s.queue.push({tick:Math.max(tick,s.queue.at(-1)?.tick??0),down,brake});
   },
   clear(id){
     const s=states.get(id);if(!s||s.tick!==null)return;
     s.down=s.wantsDown=s.wantsBrake=s.awaitRelease=false;s.queue.length=0;
   },
   step(c,tick,frame){
     const s=states.get(c.id);
     if(s.tick!==null)return frame;
     const req=frame.kind==='set'?frame:c.session.held;
     const controls=(throttle,brake=req.brake)=>throttle===req.throttle&&brake===req.brake?frame:
       {...frame,kind:'set',steer:req.steer,recover:frame.recover??0,throttle,brake};
     const ai=c.driver.type==='ai', elapsed=tick-1-go;
     let validPress=false;
     while(s.queue.length&&s.queue[0].tick<=tick){
       const edge=s.queue.shift();
       if(!s.down&&edge.down&&!edge.brake&&edge.tick>go)validPress=true;
       s.down=edge.down;
     }
     if(elapsed<0)return frame; // original lights are authoritative for red lock
     const eligible=ai?elapsed>=s.delay&&req.throttle>0:validPress;
     if(!eligible||req.brake){
       s.awaitRelease=!ai&&s.down;
       // Brake also requests reverse at rest. Block both pedals until the
       // valid launch edge without touching position, velocity or collision effects.
       return controls(0,0);
     }
     s.tick=tick;s.delayTicks=elapsed;s.awaitRelease=false;
     if([...states.values()].every(other=>other.tick!==null))api.active=false;
     // A sampled press-and-release still receives one normal physics tick.
     // After that tick all inputs, including auto gas and brake, are untouched.
     return ai?frame:controls(req.throttle>0?req.throttle:1);
   },
   view(id){
     const s=states.get(id);
     return s?{tick:s.tick,delayTicks:s.delayTicks,awaitRelease:s.awaitRelease}:null;
   },
 };
 return api;
}
