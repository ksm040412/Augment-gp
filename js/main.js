// 진입점: 입력 장치 연결, 고정 간격 시계, 화면 그리기.
// 기본 화면 = 하버 링 단독 주행 (1단계 1-1, 1-2 카메라 2종·조절 패널·자동 가속). '?check=input' = 0단계 입력 확인 화면.
// AI·증강·서버는 아직 없다.
import { VERSION, STAGE_LABEL, INPUT_CHECK_LABEL } from './version.js';
import { createPointerTracker } from './input/pointer-tracker.js';
import { createKeyState } from './input/key-state.js';
import { combineInputs, applyAutoAccel } from './input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures } from './input/dom-bindings.js';
import { createFixedClock, createFrameTimer } from './sim/clock.js';
import { makeInputFrame } from './sim/input-frame.js';
import { buildTrack } from './sim/track.js';
import { createSession, stepSession, sessionView, setTuning } from './sim/session.js';
import { TUNING_DEFAULT, stepTuning } from './sim/tuning.js';
import { createTouchTest } from './ui/touch-test.js';
import { drawHud } from './render/hud.js';
import { createCamera, updateCamera, applyCamera, nextCameraMode, snapCamera, CAMERA_LABEL } from './render/camera.js';
import { prepareTrackView, drawTrack, drawCar } from './render/track-view.js';
import { drawDriveHud } from './render/drive-hud.js';

const PLAYER_CAR = 'car-0';
const TRACK_ID = 'harbor-ring';
const FRAME_LOG_SIZE = 120; // 최근 입력 프레임 tick 기록 (자동 검사용)
const MODE = new URLSearchParams(location.search).get('check') === 'input' ? 'input' : 'drive';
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
let session = null;
let trackView = null;
let loadError = '';
let cameraSnaps = 0;            // 검사용: 카메라를 바로 옮긴 횟수
let cameraRecoveries = 0;       // 카메라가 마지막으로 본 복구 횟수. 늘면 카메라를 차 위치로 바로 옮긴다
let autoAccel = false;          // 자동 가속 (PRD 3쪽 옵션). 기본은 끔 (제안)
let tuning = TUNING_DEFAULT;    // 개발용 조절값. 저장하지 않는다 (새로고침하면 기본값)

const isPortrait = () => window.innerHeight > window.innerWidth;
let portrait = isPortrait();
// 세로로 처음 열거나 새로고침해도 정지 상태로 시작한다 (PRD 3쪽: 세로에서는 경기를 멈춘다).
let paused = portrait;

function refreshInput() {
  const pressed = [touch.pressed(), keys.pressed()];
  input = applyAutoAccel(combineInputs(...pressed), MODE === 'drive' && autoAccel);
  for (const el of pads.querySelectorAll('[data-control]')) {
    el.classList.toggle('on', pressed.some((s) => s.has(el.dataset.control)));
  }
}

// 탭 이탈·회전·취소: 모든 눌림을 비우고, 진행 중인 멀티터치 검사도 처음부터.
// 아직 계산되지 않은 복구 요청도 버린다 (탭 복귀 뒤 예전 요청이 실행되지 않게, Codex 검토 5).
function clearAll() {
  pendingRecover = false;
  touch.clearAll();
  keys.clearAll();
  if (!touchTest.done) touchTest.reset();
  refreshInput();
}

function setPaused(p) {
  paused = p;
  pendingRecover = false; // 정지·재개 사이에 남은 복구 요청은 버린다
  clock.resetAccumulator();
  pauseBtn.textContent = paused ? '▶ 재개' : '⏸ 정지';
  pauseBtn.setAttribute('aria-pressed', String(paused));
}

const panelOpen = () => !panel.hidden;

// 세로 화면이거나 조절 패널이 열려 있으면 버튼·Esc 로 재개할 수 없다.
// 가로로 돌아오거나 패널을 닫은 뒤 직접 재개한다 (Codex v0.1.2 검토 1).
function togglePause() {
  if (portrait || panelOpen()) return;
  setPaused(!paused);
}

