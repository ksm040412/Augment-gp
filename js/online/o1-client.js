// Standalone O1 lab. This entry is not imported by any single-player route.
// The tab owns a single live seat; leaving the page discards its in-memory recovery token.
import {createO1Session,suggestedSocketURL} from './o1-session.js';
import {requestEntry} from './o1-entry.js';
import {createInputPace} from './o1-input-pace.js';
import {causeText,createReturn} from './o1-return.js';
import {blockO1Zoom} from './o1-gestures.js';
import {diagnosticPanel} from './o1-diagnostic-panel.js';
import {createCadence,qualityReport} from './o1-diagnostics.js';
import {createO1Motion} from './o1-motion.js';
import {createO1View} from './o1-view.js';
import {mountO1Condition,serviceOf} from './o1-condition.js';
import {buildTrack} from '../sim/track.js';
import {trialCard} from '../sim/augment-catalog.js';

const $=id=>document.getElementById(id);
const lobby=$('o1-lobby');
lobby.innerHTML=`
  <small>AG07 / ONLINE LAB · HARBOR RING</small><h1>온라인 1대1 주행</h1>
  <p id="o1-status" role="status">두 기기에서 같은 서버를 열고 방 코드로 만나세요.</p>
  <div id="o1-open">
    <label>서버 주소 <input id="o1-endpoint" type="url" spellcheck="false" autocapitalize="none" autocomplete="off"></label>
    <label>접속 키 <input id="o1-key" type="password" autocomplete="off" placeholder="외부 시험 서버만"></label>
    <p><button type="button" id="o1-create">방 만들기</button> <label>방 코드 <input id="o1-code" maxlength="8" size="9" spellcheck="false" autocapitalize="characters" autocomplete="off"></label> <button type="button" id="o1-join">참가</button></p>
  </div>
  <div id="o1-wait" hidden>
    <p>방 코드 <strong id="o1-room-code"></strong> · <span id="o1-seat"></span></p>
    <p id="o1-seats"></p><button type="button" id="o1-ready" disabled>주행 준비 완료</button>
  </div>
  <div id="o1-picking" hidden><h2 id="o1-pick-heading">증강 선택</h2>
    <p><span id="o1-time"></span> · <span id="o1-rolls"></span></p>
    <div id="o1-select"></div><p id="o1-service" hidden><span id="o1-service-preview"></span><button id="o1-service-button" type="button"></button></p><p id="o1-held"></p>
  </div>
  <div id="o1-last" hidden></div>
  <p id="o1-grace" role="timer" hidden></p>
  <p id="o1-actions" hidden><button type="button" id="o1-reconnect">같은 차량으로 재접속</button>
    <button type="button" id="o1-leave">방 나가기</button></p>
  <small>로컬 커리어와 시즌 점수에는 반영하지 않습니다. 이 단계의 증강은 선택·리롤·복구만 시험하며 주행 효과는 아직 적용하지 않습니다.</small>`;
const status=t=>{$('o1-status').textContent=t;};
const name=id=>trialCard(id,'integrated')?.name??id;
const visible=(id,show)=>{$(id).hidden=!show;};
const barState=$('o1-online-state'),setCondition=mountO1Condition($('o1-condition'));
const disconnectBtn=document.createElement('button');
disconnectBtn.type='button';disconnectBtn.id='o1-disconnect';disconnectBtn.textContent='연결 해제 (시험용)';
disconnectBtn.title='연결을 끊고 15초 재접속 유예 시험';disconnectBtn.hidden=true;
const neutral=()=>({steer:0,throttle:0,brake:0});
let phase='OFFLINE',connection='initial',motion=null,view=null,load=null,track=null,trackDef=null,epoch=0;
let authority=null,authorityAt=0,frame=null,deck=null,offer=null,deadline=null,requestPending=false,result=null;
let input=neutral(),lastInputAt=null,lastFrameAt=null,sceneFailed=false;
const trackURL=new URL('../../data/tracks.json',import.meta.url);
const session=createO1Session({entry:requestEntry,onMessage:message,onConnection:connectionChanged,onClock:(s,r,server)=>motion?.pong(s,r,server)});
$('o1-endpoint').value=suggestedSocketURL(location.href);
const cadence=createCadence();let endpointLabel=null,finishedMotion=null;
const report=()=>qualityReport({endpoint:endpointLabel,phase,connected:session.state().connected,
  render:cadence.read(performance.now()),net:session.metrics(),pred:!session.state().connected&&finishedMotion?finishedMotion:motion?.metrics()??null});
