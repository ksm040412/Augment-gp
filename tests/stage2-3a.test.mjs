// 2-3a 차량 간 충돌 검사 (사용자·Codex 확정 기획 2026-12-16, PROGRESS.md·docs/3D-MIGRATION.md 30절).
// 화면 없이 경기 계산(race.js·contact.js·session.js)만으로 판정·충격·겹침 보정·벽·진행 정합성·고스트·AI 앞차 감속·재현성을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { DEFAULT_CAR, CAR_SIZE, DT } from '../js/sim/params.js';
import { createSession, stepSession, moveSession, settleSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { forwardSpeed } from '../js/sim/car.js';
import { createRace, stepRace, setDriver, raceView, raceStandings, goTickOf, gridSlotStart, PLAYER_ID } from '../js/sim/race.js';
import { createAiDriver, aiDecide, AI_BASIC } from '../js/sim/ai.js';
import { CONTACT, AHEAD, boxesOverlap, overlapAxes, carAhead } from '../js/sim/contact.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { racePaces } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const L = track.length;
const GO = goTickOf();
const LIMIT = 7.5 + track.grass - CAR_SIZE.width / 2; // 하버 링 직선(반폭 7.5m)의 벽 한계 = 16.5m
const A = 'car-1', B = 'car-2', Cc = 'car-3';

// 차를 코스 진행 거리 sAt, 옆 lateral, 코스 방향 + dh, 속력 speed 로 놓는다 (검사 전용)
function place(s, sAt, lateral, dh = 0, speed = 0) {
  const p = poseAt(track, sAt), h = p.heading;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(h + dh) * speed, vy: Math.sin(h + dh) * speed, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
// 고정 조작 운전자 (검사 전용)
const scripted = (id, fn) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick, state, lead }) => makeInputFrame({ carId: id, tick, seq: q + 1, ...fn(tick, state, lead) }), commit() { q += 1; }, release() {} }; };
const coast = () => ({ steer: 0, throttle: 0, brake: 0 });
const full = () => ({ steer: 0, throttle: 1, brake: 0 });
// 장면: 쓰지 않는 차는 코스 반대편(1300m 뒤쪽)에 조작 없이 세워 둔다 (제동을 계속 누르면 0.5초 뒤 후진한다)
function scene(setup, opts = {}) {
  const r = createRace(track, { startLights: false, ...opts });
  r.cars.forEach((c, k) => { place(c.session, 1300 + 30 * k, 0); setDriver(r, c.id, scripted(c.id, coast)); });
  setup(r);
  return r;
}
const run = (r, n) => { for (let i = 0; i < n; i++) stepRace(r); return r; };
const S = (r, id) => r.byId[id].session;
const starts = (r) => r.contact.log.filter((e) => e.type === 'start');
const anyOverlap = (r) => { for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { const a = r.cars[i], b = r.cars[j]; if (a.finished || b.finished || a.ghost || b.ghost) continue; if (boxesOverlap(a.session.car, b.session.car)) return `${a.id}-${b.id}`; } return null; };
// 같은 조작으로 혼자 달린 결과 (비교 기준)
function solo(sAt, lateral, dh, speed, fn, n) {
  const s = createSession(track, { carId: A });
  place(s, sAt, lateral, dh, speed);
  for (let t = 1; t <= n; t++) stepSession(s, makeInputFrame({ carId: A, tick: t, seq: t, ...fn(t) }));
  return s;
}

// ===== 1. 판정 (OBB·분리축)
test('[2-3a] 승인값: 판정 4.9×1.95m, 반발계수 0.10, 보정 3~4회, 복구 고스트 1.5초. 그림 크기(CAR_SIZE 5.0×2.0)·벽 판정은 그대로', () => {
  assert.equal(CONTACT.length, 4.9);
  assert.equal(CONTACT.width, 1.95);
  assert.equal(CONTACT.restitution, 0.10);
  assert.ok(CONTACT.iterations >= 3 && CONTACT.iterations <= 4);
  assert.equal(CONTACT.ghostTime, 1.5);
  assert.deepEqual({ ...CAR_SIZE }, { length: 5.0, width: 2.0 });
  assert.ok(Object.isFrozen(CONTACT) && Object.isFrozen(AHEAD));
});

