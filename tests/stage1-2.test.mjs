// 1단계 1-2: 카메라 2종, 개발용 조절 패널(감도·제동·그립), 자동 가속과 제동 우선 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createCar, stepCar, forwardSpeed } from '../js/sim/car.js';
import { createSession, stepSession, sessionView, setTuning } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
import { TUNING_DEFAULT, TUNING_LIMITS, normalizeTuning, stepTuning, paramsWithTuning } from '../js/sim/tuning.js';
import { combineInputs, applyAutoAccel } from '../js/input/combine.js';
import { createCamera, updateCamera, cameraMatrix, worldToScreen, nextCameraMode, travelDirection } from '../js/render/camera.js';
import { createTestDriver } from './helpers/driver.mjs';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const kmh = (v) => v * 3.6;
const IN = (o = {}) => ({ steer: 0, throttle: 0, brake: 0, ...o });
const SNAP_P = JSON.stringify(P);

function timeUntil(params, startKmh, input, cond) {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = startKmh / 3.6;
  let t = 0;
  while (!cond(c) && t < 120) { stepCar(c, input, params, 'asphalt', DT); t += DT; }
  return t;
}

// 자동 운전으로 frames 만큼 달린 입력 기록을 만든다 (tuningAt: { tick: tuning } 을 그 계산 전에 적용)
function recordRun(ticks, tuningAt = {}) {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  const frames = [];
  for (let t = 1; t <= ticks; t++) {
    if (tuningAt[t - 1]) setTuning(s, tuningAt[t - 1]);
    const f = makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...drive(s) });
    frames.push(f);
    stepSession(s, f);
  }
  return { s, frames };
}

// 기록(입력 프레임 + 조절값 변경 기록)만으로 다시 실행
function replay(frames, tuningLog = []) {
  const s = createSession(track);
  let k = 0;
  for (const f of frames) {
    while (k < tuningLog.length && tuningLog[k].tick === s.tick) setTuning(s, tuningLog[k++].tuning);
    stepSession(s, f);
  }
  return s;
}

// ===== 조절값 (개발용 패널)
test('[조절] 기본값은 모두 1배이고, 기본값을 적용하면 차량값이 그대로다', () => {
  assert.deepEqual({ ...TUNING_DEFAULT }, { steerSensitivity: 1, brakeScale: 1, gripScale: 1 });
  assert.deepEqual(paramsWithTuning(P, TUNING_DEFAULT), { ...P });
  assert.equal(JSON.stringify(P), SNAP_P, '기본 차량값(DEFAULT_CAR)을 바꾸지 않는다');
});

test('[조절] 범위 밖·잘못된 값은 경계·기본값으로, 0.1 단위로 맞춘다', () => {
  const t = normalizeTuning({ steerSensitivity: 9, brakeScale: -1, gripScale: 'x' });
  assert.equal(t.steerSensitivity, TUNING_LIMITS.steerSensitivity.max);
  assert.equal(t.brakeScale, TUNING_LIMITS.brakeScale.min);
  assert.equal(t.gripScale, 1);
  assert.equal(normalizeTuning({ gripScale: 1.1000000001 }).gripScale, 1.1);
  assert.ok(Object.isFrozen(t));
});

test('[조절] +·− 한 칸씩, 끝에서 더 누르면 그대로 (부동소수 누적 없음)', () => {
  let t = TUNING_DEFAULT;
  for (let i = 0; i < 30; i++) t = stepTuning(t, 'gripScale', 1);
  assert.equal(t.gripScale, 1.5);
  for (let i = 0; i < 3; i++) t = stepTuning(t, 'gripScale', -1);
  assert.equal(t.gripScale, 1.2);
  for (let i = 0; i < 30; i++) t = stepTuning(t, 'steerSensitivity', -1);
  assert.equal(t.steerSensitivity, 0.5);
  assert.equal(stepTuning(t, 'nope', 1).gripScale, 1.2);
});

test('[조절] 제동 150%면 250→100km/h 제동이 짧아지고, 50%면 길어진다', () => {
  const base = timeUntil(P, 250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100);
  const strong = timeUntil(paramsWithTuning(P, { brakeScale: 1.5 }), 250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100);
  const weak = timeUntil(paramsWithTuning(P, { brakeScale: 0.5 }), 250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100);
  assert.ok(base >= 1.8 && base <= 2.2, `기본 ${base.toFixed(2)}초`);
  assert.ok(strong < base * 0.75 && weak > base * 1.5, `150% ${strong.toFixed(2)}초, 50% ${weak.toFixed(2)}초`);
});

