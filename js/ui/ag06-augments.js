// AG06-C: presentation only. Use the game's canonical per-car, race-local
// detached augmentation view and successful official selection receipts.
// None of this module grants effects, consumes RNG, or edits simulation.
import * as catalog from '../sim/augment-catalog.js';
import { augmentationView } from '../sim/augment.js';
import { augmentFeedbackView } from '../sim/augment-feedback.js';
import { TRIAL_SELECTION_LAPS } from '../sim/augment-selection.js';
import { lapWindows } from '../sim/race-format.js';
import { evolutionLabel, evolutionDetails, progressText } from './ag07-evolution-view.js';
import { DT } from '../sim/params.js';
import { ag07AugmentStatus, NO_AUGMENT_STATUS } from './ag07-augment-status.js';

export const AG06_RARITIES=Object.freeze({
  // Retain the already approved silver/common, blue/rare, gold/legendary.
  common:Object.freeze({label:'일반',cuts:1}),
  rare:Object.freeze({label:'희귀',cuts:2}),
  legendary:Object.freeze({label:'전설',cuts:3}),
});
const cardFor=(id,mode,overrides,laps)=>typeof id==='string'&&(catalog.trialCard?.(id,mode,overrides,laps)??(Object.hasOwn(catalog.TRIAL_AUGMENTS,id)?catalog.TRIAL_AUGMENTS[id]:null));
const toIcon=id=>{
  const group=(id==='L12'||id==='L13')?'ag07/legendary-trial-icons':Object.hasOwn(catalog.TRIAL_AUGMENTS,id)?'ag06/icons':
    Object.hasOwn(catalog.STAGE4_AUGMENTS,id)?'ag07/stage4-icons':'ag07/catalog30-icons';
  return new URL(`../../art/${group}/augment-${id.toLowerCase()}.svg`,import.meta.url).href;
};
const iconURLs=new Map();
function knownIcon(id) {
  if(id!=='L12'&&id!=='L13'&&!cardFor(id))return null;
  if(!iconURLs.has(id))iconURLs.set(id,toIcon(id));
  return iconURLs.get(id);
}
const EMPTY=Object.freeze([]);
const receipts=new WeakMap(), seen=new WeakMap();
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));

// For the legacy official selector, a verified receipt is available only on
// confirmSelection success (the public selection view omits internal history).
// Save only receipt evidence, in a UI WeakMap keyed by the actual race object.
// If there is no matching receipt, never guess lap from slot, race length or s.
export function recordAG06Receipt(drive,receipt) {
  const race=drive?.race, carId=drive?.carId;
  const c=cardFor(receipt?.cardId,race?.legendaryTrial,race?.legendaryOverrides);
  if(!race?.byId?.[carId]?.isPlayer||!c||receipt.carId!==carId||receipt.tier!==c.tier||
       !TRIAL_SELECTION_LAPS.includes(receipt.lap)||typeof receipt.offerId!=='string') return false;
  const view=drive.selection?.snapshot?.();
  if(!view||view.raceId!==receipt.raceId||view.carId!==carId||!view.owned.includes(c.id))return false;
  const own=augmentationView(race,carId).cards.find(row=>row.id===c.id);
  if(!own||own.acquiredTick!==race.tick)return false;
  let scope=receipts.get(race);
  if(!scope){
    scope={carId,raceId:receipt.raceId,byId:new Map(),version:0};
    receipts.set(race,scope);
  }
  if(scope.carId!==carId||scope.raceId!==receipt.raceId||scope.byId.has(c.id))return false;
  scope.byId.set(c.id,Object.freeze({lap:receipt.lap,tick:own.acquiredTick}));
  scope.version++;
  return true;
}

