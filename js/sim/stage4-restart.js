// Strict committed C06 trigger used only by the opt-in Harbor trial.
import { FORWARD_STOP_SPEED } from './car.js';
import { deltaS } from './track.js';

// 기준 속도는 카드 효과의 belowKmh 가 정한다. 없으면(규칙 2까지) 100km/h 그대로다.
const below=at=>(at.belowKmh??100)/3.6;
const definition=Object.freeze({kind:'strict-restart',engineAccel:2000,durationTicks:240});
export const STAGE4_C06=Object.freeze({id:'C06',effects:Object.freeze([definition])});
const recorded=new WeakMap();
function attachData(race,carId){
  const state={pending:null,lastLap:null,arms:[],activations:[],cancelled:{},excluded:{},unboostedRejections:0,observedTicks:0};
  if(!recorded.has(race))recorded.set(race,new Map());
  recorded.get(race).set(carId,state);
  return state;
}
export const initC06=attachData;
// 카드 수치 규칙 3(제안): 같은 효과를 다른 기준 속도에서 켠다
export const restartBelow=belowKmh=>Object.freeze({...definition,belowKmh});
export const c06Active=(at,tick)=>tick>=at.from&&tick<at.until;
export function stage4RestartAudit(race,carId){
  const state=recorded.get(race)?.get(carId);
  return state?structuredClone(state):null;
}
function drop(st,reason){
  if(!st.pending)return;
  st.cancelled[reason]=(st.cancelled[reason]??0)+1;
  st.pending=null;
}
export const cancelC06=at=>drop(at.special,'race-end');
function count(st,reason){
  st.excluded[reason]=(st.excluded[reason]??0)+1;
}
function invalidate(row,car,race){
  const s=car.session,{motion}=row, m=motion?.c06;
  if(s.recoveries!==row.recoveries)return 'recovery';
  if(!m?.advanced||!motion.moved)return 'no-physics';
  if(motion.touched||m.priorContact||car.contact.active.length||row.ghost||car.ghost)return 'contact-or-ghost';
  if(row.spinning||car.spin.active)return 'spin';
  if(motion.wall||s.wallContact===0)return 'wall';
  if(row.surface!=='asphalt'||motion.surface!=='asphalt'||s.surface!=='asphalt')return 'offroad';
  if(m.priorPush>0||s.pushAhead>0)return 'contact-correction';
  if(m.beforeForward<=FORWARD_STOP_SPEED||m.afterForward<=FORWARD_STOP_SPEED)return 'stopped-or-reverse';
  if(deltaS(race.track,row.s,motion.s)<=0)return 'not-forward-on-course';
  return null;
}

export function settleC06(at,car,race,tick,row,{terminal=false,evolved=false}={}){
  const st=at.special,s=car.session,m=row.motion?.c06;
  if(m?.advanced) {
    st.observedTicks++;
    if(c06Active(at,tick))st.activations.at(-1).appliedTicks++;
  }
  if(terminal){drop(st,'finish');return;}
  if(!row.started||!s.started){drop(st,'before-first-valid-lap');return;}
  // A committed tick that crosses an official start/finish seam belongs to
  // neither triggering window. The in-flight bonus keeps its ordinary expiry.
  if(row.lap!==s.lap){drop(st,'lap-crossing');return;}
  const lap=row.lap+1;
  if(st.lastLap===lap && (!evolved||st.usesThisLap>=2))return;
  const reason=invalidate(row,car,race);
  const line=below(at),crosses=m?.advanced&&m.beforeSpeed>=line&&m.afterSpeed<line;
  if(reason) {
    if(crosses)count(st,reason);
    drop(st,reason);
    return;
  }
  if(crosses){
    if(!(m.serviceBrake>0&&m.afterServiceBrakeSpeed<line)){
      count(st,m.serviceBrake>0?'brake-alone-did-not-cross':'not-service-brake');
      drop(st,'new-unqualified-crossing');
      return;
    }
    const arm={lap,tick,before:m.beforeSpeed,after:m.afterSpeed,afterBrake:m.afterServiceBrakeSpeed,
      s:row.s,serviceBrake:m.serviceBrake};
    st.pending=arm;
    st.arms.push(arm);
    return;
  }
  if(!st.pending)return;
  // Reacceleration may legitimately take this tick from below to above the line,
  // but must be real committed positive gain on both speed measures.
  if(m.throttle>0&&m.brake===0&&m.afterSpeed>m.beforeSpeed&&m.afterForward>m.beforeForward){
    if(m.withoutSelf&&!(m.withoutSelf.speed>m.beforeSpeed&&m.withoutSelf.forward>m.beforeForward)){
      st.unboostedRejections++;
    } else {
      at.from=tick+1;
      at.windowTicks=evolved?300:definition.durationTicks;
      at.windowBp=evolved?2500:definition.engineAccel;
      at.until=at.from+at.windowTicks;
      st.usesThisLap=st.lastLap===lap?st.usesThisLap+1:1;
      st.lastLap=lap;
      st.activations.push({lap,armed:st.pending.tick,tick,from:at.from,until:at.until,appliedTicks:0,
        speed:m.afterSpeed,forward:m.afterForward,throttle:m.throttle,usedUnboostedProbe:!!m.withoutSelf});
      st.pending=null;
      return;
    }
  }
  if(m.afterSpeed>=line)drop(st,'above-threshold-without-qualifying-gain');
}

// If a real base pulse overlaps the evolution line, replace its still-live
// effect starting NEXT tick. It remains one trigger with one original start.
export function evolveC06Window(at,tick){
  if(at.until<=tick+1||at.windowBp!==definition.engineAccel)return;
  const live=at.special.activations.at(-1);
  live.originalUntil=at.until; live.upgradedTick=tick;
  at.windowTicks=300; at.windowBp=2500; at.until=at.from+at.windowTicks;
  live.until=at.until;
}