test('[조절] 그립을 올리면 고속 회전 반경이 줄고, 내리면 는다', () => {
  const radius = (params) => {
    const c = createCar({ x: 0, y: 0, heading: 0 });
    c.vx = 200 / 3.6; c.steer = 1;
    let path = 0, turned = 0, prevH = c.heading;
    for (let i = 0; i < 30; i++) {
      stepCar(c, IN({ steer: 1, throttle: 1 }), params, 'asphalt', DT);
      path += Math.hypot(c.vx, c.vy) * DT;
      turned += Math.abs(c.heading - prevH); prevH = c.heading;
    }
    return path / turned;
  };
  const base = radius(P), hi = radius(paramsWithTuning(P, { gripScale: 1.3 })), lo = radius(paramsWithTuning(P, { gripScale: 0.7 }));
  assert.ok(hi < base && lo > base, `70% ${lo.toFixed(0)}m, 100% ${base.toFixed(0)}m, 130% ${hi.toFixed(0)}m`);
});

test('[조절] 조향 감도를 올리면 같은 시간에 조향이 더 많이 들어간다', () => {
  const steerAfter = (params) => { const c = createCar({ x: 0, y: 0, heading: 0 }); for (let i = 0; i < 6; i++) stepCar(c, IN({ steer: 1 }), params, 'asphalt', DT); return c.steer; };
  const lo = steerAfter(paramsWithTuning(P, { steerSensitivity: 0.5 })), base = steerAfter(P), hi = steerAfter(paramsWithTuning(P, { steerSensitivity: 2 }));
  assert.ok(lo < base && base < hi, `${lo.toFixed(2)} < ${base.toFixed(2)} < ${hi.toFixed(2)}`);
});

test('[조절] 세션: 바꾼 값이 다음 계산부터 쓰이고 계산 순번과 함께 기록된다', () => {
  const s = createSession(track);
  for (let i = 0; i < 30; i++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: i + 1, seq: i + 1, throttle: 1 }));
  const t = setTuning(s, { brakeScale: 1.2, gripScale: 9 });
  assert.equal(s.params.brakeDecel, P.brakeDecel * 1.2);
  assert.equal(s.params.grip, P.grip * 1.5);
  assert.equal(s.baseParams.brakeDecel, P.brakeDecel, '기준값은 그대로');
  assert.deepEqual(s.tuningLog, [{ tick: 30, tuning: t }]);
  assert.deepEqual(sessionView(s).tuning, t);
});

test('[조절·11쪽] 입력 프레임 + 조절값 기록으로 화면 없이 재현하면 결과가 똑같다', () => {
  const { s: a, frames } = recordRun(60 * 25, { 300: { gripScale: 1.2, brakeScale: 0.8 }, 900: { steerSensitivity: 1.4 } });
  assert.equal(a.tuningLog.length, 2);
  const b = replay(frames, a.tuningLog);
  assert.deepEqual(sessionView(b), sessionView(a));
  assert.deepEqual({ ...b.car }, { ...a.car });
  const c = replay(frames); // 조절 기록을 빼면 결과가 달라진다 → 기록이 필요한 정보임을 확인
  assert.notDeepEqual({ ...c.car }, { ...a.car });
});

test('[조절] 기본값 조절을 적용한 세션은 조절하지 않은 세션과 결과가 같다 (기존 물리 유지)', () => {
  const { s: a, frames } = recordRun(60 * 20);
  const b = createSession(track);
  setTuning(b, TUNING_DEFAULT);
  for (const f of frames) stepSession(b, f);
  assert.deepEqual({ ...b.car }, { ...a.car });
});

// ===== 자동 가속과 제동 우선
test('[자동 가속] 끄면 입력 그대로, 켜면 브레이크를 누르지 않은 동안 가속 1', () => {
  const none = combineInputs(new Set());
  assert.deepEqual(applyAutoAccel(none, false), none);
  assert.deepEqual(applyAutoAccel(none, true), { steer: 0, throttle: 1, brake: 0 });
  assert.deepEqual(applyAutoAccel(combineInputs(new Set(['left'])), true), { steer: -1, throttle: 1, brake: 0 });
  assert.deepEqual(applyAutoAccel(combineInputs(new Set(['brake'])), true), { steer: 0, throttle: 0, brake: 1 });
  assert.deepEqual(applyAutoAccel(combineInputs(new Set(['brake', 'throttle'])), true), { steer: 0, throttle: 1, brake: 1 });
});

