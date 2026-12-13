// 진입점: 입력 장치 연결, 고정 간격 시계, 화면 그리기.
// 경기 물리와 서버는 아직 없다 (0단계).
import { VERSION, STAGE_LABEL } from './version.js';
import { createPointerTracker } from './input/pointer-tracker.js';
import { createKeyState } from './input/key-state.js';
import { combineInputs } from './input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures } from './input/dom-bindings.js';
import { createFixedClock, createFrameTimer } from './sim/clock.js';
import { makeInputFrame } from './sim/input-frame.js';
import { createTouchTest } from './ui/touch-test.js';
import { drawHud } from './render/hud.js';

const PLAYER_CAR = 'car-0';
const FRAME_LOG_SIZE = 120; // 최근 입력 프레임 tick 기록 (자동 검사용)

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const pads = document.getElementById('pads');
const pauseBtn = document.getElementById('pause');
const resetBtn = document.getElementById('test-reset');
const rotateNote = document.getElementById('rotate');

const touch = createPointerTracker();
const keys = createKeyState();
const clock = createFixedClock({ hz: 60 });
const timer = createFrameTimer(clock);
const touchTest = createTouchTest();

let input = combineInputs(new Set());
let lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick: 0, seq: 0, ...input });
const frameTicks = [];
let seq = 0;
let fps = 0;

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
function clearAll() {
  touch.clearAll();
  keys.clearAll();
  if (!touchTest.done) touchTest.reset();
  refreshInput();
}

function setPaused(p) {
  paused = p;
  clock.resetAccumulator();
  pauseBtn.textContent = paused ? '▶ 재개' : '⏸ 정지';
  pauseBtn.setAttribute('aria-pressed', String(paused));
}

// 세로 화면에서는 버튼·Esc 로 재개할 수 없다. 가로로 돌아온 뒤 직접 재개한다.
function togglePause() {
  if (portrait) return;
  setPaused(!paused);
}

function checkOrientation() {
  const nowPortrait = isPortrait();
  if (nowPortrait !== portrait) clearAll();
  if (nowPortrait && !paused) setPaused(true);
  portrait = nowPortrait;
  rotateNote.hidden = !portrait;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  checkOrientation();
}

function onStep(tick) {
  // 계산 한 번마다 고유한 tick. 1단계부터 이 입력 프레임을 경기 계산(js/sim)에 넘긴다.
  lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick, seq: ++seq, ...input });
  frameTicks.push(tick);
  if (frameTicks.length > FRAME_LOG_SIZE) frameTicks.shift();
}

blockPageGestures();
bindTouchButtons(pads, touch, refreshInput, (ev) => touchTest.handle(ev));
bindKeyboard(keys, refreshInput, togglePause);
bindSafetyClear(clearAll, { onHidden: () => timer.hide(), onVisible: () => timer.show() });
pauseBtn.addEventListener('click', togglePause);
resetBtn.addEventListener('click', () => touchTest.reset());
window.addEventListener('resize', resize);
resize();
setPaused(paused);
if (document.hidden) timer.hide();

let fpsCount = 0;
let fpsStart = performance.now();

function frame(now) {
  timer.frame(now, !paused && !portrait, onStep);
  fpsCount++;
  if (now - fpsStart >= 1000) {
    fps = Math.round((fpsCount * 1000) / (now - fpsStart));
    fpsCount = 0;
    fpsStart = now;
  }
  drawHud(ctx, window.innerWidth, window.innerHeight, {
    version: VERSION, stage: STAGE_LABEL, input, pointers: touch.count(),
    tick: clock.tick, fps, paused, testStep: touchTest.step, testReleased: touchTest.released,
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 자동 검사용 읽기 전용 창구 (게임 동작에는 쓰지 않는다)
window.__agp = Object.freeze({
  snapshot: () => ({
    version: VERSION, input: { ...input }, lastFrame, frameTicks: [...frameTicks],
    pointers: touch.count(), tick: clock.tick,
    paused, portrait, testStep: touchTest.step, testReleased: touchTest.released,
  }),
});
