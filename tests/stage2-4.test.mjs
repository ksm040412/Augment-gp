import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createRace, setDriver, stepRace, PLAYER_ID, goTickOf } from '../js/sim/race.js';
import { createHumanDriver, createStationaryDriver } from '../js/sim/drivers.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createRaceFinish, getRaceResult, RACE_POINTS } from '../js/sim/race-results.js';
import { DT } from '../js/sim/params.js';

const tr = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
function placeLast(session, d, speed, lateral) {
  const p = poseAt(tr, tr.length - d), h = p.heading;
  const x = p.x - Math.sin(h) * lateral, y = p.y + Math.cos(h) * lateral;
  const q = project(tr, x, y, p.index);
  const lastCp = tr.checkpoints.length - 1, cp = tr.checkpoints[lastCp];
  Object.assign(session.car, { x, y, heading: h, vx: Math.cos(h)*speed, vy: Math.sin(h)*speed });
  Object.assign(session, { ...q, lap: 9, started: true, lastCp, nextCp: 0, anchorS: cp,
    anchorDist: tr.length * 9 + cp, dist: tr.length * 9 + q.s, surface: 'asphalt' });
}
const runPlayer = (r) => {
  const c = r.byId[PLAYER_ID];
  while (!c.finished && r.tick < 240) { c.driver.setInput({ throttle: 1 }); stepRace(r); }
  assert.ok(c.finished);
};
function late({ last = false, frozen = false } = {}) {
  const r = createRace(tr, { seed: 194, startLights: false, contacts: !last });
  const p = r.byId[PLAYER_ID];
  setDriver(r, p.id, createHumanDriver(p.id));
  for (const c of r.cars) {
    if (c.isPlayer) {
      placeLast(c.session, last ? 22 : 2, 27, 1.2);
    } else {
      setDriver(r, c.id, frozen ? createStationaryDriver(c.id) : createAiDriver(c.id, tr));
      placeLast(c.session, last ? 1 + c.slot * 0.8 : 12 + c.slot * 6, frozen ? 0 : 29, c.slot % 2 ? -2.7 : 2.7);
    }
  }
  return r;
}

test('2-4 플레이어 완주 전에 아무 계산·입력·기록도 바꾸지 않는다', () => {
  const r = late();
  const controller = createRaceFinish(r);
  const c = r.byId[PLAYER_ID];
  c.driver.setInput({ throttle: 1 });
  assert.equal(controller.advance(), 0);
  assert.equal(controller.snapshot().phase, 'racing');
  assert.equal(getRaceResult(r), null);
  assert.equal(r.tick, 0);
  assert.deepEqual(r.finishOrder, []);
  assert.equal(c.driver.peek({ tick: 1 }).throttle, 1);
});

test('2-4 실제 완주 뒤 같은 물리·AI로 마저 계산: 한 틱씩과 묶음 완료가 비트까지 같고 39점 정확히 한 번', () => {
  const ref = late(), fast = late();
  runPlayer(ref); runPlayer(fast);
  const m = createRaceFinish(fast);
  assert.equal(m.snapshot().phase, 'settling');
  assert.equal(m.snapshot().finished, 1);
  const frozenTick = fast.tick;
  // 시간이 없으면 한 틱도 쓰지 않고 다음 프레임에 이어서 계산한다.
  assert.equal(m.advance(10000, () => false), 0);
  assert.equal(fast.tick, frozenTick);
  assert.equal(getRaceResult(fast), null);
  const refPlayer = ref.byId[PLAYER_ID];
  while (ref.finishOrder.length < 8 && ref.tick < 1200) { refPlayer.driver.setInput(); stepRace(ref); }
  let biggest = 0, batches = 0;
  while (m.snapshot().phase === 'settling' && fast.tick < 1200) {
    biggest = Math.max(biggest, m.advance(10000));
    batches++;
  }
  assert.ok(batches > 1 && biggest <= 48);
  const pack = r => ({
    tick: r.tick, finishOrder: r.finishOrder, overtakes: r.overtakes.log, contacts: r.contact.log,
    cars: r.cars.map(c => [c.session.car, c.session.dist, c.session.lapTimes, c.session.held, c.finishTime, c.finishTick, c.driver.plan]),
  });
  assert.deepEqual(pack(fast), pack(ref));
  const a = m.snapshot().result;
  assert.equal(m.snapshot().phase, 'complete');
  assert.equal(a.entries[0].carId, PLAYER_ID);
  assert.deepEqual(a.entries.map(r => r.points), [...RACE_POINTS]);
  assert.equal(a.pointsTotal, 39);
  assert.strictEqual(m.snapshot().result, a);
  assert.strictEqual(createRaceFinish(fast).snapshot().result, a);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.entries) && a.entries.every(Object.isFrozen));
  assert.equal(m.advance(), 0);
  assert.equal(getRaceResult(late()), null);
  const other = getRaceResult(ref);
  assert.notStrictEqual(other, a);
  assert.deepEqual(other, a);
});