test('[자동 가속] 브레이크를 놓는 바로 다음 계산부터 다시 가속한다', () => {
  const s = createSession(track);
  let tick = 0;
  const step = (pressed) => stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++tick, seq: tick, ...applyAutoAccel(combineInputs(new Set(pressed)), true) }));
  for (let i = 0; i < 120; i++) step([]);
  const v0 = forwardSpeed(s.car);
  assert.ok(kmh(v0) > 50, `손을 대지 않아도 가속 ${kmh(v0).toFixed(0)}km/h`);
  for (let i = 0; i < 30; i++) step(['brake']);
  const v1 = forwardSpeed(s.car);
  assert.ok(v1 < v0, '브레이크를 누르는 동안 감속');
  step([]);
  const v2 = forwardSpeed(s.car);
  assert.ok(v2 > v1, `놓은 첫 계산에 가속 ${kmh(v1).toFixed(2)} → ${kmh(v2).toFixed(2)}km/h`);
});

test('[제동 우선] 자동 가속을 켠 채 가속까지 손으로 눌러도 브레이크만 누른 것과 같다', () => {
  const run = (pressed) => {
    const s = createSession(track);
    for (let t = 1; t <= 150; t++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, throttle: 1 }));
    for (let t = 151; t <= 240; t++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...applyAutoAccel(combineInputs(new Set(pressed)), true) }));
    return { ...s.car };
  };
  assert.deepEqual(run(['brake', 'throttle']), run(['brake']));
});

test('[제동 우선] 부분 제동(0.4)에서도 가속을 함께 누르면 브레이크만 누른 것과 같다', () => {
  const run = (throttle) => {
    const c = createCar({ x: 0, y: 0, heading: 0 }); c.vx = 50;
    for (let i = 0; i < 60; i++) stepCar(c, IN({ brake: 0.4, throttle }), P, 'asphalt', DT);
    return { ...c };
  };
  assert.deepEqual(run(1), run(0));
});

// ===== 카메라 2종
test('[카메라] 트랙 고정형은 회전 없이 북쪽(−y)이 화면 위', () => {
  const cam = createCamera('fixed');
  const car = createCar({ x: 100, y: 50, heading: 1.0 }); car.vx = 30 * Math.cos(1); car.vy = 30 * Math.sin(1);
  updateCamera(cam, car, 1 / 60);
  const m = cameraMatrix(cam, 1000, 800);
  assert.ok(Math.abs(m[1]) < 1e-12 && Math.abs(m[2]) < 1e-12 && m[0] > 0 && m[3] > 0);
});

test('[카메라] 진행 방향 회전형은 차가 달리는 방향이 화면 위, 차 앞 도로가 더 넓게 보인다', () => {
  for (const h of [0, 1.0, 2.5, -2.0, Math.PI]) {
    const cam = createCamera('rotate');
    const car = createCar({ x: -40, y: 70, heading: h }); car.vx = 50 * Math.cos(h); car.vy = 50 * Math.sin(h);
    updateCamera(cam, car, 1 / 60);
    const m = cameraMatrix(cam, 1000, 800);
    const p0 = worldToScreen(m, car.x, car.y);
    const p1 = worldToScreen(m, car.x + Math.cos(h) * 10, car.y + Math.sin(h) * 10);
    assert.ok(Math.abs(p1.x - p0.x) < 1e-6 && p1.y < p0.y, `방향 ${h}: 앞이 화면 위`);
    assert.ok(p0.y > 400, `차가 화면 가운데보다 아래(앞쪽이 넓게) y=${p0.y.toFixed(0)}`);
  }
});

test('[카메라] 회전형은 갑자기 돌지 않고 부드럽게 따라 돌며, 고속일수록 멀리서 본다', () => {
  const cam = createCamera('rotate');
  const car = createCar({ x: 0, y: 0, heading: 0 }); car.vx = 20;
  updateCamera(cam, car, 1 / 60);
  const view20 = cam.view;
  car.heading = Math.PI / 2; car.vx = 0; car.vy = 80;
  updateCamera(cam, car, 1 / 60);
  assert.ok(cam.angle > 0 && cam.angle < 0.2, `한 화면에 ${cam.angle.toFixed(3)}rad 만`);
  for (let i = 0; i < 120; i++) updateCamera(cam, car, 1 / 60);
  assert.ok(Math.abs(cam.angle - Math.PI / 2) < 0.01);
  assert.ok(cam.view > view20);
});

