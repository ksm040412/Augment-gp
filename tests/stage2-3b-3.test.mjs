import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, deltaS, poseAt, project } from '../js/sim/track.js';
import { createRace, goTickOf, stepRace, setDriver } from '../js/sim/race.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DT } from '../js/sim/params.js';
import { createOvertakeState, OVERTAKE_HOLD_TICKS, recordOvertakes } from '../js/sim/overtake.js';

const HOLD = OVERTAKE_HOLD_TICKS;
const t = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const interests = ['car-1', 'car-2'];
function feed(state, n, g, { lap = 0, invalid = false, otherLap = lap, jump = false } = {}) {
  const base = 100 + 2 * n;
  return recordOvertakes(state, n, [
    { id: 'a', lap, progress: base + g, motion: jump ? 2 : state.prev[0] ? base + g - state.prev[0].progress : 2 },
    invalid ? null : { id: 'b', lap: otherLap, progress: base, motion: 2 },
  ]);
}

test('2-3b-3 같은 랩에서 실제로 앞선 틱 +30부터 1회 기록. 앞에 있는 것만으론 추월이 아니다', () => {
  const s = createOvertakeState(2);
  const re = createOvertakeState(2);
  assert.equal(HOLD, 30);
  for (const r of [s, re]) {
    feed(r, 1, 1); // 첫 관측의 앞차는 사건이 아니다
    for (let i = 2; i <= 40; i++) feed(r, i, 1);
    assert.deepEqual(r.log, []);
    feed(r, 41, -0.1);
    for (let i = 42; i <= 70; i++) feed(r, i, -0.1);
    assert.deepEqual(r.log, []);
    feed(r, 71, -0.1);
    assert.deepEqual(r.log, [{ passerId: 'b', passedId: 'a', lap: 1, passTick: 41, tick: 71, time: 71 * DT }]);
    assert.ok(Object.isFrozen(r.log[0]));
    for (let i = 72; i <= 120; i++) feed(r, i, -0.1);
    assert.equal(r.log.length, 1);
    feed(r, 121, 0.1);
    for (let i = 122; i <= 151; i++) feed(r, i, 0.1);
    assert.deepEqual(r.log.map(e => e.passerId), ['b', 'a']);
  }
  assert.deepEqual(s.log, re.log);
});

test('2-3b-3 동률은 유지 시간을 끊지만 출발 칸이나 동률 해제 자체는 새 추월이 아니다', () => {
  const s = createOvertakeState(2);
  feed(s, 1, -0.1);
  feed(s, 2, 0); // a가 실제 선두가 되지는 않았다
  feed(s, 3, 0.1);
  for (let i = 4; i <= 31; i++) feed(s, i, 0.1);
  feed(s, 32, 0);
  for (let i = 33; i <= 70; i++) feed(s, i, 0.1);
  assert.deepEqual(s.log, []);
  feed(s, 71, -0.1);
  for (let i = 72; i <= 101; i++) feed(s, i, -0.1);
  assert.deepEqual(s.log.map(x => [x.passerId, x.passTick, x.tick]), [['b', 71, 101]]);
});

test('2-3b-3 다른 랩·놓친 관측·비정상 위치·참가 제외로 끊긴 앞섬을 계속 세지 않는다', () => {
  for (const options of [{ lap: 1 }, { invalid: true }, { jump: true }, null]) {
    const s = createOvertakeState(2);
    feed(s, 1, -0.1);
    feed(s, 2, 0.1);
    assert.equal(s.pairs[0].passTick, 2);
    if (options) feed(s, 3, options.jump ? 20 : 0.1, options);
    for (let i = 4; i <= 70; i++) feed(s, i, options?.jump ? 20 : 0.1, options?.lap ? { lap: 1 } : {});
    assert.deepEqual(s.log, []);
  }
});

test('2-3b-3 서 있는 차를 정상 전진으로 지나갈 수는 있지만, 상대 후진만으로는 추월이 아니다', () => {
  for (const reversing of [false, true]) {
    const s = createOvertakeState(2);
    const b = { id: 'b', lap: 0, progress: 101, motion: 0 };
    for (let n = 1; n <= 40; n++) {
      const a = { id: 'a', lap: 0, progress: reversing ? 100 : 99 + n, motion: reversing ? 0 : 1 };
      recordOvertakes(s, n, [a, reversing ? { ...b, progress: 102 - n, motion: -1 } : b]);
    }
    assert.equal(s.log.length, reversing ? 0 : 1);
  }
});

