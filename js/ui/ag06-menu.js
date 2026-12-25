// AG06 presentation only. The host owns the simulation's paused state,
// settings, and navigation. Menu activation never reads/regenerates the race.
const NS='http://www.w3.org/2000/svg';
const PATHS=Object.freeze({
  play:'M8 5l12 7-12 7z', arrow:'M9 6l6 6-6 6', back:'M15 5l-7 7 7 7M8 12h12',
  owned:'M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 9v9m-8-14 8 5 8-5m-12-2 8 5',
  settings:'M6 4v16M12 4v16M18 4v16M3 9h6m0 6h6m0-8h6',
  restart:'M4 11a8 8 0 1 1 1.9 6.2M4 5v6h6',
  main:'M4 11 12 4l8 7v9h-5v-6H9v6H4Z',
  exit:'M10 4H5v16h5m3-8h8m-4-4 4 4-4 4',
  camera:'M3 6h14v12H3zm14 3 5-3v12l-5-3',
  gas:'M12 3 5 13h6l-1 8 9-11h-6l1-7Z',
  map:'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2Zm5-2v14m6-12v14',
  rear:'M3 9l3-3h12l3 3v7l-3 2H6l-3-2Zm4 4h4m-2-2-2 2 2 2m8-3h-4m2-2 2 2-2 2',
  pads:'M8 4v16m-3-13h6m-6 5h6m-6 5h6m5-11h4v12h-4Z',
  hud:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 9h8m-8 3h8m-8 3h4',
  fps:'M3 18a9 9 0 1 1 18 0M12 7v2m-6 4 1.5 1m10.5-1-1.5 1M12 18l4-6',
  warning:'M12 4 3 20h18Zm0 6v4m0 3h.001',
  pause:'M9 5v14m6-14v14',
  sound:'M3 9v6h4l5 4V5L7 9Zm13-1a5 5 0 0 1 0 8m3-10a9 9 0 0 1 0 12',
  motion:'M4 8h12m-9 4h11m-7 4h9',
});
const TITLES={home:'일시정지',owned:'보유 증강',settings:'설정',restart:'경기 재시작',
  return:'2D 화면으로',main:'메인 메뉴'};
const KNOWN=new Set(Object.keys(TITLES));
const BASE=Object.freeze({camera:'tcam',autoAccel:false,minimap:true,rearView:false,
  touchControls:true,hudSize:'standard',fps:false});
const COMMANDS=Object.freeze([
  {key:'camera',title:'카메라 시점',icon:'camera',options:[['tcam','T-Cam'],['cockpit','콕핏']]},
  {key:'autoAccel',title:'자동 가속',icon:'gas'},
  {key:'minimap',title:'미니맵',icon:'map'},
  {key:'rearView',title:'실시간 후방 화면',icon:'rear'},
  {key:'touchControls',title:'화면 조작 버튼',icon:'pads'},
  {key:'hudSize',title:'HUD 크기',icon:'hud',options:[['standard','기본'],['compact','작게']]},
  {key:'fps',title:'FPS 표시',icon:'fps'},
]);
const modifier=e=>e.ctrlKey||e.altKey||e.metaKey;
const codeOf=e=>e.code||e.key;
const activation=e=>e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter'
  ?'enter':e.key===' '||e.key==='Spacebar'||e.code==='Space'?'space':null;
