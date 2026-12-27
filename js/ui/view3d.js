// 3D 시험 화면의 흐름 (PRD 14쪽).
// - ?view=3d                → 3D-1 하버 링 시험 (코스 자료로 만든 3D 도로·경계선·연석, 확인용 임시 카메라)
// - ?view=3d&scene=straight → 3D-0 호환성 시험 (직선 240m, 차 1대) — 기존 시험 장면을 그대로 보존
// - &cam=overview|straight|left|right|tour|tcam → 하버 링 시작 카메라 (검사·스크린샷용, tcam = 3D-2 기본 T-Cam, 차는 표시용 순회)
// - ?view=3d&drive=1&cam=cockpit → 3D-3a: 실제 주행을 콕핏 시점으로 바로 시작 (검사·확인용). 주행 중 C 키·시점 버튼으로 T-Cam ↔ 콕핏
// - ?view=3d&race=1         → 2-2c: 3D 8대 경기. 플레이어(car-0, 8번 칸)와 실제 AI 7대가 2D 경기와 같은 경기 계산(race.js)·출발 신호·팀 계수
//                             (&round=1~10&diff=easy|normal|hard, 기본 1전·보통)로 달린다. &cam=cockpit·&perf=1·&dpr 함께 쓸 수 있다. 모형 차(&mock)는 쓰지 않는다
// - ?view=3d&drive=1        → 3D-2 두 번째 작업: T-Cam 차를 실제 플레이어 주행(차량 ID car-0, 60Hz 물리, 키보드·터치)과 연결.
//                             2D 단독 주행(?solo=1)과 같은 세션·입력 부품을 쓴다. 출발 신호·경쟁 차량 없음 (2-1b 신호의 3D 재확인은 뒤 작업)
// - ?view=3d&free=1&track=…  → AG07 자유주행: 10개 서킷에서 AI 없이 내 차 한 대로 연습 (free-drive.js). &race=1 이 함께 있으면 경기가 우선한다
// 순서: WebGL 2 확인 → (되면) Three.js 장면 파일(+ 코스 자료) 불러오기 → 장면 만들기 → 그리기 반복.
// 어느 단계에서 실패해도 빈 화면으로 두지 않고 이유와 '2D 화면으로' 버튼을 보여 준다.
// 기존 2D 게임과 경기 계산은 건드리지 않는다.
import { VERSION, VIEW3D_LABEL, VIEW3D_TRACK_LABEL, VIEW3D_DRIVE_LABEL, VIEW3D_RACE_LABEL, VIEW3D_FREE_LABEL } from '../version.js';
import { buildTrack } from '../sim/track.js';
import { isCompactScreen } from '../render/layout.js';
import { createDriveLoop } from '../sim/drive-loop.js';
import { createFreeDrive } from '../sim/free-drive.js';
import { createRaceLoop } from '../sim/race-loop.js?v=checkpoint-1';
import { formatReactionTime,REACTION_HZ } from '../sim/start-reaction.js';
import { goTickOf } from '../sim/race.js';
import * as augmentRuntime from '../sim/augment.js';
import { opponentAugmentReport } from '../sim/opponent-augments.js';
import { enableSportingReview,sportingReviewOf } from '../sim/sporting-review.js';
import * as ag07RaceOptions from './ag07-race-options.js?v=0.2.72';
import * as repairRoutes from './ag07-repair-route.js';
import { enableDamage, damageOf, applyDamage, DAMAGE_PARTS, damageTrialOptions } from '../sim/damage.js';
import { enableAugmentFeedback, augmentFeedbackView } from '../sim/augment-feedback.js';
import { bindRaceSelectionBoundary } from '../input/race-selection-boundary.js';
import { createRaceResultsView } from './race-results.js?v=nav1';
import { ag07CourseFor } from './ag07-courses.js';
import { createRaceResumeCountdown } from './race-resume-countdown.js?v=2';
import { createRaceMinimap } from './race-minimap.js';
import { installBlueFlags } from '../sim/blue-flags.js';
import { createRaceProximityHUD } from './race-proximity.js';
import { DEFAULT_LAPS, lapsFromParam, formatOf } from '../sim/race-format.js';
import { parseRaceSetup, raceGridSettings, raceCardSeed, racePaces, raceStyles, setupLine } from './race-setup.js';
import { createPointerTracker } from '../input/pointer-tracker.js';
import { acceptClick } from '../input/click-source.js';
import { bindTapButton } from '../input/tap-button.js';
import { createKeyState } from '../input/key-state.js';
import { combineInputs, applyAutoAccel } from '../input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures, isGameKey } from '../input/dom-bindings.js';
import { showsHud, dashState, lightsState } from './hud3d.js';
import { perfOptions, mockSlots, createPerfMeter, perfLine } from './perf3d.js';

const STATUS_EVERY_MS = 250;  // 상태 글자 갱신 간격 (제안)
const MAX_DT = 0.1;           // 표시용 움직임 한 프레임 최대 시간(초). 탭 복귀 때 밀린 시간을 몰아 쓰지 않는다

export const CHAMPIONSHIP_ROUTE_VERSION = 3;
const ROUTE_PARAMS = new URLSearchParams(location.search);
// Any academy token precludes admission to season/checkpoint/reward storage, even if a link is malformed.
const ACADEMY_REQUESTED=ROUTE_PARAMS.has('academy');
const academyValue=ROUTE_PARAMS.get('academy');
const ACADEMY=ACADEMY_REQUESTED&&ROUTE_PARAMS.getAll('academy').length===1&&/^[1-8]$/.test(academyValue)?Number(academyValue):0;
const PARAMS=ACADEMY_REQUESTED?new URLSearchParams({view:'3d',race:'1',track:'harbor-ring',diff:'easy',launchSeed:'59'}):ROUTE_PARAMS;
const SEASON_ROUTE = PARAMS.has('season') || PARAMS.has('seasonRound');
// 파손 시험판 검증 경로(&damage=1&damagetest=…): 시작부터 내 차에 넣는 파손(0~100). 일반 경기 주소에는 없다.
const DAMAGE_TEST_PRESETS = Object.freeze({
  severe: { frontWing: 85, rearWing: 85, sidepod: 85, suspension: 85 },
  front: { frontWing: 50 }, rear: { rearWing: 50 }, side: { sidepod: 50 }, suspension: { suspension: 50 },
});
const SCENE = PARAMS.get('scene') === 'straight' ? 'straight' : 'harbor';
const RACE = SCENE === 'harbor' && PARAMS.get('race') === '1'; // 2-2c 8대 경기 (실제 주행 모드의 한 갈래)
const requestedArt = PARAMS.get('art');
// 자유주행은 기존 단독 주행(&drive=1, 하버 링 기본 차량)과 다른 경로다. 시즌 주소에서는 켜지지 않는다
const FREE = SCENE === 'harbor' && !RACE && !SEASON_ROUTE && PARAMS.get('free') === '1';
const CIRCUIT = RACE || FREE; // AG07 미니맵·후방 화면을 쓰는 주행
const AG07=FREE||RACE&&(requestedArt===null||requestedArt==='ag07');
const TRACK_ID=AG07?(PARAMS.get('track')??'harbor-ring'):'harbor-ring';
const AG07_PRACTICE=AG07&&TRACK_ID!=='harbor-ring';
const ART_RANK = ['ag06','ag05','ag04','ag03'];
const ART = AG07 ? 'ag07' : RACE && ART_RANK.includes(requestedArt) ? requestedArt : 'classic';
const DRIVE = SCENE === 'harbor' && (PARAMS.get('drive') === '1' || CIRCUIT); // 실제 주행 모드
const LABEL = SCENE === 'straight' ? VIEW3D_LABEL : RACE ? VIEW3D_RACE_LABEL : FREE ? VIEW3D_FREE_LABEL : DRIVE ? VIEW3D_DRIVE_LABEL : VIEW3D_TRACK_LABEL;
// 2-2c 경기 설정: 2D 경기(js/main.js)와 같은 읽기·같은 계수 (팀 계수 변경 없음)
const RACE_SETUP = RACE ? parseRaceSetup(PARAMS) : null;
const RACE_PACES = RACE ? racePaces(RACE_SETUP) : null;
const RACE_GRID = RACE ? raceGridSettings(PARAMS) : null;
const PLAYER_CAR = 'car-0';     // js/main.js 와 같은 플레이어 차량 ID
// 3D-4 성능 검증 (PRD 14·15쪽, 주소로만 켠다. 기본 화면은 그대로):
// &mock=8 = 모형 차를 더해 8대 예비 측정(실제 주행에서만, 그림만) · &perf=1 = 주행 시작 뒤 60초 FPS 기록·판정 · &dpr=1|1.5|2 = 해상도 상한(저사양 시험)
const PERF = perfOptions(PARAMS);
// 경기 모드에서는 모형 차를 쓰지 않는다 (실제 AI 7대와 같은 자리에 겹쳐 그리지 않게). 주소에 &mock 이 있어도 무시하고 진단창에 적는다
const MOCK_IGNORED = RACE && PERF.mock > 1;
const MOCK_COUNT = RACE ? 1 : PERF.mock;
const MAX_DPR = PERF.dpr;       // 렌더링 해상도 상한 (제안: 기본 1.5, 저사양 시험은 &dpr=1)

// 코스 자료: 2D 경기와 같은 파일·같은 계산(buildTrack)을 쓴다. 좌표를 따로 정의하지 않는다
let trackDef = null; // 코스 원자료 (제동 거리판 자료 brakeBoards 를 3D 에도 넘긴다)
async function loadTrack() {
  const res = AG07_PRACTICE
    ? await fetch('./data/ag07-courses.json', { cache: 'no-store' })
    : await fetch('./data/tracks.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`코스 파일 ${res.status}`);
  const data = await res.json();
  if(!data.tracks||!Object.hasOwn(data.tracks,TRACK_ID))throw new Error('등록된 코스가 아닙니다.');
  trackDef = data.tracks[TRACK_ID];
  return buildTrack(trackDef);
}

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// WebGL 2 가능 여부만 먼저 본다 (안 되면 Three.js 2MB를 내려받지 않는다)
function probeWebGL() {
  const out = { webgl2: false, webgl1: false, gpu: null };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (gl) {
      out.webgl2 = true;
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        out.gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      } catch { out.gpu = null; }
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext(); // 시험용 캔버스는 바로 돌려준다 (Safari 동시 컨텍스트 수 제한)
    } else {
      out.webgl1 = !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    }
  } catch { /* 확인 자체가 실패해도 아래에서 '사용 불가'로 안내 */ }
  return out;
}

