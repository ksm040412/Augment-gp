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
import {teamOf} from '../sim/teams.js';
import {formatTime} from './o1-result.js';
import {DEFAULT_SETTINGS,ONLINE_COURSES,ONLINE_FORMATS,courseName,neededMs,settingsText} from './o1-settings.js';
import {formatOf,formatSummary} from '../sim/race-format.js';
import {createAugmentStore,createO1Selection,resultAugments} from './o1-augments.js';

const $=id=>document.getElementById(id);
const lobby=$('o1-lobby');
lobby.innerHTML=`
  <small>AG07 / ONLINE LAB</small><h1>온라인 주행</h1>
  <p id="o1-status" role="status">두 기기에서 같은 서버를 열고 방 코드로 만나세요.</p>
  <div id="o1-open">
    <label>서버 주소 <input id="o1-endpoint" type="url" spellcheck="false" autocapitalize="none" autocomplete="off"></label>
    <label>접속 키 <input id="o1-key" type="password" autocomplete="off" placeholder="외부 시험 서버만"></label>
    <p><button type="button" id="o1-create-grid">8대 경기 방 만들기</button> <button type="button" id="o1-create">1대1 방 만들기</button></p>
    <p><label>방 코드 <input id="o1-code" maxlength="8" size="9" spellcheck="false" autocapitalize="characters" autocomplete="off"></label> <button type="button" id="o1-join">참가</button></p>
  </div>
  <div id="o1-wait" hidden>
    <p>방 코드 <strong id="o1-room-code"></strong> <button type="button" id="o1-copy">코드 복사</button> · <span id="o1-seat"></span></p>
    <p id="o1-mode"></p>
    <fieldset id="o1-setup" hidden><legend id="o1-setup-title"></legend>
      <div id="o1-courses" role="group" aria-label="서킷"></div><div id="o1-laps" role="group" aria-label="경기 길이"></div></fieldset>
    <p id="o1-seats"></p><button type="button" id="o1-ready" disabled>주행 준비 완료</button>
  </div>
  <div id="o1-picking" hidden><h2 id="o1-pick-heading">증강 선택</h2>
    <p><span id="o1-time"></span> · <span id="o1-rolls"></span></p>
    <div id="o1-select"></div><p id="o1-service" hidden><span id="o1-service-preview"></span><button id="o1-service-button" type="button"></button></p><p id="o1-held"></p>
  </div>
  <div id="o1-last" hidden><h2 id="o1-result-title"></h2>
    <table><thead><tr><th scope="col">순위</th><th scope="col">차량</th><th scope="col">기록</th><th scope="col">최고 랩</th><th scope="col">점수</th></tr></thead><tbody id="o1-result-rows"></tbody></table>
    <details id="o1-result-builds" hidden><summary>8대의 증강 조합</summary><div></div></details>
    <p><button type="button" id="o1-again">다시 경기</button> <span id="o1-again-state" role="status"></span></p></div>
  <p id="o1-grace" role="timer" hidden></p>
  <p id="o1-actions" hidden><button type="button" id="o1-reconnect">같은 차량으로 재접속</button>
    <button type="button" id="o1-leave">방 나가기</button></p>
  <small>로컬 커리어와 시즌 점수에는 반영하지 않습니다. 8대 경기의 증강은 싱글플레이와 같은 규칙으로 작동합니다. 1대1의 증강은 선택·리롤·복구만 시험하며 주행 효과는 아직 없습니다.</small>`;
