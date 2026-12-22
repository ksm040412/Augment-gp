import { academyStore } from './academy-storage.js';
import { element as el, link } from './academy-lessons.js';
// Inline: this offer must never intercept an existing season, setting or save action.
export function academyInvite() {
  const store=academyStore(), state=store.snapshot();
  if(state.offered) return null;
  const node=el('aside','academy-invite');node.setAttribute('aria-label','첫 주행 추천');
  const copy=el('div',''), start=link('시작하기','./academy.html','btn'),skip=el('button','','건너뛰기');
  copy.append(el('small','','FIRST DRIVE'),el('strong','','처음 운전하시나요?'),el('span','','하버 링에서 조작부터 짧게 연습해 보세요.'));
  start.addEventListener('click',()=>store.dismiss());skip.type='button';skip.onclick=()=>{store.dismiss();node.remove();document.querySelector('.save-actions a[href="./academy.html"]')?.focus({preventScroll:true});};
  node.append(copy,start,skip);return node;
}
