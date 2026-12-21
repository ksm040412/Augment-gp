// AG07 isolated tire trial. Presentation reads the four-wheel compound model;
// opening / re-rendering a menu never equips, repairs or advances a tire.
import {tireView,tireSpec} from '../sim/tires.js';

const TYPES=Object.freeze({
  soft:['S','소프트','초반 공격 · 후반 그립 감소'],
  medium:['M','미디엄','균형형 · 후반 잔량 관리'],
  hard:['H','하드','후반 유지 · 성능 변화 작음'],
});
const number=v=>Math.abs(v).toFixed(1).replace(/\.0$/,'');
const sign=v=>`${v<0?'−':v>0?'+':''}${number(v)}%`;
// Never label a positive sliver as exhausted. The simulator alone clamps at 100 wear.
const balance=(v,digits=0)=>v>0&&Number(v.toFixed(digits))===0
  ? '<'+(10**(-digits)).toFixed(digits)+'%' : v.toFixed(digits)+'%';
const condition=v=>v===0?'최대 마모':v<=20?'심각':v<=45?'주의':'양호'; // presentation only; no performance steps at these values.
const tag=(name,cls,txt)=>{
  const n=document.createElement(name);
  if(cls)n.className=cls;
  if(txt!=null)n.textContent=txt;
  return n;
};
const text=(n,v)=>{if(n.textContent!==v)n.textContent=v;};

// Original vector: slick barrel, stamped sidewall stripe, bead and ten-spoke
// center lock wheel. Shared geometry; ink and visible letter identify each set.
function wheel(){
  const svg=tag('template');svg.innerHTML='<svg></svg>';
  const ns=svg.content.firstElementChild.namespaceURI;
  const shape=(kind,attrs)=>{
    const n=document.createElementNS(ns,kind);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    return n;
  };
  const n=shape('svg',{viewBox:'0 0 118 86','aria-hidden':'true',focusable:'false',class:'tire-wheel'});
  n.append(shape('ellipse',{cx:57,cy:77,rx:45,ry:5,fill:'#05090c',opacity:.65}));
  n.append(shape('path',{d:'M39 14C54 3 78 2 91 11C107 22 108 53 92 68C80 81 61 83 45 75C25 67 21 34 39 14Z',fill:'#222c33',stroke:'#65757c','stroke-width':1.3}));
  for(const d of ['M71 7Q94 19 94 40','M77 7Q99 22 98 40','M85 10Q102 22 101 38']){
    n.append(shape('path',{d,fill:'none',stroke:'#435158','stroke-width':1.6}));
  }
  const face=shape('g',{transform:'translate(53 45) rotate(19) scale(.86 1)'});
  face.append(shape('circle',{r:34,fill:'#10181e',stroke:'#59676e','stroke-width':1.3}));
  face.append(shape('circle',{r:28.8,fill:'none',stroke:'var(--tire-ink)','stroke-width':2.7}));
  face.append(shape('circle',{r:19,fill:'#10191f',stroke:'#657784','stroke-width':2.8}));
  for(let i=0;i<10;i++)face.append(shape('path',{d:'M-1.8 -4L-2.8 -16.6L.8 -17.6L1.3 -4Z',transform:'rotate('+i*36+')',fill:'#a8b8bd'}));
  face.append(shape('circle',{r:5.6,fill:'#50606b',stroke:'#c5d0d5','stroke-width':1}),shape('circle',{r:2.6,fill:'#14222a'}));n.append(face);return n;
}
function loadStyles(){
  const link=tag('link');link.rel='stylesheet';link.href=new URL('../../css/ag07-tires.css?v=2',import.meta.url).href;
  return new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=()=>reject(new Error('타이어 화면 스타일을 열지 못했습니다.'));document.head.append(link);});
}

