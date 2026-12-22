// Presentation of a single seat's authoritative O1-c snapshot. No collision/repair
// simulation, replay actions, optimistic writes or offline save state here.
import {DAMAGE_PART_LABELS,DAMAGE_PARTS,stageOf} from '../sim/damage.js';

const valid=v=>Number.isFinite(v)&&v>=0&&v<=100;
const shown=n=>Math.round(n*10)/10;
const updates={auto:'자동 수리',emergency:'긴급 수리'};
function lastRepair(last){
  if(!last)return '';
  if(last.type==='reset')return last.reason==='responsible-rear'?'추돌로 클린 거리 초기화':
    last.reason==='severe-wall'?'벽 충돌로 클린 거리 초기화':'클린 거리 초기화';
  if(!Object.hasOwn(updates,last.type)||!Object.hasOwn(DAMAGE_PART_LABELS,last.part)||!valid(last.before)||!valid(last.after))return '';
  return updates[last.type]+' · '+DAMAGE_PART_LABELS[last.part]+' '+shown(last.before)+' → '+shown(last.after);
}
export function conditionOf(row){
  if(!Array.isArray(row?.damage)||row.damage.length!==DAMAGE_PARTS.length||!row.damage.every(valid))return null;
  const parts=row.damage,worst=Math.max(...parts),i=parts.indexOf(worst),r=row.repair;
  const severity=stageOf(worst);
  let summary=!worst?'차체 정상':DAMAGE_PART_LABELS[DAMAGE_PARTS[i]]+' '+(severity.id==='ok'?'흔적':severity.label)+' '+shown(worst);
  if(row.spinning)summary='스핀 · '+summary;
  const meters=Number.isFinite(r?.remainingMeters)&&r.remainingMeters>=0?Math.ceil(r.remainingMeters):null;
  // Below the performance threshold, residual part damage is still eligible for repair.
  const remaining=worst>0&&meters!==null?'클린 수리까지 '+meters+' m':'';
  const detail=DAMAGE_PARTS.map((part,j)=>DAMAGE_PART_LABELS[part]+' '+shown(parts[j])).join(' · ');
  const repairs=r&&Number.isInteger(r.autoCount)&&Number.isInteger(r.emergencyUses)?
    '자동 '+r.autoCount+'회 · 긴급 '+r.emergencyUses+'회':'';
  return {severity:severity.id,worst,summary,remaining,detail,repairs,last:lastRepair(r?.last)};
}

export function serviceOf(s){
  if(!s||!Object.hasOwn(DAMAGE_PART_LABELS,s.part)||!valid(s.before)||!valid(s.after)||s.after>=s.before||
    s.cost!==1||typeof s.canUse!=='boolean')return null;
  const reason={'used-this-step':'이번 선택에서 사용함',limit:'경기 수리 횟수 소진','no-rerolls':'리롤 잔여 없음',
    'reroll-budget-exhausted':'리롤 잔여 없음','repair-stage-used':'이번 선택에서 사용함','repair-limit':'경기 수리 횟수 소진',
    'choice-locked':'선택 완료',lap:'수리 가능한 랩이 아님'};
  return {preview:DAMAGE_PART_LABELS[s.part]+' '+shown(s.before)+' → '+shown(s.after),
    available:s.canUse,caption:s.canUse?'긴급 수리 · 리롤 1회 사용':('긴급 수리 불가 · '+(reason[s.reason]??'사용 조건 미충족'))};
}

export function mountO1Condition(root){
  const select=id=>root.querySelector('#o1-'+id);
  const damage=select('damage-summary'),repair=select('repair-summary'),parts=select('condition-parts'),
    counts=select('repair-counts'),history=select('repair-history');
  const text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  return row=>{
    const c=conditionOf(row);
    if(!c){root.hidden=true;root.open=false;return;}
    if(root.dataset.severity!==c.severity)root.dataset.severity=c.severity;
    if(root.dataset.worst!==String(c.worst))root.dataset.worst=c.worst;
    text(damage,c.summary);text(repair,c.remaining);text(parts,c.detail);text(counts,c.repairs);text(history,c.last);
    root.hidden=false;
  };
}