function put(session, s, lateral, speed, lap = 0, cp = 0) {
  const p = poseAt(t, s), h = p.heading;
  const x = p.x - Math.sin(h) * lateral, y = p.y + Math.cos(h) * lateral;
  const q = project(t, x, y, p.index);
  const anchor = t.checkpoints[cp];
  const nextCp = (cp + 1) % t.checkpoints.length;
  const above = nextCp === 0 && q.s < anchor ? q.s + t.length : q.s;
  Object.assign(session.car, { x, y, heading: h, vx: Math.cos(h) * speed, vy: Math.sin(h) * speed });
  Object.assign(session, { ...q, surface: 'asphalt', lap, started: true, lastCp: cp, nextCp, anchorS: anchor,
    anchorDist: lap * t.length + anchor, dist: lap * t.length + above, anchorBehind: 15 });
}
function duel({ startLights = false, laps = 10, nearLine = false, skip = false, otherLap = 0 } = {}) {
  const r = createRace(t, { startLights, laps });
  const [a, b] = interests.map(id => r.byId[id]);
  const s = nearLine ? t.length - 4 : skip ? t.checkpoints[1] + 8 : 130;
  const cp = nearLine ? t.checkpoints.length - 1 : 0;
  put(a.session, s - 1, 2.6, 34, 0, cp);
  put(b.session, s, -2.6, 20, otherLap, cp);
  return { r, a, b };
}
const step = (r, n) => { for (let i = 0; i < n; i++) stepRace(r); };
const duelEvents = r => r.overtakes.log.filter(e => interests.includes(e.passerId) && interests.includes(e.passedId));

test('2-3b-3 실제 경기 고리에서 차량이 지나친 뒤에만 확인 기록, 비접촉·재현·새 경기 초기화', () => {
  const play = () => {
    const { r, a, b } = duel();
    while (deltaS(t, b.session.s, a.session.s) <= 0 && r.tick < 50) stepRace(r);
    const passTick = r.tick;
    assert.ok(passTick < 50);
    assert.deepEqual(duelEvents(r), []);
    step(r, HOLD - 1);
    assert.deepEqual(duelEvents(r), []);
    stepRace(r);
    assert.equal(r.contact.log.filter(e => e.type === 'start').length, 0);
    assert.deepEqual(duelEvents(r), [{passerId: a.id, passedId: b.id, lap: 1, passTick, tick: passTick + HOLD, time: (passTick + HOLD) * DT}]);
    step(r, 60);
    assert.equal(duelEvents(r).length, 1);
    return r.overtakes.log;
  };
  assert.deepEqual(play(), play());
  assert.deepEqual(createRace(t).overtakes.log, []);
});

test('2-3b-3 신호 잠금·첫 결승선 전·건너뛴 체크포인트·랩 차이·랩 넘어감·완주는 가짜 기록이 아니다', () => {
  const locked = duel({ startLights: true });
  step(locked.r, goTickOf());
  assert.deepEqual(duelEvents(locked.r), []);
  for (const options of [{ skip: true }, { otherLap: 1 }, { nearLine: true }, { nearLine: true, laps: 1 }]) {
    const { r } = duel(options);
    step(r, 90);
    assert.deepEqual(duelEvents(r), [], JSON.stringify(options));
  }
  const beforeStart = duel();
  for (const c of [beforeStart.a, beforeStart.b]) Object.assign(c.session, { started: false, nextCp: 0, lastCp: -1 });
  step(beforeStart.r, 75);
  assert.deepEqual(duelEvents(beforeStart.r), []);
});

test('2-3b-3 보정·복구 이동과 고스트 중의 순서 변화는 기록하지 않고, 별개 차의 상태는 간섭하지 않는다', () => {
  for (const cause of ['recovery', 'pushed', 'teleport', 'other']) {
    const { r, a, b } = duel();
    step(r, 5);
    if (cause === 'recovery') setDriver(r, b.id, { type: 'test', carId: b.id,
      peek: ({ tick }) => makeInputFrame({ tick, carId: b.id, seq: tick, recover: tick === 6 ? 1 : 0 }), commit() {}, release() {} });
    if (cause === 'pushed') a.session.pushAhead = 5;
    if (cause === 'teleport') {
      const p = poseAt(t, a.session.s + 30);
      Object.assign(a.session.car, { x: p.x - Math.sin(p.heading) * 2.6, y: p.y + Math.cos(p.heading) * 2.6 });
    }
    if (cause === 'other') {
      const third = r.byId['car-3'];
      setDriver(r, third.id, { type: 'test', carId: third.id,
        peek: ({ tick }) => makeInputFrame({ tick, carId: third.id, seq: tick, recover: tick === 6 ? 1 : 0 }), commit() {}, release() {} });
    }
    step(r, 75);
    assert.equal(duelEvents(r).length, cause === 'other' ? 1 : 0, cause);
  }
});