// These are wording about documented activation rules, not inferred conditions.
// Numeric effects are sourced from the canonical catalog's description.
const triggers=Object.freeze({
  C01:'장착 후 상시',
  C02:'출발 GO 신호 후 첫 랩',
  C03:'장착 후 상시',
  C04:'장착 후 상시',
  C05:'잔디에서 기본 효과 · 정상적으로 노면에 복귀하면 추가 발동',
  C06:'해당 랩의 첫 정상 제동으로 100km/h 미만이 된 뒤 실제로 재가속하면',
  C07:'장착 후 상시',
  C09:'실제 속도가 120km/h 미만일 때',
  C12:'실제 속도가 180km/h 이상일 때',
  C16:'실제 속도가 140km/h 미만일 때',
  R01:'정상 추월이 공식 확정되면',
  R02:'현재 순위에 따라 · 선두에서는 보너스 없음',
  R03:'장착 후 이탈 없이 한 랩을 완료하면',
  R05:'장착한 랩부터 매 랩 첫 15초',
  R06:'같은 랩 바로 뒤 차량이 10m 이내면',
  R07:'같은 랩의 바로 앞차를 15m 이내에서 2초간 추격한 뒤 정상 추월을 확정하면',
  R08:'정상 추월을 당하면 · 같은 상대는 랩당 한 번',
  R19:'2·3위 또는 결승 랩을 제외한 선두 랩 완료 후',
  R21:'장착 후 각자 유효 랩을 마칠 때마다',
  L12:'출발 후 현재 공식 순위에 따라 · 선두에서는 보너스 없음',
  L13:'180km/h 이상에서 누적 · 실제 제동 또는 150km/h 미만에서 초기화',
  L01:'장착 후 상시',
  L02:'같은 랩 바로 앞차가 20m 이내일 때 · 정상 추월 시 종료',
  L03:'첫 출발 전 최초 8번 칸에서 장착할 때 한 번',
  L04:'장착한 랩부터 매 랩 첫 10초',
  L05:'지정 제동 구간에서 충전한 뒤 지정 코너 출구를 통과하면',
  L07:'기본 보너스 · 벽 접촉 또는 이탈 시 그 랩의 가속 효과만 교체',
  L08:'장착 후 상시',
  L09:'장착 후 실제 주행 틱 기준 · 30초 강화와 15초 불이익 반복',
});
// 랩 번호가 들어가는 조건은 경기 길이에서 읽는다
const lapTriggers=Object.freeze({
  R04:w=>w.spurt.join('·')+(w.spurt.length>1?'랩에 각각 발동':'랩에 발동'),
  R22:w=>(w.last-1)+'랩 종료 시 앞차의 같은 결승선 통과 기록과 1초 이내면',
  L06:w=>'장착 랩에 따른 가속 불이익 후 '+w.reward.join('·')+'랩에 보상',
});
const timedIDs=new Set(['C02','C05','R01','L05']);
const NO_STATE=NO_AUGMENT_STATUS;

