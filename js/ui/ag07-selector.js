import { AG07_COURSES } from './ag07-courses.js';
import { readAG07Preferences, resolveAG07Preferences, saveAG07Preference } from './ag07-preferences.js';
import { ag07CatalogRoute } from './ag07-catalog-route.js';
import * as raceOptions from './ag07-race-options.js?v=0.2.72';
import { carryRepairTrial } from './ag07-repair-route.js';
import { buildTrack } from '../sim/track.js';

const grid=document.querySelector('#ag07-course-grid');
const NS='http://www.w3.org/2000/svg';
const el=(tag,cn,text)=>{const n=document.createElement(tag);if(cn)n.className=cn;if(text)n.textContent=text;return n;};
const menuOptions=key=>document.querySelector('input[name='+key+']:checked')?.value;
const links=[];
const params=new URLSearchParams(location.search);
const catalogNote=document.querySelector('#ag07-catalog-note');
const catalogControls=[...document.querySelectorAll('input[name=catalog]')];
const initialCatalog=params.get('catalog')==='20'?'comparison':'expanded';
for(const control of catalogControls){
  control.checked=control.value===initialCatalog;
  control.addEventListener('change',updateLinks);
}
const cameraControls=[...document.querySelectorAll('input[name=camera]')];
const incomingCamera=params.get('cam');
let explicitCamera=cameraControls.some(node=>node.value===incomingCamera)?incomingCamera:null;
const initialCamera=resolveAG07Preferences(new URLSearchParams(),readAG07Preferences()).camera;
for(const control of cameraControls){
  control.checked=control.value===(explicitCamera??initialCamera);
  control.addEventListener('change',()=>{
    if(!control.checked)return;
    explicitCamera=control.value;
    saveAG07Preference('camera',explicitCamera);
    updateLinks();
  });
}
function updateLinks(){
  const comparison=menuOptions('catalog')==='comparison';
  const evolutionOff=params.get('evolution')==='0';
  const features=raceOptions.ag07FeatureRoute(params,!comparison);
  const preset=(raceOptions.ag07OfficialLegendaryPreset??raceOptions.ag07LegendaryPreset)?.(params,!comparison);
  const legendary=preset?'candidate':raceOptions.ag07LegendaryTrial?.(params,!comparison);
  const newCards=legendary==='candidate'||legendary==='reference';
  const factors=raceOptions.ag07LegendaryOverrides?.(params,legendary,preset);
  const factorLabels=[factors?.l04&&'한계 돌파 '+factors.l04.toUpperCase()+'안',factors?.l08&&'등가교환 제동 −'+factors.l08+'%'].filter(Boolean);
  catalogNote.textContent=(comparison
    ?'기존 비교: 하버 링은 증강 20종, 다른 9개 서킷은 증강 없는 연습입니다.'
    :newCards?(preset?'정규 전설 개편: ':'전설 시험: ')+'하버 링 32종, 파워 뱅크를 제외한 다른 9개 서킷 31종.':legendary?'전설 수치만 비교: 하버 링 30종, 다른 9개 서킷 29종.':'하버 링은 증강 30종, 다른 9개 서킷은 파워 뱅크를 제외한 29종을 사용합니다.')
    +(comparison?'':evolutionOff?' 진화 끔 · 비교 주행.':features.extendedEvolution?' 확장 진화 적용: 코스별 조건을 카드에서 확인하세요.':' 기존 진화 5종만 사용합니다.')
    +(comparison?'':features.synergy?' 시너지가 켜져 있습니다.':' 시너지 끔 · 비교 주행.')
    +(factorLabels.length?(preset?' 적용 수치: ':' 수치 비교: ')+factorLabels.join(' · ')+'.':'')
    +(params.get('start')==='1'?' 스타트 반응 시험 중.':'')+' 시즌 점수에는 연결되지 않습니다.';
  for(const {a,c,t,availability} of links){
    const q=new URLSearchParams({view:'3d',race:'1',art:'ag07',track:c.id});
    if(explicitCamera)q.set('cam',explicitCamera);
    if(comparison)q.set('catalog','20');
    raceOptions.carryAG07RaceOptions(params,q,{comparison});
    // Copy only deliberate supported overrides written in the chooser URL.
    for(const [key,allowed] of [['rear',['0','1','15','20']],['sound',['0','1']]]){
      const value=params.get(key);
      if(allowed.includes(value))q.set(key,value);
    }
    carryRepairTrial(params,q);
    const diff=menuOptions('difficulty');
    if(diff==='easy'||diff==='hard')q.set('diff',diff);
    a.href='./?'+q;
    const route=ag07CatalogRoute({params:q,track:t,course:c.id,ag07Ready:!!t,ag07Route:true});
    availability.textContent=!t?'코스 자료 확인 필요':route.practice?'연습 · 증강 없음':'증강 '+(route.catalogSize+(newCards&&route.catalog30?2:0))+'종';
  }
}
function map(t){
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox','0 0 80 52');
  svg.setAttribute('aria-hidden','true');
  if(!t)return svg;
  let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity;
  for(let i=0;i<t.count;i++){loX=Math.min(loX,t.xs[i]);hiX=Math.max(hiX,t.xs[i]);loY=Math.min(loY,t.ys[i]);hiY=Math.max(hiY,t.ys[i]);}
  const w=hiX-loX,h=hiY-loY,k=Math.min(68/Math.max(1,w),40/Math.max(1,h));
  const coords=[];
  for(let i=0;i<t.count;i+=7)coords.push(((t.xs[i]-(loX+hiX)/2)*k+40).toFixed(1)+','+((t.ys[i]-(loY+hiY)/2)*k+26).toFixed(1));
  const d='M'+coords.join('L')+'Z';
  for(const cn of ['halo','track']){
    const path=document.createElementNS(NS,'path');path.setAttribute('class',cn);path.setAttribute('d',d);svg.append(path);
  }
  return svg;
}
function card(c,t){
  const a=el('a','course');a.setAttribute('aria-label',c.ko+' 경기 열기');
  a.style.setProperty('--accent',c.accent);
  const tBits=el('div','');
  const availability=el('span','availability');
  availability.id='ag07-deck-'+c.id;
  a.setAttribute('aria-describedby',availability.id);
  tBits.append(el('span','badge',String(c.order).padStart(2,'0')+' · '+c.label),el('h2','',c.ko),el('span','latin',c.en),
    el('span','meta',(t?(t.length/1000).toFixed(2)+' km · ':'')+c.tag),availability);
  const art=el('div','');art.append(map(t),el('div','arrow','▶'));
  a.append(tBits,art);links.push({a,c,t,availability});return a;
}
async function courseTable(){
  const definitions={};
  await Promise.allSettled([
    fetch('./data/tracks.json').then(r=>r.json()).then(r=>{definitions['harbor-ring']=r.tracks['harbor-ring'];}),
    fetch('./data/ag07-courses.json').then(r=>r.json()).then(r=>Object.assign(definitions,r.tracks)),
  ]);
  const nodes=[];
  for(const c of AG07_COURSES){
    let track=null;
    try{if(definitions[c.id])track=buildTrack(definitions[c.id]);}catch{}
    nodes.push(card(c,track));
  }
  grid.replaceChildren(...nodes);grid.setAttribute('aria-busy','false');updateLinks();
}
for(const control of document.querySelectorAll('input[name=difficulty]'))control.addEventListener('change',updateLinks);
courseTable();
