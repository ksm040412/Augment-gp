// 멀티플레이 화면. 싱글플레이 파일에서 부르지 않는다. 친구 화면이 기본이고 ?lab=1에서만 서버 주소·접속 키·1대1 시험 칸이 보인다.
// The tab owns a single live seat; leaving the page discards its in-memory recovery token.
import {createO1Session} from './o1-session.js';
import {serverFor} from './o1-server.js';
import {codeOfHash,inviteLink,readCode,showCode} from './o1-code.js';
import {cleanPerson} from './o1-people.js';
import {personCard} from './o1-profile.js';
import {createO1ResultView} from './o1-result-view.js';
import {readGarage} from '../ui/garage-storage.js?v=helmet4';
import {ag07CourseFor} from '../ui/ag07-courses.js';
import {requestEntry} from './o1-entry.js';
import {copyText} from './o1-copy.js';
import {friendOfHash} from './o1-friend-code.js';
import {createFriends} from './o1-friends.js';
import {createFriendsApi} from './o1-friends-api.js';
import {createIdStore} from './o1-id-store.js';
import {createInputPace} from './o1-input-pace.js';
import {causeText,createReturn} from './o1-return.js';
import {blockO1Zoom} from './o1-gestures.js';
import {diagnosticPanel} from './o1-diagnostic-panel.js';
import {createCadence,qualityReport} from './o1-diagnostics.js';
import {createO1Motion} from './o1-motion.js';
import {createO1View} from './o1-view.js';
import {cleanFinishClock} from './o1-finish-clock.js';
import {createAutoQuality} from './o1-auto-quality.js';
import {mountO1Condition,serviceOf} from './o1-condition.js';
import {buildTrack} from '../sim/track.js';
import {trialCard} from '../sim/augment-catalog.js';
import {teamOf} from '../sim/teams.js';
import {DEFAULT_SETTINGS,ONLINE_COURSES,ONLINE_FORMATS,courseName,neededMs,settingsText} from './o1-settings.js';
import {formatOf,formatSummary} from '../sim/race-format.js';
import {createAugmentStore,createO1Selection,resultAugmentRows} from './o1-augments.js';

const $=id=>document.getElementById(id);
const lobby=$('o1-lobby'),params=new URLSearchParams(location.search),lab=params.get('lab')==='1';
// 서버가 직접 준 화면에는 싱글플레이가 없으므로 메인 메뉴로 가는 길을 두지 않는다.
const home=location.hostname.endsWith('.workers.dev')?null:'./app.html';
lobby.innerHTML=`
  <header id="o1-head"><div><small>AUGMENT GP // MULTIPLAYER</small><h1>멀티플레이</h1></div><a id="o1-home" href="./app.html">메인 메뉴</a></header>
  <p id="o1-status" role="status">방을 만들어 친구에게 링크를 보내거나, 받은 코드로 참가하세요.</p>
  <div id="o1-open">
    <div id="o1-top"><div id="o1-me"></div><button type="button" id="o1-friends-open"><b>친구</b><small></small></button></div>
    <div id="o1-doors">
      <button type="button" id="o1-create-grid"><b>방 만들기</b><small>나 + 친구 1명 + AI 6대</small></button>
      <form id="o1-join-form"><label for="o1-code">방 코드</label><input id="o1-code" maxlength="200" placeholder="ABCD-EFGH" spellcheck="false" autocapitalize="characters" autocomplete="off" enterkeyhint="go"><button type="submit" id="o1-join">코드로 참가</button></form>
    </div>
    <div id="o1-lab" hidden>
      <label>서버 주소 <input id="o1-endpoint" type="url" spellcheck="false" autocapitalize="none" autocomplete="off"></label>
      <label>접속 키 <input id="o1-key" type="password" autocomplete="off" placeholder="필요한 시험 서버만"></label>
      <button type="button" id="o1-create">1대1 방 만들기 (시험)</button>
    </div>
  </div>
  <section id="o1-friends" aria-label="친구" hidden></section>
  <div id="o1-wait" hidden>
    <div id="o1-invite"><span>방 코드 <strong id="o1-room-code"></strong></span><button type="button" id="o1-link">링크 복사</button><button type="button" id="o1-share">공유</button><button type="button" id="o1-copy">코드 복사</button><span id="o1-seat"></span></div>
    <div id="o1-seats"></div>
    <p id="o1-mode"></p>
    <fieldset id="o1-setup" hidden><legend id="o1-setup-title"></legend>
      <div id="o1-courses" role="group" aria-label="서킷"></div><div id="o1-laps" role="group" aria-label="경기 길이"></div></fieldset>
  </div>
  <div id="o1-picking" hidden><h2 id="o1-pick-heading">증강 선택</h2>
    <p><span id="o1-time"></span> · <span id="o1-rolls"></span></p>
    <div id="o1-select"></div><p id="o1-service" hidden><span id="o1-service-preview"></span><button id="o1-service-button" type="button"></button></p><p id="o1-held"></p>
  </div>
  <p id="o1-grace" role="timer" hidden></p>
  <div id="o1-foot"><button type="button" id="o1-ready" disabled hidden>주행 준비 완료</button>
    <span id="o1-actions" hidden><button type="button" id="o1-reconnect">같은 차량으로 재접속</button>
    <button type="button" id="o1-leave">방 나가기</button></span></div>
  <small id="o1-note">온라인 결과는 커리어와 시즌에 저장되지 않아요. 상대에게는 닉네임, 차량 스킨, 헬멧만 보여요.</small>`;
