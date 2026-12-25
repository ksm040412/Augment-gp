// 서킷 트레이닝(단일 경기) 메뉴. 카드 선택 → 설정 확인 → 출발 버튼. 카드를 눌러도 바로 경기로 가지 않는다.
// 서킷 이름·순서·길이·윤곽·증강 수는 모두 게임 자료에서 읽는다. 여기 따로 적은 값은 없다.
import { AG07_COURSES,selectedAG07Course } from './ag07-courses.js';
import { readAG07Preferences, resolveAG07Preferences, saveAG07Preference } from './ag07-preferences.js';
import { ag07CatalogRoute } from './ag07-catalog-route.js';
import * as raceOptions from './ag07-race-options.js?v=0.2.72';
import { carryRepairTrial } from './ag07-repair-route.js';
import { buildTrack } from '../sim/track.js';
import { RACE_CARS } from '../sim/race.js';
import { RACE_FORMATS,DEFAULT_LAPS,lapsFromParam,formatSummary,estimatedMinutes } from '../sim/race-format.js';

const grid=document.querySelector('#ag07-course-grid');
const NS='http://www.w3.org/2000/svg';
const el=(tag,cn,text)=>{const n=document.createElement(tag);if(cn)n.className=cn;if(text)n.textContent=text;return n;};
const menuOptions=key=>document.querySelector('input[name='+key+']:checked')?.value;
const cards=[];
const params=new URLSearchParams(location.search);
const go=document.querySelector('#ag07-go'),chosen=document.querySelector('#ag07-chosen');
// 경기에서 돌아올 때 고른 난이도·AI 유무 (view3d.js leaveHref). 없으면 화면 기본값 그대로
for(const [key,name,allowed] of [['diff','difficulty',['easy','hard']],['ai','opponents',['off']]])
  if(allowed.includes(params.get(key)))document.querySelector('input[name='+name+'][value='+params.get(key)+']').checked=true;
