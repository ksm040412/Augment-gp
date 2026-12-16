// 2-3a-2 충돌 스핀·자세 회복 검사 (사용자·Codex 승인 2026-12-16, PROGRESS.md·docs/3D-MIGRATION.md 31절).
// 화면 없이 경기 계산만으로: 상황별 회전량·대칭·카운터 스티어·지속 접촉·다중 충돌·벽·복구·±π·AI 회복·기록을 본다.
// 측정 장면은 tools/spin-measure.mjs 의 scenario 를 그대로 쓴다 (A = car-1 맞는 차, B = car-2 치는 차).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { DEFAULT_CAR, DT } from '../js/sim/params.js';
import { createCar, stepCar } from '../js/sim/car.js';
import { createRace, stepRace, setDriver, raceView } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { CONTACT, contactPoint } from '../js/sim/contact.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { lerpPose } from '../js/render/3d/tcam.js';
import { scenario } from '../tools/spin-measure.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const D = Math.PI / 180;
const coast = () => ({ steer: 0, throttle: 0, brake: 0 });
const counter = (t, s) => ({ steer: s.yaw ? -Math.sign(s.yaw) : 0, throttle: 0, brake: 0 });
const same = (t, s) => ({ steer: s.yaw ? Math.sign(s.yaw) : 0, throttle: 0, brake: 0 });
const scripted = (id, fn) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick, state }) => makeInputFrame({ carId: id, tick, seq: q + 1, ...fn(tick, state) }), commit() { q += 1; }, release() {} }; };
function put(s, sAt, lateral, dh, v) {
  const p = poseAt(track, sAt), h = p.heading + dh;
  Object.assign(s.car, { x: p.x - Math.sin(p.heading) * lateral, y: p.y + Math.cos(p.heading) * lateral, heading: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v, steer: 0, yaw: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
function scene(setup, opts = {}) {
  const r = createRace(track, { startLights: false, ...opts });
  r.cars.forEach((c, k) => { put(c.session, 1300 + 30 * k, 0, 0, 0); setDriver(r, c.id, scripted(c.id, coast)); });
  setup(r);
  return r;
}
const S = (r, id) => r.byId[id].session;

// ===== 1. 상황별 반응 (체감 목표: 약 5~15° / 중 15~45° / 강 45~90° / 심각 90~180°, 40km/h 이하 억제)
test('[2-3a-2] 가벼운 측면·정중앙 후방 추돌·정중앙 정면충돌: 회전 거의 없음(1° 미만), 스핀 기록 없음. 감속·밀림은 그대로', () => {
  const light = scenario({ vA: 40, vB: 40, x: 0, dh: -2 * D });
  const rear = scenario({ vA: 30, vB: 60, mode: 'rear' });
  const head = scenario({ vA: 40, vB: 40, mode: 'head' });
  for (const [name, m] of [['측면', light], ['후방', rear], ['정면', head]]) {
    assert.ok(m.hit !== null, `${name} 충돌 발생`);
    assert.ok(m.turnDeg < 1, `${name} 방향 변화 ${m.turnDeg.toFixed(2)}°`);
    assert.equal(m.spins, 0, `${name} 스핀 없음`);
  }
  assert.ok(head.lossKmh > 100, `정면충돌은 강한 감속 ${head.lossKmh.toFixed(0)}km/h`);
});

test('[2-3a-2] 강도별 회전량 (뒷부분 측면, 180km/h 차를 5·10·20·35° 로): 약 5~15° · 중 15~45° · 강 45~90° · 심각 90~180°, 강할수록 속도 손실도 큼', () => {
  const bands = [[5, 5, 15], [10, 15, 45], [20, 45, 90], [35, 90, 180]];
  let prevLoss = -Infinity;
  for (const [dh, lo, hi] of bands) {
    const m = scenario({ vA: 50, vB: 55 + dh / 5, x: -1, dh: -dh * D });
    assert.ok(m.turnDeg >= lo && m.turnDeg <= hi, `${dh}°: 회전 ${m.turnDeg.toFixed(1)}° (목표 ${lo}~${hi})`);
    assert.ok(m.lossKmh > prevLoss - 5, `${dh}°: 속도 손실 ${m.lossKmh.toFixed(1)}km/h`);
    prevLoss = m.lossKmh;
  }
});

test('[2-3a-2] 접촉 위치: 같은 충격이면 뒷부분 측면이 앞 모서리보다 크게 돌고, 앞 모서리는 강한 충격도 제한적(45° 이하), 중앙 측면은 약한 충격에 거의 안 돎', () => {
  for (const dh of [10, 20]) {
    const front = scenario({ vA: 50, vB: 55 + dh / 5, x: 2, dh: -dh * D });
    const back = scenario({ vA: 50, vB: 55 + dh / 5, x: -1, dh: -dh * D });
    assert.ok(Math.abs(front.impulse - back.impulse) < 1e-9, '같은 충격 크기');
    assert.ok(back.turnDeg > front.turnDeg * 1.5, `${dh}°: 뒤 ${back.turnDeg.toFixed(1)}° > 앞 ${front.turnDeg.toFixed(1)}°`);
    assert.ok(front.turnDeg <= 45, `앞 모서리 ${front.turnDeg.toFixed(1)}°`);
  }
  assert.ok(scenario({ vA: 50, vB: 56, x: 0, dh: -5 * D }).turnDeg < 2);
});

test('[2-3a-2] 40km/h 이하 억제: 저속 뒷부분 측면 충돌은 회전 0, 같은 각도·같은 위치를 고속으로 치면 회전 발생', () => {
  const slow = scenario({ vA: 8, vB: 10, x: -1, dh: -30 * D });
  const fast = scenario({ vA: 40, vB: 50, x: -1, dh: -30 * D });
  assert.ok(slow.hit !== null);
  assert.equal(slow.peakYaw, 0, '저속 회전 없음');
  assert.ok(fast.turnDeg > 15, `고속 ${fast.turnDeg.toFixed(1)}°`);
});

test('[2-3a-2] 좌우 대칭: 왼쪽·오른쪽에서 같은 충돌은 회전 크기가 같고 방향이 반대 (처리 순서 치우침 없음)', () => {
  for (const [x, dh] of [[-1, 10], [-1, 20], [2, 20]]) {
    const l = scenario({ vA: 50, vB: 57, x, dh: -dh * D, ticks: 90 });
    const r = scenario({ vA: 50, vB: 57, x, dh: dh * D, ticks: 90 });
    assert.ok(Math.abs(l.turnDeg - r.turnDeg) < 1e-6, `${x}/${dh}: ${l.turnDeg} vs ${r.turnDeg}`);
    const sl = l.r.contact.log.find((e) => e.type === 'spin'), sr = r.r.contact.log.find((e) => e.type === 'spin');
    if (sl || sr) assert.ok(Math.sign(sl.yaw) === -Math.sign(sr.yaw) && Math.abs(Math.abs(sl.yaw) - Math.abs(sr.yaw)) < 1e-9);
  }
});

test('[2-3a-2] 고속 코너 강한 후방 측면: 조향 중(그립을 쓰는 중)인 차는 같은 충돌에 더 크게 돈다(최대 ×1.5), 최고속 부근 충돌도 각속도 상한 안', () => {
  const straight = scenario({ vA: 50, vB: 56, x: -1, dh: -10 * D, ticks: 1 });
  const corner = scenario({ vA: 50, vB: 56, x: -1, dh: -10 * D, ticks: 1, steer0: 0.8, steerA: () => ({ steer: 0.8, throttle: 0, brake: 0 }) });
  const yaw = (m) => Math.abs(m.r.byId['car-1'].session.car.yaw);
  assert.ok(yaw(corner) > yaw(straight) * 1.1, `조향 중 ${yaw(corner).toFixed(2)} > 직진 ${yaw(straight).toFixed(2)}`);
  const top = scenario({ vA: 82, vB: 83.3, x: -1, dh: -40 * D });
  assert.ok(top.peakYaw <= CONTACT.spinMax + 1e-12 && top.turnDeg <= 180 + 1e-9, `최고속 ${top.peakYaw.toFixed(2)}rad/s ${top.turnDeg.toFixed(0)}°`);
  for (const c of top.r.cars) assert.ok(Number.isFinite(c.session.car.x + c.session.car.heading + c.session.car.yaw));
});

// ===== 2. 카운터 스티어·자세 회복
test('[2-3a-2] 카운터 스티어: 같은 충돌에서 반대 조향은 회전·속도 손실을 줄이고, 같은 방향 조향은 늘린다. 조작은 스핀 중에도 그대로 들어간다', () => {
  for (const dh of [10, 20]) {
    const o = { vA: 50, vB: 56, x: -1, dh: -dh * D };
    const n = scenario({ ...o, steerA: coast }), c = scenario({ ...o, steerA: counter }), s = scenario({ ...o, steerA: same });
    assert.ok(c.turnDeg < n.turnDeg * 0.75, `${dh}°: 카운터 ${c.turnDeg.toFixed(1)} < 없음 ${n.turnDeg.toFixed(1)}`);
    assert.ok(s.turnDeg >= n.turnDeg, `${dh}°: 같은 방향 ${s.turnDeg.toFixed(1)} ≥ 없음`);
    assert.ok(c.spinTicks <= n.spinTicks, '카운터가 더 빨리 끝남');
    assert.ok(c.lossKmh < n.lossKmh, `${dh}°: 속도 손실 카운터 ${c.lossKmh.toFixed(1)} < 없음 ${n.lossKmh.toFixed(1)}`);
  }
  // 스핀 중에도 가속·제동이 그대로 먹는다 (조작 잠금 없음)
  const o = { vA: 50, vB: 56, x: -1, dh: -20 * D, ticks: 20 };
  const brake = scenario({ ...o, steerA: () => ({ steer: 0, throttle: 0, brake: 1 }) });
  const go = scenario({ ...o, steerA: () => ({ steer: 0, throttle: 1, brake: 0 }) });
  const v = (m) => Math.hypot(m.r.byId['car-1'].session.car.vx, m.r.byId['car-1'].session.car.vy);
  assert.ok(brake.r.byId['car-1'].session.car.yaw !== 0 && v(brake) < v(go) - 3, `스핀 중 제동 ${v(brake).toFixed(1)} < 가속 ${v(go).toFixed(1)}`);
});

test('[2-3a-2] 물리 단위: 충돌 회전은 그립으로 줄어 끝나고(정해진 각도로 바꾸지 않음), 잔디는 더 오래 돈다. 회전이 없으면 이전 계산과 같다', () => {
  const P = DEFAULT_CAR;
  const spin = (surface, steer = 0) => {
    const c = createCar({ x: 0, y: 0, heading: 0 }); c.vx = 30; c.yaw = 3;
    let n = 0, turn = 0;
    while (c.yaw && n < 600) { const h = c.heading; stepCar(c, { steer, throttle: 0, brake: 0 }, P, surface, DT); turn += c.heading - h; n += 1; }
    return { n, turn };
  };
  const asphalt = spin('asphalt'), grass = spin('grass');
  assert.ok(asphalt.n > 30 && asphalt.n < 60, `아스팔트 ${asphalt.n}계산`);       // 3 / 4 = 0.75초
  assert.ok(Math.abs(asphalt.turn - 9 / 8) < 0.06, `돈 각도 ${asphalt.turn.toFixed(3)} ≈ ω²/(2×4)`);
  assert.ok(grass.n > asphalt.n * 1.5, '잔디는 그립이 낮아 더 오래');
  // yaw 0 이면 같은 입력의 이전 계산과 비트까지 같다 (yaw 칸이 없는 차 객체와 비교)
  const a = createCar({ x: 1, y: 2, heading: 0.3 }), b = { x: 1, y: 2, heading: 0.3, vx: 0, vy: 0, steer: 0, reverseHold: 0 };
  for (let t = 0; t < 300; t++) { const inp = { steer: Math.sin(t / 20), throttle: t % 90 < 60 ? 1 : 0, brake: t % 90 >= 75 ? 1 : 0 }; stepCar(a, inp, P, 'asphalt', DT); stepCar(b, inp, P, 'asphalt', DT); }
  assert.deepEqual([a.x, a.y, a.heading, a.vx, a.vy, a.steer], [b.x, b.y, b.heading, b.vx, b.vy, b.steer]);
});

// ===== 3. 지속 접촉·다중 충돌·벽·복구
test('[2-3a-2] 지속 접촉·위치 보정은 회전을 쌓지 않는다: 같은 속도로 겹쳐 놓으면(충격 없음) 보정만 있고 회전 0, 5초 밀어붙이기도 회전 0', () => {
  const r = scene((r) => { put(S(r, 'car-1'), 400, 0, 0, 40); put(S(r, 'car-2'), 400, 1.5, 0.05, 40); }); // 옆으로 겹친 채 같은 속력
  stepRace(r);
  assert.ok(r.contact.log.some((e) => e.type === 'start'));
  for (const id of ['car-1', 'car-2']) assert.ok(Math.abs(S(r, id).car.yaw) < 0.05, `${id} 보정만으로 회전 없음 ${S(r, id).car.yaw}`);
  const p = scene((r) => {
    put(S(r, 'car-1'), 420, 0, 0, 40); put(S(r, 'car-2'), 415.05, 0.3, 0, 40);
    setDriver(r, 'car-2', scripted('car-2', () => ({ steer: 0, throttle: 1, brake: 0 })));
  });
  let maxYaw = 0;
  for (let t = 0; t < 300; t++) { stepRace(p); maxYaw = Math.max(maxYaw, Math.abs(S(p, 'car-1').car.yaw), Math.abs(S(p, 'car-2').car.yaw)); }
  assert.ok(maxYaw < 0.3, `밀어붙이기 최대 회전 ${maxYaw.toFixed(3)}rad/s`);
  assert.equal(p.byId['car-1'].spin.count, 0);
});

test('[2-3a-2] 다중·연쇄 충돌: 3대가 한꺼번에 부딪혀도 각속도는 상한(5rad/s) 안, 숫자 정상, 모든 회전은 끝나고 회복 기록이 남는다', () => {
  const r = scene((r) => {
    put(S(r, 'car-1'), 400, 0, 0, 50);
    put(S(r, 'car-2'), 398.2, 2.6, -35 * D, 62);
    put(S(r, 'car-3'), 398.2, -2.6, 35 * D, 62);
    put(S(r, 'car-4'), 394, 0, 0, 60);
  });
  let maxYaw = 0;
  for (let t = 0; t < 600; t++) { stepRace(r); for (const c of r.cars) { maxYaw = Math.max(maxYaw, Math.abs(c.session.car.yaw)); assert.ok(Number.isFinite(c.session.car.x + c.session.car.heading)); } }
  assert.ok(maxYaw <= CONTACT.spinMax + 1e-12, `최대 ${maxYaw}`);
  const spins = r.contact.log.filter((e) => e.type === 'spin'), ends = r.contact.log.filter((e) => e.type === 'spin-end');
  assert.ok(spins.length >= 1, `스핀 ${spins.length}회`);
  assert.equal(ends.length, spins.length, '모든 스핀이 끝남');
  assert.ok(r.cars.every((c) => c.session.car.yaw === 0 && !c.spin.active));
});

test('[2-3a-2] 벽 압박·복구: 벽 쪽으로 도는 차는 벽 밖으로 나가지 않고, 복구하면 회전 각속도·스핀 상태가 초기화된다', () => {
  const limit = 7.5 + track.grass - 1.0;
  const r = scene((r) => { put(S(r, 'car-1'), 400, 14.5, 0, 50); put(S(r, 'car-2'), 398, 11.6, 25 * D, 60); });
  for (let t = 0; t < 240; t++) { stepRace(r); for (const id of ['car-1', 'car-2']) assert.ok(Math.abs(S(r, id).lateral) <= limit + 1e-6, `${id} 벽 안`); }
  assert.ok(r.contact.log.some((e) => e.type === 'start'));
  // 스핀 중 복구
  const q = scene((r) => { put(S(r, 'car-1'), 400, 0, 0, 50); put(S(r, 'car-2'), 397, 3.0, -25 * D, 58); });
  let rec = false;
  setDriver(q, 'car-1', scripted('car-1', () => ({ steer: 0, throttle: 0, brake: 0, recover: rec ? 1 : 0 })));
  for (let t = 0; t < 10 && !q.byId['car-1'].spin.active; t++) stepRace(q);
  assert.ok(q.byId['car-1'].spin.active && S(q, 'car-1').car.yaw !== 0, '스핀 중');
  rec = true; stepRace(q); rec = false;
  assert.equal(S(q, 'car-1').recoveries, 1);
  assert.equal(S(q, 'car-1').car.yaw, 0, '복구 = 회전 0');
  assert.equal(q.byId['car-1'].spin.active, false);
  assert.ok(q.byId['car-1'].ghost, '복구 고스트 유지');
});

// ===== 4. 방향 경계·3D 보간
test('[2-3a-2] ±π 경계: 스핀으로 방향각이 π 를 넘어도 −π~π 안이고, 그리기 보간(lerpPose)은 계산 사이에서 튀지 않는다', () => {
  const c = createCar({ x: 0, y: 0, heading: Math.PI - 0.05 }); c.vx = Math.cos(c.heading) * 30; c.vy = Math.sin(c.heading) * 30; c.yaw = 4;
  let crossed = false;
  for (let t = 0; t < 90; t++) {
    const prev = { x: c.x, y: c.y, heading: c.heading };
    stepCar(c, { steer: 0, throttle: 0, brake: 0 }, DEFAULT_CAR, 'asphalt', DT);
    assert.ok(c.heading >= -Math.PI && c.heading <= Math.PI);
    if (Math.sign(prev.heading) !== Math.sign(c.heading) && Math.abs(prev.heading) > 3) crossed = true;
    for (const k of [0.25, 0.5, 0.75]) {
      const m = lerpPose(prev, c, k);
      const d = Math.atan2(Math.sin(m.heading - prev.heading), Math.cos(m.heading - prev.heading));
      assert.ok(Math.abs(d) <= 5 * DT + 1e-9, `보간 방향 변화 ${d}`);
    }
  }
  assert.ok(crossed, 'π 경계를 실제로 넘음');
});

// ===== 5. AI
test('[2-3a-2] AI 회복: 같은 규칙으로 스핀한 AI 는 가속을 떼고 방향을 되찾아 다시 달린다(자동 복구 없이), 크게 돌아 거꾸로 서도 돌아선다', () => {
  for (const yaw0 of [2.5, 5]) {
    const r = scene((r) => { put(S(r, 'car-1'), 300, 0, 0, 45); setDriver(r, 'car-1', createAiDriver('car-1', track)); });
    const s = S(r, 'car-1');
    s.car.yaw = yaw0; // 충돌 회전을 직접 준다 (같은 물리)
    let liftWhileSpin = true, maxDev = 0;
    for (let t = 0; t < 60 * 20; t++) {
      const spinning = s.car.yaw !== 0;
      stepRace(r);
      if (spinning && Math.abs(s.car.yaw) > 0.5) liftWhileSpin &&= s.held.throttle === 0;
      maxDev = Math.max(maxDev, Math.abs(Math.atan2(Math.sin(s.car.heading - poseAt(track, s.s).heading), Math.cos(s.car.heading - poseAt(track, s.s).heading))));
    }
    assert.ok(liftWhileSpin, '스핀 중 가속 뗌');
    assert.equal(s.recoveries, 0, `${yaw0}: 자동 복구 없이 회복`);
    assert.ok(s.dist > 300, `${yaw0}: 다시 달림 ${s.dist.toFixed(0)}m`);
    const dev = Math.abs(Math.atan2(Math.sin(s.car.heading - poseAt(track, s.s).heading), Math.cos(s.car.heading - poseAt(track, s.s).heading)));
    assert.ok(dev < 0.5, `${yaw0}: 정방향 (${(dev / D).toFixed(0)}°, 최대 ${(maxDev / D).toFixed(0)}°)`);
  }
});

// ===== 6. 기록·재현성
test('[2-3a-2] 스핀 기록: 차마다 스핀 중 여부·횟수·시작 순번·가장 큰 각속도·회복 여부·마지막 기록, 경기 기록에 spin·spin-end, 화면 요약(raceView)에 spinning·spins', () => {
  const m = scenario({ vA: 50, vB: 58, x: -1, dh: -20 * D, ticks: 1 });
  const r = m.r, e = r.byId['car-1'];
  assert.equal(e.spin.active, true);
  assert.equal(e.spin.count, 1);
  assert.equal(e.spin.recovered, false);
  assert.ok(e.spin.peak >= CONTACT.spinMark && e.spin.last.by === 'car-2');
  const v = raceView(r).cars.find((c) => c.id === 'car-1');
  assert.equal(v.spinning, true); assert.equal(v.spins, 1);
  assert.ok(typeof v.yaw === 'number' && v.yaw !== 0, 'sessionView.yaw');
  for (let t = 0; t < 300; t++) stepRace(r);
  assert.equal(e.spin.active, false); assert.equal(e.spin.recovered, true);
  const end = r.contact.log.find((x) => x.type === 'spin-end' && x.a === 'car-1');
  assert.ok(end && end.ticks > 10 && Math.abs(end.turn) > 45 * D, `spin-end ${JSON.stringify(end)}`);
  // 증강 연결 지점: 차 수치의 spinResist·spinRecover (지금은 1, 효과 없음)
  assert.equal(DEFAULT_CAR.spinResist, 1); assert.equal(DEFAULT_CAR.spinRecover, 1);
});

test('[2-3a-2] 재현성: 같은 충돌·같은 입력이면 회전·기록이 비트까지 같다 (무작위 없음)', () => {
  const a = scenario({ vA: 50, vB: 58, x: -1, dh: -20 * D, steerA: counter }), b = scenario({ vA: 50, vB: 58, x: -1, dh: -20 * D, steerA: counter });
  assert.equal(JSON.stringify(a.r.contact.log), JSON.stringify(b.r.contact.log));
  assert.equal(a.turnDeg, b.turnDeg);
  assert.deepEqual(a.r.cars.map((c) => [c.session.car.x, c.session.car.heading, c.session.car.yaw]), b.r.cars.map((c) => [c.session.car.x, c.session.car.heading, c.session.car.yaw]));
});

test('[2-3a-2] 접촉점: 모서리가 면에 닿으면 그 모서리, 면과 면이면 겹친 구간 가운데', () => {
  const box = (x, y, h) => ({ x, y, fx: Math.cos(h), fy: Math.sin(h), rx: -Math.sin(h), ry: Math.cos(h) });
  // B 를 45° 돌려 모서리가 A 의 옆면(+y)에 닿게
  const A = box(0, 0, 0), B = box(-1, 0.975 + 2.45 * Math.SQRT1_2 + 0.975 * Math.SQRT1_2 - 0.01, Math.PI / 4);
  const p = contactPoint(A, B, 0, 1);
  assert.ok(Math.abs(p.y - 0.975) < 0.02, `모서리 접촉 y ${p.y}`);
  // 나란히 옆면끼리, 앞뒤로 2m 어긋남 → 겹친 구간(−0.45~2.45)의 가운데 x = 1.0
  const q = contactPoint(box(0, 0, 0), box(2, 1.94, 0), 0, 1);
  assert.ok(Math.abs(q.x - 1.0) < 1e-9 && Math.abs(q.y - 0.97) < 0.01, `면 접촉 ${q.x} ${q.y}`);
});

test('[2-3a-2] 파일 규칙: 스핀은 sim 안 순수 계산(난수·시계 없음), contact.js 는 방향각을 직접 쓰지 않고 car.js 가 각속도로만 돌린다', () => {
  for (const f of ['js/sim/contact.js', 'js/sim/car.js', 'js/sim/ai.js']) {
    const src = read(f).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(src, /Math\.random|Date\.now|performance\.|window\.|document\./, f);
  }
  assert.doesNotMatch(read('js/sim/contact.js').replace(/\/\/.*$/gm, ''), /heading\s*[+\-*]?=(?!=)/);
  assert.match(read('js/sim/car.js'), /car\.heading \+= car\.yaw \* dt/);
  void deltaS;
});