function requestRecover() {
  if (MODE === 'drive' && session && !paused && !portrait && !panelOpen()) pendingRecover = true;
}

// ---- 1-2: 카메라·조절 패널·자동 가속 (화면 쪽 설정. 경기 계산에는 조절값과 입력 프레임으로만 전달)
function toggleCamera() {
  const mode = nextCameraMode(camera);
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
  tuneBtn.setAttribute('aria-expanded', String(open));
  if (open && !paused) setPaused(true); // 패널을 만지는 동안 경기를 멈춘다. 닫은 뒤 직접 재개 (제안)
  clearAll();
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
  // 계산 한 번마다 고유한 tick 의 입력 프레임을 만들어 경기 계산에 넘긴다.
  lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick, seq: ++seq, ...input, recover: pendingRecover });
  pendingRecover = false;
  frameTicks.push(tick);
  if (frameTicks.length > FRAME_LOG_SIZE) frameTicks.shift();
  if (session) stepSession(session, lastFrame);
}

async function loadTrack() {
  try {
    const res = await fetch('./data/tracks.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`코스 파일 ${res.status}`);
    const data = await res.json();
    const track = buildTrack(data.tracks[TRACK_ID]);
    trackView = prepareTrackView(track);
    session = createSession(track, { carId: PLAYER_CAR });
    if (tuning !== TUNING_DEFAULT) setTuning(session, tuning); // 불러오기 전에 바꾼 값이 있으면 적용
  } catch (e) {
    loadError = String(e.message || e);
  }
}

blockPageGestures();
bindTouchButtons(pads, touch, refreshInput, (ev) => touchTest.handle(ev));
bindKeyboard(keys, refreshInput, togglePause);
window.addEventListener('keydown', (e) => { if (e.code === 'KeyR') requestRecover(); }); // 복구 키 (제안)
bindSafetyClear(clearAll, { onHidden: () => timer.hide(), onVisible: () => timer.show() });
pauseBtn.addEventListener('click', togglePause);
resetBtn.addEventListener('click', () => touchTest.reset());
recoverBtn.addEventListener('click', requestRecover);
cameraBtn.addEventListener('click', toggleCamera);
cameraPanelBtn.addEventListener('click', toggleCamera);
window.addEventListener('keydown', (e) => { if (e.code === 'KeyC' && MODE === 'drive' && !e.repeat) toggleCamera(); }); // 카메라 키 (제안)
tuneBtn.addEventListener('click', () => openPanel(panel.hidden));
document.getElementById('tune-close').addEventListener('click', () => openPanel(false));
document.getElementById('tune-reset').addEventListener('click', () => { autoAccel = false; applyTuning(TUNING_DEFAULT); refreshInput(); });
autoBtn.addEventListener('click', () => { autoAccel = !autoAccel; renderPanel(); refreshInput(); });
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
  drawCar(ctx, session.car);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawDriveHud(ctx, w, h, {
    ...sessionView(session), version: VERSION, stage: STAGE_LABEL, fps, paused,
    camera: CAMERA_LABEL[camera.mode], autoAccel,
  });
}

function frame(now) {
  // 패널이 열려 있는 동안은 어떤 경우에도 경기 계산을 하지 않는다 (이중 안전장치)
  timer.frame(now, !paused && !portrait && !panelOpen() && (MODE === 'input' || !!session), onStep);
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
    pointers: touch.count(), tick: clock.tick,
    paused, portrait, testStep: touchTest.step, testReleased: touchTest.released,
    loaded: !!session, loadError, drive: session ? sessionView(session) : null,
    camera: { mode: camera.mode, angle: camera.angle, x: camera.x, y: camera.y, view: camera.view },
    autoAccel, tuning, panelOpen: !panel.hidden, cameraSnaps,
    tuningLog: session ? session.tuningLog.map((e) => ({ ...e })) : [],
  }),
});
