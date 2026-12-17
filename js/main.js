// 진입점: 입력 장치 연결, 고정 간격 시계, 화면 그리기.
// 기본 화면 = 하버 링 8대 경기 (2-1b: 플레이어 8번 칸, 빨간 신호등 5개가 모두 꺼지면 출발).
//   경쟁 차량 7대는 기본 AI(2-2a)가 팀별 속도 계수(2-2b)로 운전한다 차끼리 충돌(2-3a)한다. 복구 직후·완주한 차는 충돌하지 않고 반투명으로 그린다.
// '?solo=1' = 1단계 단독 주행 (결승선 20m 뒤 출발, 신호 없음. 1단계 검사·헤어핀 측정 경로 보존).
// '?check=input' = 0단계 입력 확인 화면. 2-1c부터 경기 화면 위쪽에 순위·랩(10랩)을 보인다. 증강·서버는 아직 없다.
import { VERSION, STAGE_LABEL, INPUT_CHECK_LABEL } from './version.js';
import { createPointerTracker } from './input/pointer-tracker.js';
import { createKeyState } from './input/key-state.js';
import { combineInputs, applyAutoAccel } from './input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures, isGameKey } from './input/dom-bindings.js';
import { bindTapButton } from './input/tap-button.js';
import { createTapLatch } from './sim/tap-latch.js';
import { createFixedClock, createFrameTimer } from './sim/clock.js';
import { makeInputFrame } from './sim/input-frame.js';
import { buildTrack } from './sim/track.js';
import { createSession, stepSession, sessionView, setTuning } from './sim/session.js';
import { createRace, stepRace, setDriver, lightsAt, raceStandings } from './sim/race.js';
import { createRaceResultsView } from './ui/race-results.js';
import { createHumanDriver } from './sim/drivers.js';
import { createAiDriver } from './sim/ai.js';
import { parseRaceSetup, raceGridSettings, racePaces, raceStyles, setupLine } from './ui/race-setup.js';
import { drawStartLights } from './render/start-lights.js';
import { TUNING_DEFAULT, stepTuning } from './sim/tuning.js';
import { createTouchTest } from './ui/touch-test.js';
import { createHairpinLog, updateHairpin, clearHairpinRuns } from './sim/hairpin.js';
import { recordsText, renderRecordsTable } from './ui/hairpin-records.js';
import { deviceLabel } from './ui/device.js';
import { drawHud } from './render/hud.js';
import { createCamera, updateCamera, applyCamera, cameraMatrix, nextCameraMode, snapCamera, CAMERA_LABEL } from './render/camera.js';
import { prepareTrackView, drawTrack, drawCar, drawSectionMarks, brakeBoardPoints, drawBrakeBoards, drawBrakeBoardLabels } from './render/track-view.js';
import { drawDriveHud } from './render/drive-hud.js';

const PLAYER_CAR = 'car-0';
const TRACK_ID = 'harbor-ring';
const FRAME_LOG_SIZE = 120; // 최근 입력 프레임 tick 기록 (자동 검사용)
const PARAMS = new URLSearchParams(location.search);
const MODE = PARAMS.get('check') === 'input' ? 'input' : 'drive';
const SOLO = PARAMS.get('solo') === '1'; // 1단계 단독 주행 경로
const RACE_SETUP = parseRaceSetup(PARAMS); // 2-2b 경기 번호·난이도 (기본 1전·보통, 주소 &round= &diff=)
const RACE_GRID = MODE === 'drive' && !SOLO ? raceGridSettings(PARAMS) : null;
const RACE_STYLES = raceStyles();
const RACE_PACES = racePaces(RACE_SETUP);  // 차량 ID → AI 속도 계수 (경기 내내 고정)
const RACE_SEED = 1;                     // 경기 시드 (제안: 지금은 고정. 시즌·저장은 5단계)
const RIVAL_COLOR = '#e39a3b';           // AI 차 색 (제안: 플레이어 차와 구분되는 주황)
document.body.dataset.mode = MODE;

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const pads = document.getElementById('pads');
const pauseBtn = document.getElementById('pause');
const resetBtn = document.getElementById('test-reset');
const recoverBtn = document.getElementById('recover');
const rotateNote = document.getElementById('rotate');
const cameraBtn = document.getElementById('camera');
const cameraPanelBtn = document.getElementById('camera-panel');
const tuneBtn = document.getElementById('tune');
const panel = document.getElementById('panel');
const autoBtn = document.getElementById('auto-accel');
const recordsEl = document.getElementById('records');
const recordsTable = document.getElementById('records-table');
const recordsTextEl = document.getElementById('records-text');
const recordsStatus = document.getElementById('records-status');
const DEVICE = deviceLabel(navigator); // 1-3 기록용 기기 이름 (제안)

