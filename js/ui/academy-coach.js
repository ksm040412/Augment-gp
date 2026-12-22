// Mounted only by the academy route. update() consumes an observation; nothing
// in this view can fabricate a pass, award XP or send controls to the vehicle.
import {academyStore} from './academy-storage.js';
import {LESSONS,lessonHref,lessonTag,element as el,link} from './academy-lessons.js';
const KEY={throttle:'↑ / W 가속',brake:'↓ / S 브레이크',left:'← / A 왼쪽',right:'→ / D 오른쪽',steer:'← → 조향',pick:'1·2·3 카드 선택'};
const TOUCH={throttle:'가속 페달',brake:'브레이크 페달',left:'왼쪽 조향',right:'오른쪽 조향',steer:'좌우 조향 버튼',pick:'후보 카드를 터치'};
const css=new URL('../../css/academy.css',import.meta.url);
function stylesheet(){
  if(document.querySelector('link[data-academy-css]'))return;
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=css.href;sheet.dataset.academyCss='';document.head.append(sheet);
}
export function mountAcademyCoach(root,{lesson}) {
  const n=Number(lesson), [title]=LESSONS[n-1], path=lessonHref(n),store=academyStore();store.start(n);
  stylesheet();root.dataset.academyLesson=String(n);
  const box=el('aside','ac-coach');box.id='academy-coach';box.setAttribute('aria-label','교육 목표');
  const bar=el('div','ac-coach-bar'),toc=link('수업 목록','./academy.html','ac-index');
  bar.append(el('small','academy-kicker',lessonTag(n)),toc);
  const goal=el('strong','ac-goal','주행 준비 중'), prompt=el('span','ac-input'), extra=el('span','ac-hint');goal.setAttribute('aria-live','polite');
  const skip=link('건너뛰기',n<8?lessonHref(n+1):'./academy.html','');
  skip.addEventListener('click',()=>store.skip(n));
  const retry=link('다시 도전',path,'');
  // The compact coach replaces only the timing tile in training, not the
  // throttle/steer surfaces, road horizon, rear-view, signals or blue flag.
  const tools=el('details','ac-tools');tools.append(el('summary','','수업 도구'),extra,retry,skip,toc.cloneNode(true));
  box.append(bar,goal,prompt,tools);root.append(box);
  const disposals=[]; const on=(target,type,fn,opts)=>{target.addEventListener(type,fn,opts);disposals.push(()=>target.removeEventListener(type,fn,opts));};
  let current=null, modality=matchMedia('(pointer:coarse)').matches?'touch':'key', since=null, previousPhase=null, finished=false,lastControl=null, pickerTools=null;
  const inputText=()=>{const s=(modality==='touch'?TOUCH:KEY)[current?.control]??'';if(prompt.textContent!==s)prompt.textContent=s;};
  on(window,'keydown',e=>{if(/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Digit[123])$/.test(e.code)){modality='key';inputText();}},{capture:true,passive:true});
  on(window,'pointerdown',e=>{if(e.pointerType==='touch'||e.pointerType==='pen'){modality='touch';inputText();}},{capture:true,passive:true});
  const markControl=control=>{
    if(control===lastControl)return;lastControl=control;
    for(const b of root.querySelectorAll('#pads [data-control]'))b.classList.toggle('ac-target',control===b.dataset.control||(control==='steer'&&['left','right'].includes(b.dataset.control)));
  };
  function equipInstructions(){
    if(pickerTools?.isConnected)return;
    const sh=document.querySelector('#race-augment-overlay')?.shadowRoot,brand=sh?.querySelector('.brand');if(!brand)return;
    // Reuse the brand slot so educational text cannot push cards or confirm below the fold.
    brand.replaceChildren();
    const menu=el('button','','수업 목록');
    menu.type='button';menu.addEventListener('click',()=>{location.href='./academy.html';});
    menu.style.cssText='background:#17232d;color:#dff9f7;border:1px solid #376e76;border-radius:5px;padding:4px 7px;font:700 11px system-ui;min-height:32px';
    const help=el('span','',n===5?'후보 한 장 리롤 → 장착':'증강 한 장 선택 → 장착');
    help.style.cssText='margin-left:6px;color:#74efdb;font:700 clamp(10px,1.2vw,14px) system-ui';
    brand.append(menu,help);pickerTools=menu;
  }
  function done(detail) {
    finished=true;const saved=store.complete(n);markControl(null);box.remove();const result=el('section','ac-done');
    result.setAttribute('aria-label',n===8?'교육 수료':'수업 완료');result.dataset.scroll='';
    result.append(el('small','academy-kicker','DRIVING ACADEMY　/　'+(n===8?'GRADUATE':'CHECKPOINT')),
      el('h2','',n===8?'교육 수료':title+' 완료'),
      el('p','',n===8?'이제 첫 시즌에 도전할 준비가 되었습니다.':'바로 다음 수업을 시작하거나 이 구간을 다시 달릴 수 있어요.'));
    if(detail)result.append(el('p','ac-result-detail',detail));
    const nav=el('nav','academy-actions');
    if(n===8)nav.append(link('시즌 시작','./season.html#new','academy-btn primary'),link('빠른 경기','./ag07.html','academy-btn'),link('메인 메뉴','./season.html','academy-btn'));
    else nav.append(link('다음 수업',lessonHref(n+1),'academy-btn primary'));
    nav.append(link('다시 도전',path,'academy-btn'),link('수업 목록','./academy.html','academy-btn'));
    result.append(nav);if(saved!=='local')result.append(el('small','ac-save-warning',saved==='tab'?'기기 저장이 차단되어 이 탭에만 보관했습니다.':'기기에 저장할 수 없습니다. 페이지를 나가면 이 기록이 사라질 수 있어요.'));
    root.append(result);result.querySelector('a')?.focus({preventScroll:true});disposals.push(()=>result.remove());
  }
  return {
    update(state) {
      if(!state||finished)return;
      current=state;if(state.done){done(state.detail);return;}
      if((n===5||n===8)&&!pickerTools)equipInstructions();
      if(state.failed){
        if(box.dataset.failed)return;
        box.dataset.failed='true'; tools.open=true;
        if(goal.textContent!==state.goal)goal.textContent=state.goal;
        extra.textContent='이 수업만 다시 시작하거나 건너뛸 수 있어요.';
        prompt.textContent='목표 미달성';markControl(null);return;
      }
      if(previousPhase!==state.phase){previousPhase=state.phase;since=state.tick??0;box.removeAttribute('data-idle');}
      if(state.tick-since>=60*12)box.dataset.idle='1';
      if(goal.textContent!==state.goal)goal.textContent=state.goal||title;
      if(extra.textContent!==state.hint)extra.textContent=state.hint||'실수해도 같은 수업만 다시 시작할 수 있어요.';
      // Hint is repeated in-place, not a modal. Blocked storage never blocks driving.
      const label=box.dataset.idle && state.hint?'힌트 보기 · 수업 도구':'수업 도구';
      if (tools.firstElementChild.textContent!==label)tools.firstElementChild.textContent=label;
      inputText();
      markControl(state.control);
    },
    dispose(){for(const d of disposals)d();box.remove();markControl(null);delete root.dataset.academyLesson;}
  };
}