test('[2-3a] OBB 분리축 판정: 옆 1.94m 겹침·1.96m 떨어짐, 앞뒤 4.89·4.91m, 45° 돌린 차는 축 정렬 상자와 달리 모서리 빈틈을 구분', () => {
  const car = (x, y, h = 0) => ({ x, y, heading: h });
  assert.equal(boxesOverlap(car(0, 0), car(0, 1.94)), true);
  assert.equal(boxesOverlap(car(0, 0), car(0, 1.96)), false);
  assert.equal(boxesOverlap(car(0, 0), car(4.89, 0)), true);
  assert.equal(boxesOverlap(car(0, 0), car(4.91, 0)), false);
  // 45° 돌린 차를 앞 모서리 근처에 둔다: 축 정렬 경계 상자끼리는 겹치지만 실제 사각형은 떨어져 있다
  const rot = car(2.45 + 1.95, 0.975 + 1.95, Math.PI / 4);
  const c = Math.SQRT1_2, hl = 2.45, hw = 0.975;
  const aabb = { hx: hl * c + hw * c, hy: hl * c + hw * c };
  assert.ok(Math.abs(rot.x) < hl + aabb.hx && Math.abs(rot.y) < hw + aabb.hy, '경계 상자로는 겹침');
  assert.equal(boxesOverlap(car(0, 0), rot), false, 'OBB 로는 떨어짐');
  assert.equal(boxesOverlap(car(0, 0), car(2.45 + 1.2, 0.975 + 0.6, Math.PI / 4)), true);
  // 분리축은 4개(두 차의 앞·옆 방향)이고, 겹친 축마다 깊이를 낸다
  const ax = overlapAxes({ x: 0, y: 0, fx: 1, fy: 0, rx: 0, ry: 1 }, { x: 4, y: 0, fx: 1, fy: 0, rx: 0, ry: 1 });
  assert.equal(ax.length, 4);
  assert.ok(Math.abs(ax[0].depth - 0.9) < 1e-12 && ax[0].nx === 1);
});

// ===== 2. 충돌 반응
test('[2-3a] 가벼운 측면 접촉: 접촉 1회로 기록, 두 차 모두 계속 주행(속도 손실 1m/s 미만), 방향각은 충돌로 바꾸지 않음', () => {
  const r = scene((r) => {
    place(S(r, A), 400, -1.2, 0.02, 40); place(S(r, B), 400, 1.2, 0, 40);
    setDriver(r, A, scripted(A, () => ({ steer: 0, throttle: 0.5, brake: 0 }))); setDriver(r, B, scripted(B, () => ({ steer: 0, throttle: 0.5, brake: 0 })));
  });
  const heads = [];
  for (let t = 0; t < 90; t++) { const h = [S(r, A).car.heading, S(r, B).car.heading]; stepRace(r); heads.push([h, [S(r, A).car.heading, S(r, B).car.heading]]); }
  assert.equal(starts(r).length, 1, '지속 접촉을 매 계산 새 충돌로 세지 않는다');
  assert.ok(starts(r)[0].impulse > 0 && starts(r)[0].impulse < 1.5, `가벼운 충격 ${starts(r)[0].impulse}`);
  const ref = solo(400, 1.2, 0, 40, () => ({ steer: 0, throttle: 0.5, brake: 0 }), 90);
  assert.ok(forwardSpeed(S(r, B).car) > forwardSpeed(ref.car) - 1, '측면 접촉 뒤에도 주행 유지');
  assert.ok(forwardSpeed(S(r, A).car) > forwardSpeed(ref.car) - 1);
  // 조향 0·방향각 변화 없음: 충돌이 방향각을 직접 돌리지 않는다 (스핀 없음)
  for (const [before, after] of heads) { assert.equal(after[1], before[1]); }
  assert.doesNotMatch(read('js/sim/contact.js').replace(/\/\/.*$/gm, ''), /heading\s*[+\-*]?=(?!=)/, 'contact.js 는 heading 을 쓰지 않는다');
  assert.equal(anyOverlap(r), null);
});

test('[2-3a] 후방 추돌 60→30m/s: 같은 질량·반발 0.10 충격, 앞차 이득은 2m/s 이하(제안)이고 뒤차 속도를 넘지 않음, 둘 다 감속, 겹침 없음', () => {
  const r = scene((r) => { place(S(r, A), 400, 0, 0, 60); place(S(r, B), 410, 0, 0, 30); setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast)); });
  let fb = null, fa = null, tick = null;
  for (let t = 0; t < 120; t++) {
    const pre = [forwardSpeed(S(r, A).car), forwardSpeed(S(r, B).car)];
    stepRace(r);
    if (starts(r).length && tick === null) { tick = r.tick; fa = [pre[0], forwardSpeed(S(r, A).car)]; fb = [pre[1], forwardSpeed(S(r, B).car)]; }
    assert.equal(anyOverlap(r), null, `${r.tick}`);
  }
  assert.ok(tick, '충돌 발생');
  const e = starts(r)[0];
  assert.ok(Math.abs(e.impulse - (1 + 0.10) * (fa[0] - fb[0]) / 2) < 0.6, `충격 ${e.impulse} ≈ 1.1×상대속도/2`);
  assert.ok(fb[1] - fb[0] <= CONTACT.pushGain + 1e-9, `앞차 이득 ${fb[1] - fb[0]}`);
  assert.ok(fb[1] <= fa[0], '앞차가 뒤차의 충돌 전 속도보다 빨라지지 않는다');
  assert.ok(fa[1] < fa[0] - 10, '뒤차는 크게 감속');
  assert.equal(starts(r).length, 1);
});