const touch = createPointerTracker();
const keys = createKeyState();
const clock = createFixedClock({ hz: 60 });
const timer = createFrameTimer(clock);
const touchTest = createTouchTest();
const camera = createCamera();

let input = combineInputs(new Set());
let lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick: 0, seq: 0, ...input });
const frameTicks = [];
let seq = 0;
let fps = 0;
let dpr = 1;
let pendingRecover = false;
let session = null;            // 플레이어 차의 세션 (단독 주행이든 경기든 같은 모양)
let raceResults = null;
let race = null;               // 8대 경기 (단독 주행이면 null)
let human = null;              // 플레이어 운전자 (경기에서만)
let lightsShown = null;        // 검사용: 지금 화면에 그린 신호 상태
let hudShown = null;           // 검사용: 지금 화면에 그린 글자 정보 영역
let trackView = null;
let loadError = '';
// 1-3 헤어핀 기록: 경기 쪽 측정(hairpinLog) + 화면 쪽 정보(기기·카메라·자동 가속)를 합친 목록
let hairpinLog = null;
let boardPoints = [];
let boardLabels = [];           // 검사용: 지금 화면에 쓴 거리판 숫자           // 1-3c 제동 거리판 위치 (그림 전용)
let hairpinMeta = null;         // 지금 달리는 구간의 시작 때 화면 설정
const hairpinRecords = [];
let hairpinFlash = null;        // 방금 끝난 기록 (화면에 잠시 표시)
let cameraSnaps = 0;            // 검사용: 카메라를 바로 옮긴 횟수
let cameraRecoveries = 0;       // 카메라가 마지막으로 본 복구 횟수. 늘면 카메라를 차 위치로 바로 옮긴다
let autoAccel = false;          // 자동 가속 (PRD 3쪽 옵션). 기본은 끔 (제안)
let tuning = TUNING_DEFAULT;    // 개발용 조절값. 저장하지 않는다 (새로고침하면 기본값)

const isPortrait = () => window.innerHeight > window.innerWidth;
let portrait = isPortrait();
// 세로로 처음 열거나 새로고침해도 정지 상태로 시작한다 (PRD 3쪽: 세로에서는 경기를 멈춘다).
let paused = portrait;

// 짧은 조향 탭 보존 (v0.2.47, js/sim/tap-latch.js): 화면 프레임이 느려 두 계산 사이에 누르고 뗀 조향을 다음 계산 한 번에 싣는다
const tap = createTapLatch();
function refreshInput() {
  const pressed = [touch.pressed(), keys.pressed()];
  input = applyAutoAccel(combineInputs(...pressed), MODE === 'drive' && autoAccel);
  tap.set(input.steer, pressed.some((s) => s.has('left') || s.has('right'))); // 짧은 조향 탭 보존 (v0.2.47)
  for (const el of pads.querySelectorAll('[data-control]')) {
    el.classList.toggle('on', pressed.some((s) => s.has(el.dataset.control)));
  }
}

// 탭 이탈·회전·취소: 모든 눌림을 비우고, 진행 중인 멀티터치 검사도 처음부터.
// 아직 계산되지 않은 복구 요청도 버린다 (탭 복귀 뒤 예전 요청이 실행되지 않게, Codex 검토 5).
let touchBind = null; // 터치 버튼 연결 (아래에서 만든다)
function clearAll() {
  pendingRecover = false;
  tap.clear(); // 아직 계산에 안 실린 짧은 조향 탭도 버린다 (v0.2.47)
  if (touchBind) touchBind.clear(); else touch.clearAll(); // 터치 기록 + 보조 안전망 기록 함께 (P1 입력 고착)
  keys.clearAll();
  if (!touchTest.done) touchTest.reset();
  refreshInput();
}

function setPaused(p) {
  paused = p;
  // 정지·재개 때 모든 눌림(터치·키보드)과 남은 복구 요청을 비운다 (P1 입력 고착: 정지 전 입력이 재개 뒤 이어지지 않게).
  // 자동 가속 설정은 그대로다. 재개 뒤 계속 누르려면 다시 누른다
  clearAll();
  clock.resetAccumulator();
  pauseBtn.textContent = paused ? '▶ 재개' : '⏸ 정지';
  pauseBtn.setAttribute('aria-pressed', String(paused));
}