function status(card,row,tick,finished,sessionLap) {
  const p=row?.progress?.[0],e=card.effects[0];
  if(finished||!p)return NO_STATE;
  // remainingTicks counts the next eligible sim step, so the final
  // authorized tick may still just have applied. C02 alone may be cut
  // short by completing lap 1. A scheduled next-tick effect is not yet active.
  if(timedIDs.has(card.id)&&Number.isFinite(p.startsAt)&&p.startsAt>0&&e.durationTicks>0
      &&(card.id!=='C02'||sessionLap===0)){
    const last=p.startsAt+e.durationTicks-1;
    if(p.startsAt<=tick&&(p.remainingTicks>0||tick===last)){
      const secs=Math.ceil(p.remainingTicks*DT);
      return {active:true,state:'active',stateText:secs?`발동 중 · ${secs}초 남음`:'발동 중',
        progressKind:'timer',progressValue:Math.round(clamp(p.remainingTicks/e.durationTicks)*100)};
    }
    if(card.id!=='C02'&&p.startsAt===tick+1&&p.remainingTicks>0){
      return {active:false,state:'queued',stateText:'발동 준비',progressKind:'timer',progressValue:100};
    }
  }
  const required=p.requiredChargeMps??e.chargeMps;
  if(card.id==='L05'&&Number.isFinite(p.chargeMps)&&required>0){
    const pct=p.armed?100:Math.min(99,Math.floor(clamp(p.chargeMps/required)*100));
    const kmh=p.armed?Math.round(required*3.6):Math.min(Math.round(required*3.6)-1,Math.floor(Math.max(0,p.chargeMps*3.6)));
    return {active:false,state:p.armed?'ready':'charging',stateText:p.armed?
      '충전 완료 · 지정 출구 대기':`충전 ${kmh} / ${Math.round(required*3.6)} km/h`,progressKind:'charge',progressValue:pct};
  }
  if(card.id==='R03'&&Number.isInteger(p.steps)&&Number.isInteger(e.maxSteps)&&e.maxSteps>0){
    const n=clamp(p.steps,0,e.maxSteps);
    return {active:false,state:n===e.maxSteps?'grown':'growth',stateText:`클린 랩 ${n} / ${e.maxSteps}`,
      progressKind:'growth',progressValue:Math.round(100*n/e.maxSteps)};
  }
  return NO_STATE;
}
function cardData(id,row,receipt,tick,finished,sessionLap,authoritative,committed,mode,overrides,laps) {
  const card=cardFor(id,mode,overrides,laps), rarity=AG06_RARITIES[card?.tier];
  if(!card||!rarity)return null;
  let trigger=triggers[id]??lapTriggers[id]?.(lapWindows(laps))??null;
  if(mode){
    const effect=card.effects[0];
    if(id==='C06')trigger='해당 랩의 첫 정상 제동으로 '+(effect.belowKmh??100)+'km/h 미만이 된 뒤 실제로 재가속하면';
    if(id==='C09')trigger='실제 속도가 '+effect.belowKmh+'km/h 미만일 때';
    if(id==='L04')trigger='장착한 랩부터 매 랩 첫 '+(effect.durationTicks*DT)+'초';
    if(id==='L03'&&effect.holdPlace)trigger='현재 '+effect.holdPlace+'위 이내인 동안 · 되찾으면 다시 켜짐';
    if(id==='L09')trigger='장착 후 실제 주행 틱 기준 · '+(effect.boostTicks*DT)+'초 강화와 '+(effect.penaltyTicks*DT)+'초 불이익 반복';
  }
  return Object.freeze({
    id, name:row?.evolution?.evolved?row.evolution.name:card.name, tier:card.tier, tierLabel:rarity.label,
    description:row?.evolution?.evolved?row.evolution.reward:card.desc,
    ...(row?.evolution?{evolution:row.evolution}:{}),
    acquiredLap:receipt && (finished||receipt.tick===row?.acquiredTick) ? receipt.lap : null,
    trigger:row?.evolution?.evolved?null:trigger, iconUrl:knownIcon(id),
    ...(authoritative?{authoritative:true,...ag07AugmentStatus(card,row,{finished,committed})}
      :status(card,row,tick,finished,sessionLap)),
  });
}
export {cardData as ag06CardData}; // 온라인: 서버가 보낸 같은 모양의 상태로 같은 카드를 그린다
const signature=cards=>cards.map(c=>[c.id,c.acquiredLap,c.state,c.progressKind,c.progressValue,c.stateText,c.remainingSeconds,c.evolution?.evolvedTick,progressText(c.evolution)].join(':')).join('|');

/** Returns only the requested live player's held cards, in acquisition order.
 * Same tick snapshot is shared across HUD/menu. Closed results may explicitly
 * request archived IDs, but never reuse active status. No fake/candidate cards.
 */
export function readAG06Owned({drive,includeFinished=false,authoritative=false}={}) {
  const race=drive?.race, carId=drive?.carId, owner=race?.byId?.[carId];
  if(!owner?.isPlayer||!Number.isSafeInteger(race.tick)||(!includeFinished&&owner.finished))return EMPTY;
  const history=receipts.get(race), revision=history?.version??0;
  let snapshots=seen.get(race);
  if(!snapshots){snapshots=[null,null];seen.set(race,snapshots);}
  const i=authoritative?1:0, old=snapshots[i];
  if(old&&old.carId===carId&&old.tick===race.tick&&old.revision===revision&&old.finished===owner.finished)
    return old.cards;
  const view=augmentationView(race,carId), picked=new Set(), cards=[];
  const feedback=authoritative?augmentFeedbackView(race,carId):null;
  const rows=owner.finished?view.finishedIds.map(id=>({id})):view.cards;
  for(const row of rows){
    const id=row.id;
    if(picked.has(id)||cards.length>=4)continue;
    const info=cardData(id,row,history?.byId.get(id),race.tick,owner.finished,owner.session?.lap,authoritative,feedback?feedback.states.find(c=>c.id===id)??null:undefined,race.legendaryTrial,race.legendaryOverrides,race.laps);
    if(info){cards.push(info);picked.add(id);}
  }
  const sig=signature(cards);
  const result=!cards.length?EMPTY:old?.carId===carId&&old.key===sig?old.cards:Object.freeze(cards);
  snapshots[i]={carId,tick:race.tick,revision,finished:owner.finished,key:sig,cards:result};
  return result;
}
// Exported function property lets the 3D entry safely detect an old cached HUD.
Object.defineProperty(readAG06Owned,'legendaryRetestVersion',{value:1});
const make=(doc,tag,className='',text)=>{
  const n=doc.createElement(tag); if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;
};
const set=(n,s)=>{if(n.textContent!==s)n.textContent=s;};
const show=(n,b)=>{if(n.hidden===b)n.hidden=!b;};
const data=(n,k,v)=>{if(v==null){if(n.dataset[k]!==undefined)delete n.dataset[k];}else if(n.dataset[k]!==v)n.dataset[k]=v;};