test('[2-3a] 지속 밀어붙이기: 뒤차가 5초 동안 가속해도 앞차는 혼자 타력 주행한 것보다 빨라지거나 더 가지 않는다(이득 없음), 접촉은 1회', () => {
  const r = scene((r) => { place(S(r, A), 400, 0, 0, 30); place(S(r, B), 405.2, 0, 0, 30); setDriver(r, A, scripted(A, full)); setDriver(r, B, scripted(B, coast)); });
  run(r, 300);
  const ref = createSession(track, { carId: B }); place(ref, 405.2, 0, 0, 30);
  for (let t = 1; t <= 300; t++) stepSession(ref, makeInputFrame({ carId: B, tick: t, seq: t, ...coast() }));
  const b = S(r, B);
  assert.ok(forwardSpeed(b.car) <= forwardSpeed(ref.car) + CONTACT.pushGain + 1e-9, `앞차 ${forwardSpeed(b.car)} vs 혼자 ${forwardSpeed(ref.car)}`);
  assert.ok(b.dist <= ref.dist + CONTACT.pushGain * 5 + 0.5, `앞차 이동 ${b.dist} vs 혼자 ${ref.dist}`);
  assert.ok(forwardSpeed(b.car) > forwardSpeed(ref.car) - 1, '밀린 앞차가 감속 손해를 쌓지 않는다');
  assert.equal(starts(r).length, 1, '지속 접촉 = 접촉 1회');
  assert.ok(r.contact.pairs.size === 1 && r.byId[A].contact.active.includes(B), '접촉 유지 중');
  assert.equal(anyOverlap(r), null);
});

test('[2-3a] 정면충돌 80+80m/s: 관통 없이 둘 다 거의 멈춤, 앞뒤 순서 유지, 겹침 없음', () => {
  const r = scene((r) => { place(S(r, A), 400, 0, 0, 80); place(S(r, B), 420, 0, Math.PI, 80); setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast)); });
  for (let t = 0; t < 60; t++) { stepRace(r); assert.ok(deltaS(track, S(r, A).s, S(r, B).s) > 4.8, `${r.tick} 관통 없음`); assert.equal(anyOverlap(r), null); }
  assert.ok(Math.hypot(S(r, A).car.vx, S(r, A).car.vy) < 8 && Math.hypot(S(r, B).car.vx, S(r, B).car.vy) < 8, '강한 충돌 = 큰 감속');
  assert.equal(starts(r).length, 1);
  assert.ok(starts(r)[0].impulse > 80);
});

test('[2-3a] 고속 관통 검사: 최고속(83.3m/s) T자·정면·사선 충돌에서 차가 상대를 통과해 반대편으로 가지 않는다', () => {
  const V = DEFAULT_CAR.vmax;
  // T자: A 가 옆에서 B 옆구리로
  let r = scene((r) => { place(S(r, A), 400, -8, Math.PI / 2, V); place(S(r, B), 400, 0, 0, 0); setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast)); });
  for (let t = 0; t < 40; t++) { stepRace(r); assert.ok(S(r, A).lateral < S(r, B).lateral, `T자 ${r.tick}`); assert.equal(anyOverlap(r), null); }
  assert.ok(starts(r).length >= 1); // 밀린 B 가 타이어 그립으로 옆 속도를 잃으면 한 번 더 닿을 수 있다
  // 정면 최고속 둘
  r = scene((r) => { place(S(r, A), 400, 0.5, 0, V); place(S(r, B), 425, -0.5, Math.PI, V); setDriver(r, A, scripted(A, full)); setDriver(r, B, scripted(B, full)); });
  for (let t = 0; t < 60; t++) { stepRace(r); assert.ok(deltaS(track, S(r, A).s, S(r, B).s) > 0, `정면 ${r.tick}`); assert.equal(anyOverlap(r), null); }
  // 사선: 왼쪽 뒤에서 30° 로 파고듦
  r = scene((r) => { place(S(r, A), 400, -4, 0.5, V); place(S(r, B), 404, 0, 0, 50); setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast)); });
  for (let t = 0; t < 60; t++) { stepRace(r); assert.equal(anyOverlap(r), null, `사선 ${r.tick}`); }
  assert.ok(starts(r).length >= 1);
});

test('[2-3a] 서로 멀어지는 차에는 충격을 주지 않는다: 겹친 채 멀어지면 위치만 떼고 속도는 혼자 달린 결과와 같다', () => {
  // B 가 더 빠르게 앞에서 멀어지는 중에 살짝 겹쳐 놓는다
  const r = scene((r) => { place(S(r, A), 400, 0, 0, 20); place(S(r, B), 403.5, 0, 0, 30); setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast)); });
  stepRace(r);
  const ra = solo(400, 0, 0, 20, coast, 1), rb = solo(403.5, 0, 0, 30, coast, 1);
  assert.equal(starts(r).length, 1);
  assert.equal(starts(r)[0].impulse, 0, '충격 0');
  assert.equal(S(r, A).car.vx, ra.car.vx); assert.equal(S(r, A).car.vy, ra.car.vy);
  assert.equal(S(r, B).car.vx, rb.car.vx); assert.equal(S(r, B).car.vy, rb.car.vy);
  assert.equal(anyOverlap(r), null);
});

