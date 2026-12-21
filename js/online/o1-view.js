// O1 presentation only. The authority owns the two car IDs; renderer reads the motion
// adapter once per frame. No race loop, offline progress, saved cosmetics or AI is created.
import {loadAG07Pack} from '../render/3d/ag07-pack.js';
import {createHarborScene} from '../render/3d/harbor-scene.js';
import {poseAt} from '../sim/track.js';
import {buildMinimapGeometry} from '../ui/race-minimap.js';
import {createAG07Audio} from '../ui/ag07-audio.js';
import {createKeyState,KEYMAP} from '../input/key-state.js';
import {createPointerTracker} from '../input/pointer-tracker.js';
import {combineInputs} from '../input/combine.js';
import {bindTouchButtons,isGameKey} from '../input/dom-bindings.js';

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
    for(const btn of pads.querySelectorAll('button'))btn.toggleAttribute('data-held',a.has(btn.dataset.control)||b.has(btn.dataset.control));
    if(Object.keys(ZERO).some(k=>last[k]!==next[k])){last=next;owner.input(next);}
  };
  const touch=bindTouchButtons(pads,pointers,changed);
  function clear(){
    keys.clearAll();touch.clear();
    for(const b of pads.querySelectorAll('[data-held]'))b.removeAttribute('data-held');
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

function minimap(track,own,other){
  const geo=buildMinimapGeometry(track),map=$('o1-map').firstElementChild,svg=(tag,attrs)=>{
    const el=document.createElementNS(map.namespaceURI,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
  map.replaceChildren();map.setAttribute('viewBox','0 0 '+geo.width+' '+geo.height);
  map.append(svg('path',{d:geo.path,fill:'none',stroke:'#658697','stroke-width':4.2,'stroke-linejoin':'round'}));
  const dot=svg('circle',{r:3.6,fill:other==='car-1'?'#ff6f61':'#ff9f2f',stroke:'#06101a','stroke-width':1});
  const arrow=svg('path',{d:'M7 0 L-4 -3.7 L-2 0 L-4 3.7 Z',fill:own==='car-1'?'#ff6f61':'#ff9f2f',stroke:'white','stroke-width':.8});
  map.append(dot,arrow);
  return (p,r)=>{arrow.setAttribute('transform',`translate(${geo.x(p.x)} ${geo.y(p.y)}) rotate(${p.heading*180/Math.PI})`);
    dot.setAttribute('cx',geo.x(r.x));dot.setAttribute('cy',geo.y(r.y));};
}

export async function createO1View({selfId,track,trackDef,onInput,readFrame,onFault=()=>{},isCurrent=()=>true}){
  if(!['car-1','car-2'].includes(selfId))throw new Error('Unknown O1 seat');
  const otherId=selfId==='car-1'?'car-2':'car-1',artPack=await loadAG07Pack('harbor-ring');
  if(!isCurrent())throw new Error('O1 view superseded');
  const stage=$('o1-stage'),canvas=$('o1-canvas'),signals=$('o1-lights'),message=$('o1-message'),rearSlot=$('o1-rear');
  const cameraButton=$('o1-camera'),soundButton=$('o1-sound'),rearButton=$('o1-rear-toggle');
  // Geometry creation calls pose callbacks before the first snapshot. Do not draw this seed
  // pose: the first frame is presented only after two authoritative cars have arrived.
  const start=poseAt(track,0);
  let player={...start,id:selfId,speed:0},rivals=[{...start,id:otherId,roll:0}];
  let ownRoll=0,rivalRoll=0,phase='LOBBY',disposed=false,req=0,previous=0,hudAt=-Infinity,frames=0,rearBox=null;
  let go=false,lit=0,goUntil=0,resumeUntil=0,note='',cue=null,lastSelfRecovery=null,latestTick=null;
  let showRear=true,wantSound=true,unlocking=false,contextLost=false,dirty=true;
  const scene=createHarborScene(canvas,{maxDpr:1.5,track,view:'cockpit',artPack,boards:trackDef?.brakeBoards??null,
    player:{id:selfId,pose:()=>player,speed:()=>player.speed||0,steer:()=>player.steer||0,roll:()=>ownRoll,ghost:()=>!!player.done},
    rivals:{ids:[otherId],poses:()=>rivals}});
  const paintMap=minimap(track,selfId,otherId),audio=createAG07Audio(),input=controls();
  const off=input.attach({allowed:()=>!disposed&&!contextLost&&drivable(phase)&&!document.hidden,input:onInput});
  const listeners=new AbortController(),listen=(el,type,fn,opt={})=>el.addEventListener(type,fn,{...opt,signal:listeners.signal});
  const showText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  stage.dataset.self=selfId;stage.dataset.view=scene.view;stage.dataset.phase=phase;
  stage.removeAttribute('data-rendered');
  function setView(v){
    if(v!=='tcam'&&v!=='cockpit')return;
    dirty=true;scene.setView(v);stage.dataset.view=v;showText(cameraButton,v==='tcam'?'T-Cam':'콕핏');
    cameraButton.setAttribute('aria-label',v==='tcam'?'현재 T-Cam · 콕핏으로 전환':'현재 콕핏 · T-Cam으로 전환');
  }
  function resize(){
    if(disposed||contextLost)return;
    dirty=true;const rect=canvas.getBoundingClientRect();scene.resize(Math.max(1,rect.width),Math.max(1,rect.height),window.devicePixelRatio);
    const box=rearSlot.getBoundingClientRect();
    rearBox=box.width>=60?{x:box.left-rect.left,y:rect.bottom-box.bottom,width:box.width,height:box.height}:null;
  }
  function clearInput(){input.clear();}
  function setPhase(next){
    if(next===phase)return;
    if(!(drivable(phase)&&drivable(next)))clearInput();
    dirty=true;phase=next;stage.dataset.phase=phase;
    if(!drivable(phase)){audio.setActive(false);signals.hidden=true;goUntil=0;note='';}
  }
  function setSignal(s){
    // An applied receipt can enter RESUME without a snapshot: physics/snapshots
    // are frozen for the entire countdown. Its server deadline is sufficient.
    if(s?.phase==='RESUME'&&Number.isFinite(s.serverNow)&&Number.isFinite(s.deadline))resumeUntil=performance.now()+Math.max(0,s.deadline-s.serverNow);
    if(typeof s?.go!=='boolean')return;
    const n=Number.isInteger(s.lights)?Math.max(0,Math.min(5,s.lights)):0;
    if(!s.go&&n>lit&&n>0)cue={kind:'red',lit:n,token:'grid-'+n};
    if(!go&&s.go&&frames>0&&lit>0)goUntil=performance.now()+800;
    lit=n;go=s.go;
  }
  function unlock(e){
    if(!e.isTrusted||!wantSound||unlocking||document.hidden||audio.status().enabled)return;
    unlocking=true;void audio.enable().finally(()=>{unlocking=false;});
  }
  listen(document,'pointerdown',unlock,{capture:true});listen(document,'keydown',unlock,{capture:true});
  listen(cameraButton,'click',()=>setView(scene.view==='cockpit'?'tcam':'cockpit'));
  listen(soundButton,'click',e=>{wantSound=!wantSound;soundButton.setAttribute('aria-pressed',String(wantSound));wantSound?unlock(e):audio.disable();});
  listen(rearButton,'click',()=>{showRear=!showRear;rearSlot.hidden=!showRear;rearButton.setAttribute('aria-pressed',String(showRear));scene.resetRearMirror();resize();});
  listen(window,'resize',resize);listen(document,'visibilitychange',()=>{clearInput();previous=0;if(document.hidden)audio.setActive(false);});
  listen(canvas,'webglcontextlost',e=>{e.preventDefault();contextLost=true;clearInput();audio.setActive(false);stage.removeAttribute('data-rendered');onFault('그래픽 연결이 중단되었습니다. 화면을 다시 열어 같은 좌석으로 재접속하세요.');});
  listen(canvas,'webglcontextrestored',()=>{contextLost=false;resize();previous=0;});
  const ro=new ResizeObserver(resize);ro.observe(stage);
  soundButton.setAttribute('aria-pressed','true');rearButton.setAttribute('aria-pressed','true');rearSlot.hidden=false;
  setView('cockpit');resize();
  function frame(now){
    if(disposed)return;
    req=requestAnimationFrame(frame);
    if(document.hidden||contextLost||phase==='OFFLINE')return;
    const state=readFrame(now),p=state?.self,r=state?.others?.find(c=>c.id===otherId);
    if(!p||!r)return;
    const dt=previous?Math.max(0,Math.min(.1,(now-previous)/1000)):0;previous=now;
    // In lobby, picks and countdown the world is frozen: update HUD and audio,
    // but do not enqueue the identical AG07/rear GPU work on every refresh.
    if(p.x!==player.x||p.y!==player.y||p.heading!==player.heading||r.x!==rivals[0].x||r.y!==rivals[0].y||r.heading!==rivals[0].heading)dirty=true;
    player=p;latestTick=state.tick;
    // Wheel roll is visual distance, never an input to the authority or lap progression.
    if(phase==='RACING'){ownRoll+=(p.vx*Math.cos(p.heading)+p.vy*Math.sin(p.heading))*dt;rivalRoll+=(r.vx*Math.cos(r.heading)+r.vy*Math.sin(r.heading))*dt;}
    rivals[0]={...r,roll:rivalRoll,ghost:!!r.done};
    if(lastSelfRecovery!==p.recoveries){scene.resetRearMirror();lastSelfRecovery=p.recoveries;}
    if(dirty||phase==='RACING'&&go){
      scene.frame(dt,showRear&&rearBox?{now,fps:20,box:rearBox}:null);dirty=false;
      frames++;if(frames===1||!stage.hasAttribute('data-rendered'))stage.dataset.rendered='ag07';
    }
    const raw=input.sample();audio.update({active:phase==='RACING'&&wantSound,view:scene.view,player:p,rivals,
      speed:p.speed,throttle:raw.throttle,brake:raw.brake,steer:raw.steer,surface:p.surface,launchLocked:!go,cue});cue=null;
    if(now-hudAt<90)return;hudAt=now;
    paintMap(p,r);
    showText($('o1-speed'),String(Math.round(Math.abs(p.speed||0)*3.6)));
    const currentLap=p.done?10:Number.isInteger(p.lap)?Math.min(10,p.lap+1):'—';
    showText($('o1-status-lap'),'LAP '+currentLap+' / 10');showText($('o1-pos'),'POS '+(p.rank??'—')+' / 2');
    const rivalInput=r.input||ZERO;
    showText($('o1-rival-input'),'상대 · '+(rivalInput.steer<0?'◀ ':rivalInput.steer>0?'▶ ':'')+(rivalInput.brake?'제동':rivalInput.throttle?'가속':'타력'));
    signals.hidden=phase!=='RACING'||go;Array.from(signals.children).forEach((d,i)=>d.classList.toggle('lit',i<lit));
    const status=note||(p.awaitRelease&&go&&!p.launched?'가속을 놓고 다시 누르세요':phase==='RESUME'&&resumeUntil>now?'재개 '+Math.ceil((resumeUntil-now)/1000):now<goUntil?'GO':'');
    showText(message,status);
  }
  req=requestAnimationFrame(frame);
  return {setView,clearInput,setPhase,setSignal,setStatus(text){note=String(text??'');},
    stats:()=>({frames,tick:latestTick,selfId,phase,view:scene.view,rendered:frames>0,art:'ag07',self:{...player},
      others:rivals.map(p=>({...p})),input:{...input.sample()}}),
    dispose(){
      if(disposed)return;disposed=true;off();listeners.abort();ro.disconnect();cancelAnimationFrame(req);audio.dispose();
      scene.resetRearMirror();scene.disposeDriverAppearance();scene.renderer.dispose();scene.renderer.forceContextLoss();
      // A later room gets its own canvas/context; never initialize WebGL on an explicitly lost canvas.
      canvas.replaceWith(canvas.cloneNode(false));stage.removeAttribute('data-rendered');stage.removeAttribute('data-self');stage.dataset.phase='LOBBY';
      signals.hidden=true;showText(message,'');$('o1-map').firstElementChild.replaceChildren();rearSlot.hidden=false;
    }};
}