export async function startView3d({ backTo2d = './?race=1', raceLoading = window.__agpRaceLoading?.get()??null, benchmark = null } = {}) {
  // Isolated GPU-lab document only. Ordinary URLs cannot activate this path.
  if(benchmark && (document.documentElement.dataset.gpuTest!=='frame'||!RACE||SEASON_ROUTE||ACADEMY_REQUESTED||!AG07)) throw Error('Invalid GPU test entry');
  if(raceLoading?.failed())return;
  if(ACADEMY_REQUESTED&&!ACADEMY){location.replace('./academy.html');return;}
  document.body.dataset.mode = 'view3d';
  document.title = `증강 GP · ${LABEL}`;
  const comparison=PARAMS.get('catalog')==='20'||(!PARAMS.has('catalog')&&PARAMS.get('stage4')==='1');
  const chooserParams=new URLSearchParams();
  if(comparison)chooserParams.set('catalog','20');
  const evolutionOption=PARAMS.get('evolution'),synergyOption=PARAMS.get('synergy');
  ag07RaceOptions.carryAG07RaceOptions(PARAMS,chooserParams,{comparison});
  // 고른 서킷·난이도·AI 유무로 돌아온다. 기본값은 적지 않아 기존 복귀 주소가 그대로다
  if(AG07&&TRACK_ID!=='harbor-ring')chooserParams.set('track',TRACK_ID);
  if(CIRCUIT&&['easy','hard'].includes(PARAMS.get('diff')))chooserParams.set('diff',PARAMS.get('diff'));
  if(FREE)chooserParams.set('ai','off');
  const chosenLaps=PARAMS.has('laps')?lapsFromParam(PARAMS.get('laps')):null;
  if(CIRCUIT&&chosenLaps&&chosenLaps!==DEFAULT_LAPS)chooserParams.set('laps',String(chosenLaps));
  const chooserQuery=chooserParams.toString();
  let seasonApi=null, championship=null, seasonFinish=null, checkpointStore=null, resumedLap=null;
  const leaveHref=ACADEMY?'./academy.html':SEASON_ROUTE?'./season.html':AG07?repairRoutes.repairChooserHref('./ag07.html'+(chooserQuery?'?'+chooserQuery:''),PARAMS):backTo2d;
  raceLoading?.setBack(leaveHref);
  const homeHref='./app.html'; // 메인 메뉴 = 앱 홈 한 곳
  const leaveText=ACADEMY?'교육 목록으로':SEASON_ROUTE?'시즌 일정으로':AG07?'서킷 선택으로':'2D 화면으로';

  const canvas = el('canvas', { id: 'view3d-canvas' });
  // 실제로 놓인 화면 크기. iPhone 은 돌리는 도중 resize 신호 때 window.innerWidth 가 옛 값일 수 있어 캔버스가 놓인 크기를 먼저 쓴다
  const viewSize = () => ({ w: canvas.clientWidth || window.innerWidth, h: canvas.clientHeight || window.innerHeight });
  canvas.setAttribute('aria-label', SCENE === 'straight' ? '3D 호환성 시험 장면' : '3D 하버 링 코스 형상 시험 장면');
  const back = el('a', { className: 'btn', href: leaveHref, textContent: '← '+leaveText });
  back.setAttribute('aria-label',leaveText);
  // 진단 정보: 위쪽 줄의 요약 버튼(상태·FPS)을 누르면 전체 정보가 펼쳐진다 (작은 화면은 접힌 채 시작)
  const infoBody = el('pre', { id: 'view3d-info-body' });
  infoBody.dataset.scroll = ''; // 주행 모드의 전역 터치 차단 예외 (긴 진단 정보 스크롤)
  const infoToggle = el('button', { type: 'button', id: 'view3d-info-toggle' });
  infoToggle.setAttribute('aria-controls', 'view3d-info-body');
  // 휴대폰 크기는 접힌 채 시작 (제안). 실제 주행 모드도 접힌 채 시작한다 (3D-3b 시야 개선: iPad·PC 에서 펼친 진단 창이 왼쪽 위 도로·하늘을 가렸다.
  // 요약 버튼에 상태·FPS 가 그대로 보이고, 누르면 펼친다). 확인용 장면(?view=3d)은 그대로 펼친 채 시작
  let infoOpen = !DRIVE && !isCompactScreen(window.innerWidth, window.innerHeight);
  const setInfoOpen = (open) => {
    infoOpen = open;
    infoBody.hidden = !open;
    infoToggle.setAttribute('aria-expanded', String(open));
    infoToggle.setAttribute('aria-label', open ? '진단 정보 접기' : '진단 정보 펼치기');
    renderInfo();
  };
  infoToggle.addEventListener('click', () => setInfoOpen(!infoOpen));
  const msgTitle = el('p', { className: 'title' });
  const msgBody = el('p');
  const msgDetail = el('p', { className: 'detail' });
  const msgBack = el('a', { className: 'btn', href: (ACADEMY||SEASON_ROUTE)?leaveHref:backTo2d, textContent: (ACADEMY||SEASON_ROUTE)?'← '+leaveText:'← 2D 화면으로' });
  const retry = el('button', { type: 'button', textContent: '다시 시도' });
  const resume = el('button', { type: 'button', textContent: '▶ 다시 그리기' });
  const msg = el('div', { id: 'view3d-msg', hidden: true }, msgTitle, msgBody, msgDetail, el('div', { className: 'row' }, msgBack, retry, resume));
  msg.setAttribute('role', 'alert');
  msg.dataset.scroll = ''; // 작은 화면에서 안내가 길면 손가락으로 스크롤 (주행 모드 전역 터치 차단의 예외)
  // 하버 링: 확인용 임시 카메라 바꾸기 (누를 때마다 전체 → 직선 → 왼쪽 코너 → 오른쪽 코너 → 순회)
  const camBtn = el('button', { type: 'button', id: 'view3d-cam', hidden: true });
  const rearToggle = CIRCUIT ? el('button', { type: 'button', id: 'view3d-rear-toggle', hidden: true, textContent: '후방' }) : null;
  let ag07SceneReady=null;
  const topBar = el('div', { id: 'view3d-bar' }, infoToggle, ...(rearToggle ? [rearToggle] : []), camBtn, back);
  const root = el('div', { id: 'view3d' }, canvas, topBar, infoBody, msg);
  // 실제 주행 모드: 정지·복구·자동 가속 버튼, 세로 화면 안내, 2D 와 같은 터치 조작 버튼(#pads 를 그대로 옮겨 쓴다)
  const pauseBtn = el('button', { type: 'button', id: 'view3d-pause', textContent: '⏸ 정지' });
  const recoverBtn = el('button', { type: 'button', id: 'view3d-recover', textContent: '↺ 복구' });
  const autoBtn = el('button', { type: 'button', id: 'view3d-auto', textContent: '자동 가속 끔' });
  const viewBtn = el('button', { type: 'button', id: 'view3d-view' }); // 시점 전환 (T-Cam ↔ 콕핏, 임시 버튼 3D-3a)
  const rotateNote = el('div', { id: 'view3d-rotate', hidden: true }, el('p', { textContent: '화면을 가로로 돌려 주세요. 돌아오면 ▶ 재개를 눌러 이어 갑니다.' }));
  // 간단한 계기판 (임시, 3D-3b 콕핏 → 3D-3c T-Cam 에도): 기존 물리 상태(속도·랩·뒤로 움직임)와 화면 상태(정지·자동 가속)를 읽어 보여 주기만 한다.
  // 기어·RPM 처럼 물리에 없는 값은 없다. 글자 계산은 js/ui/hud3d.js. 화면 아래 가운데(원래 내 차 몸체가 가리던 자리)에 둔다. 글자만 바뀔 때 고친다
  const dashSpeed = el('span', { className: 'speed', textContent: '0' });
  const dashPos = el('span', { className: 'pos', textContent: '', hidden: true }); // 2-2c 경기 순위 칸 (경기 모드만)
  const dashLap = el('span', { className: 'lap', textContent: '' });
  const dashRev = el('span', { className: 'rev', textContent: '후진', hidden: true });
  const dashPause = el('span', { className: 'flag pause', textContent: '정지', hidden: true });
  const dashAuto = el('span', { className: 'flag auto', textContent: '자동', hidden: true });
  const dash = el('div', { id: 'view3d-dash', hidden: true },
    el('div', { className: 'row' }, dashSpeed, el('span', { className: 'unit', textContent: 'km/h' })), el('div', { className: 'row small' }, dashPos, dashLap, dashRev),
    el('div', { className: 'row flags' }, dashPause, dashAuto));
  dash.setAttribute('aria-hidden', 'true'); // 매 프레임 바뀌는 숫자라 화면 읽기가 계속 읽지 않게 한다 (진단 요약에 같은 정보가 있다)
  // 2-2c 출발 신호 (경기 모드만): 불 5개, 신호 중에만 보이고 출발하면 숨긴다. 화면 위 가운데(하늘 자리). 손가락을 가로채지 않는다
  const lightDots = Array.from({ length: 5 }, () => el('span', { className: 'dot' }));
  const lightsBox = el('div', { id: 'view3d-lights', hidden: true }, ...lightDots);
  lightsBox.setAttribute('aria-hidden', 'true');
  const pads = DRIVE ? document.getElementById('pads') : null;
  if (DRIVE) {
    root.append(el('div', { id: 'view3d-drive' }, viewBtn, pauseBtn, recoverBtn, autoBtn), dash, rotateNote);
    if (RACE) root.append(lightsBox);
    if (pads) root.append(pads);
  }
  const freeStart=FREE?el('div',{id:'view3d-free-start',hidden:true,textContent:'가속을 누르면 출발합니다'}):null;
  if(freeStart){freeStart.setAttribute('role','status');root.append(freeStart);}
  const preparation=RACE?createRaceResumeCountdown():null;
  const countdown=preparation?el('div',{id:'view3d-resume-countdown'}):null;
  const countdownText=countdown?el('span',{className:'sr-only'}):null;
  if(countdown){
    countdown.setAttribute('role','status');
    countdown.setAttribute('aria-atomic','true');
    countdown.append(countdownText);
    root.append(countdown);
  }
  document.body.append(root);
  retry.addEventListener('click', () => location.reload());

  const st = {
    status: 'checking', reason: null, detail: null, webgl2: null, webgl1: null, gpu: null, revision: null,
    frames: 0, fps: 0, firstFrameMs: null, threeLoadMs: null, artLoadMs: null,
    artRequested: ART, artFallback: null, lost: 0, restored: 0,
  };
  let scene = null;
  let stats = null;
  // 실제 주행 모드 상태 (DRIVE 가 아니면 쓰지 않음)
  let drive = null, academy=null, coach=null, academyModule=null, academyArt=null;
  // Only the AG06 presentation profile populates these. Existing race/pad
  // elements and every simulation object remain the same on all art routes.
  let ag06Api=null, ag06Ui=null, ag06State=null, ag06MenuVisible=false;
  let ag07Presentation=null,ag07Hud=null,ag07Audio=null,ag07Enabling=false,stage4Active=false,catalog30Active=false,evolutionActive=false,augmentNotice=null,sportingTrial=false,damageTrial=false,damageHud=null,mountDamageHud=null;
  let ag07Practice=AG07_PRACTICE,ag07CatalogSize=0,legendaryTrial=null,legendaryPicker=null,legendaryOverrides=null,legendaryPreset=null;
  let ag07EnableGeneration=0,ag07Prefs=null,ag07PrefsApi=null,ag07CatalogApi=null;
  let ag07Launch=null,ag07LaunchSignal=null,ag07LaunchApi=null,ag07Cue=null,ag07ResumeCount=0;
  let ag06CardsTick=-1, ag06Cards=[];
  let ag06PauseRelease=null;
  const ag06MenuOpen=()=>!!ag06Ui?.menu.isOpen();
  let raceResults = null, trackRecorder = null;
  let selectionView=null,selectionBoundary=null,wasSelectionHeld=false;
  let synergyApi=null,comboUi=null,extendedEvolution=false,comboTick=-1,comboState=null;
  const currentCombos=()=>{
    if(!synergyApi||!drive?.race)return null;
    if(comboTick!==drive.race.tick){comboTick=drive.race.tick;comboState=synergyApi.synergyRaceView(drive.race,drive.carId);}
    return comboState;
  };
  let repairApi=null; // present only when this race actually enabled recovery
  // 아카데미가 새 단계의 경기로 바꾼 순간: 남은 입력과 이전 경기를 보던 표시만 비운다
  function onAcademyStage(){
    clearAll();
    ag06CardsTick=-1;comboTick=-1;rearRecoveries=-1;
    if(ag07LaunchSignal&&ag07LaunchApi)ag07LaunchSignal=ag07LaunchApi.createAG07LaunchSignal(
      drive.race.lights?{lights:drive.race.lights,goTick:goTickOf(drive.race.lights)}:ag07Launch);
    mountDamageHud?.();
    proximity?.setRace(drive.race);
    if(ag06Ui)ag06Ui.menu.update(ag06State,currentAG06Cards());
  }
  const selectionHeld=()=>!!drive?.selection?.held;
  const preparing=()=>!!preparation?.holding;
  let preparationFocused=true;
  let preparationLabel=null;
  let minimap = null, mapPlayerPose = null, mapRivalPoses = FREE ? [] : null;
  let proximity = null;
  const raceEnded = () => RACE && !!drive?.race.byId[PLAYER_CAR].finished;
  const rearFps = PARAMS.get('rear') === '15' ? 15 : 20;
  let rearHud = null, rearSlot = null, rearBox = null, rearDirty = true, rearTooSmall = false;
  let rearRequested = false, rearRecoveries = -1;
  const rearFrame = { now: 0, fps: rearFps, box: null };
  function rearViewFrame(now) {
    if (!rearHud || (ACADEMY && ACADEMY!==4 && ACADEMY!==8)) return null;
    const available = st.status === 'running' && showsHud(scene.view) && !portrait && !infoOpen &&
      !(inputBlocked() && !(raceLoading?.active() && st.firstFrameMs===null && msg.hidden)) && !selectionHeld() && !raceEnded() && !rearTooSmall && window.innerHeight >= 270 && !ag06MenuOpen();
    const on = available && rearRequested;
    if (rearToggle.hidden === available) rearToggle.hidden = !available;
    if (rearSlot.hidden === on) {
      rearSlot.hidden = !on;
      rearHud.toggleAttribute('data-rear', on);
      proximity?.invalidateLayout();
      rearDirty = true;
    }
    if (!on) return null;
    if (rearDirty) {
      // 패널 배치가 달라졌을 때만 DOM을 잰다. 좌상단 CSS 좌표 → 아래가 0인 같은 WebGL 화면.
      const r = rearSlot.getBoundingClientRect();
      rearDirty = false;
      if (r.width < 64) {
        rearTooSmall = true; // 드문 큰 안전 여백에서도 빈 미러나 보이지 않는 버튼을 남기지 않는다.
        rearToggle.hidden = rearSlot.hidden = true;
        rearHud.removeAttribute('data-rear');
        return null;
      }
      rearBox = { x: r.left, y: viewSize().h - r.bottom, width: r.width, height: r.height };
    }
    if (rearRecoveries !== drive.session.recoveries) {
      rearRecoveries = drive.session.recoveries;
      scene.resetRearMirror();
    }
    if (!rearBox) return null;
    rearFrame.now = now;
    rearFrame.box = rearBox;
    return rearFrame;
  }
  let frameStepForTest = null, frameStepAt = 0; // 숫자 하나 또는 차례로 돌려 쓰는 목록 (검사 전용, 2-2d P3 불규칙 프레임)
  let virtualNow = 0;
  let paused = false;
  // 60초 FPS 측정 (주행 시작 시각부터 고정 1000ms 구간, 구간마다 실제 그린 프레임 수. 정지·세로·안내창·탭 숨김이 걸친 구간은 뺀다, perf3d.js)
  const perfRec = DRIVE && PERF.perf ? createPerfMeter() : null;
  const isPortrait = () => { const { w, h } = viewSize(); return h > w; };
  let portrait = isPortrait();
  let autoAccel = false; // 자동 가속 (PRD 3쪽 옵션). 기본은 끔 (2D 와 같음, 제안)
  let input = { steer: 0, throttle: 0, brake: 0 };
  const touch = createPointerTracker();
  const keys = createKeyState();
  const throttlePresses = new Map(); // AG07 manual touch only, keyed by physical pointer
  let touchBind = null; // 터치 버튼 연결 (진단: 활성 포인터·터치 수·최근 해제)
  let stepsTotal = 0;
  function driveInfo() {
    const v = drive.view(), q = drive.poses();
    return {
      carId: drive.carId, tick: v.tick, x: v.x, y: v.y, heading: v.heading, speed: v.speed, forward: v.forward, steer: v.steer,
      surface: v.surface, lap: v.lap, started: v.started, nextCp: v.nextCp, lastCp: v.lastCp, dist: v.dist, recoveries: v.recoveries,
      lapTimes: [...drive.session.lapTimes], reverseHold: drive.session.car.reverseHold,
      input: { ...input }, frameInput: drive.lastFrame ? { steer: drive.lastFrame.steer, throttle: drive.lastFrame.throttle, brake: drive.lastFrame.brake } : null,
      locked: !!drive.session.locked,
      race: RACE ? raceSnapshot() : null,
      ...(FREE?{free:{waiting:drive.waiting,cars:drive.race.cars.length,bestLap:drive.session.bestLap,lastLap:drive.session.lastLap}}:{}),
      dash: { shown: !dash.hidden, view: dash.dataset.view || null, speed: dashSpeed.textContent, pos: dashPos.hidden ? null : dashPos.textContent, lap: dashLap.textContent, rev: !dashRev.hidden, paused: !dashPause.hidden, auto: !dashAuto.hidden },
      autoAccel, paused, portrait, pointers: touch.count(), touchDiag: touchBind ? touchBind.diag() : null, pendingRecover: drive.pendingRecover, tapPending: drive.tapPending, tapUsed: drive.tapUsed, tapApplied: drive.tapApplied, ...(ag07Presentation?{throttleTapUsed:drive.throttleTapUsed}:{}), scriptLeft: drive.scriptLeft,
      alpha: q.alpha, prev: { ...q.prev }, cur: { ...q.cur }, steerPrev: q.prevSteer, steerCur: q.curSteer, steps: stepsTotal, // prev·cur·alpha: 그린 자세 확인용 (마지막 두 계산 자세)
    };
  }
  // 2-2c 경기 상태 (검사·진단용, 읽기만): 신호·순위·완주, 경기 설정·계수, 다른 차 7대의 계산 자세와 그린 자세
  function raceSnapshot() {
    const r = drive.raceInfo();
    const drawn = scene && scene.stats ? scene.stats().rivals : null;
    return { ...r, ...(drive.race.launchReaction?{startReaction:drive.race.launchReaction.view(drive.carId)}:{}), setup: { ...RACE_SETUP }, paces: { ...RACE_PACES }, lightsShown: !lightsBox.hidden, lightsLit: lightDots.filter((d) => d.classList.contains('on')).length,
      cars: drive.race.cars.map((c) => ({ id: c.id, slot: c.slot, isPlayer: c.isPlayer, control: c.driver.type, pace: c.driver.pace ?? null, x: c.session.car.x, y: c.session.car.y, heading: c.session.car.heading,
        dist: c.session.dist, tick: c.session.tick, lap: c.session.lap, nextCp: c.session.nextCp, finished: c.finished, recoveries: c.session.recoveries, surface: c.session.surface,
        ghost: !!c.ghost, contacts: c.contact.count, touching: [...c.contact.active], yaw: c.session.car.yaw || 0, spinning: c.spin.active, spins: c.spin.count })),
      // 2-3a 접촉 기록 요약 (읽기만): 시작 횟수·최근 기록 10개
      contact: { starts: drive.race.contact.log.filter((e) => e.type === 'start').length, recent: drive.race.contact.log.slice(-10).map((e) => ({ ...e })) },
      // 2-3a-2 스핀 기록 요약 (읽기만)
      spin: { starts: drive.race.contact.log.filter((e) => e.type === 'spin').length, ends: drive.race.contact.log.filter((e) => e.type === 'spin-end').length },
      drawn: drawn ? drawn.list : null, alpha: drive.poses().alpha,
      others: drive.others().map((o) => ({ id: o.id, prev: { ...o.prev }, cur: { ...o.cur } })) };
  }
  window.__agp3d = Object.freeze({ // 자동 검사용 읽기 전용 창구
    snapshot: () => ({
      version: VERSION, label: LABEL, scene: SCENE, view: scene && scene.view ? scene.view : null, ...st, msgShown: !msg.hidden, msgTitle: msgTitle.textContent, msgBody: msgBody.textContent, infoOpen,
      ...(ag07Presentation?{ag07:{course:TRACK_ID,practice:ag07Practice,sceneryReady:ag07SceneReady,
        ...(stage4Active||catalog30Active?{stage4:true}:{}),
        ...(catalog30Active?{catalogSize:ag07CatalogSize,evolution:evolutionActive}:{}),
        ...(legendaryTrial?{legendaryTrial}:{}),
        ...(legendaryOverrides?{legendaryOverrides}:{}),
        ...(legendaryPreset?{legendaryPreset}:{}),
        ...(extendedEvolution?{extendedEvolution:true}:{}),
        ...(synergyApi?{synergy:currentCombos()}:{}),
        ...(sportingTrial?{sportingTrial:true,stewarding:sportingReviewOf(drive.race,drive.carId)}:{}),
        ...(repairApi?{recovery:repairApi.readRepair(drive.race,drive.carId),recoveryMode:repairApi.readRepairMode(drive.race)}:{}),
        ...(damageTrial?{damage:Object.fromEntries(drive.race.cars.map(c=>[c.id,damageOf(drive.race,c.id)]))}:{}),
        launch:ag07LaunchSignal?.status()??null,
        audio:ag07Audio?.status()??{enabled:false,playing:false,unavailable:true}}}:{}),
      ...(ag06Ui?{ag06:{menuOpen:ag06MenuOpen(),page:ag06Ui.menu.page?.()??null,settings:{...ag06State},owned:currentAG06Cards()}}:{}),
      cssW: window.innerWidth, cssH: window.innerHeight, deviceDpr: window.devicePixelRatio || 1,
      // 그리기 호출·메모리는 마지막으로 그린 프레임 값을 바로 읽는다 (진단 글자용 stats 는 0.25초마다라, 시점 전환 직후 검사에서 이전 시점 값이 남을 수 있었다)
      canvasW: canvas.width, canvasH: canvas.height, ...(scene && scene.stats ? scene.stats() : stats || {}),
      drive: drive ? driveInfo() : null,
      raceResult: raceResults?.snapshot() ?? null,
      ...(academy?{academy:academy.snapshot(),academyGuides:academyArt?.stats()}:{}),
      raceSelection: drive?.selection?.snapshot() ?? null,
      opponentAugments: RACE && drive ? opponentAugmentReport(drive.race) : null,
      raceResume: drive?.selection ? preparation.snapshot() : null,
      perf: { options: { ...PERF }, recorder: perfRec ? { ...perfRec.result(), samples: perfRec.samples, started: perfRec.started, skipped: perfRec.skipped } : null },
    }),
    // 검사용: 평면 점이 지금 카메라 화면 어디에 그려지는지 (하버 링만)
    project: (x, y, h = 0) => (scene && scene.project ? scene.project(x, y, h) : null),
    // 검사용: 순회 카메라를 진행 거리 s 에 세우기 (null = 다시 움직임)
    holdTour: (s) => (scene && scene.holdTour ? scene.holdTour(s) : null),
    // 검사용: 다음 프레임에서 카메라·투영·픽셀을 한 번에 읽기 (자동 검사 전용, 평소에는 호출되지 않음)
    probe: (spec) => (scene && scene.requestProbe ? scene.requestProbe(spec) : null),
    setTourStep: (dt) => (scene && scene.setTourStep ? scene.setTourStep(dt) : null),
    setPillarOpacity: (a) => (scene && scene.setPillarOpacity ? scene.setPillarOpacity(a) : null), // 검사용: 콕핏 기둥 불투명도 (원본 1·개선 0.25 비교)
    setTestCar: (pose) => (scene && scene.setTestCar ? scene.setTestCar(pose) : null), // 검사 전용 정지 앞차 (그림만, 경기 계산·AI 와 무관)
    setWheelSteer: (v) => (scene && scene.setWheelSteer ? scene.setWheelSteer(v) : null), // 검사 전용: 콕핏 핸들 각도 고정 (그림만)
    setTestHide: (o) => (scene && scene.setTestHide ? scene.setTestHide(o) : null), // 검사 전용: 내 차·핸들 숨기기 (화면 차이 비교)
    // 검사 전용 (실제 주행 모드): 화면 프레임마다 실제 경과 시간 대신 ms 만큼 지난 것으로 계산 (30·60FPS 흉내). null = 실제 시간
    // 목록을 주면 프레임마다 차례로 돌려 쓴다 (예: [1000 / 60, 1000 / 30] = 60·30FPS 간격이 번갈아 오는 기기 흉내)
    setFrameStep: (ms) => { if(SEASON_ROUTE)return null; frameStepAt = 0; frameStepForTest = Array.isArray(ms) ? (ms.length && ms.every((v) => v > 0) ? [...ms] : null) : (ms > 0 ? ms : null); return frameStepForTest; },
    // 검사 전용: 계산 순번마다 정해 둔 입력을 차례로 넣는다 (같은 입력 재생). 끝나면 계산을 멈춘다
    playInputs: (list) => (drive && !SEASON_ROUTE ? drive.playInputs(list) : null),
  });

  setInfoOpen(infoOpen);
  window.addEventListener('resize', renderInfo); // 화면을 돌리면 위쪽 줄 글자 길이도 다시 정한다

  function showMsg(title, body, detail, { canResume = false, canRetry = true } = {}) {
    msgTitle.textContent = title;
    msgBody.textContent = body;
    msgDetail.textContent = detail || '';
    resume.hidden = !canResume;
    resume.disabled = true;
    retry.hidden = !canRetry;
    setMsgShown(true);
    renderInfo();
  }
  // 안내창이 떠 있는 동안: 주행 조작 버튼·정지/복구/자동 가속 줄을 숨기고(안내 버튼을 가리지 않게, Codex 3D-2 검토 P2)
  // 주행 입력을 모두 비우고 받지 않는다 (WebGL 초기화 실패·화면 손실, PRD 14쪽 '입력을 비우고 경기를 정지')
  function setMsgShown(on) {
    msg.hidden = !on;
    if (on) root.dataset.msg = ''; else delete root.dataset.msg;
    if (drive) { if (on) interruptPreparation(); clearAll(); syncPerf(); syncAG06Menu(); }
  }
  function fail(reason, title, body, detail) {
    st.status = 'failed';
    st.reason = reason;
    st.detail = detail || null;
    canvas.hidden = true;
    const seasonHelp=SEASON_ROUTE&&['no-webgl2','module','data','selection','init'].includes(reason);
    showMsg(title, seasonHelp?'시즌 경기는 3D에서만 진행됩니다. 다시 시도하거나 시즌 일정으로 돌아가세요. 점수는 변경되지 않았습니다.':body, detail);
    if(raceLoading?.active()){
      if(ACADEMY||SEASON_ROUTE||AG07){msgBack.href=leaveHref;msgBack.textContent='← '+leaveText;}
      raceLoading.fail(detail||body,msg);
    }
  }

  function renderInfo() {
    if(ag06Ui&&!ag06State.fps&&!infoOpen)return;
    const s = stats || {};
    const yes = (v) => (v === null ? '미확인' : v ? '사용 가능' : '사용 불가');
    const stateText = { checking: '확인 중', loading: 'Three.js 불러오는 중', running: '실행 중', hidden: '탭 숨김(그리기 멈춤)', lost: '화면 꺼짐(복구 대기)', failed: '실행 불가' }[st.status];
    // 작은 화면(휴대폰): 위쪽 줄 [60 FPS ▾] [🎥 전체] [← 2D] 처럼 줄여서 글자가 잘리지 않게 한다 (Codex 3D-1 검토 P2). 전체 정보는 펼친 창에 그대로
    const short = isCompactScreen(window.innerWidth, window.innerHeight);
    const arrow = infoOpen ? '▾' : '▸';
    if (short) {
      const shortState = { checking: '확인 중', loading: '불러오는 중', running: st.fps ? `${st.fps} FPS` : 'FPS 측정', hidden: '멈춤', lost: '꺼짐', failed: '실행 불가' }[st.status];
      infoToggle.textContent = `${shortState} ${arrow}`;
    } else {
      infoToggle.textContent = `${arrow} ${stateText}${st.status === 'running' ? (st.fps ? ` · ${st.fps} FPS` : ' · FPS 측정 중') : ''}`;
    }
    back.textContent = AG07?'← 서킷 선택':short ? '← 2D' : '← 2D 화면으로';
    infoBody.textContent = [
      `v${VERSION} · ${LABEL}`,
      ...(ART !== 'classic' ? [st.artFallback ? `${ART.toUpperCase()} 에셋을 열지 못해 ${stats?.art && stats.art !== 'classic' ? stats.art.toUpperCase() : '기본'} 그래픽을 사용합니다.` : `${ART.toUpperCase()} 그래픽 실험`] : []),
      `상태: ${stateText}`,
      `WebGL 2: ${yes(st.webgl2)}${st.webgl2 === false ? ` (WebGL 1: ${yes(st.webgl1)})` : ''}`,
      `Three.js: ${st.revision ? `r${st.revision}` : '미확인'}`,
      `GPU: ${st.gpu || '미확인'}`,
      `FPS: ${st.status !== 'running' ? '-' : st.fps || '측정 중'}`,
      `화면: ${window.innerWidth}×${window.innerHeight} (CSS px)`,
      `렌더링: ${s.bufferW ? `${s.bufferW}×${s.bufferH} px` : '미확인'} · DPR ${s.dpr ?? '미확인'} (기기 ${window.devicePixelRatio || 1}, 상한 ${MAX_DPR})`,
      `그리기 호출: ${s.calls ?? '미확인'} · 삼각형: ${s.triangles ?? '미확인'}`,
      ...(DRIVE && (MOCK_COUNT > 1 || perfRec || RACE) ? [`성능 시험: 차 ${RACE ? `${1 + (s.rivals ? s.rivals.count : 0)}대 (실제 AI ${s.rivals ? s.rivals.count : 0}대)` : `${s.mock ? s.mock.count + 1 : 1}대${MOCK_COUNT > 1 ? ' (모형 포함, 그림만)' : ''}`} · 해상도 상한 ${MAX_DPR}${MOCK_IGNORED ? ' · 경기 모드라 모형 차(&mock) 무시' : ''}`] : []),
      ...(RACE && drive ? (() => { const r = drive.raceInfo(); return [`경기: ${setupLine(RACE_SETUP, RACE_PACES)}`, `순위: ${r.finished ? `완주 ${r.position}위` : `${r.position}위/${r.cars}`} · 완주 ${r.finishOrder.length}대 · 순번 ${r.tick}`]; })() : []),
      ...(perfRec ? [perfLine(perfRec.result())] : []),
      ...(s.geometry ? [`코스: ${s.track.name} ${Math.round(s.track.length)}m · 정점 ${s.geometry.vertices} · 삼각형 ${s.geometry.triangles}`, `카메라: ${scene.viewLabels[s.view]} (임시)`] : []),
      // 진단창 랩 = 완료한 랩 수('완료 0랩'). 계기판의 '랩 N'은 지금 달리는 랩이라 글자를 달리한다 (Codex v0.2.23 검토 P3)
      ...(drive ? (() => { const d = driveInfo(); return [`주행: ${d.carId} · ${Math.round(d.speed * 3.6)} km/h · 완료 ${d.lap}랩 · 복구 ${d.recoveries} · 자동 가속 ${d.autoAccel ? '켬' : '끔'}${d.paused ? ' · 정지' : ''}`]; })() : []),
      `첫 화면: ${st.firstFrameMs === null ? '미확인' : `${Math.round(st.firstFrameMs)} ms`} (Three.js 불러오기 ${st.threeLoadMs === null ? '미확인' : `${Math.round(st.threeLoadMs)} ms`})`,
    ].join('\n');
  }

  // 실제 주행 모드 입력 (2D js/main.js 와 같은 부품·같은 규칙). 경기 계산에는 입력 프레임으로만 전달된다
  // 입력을 받지 않는 상태: 화면 손실·실행 불가·안내창 표시 중 (자동 가속 설정은 그대로 두고, 유효 입력만 0)
  function inputBlocked() { return !!raceLoading?.blocks() || st.status === 'lost' || st.status === 'failed' || !msg.hidden; }
  function refreshInput() {
    const blocked = inputBlocked() || selectionHeld() ||
      (preparing() && (paused || portrait || !preparationFocused || document.hidden || st.status !== 'running')) ||
      !!(ag06Ui&&(paused||portrait||document.hidden||ag06MenuOpen()));
    const pressed = blocked ? [new Set()] : [touch.pressed(), keys.pressed()];
    input = blocked ? { steer: 0, throttle: 0, brake: 0 } : applyAutoAccel(combineInputs(...pressed), autoAccel&&!academyModule?.manualOnly(ACADEMY));
    // Draw pressed pads during preparation but never seed the short-tap latch
    // or feed controls to a paused vehicle. GO publishes this live held set.
    if (blocked || input.brake || autoAccel || keys.pressed().has('throttle')) {
      throttlePresses.clear();
      drive.clearThrottleTap?.();
    }
    if (!preparing()) {
      drive.setInput({ ...input, autoAccel, manualThrottle:pressed.some(x=>x.has('throttle')), atMs:drive.race?.launchReaction?.active?(frameStepForTest===null?performance.now():virtualNow):undefined, steerHeld: pressed.some((x) => x.has('left') || x.has('right')) }); // v0.2.47
      if (blocked) drive.clearTap();
    }
    if (pads) for (const b of pads.querySelectorAll('[data-control]')) b.classList.toggle('on', pressed.some((x) => x.has(b.dataset.control)));
  }
  function renderPreparation() {
    const label=preparation?.label??null;
    if(label===preparationLabel)return;
    preparationLabel=label;
    countdown.querySelector('.digit')?.remove();
    if(label){
      const body=el('span',{className:'digit',textContent:label});
      body.setAttribute('aria-hidden','true');
      countdown.prepend(body);
      countdown.dataset.phase=label;
    }else delete countdown.dataset.phase;
    countdownText.textContent=!label?'':label==='GO'?'경기 재개':'재개까지 '+label+'초';
  }
  function interruptPreparation() {
    if(!preparation)return;
    if(preparing())selectionBoundary?.transition();
    preparation.interrupt();
    renderPreparation();
  }
  function confirmAugment(action) {
    const x=drive.confirmSelection(action);
    if(x?.ok&&ag06Api){ag06Api.recordAG06Receipt(drive,x.receipt);ag06CardsTick=-1;comboTick=-1;}
    if(x?.ok&&(!ACADEMY||ACADEMY===8)&&preparation.start(x.receipt.lap,frameStepForTest===null?performance.now():virtualNow))renderPreparation();
    return x;
  }
  // 탭 이탈·창 포커스 잃음·화면 회전·입력 취소: 모든 눌림과 아직 계산되지 않은 복구 요청을 비운다 (입력 고착 방지, PRD 3쪽)
  function clearAll() {
    ag07Audio?.setActive(false);
    ag07Audio?.cancelTest?.();
    if(augmentNotice)augmentNotice.clear(augmentFeedbackView(drive.race,drive.carId));
    throttlePresses.clear();
    drive.clearStartInput?.();
    drive.clearPending();
    drive.clearTap(); // 아직 계산에 안 실린 짧은 조향 탭도 버린다 (정지·재개·초기화 뒤 실리지 않게, v0.2.47)
    if (touchBind) touchBind.clear(); else touch.clearAll(); // 터치 기록 + 보조 안전망 기록 함께 (P1 입력 고착)
    keys.clearAll();
    refreshInput();
  }
  // 성능 측정 제외 상태(정지·세로 화면·안내창·화면 손실)를 바뀌는 순간 측정기에 알린다 (Codex v0.2.26 검토 P2: 정지 중 프레임 공백을 0 FPS 로 세지 않게)
  function syncPerf() { if (perfRec) perfRec.setExcluded(performance.now(), paused || portrait || inputBlocked() || selectionHeld() || preparing()); }
  function syncSelection(){
    if(!selectionView){if(AG07)syncAG06Menu();return;}
    const held=selectionHeld();
    if(held!==wasSelectionHeld){
      wasSelectionHeld=held;
      selectionBoundary.transition();
      clearAll();
      syncPerf();
    }
    // A context/rotation notice may take priority visually, never discard the offer.
    if(held||selectionView.showing())selectionView.sync(drive.selection.snapshot(),
      st.status==='running'&&!portrait&&!inputBlocked());
    syncAG06Menu();
  }
  function currentAG06Cards() {
    if(!ag06Ui||FREE)return [];
    // Authoritative committed tick + explicit confirmed receipt invalidation.
    // Meter/status DOM keeps its existing nodes and never mutates the race.
    const tick=drive.race.tick;
    if(tick!==ag06CardsTick){
      ag06CardsTick=tick;
      ag06Cards=ag06Api.readAG06Owned({drive,includeFinished:true,authoritative:stage4Active||catalog30Active});
      const combos=currentCombos()?.completed;
      if(combos?.length)ag06Cards=ag06Cards.map(c=>{
        const member=combos.filter(x=>x.ingredients.includes(c.id));
        return member.length?{...c,comboLabels:member.map(x=>x.label).join(' · '),comboActive:member.some(x=>x.active)}:c;
      });
    }
    return ag06Cards;
  }
  function syncAG06Menu(){
    if(!ag06Ui)return;
    const canOpen=paused&&!!scene&&st.status==='running'&&!document.hidden&&!portrait&&
      !inputBlocked()&&!selectionHeld()&&!raceEnded();
    if(canOpen===ag06MenuVisible)return;
    ag06MenuVisible=canOpen;
    selectionBoundary?.transition();
    const restoreFocus=st.status==='running'&&!portrait&&!inputBlocked()&&!selectionHeld()&&!document.hidden&&!raceEnded();
    ag06Ui.menu.setOpen(canOpen,{settings:ag06State,cards:currentAG06Cards(),trigger:pauseBtn,returnFocus:restoreFocus});
    if(canOpen&&synergyApi)comboUi.syncComboDetails(root.querySelector('.ag06-menu-page-owned'),currentCombos());
    root.toggleAttribute('data-ag06-menu',canOpen);
    rearDirty=true;
    proximity?.invalidateLayout();
  }
  function syncAG06Flags(){
    if(!ag06Ui)return;
    root.dataset.ag06Map=ag06State.minimap?'on':'off';
    root.dataset.ag06Debug=ag06State.fps?'on':'off';
    root.dataset.ag06Pads=ag06State.touchControls?'on':'off';
    root.dataset.ag06Density=ag06State.hudSize;
  }
  function rememberAG07(key,value){
    if(ag07Prefs&&!ACADEMY&&!benchmark)ag07PrefsApi.saveAG07Preference(key,value);
  }
  function syncAG07Setting(patch){
    ag06State={...ag06State,...patch};
    ag06Ui?.menu.update(ag06State,currentAG06Cards());
    return ag06State;
  }
  function enableAG07Audio(event,{test=false,manual=false}={}){
    if(!ag07Audio||!event?.isTrusted||document.hidden||st.status!=='running'||portrait)return false;
    if(manual){
      rememberAG07('ag07Sound',true);
      syncAG07Setting({ag07Sound:true});
    }
    if(ag07Enabling&&!test)return ag06State;
    const attempt=++ag07EnableGeneration;
    ag07Enabling=true;
    // Invoke native construction/resume inside the trusted event, never
    // after a timer or await. A normal gesture does not play a test tone.
    ag07Audio.enable({test}).then(ok=>{
      if(attempt!==ag07EnableGeneration)return;
      ag07Enabling=false;
      syncAG07Setting({});
      if(manual)ag06Ui?.menu.setNote(ok&&test?'확인음을 보냈습니다. 들리지 않으면 기기의 미디어 음량과 오디오 출력을 확인하세요.':
        !ok?'오디오를 시작하지 못했습니다. 이 버튼을 다시 눌러 주세요.':'');
    }).catch(()=>{
      if(attempt!==ag07EnableGeneration)return;
      ag07Enabling=false;
      syncAG07Setting({});
      if(manual)ag06Ui?.menu.setNote('오디오를 시작하지 못했습니다. 이 버튼을 다시 눌러 주세요.');
    });
    return ag06State;
  }
  function setAG07Sound(want,event,playTest=true){
    if(!ag07Audio||!event?.isTrusted)return false;
    if(want)return enableAG07Audio(event,{test:playTest,manual:true});
    ++ag07EnableGeneration;
    ag07Enabling=false;
    ag07Audio.disable();
    rememberAG07('ag07Sound',false);
    return syncAG07Setting({ag07Sound:false});
  }
  function unlockAG07OnGesture(event){
    if(!ag06State.ag07Sound||ag07Enabling||!event.isTrusted||document.hidden||portrait||
      st.status!=='running'||inputBlocked()||raceEnded())return;
    const status=ag07Audio.status();
    if(!status.available||(status.enabled&&!status.needsGesture))return;
    if(event.type==='keydown'){
      if(event.repeat||!isGameKey(event)||
        !/^(Arrow(Up|Down|Left|Right)|Key[WASDCR]|Enter|Space|Digit[123])$/.test(event.code))return;
    }else if(event.type==='pointerup'&&event.pointerType!=='pen')return;
    // Touch owns touchend (including older mobile Safari); mouse owns click.
    // Do not try a touch pointerup first and occupy a pending native resume.
    const path=event.composedPath();
    const selector=path.some(node=>node?.id==='race-augment-overlay');
    if(path.some(node=>node?.id==='ag07-sound'||node?.dataset?.ag06Setting==='ag07Sound'||
      node?.dataset?.ag06Setting==='ag07SoundTest'))return; // Explicit controls own activation.
    if(event.type!=='keydown'&&(!path.includes(root)&&!selector||
      !path.some(node=>node?.tagName==='BUTTON'||node===canvas)))return;
    enableAG07Audio(event);
  }
  function setAG06Setting(key,value,event){
    if(!ag06Ui||!paused||!ag06MenuOpen()||inputBlocked()||selectionHeld())return false;
    if(key==='autoAccel'&&academyModule?.manualOnly(ACADEMY))return false;
    if(ag07Presentation&&key==='ag07Sound')return setAG07Sound(value,event);
    if(ag07Presentation&&key==='ag07SoundTest')return setAG07Sound(true,event,true);
    if(ag07Presentation&&key==='ag07Volume'&&Object.hasOwn(ag07Presentation.AG07_VOLUME,value)){
      ag07Audio?.setVolume(ag07Presentation.AG07_VOLUME[value]);
      rememberAG07('ag07Volume',value);
      return syncAG07Setting({ag07Volume:value});
    }
    if(ag07Presentation&&key==='ag07Motion'&&typeof value==='boolean')return syncAG07Setting({ag07Motion:value});
    if(!ag06Api.acceptedAG06Setting(key,value))return false;
    if(key==='camera'){
      scene.setView(value);
      stats = scene.stats();
      labelViews();
      rememberAG07('camera',scene.view);
    }else if(key==='autoAccel'){
      autoAccel=value;
      autoBtn.setAttribute('aria-pressed',String(value));
      clearAll();
    }else if(key==='rearView'){
      if(value&&scene.rearMirrorFailed?.())return false;
      rearRequested=value;
      rememberAG07('rearView',value);
      rearToggle.setAttribute('aria-pressed',String(value));
      rearDirty=true; rearTooSmall=false;
      if(!value)scene.resetRearMirror?.();
    }else if(key==='touchControls'){
      clearAll();
    }else if(key==='fps'&&!value){
      setInfoOpen(false);
    }
    ag06State={...ag06State,[key]:value};
    syncAG06Flags();
    rearDirty=true; rearTooSmall=false;
    proximity?.invalidateLayout();
    updateDash();
    renderInfo();
    ag06Ui.menu.update(ag06State,currentAG06Cards());
    return ag06State;
  }
  function resumeAG06(){
    if(ag06Ui&&ag06MenuOpen()&&paused&&!portrait&&!inputBlocked()&&!selectionHeld()&&!raceEnded()){
      setPaused(false);
      return true;
    }
    return false;
  }
  function setPaused(p) {
    if (p) interruptPreparation();
    // Presses begun during the pause also belong to the old preparation epoch.
    else if (paused && preparing()) selectionBoundary?.transition();
    if(ag06Api&&paused!==p)selectionBoundary?.transition();
    paused = p;
    syncPerf();
    // 정지·재개 때 모든 눌림(터치·키보드)과 남은 복구 요청을 비운다 (P1 입력 고착). 자동 가속 설정은 그대로
    clearAll();
    if(!ag06Ui)pauseBtn.textContent = paused ? '▶ 재개' : '⏸ 정지';
    else pauseBtn.setAttribute('aria-label',paused?'정지 메뉴':'일시정지');
    pauseBtn.setAttribute('aria-pressed', String(paused));
    syncAG06Menu();
    // Preserve explicit auto-accel preference, but never retain old presses.
    if(ag06Ui&&!p)refreshInput();
    if (scene) updateDash();
    renderInfo();
  }
  // 세로 화면에서는 재개할 수 없다. 가로로 돌아온 뒤 직접 재개 (PRD 3쪽)
  // 화면 손실·안내 중에는 정지·재개·복구도 받지 않는다 (손실 중 R 이 복구 뒤 실행되지 않게, Codex 3D-2 검토 P1)
  // 완주한 뒤에는 정지할 것이 없으므로 정지 버튼·Esc 가 결과 창을 다시 연다
  function togglePause() { if (raceEnded() && raceResults) { if (!inputBlocked() && !selectionHeld()) raceResults.show(); return; } if (!ag06MenuOpen() && !raceEnded() && !portrait && !inputBlocked() && !selectionHeld()) setPaused(!paused); }
  function requestRecover() { if (!raceEnded() && !paused && !portrait && !inputBlocked() && !selectionHeld() && !preparing()) drive.requestRecover(); }
  // 시점 전환 (3D-3a): T-Cam ↔ 콕핏. 그리기만 바뀐다 — 주행 고리·입력·정지 상태는 건드리지 않는다.
  // 다른 확인용 카메라(전체 등)에서 누르면 기본 시점 T-Cam 으로 돌아온다. 안내창(화면 손실 등) 중에는 받지 않는다
  function toggleOnboard() {
    if (!scene || !scene.setView || inputBlocked() || selectionHeld() || ag06MenuOpen()) return;
    scene.setView(scene.view === 'tcam' ? 'cockpit' : 'tcam');
    rememberAG07('camera',scene.view);
    updateDash();
    stats = scene.stats();
    labelViews();
    renderInfo();
  }
  function labelViews() {
    if (!scene) return;
    const next = scene.view === 'tcam' ? 'cockpit' : 'tcam';
    if(!ag06Ui)viewBtn.textContent = `👁 ${scene.viewLabels[next]}`;
    else if(ag06State.camera!==scene.view){
      ag06State={...ag06State,camera:scene.view};
      rearDirty=true;
    }
    viewBtn.setAttribute('aria-label', `시점 바꾸기 (지금: ${scene.viewLabels[scene.view]}, 누르면 ${scene.viewLabels[next]})`);
    if (camLabel) camLabel();
  }
  let camLabel = null;
  // 계기판 글자 (js/ui/hud3d.js dashState: 속도 = 차 속력 m/s × 3.6 반올림, 랩 = 잠금 '출발 대기' / 결승선 전 / 완료 랩 + 1,
  // 후진 = 차 앞 방향 속도가 뒤쪽, 정지·자동 가속 = 화면 상태). T-Cam·콕핏에서 보인다 (확인용 카메라에서는 숨김). 바뀐 칸만 고친다
  const dashText = { speed: '', pos: undefined, lap: '', rev: null, paused: null, auto: null, flags: null, shown: null, view: null };
  function updateAG07(r){
    if(!ag07Hud||!r)return;
    const live=st.status==='running'&&!document.hidden&&preparationFocused&&!paused&&!portrait&&
      !inputBlocked()&&!selectionHeld()&&!preparing()&&!raceEnded()&&!academy?.holding;
    const car=drive.session.car,speed=Math.hypot(car.vx,car.vy);
    const audioOn=!!ag06State.ag07Sound;
    const audioStatus=ag07Audio?.status();
    ag07Hud.update({managed:!!ag07Audio,audible:audioOn,starting:ag07Enabling,
      waiting:audioOn&&audioStatus?.context===null&&audioStatus.available,
      retry:audioOn&&(!audioStatus?.enabled||!!audioStatus.needsGesture),
      active:live,enabled:ag06State.ag07Motion,speed,blue:live && showsHud(scene.view) ? drive.race?.blueFlags?.get(drive.carId) : null});
    // Read the exact same committed lamp state painted by updateLights.
    // Consume it even when inaudible, with no sound queued for later.
    const audible=live&&audioOn&&audioStatus?.enabled&&audioStatus.context==='running'&&
      !audioStatus.muted&&audioStatus.volume>0;
    const red=ag07LaunchSignal?.take(r,{audible});
    const notice=augmentNotice?.update(augmentFeedbackView(drive.race,drive.carId),{
      live:live&&r.lights?.phase==='go'&&showsHud(scene.view),
      now:virtualNow,motion:ag06State.ag07Motion,
      cards:evolutionActive?currentAG06Cards():null,tick:drive.race.tick,combos:currentCombos(),
      defer:!!root.dataset.ag07StartGrade,
    });
    // 파손 단계 상승 알림은 증강 발동 알림보다 소리 우선(같은 프레임이면 파손 소리 하나만). 글자 알림은 서로 다른 자리라 둘 다 보인다.
    const damageCue=damageHud?.update({live:live&&r.lights?.phase==='go',now:virtualNow,shown:showsHud(scene.view)})??null;
    if(damageHud&&ag06MenuOpen())damageHud.syncDetail();
    const cue=red??ag07Cue??(audible?damageCue??notice:null);
    ag07Cue=null;
    if(!ag07Audio)return;
    if(!live||!audioOn){ag07Audio.setActive(false);return;}
    const inputs=drive.lastFrame??input;
    const rivals=drive.race.cars.filter(c=>!c.isPlayer).map(c=>{
      const other=c.session.car;
      return {id:c.id,x:other.x,y:other.y,vx:other.vx,vy:other.vy,speed:Math.hypot(other.vx,other.vy),
        ghost:!!c.ghost,finished:c.finished};
    });
    ag07Audio.update({active:true,speed,throttle:inputs?.throttle??0,brake:inputs?.brake??0,steer:inputs?.steer??0,
      surface:drive.session.surface,view:scene.view,player:car,rivals,cue,launchLocked:r.lights?.phase!=='go'});
  }
  function updateDash() {
    const shown = !!scene && showsHud(scene.view);
    if (shown !== dashText.shown) { dash.hidden = !shown; dashText.shown = shown; }
    const raceNow = RACE ? drive.raceInfo() : null; // 한 프레임에 한 번만 읽는다
    if (RACE) updateLights(raceNow);
    const hudRace=FREE?drive.raceInfo():raceNow; // 자유주행은 순위 없는 상태만 HUD 에 준다
    if(ag07Hud)updateAG07(hudRace);
    if(freeStart)freeStart.hidden=!(shown&&drive.waiting&&st.status==='running'&&!paused&&!portrait&&!inputBlocked());
    if (!shown) return;
    if (scene.view !== dashText.view) { dash.dataset.view = scene.view; dashText.view = scene.view; }
    const view=drive.view();
    const d = dashState(view, { locked: drive.session.locked, paused, autoAccel, race: raceNow });
    if(ag06Ui){
      const stats=ag06Api.ag06Telemetry({
        raceInfo:hudRace,view,car:drive.race.byId[drive.carId],artView:scene.view,dash:d,
        trackName:drive.race.track.name==='하버 링'?'HARBOR RING':drive.race.track.name,paused,
      });
      if(ag07Presentation)stats.ahead=ag07Presentation.ag07Ahead({raceInfo:hudRace,track:drive.race.track,
        byId:drive.race.byId,carId:drive.carId});
      ag06Ui.hud.update(stats);
      ag06Ui.owned.update(currentAG06Cards());
      comboUi?.syncComboStrip?.(ag06Ui.hud.ownedNode,currentCombos());
    }
    const pos = d.pos ?? null;
    if (pos !== dashText.pos) { dashPos.hidden = pos === null; dashPos.textContent = pos || ''; dashText.pos = pos; }
    if (d.speed !== dashText.speed) { dashSpeed.textContent = d.speed; dashText.speed = d.speed; }
    if (d.lap !== dashText.lap) { dashLap.textContent = d.lap; dashText.lap = d.lap; }
    if (d.rev !== dashText.rev) { dashRev.hidden = !d.rev; dashText.rev = d.rev; }
    if (d.paused !== dashText.paused) { dashPause.hidden = !d.paused; dashText.paused = d.paused; }
    if (d.auto !== dashText.auto) { dashAuto.hidden = !d.auto; dashText.auto = d.auto; }
    const flags = d.paused || d.auto; // 정지·자동 줄은 켜진 것이 있을 때만 자리를 차지한다
    if (flags !== dashText.flags) { dash.toggleAttribute('data-flags', flags); dashText.flags = flags; }
  }
  // 2-2c 출발 신호: 경기 계산의 신호 상태(lightsAt)만 읽어 불 개수를 맞춘다. 바뀔 때만 고친다
  let litShown = -1;
  function updateLights(r) {
    const result=drive?.race?.launchReaction?.view(drive.carId);
    const visible=!paused&&!document.hidden&&!portrait&&!ag06MenuOpen()&&!selectionHeld()&&!inputBlocked();
    const allowed=r.lights?.phase==='go'&&visible;
    const jump=result?.jumpStart&&drive.race.launchReaction.jumpStatus(drive.carId,r.tick);
    const warning=visible&&jump?.remainingTicks>0;
    if(warning){
      const text=allowed?'출발까지 '+(Math.ceil(jump.remainingTicks/6)/10).toFixed(1)+'초':'출발 지연 +1.0초';
      let note=lightsBox.querySelector('.ag07-jump');
      if(!note){
        note=el('span',{className:'ag07-jump'},el('strong',{textContent:'⚠ 부정 출발 · JUMP START'}),el('small'));
        lightsBox.append(note);
      }
      if(note.lastChild.textContent!==text)note.lastChild.textContent=text;
      lightsBox.dataset.jump=allowed?'countdown':'red';
      lightsBox.removeAttribute('aria-hidden');
    }else if(lightsBox.dataset.jump){
      delete lightsBox.dataset.jump;lightsBox.querySelector('.ag07-jump')?.remove();
      lightsBox.setAttribute('aria-hidden','true');litShown=-2;
    }
    if(warning&&allowed){
      lightsBox.hidden=false;litShown=-2;return;
    }
    const phase=allowed&&result&&(result.awaitRelease?'release':result.tick==null&&autoAccel?'waiting':
      !result.deferred&&result.tick!=null&&r.tick>=result.tick&&r.tick-result.tick<REACTION_HZ*1.5?'measured':null);
    if(phase){
      if(root.dataset.ag07StartGrade!==phase){
        root.dataset.ag07StartGrade=phase;
        lightsBox.querySelector('.ag07-start-call')?.remove();
        const label=phase==='release'?'가속을 놓고 다시 누르세요':phase==='waiting'?'가속을 눌러 출발하세요':
          'REACTION TIME '+formatReactionTime(result.delayTicks);
        const note=el('strong',{className:'ag07-start-call',textContent:label});
        note.setAttribute('role','status');lightsBox.removeAttribute('aria-hidden');lightsBox.append(note);lightsBox.hidden=false;
      }
      litShown=-2;return;
    }
    if(root.dataset.ag07StartGrade){delete root.dataset.ag07StartGrade;lightsBox.setAttribute('aria-hidden','true');lightsBox.querySelector('.ag07-start-call')?.remove();}
    const L = lightsState(r);
    const lit = L.shown ? L.lit : -1;
    if (lit === litShown) return;
    litShown = lit;
    lightsBox.hidden = !L.shown;
    lightDots.forEach((d, k) => d.classList.toggle('on', k < L.lit));
  }
  function checkOrientation() {
    const now = isPortrait();
    if (now !== portrait) { interruptPreparation(); clearAll(); }
    if (now && !paused) setPaused(true);
    portrait = now;
    syncPerf();
    rotateNote.hidden = !portrait;
    syncSelection();
  }
  function setupDriveInput() {
    blockPageGestures();
    const accelPad=ag07Presentation?pads?.querySelector('[data-control="throttle"]'):null;
    const liveManual=()=>!autoAccel&&!paused&&!portrait&&!document.hidden&&!ag06MenuOpen()&&
      !inputBlocked()&&!selectionHeld()&&!preparing()&&!raceEnded()&&!drive.session.locked&&
      !touch.pressed().has('brake')&&!keys.pressed().has('brake')&&!keys.pressed().has('throttle');
    const insideAccel=(x,y)=>{
      const r=accelPad.getBoundingClientRect();
      return x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;
    };
    accelPad?.addEventListener('pointermove',ev=>{
      const start=throttlePresses.get(ev.pointerId);
      if(start!==undefined&&(start!==drive.race.tick||!insideAccel(ev.clientX,ev.clientY)))throttlePresses.delete(ev.pointerId);
    },{passive:true});
    if (pads) touchBind = bindTouchButtons(pads, touch, refreshInput, (ev) => {
      const cancelledStartGas=ev.control==='throttle'&&
        (ev.type==='cancel'||ev.type==='sync'||ev.type==='up'&&accelPad&&!insideAccel(ev.x,ev.y));
      if(cancelledStartGas&&!touch.pressed().has('throttle')&&!keys.pressed().has('throttle'))drive.clearStartInput?.();
      if ((ev.type === 'cancel' || ev.type === 'sync') && (ev.control === 'left' || ev.control === 'right')) drive.clearTap();
      if (!accelPad || ev.control!=='throttle' || ev.pointerType!=='touch') return;
      if (ev.type==='down') {
        if (ev.trusted&&liveManual()) throttlePresses.set(ev.pointerId,drive.race.tick);
        return;
      }
      const start=throttlePresses.get(ev.pointerId);
      throttlePresses.delete(ev.pointerId);
      // Release before a committed tick, not a cancelled, moved-out or old
      // phase gesture. Other held touches continue to supply normal gas.
      if (ev.type!=='up'||!ev.trusted||start!==drive.race.tick||!liveManual()||touch.pressed().has('throttle'))return;
      if (insideAccel(ev.x,ev.y))drive.queueThrottleTap();
    });
    bindKeyboard(keys, refreshInput, togglePause,{ignoreRepeat:action=>action==='throttle'&&
      drive.race?.launchReaction?.view(drive.carId)?.tick===null});
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyR' && !e.repeat && isGameKey(e)) requestRecover(); }); // 복구 키 (2D 와 같음, 제안)
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.repeat && isGameKey(e)) { e.preventDefault(); toggleOnboard(); } }); // 시점 키 C (2D 카메라 키와 같은 글자, 제안)
    // 터치·펜은 손을 뗄 때 바꾼다: 다른 손가락이 조작 버튼을 누르고 있으면 브라우저가 click 을 만들지 않기 때문 (멀티터치 중 전환).
    // 단, 이 버튼에서 누른 손가락이 '버튼 안에서' 떨어질 때만 바꾼다 (Codex 3D-3a 검토 P2): 터치는 누른 버튼이 pointerup 을 받으므로
    // 밖으로 밀고 나가 떼도 이 버튼에 오기 때문에 실제 좌표로 확인한다. 취소(pointercancel)는 바꾸지 않는다.
    // 터치 뒤 브라우저가 따라 만든 click 만 0.8초 동안 무시한다 (중복 전환 방지). 마우스·키보드(Enter·Space)는 click 으로 바꾼다.
    // 터치 직후라도 키보드 click(detail 0)·마우스 click 은 받는다 (Codex 3D-3a 재검토: 터치 뒤 0.8초 안의 Enter 가 무시되던 문제, js/input/click-source.js).
    const viewDown = new Set();
    let touchEndedAt = -1e9;
    let lastDownType = '';
    const insideView = (e) => { const r = viewBtn.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    viewBtn.addEventListener('pointerdown', (e) => { lastDownType = e.pointerType; if (e.pointerType !== 'mouse') viewDown.add(e.pointerId); });
    viewBtn.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') return;
      touchEndedAt = performance.now();
      const mine = viewDown.delete(e.pointerId);
      if (mine && insideView(e)) toggleOnboard();
    });
    viewBtn.addEventListener('pointercancel', (e) => { if (viewDown.delete(e.pointerId)) touchEndedAt = performance.now(); });
    viewBtn.addEventListener('click', (e) => {
      if (acceptClick({ detail: e.detail, pointerType: e.pointerType, lastDownType, sinceTouchEndMs: performance.now() - touchEndedAt })) toggleOnboard();
    });
    if(selectionBoundary){
      window.addEventListener('blur',()=>{preparationFocused=false;});
      window.addEventListener('focus',()=>{preparationFocused=true;});
      window.addEventListener('pageshow',()=>{if(document.hasFocus())preparationFocused=true;});
    }
    bindSafetyClear(()=>{
      interruptPreparation();
      clearAll();
    }, { onHidden: () => drive.hide(), onVisible: () => {
      if(document.hasFocus())preparationFocused=true;
      drive.show();
    } });
    window.addEventListener('resize', checkOrientation);
    if(ag06Api){
      // Chromium can retarget the pause tap's compatibility click onto a
      // newly opened dialog's Resume at the same coordinates. No prior
      // menu press exists in that case. Real next presses and keyboard
      // activation remain valid, and the native hitboxes are not moved.
      window.addEventListener('pointerdown',e=>{
        if(e.isTrusted)ag06PauseRelease=null;
      },true);
      pauseBtn.addEventListener('pointerup',e=>{
        if(!e.isTrusted||!e.pointerType||e.pointerType==='mouse')return;
        const r=pauseBtn.getBoundingClientRect();
        if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
          ag06PauseRelease={x:e.clientX,y:e.clientY,until:performance.now()+800};
        }
      },true);
      window.addEventListener('click',e=>{
        const p=ag06PauseRelease,opened=ag06MenuOpen()?ag06Ui.menu.node:document.querySelector('#race-results[open]');
        if(!p||!opened||performance.now()>=p.until||
          !(e.detail>0||e.pointerType)||!opened.contains(e.target)||
          Math.hypot(e.clientX-p.x,e.clientY-p.y)>24)return;
        ag06PauseRelease=null;
        if(e.cancelable)e.preventDefault();
        e.stopImmediatePropagation();
      },true);
    }
    bindTapButton(pauseBtn, togglePause); // 가속을 누른 채 다른 손가락으로 눌러도 정지 (모바일은 이때 click 을 만들지 않음, v0.2.47)
    // 복구·자동 가속도 정지 버튼과 같은 방식 (가속을 누른 채 다른 손가락으로 눌러도 동작, v0.2.48 독립 검토 P2-1)
    bindTapButton(recoverBtn, requestRecover);
    if(!academyModule?.manualOnly(ACADEMY))bindTapButton(autoBtn, () => {
      if(inputBlocked()||selectionHeld())return;
      autoAccel = !autoAccel;
      if(ag06Ui)ag06State={...ag06State,autoAccel};
      autoBtn.textContent = `자동 가속 ${autoAccel ? '켬' : '끔'}`;
      autoBtn.setAttribute('aria-pressed', String(autoAccel));
      refreshInput();
      if (scene) updateDash();
    });
    autoBtn.setAttribute('aria-pressed', 'false');
    pauseBtn.setAttribute('aria-pressed', 'false');
    checkOrientation();
    if (portrait) setPaused(true); // 세로로 열면 정지 상태로 시작
    refreshInput();
  }

  let careerOpening=null,playerLivery='original',playerHelmet='helmet-original',playerNickname=null;
  if(SEASON_ROUTE){
    try {
      seasonApi=await import('./championship-race.js?v=helmet4');
      if(seasonApi.CHAMPIONSHIP_RACE_VERSION!==7)throw new Error('시즌 모듈 버전 불일치');
      championship=seasonApi.admitChampionshipRace(PARAMS);
      if(championship.kind==='archived'){ location.replace(championship.href); return; }
      if(championship.kind!=='race')throw new Error(championship.reason || '잘못된 경기 주소');
      careerOpening=seasonApi.captureCareerAdmission();
    } catch(error) {
      fail('championship','시즌 경기를 열 수 없습니다.',String(error.message??error),'시즌 점수는 변경되지 않았습니다.');
      return;
    }
  }
  // 1) WebGL 2 확인
  const probe = probeWebGL();
  Object.assign(st, probe);
  if (!probe.webgl2) {
    fail('no-webgl2', '이 기기에서는 3D 화면을 실행할 수 없습니다.', '브라우저의 WebGL 지원 상태를 확인해 주세요. 2D 게임은 그대로 쓸 수 있습니다.',
      probe.webgl1
        ? '원인: 이 브라우저는 WebGL 2를 지원하지 않습니다(WebGL 1만 가능). 브라우저를 최신 버전으로 바꿔 보세요.'
        : '원인: WebGL이 꺼져 있거나 지원되지 않습니다. PC라면 브라우저 설정에서 "그래픽 가속 사용"이 켜져 있는지 확인해 주세요.');
    return;
  }

  // 2) Three.js 장면 파일 불러오기
  st.status = 'loading';
  renderInfo();
  let mod, track = null, trackError = null;
  const t0 = performance.now();
  try {
    if (SCENE === 'straight') mod = await import('../render/3d/test-scene.js');
    else [mod, track] = await Promise.all([import('../render/3d/harbor-scene.js?v=helmet4'), loadTrack().catch((e) => { trackError = e; return null; })]);
  } catch (e) {
    fail('module', '3D 화면 파일을 불러오지 못했습니다.', '인터넷 연결을 확인하고 다시 시도해 주세요. 2D 게임은 그대로 쓸 수 있습니다.', `원인: ${e && e.message ? e.message : e}`);
    return;
  }
  st.threeLoadMs = performance.now() - t0;
  if (SCENE === 'harbor' && !track) {
    // 코스 파일(data/tracks.json)은 2D 게임도 같이 쓴다 → 3D 전용 파일 실패와 달리 '2D는 그대로'라고 안내하지 않는다 (Codex 3D-1 검토 P2)
    const help=AG07_PRACTICE
      ? '선택한 연습 코스 자료를 열 수 없습니다. 인터넷 연결을 확인하고 다시 시도해 주세요. 아래에서 서킷 선택으로 돌아갈 수 있습니다.'
      : '코스 자료는 2D 게임도 함께 쓰므로, 지금은 2D 게임도 열리지 않거나 주행이 제한될 수 있습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    fail('data', '코스 자료를 불러오지 못했습니다.', help, `원인: ${trackError && trackError.message ? trackError.message : trackError}`);
    return;
  }

  if(raceLoading?.failed())return;
  raceLoading?.step(2);
  // Harbor can fall back to official AG06, then stock. An alternate course
  // must keep its own track and practice rules; never draw Harbor art on it.
  // Explicit comparison routes keep the established fallback chain.
  let artPack = null;
  if (ART !== 'classic') {
    const artAt = performance.now();
    const loaders = {
      ag07: async () => {
        const [layer,presentation,pack,prefsApi,catalogApi]=await Promise.all([import('./ag06-entry.js?v=nav1'),
          import('./ag07-presentation.js'),import('../render/3d/ag07-pack.js?v=helmet4'),import('./ag07-preferences.js'),import('./ag07-catalog-route.js')]);
        const release=await layer.acquireAG06Styles();
        let removeAG07=()=>{};
        try{
          removeAG07=await presentation.acquireAG07Styles();
          const art=await pack.loadAG07Pack(TRACK_ID);
          ag06Api=layer;ag07Presentation=presentation;ag07SceneReady=art.sceneryReady;ag07PrefsApi=prefsApi;ag07CatalogApi=catalogApi;
          return art;
        }catch(e){removeAG07();release();throw e;}
      },
      ag06: async () => {
        const layer=await import('./ag06-entry.js?v=nav1');
        const release=await layer.acquireAG06Styles();
        try {
          const art=await (await import('../render/3d/ag05-pack.js')).loadAG05({approvedGloves:true});
          ag06Api=layer;
          return {...art,id:'ag06'};
        }catch(e){release();throw e;}
      },
      ag05: async () => (await import('../render/3d/ag05-pack.js')).loadAG05(),
      ag04: async () => (await import('../render/3d/ag04-pack.js')).loadAG04(),
      ag03: async () => ({id:'ag03', ...(await (await import('../render/3d/ag03-pack.js')).loadAG03())}),
    };
    const failures=[];
    const candidates=AG07 ? (AG07_PRACTICE||FREE ? ['ag07'] : ['ag07','ag06'])
      : requestedArt==='ag06' ? ART_RANK : ART_RANK.slice(ART_RANK.indexOf(ART));
    for(const kind of candidates){
      try { artPack = await loaders[kind](); break; }
      catch(e) { failures.push(kind.toUpperCase()+': '+String(e?.message ?? e)); }
    }
    if(failures.length){
      st.artFallback=failures.join(' / ');
      infoToggle.title=`${ART.toUpperCase()} 에셋을 열지 못해 ${artPack?.id?.toUpperCase() ?? '기본'} 그래픽으로 실행합니다.`;
    }
    st.artLoadMs=performance.now()-artAt;
  }

  if(raceLoading?.failed())return;
  if(await window.__agpMainStylesReady===false){fail('style','경기 스타일을 불러오지 못했습니다.','인터넷 연결을 확인해 주세요.','기본 경기 CSS 파일 오류');return;}
  if(raceLoading?.failed())return;
  raceLoading?.step(3);
  // 3) 장면 만들기 (실제 주행 모드면 먼저 주행 고리를 만든다: 2D 와 같은 세션·60Hz 시계)
  let lerpPose = null, lerpSteer = null, lerpRoll = null;
  if(ag07Presentation&&!benchmark){
    try{const garage=(await import('./garage-storage.js?v=helmet4')).readGarage();playerLivery=garage.equipped;playerHelmet=garage.helmetEquipped??'helmet-original';playerNickname=garage.ok?garage.nickname:null;}catch{}
  }
  if(ag07Presentation){
    ag07Prefs=ag07PrefsApi.resolveAG07Preferences(PARAMS,benchmark?{}:ag07PrefsApi.readAG07Preferences());
    rearRequested=ag07Prefs.rearView;
    // 자유주행은 증강·진화·시너지를 모두 쓰지 않는다
    const catalog=FREE?{stage4:false,catalog30:false,evolution:false,practice:true,catalogSize:0,synergy:false,extendedEvolution:false}:ag07CatalogApi.ag07CatalogRoute({params:PARAMS,track,course:TRACK_ID,ag07Route:AG07,ag07Ready:true});
    stage4Active=catalog.stage4; catalog30Active=catalog.catalog30; evolutionActive=catalog.evolution===true; ag07Practice=catalog.practice;
    ag07CatalogSize=catalog.catalogSize;
    if(RACE)legendaryPreset=(ag07RaceOptions.ag07OfficialLegendaryPreset??ag07RaceOptions.ag07LegendaryPreset)?.(PARAMS,catalog30Active)??null;
    if(RACE&&augmentRuntime.legendaryTrialOf)
      legendaryTrial=legendaryPreset?'candidate':(ag07RaceOptions.ag07LegendaryTrial?.(PARAMS,catalog30Active)??null);
    if(legendaryTrial){
      // A mixed cache must not feed new IDs to a previous picker or deck.
      // Treat the explicit query as a request, not proof that the build supports it.
      try{
        const [deck,picker]=await Promise.all([import('../sim/augment-catalog.js'),import('./race-augment-selection.js')]);
        if(deck.trialCard?.('L12','candidate')&&picker.supportsLegendaryTrial===true)legendaryPicker=picker;
        else legendaryTrial=null;
      }catch{legendaryTrial=null;}
    }
    if(legendaryTrial&&augmentRuntime.legendaryOverridesOf&&legendaryPicker?.legendaryRetestPickerVersion===1&&
        ag06Api?.readAG06Owned?.legendaryRetestVersion===1)
      legendaryOverrides=ag07RaceOptions.ag07LegendaryOverrides?.(PARAMS,legendaryTrial,legendaryPreset)??null;
    extendedEvolution=evolutionActive&&(catalog.extendedEvolution??(evolutionOption==='extended'));
    if(RACE&&catalog30Active&&(catalog.synergy??(synergyOption==='1'))){
      try{[synergyApi,comboUi]=await Promise.all([import('../sim/synergy-runtime.js'),import('./ag07-synergy-view.js')]);}
      catch(error){synergyApi=null;comboUi=null;console.warn('시너지 시험 모듈을 열지 못해 기본 증강 경기로 진행합니다.',error);}
      // An old synergy renderer/runtime may coexist with a new route in cache.
      // Do not start a retest under a partial bundle with stale magnitudes.
      if(legendaryOverrides&&synergyApi?.legendaryRetestSynergyVersion!==1)legendaryOverrides=null;
    }
    // Never silently substitute the old B/−15 candidate for integrated rules.
    if(legendaryPreset&&(!legendaryTrial||!legendaryOverrides)){
      legendaryTrial=null;legendaryOverrides=null;legendaryPreset=null;
    }
    document.title=FREE?'Augment GP · 자유주행':'Augment GP · AG07';
    if(RACE)try{
      const launch=await import('./ag07-launch.js');
      ag07LaunchApi=launch;
      ag07Launch=launch.ag07LaunchPlan(PARAMS);
      ag07LaunchSignal=launch.createAG07LaunchSignal(ag07Launch);
    }catch(error){console.warn('AG07 variable launch unavailable; keeping the standard race start.',error);}
  }
  if (DRIVE) {
    // 규칙이 바뀌기 전에 시작해 저장한 시즌 경기는 끝까지 그때 규칙으로 이어 간다.
    // 표시 없음 = v0.2.81까지(규칙 1), 2 = v0.2.94까지(규칙 2), 3 = 지금
    let enableSynergy=synergyApi?.enableSynergies,legacyRules=0;
    if(championship&&synergyApi)try{
      const {readChampionshipCheckpoint}=await import('./championship-checkpoint.js?v=helmet4');
      const prior=readChampionshipCheckpoint(championship);
      if(prior.kind==='checkpoint'&&prior.payload.synergyRules===undefined){
        enableSynergy=(await import('../sim/synergy-runtime-v1.js')).enableSynergiesV1;
        legendaryOverrides=ag07RaceOptions.AG07_LEGACY_LEGENDARY;legacyRules=1;
      }else if(prior.kind==='checkpoint'&&prior.payload.synergyRules===2){
        legendaryOverrides=ag07RaceOptions.AG07_RULES2_LEGENDARY;legacyRules=2;
      }
    }catch(error){fail('championship-rules','저장된 경기의 이전 규칙을 불러오지 못했습니다.','기존 시즌과 랩 저장은 그대로입니다. 새로고침 후 다시 시도하세요.',String(error.message??error));return;}
    // Cached older route code can still support deliberate opt-in without
    // breaking the 3D entry; a fresh expanded AG07 load uses the approved default.
    const startReactionOn=ag07RaceOptions.ag07StartReactionEnabled?.(PARAMS,{ag07Ready:!!ag07Presentation,catalog30:catalog30Active})
      ?? (!!ag07Presentation&&PARAMS.get('start')==='1');
    const raceOptions = RACE ? { ...(championship?{seed:championship.round.raceSeed}:{}), carId: PLAYER_CAR, paces: RACE_PACES, styles: raceStyles(), order: RACE_GRID.order,
      // 경기 길이: 시즌은 저장된 시즌이, 단일 경기는 주소가 정한다. 기존 비교(20종)와 잘못된 주소는 10랩
      laps: championship?championship.round.laps:stage4Active?DEFAULT_LAPS:chosenLaps??DEFAULT_LAPS,
      jumpStart:startReactionOn,
      startReaction: startReactionOn&&ag07Launch?{seed:ag07Launch.seed,difficulty:RACE_SETUP.difficulty}:null,
      // Match-local, replayable card root seed; the original AI race seed and grid do not change.
      selectAugments: !ag07Practice,
      selectionSeed: raceCardSeed(RACE_GRID.seasonSeed,RACE_SETUP.round,ag07Launch?.seed),
      selectOpponentAugments: !!ag07Presentation && !ag07Practice, lights:ag07Launch?.lights, stage4:stage4Active, catalog30:catalog30Active, evolution:evolutionActive, extendedEvolution, legendaryTrial, legendaryOverrides, enableSynergy } : null;
    if(ACADEMY){
      if(!ag07Presentation||!catalog30Active){fail('academy','교육용 AG07을 열 수 없습니다.','새로고침 후 다시 시도해 주세요.');return;}
      try{
        academyModule=await import('./academy-session.js');
        drive=academyModule.createAcademyDrive(track,raceOptions,ACADEMY);
      }catch(error){fail('academy','교육용 주행 모듈을 시작할 수 없습니다.','이전 수업 기록은 바뀌지 않았습니다.',String(error));return;}
    }else drive=RACE?createRaceLoop(track,raceOptions):FREE?createFreeDrive(track,{carId:PLAYER_CAR}):createDriveLoop(track,{carId:PLAYER_CAR});
    if(legendaryPreset&&!ACADEMY){
      const applied=augmentRuntime.legendaryOverridesOf?.(drive.race);
      if(augmentRuntime.legendaryTrialOf?.(drive.race)!=='candidate'||applied?.l04!=='c'||applied?.l08!=='17'||applied?.l03!==legendaryOverrides.l03||applied?.rules!==legendaryOverrides.rules){
        // Admission occurs before the selector/renderer starts. Old loop
        // modules can ignore a field, so verify what was actually installed.
        legendaryTrial=null;legendaryOverrides=null;legendaryPreset=null;
        drive=createRaceLoop(track,{...raceOptions,legendaryTrial:null,legendaryOverrides:null});
      }
    }
    if(legendaryTrial){
      legendaryTrial=augmentRuntime.legendaryTrialOf?.(drive.race)??null;
      legendaryOverrides=augmentRuntime.legendaryOverridesOf?.(drive.race)??null;
      if(legendaryTrial==='candidate'||legendaryTrial==='reference')ag07CatalogSize+=2;
    }
    if(synergyApi&&!synergyApi.synergyRaceView?.(drive.race,drive.carId)){synergyApi=null;comboUi=null;}
    if(extendedEvolution)extendedEvolution=augmentRuntime.isExtendedEvolutionRace?.(drive.race)===true;
    // Render progress only when the actual loaded simulator supports evolution.
    evolutionActive=evolutionActive&&augmentRuntime.isEvolutionRace?.(drive.race)===true;
    if(RACE&&ag07Presentation&&TRACK_ID==='harbor-ring'&&PARAMS.get('stewards')==='trial')
      sportingTrial=enableSportingReview(drive.race,{finishReview:PARAMS.get('damage')==='1'});
    // The old trial module may briefly coexist in browser caches. Fail closed rather than aborting a race.
    const damagePlan=repairRoutes.ag07DamagePlan?.(PARAMS,{race:RACE,ag07Ready:!!ag07Presentation,catalog30:catalog30Active})
      ?? (RACE&&ag07Presentation&&PARAMS.get('damage')==='1' ? {
        enabled:true,profile:PARAMS.get('damageprofile'),
        recovery:catalog30Active&&['auto','clean','emergency','both'].includes(PARAMS.get('recovery'))
          ? (PARAMS.get('recovery')==='clean'?'auto':PARAMS.get('recovery')) : 'off',
        fixture:PARAMS.get('damagetest'),
      } : null);
    if(ACADEMY){ // 아카데미 단계표 수업: 공식 파손·복구를 단계마다 새 경기에 이미 켰다
      damageTrial=true;repairApi=await import('../sim/damage-recovery.js');
    }else if(damagePlan?.enabled){
      damageTrial=enableDamage(drive.race,damageTrialOptions(damagePlan.profile));
      const mode=damagePlan.recovery;
      if(damageTrial&&mode!=='off'){
        try {
          const recovery=await import('../sim/damage-recovery.js');
          // Explicit balance keeps the candidate at 5 even with a cached #114 runtime.
          if(recovery.enableDamageRecovery?.(drive.race,{mode,trackLength:drive.race.track.length,balance:{autoAmount:5}}))
            repairApi=recovery;
        } catch(error) {
          // A missing presentation/runtime module must not block 3D admission.
          console.warn('AG07 recovery unavailable; keeping damage-only race',error);
        }
      }
      // 검증 경로(&damagetest=…): 시작부터 내 차에 파손을 넣는다. 일반 주소에서는 쓰지 않는다.
      const preset=damageTrial&&Object.hasOwn(DAMAGE_TEST_PRESETS,damagePlan.fixture)?DAMAGE_TEST_PRESETS[damagePlan.fixture]:null;
      if(preset)for(const [part,value] of Object.entries(preset))applyDamage(drive.race,drive.carId,part,value,{source:'test'});
    }
    if (RACE && ag07Presentation && !championship && !ACADEMY) installBlueFlags(drive.race);
    // 단일 경기의 개인 기록. 정식 규칙이 아닌 경기(시험 주소·연습·20종)는 null 이고, 실패해도 경기는 그대로다
    if (RACE && !championship && !ACADEMY && !benchmark) try {
      trackRecorder=(await import('./track-record-race.js')).trackRecorder({
        race:drive.race, trackId:TRACK_ID, difficulty:RACE_SETUP.difficulty, fixture:damagePlan?.fixture??null, ag07:!!ag07Presentation,
        fullCatalog:catalog30Active&&!ag07Practice, cardCount:ag07CatalogSize, legendary:legendaryPreset, synergy:!!synergyApi, extendedEvolution,
        damage:damageTrial?damagePlan?.profile:null, recovery:repairApi?.readRepairMode(drive.race), stewarding:!!sportingTrial,
        selection:!!drive.selection, opponentSelection:!!opponentAugmentReport(drive.race)});
    } catch (error) { console.warn('Track records unavailable; the race continues without saving them.', error); }
    if(ACADEMY){
      try{
        academy=academyModule.createAcademySession(ACADEMY,drive);
        coach=(await import('./academy-coach.js')).mountAcademyCoach(root,{lesson:ACADEMY,
          onBegin:()=>{
            if(paused||portrait||inputBlocked()||selectionHeld()||ag06MenuOpen()||!academy.begin())return false;
            if(academy.clearOnBegin())clearAll();
            return true;
          },
          onRetry:()=>!paused&&!portrait&&!inputBlocked()&&!ag06MenuOpen()&&academy.retry(),
          onChoose:id=>!paused&&!portrait&&!inputBlocked()&&!ag06MenuOpen()&&academy.choose(id)});
        drive.onStage(onAcademyStage);
        coach.update(academy.update());
      }catch(error){fail('academy','교육 시나리오를 시작할 수 없습니다.','이전 기록은 바뀌지 않았습니다.',String(error));return;}
    }
    if(raceLoading?.failed())return;
    if(championship) {
      try {
        if(createRaceResultsView.championshipVersion!==2)throw new Error('시즌 결과 처리 모듈 버전 불일치');
        if(typeof drive.enableLapCheckpoints!=='function')throw new Error('랩 저장 엔진 버전 불일치');
        const {openChampionshipCheckpoint,CHAMPIONSHIP_CHECKPOINT_VERSION}=await import('./championship-checkpoint.js?v=helmet4');
        if(CHAMPIONSHIP_CHECKPOINT_VERSION!==1)throw new Error('랩 저장소 버전 불일치');
        checkpointStore=openChampionshipCheckpoint(championship,{stillCurrent:()=>seasonApi.isCurrentChampionshipAdmission(championship),careerAdmission:careerOpening,liveryId:playerLivery,helmetId:playerHelmet});
        if(!checkpointStore)throw new Error('시즌 저장본 분기를 확인할 수 없습니다.');
        const settle=seasonApi.championshipFinisher(championship,{
          race:drive.race, careerEnabled:true,
          careerAdmission:checkpointStore.initial.kind==='checkpoint'?
            checkpointStore.initial.careerAdmission??null:careerOpening, ag07:!!ag07Presentation, trackId:TRACK_ID, fullCatalog:catalog30Active&&!ag07Practice,
          cardCount:ag07CatalogSize, legendary:legendaryPreset, synergy:!!synergyApi, extendedEvolution,
          damage:damageTrial?damagePlan?.profile:null, recovery:repairApi?.readRepairMode(drive.race),
          stewarding:!!sportingTrial, launchSeed:ag07Launch?.seed, selection:!!drive.selection,
          opponentSelection:!!opponentAugmentReport(drive.race),
        });
        const checkpointStatus=el('div',{id:'view3d-checkpoint-status',hidden:true});
        const checkpointMessage=el('span');
        const checkpointRetry=el('button',{type:'button',textContent:'저장 다시 시도',hidden:true});
        checkpointStatus.append(checkpointMessage,checkpointRetry);
        let latestCheckpoint=null;
        function saveCheckpoint(payload) {
          latestCheckpoint=payload;
          return checkpointStore.save(payload).then(result=>{
            if(latestCheckpoint===payload)showCheckpoint(result);
          });
        }
        checkpointRetry.addEventListener('click',async()=>{
          if(!latestCheckpoint)return;
          checkpointRetry.disabled=true;
          try{await saveCheckpoint(latestCheckpoint);}finally{checkpointRetry.disabled=false;}
        });
        checkpointStatus.setAttribute('role','status');
        root.append(checkpointStatus);
        let legacyNotice='';
        function showCheckpoint(result) {
          root.dataset.checkpointState=result.ok?(result.temporary?'temporary':'saved'):'error';
          const progressMessage=result.ok?(result.temporary?'이 탭에서만 랩 저장이 유지됩니다. 기기에 저장하려면 다시 시도하세요.':legacyNotice):result.message;
          if(checkpointMessage.textContent!==progressMessage)checkpointMessage.textContent=progressMessage;
          checkpointRetry.hidden=!latestCheckpoint||!(result.temporary||['read-failed','unavailable'].includes(result.code));
          checkpointStatus.hidden=!progressMessage;
        }
        // An admitted pre-feature checkpoint must keep its original AI decisions.
        const saved=checkpointStore.initial;
        if (saved.ok && ag07Presentation && (saved.kind!=='checkpoint'||saved.payload.blueFlagsVersion===1))
          installBlueFlags(drive.race);
        const checkpoint=drive.enableLapCheckpoints({
          resumeCheckpoint:checkpointStore.initial.payload,
          onCheckpoint(payload){void saveCheckpoint(payload);},
          onError(error){showCheckpoint({ok:false,message:String(error.message??error)});},
        });
        // Scorer is bound on the pristine admitted race. Replay mutates that
        // object before input, renderer or a result screen can use it.
        if(saved.kind==='checkpoint'){playerLivery=saved.liveryId??'original';playerHelmet=saved.helmetId??'helmet-original';}
        if(!saved.ok){
          showCheckpointFailure(saved.message,saved.code==='read-failed');return;
        }
        if(saved.kind==='checkpoint'){
          raceLoading?.step(3,'저장된 랩 상태 복원 중');
          root.dataset.checkpointState='replaying';
          checkpointMessage.textContent='저장된 랩 상태를 복원하는 중…';
          checkpointStatus.hidden=false;
          try{
            await checkpoint.restore(saved.payload,{yieldTask:()=>{raceLoading?.activity();return new Promise(resolve=>setTimeout(resolve,0));}});
          }catch(error){checkpointStatus.hidden=true;showCheckpointFailure(String(error.message??error));return;}
          // Only a successfully replayed boundary is eligible for a manual
          // retry. Restoring it must not itself start a new storage transaction.
          if(saved.temporary)latestCheckpoint=saved.payload;
          if(raceLoading?.failed())return;
          raceLoading?.resume();
          root.dataset.checkpointRestored='true';
          showCheckpoint({ok:true,temporary:saved.temporary});
          if(legacyRules)showLegacyRules();
          if(!drive.selection.held&&drive.race.tick>0)resumedLap=Math.min(drive.race.laps,drive.session.lap+1);
        }else void saveCheckpoint(checkpoint.snapshot());
        seasonFinish=async result=>{
          const outcome=await settle(result);
          if(outcome.career)outcome.career={...outcome.career,helmetId:playerHelmet};
          if(outcome.ok&&outcome.checkpointSettled)await checkpointStore.finish();
          return outcome;
        };
        // 규칙이 바뀐 사실을 첫 화면이 나온 뒤 8초 동안 알린다. 저장 오류 안내가 있으면 그쪽이 먼저다.
        function showLegacyRules(){
          root.dataset.synergyRules=String(legacyRules);
          legacyNotice=legacyRules===1?'이 경기는 이전 시너지 규칙으로 이어집니다 · 다음 경기부터 새 규칙':
            '이 경기는 이전 카드 규칙으로 이어집니다 · 다음 경기부터 새 규칙';
          if(checkpointStatus.hidden){checkpointMessage.textContent=legacyNotice;checkpointStatus.hidden=false;}
          const wait=setInterval(()=>{
            if(st.firstFrameMs===null)return;
            clearInterval(wait);
            setTimeout(()=>{const shown=checkpointMessage.textContent===legacyNotice;legacyNotice='';
              if(shown){checkpointStatus.hidden=true;checkpointMessage.textContent='';}},8000);
          },250);
        }
        function showCheckpointFailure(detail,readFailed=false) {
          fail('championship-checkpoint','랩 저장을 열 수 없습니다.',
            readFailed?'기존 시즌과 승점은 그대로입니다. 브라우저 저장 권한을 확인한 뒤 다시 시도하세요.':
              '기존 시즌과 승점은 그대로입니다. 재시도하거나 이 경기만 처음부터 시작할 수 있습니다.',detail);
          if(readFailed)return;
          const fresh=el('button',{type:'button',textContent:'이 경기 처음부터'});
          msg.querySelector('.row').append(fresh);
          fresh.addEventListener('click',async()=>{
            if(!confirm('이 경기의 랩 저장만 지우고 처음부터 시작할까요? 이전 경기 기록은 유지됩니다.'))return;
            fresh.disabled=true;
            const reset=await checkpointStore.restart();
            if(reset.ok)location.reload();else{msgDetail.textContent=reset.message;fresh.disabled=false;}
          });
        }
      } catch(error) {
        fail('championship-rules','정규 시즌 경기 규칙을 열지 못했습니다.',
          '새로고침 후 다시 시도하세요. 이전 버전이나 연습 모드로 시즌 점수를 기록하지 않습니다.',String(error.message??error));
        return;
      }
    }
    if((stage4Active||catalog30Active)&&PARAMS.get('feedback')!=='0'){
      try {
        const {mountAG07AugmentFeedback}=await import('./ag07-augment-feedback.js');
        if(enableAugmentFeedback(drive.race,drive.carId))augmentNotice=mountAG07AugmentFeedback(root,comboUi?.createComboNotices(),legendaryTrial,legendaryOverrides,drive.race.laps);
      } catch { /* Optional HUD feedback must not stop the actual race. */ }
    }
    if(drive.selection){
      try{
        const {createRaceAugmentSelectionView}=legendaryPicker??await import('./race-augment-selection.js');
        selectionView=await createRaceAugmentSelectionView({raceRoot:root,selection:drive.selection,
          confirm:confirmAugment,onTransition:syncSelection,stage4:stage4Active,catalog30:catalog30Active,catalogSize:ag07CatalogSize,legendaryTrial,legendaryOverrides,
          evolution:evolutionActive,extendedTrack:extendedEvolution?track:null,comboUi,
          leave:{hint:SEASON_ROUTE?'지금 나가도 마지막으로 저장된 지점부터 이어갈 수 있습니다.':ACADEMY?'지금 나가면 이 수업은 처음부터 다시 시작합니다.':'지금 나가면 이번 경기 진행을 잃습니다.',
            exits:[[leaveText,()=>location.assign(leaveHref)],['메인 메뉴',()=>location.assign(homeHref)]]},
          comboPreview:synergyApi?id=>drive.selection.synergyPreview?.(id):null});
        selectionBoundary=bindRaceSelectionBoundary({showing:selectionView.showing,onKey:selectionView.key,preparing:()=>preparing()||ag06MenuOpen()});
      }catch(e){
        fail('selection','증강 선택 화면을 열지 못했습니다.','다시 시도해 주세요. 2D 게임에는 이 단계가 적용되지 않습니다.',String(e));
        return;
      }
    }
    if(ag07Presentation&&!selectionBoundary){
      // The menu still needs its old-touch/keyboard epoch even on a
      // practice circuit where there is deliberately no card picker.
      selectionBoundary=bindRaceSelectionBoundary({showing:()=>false,onKey:()=>false,
        preparing:()=>preparing()||ag06MenuOpen()});
    }
    ({ lerpPose } = await import('../render/3d/tcam.js'));
    ({ lerpSteer } = await import('../render/3d/cockpit-wheel.js'));
    ({ lerpRoll } = await import('../render/3d/car-wheels.js'));
    setupDriveInput();
    if(resumedLap!==null){
      raceLoading?.resume();
      clearAll();
      preparation.restore(resumedLap,performance.now());
      preparation.interrupt(); // renderer loading time cannot spend the safety countdown
      renderPreparation();
    }
    if (CIRCUIT) {
      if(!benchmark) {
      if(RACE&&!ACADEMY)raceResults = createRaceResultsView(drive.race, { root, onFinish: () => { clearAll(); pauseBtn.setAttribute('aria-label','경기 결과 열기'); void trackRecorder?.().then(r => raceResults.showRecord(r)); }, championshipFinish:seasonFinish,
        homeHref, coursesHref: AG07 ? leaveHref : './ag07.html',
        presentation: true, nickname: playerNickname, courseEnglish: ag07CourseFor(TRACK_ID)?.en, carLabel: AG07?'AG07 · 내 차':'내 차',
        showAugmentResults: !!ag07Presentation && !ag07Practice,
        readBuildArchive:(!synergyApi&&!extendedEvolution)?null:carId=>{
          const record=synergyApi?.synergyRaceView(drive.race,carId);
          return {combos:record?.finished===true?record.completed:[],iconForSynergy:comboUi?.synergyIconUrl,
            evolutions:augmentRuntime.augmentationView(drive.race,carId).finishedEvolutions??[]};
        } });
      }
      minimap = createRaceMinimap(track, drive.race);
      rearSlot = el('div', { id: 'view3d-rear-mirror', hidden: true }, el('span', { textContent: '후방' }));
      rearSlot.setAttribute('role', 'img');
      rearSlot.setAttribute('aria-label', '내 차 뒤편을 좌우 반전한 실시간 미러');
      rearHud = el('div', { id: 'view3d-left-hud' }, minimap.node, rearSlot);
      root.append(rearHud);
      if(damageTrial){
        try{
          const {mountAG07DamageHud}=await import('./ag07-damage-hud.js');
          mountDamageHud=()=>{damageHud?.node.remove();damageHud=mountAG07DamageHud({root,race:drive.race,carId:drive.carId,repairApi});};
          mountDamageHud();
        }catch(error){console.warn('파손 HUD를 열지 못했습니다. 경기는 그대로 진행합니다.',error);}
      }
      if(RACE)proximity = createRaceProximityHUD(root, drive.race);
      rearToggle.setAttribute('aria-label', '후방 미러');
      rearToggle.setAttribute('aria-controls', rearSlot.id);
      rearToggle.setAttribute('aria-pressed', String(rearRequested));
      rearToggle.title = `후방 미러 · 초당 ${rearFps}장`;
      bindTapButton(rearToggle, () => {
        if (rearToggle.hidden || inputBlocked()) return;
        rearRequested = !rearRequested;
        rememberAG07('rearView',rearRequested);
        if(ag07Prefs&&ag06State)ag06State={...ag06State,rearView:rearRequested};
        rearToggle.setAttribute('aria-pressed', String(rearRequested));
      });
      // 안전 영역을 포함한 패널 크기/위치 변화만 반영한다 (프레임마다 레이아웃 읽기 없음).
      if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(() => { rearDirty = true; });
        observer.observe(rearHud);
      }
    }
  }
  try {
    if(ACADEMY&&artPack){
      const {createAcademyRoadArt}=await import('../render/3d/academy-road-guides.js');
      academyArt=createAcademyRoadArt(artPack,{lesson:ACADEMY,drive,academy});artPack=academyArt.artPack;
    }
    scene = SCENE === 'straight' ? mod.createTestScene(canvas, { maxDpr: MAX_DPR })
      : mod.createHarborScene(canvas, { maxDpr: MAX_DPR, artPack, playerLivery, playerHelmet, mock: DRIVE && MOCK_COUNT > 1 ? mockSlots(MOCK_COUNT) : null,
        // 2-2c 실제 경쟁 차 7대: 경기 고리의 마지막 두 계산 자세 사이 보간 (내 차와 같은 alpha)
        rivals: RACE ? { ids: drive.others().map((o) => o.id), poses: () => {
          const a = drive.poses().alpha;
          // 같은 보간 결과를 WebGL과 미니맵에 쓴다. 차 자세를 다시 구하거나 별도 그리기 반복을 만들지 않는다.
          mapRivalPoses = drive.others().map((o) => ({ id: o.id, ...lerpPose(o.prev, o.cur, a), steer: lerpSteer(o.prevSteer, o.curSteer, a), roll: lerpRoll(o.prevRoll, o.curRoll, a), ghost: !!o.ghost }));
          return mapRivalPoses;
        } } : null, track, boards: artPack?.filterBrakeBoards?artPack.filterBrakeBoards(trackDef?.brakeBoards??null):trackDef?.brakeBoards??null,
        view: ag07Prefs?.camera ?? (PARAMS.get('cam') || (DRIVE ? 'tcam' : 'overview')),
        player: drive ? { id: drive.carId, pose: () => {
          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);
          if (minimap) mapPlayerPose = pose;
          return pose;
        },
          steer: () => { const q = drive.poses(); return lerpSteer(q.prevSteer, q.curSteer, q.alpha); },
          roll: () => { const q = drive.poses(); return lerpRoll(q.prevRoll, q.curRoll, q.alpha); },
          ghost: () => !!drive.poses().ghost, speed: () => Math.hypot(drive.session.car.vx, drive.session.car.vy), info: driveInfo } : null });
  } catch (e) {
    fail('init', '이 기기에서는 3D 화면을 실행할 수 없습니다.', '브라우저의 WebGL 지원 상태를 확인해 주세요. 2D 게임은 그대로 쓸 수 있습니다.', `원인: WebGL 2 화면을 만들지 못했습니다 (${e && e.message ? e.message : e})`);
    return;
  }
  if(AG07&&track)canvas.setAttribute('aria-label',track.name+(FREE?' 3D 자유주행':' 3D 경기'));
  st.revision = scene.revision;
  if(ag06Api){
    ag06State=ag06Api.ag06Settings(scene.view,PARAMS.get('debug')==='1');
    if(ag07Presentation){
      try{
        if(!benchmark){const {createAG07Audio}=await import('./ag07-audio.js');
        ag07Audio=createAG07Audio();
        ag07Audio.setVolume(ag07Presentation.AG07_VOLUME[ag07Prefs.ag07Volume]);}
      }catch{/* Sound is optional on a working circuit. */}
      Object.assign(ag06State,{rearView:ag07Prefs.rearView,ag07Sound:ag07Prefs.ag07Sound,
        ag07Volume:ag07Prefs.ag07Volume,ag07Motion:true});
    }
    ag06Ui=ag06Api.mountAG06({
      root,visual:{dash,minimapNode:minimap.node,rearSlot,pauseBtn,recoverBtn,viewBtn,autoBtn,rearToggle,camBtn,infoToggle,lightsBox,
        trackName:track.name==='하버 링'?'HARBOR RING':track.name},
      onResume:resumeAG06,onSetting:setAG06Setting,
      onRestart:()=>{
        if(!ag06MenuOpen()||!paused||selectionHeld()||inputBlocked())return false;
        if(!checkpointStore){location.reload();return;}
        return checkpointStore.restart().then(result=>{if(!result.ok)return false;location.reload();});
      },
      onReturn:()=>{if(ag06MenuOpen()&&paused&&!selectionHeld()&&!inputBlocked())location.assign(leaveHref);},
      onMain:()=>{if(ag06MenuOpen()&&paused&&!selectionHeld()&&!inputBlocked())location.assign(homeHref);},
      ...(AG07?{menuOptions:{cardSlots:RACE?formatOf(drive.race.laps).cards:undefined,backToAcademy:!!ACADEMY,backToCourses:!ACADEMY&&!championship,backToSeason:!!championship,free:FREE,practice:ag07Practice,trackName:track.name==='하버 링'?'HARBOR RING':track.name,
        extraSettings:ag07Presentation?.AG07_SETTINGS.filter(row=>!!ag07Audio||row.key==='ag07Motion')??[]}}:{}),
    });
    if(academyModule?.manualOnly(ACADEMY)){
      // Keep the common pause menu and preferences intact; only this drill's
      // auto switch is unavailable. No stored setting is changed.
      const automatic=ag06Ui.menu.node.querySelector('[data-ag06-setting="autoAccel"]');
      if(automatic){
        automatic.disabled=true;
        automatic.title='이 수업에서는 수동 가속으로 훈련합니다.';
        const label=ag06Ui.menu.node.querySelector('#ag06-setting-autoAccel .ag06-menu-symbol + span');
        if(label)label.textContent='자동 가속 (이 수업 사용 불가)';
      }
    }
    if(ag07Presentation){
      ag07Hud=ag07Presentation.mountAG07Hud(root,document.getElementById('view3d-drive'),
        {practice:ag07Practice,free:FREE,catalogSize:ag07CatalogSize,onAudio:event=>{
          if(!inputBlocked()&&!selectionHeld()&&!raceEnded())setAG07Sound(!ag06State.ag07Sound||!ag07Audio?.status().enabled||!!ag07Audio?.status().needsGesture,event);
        }});
      if(!ag07SceneReady)root.dataset.ag07Scenery='fallback';
      if(ag07Audio){
        for(const type of ['pointerup','touchend','keydown','click']){
          window.addEventListener(type,unlockAG07OnGesture,{capture:true,passive:true});
        }
      }
    }
    syncAG06Flags();
    proximity?.includeLayoutBoxes?.(ag06Ui.hud.layoutBoxes??[]);
    pauseBtn.setAttribute('aria-label','일시정지');
  }
  if (scene.views) {
    const cameraName = CIRCUIT ? el('span', { className: 'view3d-cam-name' }) : null;
    if (cameraName) camBtn.append(el('span', { textContent: '🎥' }), cameraName);
    const label = () => {
      if (cameraName) cameraName.textContent = ` ${scene.viewLabels[scene.view]}`;
      else camBtn.textContent = `🎥 ${scene.viewLabels[scene.view]}`;
      camBtn.setAttribute('aria-label', `임시 카메라 바꾸기 (지금: ${scene.viewLabels[scene.view]})`);
    };
    camBtn.hidden = false;
    label();
    if (drive) { camLabel = label; labelViews(); }
    camBtn.addEventListener('click', () => {
      const v = scene.views;
      scene.setView(v[(v.indexOf(scene.view) + 1) % v.length]);
      label();
      if (drive) { labelViews(); updateDash(); }
      stats = scene.stats();
      renderInfo();
    });
  }

  let sizedW = 0, sizedH = 0, sizeDirty = false;
  const resize = () => {
    ({ w: sizedW, h: sizedH } = viewSize());
    sizeDirty = false;
    scene.resize(sizedW, sizedH, window.devicePixelRatio || 1);
    rearDirty = true;
    rearTooSmall = false;
    proximity?.invalidateLayout();
    stats = scene.stats();
    renderInfo();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();
  // 창 신호를 놓치거나 신호 때 옛 크기를 읽었어도, 캔버스가 놓인 크기가 바뀌면 다음 프레임을 그리기 직전에 다시 맞춘다
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; }).observe(canvas);
  const syncSize = () => {
    if (!sizeDirty) return;
    sizeDirty = false;
    const { w, h } = viewSize();
    if (w === sizedW && h === sizedH) return;
    resize();
    if (drive) checkOrientation();
  };
  if(raceLoading?.failed())return;
  raceLoading?.step(4);

  // 4) 그리기 반복. 탭이 숨겨지거나 화면이 꺼지면 멈추고, 돌아오면 밀린 시간 없이 이어 간다
  let raf = 0;
  let last = 0;
  let fpsCount = 0;
  let fpsStart = 0;
  let infoAt = 0;
  function loop(now) {
    raf = 0;
    if (st.status !== 'running') return;
    if(benchmark?.skipFrame?.()){raf=requestAnimationFrame(loop);return;}
    if(raceLoading?.failed()){st.status='failed';st.reason='loading-timeout';return;}
    syncSize();
    const dt = last ? Math.min(MAX_DT, (now - last) / 1000) : 0;
    last = now;
    const benchActive=benchmark?.beforeFrame(now)??true;
    const benchComputeStart=benchmark?performance.now():0;
    if (drive) {
      virtualNow = frameStepForTest === null ? now : virtualNow + (Array.isArray(frameStepForTest) ? frameStepForTest[frameStepAt++ % frameStepForTest.length] : frameStepForTest);
      const drivable = !raceEnded() && !paused && !portrait && !inputBlocked() && !selectionHeld();
      if (preparation && (preparing() || preparation.label)) {
        const go=preparation.advance(virtualNow,drivable&&preparationFocused&&!document.hidden);
        renderPreparation();
        if(go){
          if(ag07Hud)ag07Cue={kind:'resume',token:'resume:'+ (++ag07ResumeCount)};
          drive.show(); // GO opens a fresh epoch; no frame debt from the countdown
          drive.clearTap();
          refreshInput(); // exactly the held controls, not a previously released tap
        }
      }
      const active = drivable && benchActive && !preparing() && !academy?.stopped && !academy?.holding;
      stepsTotal += drive.frame(virtualNow, active, RACE);
      if(academy){const prior=academy.stopped;academy.showPage(ag06MenuOpen()?ag06Ui.menu.page():null);coach.update(academy.update());if(!prior&&academy.stopped)clearAll();}
      syncSelection();
      // 완주하면 조향·가속·브레이크·복구 버튼을 숨긴다(CSS). 아카데미가 같은 화면에서 새 경기로 바꾸면 다시 보인다
      if (root.hasAttribute('data-race-finished') !== raceEnded()) root.toggleAttribute('data-race-finished', raceEnded());
      if (raceEnded()) raceResults?.update(!document.hidden && !inputBlocked());
      if (perfRec) {
        if (!perfRec.started && Math.abs(drive.session.car.vx) + Math.abs(drive.session.car.vy) > 0.01) perfRec.start(now); // 차가 움직이기 시작한 프레임 시각부터
        perfRec.setExcluded(now, !active || selectionHeld()); // 상태 알림을 놓친 경로가 있어도 프레임마다 맞춘다 (바뀐 경우만 처리)
        perfRec.frame(now, active && !selectionHeld()); // 이 프레임을 그 시각의 구간에 센다 (그리기·물리와 무관한 집계만)
      }
    }
    if(benchmark)benchmark.computed?.(performance.now()-benchComputeStart);
    if (drive) updateDash(); // 계기판·출발 신호 글자를 먼저 맞춘 뒤 그린다 (같은 프레임의 검사 읽기와 화면이 같은 상태)
    academyArt?.update();
    try{
    benchmark?.beginRender();
    scene.frame(dt, rearViewFrame(now));
    }catch(error){if(raceLoading?.active()){fail('init','첫 경기 화면을 그리지 못했습니다.','다시 시도하거나 메뉴로 돌아가세요.',String(error?.message??error));return;}throw error;}
    if (rearRequested && scene.rearMirrorFailed?.()) {
      rearRequested = false;
      if(ag07Prefs&&ag06State)ag06State={...ag06State,rearView:false};
      rearToggle.setAttribute('aria-pressed', 'false');
      rearToggle.disabled = true;
      rearToggle.title = '이 환경에서는 후방 미러를 열 수 없습니다';
    }
    if (minimap) minimap.update(mapPlayerPose, mapRivalPoses, raceEnded());
    proximity?.update(!paused && !portrait && !infoOpen && !inputBlocked() && !selectionHeld() && !preparing() && !raceEnded() && showsHud(scene.view));
    st.frames += 1;
    if (st.firstFrameMs === null) {
      st.firstFrameMs = performance.now();
      if(raceLoading?.complete()&&drive){
        // Drop every input acquired during loading and open a fresh clock
        // epoch; the cosmetic fade must never spend a physical tick.
        clearAll();drive.show();refreshInput();updateDash();syncSelection();
      }
    }
    fpsCount += 1;
    if (now - fpsStart >= 1000) {
      st.fps = Math.round((fpsCount * 1000) / (now - fpsStart)); fpsCount = 0; fpsStart = now; // 화면 표시용 FPS (성능 판정에는 쓰지 않는다)
    }
    if (now - infoAt >= STATUS_EVERY_MS) { stats = scene.stats(); renderInfo(); infoAt = now; }
    benchmark?.afterFrame(now);
    if(!benchmark?.stopped)raf = requestAnimationFrame(loop);
  }
  function run() {
    st.status = 'running';
    syncSelection();
    if (drive) { drive.show(); refreshInput(); } // 멈췄던 시간(탭 숨김·화면 꺼짐)은 따라잡지 않는다. 입력 차단이 풀렸으니 자동 가속 설정을 다시 적용
    last = 0;
    fpsCount = 0;
    fpsStart = performance.now();
    if (perfRec) perfRec.resume(performance.now()); // 탭 복귀·화면 복구: 숨김 동안과 복귀한 구간은 기록하지 않는다
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function stop(status) {
    ag07Audio?.setActive(false);
    ag07Audio?.cancelTest?.();
    if(augmentNotice)augmentNotice.clear(augmentFeedbackView(drive.race,drive.carId));
    st.status = status;
    interruptPreparation();
    syncSelection();
    scene.resetRearMirror?.();
    proximity?.update(false);
    if (rearToggle) rearToggle.hidden = true;
    if (perfRec) perfRec.suspend(performance.now()); // 탭 숨김·화면 손실: 그리기가 멈춘 구간을 0 FPS 로 세지 않는다
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    renderInfo();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (st.status === 'running') stop('hidden'); }
    else if (st.status === 'hidden') run();
  });

  // WebGL 화면이 꺼지면(그래픽 메모리 부족 등) 멈추고, 복구된 뒤 사용자가 직접 다시 시작한다 (PRD 14쪽)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    st.lost += 1;
    if(raceLoading?.active()){stop('lost');fail('init','첫 경기 화면을 그리지 못했습니다.','그래픽 화면이 꺼졌습니다. 다시 시도해 주세요.','WebGL context lost');return;}
    stop('lost');
    if (drive) setPaused(true); // 경기 정지. 화면이 돌아와도 사용자가 ▶ 재개를 눌러야 다시 달린다 (PRD 14쪽)
    showMsg('3D 화면이 잠시 꺼졌습니다.', '그래픽 메모리가 부족하거나 다른 앱이 화면을 썼을 수 있습니다. 복구되면 ▶ 다시 그리기를 누르세요.',
      '복구되지 않으면 다시 시도(새로고침)하거나 2D 화면으로 돌아가세요.', { canResume: true });
  });
  canvas.addEventListener('webglcontextrestored', () => {
    st.restored += 1;
    resume.disabled = false;
  });
  resume.addEventListener('click', () => {
    if (st.status !== 'lost' || resume.disabled) return;
    setMsgShown(false); // 손실 중 눌린 키·손가락·복구 요청은 여기서 버린다 (다시 실행되지 않음)
    resize();
    if (!document.hidden) run(); else st.status = 'hidden';
  });

  if(ag07Presentation)window.addEventListener('pagehide',event=>{
    if(event.isTrusted&&event.persisted===false){academyArt?.dispose();coach?.dispose();scene.disposeDriverAppearance?.();scene.disposeCourseArt?.();}
  });
  if(ag07Audio)window.addEventListener('pagehide',event=>{
    ag07Audio.setActive(false);
    ag07Audio.cancelTest?.();
    // Reloads close the old graph; BFCache returns keep the same graph,
    // muted until the next live frame or another trusted gesture.
    if(event.isTrusted&&event.persisted===false)ag07Audio.dispose();
  });
  if(benchmark){await benchmark.prepare({track,drive,scene,canvas,root,stop:()=>stop('benchmark-stopped')});if(benchmark.stopped)return;}
  if (document.hidden) st.status = 'hidden';
  else run();
  renderInfo();
}