// ===== 3. 다중 충돌·벽
test('[2-3a] 처리 순서 편향 없음: 좌우 대칭 3대 충돌은 가운데 차가 옆으로 치우치지 않고, 차량 번호를 바꿔 넣어도 같은 결과(거울)', () => {
  const sym = (ids) => {
    const r = scene((r) => {
      place(S(r, ids[0]), 400, -2.6, 0.08, 40); place(S(r, ids[1]), 400, 0, 0, 40); place(S(r, ids[2]), 400, 2.6, -0.08, 40);
      for (const id of ids) setDriver(r, id, scripted(id, coast));
    });
    run(r, 60);
    return ids.map((id) => S(r, id));
  };
  const [l, m, rr] = sym([A, B, Cc]);
  assert.ok(Math.abs(m.lateral) < 1e-6, `가운데 차 옆 위치 ${m.lateral}`);
  assert.ok(Math.abs(l.lateral + rr.lateral) < 1e-6, '좌우 대칭');
  const [l2, m2, r2] = sym(['car-6', 'car-4', 'car-1']); // 출발 칸 순서가 반대인 차들
  assert.ok(Math.abs(m2.lateral) < 1e-6);
  assert.ok(Math.abs(l2.lateral - l.lateral) < 1e-6 && Math.abs(r2.lateral - rr.lateral) < 1e-6, '차량 번호와 관계없이 같은 결과');
});

test('[2-3a] 벽 압박: 벽에 붙은 차를 옆에서 밀어도 벽 밖으로 나가지 않고, 미는 차가 물러난다 (차-차-벽 3대 끼임 포함)', () => {
  // B 는 오른쪽 벽 한계(16.5m)에 붙어 있고 A 가 10° 로 밀어붙인다
  let r = scene((r) => { place(S(r, A), 400, 13.5, 0.17, 30); place(S(r, B), 401, LIMIT, 0, 30); setDriver(r, A, scripted(A, () => ({ steer: 0.3, throttle: 1, brake: 0 }))); setDriver(r, B, scripted(B, full)); });
  for (let t = 0; t < 240; t++) {
    stepRace(r);
    for (const id of [A, B]) assert.ok(Math.abs(S(r, id).lateral) <= LIMIT + 1e-6, `${id} 벽 안 ${S(r, id).lateral}`);
    assert.equal(anyOverlap(r), null, `${r.tick}`);
  }
  assert.ok(starts(r).length >= 1);
  // 3대: 벽 - C - B - A (A 가 계속 오른쪽으로 조향)
  r = scene((r) => {
    place(S(r, Cc), 400, LIMIT, 0, 30); place(S(r, B), 400, LIMIT - 2.0, 0, 30); place(S(r, A), 400, LIMIT - 4.0, 0.12, 30);
    setDriver(r, A, scripted(A, () => ({ steer: 0.4, throttle: 1, brake: 0 }))); setDriver(r, B, scripted(B, () => ({ steer: 0.2, throttle: 1, brake: 0 }))); setDriver(r, Cc, scripted(Cc, full));
  });
  for (let t = 0; t < 240; t++) {
    stepRace(r);
    for (const id of [A, B, Cc]) assert.ok(Math.abs(S(r, id).lateral) <= LIMIT + 1e-6, `${id} 벽 안`);
    assert.equal(anyOverlap(r), null, `3대 ${r.tick}`);
  }
});

test('[2-3a] 8대 뭉침(최대 28쌍): 서로 겹친 채 출발해도 2초 안에 모든 겹침이 풀리고 모두 벽 안, 차 위치 숫자 정상', () => {
  const r = scene((r) => r.cars.forEach((c, k) => { place(c.session, 400 + (k % 4) * 1.0, k < 4 ? -0.5 : 0.5, 0.1 * (k - 3.5), 20); setDriver(r, c.id, scripted(c.id, full)); }));
  run(r, 120);
  assert.equal(anyOverlap(r), null);
  for (const c of r.cars) { assert.ok(Math.abs(c.session.lateral) <= LIMIT + 1e-6); assert.ok(Number.isFinite(c.session.car.x + c.session.car.y + c.session.car.vx + c.session.car.vy)); }
  assert.ok(starts(r).length <= 28 * 3, '접촉 기록이 매 계산 쌓이지 않는다');
});

// ===== 4. 경기 진행 정합성
test('[2-3a] 결승선 앞 충돌: 위치 보정만으로는 선을 넘지 않고(선 1mm 앞), 다음 계산에 자기 주행으로 넘을 때 랩 1회만 얻는다', () => {
  const r = scene((r) => {
    place(S(r, A), L - 0.05 - 4.2, -2.4, 0.8, 20); place(S(r, B), L - 0.05, 0, 0, 0);
    for (const id of [A, B]) Object.assign(S(r, id), { started: true, nextCp: 0, lastCp: track.checkpoints.length - 1, lap: 1, lapStart: 0 });
    setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast));
  });
  stepRace(r);
  const b = S(r, B);
  assert.equal(starts(r).length, 1);
  const toLine = deltaS(track, b.s, 0);
  assert.ok(toLine > 0 && toLine < 0.002, `보정 뒤 선까지 ${toLine}`);
  assert.equal(b.lap, 1, '보정만으로 랩 없음');
  assert.ok(forwardSpeed(b.car) > 0, '충격으로 앞으로 움직이기 시작');
  stepRace(r);
  assert.equal(b.lap, 2, '자기 주행으로 넘을 때 랩');
  run(r, 120);
  assert.equal(b.lap, 2, '한 번만');
  assert.equal(b.lapTimes.length, 1);
});