const panelOpen = () => !panel.hidden || !recordsEl.hidden; // 조절 패널 또는 헤어핀 기록 화면

// 세로 화면이거나 조절 패널이 열려 있으면 버튼·Esc 로 재개할 수 없다.
// 가로로 돌아오거나 패널을 닫은 뒤 직접 재개한다 (Codex v0.1.2 검토 1).
const raceEnded = () => !!race?.byId[PLAYER_CAR].finished;
function togglePause() {
  if (raceEnded() || portrait || panelOpen()) return;
  setPaused(!paused);
}

function requestRecover() {
  // 출발 신호 전에는 복구 요청을 받지 않는다 (경기 계산도 잠금 중 복구를 무시한다 — 이중 차단)
  if (MODE === 'drive' && session && !raceEnded() && !paused && !portrait && !panelOpen() && !session.locked) pendingRecover = true;
}

// ---- 1-2: 카메라·조절 패널·자동 가속 (화면 쪽 설정. 경기 계산에는 조절값과 입력 프레임으로만 전달)
function toggleCamera() {
  const mode = nextCameraMode(camera);
  if (hairpinMeta) hairpinMeta.camera = '전환됨'; // 구간 도중 카메라를 바꾸면 따로 묶는다
  cameraBtn.textContent = `🎥 ${CAMERA_LABEL[mode]}`;
  cameraPanelBtn.textContent = CAMERA_LABEL[mode];
}

function renderPanel() {
  for (const row of panel.querySelectorAll('.row[data-key]')) {
    const v = tuning[row.dataset.key];
    row.querySelector('output').textContent = row.dataset.key === 'steerSensitivity' ? `${v.toFixed(1)}×` : `${Math.round(v * 100)}%`;
  }
  autoBtn.textContent = autoAccel ? '켬' : '끔';
  autoBtn.setAttribute('aria-pressed', String(autoAccel));
}

function applyTuning(t) {
  tuning = session ? setTuning(session, t) : t;
  renderPanel();
}

function openPanel(open) {
  panel.hidden = !open;
  recordsEl.hidden = true;
  tuneBtn.setAttribute('aria-expanded', String(open));
  if (open && !paused) setPaused(true); // 패널을 만지는 동안 경기를 멈춘다. 닫은 뒤 직접 재개 (제안)
  clearAll();
}

// ---- 1-3: 헤어핀 기록 화면
function renderRecords() {
  renderRecordsTable(recordsTable, hairpinRecords);
  recordsTextEl.value = hairpinLog ? recordsText(hairpinRecords, { version: VERSION, section: hairpinLog.section }) : '';
}

function openRecords(open) {
  // 조절 패널과 자리를 바꾼다. 둘 중 하나라도 열려 있으면 경기는 멈춘 상태로 유지된다.
  recordsEl.hidden = !open;
  panel.hidden = open;
  recordsStatus.textContent = '';
  if (open) renderRecords();
}

async function copyRecords() {
  renderRecords();
  const text = recordsTextEl.value;
  try {
    await navigator.clipboard.writeText(text);
    recordsStatus.textContent = '복사했습니다. Claude 대화창에 붙여 넣어 주세요.';
  } catch {
    // 클립보드를 쓸 수 없으면 글 상자를 선택해 직접 복사하게 한다
    recordsTextEl.focus();
    recordsTextEl.select();
    recordsTextEl.setSelectionRange(0, recordsTextEl.value.length); // iPad Safari 는 select() 만으로 선택되지 않을 수 있다
    recordsStatus.textContent = '자동 복사가 안 됩니다. 아래 글 상자를 길게 눌러 전체 선택 → 복사해 주세요.';
  }
}

function hairpinMetaNow() {
  return { device: DEVICE, camera: CAMERA_LABEL[camera.mode], autoAccel: autoAccel ? '켬' : '끔' };
}

function trackHairpin() {
  if (!hairpinLog) return;
  const wasActive = !!hairpinLog.active;
  const run = updateHairpin(hairpinLog, session);
  if (!wasActive && hairpinLog.active) hairpinMeta = hairpinMetaNow();
  if (run) {
    hairpinRecords.push({ ...run, ...(hairpinMeta || hairpinMetaNow()) });
    if (hairpinRecords.length > hairpinLog.runs.length) hairpinRecords.splice(0, hairpinRecords.length - hairpinLog.runs.length);
    hairpinMeta = null;
    hairpinFlash = { run: hairpinRecords[hairpinRecords.length - 1], until: session.time + 5 };
  }
}