const quality=diagnosticPanel(report);quality.add(disconnectBtn); // 주행 중 잘못 누르지 않게 진단 창 안에만 둔다
// 화면 반응과 전송을 같은 순간에 맞춘다. 묶여서 늦게 보낸 입력은 예측에도 그때 넣는다.
const pace=createInputPace({send:v=>{
  const seq=session.input(v);if(seq===null)return false;
  lastInputAt=performance.now();motion?.input({...v,seq},lastInputAt);return true;
}});
disconnectBtn.onclick=()=>{quality.close();session.disconnect('manual');};
blockO1Zoom();
const back=createReturn({lostFor:session.lostFor,resume:()=>session.resume(),visible:()=>!document.hidden,online:()=>navigator.onLine!==false});
let backAt=-Infinity,faultSoon=false,noticeText='';
// 끊긴 이유, 다음에 일어날 일, 남은 유예를 보여 준다.
function notice(){
  const v=back.view();visible('o1-grace',!!v&&v.seconds!==null);
  if(!v){noticeText='';return;}
  if(v.seconds!==null)$('o1-grace').textContent='돌아올 수 있는 시간 '+v.seconds+'초';
  if(v.text!==noticeText)status(noticeText=v.text);
}
function comeBack(){if(document.hidden)return;if(!session.state().connected)backAt=performance.now();back.comeBack();notice();}
function paint(){
  const s=session.state(),racing=['RACING','RESUME'].includes(phase);
  disconnectBtn.hidden=!s.connected||!racing;
  $('o1-stage').toggleAttribute('data-away',s.canResume&&!s.connected);
  lobby.hidden=connection==='connected'&&racing&&!!view&&!sceneFailed;
  visible('o1-open',!s.canResume&&connection!=='connected');
  visible('o1-wait',s.connected&&phase==='LOBBY');
  visible('o1-picking',s.connected&&phase==='PICK');
  visible('o1-last',s.connected&&phase==='FINISHED'&&!!result);
  visible('o1-actions',s.canResume||connection==='connecting');
  visible('o1-reconnect',s.canResume&&!s.connected&&connection!=='connecting');
  $('o1-ready').disabled=!view||sceneFailed||!s.connected||s.ready||phase!=='LOBBY';
  $('o1-create').disabled=$('o1-join').disabled=connection==='connecting';
}
function applyPhase(p){
  if(typeof p!=='string'||p===phase)return;
  cadence.boundary();phase=p;motion?.freeze(p);view?.setPhase(p);
  if(!['RESUME','RACING'].includes(p)){view?.clearInput();input=neutral();pace.clear();}
  if(p!=='PICK'){offer=null;requestPending=false;deadline=null;}
  paint();
}
function resetView(){
  setCondition(null);epoch++;view?.dispose();view=null;motion?.reset();motion=null;authority=null;frame=null;
  pace.clear();input=neutral();lastInputAt=null;lastFrameAt=null;deck=offer=result=deadline=null;sceneFailed=false;requestPending=false;
  $('o1-seat').textContent=$('o1-room-code').textContent='';
}
const ENDED={left:'방에서 나왔습니다.',abandoned:'한 사람이 15초 안에 돌아오지 못했거나 서버에 문제가 생겨 경기가 끝났어요. 새 방을 만들어 주세요.','server-restarted':'서버가 다시 시작되어 경기가 종료됐어요. 이 경기는 이어서 할 수 없어요. 새 방을 만들거나 화면을 닫아 주세요.',
  'room-ended':'방이 이미 끝났습니다. 새 방을 만들어 주세요.','lobby-idle':'대기실을 오래 비워 두어 방을 닫았습니다.',
  finished:'경기가 끝나 방을 닫았습니다.','time-limit':'방 사용 시간(30분)이 끝나 닫았습니다.'};
