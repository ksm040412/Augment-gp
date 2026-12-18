// Private AG07 launch profile. This random stream never touches race, grid,
// AI or augment RNG. All timing values are in committed simulation ticks.
import { START_LIGHTS, goTickOf } from '../sim/race.js';
import { createRng, nextFloat, streamSeed } from '../sim/rng.js';

export const AG07_HOLD_RANGE=Object.freeze({min:42,max:102});
const UINT32=0x100000000;
const HOLD_OPTIONS=AG07_HOLD_RANGE.max-AG07_HOLD_RANGE.min+1;
function drawHold(seed){
  const r=createRng(streamSeed(seed,'ag07-launch-v1'));
  // Rejection sampling maps all 61 outcomes evenly in the 32-bit word space.
  const limit=UINT32-UINT32%HOLD_OPTIONS;
  let word;
  do{word=nextFloat(r)*UINT32;}while(word>=limit);
  return AG07_HOLD_RANGE.min+word%HOLD_OPTIONS;
}

export function ag07LaunchPlan(params,random=globalThis.crypto){
  const raw=params?.get('launchSeed');
  let seed,source;
  if(typeof raw==='string'&&/^[0-9]{1,10}$/.test(raw)&&Number(raw)<UINT32){
    seed=Number(raw);source='query';
  }else{
    try{
      if(typeof random?.getRandomValues!=='function')throw new Error('No local entropy');
      seed=random.getRandomValues(new Uint32Array(1))[0];source='entropy';
    }catch{
      // Keep the race playable on old browsers even if entropy is unavailable.
      seed=0;source='fallback';
    }
  }
  const lights=Object.freeze({...START_LIGHTS,holdTicks:drawHold(seed)});
  return Object.freeze({seed,source,lights,holdTicks:lights.holdTicks,goTick:goTickOf(lights)});
}

// The fixed clock commits at most five steps per drawn frame. A fresh
// crossing can be observed up to four ticks after the actual lamp edge.
// Never buffer skipped sounds or replay them on unlock, resume or reload.
const MAX_EDGE_AGE=4;
export function createAG07LaunchSignal(plan){
  let tick=-1,redSeen=0,redDelivered=0,lastRedTick=null,goSeen=false;
  return Object.freeze({
    take(info,{audible=false}={}){
      const lights=info?.lights,next=info?.tick;
      if(lights?.goTick!==plan.goTick||!Number.isInteger(next)||next<0||next<=tick||goSeen)
        return null;
      const alreadyObserved=tick>=0;
      tick=next;
      if(lights.phase==='go'){
        goSeen=true;
        redSeen=plan.lights.count;
        return null;
      }
      const count=lights.lit;
      if(lights.phase!=='lights'||!Number.isInteger(count)||count<=redSeen||count>plan.lights.count)
        return null;
      const edge=plan.lights.firstTick+(count-1)*plan.lights.gapTicks;
      if(next<edge)return null; // never anticipate a lamp
      redSeen=count; // even muted, late, or outside a live rendering frame
      if(!alreadyObserved||!audible||next-edge>MAX_EDGE_AGE)return null;
      redDelivered++;
      lastRedTick=edge;
      return Object.freeze({kind:'red',token:'red:'+edge,lit:count,tick:edge});
    },
    status(){return {seed:plan.seed,source:plan.source,holdTicks:plan.holdTicks,
      goTick:plan.goTick,goSeen,redSeen,redDelivered,lastRedTick};},
  });
}