function checkOrientation() {
  const nowPortrait = isPortrait();
  if (nowPortrait !== portrait) clearAll();
  if (nowPortrait && !paused) setPaused(true);
  portrait = nowPortrait;
  rotateNote.hidden = !portrait;
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  checkOrientation();
}

function onStep(tick) {
  if (raceEnded()) return; // 같은 프레임에 남은 시간으로 완주 뒤 입력을 더 넣지 않는다
  // 계산 한 번마다 고유한 tick 의 입력 프레임을 만들어 경기 계산에 넘긴다.
  const now = { ...input, steer: tap.take(input.steer) }; // 지금 누른 조향, 없으면 아직 안 실린 짧은 탭 한 번
  if (race) {
    // 8대 경기: 사람 운전자에 지금 누른 값을 넣고 8대를 한 번에 계산한다 (출발 전 잠금은 경기 계산이 처리)
    human.setInput({ ...now, recover: pendingRecover });
    lastFrame = human.peek({ carId: PLAYER_CAR, tick });
    stepRace(race);
  } else {
    lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick, seq: ++seq, ...now, recover: pendingRecover });
    if (session) stepSession(session, lastFrame);
  }
  pendingRecover = false;
  frameTicks.push(tick);
  if (frameTicks.length > FRAME_LOG_SIZE) frameTicks.shift();
  if (session) trackHairpin();
}

async function loadTrack() {
  try {
    const res = await fetch('./data/tracks.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`코스 파일 ${res.status}`);
    const data = await res.json();
    const track = buildTrack(data.tracks[TRACK_ID]);
    trackView = prepareTrackView(track);
    if (SOLO) {
      session = createSession(track, { carId: PLAYER_CAR });
    } else {
      race = createRace(track, { seed: RACE_SEED, order: RACE_GRID.order });
      human = createHumanDriver(PLAYER_CAR);
      setDriver(race, PLAYER_CAR, human);
      // 2-2a: 경쟁 차량 7대 = 기본 AI (경기와 같은 차 수치로 판단, 입력 프레임으로만 운전)
      // 2-2b: 팀별 속도 계수(등급 × 경기 번호 × 난이도)를 경기 시작 전에 정해 넘긴다
      for (const c of race.cars) if (!c.isPlayer) setDriver(race, c.id, createAiDriver(c.id, track, { pace: RACE_PACES[c.id], style: RACE_STYLES[c.id] }), { log: false });
      session = race.byId[PLAYER_CAR].session;
      raceResults = createRaceResultsView(race, { onFinish: clearAll });
    }
    const hp = data.tracks[TRACK_ID].hairpin;
    boardPoints = brakeBoardPoints(track, data.tracks[TRACK_ID].brakeBoards);
    if (hp) { hairpinLog = createHairpinLog(track, hp); document.getElementById('records-section').textContent = `${hp.name} ${hp.startS}~${hp.endS}m · ${DEVICE}`; }
    if (tuning !== TUNING_DEFAULT) setTuning(session, tuning); // 불러오기 전에 바꾼 값이 있으면 적용
  } catch (e) {
    loadError = String(e.message || e);
  }
}

blockPageGestures();
// 터치 해제 안전망이 지운 손가락('sync')은 입력 확인 화면에서 취소와 같이 본다 (정상 해제가 아니므로)
touchBind = bindTouchButtons(pads, touch, refreshInput, (ev) => {
  // 취소·해제 안전망으로 지운 조향 손가락은 정상 탭이 아니다 (v0.2.47). 페달(가속·제동) 취소는 이미 정상으로 뗀 조향 탭을 지우지 않는다 (v0.2.49 독립 검토 P3)
  if ((ev.type === 'cancel' || ev.type === 'sync') && (ev.control === 'left' || ev.control === 'right')) tap.clear();
  touchTest.handle(ev.type === 'sync' ? { ...ev, type: 'cancel' } : ev);
});
bindKeyboard(keys, refreshInput, togglePause);
window.addEventListener('keydown', (e) => { if (e.code === 'KeyR' && isGameKey(e)) requestRecover(); }); // 복구 키 (제안)
bindSafetyClear(clearAll, { onHidden: () => timer.hide(), onVisible: () => timer.show() });
bindTapButton(pauseBtn, togglePause); // 가속을 누른 채 다른 손가락으로 눌러도 정지 (모바일은 이때 click 을 만들지 않음, v0.2.47)
resetBtn.addEventListener('click', () => touchTest.reset());
bindTapButton(recoverBtn, requestRecover); // 가속을 누른 채 다른 손가락으로 눌러도 복구 (v0.2.48 독립 검토 P2-1)
cameraBtn.addEventListener('click', toggleCamera);
cameraPanelBtn.addEventListener('click', toggleCamera);
window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && MODE === 'drive' && !e.repeat && isGameKey(e)) toggleCamera(); }); // 카메라 키 (제안)
tuneBtn.addEventListener('click', () => openPanel(!panelOpen()));
document.getElementById('tune-close').addEventListener('click', () => openPanel(false));
document.getElementById('records-open').addEventListener('click', () => openRecords(true));
document.getElementById('records-back').addEventListener('click', () => openRecords(false));
document.getElementById('records-copy').addEventListener('click', copyRecords);
// 실수로 지우지 않게 3초 안에 두 번 눌러야 지운다 (제안)
let clearArmedUntil = 0;
const clearBtn = document.getElementById('records-clear');
clearBtn.addEventListener('click', () => {
  const now = performance.now();
  if (now > clearArmedUntil) {
    clearArmedUntil = now + 3000;
    clearBtn.textContent = '한 번 더 누르면 지움';
    setTimeout(() => { if (performance.now() >= clearArmedUntil) clearBtn.textContent = '기록 지우기'; }, 3050);
    return;
  }
  clearArmedUntil = 0;
  clearBtn.textContent = '기록 지우기';
  if (hairpinLog) clearHairpinRuns(hairpinLog);
  hairpinRecords.length = 0;
  hairpinFlash = null;
  renderRecords();
  recordsStatus.textContent = '기록을 지웠습니다.';
});
document.getElementById('tune-reset').addEventListener('click', () => {
  if (autoAccel && hairpinMeta) hairpinMeta.autoAccel = '바뀜'; // 구간 도중 자동 가속이 꺼지면 따로 묶는다 (Codex v0.1.4 검토 2)
  autoAccel = false;
  applyTuning(TUNING_DEFAULT); // 조절값이 이미 기본값이면 경기 쪽 기록은 생기지 않는다
  renderPanel();
  refreshInput();
});
autoBtn.addEventListener('click', () => { autoAccel = !autoAccel; if (hairpinMeta) hairpinMeta.autoAccel = '바뀜'; renderPanel(); refreshInput(); });
for (const row of panel.querySelectorAll('.row[data-key]')) {
  for (const b of row.querySelectorAll('button[data-dir]')) {
    b.addEventListener('click', () => applyTuning(stepTuning(tuning, row.dataset.key, Number(b.dataset.dir))));
  }
}
renderPanel();
window.addEventListener('resize', resize);
resize();
setPaused(paused);
if (document.hidden) timer.hide();
if (MODE === 'drive') loadTrack();