test('[2-3a] 결승선 직전 나란히 충돌하며 같은 계산에 완주: 보간 시각순 → 출발 칸 순, 완주 뒤 충돌 제외(겹쳐 지나감), 랩 중복 없음', () => {
  const r = scene((r) => {
    place(S(r, A), L - 3, -1.0, 0.03, 40); place(S(r, B), L - 3, 1.0, -0.03, 40);
    for (const id of [A, B]) Object.assign(S(r, id), { started: true, nextCp: 0, lastCp: track.checkpoints.length - 1, lap: 0, lapStart: 0 });
    setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast));
  }, { laps: 1 });
  run(r, 10);
  assert.deepEqual(r.finishOrder.slice(0, 2).sort(), [A, B]);
  const fa = r.byId[A], fb = r.byId[B];
  assert.ok(fa.finishTime <= fb.finishTime || r.finishOrder[0] === B);
  if (fa.finishTick === fb.finishTick && fa.finishTime === fb.finishTime) assert.deepEqual(r.finishOrder.slice(0, 2), [A, B]);
  assert.equal(S(r, A).lapTimes.length, 1); assert.equal(S(r, B).lapTimes.length, 1);
  // 완주한 차를 일부러 겹쳐 놓아도 충돌하지 않는다
  place(S(r, B), 200, 0, 0, 10); place(S(r, A), 202, 0, 0, 10);
  const n0 = starts(r).length;
  run(r, 30);
  assert.equal(starts(r).length, n0, '완주 차량 충돌 제외');
  assert.ok(boxesOverlap(S(r, A).car, S(r, B).car) || deltaS(track, S(r, B).s, S(r, A).s) !== 0);
  assert.equal(carAhead(r, fa), null, '완주한 차는 앞차 감속 대상도 아니다');
});

test('[2-3a] 출발 잠금 중에는 충돌 계산이 없다: 출발 칸에 겹쳐 놓아도 신호가 꺼질 때까지 위치·속도·접촉 기록이 그대로', () => {
  const r = createRace(track);
  const a = r.byId['car-1'].session, b = r.byId['car-3'].session;
  place(b, a.s - 1, a.lateral, 0, 0); // 1번 칸 차와 겹치게
  const snap = JSON.stringify(r.cars.map((c) => [c.session.car.x, c.session.car.y, c.session.car.vx]));
  for (let t = 1; t < GO; t++) stepRace(r);
  assert.equal(JSON.stringify(r.cars.map((c) => [c.session.car.x, c.session.car.y, c.session.car.vx])), snap);
  assert.equal(r.contact.log.length, 0);
  stepRace(r); stepRace(r); // 출발한 계산부터 충돌을 푼다
  assert.ok(starts(r).length >= 1);
  assert.ok(!boxesOverlap(a.car, b.car));
});

test('[2-3a] 진행 거리는 계산마다 "시작 위치 → 최종 위치" 한 구간: 충돌이 있어도 dist 증가 = 중심선 이동, 체크포인트 하나를 두 번 얻지 않음', () => {
  const r = scene((r) => { place(S(r, A), 420, 0, 0, 60); place(S(r, B), 428, 0.5, 0, 25); setDriver(r, A, scripted(A, full)); setDriver(r, B, scripted(B, coast)); });
  const cps = [];
  for (let t = 0; t < 200; t++) {
    const pre = { s: S(r, B).s, dist: S(r, B).dist, cp: S(r, B).lastCp };
    stepRace(r);
    const b = S(r, B);
    assert.ok(Math.abs(b.dist - pre.dist - deltaS(track, pre.s, b.s)) < 1e-9, '진행 거리 = 중심선 이동');
    if (b.lastCp !== pre.cp) cps.push(b.lastCp);
  }
  assert.ok(starts(r).length >= 1);
  assert.equal(new Set(cps).size, cps.length, `체크포인트 중복 ${cps}`);
});