export function makeAG06OwnedIcon(doc,card) {
  const img=make(doc,'img','ag06-owned-icon');
  img.alt=''; img.decoding='async'; img.draggable=false;
  const icon=knownIcon(card?.id);
  if(icon)img.src=icon;
  return img;
}
function badge(doc,card,as='span') {
  const n=make(doc,as,'ag06-owned-badge');
  data(n,'tier',card.tier);
  const icon=makeAG06OwnedIcon(doc,card);
  const rank=make(doc,'span','ag06-owned-cuts');
  rank.setAttribute('aria-hidden','true');
  for(let j=0;j<AG06_RARITIES[card.tier].cuts;j++)rank.append(make(doc,'i'));
  n.append(icon,rank);
  return n;
}
function progress(doc,host) {
  const root=make(doc,'span','ag06-owned-progress');
  const fill=make(doc,'span','ag06-owned-fill');
  root.append(fill); host.append(root);
  return {root,fill};
}
function paintProgress(item,card,aria=false) {
  data(item.host,'state',card.state);
  data(item.root,'kind',card.progressKind);
  show(item.root,card.progressValue!==null);
  if(aria&&card.authoritative&&item.status!==card.stateText){
    item.status=card.stateText;
    if(item.status)item.root.setAttribute('aria-valuetext',item.status);
    else item.root.removeAttribute('aria-valuetext');
  }
  if(card.progressValue!==null&&item.value!==card.progressValue){
    item.value=card.progressValue;
    item.fill.style.transform=`scaleX(${card.progressValue/100})`;
    if(aria)item.root.setAttribute('aria-valuenow',String(card.progressValue));
  }
}
export function createAG06OwnedHud(host) {
  const doc=host.ownerDocument, root=make(doc,'ol','ag06-owned-cards');
  root.setAttribute('aria-label','현재 경기 보유 증강');root.setAttribute('role','list');
  root.hidden=true;host.append(root);
  const slots=Array(4);let prior=null;
  return {
    update(cards=EMPTY) {
      if(prior===cards)return;
      prior=cards;show(root,Boolean(cards.length));
      for(let i=0;i<4;i++){
        const card=cards[i];let item=slots[i];
        if(!card){if(item){item.host.remove();slots[i]=null;}continue;}
        if(!item||item.id!==card.id||item.authoritative!==!!card.authoritative){
          const n=badge(doc,card,'li'), prog=progress(doc,n);
          let seconds=null;
          if(card.authoritative){
            const signal=make(doc,'span','ag07-owned-signal');
            signal.setAttribute('aria-hidden','true');prog.root.setAttribute('aria-hidden','true');
            n.append(signal);
            seconds=make(doc,'span','ag07-owned-seconds');
            seconds.setAttribute('aria-hidden','true');seconds.hidden=true;n.append(seconds);
          }
          let evoMark=null,evoFill=null;
          if(card.evolution?.available){
            const track=make(doc,'span','ag07-evo-rail');track.setAttribute('aria-hidden','true');
            evoFill=make(doc,'i','');track.append(evoFill);
            evoMark=make(doc,'span','ag07-evo-mark','◆');evoMark.setAttribute('aria-hidden','true');evoMark.hidden=true;
            n.append(track,evoMark);
          }
          n.dataset.cardId=card.id;n.classList.add('ag06-owned-enter');
          if(item)item.host.replaceWith(n);else root.append(n);
          item=slots[i]={id:card.id,authoritative:!!card.authoritative,host:n,...prog,seconds,evoMark,evoFill,evoPct:null,value:null,label:null};
        }
        data(item.host,'ag07Effect',card.authoritative?'committed':null);
        if(item.seconds){
          const mark=card.stackLabel??(card.remainingSeconds>0?card.remainingSeconds+'초':null);
          show(item.seconds,Boolean(mark));if(mark)set(item.seconds,mark);
        }
        const e=card.evolution;
        if(e?.available&&item.evoMark){
          show(item.evoMark,e.evolved);data(item.host,'evolution',e.evolved?'complete':'tracking');
          const pct=Math.min(100,Math.max(0,Math.floor(100*e.current/e.required)));
          if(pct!==item.evoPct){item.evoPct=pct;item.evoFill.style.transform='scaleY('+pct/100+')';}
        }
        if(card.comboLabels){
          if(!item.link){item.link=make(doc,'span','ag07-combo-link','∞');item.link.setAttribute('aria-hidden','true');item.host.append(item.link);}
          data(item.link,'active',card.comboActive?'yes':'no');
        }else if(item.link){item.link.remove();item.link=null;}
        const label=[card.name,card.tierLabel,card.stateText,evolutionLabel(e),card.comboLabels?'시너지 · '+card.comboLabels:''].filter(Boolean).join(' · ');
        if(item.label!==label){
          item.label=label;item.host.setAttribute('aria-label',label);
          if(item.host.title!==label)item.host.title=label;
        }
        paintProgress(item,card);
      }
    },
    dispose(){root.remove();slots.fill(null);prior=null;},
  };
}
function detailRow(doc,card) {
  const host=make(doc,'li','ag06-owned-full-card');
  data(host,'tier',card.tier);data(host,'cardId',card.id);
  const header=make(doc,'div','ag06-owned-detail-head'), mark=badge(doc,card);
  const labels=make(doc,'div','ag06-owned-card-name');
  const tier=make(doc,'div','ag06-owned-tier-label',card.tierLabel);
  const title=make(doc,'h3','',card.name);
  const stamp=make(doc,'span','ag06-owned-lap');
  labels.append(tier,title);header.append(mark,labels,stamp);
  const desc=make(doc,'p','ag06-owned-description',card.description);
  const condition=make(doc,'p','ag06-owned-trigger',card.trigger??'');
  const condLead=make(doc,'b','','발동 조건');
  if(card.trigger){condition.prepend(condLead);}
  else condition.hidden=true;
  const live=make(doc,'p','ag06-owned-state');
  const prog=progress(doc,host);
  prog.root.setAttribute('role','progressbar');
  prog.root.setAttribute('aria-valuemin','0');prog.root.setAttribute('aria-valuemax','100');
  host.prepend(header,desc,condition,live);
  const evo=card.evolution?make(doc,'p','ag07-evo-detail'):null;
  if(evo)host.append(evo);
  return {id:card.id,host,stamp,live,title,desc,condition,evo,...prog,value:null};
}

