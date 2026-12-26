// Read-only presentation for the opt-in race. Engine values, not a second recipe book.
import { trialCard } from '../sim/augment-catalog.js';
import {synergyGlyph} from './ag07-synergy-icons.js';
export {synergyIconUrl,synergyGlyph,syncComboStrip} from './ag07-synergy-icons.js';
const KIND=Object.freeze({family:'계열',special:'특수',ultimate:'궁극'});
const order={ultimate:0,special:1,family:2};
const priority=(a,b)=>(order[a.type]??9)-(order[b.type]??9);
// Resolve labels only AFTER receiving IDs filtered by the race's recipe view;
// this presentation lookup never supplies ingredients or enables a recipe.
const nameOf=id=>(trialCard(id)??trialCard(id,'candidate'))?.name??id;
const names=ids=>ids.map(nameOf).join(' · ');
const list=v=>Array.isArray(v)?v:[];
// 규칙 2의 계열은 1단계(2장)와 완성(3장)으로 나뉜다. 단계가 없는 항목(특수·궁극·예전 규칙)은 완성이다.
// 카드를 2장만 받는 4랩 경기(규칙 3)는 2장이 바로 완성이라 '1단계'가 나오지 않는다. 단계는 경기 계산이 정하고 화면은 읽기만 한다.
export const stageWord=x=>x?.stage===1?'1단계':'완성';
const shortName=x=>x.type==='family'?String(x.label).split(' · ')[0]:x.label;
const strength=(a,b)=>(a.stage===1)-(b.stage===1)||priority(a,b);
export function choiceNotes(view){
  const completes=[...list(view?.completes)].sort(strength);
  const partial=[...list(view?.progress)].filter(x=>x.have<x.need&&x.have>0)
    .sort((a,b)=>(a.need-a.have)-(b.need-b.have)||priority(a,b));
  const first=completes[0]??partial[0];
  if(!first)return null;
  const compact=completes.length?(first.brief?shortName(first):first.label)+' '+stageWord(first)+(completes.length>1?' +'+(completes.length-1):''):
    first.label+' '+first.have+'/'+first.need;
  return {compact,brief:completes.length?first.brief??null:null,stage:completes.length?first.stage??2:0,iconId:first.id,ready:!!completes.length,rows:[...completes.map(x=>({
    id:x.id,title:KIND[x.type]+' · '+x.label+(x.stage===1?' 1단계':' 완성 가능'),body:x.effect+(x.replaces?' (지금의 '+x.replaces+'은 꺼집니다)':''),materials:names(list(x.ingredients)),
  })),...partial.map(x=>({id:x.id,title:KIND[x.type]+' · '+x.label+' '+x.have+'/'+x.need,
    body:x.effect,materials:'추가 재료: '+list(x.missing).map(group=>String(group).split('/').map(nameOf).join(' 또는 ')).join(' + '),
  }))]};
}
export function choiceDetails(doc,view){
  const info=choiceNotes(view);
  if(!info)return [];
  const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  const section=make('section','combo-details');section.append(make('h3','','선택 후 시너지'));
  for(const [i,row] of info.rows.entries()){
    const box=make('details','');box.open=i===0;
    const summary=make('summary','',row.title),icon=synergyGlyph(doc,row.id);if(icon)summary.prepend(icon);
    box.append(summary,make('p','combo-effect',row.body),make('p','combo-materials',row.materials));section.append(box);
  }
  return [section];
}
// Once per actual completion, including after selection's 2-second frozen preparation.
// Late observers/background resumes may inspect details, not replay obsolete presentation.
export function createComboNotices(){
  const seen=new Set(),primed=new Set(),key=x=>x.stage?x.id+':'+x.stage:x.id;
  return (view,tick,live)=>{
    if(!live||!Number.isSafeInteger(tick)||view?.finished)return [];
    return list(view?.completed).filter(x=>{
      if(!Number.isSafeInteger(x.completedTick)||x.completedTick>tick||seen.has(key(x)))return false;
      const age=tick-x.completedTick;
      // An actually observed receipt must survive a slow frame that skips the
      // 12–26 tick opening window. A first-time, late observer still stays silent.
      if(age<12){primed.add(key(x));return false;}
      seen.add(key(x));return primed.delete(key(x))||age<=26;
    }).sort(priority).map(x=>({id:'combo:'+x.id,name:x.label,detail:x.brief??x.effect,kind:'synergy',sound:'synergy',type:x.type,...(x.stage?{stage:x.stage}:{}),
      sequence:'combo:'+x.id+':'+x.completedTick}));
  };
}
export function syncComboDetails(host,view){
  if(!host)return;
  const prior=host.querySelector('.ag07-combo-panel'), combos=list(view?.completed);
  if(!combos.length){prior?.remove();return;}
  const doc=host.ownerDocument,section=prior??doc.createElement('section');
  section.className='ag07-combo-panel';section.setAttribute('aria-label','완성한 시너지');
  const h=doc.createElement('h3');h.textContent='완성한 시너지';section.replaceChildren(h);
  for(const x of combos){
    const article=doc.createElement('article'),title=doc.createElement('strong'),status=doc.createElement('small');
    const fx=doc.createElement('p'),cards=doc.createElement('p');
    title.textContent=x.label;status.textContent=KIND[x.type]+' · '+x.completedLap+'랩 '+stageWord(x)+' · '+(x.active?'효과 적용 중':'현재 효과 미발동');
    article.dataset.active=String(x.active===true);fx.textContent=x.effect;cards.textContent=names(list(x.ingredients));
    const icon=synergyGlyph(doc,x.id);if(icon)title.prepend(icon);
    article.append(title,status,fx,cards);section.append(article);
  }
  if(!prior)host.prepend(section);
}
export function comboTypeLabel(type){return KIND[type]??'시너지';}