// ===== 5. 복구 고스트
test('[2-3a] 복구 고스트: 다른 차 자리로 복구돼도 1.5초 동안 충돌·충격 없음, 겹침이 풀린 뒤에 정상 충돌로 돌아가고 끝나는 순간 튕기지 않음', () => {
  // B 가 체크포인트(432m) 15m 뒤 = 417m 에 서 있다. A 는 체크포인트를 지난 뒤 복구 요청 → 417m 로 옮겨져 B 와 겹친다
  let rec = false;
  const r = scene((r) => {
    place(S(r, A), 440, 0, 0, 0); place(S(r, B), 417, 0, 0, 0);
    Object.assign(S(r, A), { nextCp: 4, lastCp: 3, anchorS: track.checkpoints[3], anchorDist: 0, anchorBehind: 15, dist: 8 });
    setDriver(r, A, scripted(A, (t) => ({ steer: 0, throttle: 0, brake: 0, recover: rec ? 1 : 0 })));
    setDriver(r, B, scripted(B, coast));
  });
  rec = true; stepRace(r); rec = false;
  const a = r.byId[A], b = r.byId[B];
  assert.equal(a.session.recoveries, 1);
  assert.ok(boxesOverlap(a.session.car, b.session.car), '복구 자리가 B 와 겹침');
  assert.ok(a.ghost && a.ghost.until === r.tick + 90, '고스트 1.5초');
  assert.equal(raceView(r).cars.find((c) => c.id === A).ghost, true);
  // 고스트 동안: A 는 가속해 B 를 빠져나간다. 충돌 없음, B 는 움직이지 않음
  setDriver(r, A, scripted(A, full));
  const bx = b.session.car.x;
  let endTick = null, speedJump = 0, prev = null;
  for (let t = 0; t < 400; t++) {
    const pre = Math.hypot(a.session.car.vx, a.session.car.vy);
    stepRace(r);
    if (a.ghost) { assert.equal(starts(r).length, 0, '고스트 중 접촉 없음'); assert.equal(b.session.car.x, bx); }
    else if (endTick === null) { endTick = r.tick; speedJump = Math.abs(Math.hypot(a.session.car.vx, a.session.car.vy) - pre); prev = pre; }
  }
  assert.ok(endTick !== null && endTick >= r.contact.log.find((e) => e.type === 'ghost').tick + 90, '최소 1.5초');
  assert.ok(speedJump < 0.5, `고스트 종료 순간 속도 변화 ${speedJump} (가속분만)`);
  const end = r.contact.log.find((e) => e.type === 'ghost-end');
  assert.deepEqual(end.overlapped, [], '겹침이 풀린 뒤 종료');
  // 정상 충돌 재개: B 를 A 앞에 다시 세우면 부딪힌다
  place(b.session, a.session.s + 6, a.session.lateral, 0, 0);
  run(r, 60);
  assert.ok(starts(r).length >= 1, '고스트 뒤 정상 충돌');
});

test('[2-3a] 고스트 악용 방지: 계속 겹친 채 있으면 최대 5초(제안)에 끝나고, 그 쌍은 충격 없이 천천히 풀린다. 반복 복구로 최대 시간을 늘리지 못한다(마지막 복구 뒤 1.5초는 보장)', () => {
  const r = scene((r) => {
    place(S(r, A), 417, 0, 0, 0); place(S(r, B), 417, 0, 0, 0);
    setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast));
  });
  const a = r.byId[A], b = r.byId[B];
  // 같은 자리에 겹친 채 복구된 상태로 만든다 (복구 횟수만 올려 고스트 시작)
  a.session.recoveries += 1; stepRace(r);
  const g0 = a.ghost;
  assert.ok(g0 && g0.max === g0.since + 300);
  // 3초 뒤 다시 복구(같은 자리): until 은 새로, max 는 처음 값 유지
  run(r, 180); a.session.recoveries += 1; stepRace(r);
  assert.equal(a.ghost.max, g0.max, '최대 시간 늘지 않음');
  assert.equal(a.ghost.until, r.tick + 90);
  while (a.ghost && r.tick < g0.max + 10) stepRace(r);
  assert.equal(a.ghost, null);
  assert.equal(r.tick, g0.max, '최대 5초에 종료');
  const endLog = r.contact.log.find((e) => e.type === 'ghost-end');
  assert.deepEqual(endLog.overlapped, [B]);
  // 강제 종료 뒤: 충격 0 으로 천천히(한 계산 0.1m 이하) 풀린다
  const p0 = [a.session.car.x, a.session.car.y, b.session.car.x, b.session.car.y];
  stepRace(r);
  const moveA = Math.hypot(a.session.car.x - p0[0], a.session.car.y - p0[1]), moveB = Math.hypot(b.session.car.x - p0[2], b.session.car.y - p0[3]);
  assert.ok(moveA <= CONTACT.softPush + 1e-9 && moveB <= CONTACT.softPush + 1e-9, `천천히 ${moveA} ${moveB}`);
  assert.ok(starts(r).every((e) => e.impulse === 0 && e.soft), '튕김(충격) 없음');
  assert.equal(a.session.car.vx, 0); assert.equal(b.session.car.vx, 0);
  run(r, 120);
  assert.ok(!boxesOverlap(a.session.car, b.session.car), '결국 풀린다');
  assert.equal(r.contact.soft.size, 0);
});

// ===== 6. AI 최소 앞차 감속
test('[2-3a] AI 최소 앞차 감속: 같은 방향 바로 앞에 선 차 뒤에서 부딪히지 않고 멈춘다. 옆 차선·반대 방향·고스트 차는 앞차가 아니다', () => {
  const r = scene((r) => { place(S(r, A), 300, 0, 0, 60); place(S(r, B), 500, 0, 0, 0); setDriver(r, A, createAiDriver(A, track)); });
  run(r, 600);
  assert.equal(starts(r).length, 0, '추돌 없음');
  const gapNow = deltaS(track, S(r, A).s, S(r, B).s) - CONTACT.length;
  assert.ok(gapNow > 0.5 && gapNow < 8, `앞차 뒤 빈 거리 ${gapNow}`);
  assert.ok(Math.hypot(S(r, A).car.vx, S(r, A).car.vy) < 1.5);
  const lead = carAhead(r, r.byId[A]);
  assert.equal(lead.id, B);
  // 옆 차선 (2.4m 이상)·반대 방향은 앞차 아님
  place(S(r, B), S(r, A).s + 20, S(r, A).lateral + 2.5); assert.equal(carAhead(r, r.byId[A]), null);
  place(S(r, B), S(r, A).s + 20, S(r, A).lateral, Math.PI); assert.equal(carAhead(r, r.byId[A]), null);
  place(S(r, B), S(r, A).s + 20, S(r, A).lateral); assert.equal(carAhead(r, r.byId[A]).id, B);
  r.byId[B].ghost = { since: 0, until: 1, max: 1 }; assert.equal(carAhead(r, r.byId[A]), null);
  // 앞차 요약이 없으면 2-2b 와 같은 판단 (팀 계수 유지)
  const v = sessionView(S(r, A));
  assert.deepEqual(aiDecide(track, DEFAULT_CAR, v, AI_BASIC, 0.97, null), aiDecide(track, DEFAULT_CAR, v, AI_BASIC, 0.97));
  assert.equal(typeof AI_BASIC.followSpace, 'number');
});

