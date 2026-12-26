// O1 presentation only. The authority owns the two car IDs; renderer reads the motion
// adapter once per frame. No race loop, offline progress, saved cosmetics or AI is created.
import {loadAG07Pack} from '../render/3d/ag07-pack.js';
import {createHarborScene} from '../render/3d/harbor-scene.js';
import {poseAt} from '../sim/track.js';
import {DEFAULT_PERSON} from './o1-people.js';
import {mountO1RaceHud} from './o1-race-hud.js';
import {mountO1Augments} from './o1-augments.js';
import {createAG07Audio} from '../ui/ag07-audio.js';
import {createKeyState,KEYMAP} from '../input/key-state.js';
import {createPointerTracker} from '../input/pointer-tracker.js';
import {combineInputs} from '../input/combine.js';
import {bindTouchButtons,isGameKey} from '../input/dom-bindings.js';
import {rollStep} from './o1-motion.js';
import {finishPanel} from './o1-finish-clock.js';
import {createAutoQuality,createNetWatch,troubleText} from './o1-auto-quality.js';

const $=id=>document.getElementById(id), ZERO=Object.freeze({steer:0,throttle:0,brake:0,steerHeld:false});
const drivable=phase=>phase==='RACING'||phase==='RESUME';
let pageControls;

// Page-lifetime touch bindings and stale-touch reconciliation are the official driver's.
// Only the current scene consumes transitions. A new welcome never stacks DOM listeners.
function controls(){
  if(pageControls)return pageControls;
  const pads=$('o1-controls'),keys=createKeyState(),pointers=createPointerTracker();
  let owner=null,last=ZERO;
  const changed=()=>{
    if(!owner?.allowed())return;
    const a=keys.pressed(),b=pointers.pressed(),next=combineInputs(a,b);
    next.steerHeld=a.has('left')||a.has('right')||b.has('left')||b.has('right');
    for(const btn of pads.querySelectorAll('button'))btn.classList.toggle('on',a.has(btn.dataset.control)||b.has(btn.dataset.control));
    if(Object.keys(ZERO).some(k=>last[k]!==next[k])){last=next;owner.input(next);}
  };
  const touch=bindTouchButtons(pads,pointers,changed);
  function clear(){
    keys.clearAll();touch.clear();
    for(const b of pads.querySelectorAll('button.on'))b.classList.remove('on');
    const hadInput=last!==ZERO&&Object.keys(ZERO).some(k=>last[k]!==ZERO[k]);last=ZERO;
    if(hadInput)owner?.input(ZERO);
  }
  window.addEventListener('keydown',e=>{
    if(!owner?.allowed()||e.repeat||!isGameKey(e)||!Object.hasOwn(KEYMAP,e.code))return;
    e.preventDefault();keys.keyDown(e.code);changed();
  });
  window.addEventListener('keyup',e=>{if(keys.keyUp(e.code))changed();});
  for(const evt of ['blur','pagehide','pageshow','orientationchange'])window.addEventListener(evt,clear);
  window.screen?.orientation?.addEventListener?.('change',clear);
  document.addEventListener('visibilitychange',clear);
  pageControls={clear,sample:()=>last,attach(o){clear();owner=o;return ()=>{if(owner===o){clear();owner=null;}};}};
  return pageControls;
}

// 8대 경기의 두 사람은 car-0·car-1이다. 싱글의 색·팀 표에는 car-0(플레이어) 자리가 하나뿐이라
// 화면에서만 내 차를 car-0, 상대를 car-1로 바꿔 부른다. 서버에 보내는 ID는 그대로다.
export function o1Lineup(selfId,size=2){
  const ids=size===8?Array.from({length:8},(_,i)=>'car-'+i):['car-1','car-2'];
  if(!ids.includes(selfId)||(size===8&&!['car-0','car-1'].includes(selfId)))throw new Error('Unknown O1 seat');
  const humanId=size===8?(selfId==='car-0'?'car-1':'car-0'):ids.find(id=>id!==selfId);
  const show=id=>size!==8?id:id===selfId?'car-0':id===humanId?'car-1':id;
  return {humanId,others:ids.filter(id=>id!==selfId),show};
}

