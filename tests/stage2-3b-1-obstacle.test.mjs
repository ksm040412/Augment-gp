// 2-3b-1 보완 2: 방향이 틀어진 정지 차량(정지 장애물) 대응 (Codex v0.2.42 P2-1·P2-2, 화면 없이 경기 계산만으로 검사)
// P2-1: 코스 반대쪽(90° 넘게)을 보고 멈춘 차를 '같은 방향 앞차'가 아니라고 무시해 약 254km/h 로 부딪히던 문제.
//       멈춘 차 = 코스 방향 속도와 실제 속력이 둘 다 10km/h 이하. 방향과 관계없이 내 길(지금 옆 거리 ~ 목표 라인)을 차지하면 미리 감속한다.
// P2-2: 비스듬히 선 차를 코스와 나란한 차로 보고 우회하다 몸통이 쓸리던 문제 → 실제 방향으로 차지하는 폭·길이로 잰다.
// 함께: 코너를 돌며 옆으로 밀려나 멈춘 차를 잠깐 놓치던 문제(s=1150m, 옆 거리 1.9m).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver } from '../js/sim/race.js';
import { nearbyTraffic, carAhead } from '../js/sim/contact.js';
import { sessionView } from '../js/sim/session.js';
import { createAiDriver, planPass, AI_PASS, BASE_PLAN, footprint, isStill, obstacleLead, skewRoom } from '../js/sim/ai.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEPS = 60;
const DEG = Math.PI / 180;

// 차를 진행 거리 sAt·옆 거리 lateral 에 코스 방향 + dh 로 세운다. speed 는 코스 방향 + vdir(기본 = 차 방향)으로 움직이는 속력
function place(s, sAt, lateral, dh = 0, speed = 0, vdir = dh) {
  const p = poseAt(track, sAt), h = p.heading, vh = h + vdir;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(vh) * speed, vy: Math.sin(vh) * speed, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
const idle = (id) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, steer: 0, throttle: 0, brake: 0 }), commit() { q += 1; }, release() {} }; };
// 장면: 출발 신호 없음. 쓰지 않는 차는 멀리(멈춘 차 700m 앞~) 세워 둔다. AI car-2 는 코스 방향으로 달려 온다
function scene(s0, cars, ai = { s: s0 - 200, v: 60 }) {
  const r = createRace(track, { startLights: false });
  r.cars.forEach((c, k) => { place(c.session, s0 + 700 + 30 * k, 0); setDriver(r, c.id, idle(c.id)); });
  for (const [id, o] of Object.entries(cars)) place(r.byId[id].session, o.s ?? s0, o.lat ?? 0, (o.deg ?? 0) * DEG);
  place(r.byId['car-2'].session, ai.s, ai.lat ?? 0, 0, ai.v);
  const drv = createAiDriver('car-2', track, { pace: 1 });
  setDriver(r, 'car-2', drv);
  return { r, drv };
}
const S = (r, id) => r.byId[id].session;
const speed = (r, id) => Math.hypot(S(r, id).car.vx, S(r, id).car.vy);
const starts = (r) => r.contact.log.filter((e) => e.type === 'start');
const ahead = (r, a, b) => deltaS(track, S(r, b).s, S(r, a).s); // a 가 b 보다 코스 방향으로 몇 m 앞

// 멈춘 차 하나를 AI 가 지나가는 장면을 끝까지 돌린다: 처음 5m/s 밑으로 느려졌을 때의 중심 거리, 지나간 시각, 접촉·잔디
function passScene(s0, stop, ai, limit = 40) {
  const { r, drv } = scene(s0, { 'car-1': stop }, ai);
  let slowAt = null, passed = null, grass = 0, crawled = false, minV = Infinity;
  for (let t = 0; t < limit * STEPS && passed === null; t++) {
    stepRace(r);
    if (S(r, 'car-2').surface !== 'asphalt') grass += 1;
    crawled ||= drv.plan.crawl;
    minV = Math.min(minV, speed(r, 'car-2'));
    if (slowAt === null && speed(r, 'car-2') < 5) slowAt = ahead(r, 'car-1', 'car-2');
    if (ahead(r, 'car-2', 'car-1') > 10) passed = r.tick;
  }
  return { r, drv, slowAt, passed, grass, crawled, minV, contacts: starts(r).length };
}

