import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSession, sessionView, stepSession } from '../js/sim/session.js';
import { gridSlotStart, PLAYER_ID } from '../js/sim/race.js';
import { aiDecide, createAiDriver, AI_BASIC } from '../js/sim/ai.js';
import { CAR_SIZE, DEFAULT_CAR } from '../js/sim/params.js';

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
