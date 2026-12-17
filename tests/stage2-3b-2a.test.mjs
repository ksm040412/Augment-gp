import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSession, sessionView, stepSession } from '../js/sim/session.js';
import { gridSlotStart, PLAYER_ID } from '../js/sim/race.js';
import { aiDecide, createAiDriver, AI_BASIC } from '../js/sim/ai.js';
import { CAR_SIZE, DEFAULT_CAR } from '../js/sim/params.js';
import { AHEAD, carAhead, nearbyTraffic } from '../js/sim/contact.js';

const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring'];
const track = buildTrack(def);

test('2-3b-2a 자유 주행과 좌우 반전 코스에서 차폭 여유, 진입·정점·탈출과 연속 제동', () => {
  for (const sign of [1, -1]) {
    const course = buildTrack({ ...def, controlPoints: def.controlPoints.map(([x,y,w]) => [x, y * sign, w]) });
    const session = createSession(course, { start: gridSlotStart(course, 1) });
    const driver = createAiDriver(PLAYER_ID, course, { pace: 1.03 });
    let entry = false, apex = false, exit = false, brakes = 0, braking = false;
    for (let tick = 1; session.lap < 2 && tick < 7000; tick++) {
      const state = sessionView(session);
      const f = driver.next({ tick, state });
      assert.equal(f.throttle * f.brake, 0);
      assert.ok(Math.abs(state.lateral) + CAR_SIZE.width / 2 < poseAt(course, state.s).halfWidth);
      if (session.lap === 1) {
        const d = sign * state.lateral;
        if (state.s > 800 && state.s < 900 && d < -1) entry = true;
        if (state.s > 940 && state.s < 1040 && d > 1) apex = true;
        if (state.s > 1080 && state.s < 1140 && d < -1 && f.throttle > 0) exit = true;
        if (f.brake > 0.05 && !braking) brakes++;
        braking = f.brake > 0.05;
      }
      stepSession(session, f);
    }
    assert.equal(session.lap, 2);
    assert.ok(entry && apex && exit);
    assert.ok(brakes >= 2 && brakes <= 6);
  }
});

function stateAt(s, forward) {
  return { ...poseAt(track, s), s, forward, lateral: 0, yaw: 0 };
}

test('2-3b-2a 제동력과 그립 변화가 같은 계수의 다른 차 계획을 바꾸지 않는다', () => {
  const v = stateAt(775, 75);
  const decide = P => aiDecide(track, P, v);
  const before = decide(DEFAULT_CAR);
  const P = { ...DEFAULT_CAR };
  assert.deepEqual(decide(P), before);
  P.brakeDecel *= 0.6;
  assert.ok(decide(P).brake > before.brake);
  assert.deepEqual(decide(DEFAULT_CAR), before);
  const apex = stateAt(990, 32);
  assert.ok(aiDecide(track, { ...DEFAULT_CAR, grip: 18 }, apex).brake > aiDecide(track, DEFAULT_CAR, apex).brake);
});

test('2-3b-2a 주변 차 우선, 빈 길 복귀는 commit 단위로 서서히 진행', () => {
  const d = createAiDriver(PLAYER_ID, track);
  const state = stateAt(810, 65);
  const car = { id: 'car-1', ds: -8, space: 0, speed: 65, lateral: 3, rel: 0, aligned: true, rate: 65 };
  const busy = d.next({ tick: 1, state, traffic: [car] });
  const center = aiDecide(track, DEFAULT_CAR, state, AI_BASIC, 1, null, 0, Infinity, 0);
  const free = aiDecide(track, DEFAULT_CAR, state);
  assert.equal(busy.steer, center.steer);
  const view = { tick: 2, state, traffic: [] };
  const returning = d.peek(view);
  assert.deepEqual(returning, d.peek(view));
  assert.ok(Math.abs(returning.steer - busy.steer) < Math.abs(free.steer - busy.steer) / 20);
  for (let tick = 2; tick <= 61; tick++) d.next({ ...view, tick });
  assert.equal(d.peek({ ...view, tick: 62 }).steer, free.steer);
});