const status=t=>{$('o1-status').textContent=t;};
const name=id=>trialCard(id,'integrated')?.name??id;
const visible=(id,show)=>{$(id).hidden=!show;};
const barState=$('o1-online-state'),setCondition=mountO1Condition($('o1-condition'));
const disconnectBtn=document.createElement('button');
disconnectBtn.type='button';disconnectBtn.id='o1-disconnect';disconnectBtn.textContent='연결 해제 (시험용)';
disconnectBtn.title='연결을 끊고 15초 재접속 유예 시험';disconnectBtn.hidden=true;
const neutral=()=>({steer:0,throttle:0,brake:0});
let phase='OFFLINE',connection='initial',motion=null,view=null,load=null,epoch=0;
let settings={...DEFAULT_SETTINGS,rev:0,leftMs:null},settingsAt=0,wish=null,opening=null,drawn=false; // settings = 서버가 확정한 방 설정, wish = 답을 기다리는 내 선택
let authority=null,authorityAt=0,frame=null,deck=null,offer=null,deadline=null,requestPending=false,result=null,size=2,againSeats=[];const idle=new Map(),augments=createAugmentStore();
let picker=null,pickerFor=null; // 8대의 선택 창 (싱글과 같은 화면). 못 열면 아래의 간단한 선택 칸을 쓴다
// 조작이 없는 차 → 서버가 알린 상태
let input=neutral(),lastInputAt=null,lastFrameAt=null,sceneFailed=false;
const trackURLs=['tracks','ag07-courses'].map(n=>new URL('../../data/'+n+'.json',import.meta.url)),tracks=new Map();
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
  lobby.hidden=connection==='connected'&&(racing&&!!view&&!sceneFailed||phase==='PICK'&&!!picker?.showing());
  visible('o1-open',!s.canResume&&connection!=='connected');
  visible('o1-wait',s.connected&&phase==='LOBBY');
  visible('o1-picking',s.connected&&phase==='PICK');
  const showResult=s.connected&&phase==='FINISHED'&&!!result;visible('o1-last',showResult);lobby.toggleAttribute('data-result',showResult);
  visible('o1-actions',s.canResume||connection==='connecting');
  visible('o1-reconnect',s.canResume&&!s.connected&&connection!=='connecting');
  $('o1-ready').disabled=!view||!arrived()||sceneFailed||!s.connected||s.ready||phase!=='LOBBY'||short(settings);
  drawSetup();
  $('o1-create').disabled=$('o1-create-grid').disabled=$('o1-join').disabled=connection==='connecting';
}
function applyPhase(p){
  if(typeof p!=='string'||p===phase)return;
  cadence.boundary();phase=p;motion?.freeze(p);view?.setPhase(p);
  if(!['RESUME','RACING'].includes(p)){view?.clearInput();input=neutral();pace.clear();}
  if(p!=='PICK'){picker?.close();offer=null;requestPending=false;deadline=null;}
  paint();
}
// 지금 그려진 3D가 방 설정의 서킷인가. 첫 장면까지 그려야 '다 불러옴'이다.
const arrived=()=>!!view&&drawn&&view.trackId===settings.trackId;
const short=v=>settings.leftMs!==null&&size===8&&settings.leftMs-(performance.now()-settingsAt)<neededMs(v);
function dropScene(){
  epoch++;opening=null;drawn=false;view?.dispose();view=null;motion?.reset();motion=null;frame=null;
}
// 선택 창은 서킷·길이에 묶여 있다. 3D가 멈춰 다시 열 때는 그대로 두고 설정이 바뀔 때만 버린다.
function dropPicker(){pickerFor=null;picker?.dispose();picker=null;}
function resetView(){
  setCondition(null);augments.reset();dropScene();dropPicker();authority=null;wish=null;
  pace.clear();input=neutral();lastInputAt=null;lastFrameAt=null;deck=offer=result=deadline=null;againSeats=[];sceneFailed=false;requestPending=false;
  $('o1-seat').textContent=$('o1-room-code').textContent='';
}
const ENDED={left:'방에서 나왔습니다.',forfeited:'15초 안에 돌아오지 못해 기권으로 처리됐어요. 내 차는 AI가 끝까지 몰아요. 새 방을 만들어 주세요.',
  abandoned:'한 사람이 15초 안에 돌아오지 못했거나 서버에 문제가 생겨 경기가 끝났어요. 새 방을 만들어 주세요.','abandoned-grid':'두 사람이 모두 나갔거나 서버에 문제가 생겨 경기가 끝났어요. 새 방을 만들어 주세요.','server-restarted':'서버가 다시 시작되어 경기가 종료됐어요. 이 경기는 이어서 할 수 없어요. 새 방을 만들거나 화면을 닫아 주세요.',
  'room-ended':'방이 이미 끝났습니다. 새 방을 만들어 주세요.','lobby-idle':'대기실을 오래 비워 두어 방을 닫았습니다.',
  finished:'경기가 끝나 방을 닫았습니다.','time-limit':'방 사용 시간(30분)이 끝나 닫았습니다.'};
