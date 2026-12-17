import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createRace, RIVAL_IDS, setDriver, stepRace } from '../js/sim/race.js';
import { aiPace, teamOf } from '../js/sim/teams.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { AI_PASS, BASE_PLAN, planPass, createAiDriver } from '../js/sim/ai.js';

const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring'];
const track = buildTrack(def);
const mirror = buildTrack({ ...def, controlPoints: def.controlPoints.map(([x, y, w]) => [x, -y, w]) });
const state = (s, forward, course = track) => ({ ...poseAt(course, s), s, forward, lateral: 0, yaw: 0 });
const car = (ds, lateral, speed, id = 'car-1') => ({
  id, ds, space: Math.sign(ds) * Math.max(0, Math.abs(ds) - AI_PASS.bodyLength), lateral, speed, aligned: true, rate: speed, rel: 0,
});
const decide = (v, traffic, lead = null, prev = BASE_PLAN, tick = 1, course = track) =>
  planPass(course, DEFAULT_CAR, v, traffic, lead, prev, tick, 1);

test('2-3b-2b 뒤에서 접근할 때만 제동 전에 안쪽 한 번 방어, 옆 진로 가로막기 금지', () => {
  for (const [course, sign] of [[track, 1], [mirror, -1]]) {
    const v = state(650, 65, course);
    const rear = car(-18, 0, 68);
    let d = BASE_PLAN;
    for (let tick = 1; tick <= 6; tick++) {
      d = decide(v, [rear], null, d, tick, course);
      assert.equal(d.mode, tick < 6 ? 'line' : 'defend');
    }
    assert.ok(Object.isFrozen(d.tactic) && Math.sign(d.lane) === sign);
    let p = d;
    for (let tick = 7; tick <= 60; tick++) {
      p = decide(v, [car(-16, tick % 2 ? 0.4 : -0.4, 67)], null, p, tick, course);
      assert.equal(p.tactic.lane, d.tactic.lane);
      assert.ok(p.lane * sign > 0);
    }
    for (const t of [car(-18, 0, 65), car(-7, 0, 70), car(-18, sign * 3, 68), car(-18, 0, 79)]) {
      assert.notEqual(decide(v, [t], null, BASE_PLAN, 1, course).mode, 'defend');
    }
    assert.notEqual(decide(state(820, 65, course), [rear], null, BASE_PLAN, 1, course).mode, 'defend');
    assert.notEqual(decide(v, [car(1, 3 * sign, 65, 'car-2'), rear], null, p, 62, course).mode, 'defend');
  }
});

test('2-3b-2b 직선 전 준비와 실제 추월은 구별한다. 막힌 출구나 빠른 뒤차가 있으면 포기한다', () => {
  for (const [course, sign] of [[track, 1], [mirror, -1]]) {
    const v = state(2245, 32, course);
    const front = car(12, 0, 32);
    const plan = decide(v, [front], front, BASE_PLAN, 1, course);
    assert.equal(plan.mode, 'stage');
    assert.equal(plan.target, null);
    assert.ok(plan.lane * sign < 0);
    const faster = car(12, 0, 31);
    assert.equal(decide(v, [faster], faster, plan, 2, course).mode, 'stage');
    const onStraight = decide(state(45, 53, course), [faster], faster, plan, 75, course);
    assert.equal(onStraight.mode, 'pass');
    assert.equal(onStraight.target, front.id);
    for (const block of [car(21, 0, 30, 'car-2'), car(8, -3 * sign, 32, 'car-2'), car(-18, -3 * sign, 48, 'car-2')]) {
      assert.notEqual(decide(v, [front, block], front, BASE_PLAN, 1, course).mode, 'stage');
    }
    assert.notEqual(decide(v, [front, car(6, -3 * sign, 32, 'car-2')], front, plan, 2, course).mode, 'stage');
  }
});

test('2-3b-2b 앞에 같은 거리라도 옆이 열렸을 때만 주행선 확대, 느린 앞차 안전 제동 보존', () => {
  const v = state(810, 65);
  const driver = createAiDriver('car-0', track);
  const go = (traffic, lead = null) => driver.peek({ tick: 1, state: v, lead, traffic });
  const center = go([car(20, 0, 65)]);
  const side = go([car(20, 5, 65)]);
  const free = go([]);
  assert.ok(Math.abs(side.steer - free.steer) < Math.abs(center.steer - free.steer));
  const slow = car(20, 0, 15);
  const stop = go([slow], slow);
  assert.equal(stop.brake, 1);
  assert.equal(stop.throttle, 0);
  assert.equal(driver.plan, BASE_PLAN);
});

test('2-3b-2b 코너에서 양쪽 주행 공간 유지, 옆차에 양보한 직후 다시 조이지 않는다', () => {
  const v = state(955, 33);
  const left = car(0, 2.55, 32);
  const right = car(0, -2.55, 32, 'car-2');
  assert.equal(decide(v, [left, right]).lane, 0);
  const back = { ...BASE_PLAN, mode: 'back', lane: 0.4 };
  const away = decide(v, [left], null, back, 180);
  assert.ok(away.lane < back.lane);
  assert.equal(away.modeTick, 180);
  assert.equal(decide(v, [], null, away, 181).lane, away.lane);
});

test('2-3b-2b 1전 보통 역순 7팀과 플레이어 대역: 안쪽 코너 접촉·스핀 회귀 없음', () => {
  const race = createRace(track, { seed: 1, order: [...RIVAL_IDS].reverse() });
  for (const c of race.cars) {
    const team = teamOf(c.id);
    const pace = team ? aiPace(team.tier, 1, 'normal') : 1;
    setDriver(race, c.id, createAiDriver(c.id, track, { pace }));
  }
  // 첫 후보에서는 7875틱에 car-1과 car-4가 안쪽에서 접촉했다. 전체 10랩을 본다.
  while (race.tick < 36000 && race.finishOrder.length < 8) stepRace(race);
  assert.equal(race.finishOrder.length, 8);
  for (const c of race.cars) {
    assert.equal(c.contact.count, 0, c.id);
    assert.equal(c.spin.count, 0, c.id);
    assert.equal(c.session.recoveries, 0, c.id);
  }
});