export function createAG06OwnedDetails(container) {
  const doc=container.ownerDocument, root=make(doc,'ol','ag06-owned-details');
  const empty=make(doc,'p','ag06-owned-empty','이번 경기에서 장착한 증강이 없어요.');
  root.hidden=true;root.setAttribute('role','list');container.append(empty,root);
  const slots=Array(4);let prior=null;
  return {
    update(cards=EMPTY) {
      if(prior===cards)return;
      prior=cards;show(empty,!cards.length);show(root,Boolean(cards.length));
      for(let i=0;i<4;i++){
        const card=cards[i];let item=slots[i];
        if(!card){if(item){item.host.remove();slots[i]=null;}continue;}
        if(!item||item.id!==card.id){
          const next=detailRow(doc,card);
          if(item)item.host.replaceWith(next.host);else root.append(next.host);
          item=slots[i]=next;
        }
        set(item.stamp,card.acquiredLap!==null?`${card.acquiredLap}랩 획득`:'');
        show(item.stamp,card.acquiredLap!==null);
        set(item.title,card.name);set(item.desc,card.description);
        show(item.condition,Boolean(card.trigger));
        if(item.evo){set(item.evo,evolutionDetails(card.evolution));data(item.host,'evolution',card.evolution?.evolved?'complete':null);}
        set(item.live,card.stateText??'');
        show(item.live,Boolean(card.stateText));
        if(card.progressKind&&item.kind!==card.progressKind){
          item.kind=card.progressKind;
          item.root.setAttribute('aria-label',item.kind==='timer'?'남은 발동 시간':item.kind==='charge'?'충전량':item.kind==='stack'?'다음 중첩까지의 진행도':'성장 진행');
        }
        paintProgress(item,card,true);
      }
    },
    dispose(){root.remove();empty.remove();slots.fill(null);prior=null;},
  };
}
