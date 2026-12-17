import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, deltaS, poseAt, project } from '../js/sim/track.js';
import { aiDecide, AI_BASIC, BASE_PLAN, createAiDriver, planPass } from '../js/sim/ai.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { makeInputFrame } from '../js/sim/input-frame.js';

const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring'];
const track = buildTrack(def);
const mirror = buildTrack({ ...def, controlPoints: def.controlPoints.map(([x, y, w]) => [x, -y, w]) });
const state = (course, s, lateral, forward) => {
  const p = poseAt(course, s);
  return { ...p, s, x: p.x - Math.sin(p.heading) * lateral, y: p.y + Math.cos(p.heading) * lateral,
    lateral, forward, yaw: 0, vx: Math.cos(p.heading) * forward, vy: Math.sin(p.heading) * forward };
};
const car = (ds, lateral, speed, id = 'car-2') => ({
  id, ds, space: Math.sign(ds) * Math.max(0, Math.abs(ds) - 4.9), lateral, speed, aligned: true, rate: speed, rel: 0,
});
const plan = (course, v, traffic, lead, prev = BASE_PLAN, tick = 1) =>
  planPass(course, DEFAULT_CAR, v, traffic, lead, prev, tick, 1);

test('2-3b-2c 출구에서 안쪽이 막히면 반대쪽, 바깥을 달리는 차에는 안쪽으로 한 줄 고정', () => {
  for (const [course, sign] of [[track, 1], [mirror, -1]]) {
    for (const [kind, lat, laneSign] of [['cutback', 1.6, -sign], ['inside', -1, sign]]) {
      const start = state(course, 1045, -0.4 * sign, 32);
      const lead = car(15, lat * sign, 27);
      const p = plan(course, start, [lead], lead);
      assert.equal(p.mode, 'pass');
      assert.equal(p.target, lead.id);
      assert.equal(p.exit.kind, kind);
      assert.equal(Math.sign(p.exit.lane), laneSign);
      assert.ok(Object.isFrozen(p.exit));
      const smallMove = { ...lead, lateral: lead.lateral + sign * 0.2 };
      assert.equal(plan(course, start, [smallMove], smallMove, p, 2).exit, p.exit);
    }
  }
});

test('2-3b-2c 바깥 나란한 차·빠른 뒤차·정지 장해물·같은 속도·제동 진입에서는 무리하지 않는다', () => {
  const v = state(track, 1045, -0.4, 32);
  const lead = car(15, 1.6, 27);
  for (const extra of [car(1, -3, 32, 'car-3'), car(-15, -3, 44, 'car-3'), { ...car(12, -2.8, 0, 'car-3'), rel: Math.PI / 2, aligned: false }]) {
    assert.equal(plan(track, v, [lead, extra], lead).exit, null);
  }
  const equal = car(15, 1.6, 32);
  assert.equal(plan(track, v, [equal], equal).exit, null);
  assert.equal(plan(track, state(track, 1005, -0.4, 32), [lead], lead).exit, null);
});

test('2-3b-2c 도중 막히면 실제 라인에서 따라가고, 한동안 좌우로 재시도하지 않는다', () => {
  const lead = car(15, 1.6, 27);
  const v = state(track, 1045, -0.4, 32);
  const p = plan(track, v, [lead], lead);
  const other = car(-5, -3, 39, 'car-3');
  const abort = plan(track, v, [lead, other], lead, p, 2);
  assert.equal(abort.target, null);
  assert.equal(abort.exit, null);
  assert.equal(abort.mode, 'back');
  assert.ok(abort.lane >= v.lateral, '막힌 바깥쪽으로 더 틀지 않는다');
  const waiting = { ...BASE_PLAN, exitRetry: abort.exitRetry };
  assert.equal(plan(track, v, [lead], lead, waiting, abort.exitRetry - 1).exit, null);
  assert.equal(plan(track, v, [lead], lead, waiting, abort.exitRetry).exit?.kind, 'cutback');
});

function run(course, sign, targetLat) {
  const race = createRace(course, { startLights: false, laps: 10, seed: 11 });
  const a = race.byId['car-1'], b = race.byId['car-2'];
  for (const c of race.cars) if (c !== a && c !== b) c.finished = true;
  for (const [c, s, lateral, speed] of [[a, 1045, -0.4 * sign, 32], [b, 1060, targetLat * sign, 27]]) {
    const v = state(course, s, lateral, speed);
    Object.assign(c.session.car, v);
    Object.assign(c.session, { ...project(course, v.x, v.y), s, lateral, started: true, surface: 'asphalt' });
  }
  setDriver(race, a.id, createAiDriver(a.id, course));
  // 같은 차 물리: 앞차는 주어진 쪽을 지키고, 차체 속도는 스크립트로 강제하지 않는다.
  setDriver(race, b.id, { type: 'scenario', carId: b.id, release() {}, commit() {}, peek({ tick, state, lead }) {
    return makeInputFrame({ tick, carId: b.id, seq: tick, ...aiDecide(course, DEFAULT_CAR, state, AI_BASIC, 0.72, lead, targetLat * sign) });
  } });
  const trail = [];
  let kind = null, finished = false, minRoom = Infinity;
  for (let n = 0; n < 360; n++) {
    stepRace(race);
    const ds = deltaS(course, a.session.s, b.session.s);
    if (Math.abs(ds) < 6) minRoom = Math.min(minRoom, Math.abs(a.session.lateral - b.session.lateral));
    kind ||= a.driver.plan.exit?.kind;
    assert.notEqual(a.session.surface, 'grass');
    assert.notEqual(b.session.surface, 'grass');
    trail.push([a.session.s, a.session.lateral, a.driver.plan.mode, ds]);
    if (ds < -7) { finished = true; break; }
  }
  assert.equal(race.contact.log.filter(e => e.type === 'start').length, 0);
  assert.equal(a.spin.count + b.spin.count + a.session.recoveries + b.session.recoveries, 0);
  assert.ok(finished);
  assert.ok(minRoom >= 2.8);
  return { kind, trail };
}

test('2-3b-2c 하버 링 코너 실제 주행: 코너 안쪽·교차 추월 모두 7m 이상 앞서며 재현 가능', () => {
  for (const [course, sign] of [[track, 1], [mirror, -1]]) {
    assert.equal(run(course, sign, -1).kind, 'inside');
    const cutback = run(course, sign, 1.6);
    assert.equal(cutback.kind, 'cutback');
    assert.deepEqual(run(course, sign, 1.6), cutback);
  }
});