test('[2-3b-1 보완 2] 설정·판정 부품: 차지 폭·길이, 실제로 멈춘 차, 주변 차 요약의 방향(rel)·실제 속력(rate)', () => {
  assert.ok(Math.abs(AI_PASS.obstacleAngle - 10 * DEG) < 1e-12);
  assert.equal(typeof AI_PASS.crawlTurn, 'number');
  const f0 = footprint({ rel: 0 }), f90 = footprint({ rel: Math.PI / 2 }), f45 = footprint({ rel: -Math.PI / 4 });
  assert.ok(Math.abs(f0.lat - 0.975) < 1e-12 && Math.abs(f0.lon - 2.45) < 1e-12, '나란한 차: 반폭 0.975·반길이 2.45');
  assert.ok(Math.abs(f90.lat - 2.45) < 1e-12 && Math.abs(f90.lon - 0.975) < 1e-12, '가로로 선 차: 반폭 2.45·반길이 0.975');
  assert.ok(f45.lat > 2.4 && f45.lon > 2.4, '45°: 감싸는 상자라 양쪽 다 큼(안전 쪽)');
  assert.equal(skewRoom({ aligned: true, rel: 5 * DEG }), 0, '거의 나란한 같은 방향 차는 더 두지 않음');
  assert.ok(skewRoom({ aligned: false, rel: 91 * DEG }) > 2.5, '가로로 선 차 뒤에는 더 둠');
  assert.equal(isStill({ speed: 0, rate: 0 }), true);
  assert.equal(isStill({ speed: -20, rate: 20 }), false, '빠르게 역주행하는 차는 코스 방향 속도가 음수여도 멈춘 차가 아님');
  assert.equal(isStill({ speed: 0.4, rate: 15 }), false, '옆으로 빠르게 미끄러지는 차도 멈춘 차가 아님');
  assert.equal(isStill({ speed: 0 }), true, 'rate 가 없으면 코스 방향 속도 크기로 봄');
  // 실제 경기 상태에서 요약이 방향·속력을 담는다
  const r = createRace(track, { startLights: false });
  r.cars.forEach((c, k) => place(c.session, 1300 + 30 * k, 0));
  place(S(r, 'car-1'), 500, 0, 91 * DEG);
  place(S(r, 'car-2'), 440, 0);
  place(S(r, 'car-3'), 520, 3, Math.PI, 20); // 반대 방향(차 방향)으로 20m/s
  const t = nearbyTraffic(r, r.byId['car-2']);
  const a = t.find((c) => c.id === 'car-1'), b = t.find((c) => c.id === 'car-3');
  assert.ok(Math.abs(a.rel - 91 * DEG) < 1e-6 && a.aligned === false && a.rate === 0, `91° 차 rel ${(a.rel / DEG).toFixed(2)}°`);
  assert.ok(Math.abs(Math.abs(b.rel) - Math.PI) < 1e-6 && Math.abs(b.rate - 20) < 1e-9 && b.speed < -19.9, '반대 방향으로 달리는 차');
  assert.equal(carAhead(r, r.byId['car-2']), null, '반대 방향 차는 같은 방향 앞차 규칙에 안 잡힌다(그대로)');
  const v = sessionView(S(r, 'car-2'));
  const o = obstacleLead(v, t, 0);
  assert.equal(o.id, 'car-1', '정지 장애물로는 잡힌다');
  assert.ok(Math.abs(o.space - (60 - footprint(a).lon - 2.45)) < 0.05, `빈 거리 = 중심 거리 − 그 차 반길이 − 내 반길이 (${o.space.toFixed(2)})`);
});

for (const deg of [0, 45, 89, 91, 120, 180, -45, -91, -135]) {
  test(`[2-3b-1 보완 2] 정지 차 방향 ${deg}°(s=500m, 옆 거리 0): 60m/s 로 달려온 AI 가 충분히 앞에서 감속하고 접촉 없이 돌아 지나간다`, () => {
    const st = passScene(500, { lat: 0, deg }, { s: 300, v: 60 });
    assert.equal(st.contacts, 0, `${deg}°: 접촉 없음`);
    // v0.2.46 선제 우회: 옆이 비어 있으므로 완전히 서지 않는다(최저 속력 0.5m/s 넘음). 5m/s 밑으로 느려지면 충분히 앞(중심 8m 넘게)이어야 한다
    assert.ok(st.slowAt === null || st.slowAt > 8, `${deg}°: 5m/s 밑으로 느려졌을 때 중심 거리 ${st.slowAt?.toFixed(1)}m`);
    assert.ok(st.minV > 0.5, `${deg}°: 완전 정지 없음 (최저 ${(st.minV * 3.6).toFixed(1)}km/h)`);
    console.log(`  ${deg}°: 최저 ${(st.minV * 3.6).toFixed(1)}km/h, 지나간 시각 ${(st.passed / STEPS).toFixed(2)}초`);
    assert.ok(st.passed !== null, `${deg}°: 40초 안에 지나감`);
    assert.equal(st.grass, 0, '도로 안');
  });
}

test('[2-3b-1 보완 2] 비스듬히 선 차를 옆 거리 ±2.3m 에서 돌아 지나갈 때 실제 방향의 폭으로 비켜 몸통이 쓸리지 않는다 (P2-2)', () => {
  const out = [];
  for (const lat of [-2.3, 2.3]) for (const deg of [30, 45, 60, 89, 135, -45, -89]) {
    const st = passScene(500, { lat, deg }, { s: 300, v: 40 });
    out.push(`${lat}/${deg}°:${st.contacts}`);
    assert.equal(st.contacts, 0, `옆 거리 ${lat}·${deg}°: 접촉 없음`);
    assert.ok(st.passed !== null, `옆 거리 ${lat}·${deg}°: 지나감`);
    assert.equal(st.grass, 0);
  }
  console.log(`  비스듬한 정지 차 ${out.length}곳 접촉 0`);
});