const escape=e=>e.key==='Escape'||e.code==='Escape';
const tab=e=>e.key==='Tab'||e.code==='Tab';
const textOf=x=>typeof x==='string'?x:'';
function element(d,tag,cls,text){
  const n=d.createElement(tag);
  if(cls)n.className=cls;
  if(text)n.textContent=text;
  return n;
}
function symbol(d,id){
  const n=d.createElementNS(NS,'svg');
  n.setAttribute('viewBox','0 0 24 24');
  n.setAttribute('class','ag06-menu-symbol');
  n.setAttribute('width','24');n.setAttribute('height','24');
  n.setAttribute('aria-hidden','true');n.setAttribute('focusable','false');
  n.setAttribute('fill','none');n.setAttribute('stroke','currentColor');
  n.setAttribute('stroke-width','1.8');n.setAttribute('stroke-linecap','round');n.setAttribute('stroke-linejoin','round');
  const p=d.createElementNS(NS,'path');
  p.setAttribute('d',PATHS[id]||PATHS.arrow);
  if(id==='play')p.setAttribute('fill','currentColor');
  n.append(p);
  return n;
}
export {symbol as makeAG06MenuSymbol};
function control(d,action,label,icon,cls=''){
  const b=element(d,'button','ag06-menu-control '+cls);
  b.type='button';b.dataset.ag06Action=action;
  if(icon)b.append(symbol(d,icon));
  b.append(element(d,'span','ag06-menu-control-text',label));
  return b;
}
function actionNode(target){
  return target?.closest?.('button')??null;
}
function focus(el){
  if(el?.isConnected&&!el.disabled&&!el.hidden)try { el.focus({preventScroll:true}); } catch { el.focus(); }
}
function buttonEnabled(el){
  return el?.isConnected&&!el.disabled&&!el.closest('[hidden]');
}