function connectionChanged({status:next,reason,canResume}){
  const was=connection,wasPhase=phase;connection=next;
  if(next==='connecting'){if(canResume)back.connecting();else status('서버 응답을 기다리고 있습니다.');}
  if(next==='connected')back.clear();
  if(next==='offline'){
    if(!view)epoch++; // invalidate any unresolved asset/view creation
    finishedMotion=motion?.metrics()??finishedMotion;applyPhase('OFFLINE');view?.clearInput();motion?.reset();input=neutral();frame=null;authority=null;
    setCondition(null);barState.textContent='서버 연결 끊김';
    const map={'authorization-required':'접속 키를 확인하세요.','invalid-access':'접속 키를 확인하세요.','room-limit':'다른 시험방이 사용 중입니다.',
      'invalid-room':'방 코드를 확인하세요.','invalid-seat':'차량이 사용 중이거나 재접속 유예가 끝났습니다.',
      'wrong-room-mode':'O1 주행용 방 코드를 입력하세요.','drive-disabled':'이 서버에는 O1 주행 모드가 활성화되지 않았습니다.',
      'room-unavailable':'방을 찾을 수 없거나 정원이 찼습니다.','not-o1':'O1 주행을 지원하는 서버가 아닙니다.',
      'resume-denied':'재접속 유예가 끝났거나 차량을 복구할 수 없습니다.','timeout':'서버 응답 시간이 초과됐습니다.',
      'heartbeat':'서버 상태가 응답하지 않았습니다.','server-backpressure':'서버 전송 대기열이 밀려 연결을 닫았습니다.',
      'blocked':'서버에 닿지 못했습니다. 이 네트워크에서 막혔을 수 있습니다.','no-server':'이 주소에는 온라인 서버가 없습니다. 안내받은 서버 주소에서 열어 주세요.',
      'not-configured':'서버에 접속 키가 아직 저장되지 않았습니다.','daily-limit':'오늘 무료 사용량이 거의 찼습니다. 새 방은 내일 오전 9시(한국 시간) 이후에 만들 수 있습니다.',
      'server-busy':'서버가 요청을 받지 못했습니다. 오늘 무료 사용량을 다 썼을 수도 있습니다.','forbidden-origin':'이 화면 주소는 서버에서 허용되지 않았습니다.'};
    if(!canResume){back.clear();status(map[reason]?map[reason]+' 서버 주소와 연결을 확인하세요.':causeText(reason)+' 다시 시도해 주세요.');}
    else if(was==='connected')back.lost(reason,{allow:faultSoon,ended:wasPhase==='FINISHED'});
    else back.failed(reason,{allow:faultSoon});
  }
  if(next==='ended'){back.clear();applyPhase('OFFLINE');resetView();status(ENDED[reason]??'재접속 유예가 끝나 시험이 종료됐습니다.');}
  paint();notice();
}
function onInput(v){
  const next={steer:v.steer,throttle:v.throttle,brake:v.brake};
  if(input.steer===next.steer&&input.throttle===next.throttle&&input.brake===next.brake)return;
  input=next;pace.push(next);
}
async function prepare(m){
  const ticket=epoch;
  try{
    if(!track){
      load??=fetch(trackURL).then(r=>{if(!r.ok)throw Error('course');return r.json();})
        .then(d=>{trackDef=d.tracks['harbor-ring'];track=buildTrack(trackDef);})
        .catch(e=>{load=null;throw e});
      await load;
    }
    if(ticket!==epoch||!session.state().connected)return;
    motion=createO1Motion({track,selfId:m.carId});
    if(authority)motion.snapshot(authority,authorityAt);
    const instance=await createO1View({selfId:m.carId,track,trackDef,onInput,isCurrent:()=>ticket===epoch,
      onRenderSubmitted:t=>{if(phase==='RACING'&&authority?.go)cadence.draw(t);},
      readFrame:t=>{lastFrameAt=t;frame=motion?.frame(t)??null;return frame;},
      onFault:()=>{
        // 다른 앱에 다녀온 직후 3D가 멈추는 것은 기기에서 흔하다. 그때만 한 번 자동으로 다시 연다.
        sceneFailed=true;faultSoon=performance.now()-backAt<3000;if(faultSoon)backAt=-Infinity;
        session.disconnect('webgl');faultSoon=false;
        // Release this scene, but not the in-memory recovery token.
        queueMicrotask(()=>{if(ticket!==epoch)return;view?.dispose();view=null;motion=null;epoch++;
          notice();paint();});
      }});
    if(ticket!==epoch){instance.dispose();return;}
    view=instance;view.setPhase(phase);if(authority)view.setSignal?.(authority);
    if(phase==='LOBBY'&&session.state().connected)status('차량이 준비됐습니다. 두 운전자가 준비를 누르면 첫 증강 선택이 열립니다.');
    paint();
  }catch{if(ticket!==epoch)return;sceneFailed=true;session.disconnect('scene');status('하버 링 3D 장면을 열 수 없습니다. WebGL 2와 게임 파일을 확인한 뒤 방을 나가 다시 시도하세요.');paint();}
}
function drawOffer(){
  const box=$('o1-select');box.replaceChildren();
  if(!offer)return;
  const locked=!!(offer.locked||deck?.active?.lockedCard);
  $('o1-pick-heading').textContent=(offer.seq===1?'출발 전':('선두 '+[0,1,3,5,7][offer.seq]+'랩 진입'))+' · 증강 '+offer.seq+'/4';
  $('o1-rolls').textContent='리롤 '+(deck?.rolls??offer.rolls)+'회';
  $('o1-held').textContent='보유: '+(deck?.owned?.map(name).join(' · ')||'없음');
  const service=serviceOf(offer.service);
  visible('o1-service',!!service);
  if(service){
    $('o1-service-preview').textContent=service.preview;
    $('o1-service-button').textContent=service.caption;
    $('o1-service-button').disabled=locked||requestPending||!service.available;
  }
  for(const [i,id] of offer.offers.entries()){
    const group=document.createElement('div'),pick=document.createElement('button'),reroll=document.createElement('button');
    pick.type=reroll.type='button';pick.dataset.slot=i;reroll.dataset.reroll=i;
    pick.textContent=name(id)+(id===(deck?.active?.lockedCard||offer.lockedCard)?' · 선택 완료':'');
    reroll.textContent='이 카드 리롤';reroll.setAttribute('aria-label',name(id)+' 리롤');
    pick.disabled=locked||requestPending;reroll.disabled=pick.disabled||!(deck?.rolls??offer.rolls);
    group.append(pick,reroll);box.append(group);
  }
  status(locked?'선택을 확정했습니다. 다른 운전자를 기다립니다.':'카드 이름을 누르면 즉시 선택이 확정됩니다.');
}
function message(m,at){
  if(m.type==='welcome'){
    $('o1-key').value='';$('o1-room-code').textContent=$('o1-code').value=m.code;
    $('o1-seat').textContent=m.carId+' · '+(session.state().role==='host'?'방장':'참가자');
    applyPhase(m.phase);barState.textContent='하버 링 · '+m.carId;status('하버 링과 차량 모델을 준비하고 있습니다.');
    if(!view){sceneFailed=false;prepare(m);}
    else{motion.reset();view?.setPhase(phase);view?.clearInput();input=neutral();status('같은 차량에 재접속했습니다.');}
    paint();return;
  }
  if(m.type==='snapshot'){
    if(authority&&(m.tick<authority.tick||(m.tick===authority.tick&&m.serverNow<authority.serverNow)))return;
    setCondition(m.cars?.find(c=>c.id===session.state().carId));
    authority=m;authorityAt=at;applyPhase(m.phase);if(m.phase==='RACING'&&m.go)cadence.snapshot(at,m);motion?.snapshot(m,at);view?.setSignal?.(m);
    if(phase==='LOBBY')$('o1-seats').textContent=(m.seats??[]).map(s=>s.carId+' '+(!s.connected?'연결 끊김':s.ready?'준비 완료':'접속')).join(' / ');
    return;
  }
  if(m.type==='telemetry'){
    const net=session.metrics();barState.textContent='하버 링 · '+session.state().carId+(net.rtt!==null?' · RTT '+Math.round(net.rtt)+'ms':'');
    return;
  }
  if(m.type==='selectionState'){
    deck=m;applyPhase(m.phase);
    if(m.active?.lockedCard)requestPending=false;
    if(m.phase==='PICK'&&offer?.seq===m.seq)drawOffer();
    return;
  }
  if(m.type==='stage'){
    applyPhase('PICK');offer=m;requestPending=false;deadline=session.localDeadline(m.deadline,m.serverNow,at);
    drawOffer();paint();return;
  }
  if(m.type==='applied'||m.type==='go'){
    applyPhase(m.phase??'RACING');if(m.type==='applied'&&m.phase==='RESUME')view?.setSignal?.(m);return;
  }
  if(m.type==='error'){
    requestPending=false;if(phase==='PICK')drawOffer();status('요청을 반영하지 못했습니다: '+m.reason);return;
  }
  if(m.type==='result'){
    result=m;applyPhase('FINISHED');$('o1-last').textContent=m.entries.map(e=>e.rank+'위 '+(e.carId??e.id)).join(' · ');
    status('서버가 경기 결과를 확정했습니다. 시험 결과는 커리어에 저장되지 않습니다.');paint();
  }
}
for(const action of ['create','join']){
  $('o1-'+action).onclick=()=>{
    try{session.open({mode:action,endpoint:$('o1-endpoint').value.trim(),access:$('o1-key').value,code:$('o1-code').value.trim().toUpperCase()});endpointLabel=new URL($('o1-endpoint').value.trim()).host;cadence.reset();finishedMotion=null;}
    catch(e){status({'insecure-key':'접속 키는 WSS 주소에서만 전송합니다.','invalid-room':'8자리 방 코드를 입력하세요.',busy:'먼저 현재 방에서 나가세요.'}[e.message]??'주소를 확인하세요. WSS 서버의 기본 주소만 입력할 수 있습니다.');}
  };
}
$('o1-ready').onclick=()=>{if(session.ready())status('준비 완료. 다른 운전자를 기다립니다.');paint();};
$('o1-leave').onclick=()=>session.forget();
$('o1-reconnect').onclick=()=>{back.byUser();try{session.resume()}catch{status('서버에 다시 연결하지 못했습니다.');}};
$('o1-service-button').onclick=()=>{
  if(!offer||requestPending||$('o1-service-button').disabled||!serviceOf(offer.service)?.available)return;
  if(session.pick({type:'service',seq:offer.seq,revision:offer.revision,op:(offer.op??-1)+1})){requestPending=true;drawOffer();}
};
$('o1-select').onclick=e=>{
  const btn=e.target.closest('button');if(!btn||btn.disabled||!offer)return;
  const reroll=btn.dataset.reroll!==undefined;
  const payload={type:reroll?'reroll':'pick',seq:offer.seq,revision:offer.revision,slot:Number(reroll?btn.dataset.reroll:btn.dataset.slot)};
  if(reroll)payload.op=(offer.op??-1)+1;
  if(session.pick(payload)){requestPending=true;drawOffer();}
};
// Frozen tabs cannot continue driving on a stale held pedal. Disconnect upon suspension
// so the existing server grace/empty-seat policy owns the vehicle while the tab is away.
addEventListener('offline',()=>session.disconnect('offline'));
addEventListener('pagehide',()=>session.disconnect('hidden'));
document.addEventListener('visibilitychange',()=>{if(document.hidden)session.disconnect('hidden');});
document.addEventListener('visibilitychange',comeBack);
addEventListener('pageshow',comeBack);
addEventListener('online',comeBack);
setInterval(()=>{if(back.stuck())session.disconnect('timeout');notice();},250);
addEventListener('blur',()=>{view?.clearInput();if(input.steer||input.throttle||input.brake)onInput(neutral());});
setInterval(()=>quality.refresh(),1000);
setInterval(()=>{if(phase==='PICK'&&deadline!==null)$('o1-time').textContent='남은 시간 '+(Math.max(0,deadline-performance.now())/1000).toFixed(1)+'초';},100);
if(new URLSearchParams(location.search).get('check')==='1'){
  // Read-only telemetry, sampled *after* rendering. Never expose the socket, token, key, or mutators.
  Object.defineProperty(window,'__agpO1',{value:Object.freeze({snapshot:()=>{
    const s=session.state();
    return structuredClone({phase,tick:authority?.tick??0,runId:s.runId,carId:s.carId,role:s.role,connected:s.connected,
      owned:deck?.owned??[],rolls:deck?.rolls??null,lastSeq:s.lastSeq,ack:authority?.cars.find(c=>c.id===s.carId)?.ack??null,
      authority,frame,view:view?.stats()??null,metrics:motion?.metrics()??null,network:session.metrics(),quality:report(),input,lastInputAt,lastFrameAt});
  }})});
}
paint();