// ===== 7. 접촉 기록 (증강 연동 준비)
test('[2-3a] 접촉 기록: 시작·종료 구분, 상대 ID·시각·충격 방향(차 기준 앞·옆)·크기·횟수, 지속 접촉은 한 번으로 셈', () => {
  // 서로 4° 기울어 닿은 뒤 0.5초부터 바깥으로 조향해 떨어진다
  const apart = (dir) => (t) => (t > 30 ? { steer: 0.4 * dir, throttle: 0, brake: 0 } : coast());
  const r = scene((r) => { place(S(r, A), 400, -1.25, 0.04, 40); place(S(r, B), 400, 1.25, -0.04, 40); setDriver(r, A, scripted(A, apart(-1))); setDriver(r, B, scripted(B, apart(1))); });
  run(r, 120);
  const s0 = starts(r)[0];
  assert.ok(s0 && s0.a === A && s0.b === B && s0.tick > 0 && Math.abs(s0.time - s0.tick * DT) < 1e-12 && s0.impulse > 0);
  const la = r.byId[A].contact.last, lb = r.byId[B].contact.last;
  assert.equal(la.other, B); assert.equal(lb.other, A);
  assert.ok(la.lateral < 0 && lb.lateral > 0, `A 는 왼쪽으로, B 는 오른쪽으로 밀림 (${la.lateral}, ${lb.lateral})`);
  assert.ok(Math.abs(Math.hypot(la.dirX, la.dirY) - 1) < 1e-9);
  assert.equal(r.byId[A].contact.count, 1);
  const e = r.contact.log.find((x) => x.type === 'end');
  assert.ok(e && e.a === A && e.b === B && e.ticks >= 1 && e.peak >= s0.impulse, '떨어지면 종료 기록');
  assert.equal(r.byId[A].contact.active.length, 0);
  assert.equal(raceView(r).cars.find((c) => c.id === A).contacts, 1);
});

// ===== 8. 유지: 재현성·비접촉 물리 동일성·단독 주행
test('[2-3a] 재현성: 같은 입력이면 충돌이 많은 경기도 비트까지 같은 결과(차 상태·접촉 기록·순위)', () => {
  const make = () => {
    const r = createRace(track, { laps: 2 });
    const paces = racePaces({ round: 5, difficulty: 'hard' });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: paces[c.id] ?? 1 }));
    // 플레이어 자리는 앞차를 보지 않는 검사용 운전(일부러 들이받음)
    const pilot = createAiDriver(PLAYER_ID, track);
    setDriver(r, PLAYER_ID, { type: 'test', carId: PLAYER_ID, peek: (v) => pilot.peek({ ...v, lead: null }), commit: () => pilot.commit(), release() {} });
    while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 3) stepRace(r);
    return JSON.stringify({ cars: r.cars.map((c) => [c.session.car, c.session.dist, c.session.lap, c.contact]), log: r.contact.log, order: r.finishOrder, st: raceStandings(r) });
  };
  const a = make();
  assert.ok(JSON.parse(a).log.filter((e) => e.type === 'start').length > 0, '충돌이 있는 경기');
  assert.equal(make(), a);
});

test('[2-3a] 비접촉 차량 물리 동일성: 충돌을 켠 경기에서 다른 차와 닿지 않은 차는 같은 출발 칸 단독 세션과 비트까지 같다', () => {
  const decide = createTestDriver(track, DEFAULT_CAR);
  // 다른 7대는 긴 직선(122~856m)의 왼쪽 가장자리(옆 −6.5m, 아스팔트)에 세워 둔다 → 중앙을 달리는 플레이어와 닿지 않는다
  const r = createRace(track, { startLights: false });
  r.cars.forEach((c, k) => { if (!c.isPlayer) place(c.session, 200 + 100 * k, -6.5, 0, 0); });
  const me = r.byId[PLAYER_ID];
  setDriver(r, PLAYER_ID, scripted(PLAYER_ID, (t, st) => decide(me.session)));
  const solo1 = createSession(track, { carId: PLAYER_ID, start: gridSlotStart(track, 8) });
  for (let t = 1; t <= 2400; t++) {
    stepRace(r);
    stepSession(solo1, makeInputFrame({ carId: PLAYER_ID, tick: t, seq: t, ...decide(solo1) }));
  }
  assert.equal(r.contact.log.length, 0, '접촉 없음');
  for (const k of ['x', 'y', 'heading', 'vx', 'vy', 'steer']) assert.equal(me.session.car[k], solo1.car[k], k);
  assert.equal(me.session.dist, solo1.dist);
  assert.equal(me.session.lap, solo1.lap);
  assert.ok(me.session.started && me.session.dist > 1500, `달린 거리 ${me.session.dist}`);
});