export function createAG06Menu({cardSlots=4,host,onResume,onSetting,onRestart,onReturn,onMain,onPage,createDetails,
  trackName='HARBOR RING',backToCourses=false,backToSeason=false,backToAcademy=false,free=false,practice=false,extraSettings=[]}){
  const base={...BASE,...Object.fromEntries(extraSettings.filter(row=>!row.action).map(row=>[row.key,row.initial]))};
  const commands=[...COMMANDS,...extraSettings];
  const returnTitle=backToAcademy?'교육 목록으로':backToSeason?'시즌 일정으로':backToCourses?'서킷 선택으로':TITLES.return;
  const leaveTo=(name,place)=>name==='main'?'메인 메뉴로':place;
  const titles=free?{...TITLES,restart:'처음부터 다시 주행'}:TITLES;
  if(!host?.ownerDocument)throw new TypeError('AG06 menu requires the race host');
  const d=host.ownerDocument,w=d.defaultView;
  const node=element(d,'dialog','ag06-menu');
  node.id='ag06-pause-menu';
  node.hidden=true;
  node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');
  node.setAttribute('aria-labelledby','ag06-menu-title');
  node.setAttribute('aria-describedby','ag06-menu-paused-state');
  const shell=element(d,'div','ag06-menu-shell');
  const cap=element(d,'header','ag06-menu-head');
  const bars=element(d,'span','ag06-menu-stripes');
  bars.setAttribute('aria-hidden','true');
  bars.append(element(d,'i'),element(d,'i'),element(d,'i'));
  const brand=element(d,'div','ag06-menu-brand');
  brand.append(bars,element(d,'span','ag06-menu-wordmark','AUGMENT GP'));
  const track=element(d,'span','ag06-menu-track',trackName);
  const strip=element(d,'div','ag06-menu-strip');strip.append(brand,track);
  const titleRow=element(d,'div','ag06-menu-title-row');
  const title=element(d,'h2',null,TITLES.home);title.id='ag06-menu-title';title.tabIndex=-1;
  const goBack=control(d,'back','뒤로','back','ag06-menu-back');
  goBack.hidden=true;goBack.setAttribute('aria-label','일시정지 메뉴로 돌아가기');
  titleRow.append(title,goBack);cap.append(strip,titleRow);

  const scroll=element(d,'div','ag06-menu-scroll');
  scroll.setAttribute('data-scroll','');
  const pages={};
  for(const name of KNOWN){
    const panel=element(d,'section','ag06-menu-page ag06-menu-page-'+name);
    panel.dataset.ag06Page=name;panel.hidden=name!=='home';
    pages[name]=panel;scroll.append(panel);
  }
  const home=pages.home;
  const resume=control(d,'resume',free?'주행 재개':'경기 재개','play','ag06-menu-primary');
  resume.append(symbol(d,'arrow'));
  home.append(resume);
  const nav=element(d,'div','ag06-menu-home-links');
  const owned=control(d,'owned','보유 증강','owned');
  const ownedCount=element(d,'span','ag06-menu-count','0 / '+cardSlots);
  ownedCount.setAttribute('aria-hidden','true');
  owned.append(ownedCount);
  owned.hidden=practice;
  nav.append(owned,control(d,'settings','설정','settings'),
    control(d,'restart',titles.restart,'restart','ag06-menu-secondary'),
    control(d,'return',returnTitle,'exit','ag06-menu-secondary'),
    control(d,'main',titles.main,'main','ag06-menu-secondary'));
  home.append(nav);

  const settingsMount=element(d,'div','ag06-menu-settings');
  pages.settings.append(settingsMount);
  const settingNodes=new Map();
  for(const item of commands){
    const row=element(d,'div',item.options?'ag06-menu-setting ag06-menu-segment-row':'ag06-menu-setting');
    const label=element(d,'span','ag06-menu-setting-label');label.id='ag06-setting-'+item.key;
    label.append(symbol(d,item.icon),element(d,'span',null,item.title));
    if(item.action){
      row.classList.add('ag07-audio-action');
      const b=control(d,'setting-action',item.action,null,'ag06-menu-choice ag07-audio-test');
      b.dataset.ag06Setting=item.key;
      if(item.hint){
        const hint=element(d,'small','ag07-audio-hint',item.hint);
        hint.id='ag07-setting-hint-'+item.key;
        b.setAttribute('aria-describedby',hint.id);
        row.append(label,b,hint);
      }else row.append(label,b);
    }else if(item.options){
      const cluster=element(d,'div','ag06-menu-segment');
      cluster.setAttribute('role','group');cluster.setAttribute('aria-labelledby',label.id);
      const entries=new Map();
      for(const [value,name] of item.options){
        const b=control(d,'setting',name,null,'ag06-menu-choice');
        b.dataset.ag06Setting=item.key;b.dataset.ag06Value=value;
        cluster.append(b);entries.set(value,b);
      }
      row.append(label,cluster);
      settingNodes.set(item.key,{entries});
    }else{
      const toggle=control(d,'setting','끔',null,'ag06-menu-switch');
      toggle.dataset.ag06Setting=item.key;
      toggle.setAttribute('role','switch');toggle.setAttribute('aria-labelledby',label.id);
      const slide=element(d,'span','ag06-menu-switch-track');slide.setAttribute('aria-hidden','true');
      slide.append(element(d,'span','ag06-menu-switch-knob'));toggle.prepend(slide);
      row.append(label,toggle);
      settingNodes.set(item.key,{toggle,text:toggle.querySelector('.ag06-menu-control-text')});
    }
    settingsMount.append(row);
  }

  const detailsMount=element(d,'div','ag06-menu-details');
  pages.owned.append(detailsMount);
  const details=createDetails?.(detailsMount);
  const empty=details?null:element(d,'p','ag06-menu-empty','이번 경기에서 확인할 보유 증강이 없습니다.');
  if(empty)detailsMount.append(empty);
  for(const name of ['restart','return','main']){
    const panel=pages[name];
    const info=element(d,'div','ag06-menu-warn');
    info.append(symbol(d,'warning'),element(d,'p',null,
      name==='restart'&&backToAcademy?'현재 수업을 다시 시작합니다. 이전에 수료한 단계는 유지됩니다.':
      free?(name==='restart'?'출발 지점부터 다시 시작합니다. 이번 연습의 랩타임은 사라집니다.':leaveTo(name,'서킷 선택으로')+' 나가면 이번 연습의 랩타임은 사라집니다.'):
      name==='restart'?'처음부터 다시 시작하면 이번 경기 기록과 장착한 증강을 잃습니다.':
        backToAcademy?'다음 방문에는 이 수업의 시작 지점부터 다시 도전할 수 있습니다.':
        backToSeason?'마지막으로 저장된 랩 시작 지점부터 이어갈 수 있습니다. 그 뒤의 주행은 사라집니다.':
        leaveTo(name,backToCourses?'서킷 선택으로':'2D 화면으로')+' 나가면 이번 경기 진행과 장착한 증강을 잃습니다.'));
    const choices=element(d,'div','ag06-menu-confirm');
    choices.append(control(d,'back','취소',null,'ag06-menu-cancel'),
      control(d,name+'-confirm',name==='restart'?'다시 시작':name==='main'?'메인 메뉴로':returnTitle,null,'ag06-menu-danger'));
    panel.append(info,choices);
  }

  const foot=element(d,'footer','ag06-menu-foot');
  const pausedState=element(d,'span',null,free?'주행 시간 정지':'경기 시간 정지');pausedState.id='ag06-menu-paused-state';
  foot.append(symbol(d,'pause'),pausedState);
  const note=element(d,'span','ag06-menu-note');note.setAttribute('role','status');note.setAttribute('aria-live','polite');
  foot.append(note);
  shell.append(cap,scroll,foot);node.append(shell);host.append(node);

  let opened=false, listening=false, current='home', anchor=null, options={...base};
  let previousOwned=-1,settingsSerial=null,lastTouch=null,pointer=null,pointerSerial=0,nativeOpen=false;
  const heldKeys=new Map(), attempted=new Set();
  function update(settings,cards){
    if(settings&&typeof settings==='object'){
      for(const [key,init] of Object.entries(base)){
        const value=settings[key];
        if(typeof init==='boolean'&&typeof value==='boolean')options[key]=value;
        if(key==='camera'&&(value==='tcam'||value==='cockpit'))options[key]=value;
        if(settingNodes.get(key)?.entries?.has(value))options[key]=value;
      }
    }
    const serial=Object.values(options).join('|');
    if(serial!==settingsSerial){
      settingsSerial=serial;
      for(const [key,row] of settingNodes){
        const value=options[key];
        if(row.entries)for(const [key,b] of row.entries){
          const str=String(key===value);
          if(b.getAttribute('aria-pressed')!==str)b.setAttribute('aria-pressed',str);
        }
        if(row.toggle){
          const str=String(value);
          if(row.toggle.getAttribute('aria-checked')!==str)row.toggle.setAttribute('aria-checked',str);
          const label=value?'켬':'끔';
          if(row.text.textContent!==label)row.text.textContent=label;
        }
      }
    }
    if(Array.isArray(cards)){
      const cardsInRace=cards.length<=4?cards:cards.slice(0,4);
      if(previousOwned!==cardsInRace.length){
        previousOwned=cardsInRace.length;
        ownedCount.textContent=previousOwned+' / '+cardSlots;
        owned.setAttribute('aria-label','보유 증강 '+previousOwned+'개 / 최대 '+cardSlots+'개');
      }
      details?.update(cardsInRace);
    }
  }
  function flip(page,{moveFocus=true,notify=true}={}){
    if(!KNOWN.has(page))return;
    const changed=current!==page;
    current=page;node.dataset.page=page;
    title.textContent=page==='return'?returnTitle:titles[page];
    for(const [key,section] of Object.entries(pages))section.hidden=key!==page;
    goBack.hidden=page==='home';
    scroll.scrollTop=0;note.textContent='';
    if(moveFocus){
      if(page==='home')focus(resume);
      else if(page==='restart'||page==='return'||page==='main')focus(pages[page].querySelector('.ag06-menu-cancel'));
      else focus(title);
    }
    if(changed&&notify)onPage?.(page);
  }
  function escapeAction(){if(current==='home')onResume?.();else flip('home');}
  function caught(e,{skipDefault=false}={}){
    e.stopImmediatePropagation();
    if(!skipDefault)e.preventDefault();
  }
  function visibleControls(){
    return [...node.querySelectorAll('button:not([disabled]),[href],input,select,textarea,[tabindex="0"]')]
      .filter(x=>buttonEnabled(x)&&x.getClientRects().length);
  }
  const menuOwns=e=>e.target instanceof w.Node&&node.contains(e.target);
  function keydown(e){
    const code=codeOf(e);
    if(!code)return;
    if(!opened){
      if(!heldKeys.has(code))return;
      if(e.repeat){if(!modifier(e))caught(e);return;}
      // An un-repeated physical press after a focus/visibility transition is
      // fresh, even if that keyboard's release happened outside this document.
      heldKeys.delete(code);
      stopListeningWhenIdle();
      return;
    }
    if(modifier(e))return;
    if(tab(e)){
      const all=visibleControls(),i=all.indexOf(d.activeElement);
      if(all.length&&((e.shiftKey&&i<=0)||(!e.shiftKey&&(i<0||i===all.length-1)))){
        caught(e);focus(e.shiftKey?all.at(-1):all[0]);
      }else if(!menuOwns(e))caught(e,{skipDefault:true});
      return;
    }
    const kind=activation(e),acts=kind||escape(e),orig=actionNode(e.target);
    if(acts&&e.repeat){caught(e);return;}
    // Earlier game boundary listeners can consume the old native release.
    // A genuine nonrepeat start must not inherit a stale modal press.
    if(!e.repeat||!heldKeys.has(code)) heldKeys.set(code,{kind,orig:buttonEnabled(orig)?orig:null,page:current});
    if(escape(e)){caught(e);escapeAction();return;}
    // The modal keeps its native initial Enter/Space, arrow/scroll, and child
    // semantics. Ordinary inside events get fenced on the dialog's bubble,
    // not before they reach their focused button or assistive target.
    if(!menuOwns(e))caught(e,{skipDefault:true});
  }
  function keyup(e){
    const code=codeOf(e),press=heldKeys.get(code);
    if(!press){if(opened&&!modifier(e)&&!menuOwns(e))caught(e,{skipDefault:true});return;}
    heldKeys.delete(code);
    if(!opened){caught(e);stopListeningWhenIdle();return;}
    // Space clicks happen on release. If it began on a hidden control or a
    // previous page, don't synthesize activation on the newly focused button.
    const drift=press.kind==='space'&&(!press.orig||press.orig!==actionNode(e.target)||press.page!==current);
    if(drift)caught(e);
    else if(!menuOwns(e))caught(e,{skipDefault:true});
  }
  for(const type of ['keydown','keyup'])node.addEventListener(type,e=>{if(opened&&!modifier(e))e.stopPropagation();});
  function beginListening(){
    if(listening)return;
    listening=true;
    w.addEventListener('keydown',keydown,true);w.addEventListener('keyup',keyup,true);
  }
  function stopListeningWhenIdle(force=false){
    if(!listening||(!force&&(opened||heldKeys.size)))return;
    w.removeEventListener('keydown',keydown,true);w.removeEventListener('keyup',keyup,true);
    listening=false;
  }
  function actualOpen(){
    if(typeof node.showModal==='function'){
      try{node.showModal();nativeOpen=true;return;}
      catch{/* Detached/fallback pages still see the accessible dialog. */}
    }
    node.setAttribute('open','');
    nativeOpen=false;
  }
  function setOpen(open,{settings,cards,trigger,returnFocus=true}={}){
    update(settings,cards);
    if(Boolean(open)===opened)return;
    opened=Boolean(open);
    if(opened){
      anchor=trigger??d.activeElement;
      node.hidden=false;
      flip('home',{moveFocus:false});
      beginListening();
      actualOpen();
      focus(resume);
    }else{
      if(nativeOpen&&node.open)node.close();
      else node.removeAttribute('open');
      nativeOpen=false;
      node.hidden=true;
      if(returnFocus)focus(anchor);
      anchor=null;attempted.clear();pointer=null;
      stopListeningWhenIdle();
    }
  }
  const now=()=>w.performance?.now()??Date.now();
  node.addEventListener('pointerdown',e=>{
    pointer={at:now(),type:e.pointerType,id:e.pointerId,x:e.clientX,y:e.clientY,serial:++pointerSerial};
  },true);
  node.addEventListener('pointercancel',e=>{if(pointer?.id===e.pointerId)pointer=null;},true);
  node.addEventListener('click',e=>{
    // Touch-labeled click or WebKit's unlabeled/mouse-labeled compatibility
    // click after a trusted touch down. Preserve genuine mouse and AT clicks.
    if(e.detail===0||!opened||!actionNode(e.target))return;
    const t=now();
    const touch=e.pointerType==='touch'||(pointer?.type==='touch'&&t-pointer.at<700
      &&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<30);
    if(!touch){lastTouch=null;return;}
    const x=e.clientX,y=e.clientY,seq=pointer?.type==='touch'?pointer.serial:null;
    // Consecutive genuine touches on one setting remain two activations.
    // Suppress duplicate compatibility clicks for the same contact and a
    // same-place touch handoff across pages (where the target may have moved).
    if(lastTouch&&t-lastTouch.t<245&&Math.hypot(x-lastTouch.x,y-lastTouch.y)<24
      &&(lastTouch.page!==current||(seq!==null&&seq===lastTouch.seq))){caught(e);return;}
    lastTouch={t,x,y,seq,page:current};
  },true);
  node.addEventListener('click',e=>{
    if(!opened)return;
    const b=e.target?.closest?.('button[data-ag06-action]');
    if(!b||b.disabled)return;
    const cmd=b.dataset.ag06Action;
    if(cmd==='resume'){onResume?.();return;}
    if(cmd==='back'){flip('home');return;}
    if(KNOWN.has(cmd)&&cmd!=='home'){flip(cmd);return;}
    if(cmd==='restart-confirm'||cmd==='return-confirm'||cmd==='main-confirm'){
      const p=cmd.split('-')[0];
      if(current!==p||attempted.has(p))return;
      attempted.add(p);
      try{
        const outcome=p==='restart'?onRestart?.():p==='main'?onMain?.():onReturn?.();
        const report=v=>{if(v===false){attempted.delete(p);note.textContent='지금은 이 동작을 할 수 없습니다.';}};
        if(outcome&&typeof outcome.then==='function')Promise.resolve(outcome).then(report,()=>report(false));
        else report(outcome);
      }catch{
        attempted.delete(p);note.textContent='전환하지 못했습니다.';
      }
      return;
    }
    if(current!=='settings')return;
    if(cmd==='setting-action'){
      const key=b.dataset.ag06Setting;
      if(!commands.some(item=>item.key===key&&item.action))return;
      const result=onSetting?.(key,true,e);
      if(result===false)note.textContent='지금은 소리를 재생할 수 없습니다.';
      return;
    }
    if(cmd!=='setting')return;
    const key=b.dataset.ag06Setting;
    if(!Object.hasOwn(base,key))return;
    const value=typeof base[key]==='boolean'?!options[key]:textOf(b.dataset.ag06Value);
    if(value===options[key])return;
    try {
      const result=onSetting?.(key,value,e);
      if(result===false)note.textContent='지금은 이 설정을 변경할 수 없습니다.';
      else if(result&&typeof result==='object'&&typeof result.then!=='function')update(result);
    } catch {
      note.textContent='설정을 변경하지 못했습니다.';
    }
  });
  node.addEventListener('cancel',e=>{e.preventDefault();if(opened)escapeAction();});
  node.addEventListener('close',()=>{if(opened&&!node.open)actualOpen();});
  update(base,[]);
  return {
    node,setOpen,update,
    setNote(value){if(opened&&typeof value==='string')note.textContent=value;},
    isOpen:()=>opened,page:()=>current,
    dispose(){setOpen(false,{returnFocus:false});heldKeys.clear();stopListeningWhenIdle(true);details?.dispose?.();node.remove();},
  };
}
