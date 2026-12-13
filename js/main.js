// 진입점: 입력 장치 연결, 고정 간격 시계, 화면 그리기.
// 경기 물리와 서버는 아직 없다 (0단계).
import { VERSION, STAGE_LABEL } from './version.js';
import { createPointerTracker } from './input/pointer-tracker.js';
import { createKeyState } from './input/key-state.js';
import { combineInputs } from './input/combine.js';
import { bindTouchButtons, bindKeyboard, bindSafetyClear, blockPageGestures } from './input/dom-bindings.js';
import { createFixedClock } from './sim/clock.js';
import { makeInputFrame } from './sim/input-frame.js';
import { createTouchTest } from './ui/touch-test.js';
import { drawHud } from './render/hud.js';

const PLAYER_CAR = 'car-0';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const pads = document.getElementById('pads');
const pauseBtn = document.getElementById('pause');
const resetBtn = document.getElementById('test-reset');
const rotateNote = document.getElementById('rotate');

const touch = createPointerTracker();
const keys = createKeyState();
const clock = createFixedClock({ hz: 60 });
const touchTest = createTouchTest();

let input = combineInputs(new Set());
let lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick: 0, seq: 0, ...input });
let seq = 0;
let paused = false;
let portrait = false;
let fps = 0;

function refreshInput() {
  const pressed = [touch.pressed(), keys.pressed()];
  input = combineInputs(...pressed);
  touchTest.update(input);
  for (const el of pads.querySelectorAll('[data-control]')) {
    el.classList.toggle('on', pressed.some((s) => s.has(el.dataset.control)));
  }
}

function clearAll() {
  touch.clearAll();
  keys.clearAll();
  refreshInput();
}

function setPaused(p) {
  paused = p;
  clock.resetAccumulator();
  pauseBtn.textContent = paused ? '▶ 재개' : '⏸ 정지';
  pauseBtn.setAttribute('aria-pressed', String(paused));
}

function checkOrientation() {
  const nowPortrait = window.innerHeight > window.innerWidth;
  if (nowPortrait && !portrait) {
    clearAll();
    setPaused(true); // 세로에서는 멈추고, 가로로 돌아와도 직접 재개한다 (PRD 3쪽)
  }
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

blockPageGestures();
bindTouchButtons(pads, touch, refreshInput);
bindKeyboard(keys, refreshInput, () => setPaused(!paused));
bindSafetyClear(clearAll);
pauseBtn.addEventListener('click', () => { if (!portrait) setPaused(!paused); });
resetBtn.addEventListener('click', () => touchTest.reset());
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => clock.resetAccumulator());
resize();
setPaused(false);

let prev = performance.now();
let fpsCount = 0;
let fpsStart = prev;

function frame(now) {
  const elapsed = now - prev;
  prev = now;
  if (!paused) {
    const steps = clock.advance(elapsed);
    for (let i = 0; i < steps; i++) {
      // 1단계부터 이 입력 프레임을 경기 계산(js/sim)에 넘긴다.
      lastFrame = makeInputFrame({ carId: PLAYER_CAR, tick: clock.tick, seq: ++seq, ...input });
    }
  }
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
    version: VERSION, input: { ...input }, lastFrame, pointers: touch.count(), tick: clock.tick,
    paused, portrait, testStep: touchTest.step, testReleased: touchTest.released,
  }),
});