let fpsCount = 0;
let fpsStart = performance.now();
let lastNow = performance.now();

function drawDrive(now) {
  const w = window.innerWidth, h = window.innerHeight;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0e2a3d';
  ctx.fillRect(0, 0, w, h);
  if (!session) {
    ctx.fillStyle = loadError ? '#ffcf5a' : '#e8eef4';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(loadError ? `코스를 불러오지 못했습니다: ${loadError}` : '코스 불러오는 중…', 24, 40);
    return;
  }
  // 수동·자동 복구 직후에는 부드럽게 따라가지 않고 차 위치로 바로 옮긴다 → 복구 첫 화면부터 차가 보인다 (Codex v0.1.2 검토 2).
  // 일반 주행과 카메라 방식 전환은 그대로 부드럽게 따라간다.
  if (session.recoveries !== cameraRecoveries) { snapCamera(camera); cameraRecoveries = session.recoveries; cameraSnaps += 1; }
  updateCamera(camera, session.car, Math.min(0.1, (now - lastNow) / 1000));
  applyCamera(ctx, camera, w, h, dpr);
  drawTrack(ctx, session.track, trackView);
  if (hairpinLog) drawSectionMarks(ctx, session.track, hairpinLog.section);
  drawBrakeBoards(ctx, boardPoints);
  // 2-3a: 충돌하지 않는 차(복구 고스트·완주)는 반투명으로 그린다
  const ghostly = (c) => !!(c && (c.ghost || c.finished));
  if (race) for (const c of race.cars) if (!c.isPlayer) drawCar(ctx, c.session.car, RIVAL_COLOR, ghostly(c));
  drawCar(ctx, session.car, undefined, ghostly(race && race.byId[PLAYER_CAR]));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  boardLabels = drawBrakeBoardLabels(ctx, boardPoints, cameraMatrix(camera, w, h), w, h);
  const lights = race ? lightsAt(race) : null;
  const standings = race ? raceStandings(race) : null; // 2-1c 순위 (읽기만)
  lightsShown = race ? drawStartLights(ctx, w, h, lights, race.tick, paused) : null;
  hudShown = drawDriveHud(ctx, w, h, {
    ...sessionView(session), version: VERSION, stage: STAGE_LABEL, fps, paused, pauseInLights: !!lightsShown,
    race: race && {
      waiting: lights.phase !== 'go', slot: race.byId[PLAYER_CAR].slot, rivals: race.cars.length - 1, cars: race.cars.length, setup: setupLine(RACE_SETUP, RACE_PACES),
      position: standings.find((r) => r.id === PLAYER_CAR).position, laps: race.laps, finished: race.byId[PLAYER_CAR].finished,
    },
    camera: CAMERA_LABEL[camera.mode], autoAccel,
    hairpin: hairpinLog && {
      active: hairpinLog.active && { corrections: Math.max(0, hairpinLog.active.steerInputs - 1), offTrack: hairpinLog.active.offTrack },
      flash: hairpinFlash && session.time < hairpinFlash.until ? hairpinFlash.run : null,
      done: hairpinRecords.filter((r) => r.status === 'ok').length,
    },
  });
}