$('o1-home').hidden=!home;$('o1-lab').hidden=!lab;$('o1-share').hidden=typeof navigator.share!=='function';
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
let authority=null,authorityAt=0,frame=null,deck=null,offer=null,deadline=null,requestPending=false,result=null,size=2,againSeats=[],finishClock=null;const idle=new Map(),augments=createAugmentStore();
let picker=null,pickerFor=null; // 8대의 선택 창 (싱글과 같은 화면). 못 열면 아래의 간단한 선택 칸을 쓴다
// 조작이 없는 차 → 서버가 알린 상태
let input=neutral(),lastInputAt=null,lastFrameAt=null,sceneFailed=false;
const trackURLs=['tracks','ag07-courses'].map(n=>new URL('../../data/'+n+'.json',import.meta.url)),tracks=new Map();
const session=createO1Session({entry:requestEntry,onMessage:message,onConnection:connectionChanged,onClock:(s,r,server)=>motion?.pong(s,r,server)});
$('o1-endpoint').value=serverFor(location.href);
// 내 닉네임·스킨·헬멧은 차고에서 읽기만 한다. 이 세 칸 말고는 서버로 보내지 않는다.
function myself(){let v=null;try{v=readGarage();}catch{}return cleanPerson(v?.ok?{nickname:v.nickname,livery:v.equipped,helmet:v.helmetEquipped}:null);}
let people={},shown=null; // people = 서버가 검사해 보내 준 두 사람, shown = 화면에 남겨 둔 마지막 결과
const other=()=>{const id=Object.keys(people).find(id=>id!==session.state().carId);return id?people[id]:null;};
const resultView=createO1ResultView({root:$('view3d'),home,onAgain:()=>{if(session.again())resultView.again(false,'');},onLeave:leaveRoom});
function leaveRoom(){
  shown=null;resultView.close();
  if(session.state().canResume)session.forget();else{status('방에서 나왔어요. 새 방을 만들거나 코드로 참가하세요.');paint();}
}
// 주소에는 방 코드만, 화면 이동 기록에는 내 차 번호만 남긴다(재접속 토큰은 남기지 않는다). 새로 고친 화면이 자기 자리로 돌아올 때 쓴다.
const setHash=(code,car=null)=>history.replaceState(code&&car?{room:code,car}:null,'',location.pathname+location.search+(code?'#room='+code:''));
const cadence=createCadence();let endpointLabel=null,finishedMotion=null,lastScreen=null;
// 느린 기기에 맞춘 화질은 서킷을 바꾸거나 다시 경기해도 이어진다. quality=fixed는 같은 화질로 비교하는 검사 전용이다.
const autoQuality=createAutoQuality({enabled:!(params.get('check')==='1'&&params.get('quality')==='fixed')});
const report=()=>qualityReport({endpoint:endpointLabel,phase,connected:session.state().connected,
  screen:lastScreen=view?.screen?.()??lastScreen,render:cadence.read(performance.now()),net:session.metrics(),pred:!session.state().connected&&finishedMotion?finishedMotion:motion?.metrics()??null});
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
  if(v.seconds!==null)$('o1-grace').textContent='돌아올 수 있는 시간 '+(v.seconds>=60?Math.floor(v.seconds/60)+'분 ':'')+v.seconds%60+'초';
  if(v.text!==noticeText)status(noticeText=v.text);
}
function comeBack(){if(document.hidden)return;if(!session.state().connected)backAt=performance.now();back.comeBack();notice();}
function paint(){
  const s=session.state(),racing=['RACING','RESUME'].includes(phase);
  if(s.canResume||connection==='connecting'||s.connected)friends.close(); // 방에 들어가면 친구 화면을 닫는다
  disconnectBtn.hidden=!s.connected||!racing;
  $('o1-stage').toggleAttribute('data-away',s.canResume&&!s.connected);
  lobby.hidden=resultView.showing()||connection==='connected'&&(racing&&!!view&&!sceneFailed||phase==='PICK'&&!!picker?.showing());
  visible('o1-open',!s.canResume&&connection!=='connected');
  visible('o1-wait',s.connected&&phase==='LOBBY');
  visible('o1-picking',s.connected&&phase==='PICK');
  visible('o1-home',!!home&&!s.canResume&&connection!=='connected');visible('o1-ready',s.connected&&phase==='LOBBY');
  visible('o1-actions',s.canResume||connection==='connecting');
  visible('o1-reconnect',s.canResume&&!s.connected&&connection!=='connecting');
  $('o1-ready').disabled=!view||!arrived()||sceneFailed||!s.connected||s.ready||phase!=='LOBBY'||short(settings);
  drawSetup();
  $('o1-create').disabled=$('o1-create-grid').disabled=$('o1-join').disabled=connection==='connecting';drawSeats();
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
// 친구 화면은 방·경기와 이어져 있지 않다. 친구 서버가 멈춰도 여기 말고는 달라지지 않는다.
const friendsApi=createFriendsApi({endpoint:serverFor(location.href),store:createIdStore(),profile:myself});
const friends=createFriends({root:$('o1-friends'),opener:$('o1-friends-open'),api:friendsApi,onToggle:on=>lobby.toggleAttribute('data-friends',on)});
function resetView(){
  setCondition(null);tookOver=false;augments.reset();dropScene();dropPicker();authority=null;wish=null;
  pace.clear();input=neutral();lastInputAt=null;lastFrameAt=null;deck=offer=result=deadline=null;againSeats=[];sceneFailed=false;requestPending=false;
  $('o1-seat').textContent=$('o1-room-code').textContent='';people={};
}
const ENDED={left:'방에서 나왔습니다.',forfeited:'15초 안에 돌아오지 못해 기권으로 처리됐어요. 내 차는 AI가 끝까지 몰아요. 새 방을 만들어 주세요.',
  abandoned:'한 사람이 15초 안에 돌아오지 못했거나 서버에 문제가 생겨 경기가 끝났어요. 새 방을 만들어 주세요.','abandoned-grid':'두 사람이 모두 나갔거나 서버에 문제가 생겨 경기가 끝났어요. 새 방을 만들어 주세요.','wire-version':'서버가 새 버전으로 바뀌어 이어서 달릴 수 없어요. 화면을 새로 고친 뒤 새 방을 만들어 주세요.','server-restarted':'서버가 다시 시작되어 경기가 종료됐어요. 이 경기는 이어서 할 수 없어요. 새 방을 만들거나 화면을 닫아 주세요.',
  'room-ended':'방이 이미 끝났습니다. 새 방을 만들어 주세요.','lobby-idle':'오래 출발하지 않아 방을 닫았어요. 새 방을 만들어 주세요.',
  finished:'경기가 끝나 방을 닫았습니다.','time-limit':'방 사용 시간(30분)이 끝나 닫았습니다.'};
// 들어가지 못한 이유. 쉬운 말로 다음에 할 일까지 적는다.
const WHY={'no-address':'온라인 서버 주소가 아직 설정되지 않았어요. 싱글플레이는 그대로 할 수 있어요.',
  offline:'인터넷에 연결되어 있지 않아요. 멀티플레이는 인터넷이 필요해요. 싱글플레이는 그대로 할 수 있어요.',
  blocked:'온라인 서버에 닿지 못했어요. 인터넷을 확인해 주세요. 이 네트워크에서 막혔거나 서버가 쉬는 중일 수도 있어요. 싱글플레이는 그대로 할 수 있어요.',
  'no-server':'온라인 서버가 응답하지 않아요. 잠시 뒤 다시 해 주세요. 싱글플레이는 그대로 할 수 있어요.',
  'server-busy':'온라인 서버가 요청을 받지 못했어요. 오늘 무료 사용량을 다 썼을 수도 있어요. 싱글플레이는 그대로 할 수 있어요.',
  'invalid-room':'그런 방이 없어요. 코드가 맞는지 확인하거나 친구에게 링크를 다시 받아 주세요.',
  'room-ended':'이미 끝난 방이에요. 새 방을 만들거나 친구에게 새 링크를 받아 주세요.','server-restarted':'서버가 다시 시작되어 그 방은 사라졌어요. 새 방을 만들어 주세요.',
  'room-full':'방이 꽉 찼거나 이미 경기를 시작했어요. 다른 앱에서 연 화면이 자리를 잡고 있다면 그 화면을 닫고 2분 뒤 다시 해 주세요.',
  'too-many-tries':'방 코드를 여러 번 넣어서 잠시 막았어요. 10분쯤 뒤에 다시 해 주세요.',
  'too-many-rooms':'짧은 시간에 방을 많이 만들었어요. 이미 만든 방을 쓰거나 10분쯤 뒤에 다시 해 주세요.',
  'room-limit':'지금 열려 있는 방이 많아서 새 방을 만들 수 없어요. 몇 분 뒤 다시 해 주세요. 친구 방에는 들어갈 수 있어요.',
  'daily-limit':'오늘 온라인 사용량이 거의 찼어요. 새 방은 오전 9시(한국 시간)부터 다시 만들 수 있어요. 이미 있는 방에는 들어갈 수 있어요.',
  'rooms-closed':'지금은 새 방을 잠시 받지 않아요. 나중에 다시 해 주세요. 이미 있는 방에는 들어갈 수 있어요.',
  'wire-version':'게임 화면과 서버의 버전이 달라요. 두 기기 모두 화면을 새로 고친 뒤 다시 들어와 주세요. 그래도 같으면 서버가 아직 새 버전이 아닐 수 있어요.',
  'old-server':'온라인 서버가 아직 새 버전으로 바뀌지 않았어요. 나중에 다시 해 주세요.',
  'authorization-required':'접속 키를 확인해 주세요.','invalid-access':'접속 키를 확인해 주세요.','not-configured':'서버에 접속 키가 아직 저장되지 않았어요.',
  'invalid-seat':'자리가 사용 중이거나 돌아올 수 있는 시간이 끝났어요.','wrong-room-mode':'다른 시험용 방이에요. 멀티플레이 방 코드를 넣어 주세요.',
  'drive-disabled':'지금은 온라인 서버를 쉬고 있어요. 싱글플레이는 그대로 할 수 있어요.','not-o1':'이 서버는 멀티플레이를 지원하지 않아요.',
  'forbidden-origin':'이 주소로 연 화면은 온라인 서버를 쓸 수 없어요. 공식 게임 주소에서 열어 주세요.','room-unavailable':'방에 문제가 생겼어요. 새 방을 만들어 주세요.'};
// 이 이유로 거절된 초대 링크는 다시 열어도 같다. 새로 고침 때 되풀이하지 않게 주소에서 뺀다.
const GONE=new Set(['invalid-room','room-ended','server-restarted']);
function connectionChanged({status:next,reason,canResume}){
  const was=connection,wasPhase=phase,wasAlone=(authority?.seats?.length??1)<2,completed=size===8&&phase==='RACING'&&!!authority?.cars.find(c=>c.id===session.state().carId)?.done;connection=next;
  if(next==='connecting'){if(canResume)back.connecting();else status('온라인 서버에 연결하고 있어요.');}
  if(next==='connected')back.clear();
  if(next==='offline'){
    if(!view){epoch++;opening=null;} // invalidate any unresolved asset/view creation
    wish=null;
    finishedMotion=motion?.metrics()??finishedMotion;applyPhase('OFFLINE');view?.clearInput();motion?.reset();input=neutral();frame=null;authority=null;
    setCondition(null);barState.textContent='서버 연결 끊김';
    if(!canResume&&reason==='wire-version'){back.clear();resetView();status(WHY['wire-version']);}
    else if(!canResume){back.clear();resetView();if(GONE.has(reason))setHash(null);status(reason==='invalid-access'&&!lab?WHY['old-server']:WHY[reason]??causeText(reason)+' 다시 시도해 주세요.');}
    else if(was==='connected')back.lost(reason,{allow:faultSoon,ended:wasPhase==='FINISHED',lobby:wasPhase==='LOBBY',alone:wasAlone,done:completed});
    else back.failed(reason,{allow:faultSoon});
  }
  if(next==='offline'&&shown){resultView.close();} // 다시 연결되면 서버가 결과를 또 보낸다
  if(next==='ended'){back.clear();applyPhase('OFFLINE');resetView();setHash(null);
    if(shown){resultView.show(shown);resultView.again(false,reason==='server-restarted'?'서버가 다시 시작되어 방이 닫혔어요. 새 방을 만들어 주세요.':'방이 닫혔어요. 다시 하려면 나가서 새 방을 만들어 주세요.');}
    status(ENDED[size===8&&reason==='abandoned'?'abandoned-grid':reason]??'재접속 유예가 끝나 시험이 종료됐습니다.');}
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
  waitText='';lobbyText();paint();
}
// 대기실 안내. 친구를 기다리는지, 나간 방장을 기다리는지, 출발할 수 있는지.
let waitText='',tookOver=false; // tookOver = 방장이 나가 방장을 넘겨받았다. 다음 친구가 올 때까지 그렇게 안내한다
const waitingHost=()=>session.state().role==='guest'&&!!authority?.seats?.some(s=>s.carId!==session.state().carId&&!s.connected);
function lobbyText(){
  if(phase!=='LOBBY'||!arrived()||sceneFailed||!authority)return;
  if(authority.seats.length>1)tookOver=false;
  const text=authority.seats.length<2?tookOver?'방장이 나가서 이제 내가 방장이에요. 서킷과 길이를 고를 수 있어요.':'차량이 준비됐어요. 친구를 기다리고 있어요.':waitingHost()?'방장이 돌아오기를 기다리는 중이에요. 이 화면을 켜 두세요.':'차량이 준비됐습니다. 두 운전자가 준비를 누르면 첫 증강 선택이 열립니다.';
  if(text!==waitText)status(waitText=text);
}
async function prepare(trackId){
  opening=trackId;const ticket=epoch,selfId=session.state().carId;
  try{
    const {track,def:trackDef}=await trackOf(trackId);
    if(ticket!==epoch||!session.state().connected)return;
    motion=createO1Motion({track,selfId});
    if(authority)motion.snapshot(authority,authorityAt);
    const instance=await createO1View({selfId,size,trackId,track,trackDef,laps:()=>settings.laps,onInput,augments,me:people[selfId],rival:other(),quality:autoQuality,isCurrent:()=>ticket===epoch,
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
    view=instance;opening=null;view.setRival(other());view.setPhase(phase);view.setIdle(idle);view.setFinishClock(finishClock);if(authority)view.setSignal?.(authority);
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
    size=m.aiCount+2;idle.clear();view?.setIdle(idle);finishClock=null;view?.setFinishClock(null);authority=null;result=deck=offer=null;againSeats=[];$('o1-stage').dataset.size=size;picker?.close();augments.reset();
    $('o1-key').value='';$('o1-code').value='';$('o1-room-code').textContent=showCode(m.code);setHash(m.code,m.carId);shown=null;resultView.close();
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
    drawSeats();lobbyText();
    return;
  }
  if(m.type==='people'){people=m.cars;view?.setRival(other());drawSeats();return;}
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
    if(m.reason==='time-short'&&phase==='FINISHED'){resultView.again(false,'방을 쓸 수 있는 시간이 얼마 남지 않아 다시 경기할 수 없어요. 새 방을 만들어 주세요.');return;}
    if(phase==='LOBBY'){wish=null;paint();}
    status(REFUSED[m.reason]??'요청을 반영하지 못했습니다: '+m.reason);return;
  }
  if(m.type==='result'){
    result=m;applyPhase('FINISHED');drawResult();
    status('경기가 끝났어요. 온라인 결과는 커리어에 저장되지 않아요.');paint();return;
  }
  if(m.type==='finishClock'){finishClock=cleanFinishClock(m);view?.setFinishClock(finishClock);return;}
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
  if(before==='참가자'&&host){tookOver=true;status(waitText='방장이 나가서 이제 내가 방장이에요. 서킷과 길이를 고를 수 있어요.');}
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
// 대기실의 두 자리. 닉네임·스킨·헬멧과 준비 상태를 보여 준다. 바뀐 때만 다시 그린다.
let seatsKey='';
function drawSeats(){
  if(phase!=='LOBBY'||!session.state().connected){seatsKey='';return;}
  const me=session.state().carId,rows=authority?.seats??[],mine=rows.find(s=>s.carId===me),friend=rows.find(s=>s.carId!==me);
  const note=s=>!s?'':!s.connected?(s!==mine&&waitingHost()?'기다리는 중':'연결 끊김'):s.ready?'준비 완료':s.loaded===false?'서킷 불러오는 중':'준비 전';
  const list=[[people[me],'나',note(mine),mine?.ready],[friend&&people[friend.carId],'상대',note(friend),friend?.ready]],key=JSON.stringify(list);
  if(key===seatsKey)return;seatsKey=key;
  $('o1-seats').replaceChildren(...list.map(([p,tag,text,ready])=>personCard(p??null,p?{tag,note:text,state:ready?'ready':''}:{note:tag==='나'?'내 정보를 확인하는 중':'링크를 보내고 10분 안에 돌아오세요'})));
}
// 서버가 보낸 값만 적는다. 화면이 순위나 점수를 계산하지 않는다.
function drawResult(){
  const me=session.state().carId,everyone=result.people??people,course=ag07CourseFor(settings.trackId);
  const nameOf=id=>everyone[id]?.nickname??teamOf(id)?.name??id;
  shown={result,me,people:everyone,nameOf,course:{ko:courseName(settings.trackId),en:course?.en??null},laps:settings.laps,augmentRows:size===8?resultAugmentRows(result,me,nameOf,settings.laps):[]};
  resultView.show(shown);drawAgain();
}
function drawAgain(){
  if(!shown||!session.state().connected)return;
  const me=session.state().carId,mine=againSeats.find(s=>s.carId===me),other=againSeats.find(s=>s.carId!==me);
  const gone=!other||other.out;
  resultView.again(!!mine&&!mine.again&&!gone,!mine?'':gone?'상대가 방을 나갔어요. 새 방을 만들어 주세요.':!other.connected?'상대가 잠시 끊겼어요.'+(mine.again?' 돌아오면 이어서 기다려요.':''):
    mine.again?'상대가 누르기를 기다리고 있어요.':other.again?'상대가 다시 경기를 원해요.':size===8?'두 사람이 모두 다시 경기를 누르면 대기실로 가요.':'두 사람이 모두 누르면 바로 시작해요.');
}
function enter(mode,{size:cars=8,code='',was=null}={}){
  const endpoint=lab?$('o1-endpoint').value.trim():serverFor(location.href);
  if(!endpoint){status(WHY['no-address']);return;}
  if(navigator.onLine===false){status(WHY.offline);return;}
  shown=null;resultView.close();
  try{session.open({mode,size:cars,endpoint,access:lab?$('o1-key').value:'',code,was,profile:myself()});endpointLabel=new URL(endpoint).host;cadence.reset();finishedMotion=null;}
  catch(e){status({'insecure-key':'접속 키는 WSS 주소에서만 전송합니다.','invalid-room':'방 코드는 8글자예요. 다시 확인해 주세요.',busy:'먼저 지금 방에서 나가 주세요.'}[e.message]??'서버 주소를 확인하세요. WSS 서버의 기본 주소만 입력할 수 있습니다.');}
}
$('o1-create').onclick=()=>enter('create',{size:2});$('o1-create-grid').onclick=()=>enter('create');
$('o1-join-form').onsubmit=e=>{
  e.preventDefault();if($('o1-join').disabled)return;
  const code=readCode($('o1-code').value);
  if(!code){status('방 코드는 8글자예요. 숫자 0·1과 글자 I·L·O·U는 쓰지 않아요. 초대 링크를 통째로 붙여 넣어도 돼요.');return;}
  $('o1-code').blur();enter('join',{code});
};
// 친구 링크(#friend=코드)는 확인 창만 연다. 버튼을 누르기 전에는 신청하지 않는다.
function openFriendLink(){
  const code=friendOfHash(location.hash);if(code===undefined)return false;
  const s=session.state(),busy=s.canResume||s.connected||connection==='connecting',now=busy?readCode($('o1-room-code').textContent):null;
  setHash(now,now?s.carId:null);
  if(busy)status('지금 방에 있어요. 방에서 나간 뒤 친구 링크를 다시 열어 주세요.');else friends.invite(code);
  return true;
}
// 초대 링크(#room=코드)로 열면 바로 들어간다.
function openInvite(){
  if(openFriendLink())return;
  const code=codeOfHash(location.hash);if(code===undefined)return;
  const busy=session.state().canResume||connection==='connecting';
  if(busy){
    const now=readCode($('o1-room-code').textContent);if(now)setHash(now,session.state().carId);
    if(code!==now)status('지금 방에 있어요. 다른 방으로 가려면 먼저 방 나가기를 눌러 주세요.');return;
  }
  if(!code){setHash(null);status('초대 링크가 잘렸거나 잘못됐어요. 친구에게 링크를 다시 받거나 방 코드를 넣어 주세요.');return;}
  // 새로 고친 화면이면 끊겨 있는 내 자리로 돌아간다.
  const mine=history.state,was=mine?.room===code&&/^car-[01]$/.test(mine.car)?mine.car:null;
  $('o1-code').value=showCode(code);enter('join',{code,was});
}
addEventListener('hashchange',openInvite);
if(home)$('o1-home').onclick=()=>{if(session.state().canResume)session.forget();};
for(const box of ['o1-courses','o1-laps'])$(box).onclick=e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  const old=wish??settings,next={trackId:b.dataset.track??old.trackId,laps:Number(b.dataset.laps??old.laps)};
  if(next.trackId===old.trackId&&next.laps===old.laps)return;
  if(session.change(next)){wish=next;drawSetup();}
};
$('o1-ready').onclick=()=>{if(session.ready())status('준비 완료. 다른 운전자를 기다립니다.');paint();};
const roomNow=()=>readCode($('o1-room-code').textContent);
$('o1-copy').onclick=()=>copyText(showCode(roomNow()),$('o1-copy'),'코드 복사',lobby);
$('o1-link').onclick=()=>copyText(inviteLink(location.href,roomNow()),$('o1-link'),'링크 복사',lobby);
$('o1-share').onclick=async()=>{
  const url=inviteLink(location.href,roomNow());
  try{await navigator.share({title:'증강 GP 멀티플레이',text:'증강 GP에서 같이 달려요! 방 코드 '+showCode(roomNow()),url});}
  catch(e){if(e?.name!=='AbortError')copyText(url,$('o1-link'),'링크 복사',lobby);}
};
$('o1-leave').onclick=leaveRoom;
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
// 대기실에서 새로 고침하거나 다른 화면으로 가면 자리를 바로 비운다. 같은 링크로 다시 들어올 때 '꽉 찼다'고 막히지 않게 한다.
// 혼자 있는 방은 비우면 방이 사라지므로 끊김으로만 알리고(새로 고치면 같은 자리로 돌아온다), 경기 중에는 기권이 되므로 끊김으로만 알린다.
addEventListener('pagehide',e=>{if(!e.persisted&&phase==='LOBBY'&&authority?.seats?.length>1&&session.state().connected)session.forget();else session.disconnect('hidden');});
document.addEventListener('visibilitychange',()=>{if(document.hidden)session.disconnect('hidden');});
document.addEventListener('visibilitychange',comeBack);
addEventListener('pageshow',comeBack);
for(const type of ['visibilitychange','online'])(type==='online'?window:document).addEventListener(type,()=>{if(!document.hidden&&(friends.isOpen()||!$('o1-open').hidden))friends.refresh();});
addEventListener('online',comeBack);
setInterval(()=>{if(back.stuck())session.disconnect('timeout');notice();},250);
addEventListener('blur',()=>{view?.clearInput();if(input.steer||input.throttle||input.brake)onInput(neutral());});
setInterval(()=>{quality.refresh();if(phase==='LOBBY')paint();},1000);
setInterval(()=>{if(phase==='PICK')picker?.tick(performance.now(),authority?.seats?.some(s=>s.carId!==session.state().carId&&!s.connected));},200);
setInterval(()=>{if(phase==='PICK'&&deadline!==null)$('o1-time').textContent='남은 시간 '+(Math.max(0,deadline-performance.now())/1000).toFixed(1)+'초';},100);
if(params.get('check')==='1'){
  // Read-only telemetry, sampled *after* rendering. Never expose the socket, token, key, or mutators.
  Object.defineProperty(window,'__agpO1',{value:Object.freeze({snapshot:()=>{
    const s=session.state();
    return structuredClone({phase,tick:authority?.tick??0,runId:s.runId,carId:s.carId,role:s.role,connected:s.connected,
      people,owned:deck?.owned??[],cards:augments.cards,synergy:augments.synergy,rivalCards:augments.loadout(s.carId==='car-0'?'car-1':'car-0'),picking:!!picker?.showing(),pickLeft:deadline===null?null:deadline-performance.now(),rolls:deck?.rolls??null,lastSeq:s.lastSeq,ack:authority?.cars.find(c=>c.id===s.carId)?.ack??null,
      authority,frame,view:view?.stats()??null,metrics:motion?.metrics()??null,network:session.metrics(),quality:report(),input,lastInputAt,lastFrameAt});
  }})});
}
$('o1-me').append(personCard(myself(),{tag:'나'}));
paint();
if(!lab&&!serverFor(location.href))status(WHY['no-address']);
openInvite();
// 온라인 ID가 있는 기기에서만 받은 신청 수를 한 번 묻는다. 실패해도 조용히 넘어간다.
if(!friends.isOpen()&&!location.hash)friends.refresh();
