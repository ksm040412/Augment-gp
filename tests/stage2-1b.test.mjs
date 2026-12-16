// 2단계 2-1b: 빨간 신호등 5개 순차 점등, 모두 꺼지는 순간 출발, 출발 전 이동·진행 거리 차단 (화면 없이 실행).
// 경쟁 차량 7대는 테스트용 정지 운전자다. 이 검사는 실제 AI 경기가 아니다.
// + Codex v0.2.2 경미 보완: makeInputFrame 의 recover 변환 (문자열 '0' → 복구 1 이던 문제)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createFixedClock, createFrameTimer } from '../js/sim/clock.js';
import { DT } from '../js/sim/params.js';
import { applyAutoAccel } from '../js/input/combine.js';
import { createRace, stepRace, setDriver, raceView, lightsAt, lockedAt, goTickOf, gridSlotStart, START_LIGHTS, PLAYER_ID } from '../js/sim/race.js';
import { createHumanDriver, createRecordedDriver } from '../js/sim/drivers.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createTestDriver } from './helpers/driver.mjs';

const decide = createTestDriver(buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']), DEFAULT_CAR);

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const GO = goTickOf();
const pose = (s) => ({ x: s.car.x, y: s.car.y, heading: s.car.heading, vx: s.car.vx, vy: s.car.vy, steer: s.car.steer, dist: s.dist, s: s.s });
const IN = (o = {}) => ({ steer: 0, throttle: 0, brake: 0, ...o });

// 사람 운전자를 붙인 경기. press(tick) → 그 계산에 누르고 있을 입력 (화면 쪽이 매 계산 setInput 하는 것과 같다)
function humanRace(press, opts = {}) {
  const r = createRace(track, opts);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const step = () => { h.setInput(press(r.tick + 1)); stepRace(r); };
  return { r, h, step, p: () => r.byId[PLAYER_ID].session };
}

// ===== 경미 보완: recover 변환
test('[v0.2.2 보완] makeInputFrame recover: 숫자 1·true만 복구, 그 밖의 자료형은 0', () => {
  const f = (recover) => makeInputFrame({ carId: 'car-0', tick: 1, seq: 1, steer: 0, throttle: 0, brake: 0, recover }).recover;
  assert.equal(f(1), 1);
  assert.equal(f(true), 1);
  for (const v of [0, false, undefined, null, '0', '1', 'true', 2, -1, 0.5, NaN, Infinity, 1n, {}, [], [1]]) assert.equal(f(v), 0, `recover ${String(v)}`);
});

test('[v0.2.2 보완] 사람·기록 재생 운전자 양쪽: 문자열 "0"/"1"은 복구되지 않고, 1·true는 복구된다', () => {
  for (const [bad, expect] of [['0', 0], ['1', 0], [2, 0], [1, 1], [true, 1]]) {
    const r = createRace(track, { startLights: false });
    const h = createHumanDriver(PLAYER_ID);
    setDriver(r, PLAYER_ID, h);
    for (let i = 0; i < 60; i++) { h.setInput(IN({ throttle: 1 })); stepRace(r); }
    h.setInput(IN({ throttle: 1, recover: bad }));
    stepRace(r);
    assert.equal(r.byId[PLAYER_ID].session.recoveries, expect, `사람 recover ${JSON.stringify(bad)}`);
    const rec = [...Array(60).fill(IN({ throttle: 1 })), IN({ throttle: 1, recover: bad })];
    setDriver(r, 'car-3', createRecordedDriver('car-3', rec));
    for (let i = 0; i < rec.length; i++) stepRace(r);
    assert.equal(r.byId['car-3'].session.recoveries, expect, `기록 재생 recover ${JSON.stringify(bad)}`);
  }
});

// ===== 신호 순서
test('신호 순서: 1초 뒤 첫 불, 1초 간격 5개, 다섯째 불 1초 뒤 모두 꺼짐 = 360번째 계산 (제안값)', () => {
  assert.deepEqual({ ...START_LIGHTS }, { count: 5, firstTick: 60, gapTicks: 60, holdTicks: 60 });
  assert.equal(GO, 360);
  const r = createRace(track);
  const at = (t) => { const v = lightsAt(r, t); return `${v.phase}${v.lit}`; };
  assert.deepEqual([0, 59, 60, 119, 120, 179, 180, 239, 240, 299, 300, 359, 360, 361, 5000].map(at),
    ['grid0', 'grid0', 'lights1', 'lights1', 'lights2', 'lights2', 'lights3', 'lights3', 'lights4', 'lights4', 'lights5', 'lights5', 'go0', 'go0', 'go0']);
  // 차례로 켜진다: 켜진 수는 줄지 않고 한 번에 1씩만 는다
  let prev = 0;
  for (let t = 0; t < GO; t++) { const lit = lightsAt(r, t).lit; assert.ok(lit === prev || lit === prev + 1, `t=${t}`); prev = lit; }
  assert.equal(prev, 5, '꺼지기 직전 5개 모두 켜짐');
  assert.equal(lockedAt(r, GO), true, '360번 계산까지 잠금');
  assert.equal(lockedAt(r, GO + 1), false, '361번 계산부터 주행');
  assert.equal(raceView(r).lights.phase, 'grid');
  assert.equal(createRace(track, { startLights: false }).lights, null);
  assert.equal(lightsAt(createRace(track, { startLights: false })).phase, 'go');
});

// ===== 출발 전 차단
test('출발 전: 가속을 계속 눌러도 8대 모두 움직이지 않고 진행 거리·체크포인트 0, 꺼진 다음 계산부터 출발', () => {
  const { r, step, p } = humanRace(() => IN({ throttle: 1 }));
  const start = r.cars.map((c) => JSON.stringify(pose(c.session)));
  for (let t = 1; t <= GO; t++) {
    step();
    assert.equal(p().locked, t < GO, `t=${t} 다음 계산 잠금`);
  }
  r.cars.forEach((c, k) => assert.equal(JSON.stringify(pose(c.session)), start[k], `${c.id} 그대로`));
  const s = p();
  assert.deepEqual([s.dist, s.started, s.nextCp, s.lastCp, s.lap, s.recoveries, s.stuck], [0, false, 0, -1, 0, 0, 0]);
  assert.equal(s.tick, GO);
  assert.deepEqual(s.held, { steer: 0, throttle: 1, brake: 0 }, '누르고 있는 값은 기억(신호가 꺼지는 순간 적용)');
  assert.equal(lightsAt(r).phase, 'go');
  step(); // 361번: 첫 주행 계산
  assert.ok(s.car.vx !== 0 || s.car.vy !== 0, '꺼진 바로 다음 계산에 가속 시작');
  assert.ok(s.dist > 0);
});

test('출발 전 자동 가속(입력 단계에서 가속 1)도 차단된다', () => {
  const { r, step, p } = humanRace(() => applyAutoAccel(IN(), true));
  assert.equal(applyAutoAccel(IN(), true).throttle, 1);
  const before = JSON.stringify(pose(p()));
  for (let t = 1; t <= GO; t++) step();
  assert.equal(JSON.stringify(pose(p())), before);
  step();
  assert.ok(p().dist > 0);
  assert.equal(r.tick, GO + 1);
});

test('출발 전 제동을 계속 눌러도 후진하지 않는다. 후진 대기 시간은 출발 뒤부터 센다', () => {
  const { step, p } = humanRace(() => IN({ brake: 1 }));
  const before = JSON.stringify(pose(p()));
  for (let t = 1; t <= GO; t++) step();
  assert.equal(JSON.stringify(pose(p())), before);
  assert.equal(p().car.reverseHold, 0);
  for (let i = 0; i < 25; i++) step(); // 출발 뒤 0.42초: 아직 후진 전 (정지 상태에서 0.5초 눌러야 후진)
  assert.equal(JSON.stringify(pose(p())), before, '출발 직후 0.5초 안에는 그대로');
  for (let i = 0; i < 60; i++) step();
  assert.ok(p().dist < 0, '출발 뒤 0.5초를 넘기면 기존 규칙대로 후진');
});

test('출발 전 조향을 눌러도 방향·바퀴 각도가 바뀌지 않는다', () => {
  const { step, p } = humanRace((t) => IN({ steer: t % 120 < 60 ? 1 : -1, throttle: 1 }));
  const before = JSON.stringify(pose(p()));
  for (let t = 1; t <= GO; t++) step();
  assert.equal(JSON.stringify(pose(p())), before);
});

test('출발 전 복구 요청은 실행되지 않고, 출발 뒤로 미뤄지지도 않는다 (복구로 앞으로 가는 부정 출발 차단)', () => {
  const { r, step, p } = humanRace((t) => IN({ throttle: 1, recover: t % 30 === 0 ? 1 : 0 }));
  const before = JSON.stringify(pose(p()));
  for (let t = 1; t <= GO; t++) step();
  assert.equal(p().recoveries, 0);
  assert.equal(JSON.stringify(pose(p())), before);
  // 마지막 잠금 계산(360)에 복구를 눌렀다가 출발 뒤 계산(361~)에서는 누르지 않음 → 복구 0회
  const b = humanRace((t) => IN({ throttle: 1, recover: t === GO ? 1 : 0 }));
  for (let t = 1; t <= GO + 60; t++) b.step();
  assert.equal(b.p().recoveries, 0);
  assert.ok(b.p().dist > 0);
  // 출발 뒤 복구는 정상: 그리드 위치(출발 기준점)로 돌아가며 앞으로 가지 않는다
  for (let i = 0; i < 60; i++) b.step();
  const c = humanRace((t) => IN({ throttle: 1, recover: t === GO + 120 ? 1 : 0 }));
  for (let t = 1; t <= GO + 120; t++) c.step();
  assert.equal(c.p().recoveries, 1);
  assert.ok(c.p().dist <= 0 + 1e-9, `복구 뒤 진행 거리 ${c.p().dist}`);
  assert.equal(r.tick, GO);
});

test('출발 전 막힘 자동 복구 시간도 쌓이지 않는다', () => {
  const { step, p } = humanRace(() => IN({ brake: 1 }));
  for (let t = 1; t <= GO; t++) step();
  assert.equal(p().stuck, 0);
  assert.equal(p().wallContact, 0, '벽 접촉 시간도 흐르지 않음 (처음 값 그대로)');
});

test('출발 순간부터는 기존 물리 그대로: 잠금 뒤 N번 = 같은 그리드 칸 단독 세션의 N번', () => {
  // 출발 뒤에는 검사용 자동 운전(게임 AI 아님)이 사람 입력 자리에 값을 넣는다
  let ses = null;
  const { step, p } = humanRace((t) => (t <= GO ? IN({ throttle: 1 }) : decide(ses)), { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  ses = p();
  for (let t = 1; t <= GO + 900; t++) step();
  const solo = createSession(track, { carId: PLAYER_ID, start: gridSlotStart(track, 8) });
  for (let k = 1; k <= 900; k++) stepSession(solo, makeInputFrame({ carId: PLAYER_ID, tick: k, seq: k, ...decide(solo) }));
  assert.deepEqual(pose(p()), pose(solo));
  assert.equal(p().nextCp, solo.nextCp);
  assert.equal(p().started, solo.started);
  assert.ok(p().started, '15초 주행: 결승선 통과로 1랩 시작');
  assert.equal(p().recoveries, 0);
  // 랩 시작 시각 = 출발 순간(6.0초) + 단독 세션의 랩 시작 시각
  assert.ok(Math.abs(p().lapStart - (GO * DT + solo.lapStart)) < 1e-9);
});

test('단독 주행(1단계 경로)은 잠기지 않는다', () => {
  const s = createSession(track);
  assert.equal(s.locked, false);
  stepSession(s, makeInputFrame({ carId: 'car-0', tick: 1, seq: 1, ...IN({ throttle: 1 }) }));
  assert.ok(s.dist > 0);
});

test('신호 중 제어권 교체: 여전히 잠금, 출발 시각 그대로', () => {
  const { r, step, p } = humanRace(() => IN({ throttle: 1 }));
  for (let t = 1; t <= 200; t++) step();
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, Array(400).fill(IN({ throttle: 1 }))));
  const before = JSON.stringify(pose(p()));
  for (let t = 201; t <= GO; t++) stepRace(r);
  assert.equal(JSON.stringify(pose(p())), before);
  stepRace(r);
  assert.ok(p().dist > 0);
});

// ===== 30·60FPS: 같은 물리 순번에서 출발
function runAtFps(frameMs, totalMs, { hideAt = null, hideMs = 0 } = {}) {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const clock = createFixedClock({ hz: 60 });
  const timer = createFrameTimer(clock);
  let firstMove = null;
  let at720 = null;
  const startPose = JSON.stringify(pose(r.byId[PLAYER_ID].session));
  const onStep = (tick) => {
    // 입력은 계산 순번으로 정한다 (사람이 누른 시각을 순번으로 바꾼 것과 같다)
    h.setInput(IN({ throttle: tick >= 200 ? 1 : 0, steer: tick > GO + 100 && tick < GO + 130 ? 0.05 : 0 }));
    stepRace(r);
    assert.equal(r.tick, tick, '시계 순번 = 경기 순번');
    if (firstMove === null && JSON.stringify(pose(r.byId[PLAYER_ID].session)) !== startPose) firstMove = tick;
    if (tick === 720) at720 = JSON.stringify(raceView(r));
  };
  let now = 1000;
  timer.frame(now, true, onStep); // 기준 시각만 잡는다
  const lights = [];
  while (now < 1000 + totalMs) {
    now += frameMs;
    if (hideAt !== null && now >= 1000 + hideAt && now < 1000 + hideAt + hideMs) { timer.hide(); continue; }
    if (hideAt !== null && now >= 1000 + hideAt + hideMs && now - frameMs < 1000 + hideAt + hideMs) timer.show();
    timer.frame(now, true, onStep);
    lights.push(lightsAt(r).lit);
  }
  return { r, firstMove, lights, at720 };
}

test('30·60FPS: 같은 순번(361)에 출발하고, 같은 순번의 상태가 완전히 같다', () => {
  const a = runAtFps(1000 / 60, 12000);
  const b = runAtFps(1000 / 30, 12000);
  const c = runAtFps(1000 / 24, 12000); // 더 느린 기기 (참고)
  assert.equal(a.firstMove, GO + 1);
  assert.equal(b.firstMove, GO + 1);
  assert.equal(c.firstMove, GO + 1);
  assert.ok(a.at720 && b.at720 && c.at720, '세 경우 모두 720번 계산까지 진행');
  assert.equal(a.at720, b.at720, '720번 계산 상태: 60FPS = 30FPS');
  assert.equal(a.at720, c.at720, '720번 계산 상태: 60FPS = 24FPS');
  assert.ok(a.r.byId[PLAYER_ID].session.dist > 30, `출발 뒤 실제 주행(조향 없이 달려 첫 코너에서 잔디로 나감) ${a.r.byId[PLAYER_ID].session.dist.toFixed(0)}m`);
});

test('신호 중 탭 숨김: 숨긴 동안 순번·신호가 멈추고, 돌아와서 밀린 시간을 따라잡지 않는다', () => {
  const plain = runAtFps(1000 / 60, 12000);
  const hidden = runAtFps(1000 / 60, 12000, { hideAt: 2500, hideMs: 3000 });
  assert.ok(hidden.r.tick < plain.r.tick - 170, `숨긴 3초만큼 덜 계산 (${plain.r.tick} → ${hidden.r.tick})`);
  assert.equal(hidden.firstMove, GO + 1, '출발 순번은 그대로 361');
  // 숨긴 동안 켜진 불 수가 그대로
  const lit = hidden.lights;
  assert.ok(lit.every((v, i) => i === 0 || v >= lit[i - 1] || v === 0), '신호가 앞뒤로 튀지 않는다');
});