function connectionChanged({status:next,reason,canResume}){
  const was=connection,wasPhase=phase,completed=size===8&&phase==='RACING'&&!!authority?.cars.find(c=>c.id===session.state().carId)?.done;connection=next;
  if(next==='connecting'){if(canResume)back.connecting();else status('서버 응답을 기다리고 있습니다.');}
  if(next==='connected')back.clear();
  if(next==='offline'){
    if(!view){epoch++;opening=null;} // invalidate any unresolved asset/view creation
    wish=null;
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
    if(!canResume&&reason==='wire-version'){back.clear();resetView();status('화면과 서버의 버전이 달라 접속할 수 없습니다. 두 기기 모두 화면을 새로 고친 뒤 다시 들어와 주세요.');}
    else if(!canResume){back.clear();status(map[reason]?map[reason]+' 서버 주소와 연결을 확인하세요.':causeText(reason)+' 다시 시도해 주세요.');}
    else if(was==='connected')back.lost(reason,{allow:faultSoon,ended:wasPhase==='FINISHED',lobby:wasPhase==='LOBBY',done:completed});
    else back.failed(reason,{allow:faultSoon});
  }
  if(next==='ended'){back.clear();applyPhase('OFFLINE');resetView();status(ENDED[size===8&&reason==='abandoned'?'abandoned-grid':reason]??'재접속 유예가 끝나 시험이 종료됐습니다.');}
  paint();notice();
}
function onInput(v){
  const next={steer:v.steer,throttle:v.throttle,brake:v.brake};
  if(input.steer===next.steer&&input.throttle===next.throttle&&input.brake===next.brake)return;
  input=next;pace.push(next);
}
// 두 자료 파일은 한 번만 받고, 서킷 모양은 처음 고를 때 한 번만 계산한다.
async function trackOf(id){
  load??=Promise.all(trackURLs.map(u=>fetch(u).then(r=>{if(!r.ok)throw Error('course');return r.json();})))
    .then(files=>Object.assign({},...files.map(d=>d.tracks))).catch(e=>{load=null;throw e});
  const defs=await load;
  if(!tracks.has(id))tracks.set(id,{def:defs[id],track:buildTrack(defs[id])});
  return tracks.get(id);
}
let openTimer=0;
// 방 설정의 서킷을 연다. 방장이 여러 서킷을 빠르게 넘겨 볼 때는 멈춘 뒤에만 불러온다(제안 0.6초).
function openCircuit(delay=0){
  clearTimeout(openTimer);
  if(view&&view.trackId!==settings.trackId||!view&&opening&&opening!==settings.trackId)dropScene();
  if(view||opening===settings.trackId){announce();return;}
  if(!session.state().connected)return;
  sceneFailed=false;status(courseName(settings.trackId)+' 서킷과 차량 모델을 불러오고 있습니다.');
  if(delay)openTimer=setTimeout(()=>{if(session.state().connected&&!view)prepare(settings.trackId);},delay);else prepare(settings.trackId);
}
// 다 불러왔다고 서버에 알린다. 설정이 바뀌거나 다시 접속하면 다시 알린다.
function announce(){
  if(phase!=='LOBBY'||!arrived()||sceneFailed)return;
  if(size===8)session.loaded();
  status('차량이 준비됐습니다. 두 운전자가 준비를 누르면 첫 증강 선택이 열립니다.');paint();
}
async function prepare(trackId){
  opening=trackId;const ticket=epoch,selfId=session.state().carId;
  try{
    const {track,def:trackDef}=await trackOf(trackId);
    if(ticket!==epoch||!session.state().connected)return;
    motion=createO1Motion({track,selfId});
    if(authority)motion.snapshot(authority,authorityAt);
    const instance=await createO1View({selfId,size,trackId,track,trackDef,laps:()=>settings.laps,onInput,augments,isCurrent:()=>ticket===epoch,
      onRenderSubmitted:t=>{if(!drawn&&ticket===epoch){drawn=true;queueMicrotask(announce);}if(phase==='RACING'&&authority?.go)cadence.draw(t);},
      readFrame:t=>{lastFrameAt=t;frame=motion?.frame(t)??null;return frame;},
      onFault:()=>{
        // 다른 앱에 다녀온 직후 3D가 멈추는 것은 기기에서 흔하다. 그때만 한 번 자동으로 다시 연다.
        sceneFailed=true;faultSoon=performance.now()-backAt<3000;if(faultSoon)backAt=-Infinity;
        session.disconnect('webgl');faultSoon=false;
        // Release this scene, but not the in-memory recovery token.
        queueMicrotask(()=>{if(ticket!==epoch)return;dropScene();
          notice();paint();});
      }});
    if(ticket!==epoch){instance.dispose();return;}
    view=instance;opening=null;view.setPhase(phase);view.setIdle(idle);if(authority)view.setSignal?.(authority);
    paint();
  }catch(e){if(ticket!==epoch)return;opening=null;sceneFailed=true;session.disconnect('scene');status(courseName(trackId)+' 3D 장면을 열 수 없습니다. WebGL 2와 게임 파일을 확인한 뒤 방을 나가 다시 시도하세요.');paint();}
}
// 8대: 싱글의 선택 창을 연다. 파일을 못 불러오면 아래의 간단한 선택 칸으로 진행한다.
function openPicker(){
  if(size!==8||!offer)return;
  if(picker){picker.stage(offer,deadline);picker.tick(performance.now());paint();return;}
  if(pickerFor)return;
  const mark=pickerFor={},first=offer; // 만드는 동안 설정이 바뀌면 버린다
  trackOf(settings.trackId).then(({track})=>createO1Selection({root:$('o1-stage'),track,first,send:m=>session.pick(m),
    leave:{hint:'지금 나가면 기권으로 처리되고 내 차는 AI가 끝까지 몰아요. 선택 시간은 계속 흐릅니다.',exits:[['방 나가기',()=>session.forget()]]}}))
    .then(p=>{if(pickerFor!==mark){p.dispose();return;}picker=p;if(phase==='PICK')openPicker();},()=>{if(pickerFor===mark)pickerFor=null;});
}
function drawOffer(){
  const box=$('o1-select');box.replaceChildren();
  if(!offer)return;
  const locked=!!(offer.locked||deck?.active?.lockedCard);
  $('o1-pick-heading').textContent=(offer.seq===1?'출발 전':('선두 '+formatOf(settings.laps).selectionLaps[offer.seq-1]+'랩 진입'))+' · 증강 '+offer.seq+'/'+formatOf(settings.laps).cards;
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
    const rematch=!m.resumed&&!!view; // 같은 방의 다시 경기. 계산 순번이 0부터 다시 시작한다
    size=m.aiCount+2;idle.clear();view?.setIdle(idle);authority=null;result=deck=offer=null;againSeats=[];$('o1-stage').dataset.size=size;picker?.close();augments.reset();
    $('o1-key').value='';$('o1-room-code').textContent=$('o1-code').value=m.code;
    applyPhase(m.phase);setSettings(m,at);
    if(view?.trackId===m.trackId){motion.reset();view.setPhase(phase);view.clearInput();input=neutral();status('같은 차량에 재접속했습니다.');}
    openCircuit();
    if(rematch)status(size===8?'대기실로 돌아왔습니다. 두 사람이 준비를 누르면 새 경기를 시작합니다.':'같은 방에서 새 경기를 시작합니다.');
    paint();return;
  }
  if(m.type==='snapshot'){
    if(authority&&(m.tick<authority.tick||(m.tick===authority.tick&&m.serverNow<authority.serverNow)))return;
    setCondition(m.cars?.find(c=>c.id===session.state().carId));
    authority=m;authorityAt=at;applyPhase(m.phase);if(m.phase==='RACING'&&m.go)cadence.snapshot(at,m);motion?.snapshot(m,at);view?.setSignal?.(m);
    if(phase==='LOBBY')$('o1-seats').textContent=(m.seats??[]).map(s=>(s.carId===session.state().carId?'나':'상대')+' '+(!s.connected?'연결 끊김':s.ready?'준비 완료':s.loaded===false?'서킷 불러오는 중':'준비 전')).join(' / ');
    return;
  }
  if(m.type==='settings'){setSettings(m,at);return;}
  if(m.type==='telemetry'){
    const net=session.metrics();barState.textContent=courseName(settings.trackId)+' · '+session.state().carId+(net.rtt!==null?' · RTT '+Math.round(net.rtt)+'ms':'');
    return;
  }
  if(m.type==='selectionState'){
    deck=m;applyPhase(m.phase);
    if(m.active?.lockedCard){requestPending=false;if(size===8)picker?.locked(m.active.lockedCard);}
    if(m.phase==='PICK'&&offer?.seq===m.seq)drawOffer();
    return;
  }
  if(m.type==='stage'){
    applyPhase('PICK');offer=m;requestPending=false;deadline=session.localDeadline(m.deadline,m.serverNow,at);
    drawOffer();openPicker();paint();return;
  }
  if(m.type==='augments'){augments.apply(m);return;}
  if(m.type==='loadouts'){augments.setLoadouts(m.cars);return;}
  if(m.type==='selected'){if(m.carId&&m.carId!==session.state().carId)picker?.rivalDone();return;}
  if(m.type==='applied'||m.type==='go'){
    applyPhase(m.phase??'RACING');if(m.type==='applied'&&m.phase==='RESUME')view?.setSignal?.(m);return;
  }
  if(m.type==='error'){
    requestPending=false;if(phase==='PICK'){drawOffer();picker?.rejected(m.reason);}
    if(m.reason==='time-short'&&phase==='FINISHED'){$('o1-again-state').textContent='방을 쓸 수 있는 시간이 얼마 남지 않아 다시 경기할 수 없어요. 새 방을 만들어 주세요.';return;}
    if(phase==='LOBBY'){wish=null;paint();}
    status(REFUSED[m.reason]??'요청을 반영하지 못했습니다: '+m.reason);return;
  }
  if(m.type==='result'){
    result=m;applyPhase('FINISHED');drawResult();
    status('서버가 경기 결과를 확정했습니다. 시험 결과는 커리어에 저장되지 않습니다.');paint();return;
  }
  if(m.type==='idle'){
    idle.set(m.carId,{state:m.state,why:m.why,until:at+(m.leftMs??0)});view?.setIdle(idle);return;
  }
  if(m.type==='again'){againSeats=m.seats??[];drawAgain();}
}
const REFUSED={'not-host':'방장만 서킷과 길이를 바꿀 수 있어요.','race-started':'출발한 뒤에는 바꿀 수 없어요.','stale-settings':'방 설정이 바뀌었어요. 확인하고 다시 준비를 눌러 주세요.',
  'not-loaded':'서킷을 아직 다 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.','time-short':'방을 쓸 수 있는 시간이 부족해요. 더 짧은 경기를 고르거나 새 방을 만들어 주세요.'};
