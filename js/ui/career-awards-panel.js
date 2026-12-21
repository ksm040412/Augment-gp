// Display only. Purchases, unlocks and preferred cosmetics are never inferred from DOM.
import { ACHIEVEMENTS, CAREER_TITLES, achievementProgress } from '../sim/career-achievements.js?v=awards2';
import { equipCareerAwards } from './career-storage.js?v=awards2';

const TIERS={bronze:'브론즈',silver:'실버',gold:'골드',platinum:'플래티넘'};
const CATS={growth:'커리어 성장',rank:'우승과 순위',records:'추월과 기록',season:'시즌과 서킷',strategy:'전략과 증강'};
const FILTERS={all:'전체',earned:'달성',locked:'미달성'};
const definition=new Map(ACHIEVEMENTS.map(a=>[a.id,a]));
const elem=(tag,cls='',txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const group=(tag,cls,...kids)=>{const n=elem(tag,cls);n.append(...kids);return n;};
const action=(txt,fn,cls='')=>{const n=elem('button',cls,txt);n.type='button';n.addEventListener('click',fn);return n;};
const image=(id)=>{const n=elem('img','aw-icon');n.width=52;n.height=52;n.alt='';n.src='./art/ag07/achievements/'+id+'.svg';return n;};
const opt=(txt,v,disabled=false)=>{const o=elem('option','',txt);o.value=v;o.disabled=disabled;return o;};
const rail=(val,max,name)=>{const n=elem('progress','aw-rail');n.max=max;n.value=Math.min(max,val);n.setAttribute('aria-label',name);return n;};
const byId=id=>definition.get(id);
const titleName=id=>CAREER_TITLES.find(t=>t.id===id)?.name;
const EMPTY=Object.freeze({earned:[],title:'rookie',badges:[],recent:[]});
const awardsOf=s=>s.data.achievements??EMPTY;
let status='all',category='all';

export function careerAwardIdentity(s,onEdit){
  const a=awardsOf(s),row=elem('div','aw-identity');
  if(titleName(a.title))row.append(elem('span','aw-tag',titleName(a.title)));
  for(const id of a.badges){const d=byId(id);if(!d)continue;
    const icon=image(id);icon.alt=d.name;icon.title=d.name;row.append(icon);}
  if(onEdit)row.append(action('칭호·배지 편집',onEdit,'aw-edit-link'));
  return row;
}

function showEditor(s,afterSave){
  if(document.getElementById('awards-editor'))return;
  const a=awardsOf(s),owned=new Set(a.earned),draft={title:a.title,badges:[...a.badges]};
  const d=elem('dialog','aw-dialog');d.id='awards-editor';d.setAttribute('aria-labelledby','aw-editor-heading');
  const heading=elem('h2','','칭호·배지 편집');heading.id='aw-editor-heading';
  const close=action('닫기',()=>d.close()),head=group('header','aw-dialog-head',group('div','',elem('p','label','DRIVER IDENTITY'),heading),close);
  const ts=elem('select');ts.id='aw-title-select';ts.append(opt('칭호 미장착',''));
  for(const t of CAREER_TITLES){
    const lock=t.achievementId&&!owned.has(t.achievementId),condition=byId(t.achievementId)?.description;
    ts.append(opt(t.name+(lock?' · 잠금: '+(condition??'도전과제 달성'):''),t.id,!!lock));
  }
  ts.value=a.title??'';ts.addEventListener('change',()=>{draft.title=ts.value||null;});
  const titleField=group('label','aw-field',elem('b','','장착 칭호'),ts);
  const badgePicker=elem('select');badgePicker.id='aw-badge-select';
  const add=action('배지 추가',()=>{const id=badgePicker.value;
    if(!owned.has(id)||draft.badges.includes(id)||draft.badges.length>=3)return;
    draft.badges.push(id);list();badgePicker.focus();});
  const badgeRows=elem('ol','aw-badge-list');
  function list(focusIndex,which){
    badgeRows.replaceChildren();badgePicker.replaceChildren(opt('달성한 배지 선택',''));
    for(const it of ACHIEVEMENTS)if(owned.has(it.id))badgePicker.append(opt(it.name,it.id,draft.badges.includes(it.id)));
    badgePicker.disabled=draft.badges.length>=3||owned.size<=draft.badges.length;
    add.disabled=true;
    for(let i=0;i<draft.badges.length;i++){
      const id=draft.badges[i],name=byId(id)?.name??id;
      const move=(dir)=>{
        const j=i+dir;if(j<0||j>=draft.badges.length)return;
        [draft.badges[i],draft.badges[j]]=[draft.badges[j],draft.badges[i]];list(j,dir<0?'down':'up');
      };
      const up=action('↑',()=>move(-1)),down=action('↓',()=>move(1)),remove=action('해제',()=>{draft.badges.splice(i,1);list(Math.min(i,draft.badges.length-1),'remove');});
      for(const [btn,k,verb] of [[up,'up','앞으로'],[down,'down','뒤로'],[remove,'remove','해제']]){
        btn.dataset.op=k;btn.setAttribute('aria-label',name+' '+verb);}
      up.disabled=i===0;down.disabled=i===draft.badges.length-1;
      badgeRows.append(group('li','',elem('b','aw-slot',String(i+1).padStart(2,'0')),image(id),elem('span','aw-badge-name',name),up,down,remove));
    }
    if(focusIndex!==undefined){const b=badgeRows.children[focusIndex]?.querySelector('[data-op="'+which+'"]');if(b&&!b.disabled)b.focus();else badgePicker.focus();}
  }
  badgePicker.addEventListener('change',()=>{add.disabled=!badgePicker.value||badgePicker.disabled;});
  list();
  const badgeField=group('section','aw-field',elem('h3','','대표 배지'),elem('p','hint','달성한 도전과제 중 최대 3개를 선택하세요. 위에서부터 프로필에 표시됩니다.'),
    group('div','aw-pick',group('label','',elem('span','aw-sr','추가할 대표 배지'),badgePicker),add),badgeRows);
  const error=elem('p','aw-error');error.setAttribute('role','status');
  const save=action('변경 저장',async()=>{
    if(save.disabled)return;save.disabled=true;
    try{const result=await equipCareerAwards(draft,{expectedRaw:s.raw});
      if(!result?.ok){error.textContent=result?.error??'저장하지 못했어요. 닫고 현재 기록을 다시 확인해 주세요.';return;}
      d.close();afterSave();}catch{error.textContent='저장하지 못했어요. 기존 설정은 유지됩니다.';}finally{save.disabled=false;}
  },'primary');
  d.append(head,group('div','aw-dialog-body',titleField,badgeField,error),group('footer','aw-dialog-foot',elem('small','','차량 성능과 XP에는 영향 없음'),save));
  d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();close.focus();
}
export function editCareerAwards(s,afterSave){showEditor(s,afterSave);}
function card(a,earned){
  const current=earned?a.target:Math.min(a.value??0,a.target),tier=TIERS[a.tier]??a.tier;
  const c=elem('article','aw-item aw-'+a.tier+(earned?' is-earned':''));c.dataset.award=a.id;
  const title=group('div','aw-card-copy',group('div','aw-caption',elem('span','aw-tier',tier),elem('span','',CATS[a.category])),elem('h3','',a.name));
  c.append(group('div','aw-card-head',image(a.id),title),elem('p','aw-desc',a.description),
    group('div','aw-value',elem('span','',earned?'달성 완료':a.achieved?'저장 대기':'진행 중'),elem('b','',current+' / '+a.target)),
    rail(current,a.target,a.name+' 진행도'));
  if(a.title)c.append(elem('p','aw-unlocks','해금 칭호 · '+a.title.name));
  return c;
}
export function achievementsPanel(s,afterSave){
  const a=awardsOf(s),owned=new Set(a.earned),rows=achievementProgress(s.data.events,a.earned);
  const n=rows.filter(x=>owned.has(x.id)).length,total=rows.length,percent=total?Math.floor(100*n/total):0;
  const top=elem('section','aw-hero');
  const counts=elem('div','aw-tier-counts');
  for(const [id,name] of Object.entries(TIERS)){
    const tierRows=rows.filter(r=>r.tier===id),won=tierRows.filter(r=>owned.has(r.id)).length;
    counts.append(group('div','aw-tier-count aw-'+id,elem('span','',name),elem('b','',won+' / '+tierRows.length)));}
  top.append(group('div','aw-hero-main',elem('p','label','AG07  /  HONOURS'),elem('h2','','도전과제 컬렉션'),
    group('div','aw-total',elem('b','',n+' / '+total),elem('span','','달성 · '+percent+'%')),rail(n,total,'전체 도전과제 달성률')),
    group('div','aw-hero-side',counts,action('칭호·배지 편집',()=>showEditor(s,afterSave),'aw-edit')));
  const recent=elem('div','aw-recent');
  recent.append(elem('b','','최근 달성'));
  const ids=a.recent.filter(id=>owned.has(id)&&byId(id)).slice(0,3);
  if(ids.length)for(const id of ids)recent.append(group('span','aw-recent-name',image(id),elem('span','',byId(id).name)));
  else recent.append(elem('span','hint','첫 공식 시즌 경기를 완주하면 첫 배지를 얻습니다.'));
  const filters=group('div','aw-filters'),chips=elem('div','aw-chips'),sel=elem('select');
  sel.id='aw-category';sel.append(opt('모든 카테고리','all'),...Object.entries(CATS).map(([v,k])=>opt(k,v)));
  sel.value=category;filters.append(chips,group('label','aw-cat-label',elem('span','aw-sr','도전과제 카테고리'),sel));
  const grid=elem('div','aw-grid'),counter=elem('p','aw-counter');counter.setAttribute('aria-live','polite');
  const draw=()=>{
    Array.from(chips.children).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===status)));
    const filtered=rows.filter(r=>(category==='all'||r.category===category)&&(status==='all'||owned.has(r.id)===(status==='earned')));
    counter.textContent=FILTERS[status]+' · '+(CATS[category]??'모든 카테고리')+' · '+filtered.length+'개';
    grid.replaceChildren(...filtered.map(r=>card(r,owned.has(r.id))));
    if(!filtered.length)grid.append(elem('p','hint','이 조건에 해당하는 도전과제가 없어요.'));
  };
  for(const [v,label] of Object.entries(FILTERS)){const b=action(label,()=>{status=v;draw();});b.dataset.value=v;chips.append(b);}
  sel.addEventListener('change',()=>{category=sel.value;draw();});draw();
  return [top,recent,filters,counter,grid];
}
