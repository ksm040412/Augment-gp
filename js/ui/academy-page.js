import { academyStore } from './academy-storage.js';
import { LESSONS, lessonHref, lessonTag, element as el, link } from './academy-lessons.js';

const store=academyStore(), list=document.querySelector('#academy-lessons'), next=document.querySelector('#academy-continue');
const labels={completed:'완료',started:'진행 중',skipped:'건너뜀',new:'미도전'};
function render() {
  const {rows,current,graduated}=store.snapshot(), passes=rows.filter(s=>s==='completed').length;
  document.querySelector('#academy-count').textContent=passes+' / 8';
  document.querySelector('#academy-progress').value=passes;
  next.href=lessonHref(current);
  next.textContent=passes===8?'첫 수업 다시 도전':rows.every(s=>s==='new')?'첫 수업 시작':lessonTag(current)+' · '+LESSONS[current-1][0]+' 이어하기';
  const nodes=LESSONS.map(([title,en,desc],i)=>{
    const n=i+1, li=el('li',rows[i]), a=link('',lessonHref(n),'academy-card'), tag=el('span','ac-card-kicker',lessonTag(n));
    tag.append(el('small','ac-state',labels[rows[i]])); a.append(tag,el('strong','',title),el('span','ac-desc',desc),el('span','ac-card-tag',en+'　↗'));li.append(a); return li;
  });
  list.replaceChildren(...nodes);
  document.querySelector('#academy-note').textContent=graduated?'하버 링 졸업 경기 수료 · 다른 수업도 자유롭게 재도전하세요.':'진행 상태는 이 기기에 저장합니다. 이어하기는 진행하던 수업의 시작 지점에서 재개합니다.';
}
render(); window.addEventListener('pageshow',render);
window.addEventListener('storage',e=>{if (e.key===null||e.key.startsWith('agp:academy:v1:'))render();});