const catalogNote=document.querySelector('#ag07-catalog-note');
const catalogControls=[...document.querySelectorAll('input[name=catalog]')];
const initialCatalog=params.get('catalog')==='20'?'comparison':'expanded';
for(const control of catalogControls){
  control.checked=control.value===initialCatalog;
  control.addEventListener('change',updateLinks);
}
// '기존 비교'(증강 20종)는 개발용이라 평소에는 고르는 칸을 보이지 않는다. 주소에 ?catalog=20 을 붙였을 때만 보인다
document.querySelector('[data-compare-only]').hidden=initialCatalog!=='comparison';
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
// 경기 길이: 주소(경기에서 돌아올 때) → 마지막 선택 → 기본 10랩. 예상 시간은 고른 서킷에 맞춰 바뀐다
const lengthNotes=[];
{
  const box=document.querySelector('#ag07-lengths');
  const start=(params.has('laps')?lapsFromParam(params.get('laps')):null)??readAG07Preferences().raceLaps??DEFAULT_LAPS;
  for(const f of RACE_FORMATS){
    const label=el('label'),input=el('input'),face=el('span'),note=el('small');
    input.type='radio';input.name='laps';input.value=String(f.laps);input.checked=f.laps===start;
    input.addEventListener('change',()=>{saveAG07Preference('raceLaps',f.laps);updateLinks();});
    face.append(el('b','',f.laps+'랩'),note);label.append(input,face);box.append(label);
    lengthNotes.push({f,note});
  }
}
function updateLinks(){
  const comparison=menuOptions('catalog')==='comparison',solo=menuOptions('opponents')==='off';
  for(const set of document.querySelectorAll('[data-race-only]'))set.disabled=solo;
  // '기존 비교'(20종)는 10랩에서만 연다
  document.querySelector('#ag07-lengths').disabled=solo||comparison;
  const laps=comparison?DEFAULT_LAPS:Number(menuOptions('laps'));
  const evolutionOff=params.get('evolution')==='0';
  const features=raceOptions.ag07FeatureRoute(params,!comparison);
  const preset=(raceOptions.ag07OfficialLegendaryPreset??raceOptions.ag07LegendaryPreset)?.(params,!comparison);
  const legendary=preset?'candidate':raceOptions.ag07LegendaryTrial?.(params,!comparison);
  const newCards=legendary==='candidate'||legendary==='reference';
  const factors=raceOptions.ag07LegendaryOverrides?.(params,legendary,preset);
  const factorLabels=[factors?.l04&&'한계 돌파 '+factors.l04.toUpperCase()+'안',factors?.l08&&'등가교환 제동 −'+factors.l08+'%'].filter(Boolean);
  // 시험용 옵션이 없는 평소 화면에는 쉬운 안내만 보인다. 증강 수는 아래 카드가 코스마다 보여 준다
  const plain=!comparison&&[...params.keys()].every(key=>['track','diff','ai','cam','catalog','laps'].includes(key));
  catalogNote.textContent=solo?'자유주행: AI·증강·출발 신호 없이 혼자 달립니다. 가속을 누르면 출발하고, 랩타임은 이번 연습에서만 보입니다. 시즌·커리어에는 반영되지 않습니다.':plain?'AI 차들과 겨루는 정식 경기입니다. 달리는 동안 증강 카드를 고르고, 조건을 채우면 진화와 시너지가 생깁니다. 시즌·커리어 점수에는 반영되지 않습니다.':(comparison
    ?'기존 비교: 하버 링은 증강 20종, 다른 9개 서킷은 증강 없는 연습입니다.'
    :newCards?(preset?'정규 전설 개편: ':'전설 시험: ')+'하버 링 32종, 파워 뱅크를 제외한 다른 9개 서킷 31종.':legendary?'전설 수치만 비교: 하버 링 30종, 다른 9개 서킷 29종.':'하버 링은 증강 30종, 다른 9개 서킷은 파워 뱅크를 제외한 29종을 사용합니다.')
    +(comparison?'':evolutionOff?' 진화 끔 · 비교 주행.':features.extendedEvolution?' 확장 진화 적용: 코스별 조건을 카드에서 확인하세요.':' 기존 진화 5종만 사용합니다.')
    +(comparison?'':features.synergy?' 시너지가 켜져 있습니다.':' 시너지 끔 · 비교 주행.')
    +(factorLabels.length?(preset?' 적용 수치: ':' 수치 비교: ')+factorLabels.join(' · ')+'.':'')
    +(params.get('start')==='1'?' 스타트 반응 시험 중.':'')+' 시즌 점수에는 연결되지 않습니다.';
  for(const {input,c,t,availability} of cards){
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
    if(laps!==DEFAULT_LAPS)q.set('laps',String(laps));
    const route=ag07CatalogRoute({params:q,track:t,course:c.id,ag07Ready:!!t,ag07Route:true});
    availability.textContent=!t?'코스 자료 확인 필요':solo?'AI·증강 없음':route.practice?'연습 · 증강 없음':'증강 '+(route.catalogSize+(newCards&&route.catalog30?2:0))+'종';
    if(!input.checked)continue;
    // 자유주행은 경기와 다른 경로다. 경기 설정은 쓰이지 않지만 돌아왔을 때 그대로 남도록 함께 넘긴다
    if(solo){q.delete('race');q.delete('art');}
    go.href='./?'+(solo?String(q).replace('view=3d','view=3d&free=1'):q);
    go.textContent=solo?'연습 출발':'레이스 출발';
    chosen.replaceChildren(el('b','',c.ko),el('span','',solo?'자유주행 · 혼자':RACE_CARS+'대 · '+formatSummary(laps,c.id).replace('약 ','약\u00a0')));
    for(const {f,note} of lengthNotes)note.textContent='증강 '+f.cards+'장 · 약 '+estimatedMinutes(f.laps,c.id)+'분';
    go.hidden=false;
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
  const node=el('label','course');node.dataset.level=c.level;node.dataset.course=c.id;
  const input=el('input');
  input.type='radio';input.name='course';input.value=c.id;input.checked=c===selectedAG07Course(params);
  input.setAttribute('aria-label',c.ko);
  input.addEventListener('change',()=>{
    // 다른 화면에 갔다가 뒤로 와도 고른 서킷이 남게 주소의 track 만 바꾼다. 다른 주소 옵션과 방문 기록은 그대로
    const url=new URL(location.href);url.searchParams.set('track',c.id);history.replaceState(history.state,'',url);
    updateLinks();
  });
  const art=el('span','pic'),img=el('img');
  img.src='./art/ag07/circuits/'+c.id+'.webp';img.alt='';img.width=408;img.height=303;img.decoding='async';
  art.append(img,el('span','badge',String(c.order).padStart(2,'0')+' · '+c.label),map(t));
  const availability=el('span','availability'),meta=el('span','meta');
  meta.id='ag07-deck-'+c.id;input.setAttribute('aria-describedby',meta.id);
  meta.append(el('span','tag',c.tag),el('span','length',t?(t.length/1000).toFixed(2)+' km':''),availability);
  node.append(input,art,el('span','name',c.ko),meta);
  cards.push({input,c,t,availability});return node;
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
for(const control of document.querySelectorAll('input[name=difficulty],input[name=opponents]'))control.addEventListener('change',updateLinks);
courseTable();
