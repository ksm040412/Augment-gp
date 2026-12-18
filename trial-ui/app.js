import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { buildTrack } from '../js/sim/track.js';
import {
  SCENARIOS,DEFAULT_SCENARIO, makeSelectionTrial,selectionTrialView,previewTrialCard,
  rerollTrialCard,confirmTrialCard,continueTrial,
} from './flow.js';
import { art } from './art.js';

const el=id=>document.getElementById(id);
const two=n=>String(n).padStart(2,'0');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const rarity={
  common:{name:'일반',marks:1,tint:'#fff',light:'#e0eaf5'},
  rare:{name:'희귀',marks:2,tint:'#499bff',light:'#a3cfff'},
  legendary:{name:'전설',marks:3,tint:'#ffb832',light:'#ffdc93'},
};
// Presentation-only partitions of canonical card descriptions; mechanics remain in the catalog.
const split={
  C01:['상시 적용',0],C02:['출발 신호 뒤 첫 랩','최대 6초 가속 +40%'],
  C03:['최고속도 −1%','그립 +6%'],C04:['상시 적용',0],C05:['잔디 추가 감속 −50%','복귀 후 2초 가속 +8%'],
  C07:['그립 −2%','가속 +7%'],R01:['정상 추월 확정 후','3초 가속 +25%'],
  R02:['선두와 순위 한 칸당','최고속도 +1% · 최대 +7%'],R03:['이탈 없는 완주 랩마다','최고속도 +2% · 최대 +4%'],
  R04:['8·9·10랩 최고속도 +3~9%','가속 +5~15%'],R06:['같은 랩 바로 뒤 10m 이내','제동 +12% · 그립 +8%'],
  L01:['그립 −5%','최고속도 +15%'],L02:['같은 랩 바로 앞 20m 이내','가속 +15% · 속도 +10%'],
  L03:['출발 전 최초 8위 전용','3위 배치 · 리롤 전부 사용'],
  L05:['제동 120km/h 충전 · 4초','가속 +35% · 속도 +15%'],L06:['8랩까지 가속 5~15% 감소','9·10랩 가속 +35% 외 2종'],
  L07:['벽 접촉·이탈 랩 가속 −10%','정상 가속 +12% 외 3종'],
};
const reason={'reroll-pool-exhausted':'교체 후보 없음','reroll-budget-exhausted':'횟수 소진'};
const turn='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4v6h6 M21 20v-6h-6 M4 9a8.5 8.5 0 0 1 15.8-1 M20 15a8.5 8.5 0 0 1-15.8 1"/></svg>';
const tick='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7"/></svg>';
let track,flow,busy=false,cooldownUntil=0,mode=null,returnFocus=null,pointerHandoff=null;
const isPointerActivation=e=>Boolean(e&&(e.detail>0||e.pointerType));
function protectPointerHandoff(event){
  if(isPointerActivation(event))pointerHandoff={x:event.clientX,y:event.clientY,until:performance.now()+210};
}
function repeatsHandoff(event){
  return Boolean(pointerHandoff&&isPointerActivation(event)&&performance.now()<pointerHandoff.until
    && Math.hypot(event.clientX-pointerHandoff.x,event.clientY-pointerHandoff.y)<=24);
}
function say(text){el('notice').textContent=text;}
function markState(v){
  el('app').dataset.trialPhase=v.phase;
  el('app').dataset.scenario=flow.scenario;
  el('app').dataset.offer=v.offer?.id??'';
}
const badge=(id,ghost=false)=>{
 const c=TRIAL_AUGMENTS[id];
 return '<span class="slt '+(ghost?'ghost':'')+'" title="'+c.name+'"><img class="f" src="'+art['hud:'+c.tier]+'" alt=""><img class="g" src="'+art[id]+'" alt="'+c.name+'"></span>';
};
function openBox(next,body){
  mode=next;returnFocus=document.activeElement;el('dialog').innerHTML=body;
  el('app').inert=true;el('overlay').hidden=false;el('dialog').scrollTop=0;
  el('dialog').querySelector('button')?.focus({preventScroll:true});
}
function closeBox(restore=true){
  mode=null;el('app').inert=false;el('overlay').hidden=true;
  if(restore&&returnFocus?.isConnected&&!returnFocus.disabled)returnFocus.focus({preventScroll:true});
  returnFocus=null;
}
function applyTier(tier){
  const t=rarity[tier];
  document.documentElement.dataset.tier=tier;
  document.documentElement.style.setProperty('--tier',t.tint);
  document.documentElement.style.setProperty('--lite',t.light);
  el('tier').innerHTML='<span class="slashes" aria-hidden="true">'+'<i></i>'.repeat(t.marks)+'</span><span>'+t.name+'</span>';
}
function paintCard(index,animation){
  const card=el('choices').children[index].querySelector('.card'),v=selectionTrialView(flow),id=v.offer.candidates[index],c=TRIAL_AUGMENTS[id],b=split[id];
  card.dataset.cardId=id;
  card.setAttribute('aria-label',c.name+' · '+rarity[c.tier].name+' · '+c.desc);
  card.innerHTML='<img alt="" class="frame" src="'+art['frames:'+c.tier]+'"><span class="num">'+two(index+1)+'</span><span class="badge">'+tick+'</span><img alt="" class="pic" src="'+art[id]+'"><span class="category">'+c.tags.join(' · ')+'</span><span class="cardtitle">'+c.name+'</span><span class="effect"><span>'+b[0]+'</span><strong>'+(b[1]||c.desc)+'</strong></span>'+(animation==='entry'&&c.tier==='legendary'?'<span class="legendary-shine" aria-hidden="true"></span>':'');
  if(animation&&!reduce.matches){
    card.classList.remove('cycle','card-entry');
    void card.offsetWidth;
    card.style.setProperty('--entry-delay',(animation==='entry'?index*42:0)+'ms');
    card.classList.add(animation==='entry'?'card-entry':'cycle');
  }
}
function refresh(){
  const v=selectionTrialView(flow),id=v.selected===null?null:v.offer?.candidates[v.selected],pc=id?TRIAL_AUGMENTS[id]:null;
  markState(v);
  el('remaining').innerHTML=v.remainingRerolls+'<small> / 4</small>';
  el('steps').innerHTML='<i class="on"></i>'.repeat(v.remainingRerolls)+'<i></i>'.repeat(4-v.remainingRerolls);
  Array.from(el('choices').querySelectorAll('.choice')).forEach((row,i)=>{
    const card=row.querySelector('.card'),roll=row.querySelector('.roll'),lock=v.offer?.rerollLocks[i];
    card.setAttribute('aria-pressed',String(i===v.selected));
    card.disabled=busy||v.phase!=='choosing';
    roll.disabled=!!lock||busy||v.phase!=='choosing';
    const msg=reason[lock]??'리롤',name=TRIAL_AUGMENTS[v.offer?.candidates[i]??card.dataset.cardId]?.name??'카드';
    roll.querySelector('.roll-label').textContent=msg;
    roll.setAttribute('aria-label',(i+1)+'번 '+name+' · '+msg);
    roll.title=msg;
  });
  el('slots').innerHTML=Array.from({length:4},(_,i)=>v.owned[i]?badge(v.owned[i]):i===v.owned.length&&id?badge(id,true):'<span class="slt vacant '+(i===v.owned.length?'next':'')+'">'+(i===v.owned.length?'＋':two(i+1))+'</span>').join('');
  el('preview').innerHTML=pc?'<strong>'+pc.name+' <small>미리보기</small></strong><span>확정하면 '+(v.owned.length+1)+'번 슬롯에 들어가요.</span>':
    v.phase==='complete'?'<strong>장착 슬롯 4개 완성</strong><span>예시를 다시 골라 볼 수 있어요.</span>':
    v.phase==='confirmed'?'<strong>선택 기록에 장착 완료</strong><span>실제 경기에는 적용되지 않아요.</span>':
    '<strong>카드 한 장을 선택하세요</strong><span>리롤은 누른 카드만 바꿔요.</span>';
  el('detail').disabled=!id||busy;
  el('confirm').disabled=!id||busy;
}
function renderOffer(){
  const v=selectionTrialView(flow),o=v.offer;
  if(!o){
    el('choices').replaceChildren();
    if(v.phase==='error')el('choices').innerHTML='<p class="load-error">유효한 후보를 열 수 없어요. 다른 예시로 시작해 보세요.</p>';
    refresh();return;
  }
  applyTier(o.tier);
  el('lap').innerHTML=two(o.lap)+'<small> / 10</small>';
  el('which').innerHTML=two(v.owned.length+1)+'<small> / 04</small>';
  el('line2').innerHTML=o.lap===1?'<b>출발 전 · 8위</b><i></i>앞차 간격 — · 예시':'<b>현재 5위</b><i></i>앞차 +0.8초 · 예시';
  el('choices').innerHTML=o.candidates.map((_,i)=>'<div class="choice"><button type="button" class="card" data-action="preview" data-index="'+i+'"></button><button type="button" class="action roll" data-action="reroll" data-index="'+i+'">'+turn+'<span class="roll-label">리롤</span></button></div>').join('');
  o.candidates.forEach((_,i)=>paintCard(i,'entry')); refresh();
}
function begin(k){
  closeBox(false);busy=false;cooldownUntil=0;flow=makeSelectionTrial(track,k);renderOffer();
}
function pick(i){
  if(busy||mode)return;
  const changed=previewTrialCard(flow,i);
  if(changed!==flow){flow=changed;refresh();}
}
function reroll(i,event){
  // Keep the touch/mouse debounce; native keyboard and assistive clicks already have a key lifecycle.
  const pointer=isPointerActivation(event);
  if(busy||mode||(pointer&&performance.now()<cooldownUntil))return;
  const r=rerollTrialCard(flow,i);
  if(!r.ok){say(reason[r.error]??'지금은 교체할 수 없어요.');return;}
  cooldownUntil=performance.now()+175;flow=r.flow;
  paintCard(i,'reroll');refresh();
  say((i+1)+'번 후보가 '+TRIAL_AUGMENTS[r.replaced.to].name+'으로 바뀌었어요.');
}
function details(event){
  const v=selectionTrialView(flow),id=v.selected===null?null:v.offer?.candidates[v.selected];if(!id||busy||mode||repeatsHandoff(event))return;
  const c=TRIAL_AUGMENTS[id];
  openBox('detail','<div class="label">'+rarity[c.tier].name+' · '+c.tags.join(' · ')+'</div><div class="head">'+badge(id)+'<h2 id="dialogTitle">'+c.name+'</h2></div><p>'+c.desc+'</p><h3>현재 장착</h3><p>'+(v.owned.map(i=>TRIAL_AUGMENTS[i].name).join(' · ')||'아직 장착한 카드가 없어요.')+'</p><p class="subtle">실제 주행 효과는 이 체험에서 실행하지 않아요.</p><div class="end"><button class="detail" data-command="close">카드로 돌아가기</button></div>');
  protectPointerHandoff(event);
}
function examples(event){
  if(!track||busy||mode||repeatsHandoff(event))return;
  openBox('examples','<div class="label">독립 시험</div><h2 id="dialogTitle">선택 예시</h2><p>실제 후보 추첨과 리롤을 쓰는 체험입니다. 예시를 바꾸면 이번 선택 기록은 초기화됩니다.</p><div class="scenario-list">'+SCENARIOS.map(s=>'<button type="button" class="detail scenario-button" data-command="scenario" data-scenario="'+s.key+'">'+s.name+'<small>'+s.hint+'</small></button>').join('')+'</div><div class="end"><button type="button" class="detail" data-command="close">카드로 돌아가기</button></div>');
  protectPointerHandoff(event);
}
async function fly(id,from,to){
  if(reduce.matches||!from||!to||typeof Element.prototype.animate!=='function')return;
  const src=from.getBoundingClientRect(),dst=to.getBoundingClientRect(),n=document.createElement('span'),side=Math.max(30,Math.min(52,src.width*.37));
  n.className='fly-token';n.setAttribute('aria-hidden','true');n.innerHTML='<img alt="" style="width:100%" src="'+art[id]+'">';
  Object.assign(n.style,{left:src.x+(src.width-side)/2+'px',top:src.y+(src.height-side)/2+'px',width:side+'px',height:side+'px'});
  document.body.append(n);
  let animation;
  try{
    animation=n.animate([{transform:'translate(0,0)',opacity:1},{transform:'translate('+((dst.x+dst.width/2)-(src.x+src.width/2))+'px,'+((dst.y+dst.height/2)-(src.y+src.height/2))+'px) scale(.68)',opacity:.35}],{duration:185,easing:'ease-out'});
    // The modal must not depend on WAAPI's finished promise (it can stall on WebKit).
    await new Promise(resolve=>setTimeout(resolve,190));
  }catch{}finally{animation?.cancel();n.remove();}
}
async function equip(event){
  if(busy||mode||repeatsHandoff(event))return;
  const v=selectionTrialView(flow),r=confirmTrialCard(flow);
  if(!r.ok)return;
  busy=true;
  const from=el('choices').children[v.selected]?.querySelector('.card'),to=el('slots').children[v.owned.length];
  const moving=fly(r.receipt.cardId,from,to);
  flow=r.flow;refresh();
  await moving;
  busy=false;refresh();
  const after=selectionTrialView(flow),name=TRIAL_AUGMENTS[r.receipt.cardId].name,last=after.nextLap===null;
  const rule=r.receipt.gridPlan?'<p class="subtle">3위 배치 계획을 기록했어요. 이 체험은 실제 그리드를 이동시키지 않습니다.</p>':'';
  openBox('confirmed','<div class="label">선택 기록 · 독립 시험</div><h2 id="dialogTitle">'+(last?'장착 슬롯 4개 완성':name+' 장착 완료')+'</h2><div style="margin-top:14px">'+after.owned.map((id,i)=>'<div class="row">'+badge(id)+'<b>'+TRIAL_AUGMENTS[id].name+'</b><span>'+(2*i+1)+'랩</span></div>').join('')+'</div>'+rule+'<p class="subtle">남은 리롤 '+after.remainingRerolls+'회 · 실제 경기에는 지급되지 않아요.</p><div class="end">'+(last?'<button type="button" class="confirm" data-command="examples">다른 예시</button>':'<button type="button" class="confirm" data-command="continue">'+after.nextLap+'랩 선택으로</button>')+'</div>');
  // A rapid second touch may land on a different control now occupying this point.
  protectPointerHandoff(event);
}
el('examples').addEventListener('click',examples);
el('detail').addEventListener('click',details);
el('confirm').addEventListener('click',equip);
el('choices').addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');if(!button||button.disabled||repeatsHandoff(event))return;
  const index=Number(button.dataset.index);
  if(button.dataset.action==='preview')pick(index);else if(button.dataset.action==='reroll')reroll(index,event);
});
el('overlay').addEventListener('click',event=>{
  if(repeatsHandoff(event))return;
  if(event.target===el('overlay')&&mode!=='confirmed'){closeBox();protectPointerHandoff(event);return;}
  const {command,scenario}=event.target.closest('button[data-command]')?.dataset??{};
  if(command==='close'){closeBox();protectPointerHandoff(event);}
  if(command==='scenario'){begin(scenario);protectPointerHandoff(event);}
  if(command==='continue'&&mode==='confirmed'){closeBox(false);flow=continueTrial(flow);renderOffer();el('choices').querySelector('button')?.focus({preventScroll:true});protectPointerHandoff(event);}
  if(command==='examples'&&mode==='confirmed'){closeBox(false);flow=continueTrial(flow);renderOffer();examples(event);}
});
// An ordinary first activation remains native. Suppress the repeat default in
// capture before it can click a newly focused button after an offer or modal changes.
const activationKey=e=>e.key==='Enter'?'Enter':e.key===' '||e.key==='Spacebar'?'Space':null;
const activationButton=e=>{
  const b=e.target.closest?.('button');
  return b&&(el('app').contains(b)||el('dialog').contains(b))?b:null;
};
const heldActivation=new Map();
document.addEventListener('keydown',e=>{
  const key=activationKey(e);
  if(!key||e.ctrlKey||e.metaKey||e.altKey)return;
  const button=activationButton(e);
  if(e.repeat||heldActivation.has(key)){
    if(button||heldActivation.has(key)){
      e.preventDefault();
      if(!heldActivation.has(key))heldActivation.set(key,null);
    }
  }else if(button&&!button.disabled)heldActivation.set(key,button);
},true);
document.addEventListener('keyup',e=>{
  const key=activationKey(e);
  if(!heldActivation.has(key))return;
  const origin=heldActivation.get(key);
  heldActivation.delete(key);
  // Space normally activates on release, so only the originating control can receive it.
  if(key==='Space'&&(!origin||origin.disabled||origin!==activationButton(e)))e.preventDefault();
},true);
window.addEventListener('blur',()=>heldActivation.clear());

document.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
  if(mode){
    if(e.key==='Escape'&&mode!=='confirmed'){closeBox();return;}
    if(e.key==='Tab'){
      const b=Array.from(el('dialog').querySelectorAll('button:not(:disabled)')),first=b[0],last=b.at(-1);
      if((!e.shiftKey&&document.activeElement===last)||(e.shiftKey&&document.activeElement===first)){
        e.preventDefault();(e.shiftKey?last:first)?.focus();
      }
    }
    return;
  }
  if(flow&&['1','2','3'].includes(e.key)){e.preventDefault();pick(Number(e.key)-1);}
});
el('examples').disabled=true;
try{
  const response=await fetch(new URL('../data/tracks.json',import.meta.url));
  if(!response.ok)throw new Error('Course data unavailable');
  track=buildTrack((await response.json()).tracks['harbor-ring']);
  begin(new URL(location.href).searchParams.get('example')??DEFAULT_SCENARIO);
  el('examples').disabled=false;
}catch{
  el('choices').innerHTML='<p class="load-error">하버 링 데이터를 불러오지 못했어요. 시험 페이지를 새로 고침해 주세요.</p>';
}
