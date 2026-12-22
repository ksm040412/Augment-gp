// Mounted only by the academy route. update() consumes an observation; nothing
// in this view can fabricate a pass, award XP or send controls to the vehicle.
import {DRILLS} from './academy-coach-copy.js';
import {academyStore} from './academy-storage.js';
import {LESSONS,lessonHref,element as el,link} from './academy-lessons.js';
const KEY={throttle:'↑ / W 가속',brake:'↓ / S 브레이크',left:'← / A 왼쪽',right:'→ / D 오른쪽',steer:'← → 조향',pick:'1·2·3 카드 선택'};
const TOUCH={throttle:'가속 페달',brake:'브레이크 페달',left:'왼쪽 조향',right:'오른쪽 조향',steer:'좌우 조향 버튼',pick:'후보 카드를 터치'};
const set=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
function stylesheet(){
  for(const name of ['academy','academy-coach']){
    if(document.querySelector('link[data-academy-css="'+name+'"]'))continue;
    const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('../../css/'+name+'.css',import.meta.url).href;sheet.dataset.academyCss=name;document.head.append(sheet);
  }
}
export function mountAcademyCoach(root,{lesson,onBegin=()=>false,onRetry=()=>false,onChoose=()=>false}) {
  const n=Number(lesson), [title]=LESSONS[n-1], path=lessonHref(n),store=academyStore();store.start(n);
  stylesheet();root.dataset.academyLesson=String(n);
  const box=el('aside','ac-coach');box.id='academy-coach';box.setAttribute('aria-label','교육 목표');
  const drill=DRILLS[n-1], tag='LESSON '+String(n).padStart(2,'0'),toc=link('수업 목록','./academy.html','ac-index');
  const brand=link('','./academy.html','ac-track-brand');
  brand.setAttribute('aria-label','드라이빙 아카데미 수업 목록');
  const wordmark=el('span','ac-identity');wordmark.append(el('b','','AUGMENT GP'),el('small','','DRIVING ACADEMY · '+tag+'/08'));
  brand.append(el('i','ac-identity-mark'),wordmark);
  const ribbon=el('div','ac-ribbon'),cue=el('strong'),cueEn=el('small');
  ribbon.setAttribute('aria-live','polite');ribbon.append(cue,cueEn);
  const head=el('div','ac-board-head'),goal=el('strong','ac-goal',drill.title);
  head.append(el('small','ac-eyebrow',tag+' / DRIVING ACADEMY'),goal,el('small','ac-drill-en',drill.en));
  const task=el('div','ac-board-task'),live=el('b','ac-live'),unit=el('small','ac-unit');
  const meter=el('progress','ac-meter');meter.max=1;meter.setAttribute('aria-label','현재 교육 목표 진행도');
  task.append(live,unit,meter);
  const foot=el('div','ac-board-foot'),action=el('b','ac-action'),prompt=el('span','ac-input'),extra=el('span','ac-hint');
  foot.append(action,prompt);
  const skip=link('건너뛰기',n<8?lessonHref(n+1):'./academy.html','');
  skip.addEventListener('click',()=>store.skip(n));
  const retry=link('다시 도전',path,'');
  const tools=el('details','ac-tools');tools.dataset.scroll='';tools.append(el('summary','','수업 도구'),extra,retry,skip,toc);
  // 단계표 수업: 진행 표시는 항상, 안내·선택지·시작 버튼은 차가 멈춘 동안에만 보인다
  const step=el('strong','ac-step'),card=el('div','ac-card'),note=el('p','ac-note'),brief=el('div','ac-brief'),choices=el('div','ac-choices'),go=el('button','ac-go');
  step.id='ac-step';go.type='button';go.id='ac-go';step.hidden=card.hidden=true;card.append(note,brief,choices,go);head.prepend(step);
  box.append(head,task,foot,card,tools);
  const restart=el('button','ac-restart');restart.type='button';restart.id='ac-restart';restart.title='이 수업 다시 시작';restart.setAttribute('aria-label',restart.title);
  restart.addEventListener('click',()=>{location.assign(path);});
  root.querySelector('#view3d-drive')?.append(restart);
  root.append(brand,ribbon,box);
  const disposals=[]; const on=(target,type,fn,opts)=>{target.addEventListener(type,fn,opts);disposals.push(()=>target.removeEventListener(type,fn,opts));};
  let current=null, modality=matchMedia('(pointer:coarse)').matches?'touch':'key', since=null, previousPhase=null, finished=false,lastControl=null, pickerTools=null;
  const suggestedControl=()=>n===4&&current?.phase===0?'throttle':n===4&&current?.phase===1?null:current?.control;
  const inputText=()=>{const s=n===4&&current?.phase===1?'가속을 놓거나 가볍게 유지하세요':(modality==='touch'?TOUCH:KEY)[suggestedControl()]??'';if(prompt.textContent!==s)prompt.textContent=s;};
  on(window,'keydown',e=>{if(/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Digit[123])$/.test(e.code)){modality='key';inputText();}},{capture:true,passive:true});
  on(window,'pointerdown',e=>{if(e.pointerType==='touch'||e.pointerType==='pen'){modality='touch';inputText();}},{capture:true,passive:true});
  // 안내가 뜨자마자 조작 중이던 손가락이 '시작'을 누르지 않게 새로 누른 입력만, 그것도 0.35초 뒤부터 받는다(제안). 차는 그동안 멈춰 있다.
  let heldSince=0;
  const press=()=>{
    if(!current?.staged||finished||performance.now()-heldSince<350)return false;
    return current.failed?onRetry():current.canBegin?onBegin():false;
  };
  on(go,'click',press);
  on(choices,'click',e=>{const id=e.target.closest('button')?.dataset.choice;if(id)onChoose(id);});
  // 출발 수업(pedalBegin=false)은 시작하려고 누른 가속이 곧바로 부정 출발이 되지 않게 '시작' 버튼·Enter 로만 연다
  on(window,'pointerdown',e=>{if(current?.canBegin&&current.pedalBegin&&e.target instanceof Element&&e.target.closest('#pads [data-control]'))press();},{capture:true,passive:true});
  on(window,'keydown',e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||!current?.staged)return;
    if(e.code==='Enter'&&!(document.activeElement?.closest?.('.ac-coach'))){if(press())e.preventDefault();}
    else if(current.canBegin&&current.pedalBegin&&/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code))press();
  },{passive:false});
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
    finished=true;const saved=store.complete(n);markControl(null);box.remove();ribbon.remove();root.dataset.academyCompleted='';const result=el('section','ac-done');
    const passCount=store.snapshot().rows.filter(s=>s==='completed').length;
    result.setAttribute('aria-label',n===8?'교육 수료':'수업 완료');result.dataset.scroll='';
    result.append(el('small','academy-kicker','DRIVING ACADEMY　/　'+(n===8?'FINAL TEST':'CHECKPOINT')),
      el('small','ac-complete-tag',passCount===8?'DRIVER ACADEMY LICENSE · ISSUED':tag+' · COMPLETE'),
      el('h2','',n===8?'교육 수료':title+' 완료'),
      el('p','',n===8?'이제 첫 시즌에 도전할 준비가 되었습니다.':'바로 다음 수업을 시작하거나 이 구간을 다시 달릴 수 있어요.'));
    if(n===8&&passCount<8)result.append(el('p','ac-license-remaining','현재 '+passCount+' / 8 수료 · 라이선스는 8개 수업을 모두 수료하면 발급됩니다.'));
    if(Array.isArray(detail)&&detail.length){const ul=el('ul','ac-result-list');ul.append(...detail.map(t=>el('li','',t)));result.append(ul);}
    else if(detail?.length)result.append(el('p','ac-result-detail',detail));
    const nav=el('nav','academy-actions');
    if(n===8)nav.append(link('시즌 시작','./season.html#new','academy-btn primary'),link('빠른 경기','./ag07.html','academy-btn'),link('메인 메뉴','./season.html','academy-btn'));
    else nav.append(link('다음 수업',lessonHref(n+1),'academy-btn primary'));
    nav.append(link('다시 도전',path,'academy-btn'),link('수업 목록','./academy.html','academy-btn'));
    result.append(nav);if(saved!=='local')result.append(el('small','ac-save-warning',saved==='tab'?'기기 저장이 차단되어 이 탭에만 보관했습니다.':'기기에 저장할 수 없습니다. 페이지를 나가면 이 기록이 사라질 수 있어요.'));
    root.append(result);result.querySelector('a')?.focus({preventScroll:true});disposals.push(()=>result.remove());
  }
  let cardKey='',overlayNote=null;
  function updateStaged(state){
    set(step,'연습 '+state.stageNo+' / '+state.stageCount);step.hidden=false;
    const waiting=state.holding||state.failed;
    const key=[state.stageNo,state.holding,state.failed,state.note,state.goal].join('|');
    if(key!==cardKey){
      cardKey=key;heldSince=performance.now();
      box.toggleAttribute('data-hold',waiting);box.toggleAttribute('data-failed',state.failed);
      set(goal,state.failed?'다시 해 볼까요?':state.goal);
      set(cue,state.failed?'다시 도전할 수 있어요':state.holding?state.name:state.goal);set(cueEn,state.mode);
      ribbon.hidden=state.failed;card.hidden=!waiting;task.hidden=foot.hidden=waiting;
      note.hidden=!waiting||!state.note;set(note,state.note);
      brief.replaceChildren(...(state.failed?[state.goal]:state.brief??[]).map(t=>el('p','',t)));
      choices.hidden=!state.choices;
      choices.replaceChildren(...(state.choices??[]).map(c=>{const b=el('button','',c.label);b.type='button';b.dataset.choice=c.id;return b;}));
      go.hidden=!(state.failed||state.canBegin);set(go,state.failed?'이 단계 다시':'시작');
      card.scrollTop=0;
    }
    if(!waiting){
      set(live,state.info||state.goal);set(unit,state.mode);set(action,state.quiet?'안내 없이 달려 보세요':state.hint);
      if(Number(meter.getAttribute('value'))!==state.progress||!meter.hasAttribute('value'))meter.value=state.progress;
      if(state.quiet)set(prompt,'');else inputText();
    }
    set(extra,state.hint);
    markControl(waiting?null:state.control);
    if(state.pickerNote){
      if(!pickerTools)equipInstructions();
      if(pickerTools){overlayNote=pickerTools.nextElementSibling;set(overlayNote,'연습 '+state.stageNo+' / '+state.stageCount+' · '+state.pickerNote);}
    }
  }
  return {
    update(state) {
      if(!state||finished)return;
      current=state;if(state.done){done(state.detail);return;}
      if(state.staged){updateStaged(state);return;}
      if((n===5||n===8)&&!pickerTools)equipInstructions();
      if(state.failed){
        if(box.dataset.failed)return;
        box.dataset.failed='true'; tools.open=true;
        set(cue,'다시 도전할 수 있어요');set(cueEn,'Retry this lesson or return to the hub');
        set(live,'목표 미달성');set(unit,'RETRY AVAILABLE');set(action,state.goal);
        extra.textContent='이 수업만 다시 시작하거나 건너뛸 수 있어요.';
        prompt.textContent='다시 도전 또는 건너뛰기';markControl(null);return;
      }
      if(previousPhase!==state.phase){previousPhase=state.phase;since=state.tick??0;box.removeAttribute('data-idle');}
      if(state.tick-since>=60*12)box.dataset.idle='1';
      const step=drill.steps[state.phase]??drill.steps[0], total=state.stageCount??drill.steps.length;
      if(n===4&&state.waitingForManual){
        set(cue,'준비되면 [ACCEL]을 누르세요');set(cueEn,'Press and hold ACCEL when ready');
        set(action,'수동 가속으로 시작하세요');
      }else{set(cue,step[0]);set(cueEn,step[1]);set(action,step[2]);}
      const dist=state.targetDistanceM;
      if(Number.isFinite(dist)&&((n===1&&state.phase===3)||n===3)){
        const metres=Math.max(0,Math.ceil(dist)),area=n===1?'정지 구역':(['제동 구역','코너 정점','탈출 구간'][state.phase]??'목표 구간');
        set(live,state.targetInside?area+' 안':area+'까지 '+metres+'m');set(unit,state.targetInside?'INSIDE TARGET ZONE':'TARGET ZONE: '+metres+'m');
      }else if(n===6||n===7){
        const info=state.hint?.split(' · ').at(-1);
        set(live,info&&info!==state.hint?info:state.goal);set(unit,n===6?'HIGH-SPEED TIME / ENGINE':'CLEAN RECOVERY DISTANCE');
      }else{
        set(live,state.goal||title);set(unit,'OBJECTIVE '+String(Math.min(state.phase+1,total)).padStart(2,'0')+' / '+String(total).padStart(2,'0'));
      }
      const value=Math.max(0,Math.min(1,Number.isFinite(state.progress)?state.progress:state.phase/total));
      if(Number(meter.getAttribute('value'))!==value||!meter.hasAttribute('value'))meter.value=value;
      if(extra.textContent!==state.hint)extra.textContent=state.hint||'실수해도 같은 수업만 다시 시작할 수 있어요.';
      // Hint is repeated in-place, not a modal. Blocked storage never blocks driving.
      const label=box.dataset.idle && state.hint?'힌트 보기 · 수업 도구':'수업 도구';
      if (tools.firstElementChild.textContent!==label)tools.firstElementChild.textContent=label;
      inputText();
      markControl(suggestedControl());
    },
    dispose(){for(const d of disposals)d();box.remove();ribbon.remove();brand.remove();restart.remove();markControl(null);delete root.dataset.academyLesson;delete root.dataset.academyCompleted;}
  };
}