test('2-4 플레이어가 마지막으로 들어오면 기다릴 필요 없이 그대로 8위에 1점', () => {
  const race = late({ last: true });
  runPlayer(race);
  const m = createRaceFinish(race);
  assert.equal(m.snapshot().phase, 'complete');
  assert.equal(m.advance(), 0);
  assert.equal(m.snapshot().result.entries.at(-1).carId, PLAYER_ID);
  assert.equal(m.snapshot().result.entries.at(-1).points, 1);
});

test('2-4 동일 물리 틱 안 보간 기록 순서와 정확 동률 출발 칸 순서를 점수에 그대로 사용', () => {
  const r = createRace(tr, { startLights: false, contacts: false });
  const distances = [0.30, 0.30, 0.29, 0.27, 0.26, 0.25, 0.24, 0.23];
  for (const c of r.cars) placeLast(c.session, distances[c.slot - 1], 35, 0);
  const m = createRaceFinish(r);
  stepRace(r);
  const result = m.snapshot().result;
  assert.equal(m.snapshot().phase, 'complete');
  assert.deepEqual(r.finishOrder.slice(-3), ['car-3','car-1','car-2']);
  assert.ok(r.cars.every(c => c.finishTick === 1));
  assert.equal(r.byId['car-1'].finishTime, r.byId['car-2'].finishTime);
  assert.ok(r.byId['car-3'].finishTime < r.byId['car-1'].finishTime);
  assert.deepEqual(result.entries.slice(-3).map(e => [e.carId,e.points]), [['car-3',3],['car-1',2],['car-2',1]]);
});

test('2-4 한도에 걸리면 못 들어온 차를 진행 순서대로 리타이어·순위 점수로 확정한다', () => {
  const r = late({ frozen: true });
  const m = createRaceFinish(r, { limitTicks: 12 });
  runPlayer(r);
  const tick = r.tick;
  assert.equal(m.advance(), 12);
  const { phase, finished, result } = m.snapshot();
  assert.deepEqual([phase, finished, result.pointsTotal], ['complete', 1, 39]);
  assert.deepEqual(result.entries.map(e => [e.carId, e.rank, e.points, !!e.retired]), [[PLAYER_ID, 1, 10, false], ...[1,2,3,4,5,6,7].map(i => ['car-'+i, i + 1, [8,6,5,4,3,2,1][i - 1], true])]);
  assert.strictEqual(getRaceResult(r), result);
  assert.equal(m.advance(), 0);
  assert.equal(r.tick, tick + 12);
});

test('2-5: 먼저 완주한 차가 한번 더 결승선을 지나도 결과에 11번째 랩·새 최고 기록을 넣지 않는다', () => {
  const r = createRace(tr, { startLights: false, contacts: false });
  const fast = r.byId['car-1'];
  r.tick = 24000;
  for (const c of r.cars) {
    c.session.tick = r.tick;
    c.session.time = r.tick * DT;
    placeLast(c.session, c === fast ? 0.30 : 60, c === fast ? 35 : 0, 0);
    Object.assign(c.session, { lapStart: r.tick * DT - 43, lapTimes: Array(9).fill(42), bestLap: 42 });
  }
  stepRace(r);
  assert.deepEqual(r.finishOrder, [fast.id]);
  assert.equal(getRaceResult(r), null);
  const official = { lap: fast.session.lap, lapTimes: [...fast.session.lapTimes], lastLap: fast.session.lastLap,
    bestLap: fast.session.bestLap, lapStart: fast.session.lapStart };
  const finish = [fast.finishTick, fast.finishTime];

  // 아직 나머지가 달리는 동안의 두 번째 정방향 통과. 물리/선 통과는 수행하되 더 빠른 가짜 랩을 기록하면 안 된다.
  placeLast(fast.session, 0.30, 35, 0);
  fast.session.lap = official.lap;
  const before = fast.session.dist;
  stepRace(r);
  assert.ok(fast.session.dist > before && fast.session.s < 1, '결승선을 실제로 넘은 물리 움직임');
  assert.equal(fast.session.nextCp, 1, '완주 뒤에도 이동·복구 기준을 갱신');
  for (const [key, value] of Object.entries(official)) assert.deepEqual(fast.session[key], value, key);
  assert.deepEqual([fast.finishTick, fast.finishTime], finish);

  for (const c of r.cars) if (!c.finished) placeLast(c.session, 0.30, 35, 0);
  stepRace(r);
  const result = getRaceResult(r);
  assert.equal(result.entries[0].carId, fast.id);
  assert.equal(result.entries[0].bestLap, official.bestLap);
  assert.equal(result.pointsTotal, 39);
  assert.strictEqual(getRaceResult(r), result);
});

test('2-4 기록 표시 시간은 출발 신호 대기를 빼고 원래 보간 시간도 보존한다', () => {
  const r = createRace(tr, { contacts: false });
  for (const c of r.cars) placeLast(c.session, 0.3, 35, 0);
  r.tick = goTickOf(r.lights);
  for(const c of r.cars) c.session.tick = r.tick;
  stepRace(r);
  const result = getRaceResult(r);
  assert.equal(result.entries[0].finishTime, r.cars[0].finishTime);
  assert.equal(result.entries[0].elapsedTime, r.cars[0].finishTime - goTickOf(r.lights) * DT);
  assert.ok(result.entries[0].elapsedTime > 0 && result.entries[0].elapsedTime < DT);
});