test('[2-3a] 단독 주행 경로 유지: stepSession = moveSession + settleSession, 중간 상태(pending)는 계산 사이에 남지 않음', () => {
  const decide = createTestDriver(track, DEFAULT_CAR);
  const a = createSession(track), b = createSession(track);
  for (let t = 1; t <= 1200; t++) {
    stepSession(a, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...decide(a) }));
    if (moveSession(b, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...decide(b) }))) settleSession(b);
  }
  const strip = (s) => { const { track: _t, ...rest } = s; return JSON.stringify(rest); };
  assert.equal(strip(a), strip(b));
  assert.equal(a.pending, null);
});

// ===== 9. 봇 20경기
test('[2-3a] 봇 20경기(10랩): 전 차량 완주, 끼임(자동 복구) 0, 중복 랩 0, 완주 뒤 접촉 0 — 10경기는 플레이어 자리가 앞차를 무시하고 들이받는 검사용 운전', { timeout: 120000 }, () => {
  const rows = [];
  for (let g = 0; g < 20; g++) {
    const round = (g % 10) + 1, difficulty = ['easy', 'normal', 'hard'][g % 3];
    const ram = g >= 10;
    const paces = racePaces({ round, difficulty });
    const r = createRace(track, { seed: 1000 + g });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: paces[c.id] ?? 1 }));
    if (ram) {
      const pilot = createAiDriver(PLAYER_ID, track);
      setDriver(r, PLAYER_ID, { type: 'test', carId: PLAYER_ID, peek: (v) => pilot.peek({ ...v, lead: null }), commit: () => pilot.commit(), release() {} });
    }
    const finishedContacts = new Map();
    while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 12) {
      stepRace(r);
      for (const c of r.cars) if (c.finished && c.contact.active.length) finishedContacts.set(c.id, true);
      const o = anyOverlap(r);
      if (o) {
        // 한 계산 안에서 보정하고 남는 겹침은 1mm 아래여야 한다
        const [x, y] = o.split('-').map((id) => r.byId[id].session.car);
        const ax = overlapAxes({ x: x.x, y: x.y, fx: Math.cos(x.heading), fy: Math.sin(x.heading), rx: -Math.sin(x.heading), ry: Math.cos(x.heading) }, { x: y.x, y: y.y, fx: Math.cos(y.heading), fy: Math.sin(y.heading), rx: -Math.sin(y.heading), ry: Math.cos(y.heading) });
        assert.ok(Math.min(...ax.map((q) => q.depth)) < 0.001, `경기 ${g} ${r.tick} 겹침 ${o}`);
      }
    }
    assert.equal(r.finishOrder.length, 8, `경기 ${g} 전 차량 완주`);
    for (const c of r.cars) {
      assert.equal(c.session.recoveries, 0, `경기 ${g} ${c.id} 끼임(자동 복구)`);
      assert.equal(c.session.lapTimes.length, c.session.lap, `경기 ${g} ${c.id} 랩 기록`);
      assert.ok(c.session.lap >= 10 && c.session.lapTimes.slice(1).every((t) => t > 30), `경기 ${g} ${c.id} 중복 랩 없음`);
      assert.ok(Math.abs(c.session.lateral) <= c.session.halfWidth + track.grass, `경기 ${g} ${c.id} 벽 안`);
    }
    assert.equal(finishedContacts.size, 0, `경기 ${g} 완주 차 접촉`);
    rows.push(`${g}:${round}${difficulty[0]}${ram ? 'R' : ''}:${starts(r).length}`);
  }
  // 들이받는 경기에서는 실제로 충돌이 일어난다 (검사가 헛돌지 않음)
  assert.ok(rows.slice(10).some((x) => +x.split(':')[2] > 0), rows.join(' '));
  console.log(`  봇 20경기 (경기:전·난이도·R=들이받음:접촉 시작 수) ${rows.join(' ')}`);
});

// ===== 10. 파일 규칙
test('[2-3a] 파일 규칙: contact.js 는 sim 안 순수 계산, race-loop 불러오기 그대로, 게임 화면은 충돌을 끄지 않는다', () => {
  const src = read('js/sim/contact.js');
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.now|performance|window|document|requestAnimationFrame|THREE/);
  assert.doesNotMatch(src, /결승선 전|출발 대기/);
  assert.deepEqual([...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort(), ['./params.js', './session.js', './track.js']);
  assert.deepEqual([...read('js/sim/race-loop.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort(), ['./ai.js', './clock.js', './drivers.js', './race.js', './session.js']);
  for (const f of ['js/main.js', 'js/sim/race-loop.js', 'js/ui/view3d.js']) assert.doesNotMatch(read(f), /contacts:\s*false/, f);
  const L1 = createRaceLoop(track);
  assert.equal(L1.race.contacts, true);
  assert.match(read('js/sim/race.js'), /contacts = true/);
});
