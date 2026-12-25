// 2-3a 차량 간 충돌 검사 (사용자·Codex 확정 기획 2026-12-16, PROGRESS.md·docs/3D-MIGRATION.md 30절).
// 화면 없이 경기 계산(race.js·contact.js·session.js)만으로 판정·충격·겹침 보정·벽·진행 정합성·고스트·AI 앞차 감속·재현성을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS, wrapS as wrapAt } from '../js/sim/track.js';
import { DEFAULT_CAR, CAR_SIZE, DT, PUSH } from '../js/sim/params.js';
import { createSession, stepSession, moveSession, settleSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { forwardSpeed } from '../js/sim/car.js';
import { createRace, stepRace, setDriver, raceView, raceStandings, validProgress, goTickOf, gridSlotStart, PLAYER_ID } from '../js/sim/race.js';
import { createAiDriver, aiDecide, AI_BASIC } from '../js/sim/ai.js';
import { CONTACT, AHEAD, boxesOverlap, overlapAxes, carAhead } from '../js/sim/contact.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { racePaces } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const L = track.length;
const wrapS = (v) => wrapAt(track, v);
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
// 겹친 첫 쌍의 차량 ID 배열 [a, b] 또는 null (Codex v0.2.37 P3: 'car-1-car-2' 문자열을 '-'로 나누면 ID 가 깨진다)
const anyOverlap = (r) => { for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { const a = r.cars[i], b = r.cars[j]; if (a.finished || b.finished || a.ghost || b.ghost) continue; if (boxesOverlap(a.session.car, b.session.car)) return [a.id, b.id]; } return null; };
// 두 차의 남은 겹침 깊이(m, 분리축 중 최소)
const frame = (c) => ({ x: c.x, y: c.y, fx: Math.cos(c.heading), fy: Math.sin(c.heading), rx: -Math.sin(c.heading), ry: Math.cos(c.heading) });
const overlapDepth = (r, [ia, ib]) => Math.min(...overlapAxes(frame(r.byId[ia].session.car), frame(r.byId[ib].session.car)).map((q) => q.depth));
// 충돌 대상 차들 사이 가장 깊은 잔여 겹침(m, 없으면 0)
const maxResidual = (r) => { let m = 0; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { const a = r.cars[i], b = r.cars[j]; if (a.finished || b.finished || a.ghost || b.ghost) continue; if (boxesOverlap(a.session.car, b.session.car)) m = Math.max(m, overlapDepth(r, [a.id, b.id])); } return m; };
// 진행 상태를 '랩 lap, 진행 거리 sAt' 로 맞춘다 (결승선을 넘은 뒤, 검사 전용)
function setProgress(s, sAt, lap) {
  const cps = track.checkpoints;
  let k = 0;
  for (let i = 0; i < cps.length; i++) if (cps[i] <= sAt) k = i;
  Object.assign(s, { started: true, lap, lastCp: k, nextCp: (k + 1) % cps.length, anchorS: cps[k], anchorDist: lap * L + cps[k], dist: lap * L + sAt, lapStart: 0 });
}
// 같은 조작으로 혼자 달린 결과 (비교 기준)
function solo(sAt, lateral, dh, speed, fn, n) {
  const s = createSession(track, { carId: A });
  place(s, sAt, lateral, dh, speed);
  for (let t = 1; t <= n; t++) stepSession(s, makeInputFrame({ carId: A, tick: t, seq: t, ...fn(t) }));
  return s;
}

// 충돌 유도 운전 (검사 전용): 평소에는 기본 AI(앞차 감속 없이), 같은 방향 바로 앞차가 25m 안이면
// 그 차 뒷모서리(약 2초마다 왼쪽·오른쪽 번갈아)를 노리고 끝까지 가속한다 → 뒷부분 측면 충돌·스핀을 일부러 만든다
function rammer(r, id) {
  const pilot = createAiDriver(id, track);
  let q = 0;
  return {
    type: 'test', carId: id,
    peek(v) {
      const me = r.byId[id];
      const ahead = carAhead(r, me);
      const base = pilot.peek({ ...v, lead: null, traffic: null }); // 검사용: 앞차·주변 차를 보지 않음
      if (!ahead || ahead.space > 25) return base;
      const o = r.byId[ahead.id].session.car, c = me.session.car;
      const side = (q >> 7) & 1 ? 1 : -1;
      const tx = o.x - Math.cos(o.heading) * 1.8 - Math.sin(o.heading) * side * 1.1, ty = o.y - Math.sin(o.heading) * 1.8 + Math.cos(o.heading) * side * 1.1;
      const want = Math.atan2(ty - c.y, tx - c.x) - c.heading;
      const al = Math.atan2(Math.sin(want), Math.cos(want));
      return makeInputFrame({ carId: id, tick: v.tick, seq: base.seq, steer: Math.max(-1, Math.min(1, 3 * al)), throttle: 1, brake: 0 });
    },
    commit() { q += 1; pilot.commit(); },
    release() {},
  };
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
test('[2-3a] 가벼운 측면 접촉: 접촉 1회로 기록, 두 차 모두 계속 주행(속도 손실 1m/s 미만), 방향 변화는 거의 없음(2-3a-2: 1° 미만, 스핀 기록 없음)', () => {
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
  // 조향 0: 가벼운 접촉의 충돌 회전은 아주 작다 (2-3a-2 이전에는 0)
  const turn = Math.abs(heads[heads.length - 1][1][1] - heads[0][0][1]);
  assert.ok(turn < Math.PI / 180, `B 방향 변화 ${(turn * 180 / Math.PI).toFixed(3)}°`);
  assert.equal(r.byId[A].spin.count + r.byId[B].spin.count, 0, '스핀 기록 없음');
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
  // 2-3a-2: 회전이 생기면 승인 허용 오차(1mm) 안의 잔여 겹침이 남을 수 있다 → 남은 깊이로 판정
  assert.ok(maxResidual(r) < CONTACT.tolerance, `잔여 겹침 ${maxResidual(r)}`);
  for (const c of r.cars) { assert.ok(Math.abs(c.session.lateral) <= LIMIT + 1e-6); assert.ok(Number.isFinite(c.session.car.x + c.session.car.y + c.session.car.vx + c.session.car.vy)); }
  assert.ok(starts(r).length <= 28 * 3, '접촉 기록이 매 계산 쌓이지 않는다');
});

// ===== 4. 경기 진행 정합성
test('[2-3a] 결승선 앞 충돌: 위치 보정으로 선 너머에 놓여도 랩·진행 거리를 얻지 않고, 충격으로 얻은 속도로 그만큼 더 달린 뒤 랩 1회만 얻는다', () => {
  const r = scene((r) => {
    place(S(r, A), L - 0.05 - 4.2, -2.4, 0.8, 20); place(S(r, B), L - 0.05, 0, 0, 0);
    for (const id of [A, B]) Object.assign(S(r, id), { started: true, nextCp: 0, lastCp: track.checkpoints.length - 1, lap: 1, lapStart: 0 });
    setDriver(r, A, scripted(A, coast)); setDriver(r, B, scripted(B, coast));
  });
  const b = S(r, B);
  const d0 = b.dist;
  stepRace(r);
  assert.equal(starts(r).length, 1);
  assert.equal(b.lap, 1, '보정만으로 랩 없음');
  assert.ok(b.dist <= d0, '정지 차는 보정으로 진행 거리를 얻지 않는다');
  assert.ok(Math.abs(b.dist + b.pushAhead - d0 - deltaS(track, L - 0.05, b.s)) < 1e-6, '보정 앞섬 = 밀린 거리');
  assert.ok(forwardSpeed(b.car) > 0, '충격으로 앞으로 움직이기 시작');
  let t = 0;
  while (b.lap === 1 && t < 120) { stepRace(r); t += 1; }
  assert.equal(b.lap, 2, '자기 주행으로 넘을 때 랩 (누락 없음)');
  assert.ok(deltaS(track, 0, b.s) - b.pushAhead > -1e-9, '진행 기준 위치가 선을 넘은 계산에 랩');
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

test('[2-3a] 진행 거리는 계산마다 한 구간: 진행 거리 + 보정 앞섬(pushAhead) 증가 = 중심선 이동, 진행 증가 ≤ 중심선 이동, 체크포인트 하나를 두 번 얻지 않음', () => {
  const r = scene((r) => { place(S(r, A), 420, 0, 0, 60); place(S(r, B), 428, 0.5, 0, 25); setDriver(r, A, scripted(A, full)); setDriver(r, B, scripted(B, coast)); });
  const cps = [];
  for (let t = 0; t < 200; t++) {
    const pre = { s: S(r, B).s, dist: S(r, B).dist, ahead: S(r, B).pushAhead, cp: S(r, B).lastCp };
    stepRace(r);
    const b = S(r, B);
    const move = deltaS(track, pre.s, b.s);
    assert.ok(Math.abs(b.dist + b.pushAhead - pre.dist - pre.ahead - move) < 1e-9, '진행 거리 + 보정 앞섬 = 중심선 이동');
    assert.ok(b.pushAhead >= 0 && b.dist - pre.dist <= move + pre.ahead + 1e-9);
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
  // 2-3b-1 후속(v0.2.46): 옆이 비면 서지 않고 미리 돌아 지나가므로, 멈춘 차 좌우 3m 에 차를 세워 옆을 막는다(이 검사는 '막혔을 때 부딪히지 않고 선다')
  const r = scene((r) => { place(S(r, A), 300, 0, 0, 60); place(S(r, B), 500, 0, 0, 0); place(S(r, Cc), 500, 3, 0, 0); place(S(r, 'car-4'), 500, -3, 0, 0); setDriver(r, A, createAiDriver(A, track)); });
  // 처음 멈출 때까지 (2-3b-1 보완부터 멈춘 차 뒤에서 1.5초 넘게 막히면 옆으로 천천히 돌아간다 — stage2-3b-1 검사)
  for (let t = 0; t < 600 && !(t > 60 && Math.hypot(S(r, A).car.vx, S(r, A).car.vy) < 0.5); t++) stepRace(r);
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
    // 플레이어 자리는 앞차·주변 차를 보지 않는 검사용 운전(일부러 들이받음, 2-3b-1 부터 주변 차 요약 traffic 도 뺀다)
    const pilot = createAiDriver(PLAYER_ID, track);
    setDriver(r, PLAYER_ID, { type: 'test', carId: PLAYER_ID, peek: (v) => pilot.peek({ ...v, lead: null, traffic: null }), commit: () => pilot.commit(), release() {} });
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
test('[2-3a] 봇 20경기(10랩): 전 차량 완주, AI 끼임(자동 복구) 0, 중복 랩 0, 완주 뒤 접촉 0 — 10경기는 플레이어 자리와 6·7번 칸 차가 앞차 뒷모서리를 노려 들이받는 충돌 유도 운전(2-3a-2 스핀 포함)', { timeout: 180000 }, () => {
  const rows = [];
  for (let g = 0; g < 20; g++) {
    const round = (g % 10) + 1, difficulty = ['easy', 'normal', 'hard'][g % 3];
    const ram = g >= 10;
    const paces = racePaces({ round, difficulty });
    const r = createRace(track, { seed: 1000 + g });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: paces[c.id] ?? 1 }));
    // 충돌 유도 운전: 플레이어 자리(car-0, 맨 뒤 8번 칸)와 6·7번 칸 차 세 대 → 앞차가 많아 접촉이 자주 난다
    const rams = ram ? [PLAYER_ID, r.cars[5].id, r.cars[6].id] : [];
    for (const id of rams) setDriver(r, id, rammer(r, id));
    const finishedContacts = new Map();
    let residualChecks = 0;
    while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 12) {
      stepRace(r);
      for (const c of r.cars) if (c.finished && c.contact.active.length) finishedContacts.set(c.id, true);
      const o = anyOverlap(r);
      if (o) {
        // 한 계산 안에서 보정하고 남는 겹침은 1mm 아래여야 한다
        residualChecks += 1;
        assert.ok(overlapDepth(r, o) < 0.001, `경기 ${g} ${r.tick} 겹침 ${o.join(' · ')}`);
      }
    }
    assert.equal(r.finishOrder.length, 8, `경기 ${g} 전 차량 완주`);
    for (const c of r.cars) {
      // AI 는 스핀해도 스스로 회복해야 한다(끼임 0). 들이받는 검사용 운전(플레이어 자리)의 자동 복구는 세어 기록만 한다
      if (!rams.includes(c.id)) assert.equal(c.session.recoveries, 0, `경기 ${g} ${c.id} 끼임(자동 복구)`);
      assert.equal(c.session.lapTimes.length, c.session.lap, `경기 ${g} ${c.id} 랩 기록`);
      assert.ok(c.session.lap === 10 && c.session.lapTimes.length === 10 && c.session.lapTimes.slice(1).every((t) => t > 30), `경기 ${g} ${c.id} 중복 랩 없음`);
      assert.ok(Math.abs(c.session.lateral) <= c.session.halfWidth + track.grass, `경기 ${g} ${c.id} 벽 안`);
    }
    assert.equal(finishedContacts.size, 0, `경기 ${g} 완주 차 접촉`);
    const spins = r.contact.log.filter((e) => e.type === 'spin').length, ends = r.contact.log.filter((e) => e.type === 'spin-end').length;
    assert.equal(ends + r.cars.filter((c) => c.spin.active).length, spins, `경기 ${g} 스핀 시작·끝 짝`);
    if (!ram) assert.equal(spins, 0, `경기 ${g} 일반 경기 스핀 없음`);
    const recs = r.cars.reduce((m, c) => m + c.session.recoveries, 0);
    rows.push(`${g}:${round}${difficulty[0]}${ram ? 'R' : ''}:${starts(r).length}:${spins}:${recs}:${residualChecks}`);
  }
  // 들이받는 경기에서는 실제로 충돌이 일어난다 (검사가 헛돌지 않음)
  assert.ok(rows.slice(10).every((x) => +x.split(':')[2] > 0), rows.join(' '));
  assert.ok(rows.slice(10).some((x) => +x.split(':')[3] > 0), `충돌 유도 경기에서 스핀 발생 ${rows.join(' ')}`);
  console.log(`  봇 20경기 (경기:전·난이도·R=충돌 유도:접촉 시작 수:스핀 수:자동 복구 수(유도 운전만 허용):1mm 미만 잔여 겹침 검사 수) ${rows.join(' ')}`);
});

// ===== Codex v0.2.37 검토 수정 (P1 보정으로 진행·완주 획득, P2 반복 복구 고스트, P3 잔여 겹침 검사)
const P0 = PLAYER_ID; // car-0
const deg = (d) => (d * Math.PI) / 180;

test('[2-3a 보완 P1] Codex 재현 1: 결승선 0.05m 앞 정지 차가 옆 충돌의 위치 보정만으로 10랩을 완주하지 않는다. 충격 속도로 실제로 넘으면 정상 완주', () => {
  const cps = track.checkpoints, last = cps.length - 1;
  const build = (withB) => scene((r) => {
    place(S(r, P0), L - 0.05, -3, 0, 0);
    Object.assign(S(r, P0), { started: true, lap: 9, nextCp: 0, lastCp: last, anchorS: cps[last], dist: 10 * L - 0.05, anchorDist: 9 * L + cps[last], lapStart: 0 });
    if (withB) place(S(r, 'car-2'), L - 3.35, -6.5, deg(55), 50);
  });
  const r = build(true);
  assert.equal(boxesOverlap(S(r, P0).car, S(r, 'car-2').car), false, '처음에는 겹치지 않음');
  const prog0 = validProgress(r, r.byId[P0]);
  stepRace(r);
  const a = S(r, P0);
  assert.ok(starts(r).length >= 1, '실제로 충돌');
  assert.ok(deltaS(track, 0, a.s) > 0, `실제 위치는 보정으로 선 너머 (s=${a.s})`);
  assert.equal(a.lap, 9, '보정만으로 랩 없음');
  assert.ok(!r.finishOrder.includes(P0), '완주 등록 없음');
  assert.ok(validProgress(r, r.byId[P0]) <= prog0 + 1e-9, '순위 진행 거리 증가 없음');
  // B 가 없으면 그대로 9랩 (Codex 대조)
  const r0 = build(false);
  stepRace(r0);
  assert.equal(S(r0, P0).lap, 9);
  // 다음 진짜 통과는 누락하지 않는다: 충격으로 얻은 속도로 그만큼 더 달리면 완주
  let t = 0;
  while (!r.byId[P0].finished && t < 600) { stepRace(r); t += 1; }
  assert.ok(r.byId[P0].finished, '실제 주행으로 넘으면 완주');
  assert.equal(a.lap, 10);
  assert.equal(a.lapTimes.length, 1, '랩 기록 1회 (9랩은 검사에서 맞춘 값)');
});

test('[2-3a 보완 P1] Codex 재현 2: 직선 정지 차가 사선 충돌 보정만으로 앞으로 밀려도 진행 거리·순위를 얻지 않는다 (2위 유지)', () => {
  const C3 = 'car-3';
  const r = scene((r) => {
    place(S(r, P0), 500, 0, 0, 0); setProgress(S(r, P0), 500, 1);
    place(S(r, 'car-2'), 496.7, -3.5, deg(50), 50); setProgress(S(r, 'car-2'), 496.7, 1);
    place(S(r, C3), 500.1, 4, 0, 0); setProgress(S(r, C3), 500.1, 1);
  });
  const rank = () => raceStandings(r).map((x) => x.id);
  assert.ok(rank().indexOf(C3) < rank().indexOf(P0), '처음: C 가 A 앞');
  const a = S(r, P0), s0 = a.s, d0 = a.dist, prog0 = validProgress(r, r.byId[P0]);
  stepRace(r);
  assert.ok(starts(r).length >= 1, '실제로 충돌');
  const pushed = deltaS(track, s0, a.s);
  assert.ok(pushed > 0.1, `보정으로 실제 위치는 앞으로 ${pushed.toFixed(3)}m`);
  assert.ok(a.dist <= d0, `진행 거리 증가 없음 (${a.dist - d0})`);
  assert.ok(Math.abs(a.pushAhead - pushed) < 1e-6, '밀린 거리는 보정 앞섬으로 따로 기록');
  assert.ok(validProgress(r, r.byId[P0]) <= prog0 + 1e-9);
  assert.ok(rank().indexOf(C3) < rank().indexOf(P0), 'A 가 보정만으로 C 를 앞지르지 않음');
});

test('[2-3a 보완 P1] 결승선·체크포인트 인접 다각도 충돌: 보정으로 랩·체크포인트를 얻지 않고, 그 뒤 실제 주행으로 넘을 때 하나씩 빠짐없이 얻는다', () => {
  const cps = track.checkpoints, n = cps.length;
  let cases = 0, pushedOver = 0;
  for (const k of [0, 3, 6]) { // 쓰지 않는 차가 서 있는 1300~1510m 는 피한다
    for (const side of [-1, 1]) {
      for (const ang of [25, 45, 70, 90]) {
        for (const gap of [0.02, 0.3]) {
          const cpS = cps[k], sA = wrapS(cpS - gap);
          let go = false;
          const r = scene((r) => {
            place(S(r, P0), sA, 0, 0, 0);
            const prev = (k - 1 + n) % n;
            Object.assign(S(r, P0), { started: true, lap: 2, lastCp: prev, nextCp: k, anchorS: cps[prev], anchorDist: 2 * L + cps[prev] - (k === 0 ? L : 0), dist: 2 * L + sA - (k === 0 ? L : 0), lapStart: 0 });
            // 옆에서 비스듬히 들어오는 차 (차 중심 기준 옆 2.6m + 각도만큼 뒤)
            place(S(r, 'car-2'), wrapS(sA - 1.6 - ang / 60), side * 2.9, -side * deg(ang), 30);
            setDriver(r, P0, scripted(P0, () => (go ? { steer: 0, throttle: 0.6, brake: 0 } : coast())));
          });
          const a = S(r, P0), lap0 = a.lap, cp0 = a.lastCp, d0 = a.dist;
          let hit = false;
          for (let t = 0; t < 20 && !hit; t++) { stepRace(r); hit = starts(r).length > 0; }
          if (!hit) continue;
          cases += 1;
          stepRace(r); // 접촉 계산이 이어질 수 있으므로 한 번 더
          if (deltaS(track, cpS, a.s) > 0) pushedOver += 1;
          // 정지 차(조작 없음)는 충격으로 얻은 속도만큼만 진행한다: 선을 넘었다면 진행 기준 위치도 넘었어야 한다
          if (a.lastCp !== cp0) assert.ok(deltaS(track, cpS, a.s) - a.pushAhead > -1e-9, `k${k} ${side} ${ang}° ${gap}: 진행 기준 위치가 선을 넘기 전에 체크포인트`);
          assert.ok(a.dist - d0 <= deltaS(track, sA, a.s) - a.pushAhead + 1e-9);
          // 이제 직접 달린다: 체크포인트를 순서대로 빠짐없이 얻는다
          go = true;
          const seen = [];
          for (let t = 0; t < 900; t++) { const c = a.lastCp; stepRace(r); if (a.lastCp !== c) seen.push(a.lastCp); if (seen.length >= 2) break; }
          if (seen.length) {
            // 처음 얻은 체크포인트(충돌 중 얻었으면 그 다음)가 k 또는 k+1 이고 그 뒤 하나씩 증가
            for (let i = 1; i < seen.length; i++) assert.equal(seen[i], (seen[i - 1] + 1) % n, `k${k}: 체크포인트 건너뜀 ${seen}`);
            assert.ok([k, (k + 1) % n].includes(seen[0]), `k${k} ${side} ${ang}° ${gap}: 첫 체크포인트 ${seen[0]}`);
          }
          assert.ok(a.lastCp !== cp0 || seen.length > 0, `k${k} ${side} ${ang}° ${gap}: s=${a.s} lat=${a.lateral} v=${forwardSpeed(a.car)} rec=${a.recoveries} ahead=${a.pushAhead} cp=${a.lastCp}`);
          if (k === 0) assert.equal(a.lap, lap0 + 1, `k0 ${side} ${ang}° ${gap}: 랩 1회`);
          else assert.equal(a.lap, lap0);
          assert.equal(a.lapTimes.length, k === 0 ? 1 : 0);
        }
      }
    }
  }
  assert.ok(cases >= 30, `충돌 장면 ${cases}개`);
  assert.ok(pushedOver >= 1, `보정으로 실제 위치가 선을 넘은 장면 ${pushedOver}개 (검사가 헛돌지 않음)`);
});

test('[2-3a 보완 P1] 정상 결승선 통과는 그대로: 접촉 없는 차는 보정 앞섬 0, 랩 시각 = 단독 주행과 비트까지 같음', () => {
  const r = scene((r) => { place(S(r, P0), L - 30, 0, 0, 40); setProgress(S(r, P0), L - 30, 1); setDriver(r, P0, scripted(P0, full)); });
  const ref = createSession(track, { carId: P0 });
  place(ref, L - 30, 0, 0, 40); setProgress(ref, L - 30, 1);
  for (let t = 1; t <= 120; t++) { stepRace(r); stepSession(ref, makeInputFrame({ carId: P0, tick: t, seq: t, ...full() })); }
  const a = S(r, P0);
  assert.equal(starts(r).length, 0);
  assert.equal(a.pushAhead, 0);
  assert.equal(a.lap, 2);
  assert.deepEqual([a.lapStart, a.dist, a.s, a.car.x, a.car.y], [ref.lapStart, ref.dist, ref.s, ref.car.x, ref.car.y]);
});

test('[2-3a 보완 P2] Codex 재현: 고스트 중 수동 복구를 1초마다 12초 동안 눌러도 고스트는 최대 5초를 넘지 않고 끝난다(종료 기록 있음)', () => {
  const r = createRace(track, { startLights: false });
  setDriver(r, P0, scripted(P0, (tick) => ({ steer: 0, throttle: 0, brake: 0, recover: tick % 60 === 1 ? 1 : 0 })));
  let longest = 0, since = null;
  for (let t = 0; t < 720; t++) {
    stepRace(r);
    const g = r.byId[P0].ghost;
    if (g) { assert.ok(g.max - g.since === 300, '최대 시간은 처음 고스트 기준'); since = g.since; longest = Math.max(longest, r.tick - since); }
  }
  const log = r.contact.log.filter((e) => e.a === P0);
  const ghosts = log.filter((e) => e.type === 'ghost'), ends = log.filter((e) => e.type === 'ghost-end');
  assert.ok(ghosts.length >= 2 && ends.length >= 1, `고스트 ${ghosts.length}회, 종료 ${ends.length}회`);
  assert.ok(longest <= 300, `가장 긴 고스트 ${longest}틱`);
  assert.ok(S(r, P0).recoveries < 12, `고스트 중 요청은 버림 (복구 ${S(r, P0).recoveries}회)`);
  // 고스트가 아닐 때의 요청은 그대로 실행된다
  assert.ok(S(r, P0).recoveries >= 2);
});

test('[2-3a 보완 P2] 고스트 중 자동 복구: 복구 뒤 1.5초는 보장하고 최대 시간은 늘리지 않는다 (처음 5초를 넘긴 만큼만 = 마지막 복구 + 1.5초에 종료), 종료 뒤 천천히 분리', () => {
  const r = scene((r) => { place(S(r, A), 417, 0, 0, 0); place(S(r, B), 417, 0, 0, 0); });
  const a = r.byId[A], b = r.byId[B];
  a.session.recoveries += 1; stepRace(r);
  const g0 = { ...a.ghost };
  run(r, 260); // 막힘 자동 복구를 흉내 (처음 고스트 + 4.35초)
  a.session.recoveries += 1; stepRace(r);
  const recTick = r.tick;
  assert.equal(a.ghost.max, g0.max, '최대 시간 그대로');
  assert.equal(a.ghost.until, recTick + 90);
  while (a.ghost && r.tick < recTick + 200) stepRace(r);
  assert.equal(r.tick, recTick + 90, `계속 겹쳐 있어도 마지막 복구 + 1.5초에 종료 (처음 최대 ${g0.max})`);
  assert.ok(r.tick > g0.max);
  assert.deepEqual(r.contact.log.filter((e) => e.type === 'ghost-end').map((e) => e.overlapped), [[B]]);
  const p0 = [a.session.car.x, b.session.car.x];
  stepRace(r);
  assert.ok(Math.abs(a.session.car.x - p0[0]) <= CONTACT.softPush + 1e-9 && Math.abs(b.session.car.x - p0[1]) <= CONTACT.softPush + 1e-9, '점진적 분리');
  assert.ok(starts(r).every((e) => e.impulse === 0));
});

test('[2-3a 보완 P3] 잔여 겹침 검사: 하이픈이 든 차량 ID(car-1·car-2)를 그대로 돌려주고 허용 오차 판정이 실제로 깊이를 잰다', () => {
  const r = scene((r) => { place(S(r, 'car-1'), 400, 0, 0, 0); place(S(r, 'car-2'), 400 + 4.9 - 0.0005, 0, 0, 0); });
  const o = anyOverlap(r);
  assert.deepEqual(o, ['car-1', 'car-2']);
  const d = overlapDepth(r, o);
  assert.ok(d > 0.0004 && d < 0.0006, `깊이 ${d}`);
  assert.ok(d < 0.001, '1mm 허용 오차 안');
  place(S(r, 'car-2'), 400 + 4.9 - 0.01, 0, 0, 0);
  assert.ok(overlapDepth(r, anyOverlap(r)) > 0.001, '1cm 겹침은 허용 오차 밖으로 판정');
});

// ===== Codex v0.2.38 검토 수정 (P2: 보정 앞섬이 정상 통과 뒤에도 남아 완주 순서를 바꿈)
test('[2-3a 보완 P2-2] Codex 접전 재현: 보정 앞섬 0.257828m 인 A(선 0.45m 전)와 B(선 0.55m 전), 60m/s 나란히 → 실제로 먼저 넘은 A 가 먼저 완주', () => {
  const cps = track.checkpoints, last = cps.length - 1;
  const r = scene((r) => {
    for (const [id, gap, lat, ahead] of [[P0, 0.45, -1.5, 0.257828], ['car-2', 0.55, 1.5, 0]]) {
      place(S(r, id), L - gap, lat, 0, 60);
      Object.assign(S(r, id), { started: true, lap: 9, nextCp: 0, lastCp: last, anchorS: cps[last], anchorDist: 9 * L + cps[last], dist: 10 * L - gap - ahead, pushAhead: ahead, lapStart: 0 });
    }
  });
  run(r, 3);
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.deepEqual(r.finishOrder.slice(0, 2), [P0, 'car-2']);
  assert.ok(r.byId[P0].finishTime < r.byId['car-2'].finishTime);
  assert.equal(S(r, P0).pushAhead, 0, '정상 통과로 해제');
});

test('[2-3a 보완 P2-2] Codex 재현: 충돌로 생긴 보정 앞섬(+0.2578m)은 실제 주행으로 조금씩 갚고, 다음 체크포인트를 실제로 넘으면 0 — 랩·완주까지 남지 않음', () => {
  const C3 = 'car-3';
  let go = false;
  const r = scene((r) => {
    place(S(r, P0), 500, 0, 0, 0); setProgress(S(r, P0), 500, 1);
    place(S(r, 'car-2'), 496.7, -3.5, deg(50), 50); setProgress(S(r, 'car-2'), 496.7, 1);
    place(S(r, C3), 500.1, 4, 0, 0); setProgress(S(r, C3), 500.1, 1);
    setDriver(r, P0, scripted(P0, () => (go ? { steer: 0, throttle: 0.4, brake: 0 } : coast())));
  }, { laps: 2 });
  stepRace(r);
  const a = S(r, P0);
  const a0 = a.pushAhead;
  assert.ok(Math.abs(a0 - 0.257828) < 1e-3, `Codex 보정량 ${a0}`);
  // 그 뒤 A 는 기본 AI 로 끝까지 달린다. 다른 차는 경기에서 뺀다(완주 처리 = 충돌·앞차 대상 아님)
  for (const c of r.cars) if (c.id !== P0) c.finished = true;
  setDriver(r, P0, createAiDriver(P0, track));
  void go;
  let prev = { a: a.pushAhead, s: a.s, prog: validProgress(r, r.byId[P0]), cp: a.lastCp }, clearedAt = null, released = 0;
  for (let t = 0; t < 60 * 60 && !r.byId[P0].finished; t++) {
    stepRace(r);
    const prog = validProgress(r, r.byId[P0]), move = deltaS(track, prev.s, a.s);
    const contact = r.byId[P0].contact.active.length > 0;
    if (!contact) {
      assert.ok(a.pushAhead <= prev.a + 1e-12, '접촉 없이 보정 앞섬이 늘지 않음');
      // 진행 증가 = 실제 이동 + 갚은 만큼 (갚은 양은 남은 값 이하, 평소에는 이동의 10%)
      const gain = prog - prev.prog - move;
      if (a.lastCp === prev.cp) assert.ok(gain >= -1e-9 && gain <= PUSH.release * Math.max(0, move) + 1e-9, `t${t} 갚기 ${gain}`);
      else assert.ok(gain >= -1e-9 && gain <= prev.a + 1e-9, `t${t} 통과 해제 ${gain} ≤ ${prev.a}`);
      released += Math.max(0, gain);
    }
    if (a.pushAhead === 0 && clearedAt === null) clearedAt = t;
    prev = { a: a.pushAhead, s: a.s, prog, cp: a.lastCp };
  }
  assert.ok(clearedAt !== null && clearedAt < 120, `실제 주행 ${clearedAt}계산 안에 해제`);
  assert.ok(released > 0 && released <= a0 + 1e-9, `해제된 진행 ${released} ≤ 보정 앞섬 ${a0} (접촉 중 계산은 뒤로 밀린 보정과 섞여 따로 세지 않음)`);
  assert.ok(r.byId[P0].finished, '완주');
  assert.equal(a.pushAhead, 0);
});

test('[2-3a 보완 P2-2] 보정 앞섬 해제가 실제 위치보다 앞선 진행을 만들지 않는다: 진행 기준 위치 ≤ 실제 위치, 체크포인트 직전 해제 시 순위 = 실제 위치 순서', () => {
  const cps = track.checkpoints, k = 4, cpS = cps[k];
  const r = scene((r) => {
    // A: 실제 위치는 B 보다 0.1m 앞이지만 보정 앞섬 0.258m 때문에 진행은 B 뒤. 체크포인트 0.3m 전, 30m/s
    for (const [id, sAt, lat, ahead] of [[P0, cpS - 0.3, -1.5, 0.258], ['car-2', cpS - 0.4, 1.5, 0]]) {
      place(S(r, id), sAt, lat, 0, 30); setProgress(S(r, id), sAt - ahead, 2);
      S(r, id).pushAhead = ahead;
    }
  });
  const rank = () => raceStandings(r).map((x) => x.id);
  assert.ok(rank().indexOf('car-2') < rank().indexOf(P0), '해제 전: 진행은 B 가 앞');
  stepRace(r);
  const a = S(r, P0), b = S(r, 'car-2');
  assert.equal(a.lastCp, k); assert.equal(b.lastCp, k);
  assert.equal(a.pushAhead, 0);
  // 해제 뒤 진행 차이 = 실제 위치 차이 (부당한 추가 거리 없음)
  const dProg = validProgress(r, r.byId[P0]) - validProgress(r, r.byId['car-2']);
  assert.ok(Math.abs(dProg - deltaS(track, b.s, a.s)) < 1e-9, `진행 차 ${dProg} = 실제 차 ${deltaS(track, b.s, a.s)}`);
  assert.ok(rank().indexOf(P0) < rank().indexOf('car-2'), '해제 뒤 순위 = 실제 위치 순서');
});

test('[2-3a 보완 P2-2] 결승선 너머로 밀린 뒤 후진·복구: 후진으로 랩 없음, 다시 전진해 실제로 넘을 때 랩 1회, 복구하면 보정 앞섬 0', () => {
  const cps = track.checkpoints, last = cps.length - 1;
  let mode = 'coast';
  const r = scene((r) => {
    place(S(r, P0), L - 0.05, -3, 0, 0);
    Object.assign(S(r, P0), { started: true, lap: 3, nextCp: 0, lastCp: last, anchorS: cps[last], dist: 4 * L - 0.05, anchorDist: 3 * L + cps[last], lapStart: 0 });
    place(S(r, 'car-2'), L - 3.35, -6.5, deg(55), 50);
    setDriver(r, P0, scripted(P0, () => (mode === 'back' ? { steer: 0, throttle: 0, brake: 1 } : mode === 'go' ? { steer: 0, throttle: 0.5, brake: 0 } : coast())));
  });
  stepRace(r);
  const a = S(r, P0);
  assert.ok(a.pushAhead > 0 && deltaS(track, 0, a.s) > 0, '보정으로 선 너머');
  // 충격으로 얻은 속도는 검사에서 지운다(그 속도로 달려 넘는 것은 정상 통과라서): 제자리에서 후진만 본다
  // B 도 경기에서 뺀다(계속 밀면 그 충격 속도로 넘는 것도 정상 통과)
  a.car.vx = 0; a.car.vy = 0; a.car.yaw = 0; // 2-3a-2 충돌 회전도 지운다(이 검사는 진행 판정만 본다)
  r.byId['car-2'].finished = true;
  mode = 'back';
  for (let t = 0; t < 240; t++) stepRace(r);
  assert.equal(a.lap, 3, '후진·정지로 랩 없음');
  assert.ok(deltaS(track, a.s, 0) > 0, '선 뒤로 후진');
  mode = 'go';
  let t = 0;
  while (a.lap === 3 && t < 600) { stepRace(r); t += 1; }
  assert.equal(a.lap, 4, '실제로 넘을 때 랩');
  run(r, 120);
  assert.equal(a.lap, 4, '한 번만');
  a.pushAhead = 0.5; // 복구는 보정 앞섬을 지운다
  setDriver(r, P0, scripted(P0, (tick) => ({ steer: 0, throttle: 0, brake: 0, recover: 1 })));
  stepRace(r);
  assert.equal(a.pushAhead, 0);
});

// ===== 10. 파일 규칙
test('[2-3a] 파일 규칙: contact.js 는 sim 안 순수 계산, race-loop 불러오기 그대로, 게임 화면은 충돌을 끄지 않는다', () => {
  const src = read('js/sim/contact.js');
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.now|performance|window|document|requestAnimationFrame|THREE/);
  assert.doesNotMatch(src, /결승선 전|출발 대기/);
  assert.deepEqual([...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort(), ['./params.js', './session.js', './track.js']);
  assert.deepEqual([...new Set([...read('js/sim/race-loop.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]))].sort(), ['./ai.js', './augment.js', './clock.js', './drivers.js', './lap-checkpoint.js', './opponent-augments.js', './race-format.js', './race-selection.js', './race.js', './session.js', './start-reaction.js', './tap-latch.js'] /* 순수 사람·AI 선택, v0.2.47 짧은 조향 탭 보존, 출발 반응·랩 이어하기(순수 검사는 stage2-2c) */);
  for (const f of ['js/main.js', 'js/sim/race-loop.js', 'js/ui/view3d.js']) assert.doesNotMatch(read(f), /contacts:\s*false/, f);
  const L1 = createRaceLoop(track);
  assert.equal(L1.race.contacts, true);
  assert.match(read('js/sim/race.js'), /contacts = true/);
});

// ── Codex v0.2.39 P1: 연속 충돌로 뒤로 밀려 최종 위치가 선 앞인데 완주 처리 ──
// A = car-0(9랩, 다음 체크포인트 = 결승선), B = car-2(결승선 4.8m 너머 정지), C = car-3(옆 뒤에서 비스듬히). 모두 조작 없음.
function finishScene(sA, vA, a0, withC) {
  const cps = track.checkpoints, last = cps.length - 1;
  return scene((r) => {
    const a = S(r, P0);
    place(a, sA, 0, 0, vA);
    Object.assign(a, { started: true, lap: 9, lastCp: last, nextCp: 0, anchorS: cps[last], anchorDist: 9 * L + cps[last], dist: 10 * L - (L - sA) - a0, lapStart: 0, pushAhead: a0 });
    place(S(r, 'car-2'), 4.8, 0, 0, 0);
    if (withC) place(S(r, 'car-3'), L - 3.75, -3.55, 0.96, 50);
  });
}
const beforeLine = (a) => -deltaS(track, 0, a.s); // 결승선까지 남은 거리(m, 선 앞이면 +)

test('[2-3a 보완 v0.2.39 P1] Codex 재현 1: 연속 충돌로 앞뒤로 밀려 2틱 뒤 결승선 0.145m 앞이면 완주가 아니다. 그 뒤 실제로 넘으면 랩 1회', () => {
  assert.equal(track.checkpoints.length - 1, 15, 'lastCp 15 (Codex 조건)');
  const r = finishScene(L - 0.65, 30, 0, true), a = S(r, P0);
  stepRace(r);
  assert.ok(Math.abs(beforeLine(a) - 0.10548) < 1e-4, `1틱: 선 ${beforeLine(a)}m 앞 (Codex 0.10548)`);
  assert.ok(Math.abs(a.pushAhead - 0.04483) < 1e-4, `1틱: 보정 앞섬 ${a.pushAhead} (Codex 약 0.04483)`);
  assert.equal(a.lap, 9);
  stepRace(r);
  assert.ok(Math.abs(beforeLine(a) - 0.14538) < 1e-4, `2틱: 선 ${beforeLine(a)}m 앞 (Codex 0.14538)`);
  assert.equal(a.lap, 9, '최종 위치가 선 앞이면 랩 없음');
  assert.equal(a.lastCp, 15);
  assert.ok(!r.finishOrder.includes(P0), '완주 등록 없음');
  assert.ok(a.dist <= 10 * L - beforeLine(a) + 1e-9, '진행 거리가 결승선을 넘지 않음');
  // 실제로 다시 선을 넘으면 중복·누락 없이 한 번
  setDriver(r, P0, scripted(P0, () => ({ steer: 0, throttle: 0.5, brake: 0 })));
  let t = 0, laps = 0;
  while (t < 600 && !r.byId[P0].finished) { const l = a.lap; stepRace(r); if (a.lap !== l) laps += 1; t += 1; }
  assert.ok(r.byId[P0].finished, `실제 주행으로 넘으면 완주 (선 ${beforeLine(a)}m, 랩 ${a.lap})`);
  assert.equal(laps, 1);
  assert.equal(a.lap, 10);
  assert.deepEqual(r.finishOrder.filter((id) => id === P0), [P0], '완주 등록 1회');
  assert.equal(a.lapTimes.length, 1);
  assert.ok(deltaS(track, 0, a.s) >= -1e-9, '완주 시점 실제 위치는 선 너머');
});

test('[2-3a 보완 v0.2.39 P1] Codex 재현 2: 결승선 0.2m 앞 30m/s 로 정지 차에 추돌, 최종 위치 0.105935m 앞 — 기존 보정 앞섬 0·0.001·0.25m 모두 같은 판정(미완주)', () => {
  const out = [];
  for (const a0 of [0, 0.001, 0.01, 0.1, 0.25]) {
    const r = finishScene(L - 0.2, 30, a0, false), a = S(r, P0);
    stepRace(r);
    assert.ok(starts(r).length >= 1, '실제로 충돌');
    assert.ok(Math.abs(beforeLine(a) - 0.105935) < 1e-5, `a0=${a0}: 선 ${beforeLine(a)}m 앞 (Codex 0.105935)`);
    out.push({ a0, lap: a.lap, cp: a.lastCp, fin: r.finishOrder.includes(P0), s: a.s });
  }
  for (const o of out) {
    assert.equal(o.lap, 9, `a0=${o.a0}: 랩 없음`);
    assert.equal(o.cp, 15, `a0=${o.a0}: 체크포인트 없음`);
    assert.equal(o.fin, false, `a0=${o.a0}: 완주 없음`);
    assert.equal(o.s, out[0].s, '보정 앞섬은 위치에 영향 없음');
  }
});

test('[2-3a 보완 v0.2.39 P1] 보정 앞섬 유무 일관성: 결승선·체크포인트 앞 여러 거리·속도에서 정지 차 추돌 — 기존 보정 앞섬(0~0.3m)과 관계없이 통과 판정 = 최종 위치가 선 너머인가', () => {
  const cps = track.checkpoints, n = cps.length;
  let cases = 0, crossed = 0, held = 0;
  for (const k of [0, 3]) {
    const cpS = cps[k], prev = (k - 1 + n) % n;
    for (const gap of [0.05, 0.2, 0.4, 0.8]) {
      for (const v of [10, 30, 60]) {
        const res = [];
        for (const a0 of [0, 0.001, 0.05, 0.3]) {
          const sA = wrapS(cpS - gap);
          const r = scene((r) => {
            const a = S(r, P0);
            place(a, sA, 0, 0, v);
            Object.assign(a, { started: true, lap: 2, lastCp: prev, nextCp: k, anchorS: cps[prev], anchorDist: 2 * L + cps[prev] - (k === 0 ? L : 0), dist: 2 * L + sA - (k === 0 ? L : 0) - a0, lapStart: 0, pushAhead: a0 });
            place(S(r, 'car-2'), wrapS(sA + 4.95), 0, 0, 0); // A 바로 앞 0.05m 간격에 정지 (Codex 재현 2 와 같은 배치)
          });
          const a = S(r, P0);
          stepRace(r);
          res.push({ a0, hit: starts(r).length > 0, cp: a.lastCp, over: deltaS(track, cpS, a.s) >= 0, s: a.s });
        }
        for (const o of res) {
          assert.equal(o.s, res[0].s, '같은 위치');
          assert.equal(o.cp, res[0].cp, `k${k} gap ${gap} v${v}: 보정 앞섬 ${o.a0} 판정이 0 일 때와 다름`);
          if (!o.over) assert.equal(o.cp, prev, `k${k} gap ${gap} v${v} a0 ${o.a0}: 최종 위치가 선 앞인데 체크포인트`);
        }
        cases += 1;
        if (res[0].hit && res[0].cp === k) crossed += 1;
        if (res[0].hit && res[0].cp === prev) held += 1;
      }
    }
  }
  assert.equal(cases, 24);
  assert.ok(held >= 1, `추돌로 선 앞에 남은 장면 ${held}개 (검사가 헛돌지 않음)`);
  assert.ok(crossed + held >= 1);
});