test('[카메라] 저속·후진에서는 진행 방향 대신 차 방향을 쓴다 (화면이 뒤집히지 않음)', () => {
  const car = createCar({ x: 0, y: 0, heading: 0.7 });
  car.vx = -5 * Math.cos(0.7); car.vy = -5 * Math.sin(0.7);
  assert.equal(travelDirection(car), 0.7);
  car.vx = 1; car.vy = 0;
  assert.equal(travelDirection(car), 0.7);
});

test('[카메라] 두 방식을 차례로 바꾼다', () => {
  const cam = createCamera();
  assert.equal(cam.mode, 'fixed');
  assert.equal(nextCameraMode(cam), 'rotate');
  assert.equal(nextCameraMode(cam), 'fixed');
  assert.equal(createCamera('이상한값').mode, 'fixed');
});

test('[카메라·11쪽] 같은 입력이면 카메라 방식과 관계없이 경기 결과가 똑같다', () => {
  const { frames } = recordRun(60 * 30);
  const runWith = (mode) => {
    const s = createSession(track);
    const cam = mode ? createCamera(mode) : null;
    for (const f of frames) { stepSession(s, f); if (cam) updateCamera(cam, s.car, 1 / 60); }
    return { view: sessionView(s), car: { ...s.car } };
  };
  const none = runWith(null);
  assert.deepEqual(runWith('fixed'), none);
  assert.deepEqual(runWith('rotate'), none);
});

// ===== 구조 유지
test('[구조] js/sim 은 화면·입력·DOM 코드를 불러오거나 쓰지 않는다', () => {
  const dir = new URL('../js/sim/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /from\s+['"]\.\.\/(render|input|ui)\//, f);
    assert.doesNotMatch(src, /\b(document|window|localStorage)\.|\b(Date\.now|Math\.random|requestAnimationFrame)\b/, f);
  }
});

// ===== Codex v0.1.2 검토 2: 복구 직후 카메라
import { snapCamera } from '../js/render/camera.js';
import { recover } from '../js/sim/session.js';

function cameraAfterRecovery(mode, snap) {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  const cam = createCamera(mode);
  // 체크포인트 1번 직전까지 달린다
  while (!(s.lastCp === 0 && deltaToNext(s) < 10)) { stepSession(s, makeInputFrame({ carId: 'car-0', tick: 0, seq: 0, ...drive(s) })); updateCamera(cam, s.car, 1 / 60); }
  recover(s);
  if (snap) snapCamera(cam);
  updateCamera(cam, s.car, 1 / 60);
  const m = cameraMatrix(cam, 1194, 834);
  return { cam, s, p: worldToScreen(m, s.car.x, s.car.y) };
}
function deltaToNext(s) {
  const cp = track.checkpoints[s.nextCp];
  return ((cp - s.s) % track.length + track.length) % track.length;
}
const inView = (p) => p.x >= 0 && p.y >= 0 && p.x <= 1194 && p.y <= 834;

test('[검토2] 체크포인트 직전 복구: 카메라를 바로 옮기면 첫 화면부터 차가 화면 안 (두 방식)', () => {
  for (const mode of ['fixed', 'rotate']) {
    const { p } = cameraAfterRecovery(mode, true);
    assert.ok(inView(p), `${mode}: (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
  }
});

test('[검토2] 대조: 바로 옮기지 않으면(기존 방식) 첫 화면에 차가 화면 밖이다', () => {
  for (const mode of ['fixed', 'rotate']) {
    const { p } = cameraAfterRecovery(mode, false);
    assert.ok(!inView(p), `${mode}: (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
  }
});

test('[검토2] snapCamera 는 카메라 방식을 바꾸지 않고, 다음 갱신에서 목표(차 위치·방향)로 바로 맞춘다', () => {
  const cam = createCamera('rotate');
  const car = createCar({ x: 10, y: 20, heading: 1.2 });
  updateCamera(cam, car, 1 / 60);
  car.x = 500; car.y = -300; car.heading = -2.0;
  snapCamera(cam);
  assert.equal(cam.mode, 'rotate');
  updateCamera(cam, car, 1 / 60);
  assert.deepEqual([cam.x, cam.y, cam.angle], [500, -300, -2.0]);
});

test('[검토2] 바로 옮기지 않은 일반 갱신은 기존처럼 부드럽게 따라간다', () => {
  const cam = createCamera('fixed');
  const car = createCar({ x: 0, y: 0, heading: 0 });
  updateCamera(cam, car, 1 / 60);
  car.x = 100;
  updateCamera(cam, car, 1 / 60);
  assert.ok(cam.x > 0 && cam.x < 15, `한 화면에 ${cam.x.toFixed(2)}m 만 이동`);
});
