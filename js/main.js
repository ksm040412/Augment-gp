// 진입점: 입력 장치 연결, 고정 간격 시계, 화면 그리기.
// 기본 화면 = 하버 링 단독 주행 (1단계 1-1). '?check=input' = 0단계 입력 확인 화면.
// AI·증강·서버는 아직 없다.
import { VERSION, STAGE_LABEL, INPUT_CHECK_LABEL } from './version.js';
import { createPointerTracker } from './input/pointer-tracker.js';
import { createKeyState } from './input/key-state.js';
import { combineInputs } from './input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures } from './input/dom-bindings.js';
import { createFixedClock, createFrameTimer } from './sim/clock.js';
import { makeInputFrame } from './sim/input-frame.js';
import { buildTrack } from './sim/track.js';
import { createSession, stepSession, sessionView } from './sim/session.js';
import { createTouchTest } from './ui/touch-test.js';
import { drawHud } from './render/hud.js';
import { createCamera, updateCamera, applyCamera } from './render/camera.js';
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

const isPortrait = () => window.innerHeight > window.innerWidth;
let portrait = isPortrait();
// 세로로 처음 열거나 새로고침해도 정지 상태로 시작한다 (PRD 3쪽: 세로에서는 경기를 멈춘다).
let paused = portrait;

function refreshInput() {
  const pressed = [touch.pressed(), keys.pressed()];
  input = combineInputs(...pressed);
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

// 세로 화면에서는 버튼·Esc 로 재개할 수 없다. 가로로 돌아온 뒤 직접 재개한다.
function togglePause() {
  if (portrait) return;
  setPaused(!paused);
}

function requestRecover() {
  if (MODE === 'drive' && session && !paused && !portrait) pendingRecover = true;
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
  updateCamera(camera, session.car, Math.min(0.1, (now - lastNow) / 1000));
  applyCamera(ctx, camera, w, h, dpr);
  drawTrack(ctx, session.track, trackView);
  drawCar(ctx, session.car);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawDriveHud(ctx, w, h, { ...sessionView(session), version: VERSION, stage: STAGE_LABEL, fps, paused });
}

function frame(now) {
  timer.frame(now, !paused && !portrait && (MODE === 'input' || !!session), onStep);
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
  }),
});