// 같은 실제 주행 상태에 감지 경계 양쪽의 차 한 대를 놓고 경기의 요약 함수를 거친다.
function boundary(s, ds, speed = s.forward) {
  const me = { session: { ...s, car: { heading: s.heading, vx: s.forward * Math.cos(s.heading), vy: s.forward * Math.sin(s.heading) } } };
  const p = poseAt(track, s.s + ds);
  const other = { id: 'car-1', session: { ...p, s: s.s + ds, lateral: s.lateral, car: {
    heading: p.heading, vx: speed * Math.cos(p.heading), vy: speed * Math.sin(p.heading),
  } } };
  const race = { track, cars: [me, other] };
  const driver = createAiDriver(PLAYER_ID, track, { pace: 0.92 });
  return driver.peek({ tick: 1, state: s, lead: carAhead(race, me), traffic: nearbyTraffic(race, me) });
}

function atDistance(m) {
  const s = createSession(track, { start: gridSlotStart(track, 1) });
  const driver = createAiDriver(PLAYER_ID, track, { pace: 0.92 });
  for (let tick = 1; tick < 6000; tick++) {
    const state = sessionView(s);
    if (s.lap === 1 && state.s >= m && state.s < m + 2) return state;
    stepSession(s, driver.next({ state, tick }));
  }
  assert.fail('측정 지점 미도달');
}

test('뒤 30m 감지 경계에서 탈출 가속이 급제동으로 바뀌지 않는다', () => {
  for (const m of [1036.3, 1230.5]) {
    const s = atDistance(m);
    const a = boundary(s, -30.1), b = boundary(s, -29.9);
    assert.ok(a.throttle > 0.95 && b.throttle > 0.95 && !b.brake, JSON.stringify([a,b]));
    assert.ok(Math.abs(a.steer - b.steer) < 0.01);
    // 불연속점만 다른 곳으로 옮기지 않았는지 전환 폭 전체를 확인한다.
    let prev = a.throttle - a.brake;
    for (let j = 0; j <= 51; j++) {
      const f = boundary(s, -30 + j / 10);
      const pedal = f.throttle - f.brake;
      assert.equal(f.throttle * f.brake, 0);
      assert.ok(Math.abs(pedal - prev) < 0.05);
      prev = pedal;
    }
  }
});

test('먼 앞차 탐색 경계에서 조향과 페달이 이어지고 가까운 느린 차는 즉시 감속한다', () => {
  const s = atDistance(831.9);
  const range = AHEAD.look + s.forward ** 2 / (2 * AHEAD.decel);
  const a = boundary(s, range + 0.1), b = boundary(s, range - 0.1);
  assert.ok(Math.abs(a.steer - b.steer) < 0.01, JSON.stringify([a,b]));
  assert.ok(Math.abs(a.brake - b.brake) < 0.01);
  const stop = boundary(atDistance(1230.5), 20, 10);
  assert.equal(stop.brake, 1);
  assert.equal(stop.throttle, 0);
});

test('주변 목록 없이 앞차 요약만 받아도 근거리 공간을 지키고 멀리서는 자유 경로를 유지한다', () => {
  const state = atDistance(831.9);
  const input = space => createAiDriver(PLAYER_ID, track, { pace: 0.92 }).peek({
    tick: 1, state, lead: { id: 'car-1', space, speed: state.forward },
  });
  const center = aiDecide(track, DEFAULT_CAR, state, AI_BASIC, 0.92, null, 0, Infinity, 0);
  const free = aiDecide(track, DEFAULT_CAR, state, AI_BASIC, 0.92);
  assert.ok(Math.abs(center.steer - free.steer) > 0.5);
  assert.equal(input(15).steer, center.steer);
  assert.equal(input(200).steer, free.steer);
});
