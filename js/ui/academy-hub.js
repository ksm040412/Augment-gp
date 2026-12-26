import { academyStore } from './academy-storage.js';
import { LESSONS, lessonHref, element as el, link } from './academy-lessons.js';

// Editorial copy for the tiles, never used by the race or a completion predicate.
const tiles=[
  ['가속·조향·제동 기초','가속 및 조향 후 정지 구역 내 안전 정지','스트레이트','정지 구역 도달'],
  ['출발 신호등 반응','다섯 등 소등 후 첫 가속 입력','스타팅 그리드','정상 반응 출발'],
  ['이상적인 레이싱 라인','직선 감속부터 정점 통과와 탈출 가속까지','헤어핀','코너 통과'],
  ['안전한 추월과 양보','느린 차량을 앞지르고 블루 플래그에 대응','트래픽 구간','접촉 없이 양보'],
  ['나만의 첫 증강','후보 한 장을 리롤하고 선택한 효과로 주행','증강 구간','리롤·장착·발동'],
  ['진화와 시너지 완성','고회전 엔진의 진화와 엔진 시너지 체험','고속 구간','엔진 진화'],
  ['손상된 차량 복구','손상 상태를 확인하고 깨끗한 주행으로 수리','수리 구간','자동 수리'],
  ['첫 번째 체커기','정상 출발·안전한 코너·증강 활용 후 완주','1랩 미니 레이스','완주']
];
const labels={completed:['완료','COMPLETE'],started:['진행 중','IN PROGRESS'],skipped:['건너뜀','SKIPPED'],new:['미도전','NOT STARTED']};
const store=academyStore(),list=document.querySelector('#academy-lessons'),next=document.querySelector('#academy-continue');
const prevPage=document.querySelector('#academy-prev'),nextPage=document.querySelector('#academy-next'), progress=document.querySelector('#academy-progress');
const segments=LESSONS.map(()=>el('i','lic-segment')); progress.append(...segments);
// 앱 홈에서 '드라이빙 아카데미'를 두 번 누르면 두 번째 손가락이 막 열린 이 화면의 수업 카드에 닿는다.
// 화면이 열린 뒤 OPEN_GUARD_MS(제안) 동안 누른 수업 링크만 무시한다. 늦게 처리돼도 실제로 누른 시각으로 잰다.
const OPEN_GUARD_MS=700; let shown=performance.now();
requestAnimationFrame(()=>{shown=performance.now();});
window.addEventListener('pageshow',e=>{if(e.persisted)shown=performance.now();});
window.addEventListener('click',e=>{
  if(e.timeStamp-shown>=OPEN_GUARD_MS||!e.target.closest?.('#academy-lessons a,#academy-continue'))return;
  e.preventDefault();e.stopImmediatePropagation();
},true);
const num=n=>String(n).padStart(2,'0'), hashPage=()=>location.hash==='#page-2'?2:location.hash==='#page-1'?1:null;
let page=hashPage()??Math.ceil(store.snapshot().current/4);
function render(){
  const {rows,current,graduated}=store.snapshot(),passes=rows.filter(s=>s==='completed').length,all=passes===LESSONS.length;
  document.querySelector('#academy-count').textContent=passes+' / '+LESSONS.length;
  progress.setAttribute('aria-valuenow',passes); progress.setAttribute('aria-valuetext',passes+'개 수료');
  for(let i=0;i<segments.length;i++)segments[i].classList.toggle('earned',rows[i]==='completed');
  const license=document.querySelector('#academy-license'); license.textContent=all?'ISSUED':'IN PROGRESS';license.lang='en';license.closest('section').classList.toggle('issued',all);
  const destination=all?1:current;
  next.href=lessonHref(destination);next.textContent=all?'첫 수업 다시 도전':rows.every(s=>s==='new')?'첫 수업 시작':'이어하기 · '+num(destination);
  next.setAttribute('aria-label',next.textContent+' · '+LESSONS[destination-1][0]);
  const first=(page-1)*4;
  const nodes=LESSONS.slice(first,first+4).map(([short,en],local)=>{
    const i=first+local,n=i+1,[title,desc,course,goal]=tiles[i],[ko,status]=labels[rows[i]];
    const li=el('li',rows[i]+(current===n&&!all?' recommended':'')),a=link('',lessonHref(n),'academy-card');
    const frame=el('span','ac-thumb'),pic=el('img');pic.alt='';pic.src='./assets/academy/lesson-'+num(n)+'.webp';
    frame.append(pic,el('span','ac-thumb-id','LESSON '+num(n)));
    const info=el('span','ac-info'),meta=el('span','ac-meta'),category=el('span','ac-category',short);
    category.append(el('span','ac-en',' ('+en+')'));const state=el('span','ac-state',ko);state.append(el('span','ac-en',' ('+status+')'));
    meta.append(category,state);
    info.append(meta,el('strong','ac-title',title),el('span','ac-desc',desc),el('small','ac-location','코스: 하버 링 '+course+'　•　목표: '+goal));
    a.append(frame,info);li.append(a);return li;
  });
  list.start=first+1;list.replaceChildren(...nodes);
  prevPage.disabled=page===1;nextPage.disabled=page===2;document.querySelector('#academy-page-counter').textContent='PAGE '+page+' / 2';
  document.querySelector('#academy-note').textContent=all?'8개 수업 수료 · 아카데미 라이선스 발급 완료':graduated?'졸업 경기 완료 · 남은 과정을 수료하면 라이선스가 발급됩니다.':'진행 상태는 이 기기에 저장합니다. 이어하기는 진행하던 수업의 시작 지점에서 재개합니다.';
}
function go(p){
  if(p!==1&&p!==2)return;page=p;
  // No record writes for browsing. An explicit page survives a reload or returning from a drill.
  history.replaceState(history.state,'','#page-'+p); render();
  (p===1?nextPage:prevPage).focus({preventScroll:true});
}
prevPage.addEventListener('click',()=>go(1));nextPage.addEventListener('click',()=>go(2));
render();window.addEventListener('pageshow',render);
window.addEventListener('hashchange',()=>{page=hashPage()??Math.ceil(store.snapshot().current/4);render();});
window.addEventListener('storage',e=>{if(e.key===null||e.key.startsWith('agp:academy:v1:'))render();});
