// 2-3b-1 보완: 멈춘 차 뒤에서 비스듬히 끼인 AI 가 빠져나오는지 (화면 없이 경기 계산만으로 검사)
// 끼이면 물러나며 차를 코스 방향으로 편 뒤 빈 쪽으로 돈다. 그래도 안 되면 마지막 수단으로 사람과 같은 복구 입력을 쓴다.
// 넓은 비교(10코스·상황별)는 tools/parked-measure.mjs 로 잰다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver } from '../js/sim/race.js';
import { createAiDriver, planPass, AI_PASS, BASE_PLAN } from '../js/sim/ai.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { parkedRace, perCar } from '../tools/parked-measure.mjs';

const tracks = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks;
const track = buildTrack(tracks['harbor-ring']);
const DEG = Math.PI / 180;
function place(s, sAt, lateral, dh = 0, v = 0) {
  const p = poseAt(track, sAt), h = p.heading;
  Object.assign(s.car, { x: p.x - Math.sin(h) * lateral, y: p.y + Math.cos(h) * lateral, heading: h + dh, vx: Math.cos(h + dh) * v, vy: Math.sin(h + dh) * v, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
const parked = (id) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, steer: 0, throttle: 0, brake: 0 }), commit() { q += 1; }, next(c) { const f = this.peek(c); this.commit(); return f; }, release() {} }; };
function scene(cars) {
  const r = createRace(track, { startLights: false }), drv = {};
  r.cars.forEach((c, k) => { place(c.session, 1300 + 30 * k, 0); setDriver(r, c.id, parked(c.id)); });
  for (const [id, o] of Object.entries(cars)) {
    place(r.byId[id].session, o.s, o.lat ?? 0, (o.deg ?? 0) * DEG, o.v ?? 0);
    r.byId[id].session.dist = 10; // 출발 뒤 달려온 차 (출발 칸에 서 있는 차는 기다림·우회 대상이 아니다)
    if (o.ai) { drv[id] = createAiDriver(id, track, { pace: 1 }); setDriver(r, id, drv[id]); }
  }
  return { r, drv };
}
const ahead = (r, a, b) => deltaS(track, r.byId[b].session.s, r.byId[a].session.s);

for (const [course, seed] of [['salt-run', 57], ['crescent-bay', 9]]) {
  test(`[빠져나오기] ${course} 시드 ${seed}, 내 차가 출발 칸에 멈춤: AI 7대 모두 완주, 한 대가 멈춘 시간 10초 이하`, () => {
    const r = parkedRace('grid', course, seed);
    assert.equal(r.finished, 7);
    assert.deepEqual(r.stuck, []);
    assert.ok(Math.max(0, ...perCar(r).values()) <= 10, JSON.stringify([...perCar(r)]));
  });
}

// 비스듬히 바짝 선 AI 가 멈춘 차를 지나가는 데 걸리는 시간 (멈춘 차의 방향·위치별)
for (const [name, me, ai] of [
  ['나란히 선 차 뒤', {}, { deg: 30 }],
  ['60° 틀어진 차 뒤', { deg: 60 }, { deg: -25 }],
  ['직각으로 선 차 뒤', { deg: 90 }, { deg: 20 }],
  ['벽 옆에 선 차 뒤', { lat: 'wall' }, { deg: 15 }],
]) {
  test(`[빠져나오기] ${name}에 비스듬히 바짝 선 AI: 부딪치지 않고 20초 안에 지나가며 복구하지 않는다`, () => {
    const lat = me.lat === 'wall' ? poseAt(track, 300).halfWidth + track.grass - 1 : 0;
    const { r } = scene({ 'car-0': { s: 300, lat, deg: me.deg }, 'car-1': { s: 300 - 7.2, lat: lat ? lat - 0.8 : 0.6, deg: ai.deg, ai: true } });
    let t = 0;
    while (t < 20 * 60 && ahead(r, 'car-1', 'car-0') < 10) { stepRace(r); t += 1; }
    assert.ok(ahead(r, 'car-1', 'car-0') >= 10, `${ahead(r, 'car-1', 'car-0').toFixed(1)}m`);
    assert.equal(r.byId['car-1'].session.recoveries, 0);
    assert.equal(r.contact.log.filter((e) => e.type === 'start').length, 0);
  });
}

test('[빠져나오기] AI 세 대가 밀려 바짝 섰을 때: 뒤차부터 물러나 세 대 모두 40초 안에 지나간다', () => {
  const { r } = scene({ 'car-0': { s: 300 }, 'car-1': { s: 292.8, lat: 0.5, deg: 20, ai: true }, 'car-2': { s: 285.4, lat: 0.2, ai: true }, 'car-3': { s: 278, lat: 0.4, ai: true } });
  const ids = ['car-1', 'car-2', 'car-3'];
  let t = 0;
  while (t < 40 * 60 && ids.some((id) => ahead(r, id, 'car-0') < 10)) { stepRace(r); t += 1; }
  for (const id of ids) { assert.ok(ahead(r, id, 'car-0') >= 10, id); assert.equal(r.byId[id].session.recoveries, 0, id); }
});

test('[빠져나오기] 마지막 수단: 앞은 도로 전체가 막히고 뒤도 막히면 복구 입력을 한 번 낸다. 앞으로 옮겨지지 않고 사람과 같은 고스트가 된다', () => {
  const { r } = scene({ 'car-0': { s: 300 }, 'car-2': { s: 300, lat: 3.4 }, 'car-3': { s: 300, lat: -3.4 }, 'car-4': { s: 300, lat: 6.6 }, 'car-5': { s: 300, lat: -6.6 }, 'car-6': { s: 286.4 }, 'car-1': { s: 293, ai: true } });
  const me = r.byId['car-1'];
  let t = 0, before = null;
  while (t < 30 * 60 && !me.session.recoveries) { before = me.session.s; stepRace(r); t += 1; }
  assert.equal(me.session.recoveries, 1);
  assert.ok(t >= AI_PASS.escapeWait * 60, `${(t / 60).toFixed(1)}초`);
  assert.ok(deltaS(track, before, me.session.s) <= 1e-9, '앞으로 가지 않음');
  assert.ok(me.ghost, '복구 고스트');
  assert.ok(r.contact.log.some((e) => e.type === 'ghost' && e.a === 'car-1'));
});

test('[빠져나오기] 멈춘 차가 없으면 빠져나오기 상태도 복구 요청도 생기지 않는다', () => {
  const v = { s: 300, lateral: 0, heading: poseAt(track, 300).heading, speed: 40, forward: 40, surface: 'asphalt', x: 0, y: 0, moved: 100, yaw: 0, steer: 0, halfWidth: 7 };
  const p = planPass(track, DEFAULT_CAR, v, [], null, BASE_PLAN, 1);
  assert.equal('escape' in p, false);
  assert.equal('recover' in p, false);
});