// 서버가 확정한 방 설정을 받는다. 서킷이 바뀌면 3D를 새로 열고, 길이만 바뀌면 글자만 바꾼다.
function setSettings(m,at){
  const old=settings,first=m.type==='welcome',host=session.state().role==='host',before=$('o1-seat').textContent;
  settings={trackId:m.trackId,laps:m.laps,rev:m.rev,leftMs:m.leftMs??null};settingsAt=at;
  if(wish&&(first||!host||wish.trackId===m.trackId&&wish.laps===m.laps))wish=null;
  const moved=old.trackId!==m.trackId,changed=moved||old.laps!==m.laps;
  augments.setLaps(m.laps);
  if(changed)dropPicker();
  if(changed&&!moved)view?.lapsChanged();
  $('o1-mode').textContent=(size===8?'8대 경기 · 2명 + AI 6대 · ':'1대1 · ')+(size===8?settingsText(settings):courseName(m.trackId)+' '+m.laps+'랩');
  $('o1-seat').textContent=host?'방장':'참가자';
  barState.textContent=courseName(m.trackId)+' · '+session.state().carId;
  if(first)return;
  if(moved)authority=null; // 옛 서킷의 자리는 그리지 않는다. 새 자리는 바로 뒤에 온다
  openCircuit(moved?600:0);
  if(before==='참가자'&&host)status('방장이 나가서 이제 내가 방장이에요. 서킷과 길이를 고를 수 있어요.');
  paint();
}
// 대기실의 서킷·길이 칸. 방장만 누를 수 있고 참가자에게는 지금 고른 것이 보인다.
function drawSetup(){
  const show=size===8&&phase==='LOBBY',host=session.state().role==='host',now=wish??settings;visible('o1-setup',show);
  if(!show)return;
  const courses=$('o1-courses'),lengths=$('o1-laps');
  if(!courses.children.length)for(const [box,rows] of [[courses,ONLINE_COURSES.map(c=>['track',c.id,c.ko])],[lengths,ONLINE_FORMATS.map(f=>['laps',f.laps,''])]])
    for(const [key,value,text] of rows){const b=document.createElement('button');b.type='button';b.dataset[key]=value;b.textContent=text;box.append(b);}
  $('o1-setup-title').textContent=host?'서킷과 경기 길이':'서킷과 경기 길이 · 방장이 골라요';
  for(const b of courses.children){b.setAttribute('aria-pressed',String(b.dataset.track===now.trackId));b.disabled=!host;}
  for(const b of lengths.children){
    const laps=Number(b.dataset.laps),late=short({trackId:now.trackId,laps}),text=formatSummary(laps,now.trackId)+(late?' · 남은 방 시간 부족':'');
    if(b.textContent!==text)b.textContent=text;
    b.setAttribute('aria-pressed',String(laps===now.laps));b.disabled=!host||late;
  }
}
// 서버가 보낸 값만 적는다. 화면이 순위나 점수를 계산하지 않는다.
function drawResult(){
  const me=session.state().carId,out=result.forfeits??[],mine=result.entries.find(e=>e.carId===me);
  $('o1-result-title').textContent=mine?'내 결과 '+mine.rank+'위':'경기 결과';
  $('o1-result-rows').replaceChildren(...result.entries.map(e=>{
    const tr=document.createElement('tr'),human=size!==8||['car-0','car-1'].includes(e.carId);
    const who=(e.carId===me?'나':human?'상대':teamOf(e.carId)?.name??e.carId)+(out.includes(e.carId)?' (기권)':'');
    tr.dataset.car=e.carId;tr.toggleAttribute('data-me',e.carId===me);
    for(const v of [e.rank,who,formatTime(e.elapsedTime),formatTime(e.bestLap),e.points??'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}
    return tr;
  }));
  const box=$('o1-result-builds');box.hidden=size!==8;box.open=false;
  if(size===8)box.lastElementChild.replaceChildren(resultAugments(result,me,id=>id===me?'나':['car-0','car-1'].includes(id)?'상대':teamOf(id)?.name??id,settings.laps));
  drawAgain();
}
function drawAgain(){
  const me=session.state().carId,mine=againSeats.find(s=>s.carId===me),other=againSeats.find(s=>s.carId!==me);
  const gone=!other||other.out;
  $('o1-again').disabled=!mine||mine.again||gone;
  $('o1-again-state').textContent=!mine?'':gone?'상대가 방을 나갔어요. 새 방을 만들어 주세요.':!other.connected?'상대가 잠시 끊겼어요.'+(mine.again?' 돌아오면 이어서 기다려요.':''):
    mine.again?'상대가 누르기를 기다리고 있어요.':other.again?'상대가 다시 경기를 원해요.':size===8?'두 사람이 모두 누르면 대기실로 가요. 서킷과 길이를 바꿀 수 있어요.':'두 사람이 모두 누르면 바로 시작해요.';
}
for(const [button,action,cars] of [['create','create',2],['create-grid','create',8],['join','join',2]]){
  $('o1-'+button).onclick=()=>{
    try{session.open({mode:action,size:cars,endpoint:$('o1-endpoint').value.trim(),access:$('o1-key').value,code:$('o1-code').value.trim().toUpperCase()});endpointLabel=new URL($('o1-endpoint').value.trim()).host;cadence.reset();finishedMotion=null;}
    catch(e){status({'insecure-key':'접속 키는 WSS 주소에서만 전송합니다.','invalid-room':'8자리 방 코드를 입력하세요.',busy:'먼저 현재 방에서 나가세요.'}[e.message]??'주소를 확인하세요. WSS 서버의 기본 주소만 입력할 수 있습니다.');}
  };
}
for(const box of ['o1-courses','o1-laps'])$(box).onclick=e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  const old=wish??settings,next={trackId:b.dataset.track??old.trackId,laps:Number(b.dataset.laps??old.laps)};
  if(next.trackId===old.trackId&&next.laps===old.laps)return;
  if(session.change(next)){wish=next;drawSetup();}
};
$('o1-ready').onclick=()=>{if(session.ready())status('준비 완료. 다른 운전자를 기다립니다.');paint();};
$('o1-again').onclick=()=>{if(session.again()){$('o1-again').disabled=true;$('o1-again-state').textContent='';}};
$('o1-copy').onclick=async()=>{
  const code=$('o1-room-code'),button=$('o1-copy');let done=false;
  try{await navigator.clipboard.writeText(code.textContent);done=true;}
  catch{
    const s=getSelection(),r=document.createRange();r.selectNodeContents(code);s.removeAllRanges();s.addRange(r);
    try{done=document.execCommand('copy');}catch{}
  }
  button.textContent=done?'복사했어요':'직접 복사해 주세요';setTimeout(()=>{button.textContent='코드 복사';},2500);
};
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
setInterval(()=>{quality.refresh();if(phase==='LOBBY')paint();},1000);
setInterval(()=>{if(phase==='PICK')picker?.tick(performance.now(),authority?.seats?.some(s=>s.carId!==session.state().carId&&!s.connected));},200);
setInterval(()=>{if(phase==='PICK'&&deadline!==null)$('o1-time').textContent='남은 시간 '+(Math.max(0,deadline-performance.now())/1000).toFixed(1)+'초';},100);
if(new URLSearchParams(location.search).get('check')==='1'){
  // Read-only telemetry, sampled *after* rendering. Never expose the socket, token, key, or mutators.
  Object.defineProperty(window,'__agpO1',{value:Object.freeze({snapshot:()=>{
    const s=session.state();
    return structuredClone({phase,tick:authority?.tick??0,runId:s.runId,carId:s.carId,role:s.role,connected:s.connected,
      owned:deck?.owned??[],cards:augments.cards,synergy:augments.synergy,rivalCards:augments.loadout(s.carId==='car-0'?'car-1':'car-0'),picking:!!picker?.showing(),pickLeft:deadline===null?null:deadline-performance.now(),rolls:deck?.rolls??null,lastSeq:s.lastSeq,ack:authority?.cars.find(c=>c.id===s.carId)?.ack??null,
      authority,frame,view:view?.stats()??null,metrics:motion?.metrics()??null,network:session.metrics(),quality:report(),input,lastInputAt,lastFrameAt});
  }})});
}
paint();