export async function mountTireUI(root,{race,playerId,profile='balanced',onConfirm,afterConfirm=()=>{}}){
  await loadStyles();
  const dlg=tag('dialog','tire-choice');dlg.id='ag07-tire-picker';
  dlg.setAttribute('aria-labelledby','tire-choice-title');dlg.setAttribute('aria-describedby','tire-choice-note');dlg.dataset.scroll='';
  const eyebrow=tag('p','tire-kicker', 'AG07  /  RACE STRATEGY');
  const title=tag('h2',null,'출발 타이어 선택');title.id='tire-choice-title';
  const note=tag('p','tire-intro','10랩 동안 교체 없이 달립니다. 수치는 새 타이어 → 최대 마모 때의 성능입니다.');note.id='tire-choice-note';
  const field=tag('fieldset','tire-cards');field.append(tag('legend','sr-only','타이어 종류'));
  let picked=null,consumed=false;
  const confirm=tag('button','tire-lock','타이어 확정');confirm.type='button';confirm.disabled=true;
  const feedback=tag('span','tire-pick-status','한 세트를 선택하세요.');feedback.setAttribute('role','status');
  for(const [id,[code,label,strategy]] of Object.entries(TYPES)){
    const spec=tireSpec(id,profile),card=tag('label','tire-option');card.dataset.compound=id;
    const radio=tag('input');radio.type='radio';radio.name='ag07-start-compound';radio.value=id;
    const head=tag('span','tire-option-head');
    head.append(tag('b',null,code),tag('span',null,id.toUpperCase()));
    const name=tag('strong','tire-name',label);
    const metrics=tag('span','tire-stats');
    for(const [key,val] of [['그립',sign(spec.freshGrip)+' → '+sign(spec.wornGrip)],['제동',sign(spec.freshBrake)+' → '+sign(spec.wornBrake)],
      ['기본 마모',number(spec.wearPerLap)+'%p/랩']]){
      const row=tag('span');row.append(tag('span',null,key),tag('b',null,val));metrics.append(row);
    }
    card.append(radio,head,wheel(),name,tag('span','tire-strategy',strategy),metrics);
    field.append(card);
    radio.addEventListener('change',()=>{
      if(!radio.checked||consumed)return;
      picked=id;confirm.disabled=false;text(feedback,label+' 선택');
      for(const c of field.querySelectorAll('label'))c.dataset.chosen=String(c===card);
    });
  }
  const foot=tag('footer','tire-foot');foot.append(feedback,confirm);
  dlg.append(eyebrow,title,note,field,foot);
  root.append(dlg);
  // Modal accepts its own Tab, arrow and Space defaults, but must not issue
  // game commands or leak a held key through the transition to the grid.
  for(const type of ['keydown','keyup'])dlg.addEventListener(type,e=>{
    if(e.repeat&&(e.code==='Enter'||e.code==='Space'))e.preventDefault();
    e.stopPropagation();
  });
  dlg.addEventListener('cancel',e=>e.preventDefault());
  confirm.addEventListener('click',()=>{
    if(consumed||!picked||!dlg.open)return;
    if(!onConfirm(picked)){text(feedback,'장착하지 못했습니다. 현재 선택을 확인해 주세요.');return;}
    consumed=true;dlg.close();afterConfirm();
  });

  // Occupy the unused leading area of the existing top-right LAP line. This
  // never adds another floating panel, changes the mirror, or steals touches.
  const badge=tag('span','tire-badge');badge.hidden=true;
  const disc=tag('b','tire-small-wheel'),remaining=tag('span'),state=tag('i');
  badge.append(disc,remaining,state);badge.setAttribute('role','img');
  const detail=tag('section','tire-detail'),heading=tag('h3',null,'장착 타이어'),data=tag('p'),performance=tag('p');
  detail.append(heading,data,performance,tag('p','tire-max-note','잔여 0%는 최대 마모입니다. 계속 주행할 수 있고, 타이어로 인한 추가 성능 하락은 없습니다.'));
  let checkedTick=-Infinity,labelKey='';
  function syncPause(){
    const v=tireView(race,playerId);if(!v)return;
    const parent=root.querySelector('.ag06-menu-page-home');
    if(parent&&!detail.isConnected)parent.append(detail);
    text(data,`${TYPES[v.compound][1]} · 잔여 ${balance(v.remaining,1)} · ${condition(v.remaining)}`);
    text(performance,`현재 타이어 보정: 그립 ${sign(v.gripPct)} · 제동 ${sign(v.brakePct)} (증강·차체 파손 별도)`);
  }
  function update(live){
    if(!badge.isConnected)root.querySelector('.ag06-lapline')?.prepend(badge);
    if(!live){badge.hidden=true;checkedTick=-Infinity;return;}
    // The display rounds to whole percentages; read at most five times per
    // simulation second. Full precision is retained for pause and results.
    if(race.tick>=checkedTick&&race.tick-checkedTick<12)return;
    checkedTick=race.tick;
    const v=tireView(race,playerId);
    if(!v){badge.hidden=true;return;}
    badge.hidden=false;
    const pct=balance(v.remaining),cond=condition(v.remaining);
    const key=v.compound+'/'+pct+'/'+cond;if(labelKey===key)return;labelKey=key;
    const [code,name]=TYPES[v.compound];badge.dataset.compound=v.compound;
    text(disc,code);text(remaining,pct);text(state,cond==='최대 마모'?'최대 마모':cond==='심각'?'!':cond==='주의'?'△':'');
    badge.dataset.condition=cond;
    const desc=name+' 타이어 잔여 '+pct+', '+cond;
    badge.setAttribute('aria-label',desc);badge.title=desc;
  }
  return {
    showing:()=>dlg.open,
    openPicker(){if(!consumed&&!dlg.open){dlg.showModal();dlg.querySelector('input:checked, input').focus({preventScroll:true});}},
    update,syncPause,
    resultLabel(id){const v=tireView(race,id);return v?`${TYPES[v.compound][1]} · 잔여 ${balance(v.remaining,1)}${v.remaining===0?' · 최대 마모':''}`:null;},
  };
}