function frame(now) {
  // 패널이 열려 있는 동안은 어떤 경우에도 경기 계산을 하지 않는다 (이중 안전장치)
  timer.frame(now, !raceEnded() && !paused && !portrait && !panelOpen() && (MODE === 'input' || !!session), onStep);
  if (raceEnded()) raceResults?.update();
  fpsCount++;
  if (now - fpsStart >= 1000) {
    fps = Math.round((fpsCount * 1000) / (now - fpsStart));
    fpsCount = 0;
    fpsStart = now;
  }
  if (MODE === 'drive') drawDrive(now);
  else {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawHud(ctx, window.innerWidth, window.innerHeight, {
      version: VERSION, stage: INPUT_CHECK_LABEL, input, pointers: touch.count(),
      tick: clock.tick, fps, paused, testStep: touchTest.step, testReleased: touchTest.released,
    });
  }
  lastNow = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 자동 검사용 읽기 전용 창구 (게임 동작에는 쓰지 않는다)
window.__agp = Object.freeze({
  snapshot: () => ({
    mode: MODE, version: VERSION, input: { ...input }, lastFrame, frameTicks: [...frameTicks],
    pointers: touch.count(), tick: clock.tick, touchDiag: touchBind.diag(), tapPending: tap.pending, tapUsed: tap.used, tapApplied: tap.applied,
    paused, portrait, testStep: touchTest.step, testReleased: touchTest.released,
    loaded: !!session, loadError, drive: session ? { ...sessionView(session), locked: session.locked, dist: session.dist, reverseHold: session.car.reverseHold } : null,
    solo: SOLO,
    race: race ? {
      tick: race.tick, lights: lightsAt(race), lightsShown, hudShown, laps: race.laps,
      setup: { ...RACE_SETUP }, paces: { ...RACE_PACES },
      standings: raceStandings(race), finishOrder: [...race.finishOrder],
      cars: race.cars.map((c) => ({ id: c.id, slot: c.slot, isPlayer: c.isPlayer, control: c.driver.type, pace: c.driver.pace ?? null, x: c.session.car.x, y: c.session.car.y, dist: c.session.dist, tick: c.session.tick, locked: c.session.locked, lap: c.session.lap, nextCp: c.session.nextCp, finished: c.finished, recoveries: c.session.recoveries, ghost: !!c.ghost, contacts: c.contact ? c.contact.count : 0 })),
    } : null,
    raceResult: raceResults?.snapshot() ?? null,
    camera: { mode: camera.mode, angle: camera.angle, x: camera.x, y: camera.y, view: camera.view },
    autoAccel, tuning, panelOpen: !panel.hidden, cameraSnaps,
    recordsOpen: !recordsEl.hidden, device: DEVICE, boardLabels: boardLabels.map((b) => ({ ...b })),
    hairpin: hairpinLog ? { active: !!hairpinLog.active, records: hairpinRecords.map((r) => ({ ...r })) } : null,
    tuningLog: session ? session.tuningLog.map((e) => ({ ...e })) : [],
  }),
});