test('[2-3b-1 보완 2] 코너를 돌아 나오며 옆으로 밀려나도(s=1150m, 옆 거리 1.9m) 멈춘 차를 놓치지 않는다 (v0.2.42 접촉 10·스핀 7 자리)', () => {
  const st = passScene(1150, { lat: 1.9 }, { s: 850, v: 25 });
  assert.equal(st.contacts, 0, '접촉 없음');
  assert.ok(st.passed !== null, '지나감');
  assert.equal(st.grass, 0);
});

test('[2-3b-1 보완 2] 가로로 선 차의 양쪽이 막히면 무리하게 들어가지 않고 뒤에서 기다린다', () => {
  const { r, drv } = scene(500, { 'car-1': { lat: 0, deg: 91 }, 'car-3': { lat: 5 }, 'car-4': { lat: -5 } }, { s: 300, v: 60 });
  for (let t = 0; t < 25 * STEPS; t++) { stepRace(r); assert.equal(drv.plan.crawl, false); }
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(ahead(r, 'car-1', 'car-2') > 6, `뒤에서 기다림 (중심 거리 ${ahead(r, 'car-1', 'car-2').toFixed(1)}m)`);
  assert.ok(speed(r, 'car-2') < 0.3);
});

test('[2-3b-1 보완 2] 빠르게 역주행·옆으로 미끄러지는 차는 멈춘 차로 오인하지 않는다 (planPass: 기다림·우회 없음, 정지 장애물 아님)', () => {
  // [차 방향, 속력, 움직이는 방향(코스 대비)]: 반대 방향으로 달림, 가로로 달림, 앞을 보고 빠르게 후진, 옆으로 미끄러짐
  for (const [deg, v, vdeg] of [[180, 20, 180], [90, 15, 90], [0, 12, 180], [0, 15, 90]]) {
    const r = createRace(track, { startLights: false });
    r.cars.forEach((c, k) => place(c.session, 1300 + 30 * k, 0));
    place(S(r, 'car-1'), 330, 0, deg * DEG, v, vdeg * DEG);
    place(S(r, 'car-2'), 300, 0, 0, 30);
    const tr = nearbyTraffic(r, r.byId['car-2']);
    const c1 = tr.find((c) => c.id === 'car-1');
    assert.ok(c1.speed <= AI_PASS.stopSpeed && c1.rate > AI_PASS.stopSpeed, `${deg}°·${v}m/s: 코스 방향 속도 ${c1.speed.toFixed(1)}·실제 ${c1.rate.toFixed(1)}`);
    const view = sessionView(S(r, 'car-2'));
    assert.equal(obstacleLead(view, tr, 0), null, `${deg}°·${v}m/s: 정지 장애물 아님`);
    let plan = BASE_PLAN;
    const lead = carAhead(r, r.byId['car-2']);
    for (let t = 1; t <= 200; t++) plan = planPass(track, DEFAULT_CAR, view, tr, lead, plan, t, 1);
    assert.equal(plan.wait, null, `${deg}°·${v}m/s: 기다림 없음`);
    assert.equal(plan.crawl, false, `${deg}°·${v}m/s: 우회 없음`);
  }
});

test('[2-3b-1 보완 2] 틀어진 차는 꼬리 쪽으로 돌아가고(다시 출발하면 코 쪽으로 움직임), 다시 출발해도 충돌 없음', () => {
  for (const deg of [91, -91, 135, -60]) {
    const { r, drv } = scene(500, { 'car-1': { lat: 0, deg } }, { s: 300, v: 60 });
    let side = 0;
    for (let t = 0; t < 12 * STEPS && !side; t++) { stepRace(r); if (drv.plan.crawl || drv.plan.dodge) side = drv.plan.side; } // 선제 우회(v0.2.46)도 같은 쪽 규칙
    assert.equal(side, -Math.sign(Math.sin(deg * DEG)), `${deg}°: 꼬리 쪽(${-Math.sign(Math.sin(deg * DEG))})으로 돈다`);
    for (const after of [0.5, 2.5, 4.5]) {
      const goAt = Math.round(after * STEPS) + 420; // 다가가 멈추는 데 약 7초
      const sc = scene(500, { 'car-1': { lat: 0, deg } }, { s: 300, v: 60 });
      let q = 0;
      setDriver(sc.r, 'car-1', { type: 'test', carId: 'car-1', peek: ({ tick }) => makeInputFrame({ carId: 'car-1', tick, seq: q + 1, steer: 0, throttle: tick >= goAt ? 0.4 : 0, brake: 0 }), commit() { q += 1; }, release() {} });
      for (let t = 0; t < 12 * STEPS; t++) stepRace(sc.r);
      assert.equal(starts(sc.r).length, 0, `${deg}°·${after}초 뒤 다시 출발: 접촉 없음`);
    }
  }
});