export async function createO1View({selfId,size=2,trackId,track,trackDef,laps,onInput,readFrame,onRenderSubmitted=()=>{},onFault=()=>{},isCurrent=()=>true,augments=null,me=DEFAULT_PERSON,rival=null,quality=createAutoQuality()}){
  const {humanId,others:otherIds,show}=o1Lineup(selfId,size),artPack=await loadAG07Pack(trackId);
  if(!isCurrent())throw new Error('O1 view superseded');
  const stage=$('o1-stage'),canvas=$('o1-canvas'),signals=$('o1-lights'),message=$('o1-message'),rearSlot=$('o1-rear');
  const cameraButton=$('o1-camera'),soundButton=$('o1-sound'),rearButton=$('o1-rear-toggle');
  // Geometry creation calls pose callbacks before the first snapshot. Do not draw this seed
  // pose: the first frame is presented only after two authoritative cars have arrived.
  const start=poseAt(track,0);
  let player={...start,id:selfId,speed:0},rivals=otherIds.map(id=>({...start,id:show(id),roll:0}));
  const rolls=new Map(otherIds.map(id=>[id,0]));let ownRoll=0,rivalSeat=null,phase='LOBBY',disposed=false,req=0,previous=0,hudAt=-Infinity,frames=0,rearBox=null;
  let go=false,lit=0,goUntil=0,resumeUntil=0,note='',cue=null,lastSelfRecovery=null,latestTick=null;
  let idleSelf=null,idleRival=null,finishClock=null;
  let showRear=true,wantSound=true,unlocking=false,contextLost=false,dirty=true;
  const scene=createHarborScene(canvas,{maxDpr:1.5,playerLivery:me.livery,playerHelmet:me.helmet,track,view:'cockpit',artPack,boards:artPack.filterBrakeBoards?artPack.filterBrakeBoards(trackDef?.brakeBoards??null):trackDef?.brakeBoards??null,
    player:{id:show(selfId),pose:()=>player,speed:()=>player.speed||0,steer:()=>player.steer||0,roll:()=>ownRoll,ghost:()=>!!player.done},
    rivals:{ids:otherIds.map(show),poses:()=>rivals,skinned:show(humanId)}});
  const hud=mountO1RaceHud({root:$('view3d'),track,selfId:show(selfId),rivalIds:otherIds.map(show),humanId:show(humanId),laps}),audio=createAG07Audio(),input=controls();
  const mountCards=()=>augments&&size===8?mountO1Augments({root:$('view3d'),ownedNode:hud.ownedNode,rivalNode:$('o1-rival-cards'),store:augments,rivalId:humanId,laps:laps()}):null;
  let cards=mountCards();
  // 상대의 닉네임·스킨·헬멧. 상대가 나중에 들어와도 장면을 다시 열지 않고 입힌다.
  let rivalWorn=null;
  function setRival(person){
    const p=person??DEFAULT_PERSON,name=person?person.nickname:'상대';
    $('o1-rival-name').textContent=$('o1-rival-name').title=name;hud.setRival(name);
    const key=p.livery+'|'+p.helmet;if(key===rivalWorn)return;
    rivalWorn=key;scene.setRivalLook(p);dirty=true;
  }
  const off=input.attach({allowed:()=>!disposed&&!contextLost&&drivable(phase)&&!document.hidden,input:onInput});
  const listeners=new AbortController(),listen=(el,type,fn,opt={})=>el.addEventListener(type,fn,{...opt,signal:listeners.signal});
  const net=createNetWatch(),trouble=$('o1-trouble'),clockText=$('o1-finish-clock');
  const showText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  // 완주·카운트다운 큰 글자. 바뀐 때만 다시 쓴다.
  function drawFinish(v){
    showText(clockText.children[0],v?.big??'');showText(clockText.children[1],v?.small??'');
    clockText.hidden=!v;if(v&&clockText.dataset.kind!==v.kind)clockText.dataset.kind=v.kind;clockText.toggleAttribute('data-urgent',!!v?.urgent);
  }
  stage.dataset.self=selfId;stage.dataset.view=scene.view;stage.dataset.phase=phase;
  stage.removeAttribute('data-rendered');
  function setView(v){
    if(v!=='tcam'&&v!=='cockpit')return;
    dirty=true;scene.setView(v);stage.dataset.view=v;showText(cameraButton,v==='tcam'?'T-Cam':'콕핏');
    cameraButton.setAttribute('aria-label',v==='tcam'?'현재 T-Cam · 콕핏으로 전환':'현재 콕핏 · T-Cam으로 전환');
  }
  function resize(){
    if(disposed||contextLost)return;
    dirty=true;const rect=canvas.getBoundingClientRect();scene.resize(Math.max(1,rect.width),Math.max(1,rect.height),Math.min(window.devicePixelRatio||1,quality.cap));
    const box=$('view3d-rear-mirror').getBoundingClientRect();
    rearBox=box.width>=60?{x:box.left-rect.left,y:rect.bottom-box.bottom,width:box.width,height:box.height}:null;
  }
  function clearInput(){input.clear();}
  function setPhase(next){
    if(next===phase)return;
    if(!(drivable(phase)&&drivable(next)))clearInput();
    dirty=true;phase=next;stage.dataset.phase=phase;net.reset();quality.pause();
    if(!drivable(phase)){audio.setActive(false);signals.hidden=true;goUntil=0;note='';}
  }
  function setSignal(s){
    if(Array.isArray(s?.seats))rivalSeat=s.seats.find(x=>x.carId!==selfId)??null;
    // An applied receipt can enter RESUME without a snapshot: physics/snapshots
    // are frozen for the entire countdown. Its server deadline is sufficient.
    if(s?.phase==='RESUME'&&Number.isFinite(s.serverNow)&&Number.isFinite(s.deadline))resumeUntil=performance.now()+Math.max(0,s.deadline-s.serverNow);
    if(typeof s?.go!=='boolean')return;
    const n=Number.isInteger(s.lights)?Math.max(0,Math.min(5,s.lights)):0;
    if(!s.go&&n>lit&&n>0)cue={kind:'red',lit:n,token:'grid-'+n};
    if(!go&&s.go&&frames>0&&lit>0)goUntil=performance.now()+800;
    lit=n;go=s.go;
    if(go&&phase==='RACING'&&Number.isFinite(s.serverNow))net.snapshot(performance.now(),s.serverNow);
  }
  function unlock(e){
    if(!e.isTrusted||!wantSound||unlocking||document.hidden||audio.status().enabled)return;
    unlocking=true;void audio.enable().finally(()=>{unlocking=false;});
  }
  listen(document,'pointerdown',unlock,{capture:true});listen(document,'keydown',unlock,{capture:true});
  listen(cameraButton,'click',()=>setView(scene.view==='cockpit'?'tcam':'cockpit'));
  listen(soundButton,'click',e=>{wantSound=!wantSound;soundButton.setAttribute('aria-pressed',String(wantSound));wantSound?unlock(e):audio.disable();});
  const setRear=on=>{showRear=on;rearSlot.hidden=!showRear;$('view3d-left-hud').toggleAttribute('data-rear',showRear);rearButton.setAttribute('aria-pressed',String(showRear));scene.resetRearMirror();resize();};
  listen(rearButton,'click',()=>{if(!showRear)quality.keepMirror();setRear(!showRear);});
  listen(window,'resize',resize);listen(document,'visibilitychange',()=>{clearInput();previous=0;quality.pause();net.reset();if(document.hidden)audio.setActive(false);});
  listen(canvas,'webglcontextlost',e=>{e.preventDefault();contextLost=true;clearInput();audio.setActive(false);stage.removeAttribute('data-rendered');onFault('그래픽 연결이 중단되었습니다. 화면을 다시 열어 같은 좌석으로 재접속하세요.');});
  listen(canvas,'webglcontextrestored',()=>{contextLost=false;resize();previous=0;});
  const ro=new ResizeObserver(resize);ro.observe(stage);ro.observe($('view3d-rear-mirror'));
  soundButton.setAttribute('aria-pressed','true');setRear(!quality.state().mirrorOff); // 앞 경기에서 자동으로 껐으면 새 화면에서도 끈 채로 시작한다
  setView('cockpit');resize();
  function frame(now){
    if(disposed)return;
    req=requestAnimationFrame(frame);
    if(document.hidden||contextLost||phase==='OFFLINE')return;
    const state=readFrame(now),p=state?.self,rows=p?otherIds.map(id=>state.others.find(c=>c.id===id)):[];
    if(!p||rows.some(r=>!r))return;
    const dt=previous?Math.max(0,Math.min(.1,(now-previous)/1000)):0;previous=now;
    // In lobby, picks and countdown the world is frozen: update HUD and audio,
    // but do not enqueue the identical AG07/rear GPU work on every refresh.
    if(p.x!==player.x||p.y!==player.y||p.heading!==player.heading||rows.some((r,i)=>r.x!==rivals[i].x||r.y!==rivals[i].y||r.heading!==rivals[i].heading))dirty=true;
    // Wheel roll is visual distance, never an input to the authority or lap progression.
    if(phase==='RACING'){ownRoll+=rollStep(player,p,dt);rows.forEach((r,i)=>rolls.set(r.id,rolls.get(r.id)+rollStep(rivals[i],r,dt)));}
    player=p;latestTick=state.tick;
    rivals=rows.map(r=>({...r,id:show(r.id),roll:rolls.get(r.id),ghost:!!r.done}));
    if(lastSelfRecovery!==p.recoveries){scene.resetRearMirror();lastSelfRecovery=p.recoveries;}
    const live=phase==='RACING'&&go;
    if(live){
      // 그리기 전에 바꾼다. 그린 뒤 크기를 바꾸면 한 장이 검게 비친다.
      const change=quality.frame(now,{dpr:window.devicePixelRatio||1,hasMirror:showRear&&!!rearBox});
      if(change==='resolution')resize();else if(change==='mirror')setRear(!quality.state().mirrorOff);
      showText(trouble,troubleText(net.frame(now),quality.note(now)));
    }else{quality.pause();showText(trouble,'');}
    if(dirty||live){
      scene.frame(dt,showRear&&rearBox?{now,fps:20,box:rearBox}:null);hud.move(p,rivals);dirty=false; // 3D·후방 거울·미니맵이 같은 위치를 쓴다
      frames++;onRenderSubmitted(now);if(frames===1||!stage.hasAttribute('data-rendered'))stage.dataset.rendered='ag07';
    }
    const raw=input.sample();audio.update({active:phase==='RACING'&&wantSound,view:scene.view,player:p,rivals,
      speed:p.speed,throttle:raw.throttle,brake:raw.brake,steer:raw.steer,surface:p.surface,launchLocked:!go,cue});cue=null;
    if(now-hudAt<90)return;hudAt=now;
    hud.update(p,rivals,{go,tick:state.tick,phase,view:scene.view});
    // 발동 소리는 출발 신호 소리에 양보한다.
    const heard=cards?.update({live:phase==='RACING'&&go&&!p.done,now,tick:state.tick});if(heard)cue??=heard;
    const rivalInput=rows.find(r=>r.id===humanId).input||ZERO;
    showText($('o1-rival-act'),(rivalSeat?.out?'기권 (AI 운전)':rows.find(r=>r.id===humanId).done?'완주':rivalSeat&&!rivalSeat.connected?'끊김 (AI 운전)':idleRival?.state==='ai'?'조작 없음 (AI 운전)':(rivalInput.steer<0?'◀ ':rivalInput.steer>0?'▶ ':'')+(rivalInput.brake?'제동':rivalInput.throttle?'가속':'타력')));
    signals.hidden=phase!=='RACING'||go;Array.from(signals.children).forEach((d,i)=>d.classList.toggle('lit',i<lit));
    drawFinish(phase==='RACING'?finishPanel(finishClock,{tick:state.tick,done:!!p.done,rank:p.rank,name:$('o1-rival-name').textContent}):null);
    const status=note||(p.done&&phase==='RACING'?'':idleSelf?.state==='ai'?'AI가 대신 운전 중 · 조작하면 바로 돌려받아요':
      idleSelf?.state==='warn'?(idleSelf.why==='blocked'?'벽에 막혀 있어요 · ':'조작이 없어요 · ')+Math.max(1,Math.ceil((idleSelf.until-now)/1000))+'초 뒤 AI가 대신 운전해요':p.awaitRelease&&go&&!p.launched?'가속을 놓고 다시 누르세요':phase==='RESUME'&&resumeUntil>now?'재개 '+Math.ceil((resumeUntil-now)/1000):now<goUntil?'GO':'');
    showText(message,status);
  }
  setRival(rival);
  req=requestAnimationFrame(frame);
  // Requested only through the check=1 browser probe; no renderer stats query in the draw loop.
  let visualBuild=null;
  function artEvidence(){
    if(!frames||visualBuild)return visualBuild;
    const s=scene.stats(),detail=s.artDetail;
    visualBuild={pack:s.art,body:detail?.vehicles?.authorship,mounted:detail?.vehicles?.mounted,
      cockpitTriangles:detail?.cockpit?.triangles,boards:detail?.landscape?.brakingDistance?.boards,
      halo:s.car.pillar.opacity,helmet:s.car.playerHelmet,livery:s.car.playerLivery};
    return visualBuild;
  }
  // 진단용. 화면 크기(CSS px)와 실제로 그리는 해상도.
  const screen=()=>({width:Math.round(canvas.clientWidth),height:Math.round(canvas.clientHeight),ratio:window.devicePixelRatio||1,renderWidth:canvas.width,renderHeight:canvas.height,mirror:showRear&&!!rearBox,...quality.state()});
  return {trackId,screen,setView,clearInput,setRival,
    // 경기 길이만 바뀌면 3D 장면은 두고 카드 설명만 새 길이로 다시 붙인다.
    lapsChanged(){cards?.destroy();cards=mountCards();},setPhase,setSignal,setIdle(m){idleSelf=m.get(selfId)??null;idleRival=m.get(humanId)??null;},setFinishClock(clock){finishClock=clock;},setStatus(text){note=String(text??'');},
    stats:()=>({frames,tick:latestTick,selfId,phase,view:scene.view,rendered:frames>0,art:artPack.id,visualBuild:artEvidence(),rivalLook:frames?scene.stats().car.rivalLook:null,self:{...player},
      others:rivals.map(p=>({...p})),input:{...input.sample()}}),
    dispose(){
      if(disposed)return;disposed=true;off();listeners.abort();ro.disconnect();cancelAnimationFrame(req);audio.dispose();
      scene.resetRearMirror();scene.disposeDriverAppearance();scene.renderer.dispose();scene.renderer.forceContextLoss();
      // A later room gets its own canvas/context; never initialize WebGL on an explicitly lost canvas.
      canvas.replaceWith(canvas.cloneNode(false));stage.removeAttribute('data-rendered');stage.removeAttribute('data-self');stage.dataset.phase='LOBBY';
      signals.hidden=true;showText(message,'');showText(trouble,'');drawFinish(null);cards?.destroy();hud.destroy();rearSlot.hidden=false;
    }};
}
