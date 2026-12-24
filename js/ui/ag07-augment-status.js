// AG07 4-1b: translate detached, committed simulator values, never project a
// condition ourselves or tick a second clock. Unknown presentation is idle.
import { DT } from '../sim/params.js';
import { describeApplied } from './ag07-applied-label.js';

export const NO_AUGMENT_STATUS=Object.freeze({
  active:false,state:'idle',stateText:null,progressKind:null,progressValue:null,
});
const bound=(v,hi)=>Math.max(0,Math.min(v,hi));
const stepsAt=(row,i)=>row?.progress?.[i];

export function ag07AugmentStatus(card,row,{finished=false,committed}={}) {
  if(finished||!Array.isArray(row?.progress)||!Array.isArray(card?.effects))return NO_AUGMENT_STATUS;
  // These two cards expose their last committed SIM tick, including the
  // marginal contribution after shared caps. Never derive rank from a grid,
  // use HUD speed, or run a second clock when the race is paused.
  if(card.id==='L12'||card.id==='L13'){
    const p=stepsAt(row,0),applied=p?.actualBp;
    if(!Number.isSafeInteger(applied?.vmax)||!Number.isSafeInteger(applied?.engineAccel))return NO_AUGMENT_STATUS;
    const active=applied.vmax>0||applied.engineAccel>0;
    const cap=p.nominalBp&&(p.nominalBp.vmax>applied.vmax||p.nominalBp.engineAccel>applied.engineAccel)?' · 상한 적용':'';
    if(card.id==='L12'){
      if(!Number.isSafeInteger(p.rank)||p.rank<1||p.rank>8)return NO_AUGMENT_STATUS;
      return {active,state:active?'active':'idle',
        stateText:`현재 ${p.rank}위 · 최고속도 +${applied.vmax/100}% · 가속 +${applied.engineAccel/100}%`+cap,
        progressKind:null,progressValue:null};
    }
    const {stacks,maxStacks,chargeTicks,ticksPerStack}=p;
    if(![stacks,maxStacks,chargeTicks,ticksPerStack].every(Number.isSafeInteger)||
      maxStacks<1||stacks<0||stacks>maxStacks||ticksPerStack<1||chargeTicks<0||chargeTicks>ticksPerStack)return NO_AUGMENT_STATUS;
    const max=stacks===maxStacks, pct=max?100:Math.min(99,Math.floor(100*chargeTicks/ticksPerStack));
    return {active,state:active?'active':max?'grown':'charging',stackLabel:stacks+'/'+maxStacks,
      stateText:`${stacks}/${maxStacks}중첩 · 최고속도 +${applied.vmax/100}%`+cap+
        (max?' · 최대 중첩':` · 다음 중첩 ${pct}%`),progressKind:'stack',progressValue:pct};
  }
  let timer=null, active=false;
  for(const [i] of card.effects.entries()){
    const p=row.progress[i];
    if(p?.active!==true)continue; // no timer-only guesses, including pre-GO and queued
    active=true;
    if(Number.isSafeInteger(p.durationTicks)&&p.durationTicks>0&&Number.isSafeInteger(p.remainingTicks)&&
      p.remainingTicks>=0&&p.remainingTicks<=p.durationTicks&&(!timer||p.remainingTicks>timer.remainingTicks))timer=p;
  }
  if(card.id==='R21'){
    const p=row.progress[0];
    if(Number.isSafeInteger(p?.growthBp)&&Number.isSafeInteger(p?.maxBp)&&p.maxBp>0){
      const n=bound(p.growthBp,p.maxBp);
      return {active:committed===undefined?active:committed?.active===true,state:n===p.maxBp?'grown':'growth',
        stateText:`누적 가속 +${n/100}% / 최대 +${p.maxBp/100}%`,
        progressKind:'growth',progressValue:Math.floor(100*n/p.maxBp)};
    }
  }
  // Prefer the simulator's same-tick margin after applying the shared caps.
  if(committed!==undefined){
    active=committed?.active===true;
    timer=active&&committed.durationTicks?committed:null;
    if(active){
      const remainingSeconds=timer?Math.ceil(timer.remainingTicks*DT):null;
      const applied=describeApplied(committed.delta);
      const state=committed.benefit?'active':'penalty';
      return {active:committed.benefit,state,
        stateText:(state==='active'?'발동 중':'불이익 적용')+' · '+applied+
          (remainingSeconds?' · '+remainingSeconds+'초 남음':''),
        remainingSeconds,progressKind:timer?'timer':null,
        progressValue:timer?Math.ceil(100*timer.remainingTicks/timer.durationTicks):null};
    }
  }
  if(active){
    const secs=timer?Math.ceil(timer.remainingTicks*DT):0;
    const phase=timer?.phase==='penalty'?'불이익':timer?.phase==='boost'?'강화':'발동 중';
    return {active:true,state:'active',stateText:secs?`${phase} · ${secs}초 남음`:phase,
      progressKind:timer?'timer':null,progressValue:timer?Math.ceil(100*timer.remainingTicks/timer.durationTicks):null};
  }
  if(card.id==='L05'){
    const idx=card.effects.findIndex(e=>e.mechanic==='power-bank');
    const p=stepsAt(row,idx), required=p?.requiredChargeMps??card.effects[idx]?.chargeMps;
    if(p?.queued===true)return NO_AUGMENT_STATUS; // a spent charge is not shown as a new charging action
    if(Number.isFinite(required)&&required>0&&Number.isFinite(p?.chargeMps)&&p.chargeMps>=0&&typeof p.armed==='boolean'){
      const need=Math.round(required*3.6), kmh=p.armed?need:Math.min(need-1,Math.floor(bound(p.chargeMps,required)*3.6));
      return {active:false,state:p.armed?'ready':'charging',
        stateText:p.armed?'충전 완료 · 지정 출구 대기':`충전 ${kmh} / ${need} km/h`,progressKind:'charge',
        progressValue:p.armed?100:Math.min(99,Math.floor(100*bound(p.chargeMps,required)/required))};
    }
  }
  if(card.id==='R03'&&!row.evolution?.evolved){
    const idx=card.effects.findIndex(e=>e.mechanic==='clean-lap');
    const p=stepsAt(row,idx), max=card.effects[idx]?.maxSteps;
    if(Number.isSafeInteger(max)&&max>0&&Number.isSafeInteger(p?.steps)&&p.steps>=0){
      const n=bound(p.steps,max);
      return {active:false,state:n===max?'grown':'growth',stateText:`클린 랩 ${n} / ${max}`,
        progressKind:'growth',progressValue:Math.round(100*n/max)};
    }
  }
  if(card.id==='L03'&&committed&&card.effects[0]?.holdPlace)
    return {...NO_AUGMENT_STATUS,stateText:card.effects[0].holdPlace+'위 이내에서 작동'};
  if(committed?.passive)return {...NO_AUGMENT_STATUS,state:'passive',stateText:'상시 적용'};
  return NO_AUGMENT_STATUS;
}
