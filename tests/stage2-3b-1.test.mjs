// 2-3b-1 AI 라인 변경·빈 공간 추월 (화면 없이 경기 계산만으로 검사)
// 주변 차 요약(contact.js nearbyTraffic), 추월 계획(ai.js planPass), 흔들림 방지·나란한 차 존중·제동 구간 추월 금지·벽 탈출,
// 같은 빠르기 차끼리 추월 없음, 빠른 차는 느린 차를 접촉 없이 추월, 재현성, 2-3a 와 같은 계산(주변 차 없을 때)을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver, raceStandings, PLAYER_ID } from '../js/sim/race.js';
import { createAiDriver, aiDecide, planPass, laneLead, AI_BASIC, AI_PASS, BASE_PLAN } from '../js/sim/ai.js';
import { nearbyTraffic, carAhead, CONTACT } from '../js/sim/contact.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const L = track.length;

function place(s, sAt, lateral, dh = 0, speed = 0) {
  const p = poseAt(track, sAt), h = p.heading;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(h + dh) * speed, vy: Math.sin(h + dh) * speed, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
const parked = (id) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, steer: 0, throttle: 0, brake: 0 }), commit() { q += 1; }, release() {} }; };
// 장면: 출발 신호 없음, 쓰지 않는 차는 코스 반대편(1300m~)에 세워 둔다. ai: { id: { s, lat, v, pace } }
function scene(ai, extra = () => {}) {
  const r = createRace(track, { startLights: false });
  const drv = {};
  r.cars.forEach((c, k) => { place(c.session, 1300 + 30 * k, 0); setDriver(r, c.id, parked(c.id)); });
  for (const [id, o] of Object.entries(ai)) {
    place(r.byId[id].session, o.s, o.lat ?? 0, o.dh ?? 0, o.v ?? 0);
    if (o.pace !== null) { drv[id] = createAiDriver(id, track, { pace: o.pace ?? 1 }); setDriver(r, id, drv[id]); }
  }
  extra(r);
  return { r, drv };
}
const S = (r, id) => r.byId[id].session;
const starts = (r) => r.contact.log.filter((e) => e.type === 'start');
// 앞뒤 비교: a 가 b 보다 코스 방향으로 몇 m 앞인가 (코스 위치 s 차이, 한 바퀴 안)
const lead = (r, a, b) => deltaS(track, S(r, b).s, S(r, a).s);

// 경기 통계 (10랩): 추월 시작·순위 변화·접촉·스핀·복구·잔디·3초 안 라인 방향 되돌림(weave, 한 번 나갔다 돌아옴)·3초 안 두 번 되돌림(zigzag, 좌우 흔들기)
function raceStats(paces, { laps = 10 } = {}) {
  const r = createRace(track, { laps });
  const drv = {};
  r.cars.forEach((c, k) => { drv[c.id] = createAiDriver(c.id, track, { pace: paces[k] }); setDriver(r, c.id, drv[c.id]); });
  let passStarts = 0, changes = 0, weave = 0, zigzag = 0, grass = 0;
  const mode = {}, flipAt = {}, flipAt2 = {}, lastDir = {};
  let prev = raceStandings(r).map((x) => x.id).join();
  while (r.finishOrder.length < 8 && r.tick < 60 * 60 * 15) {
    stepRace(r);
    for (const c of r.cars) {
      const p = drv[c.id].plan;
      if (mode[c.id] !== p.mode && p.mode === 'pass') passStarts += 1;
      mode[c.id] = p.mode;
      if (p.dir && lastDir[c.id] && p.dir !== lastDir[c.id]) { if (r.tick - (flipAt[c.id] ?? -1e9) < 180) weave += 1; if (r.tick - (flipAt2[c.id] ?? -1e9) < 180) zigzag += 1; flipAt2[c.id] = flipAt[c.id]; flipAt[c.id] = r.tick; }
      if (p.dir) lastDir[c.id] = p.dir;
      if (!c.finished && c.session.surface === 'grass') grass += 1;
    }
    const st = raceStandings(r).map((x) => x.id).join();
    if (st !== prev) changes += 1;
    prev = st;
  }
  const log = r.contact.log;
  return { r, passStarts, changes, weave, zigzag, grass, contacts: log.filter((e) => e.type === 'start').length, spins: log.filter((e) => e.type === 'spin').length, recov: r.cars.reduce((a, c) => a + c.session.recoveries, 0) };
}

test('[2-3b-1] 설정·파일 규칙: AI_PASS 는 숫자·고정, ai.js 는 순위·간격·다른 차 원본을 보지 않고 경기가 넘긴 요약(lead·traffic)만 쓴다', () => {
  for (const k of Object.keys(AI_PASS)) assert.equal(typeof AI_PASS[k], 'number', k);
  assert.ok(Object.isFrozen(AI_PASS) && Object.isFrozen(BASE_PLAN));
  const src = read('js/sim/ai.js').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /race\.|byId|cars\b/);
  assert.doesNotMatch(src, /position|standings|finishOrder|gap/);
  assert.doesNotMatch(src, /Math\.random|Date\.now|performance|window|document/);
  const race = read('js/sim/race.js');
  assert.match(race, /traffic: race\.contacts \? nearbyTraffic\(race, c\) : null/);
});

test('[2-3b-1] 주변 차 요약: 30m 뒤 ~ 앞 (80m + 감속 거리), 가까운 순, 빈 거리·옆 거리·코스 방향 속도·같은 방향 여부. 고스트·완주 차는 빼고 자기가 고스트면 빈 목록', () => {
  const { r } = scene({ 'car-1': { s: 300, v: 40, pace: null }, 'car-2': { s: 320, lat: 3, v: 30, pace: null }, 'car-3': { s: 285, lat: -2, v: 45, pace: null }, 'car-4': { s: 500, v: 10, pace: null }, 'car-5': { s: 260, v: 0, pace: null }, 'car-6': { s: 340, dh: Math.PI, v: 20, pace: null } });
  const t = nearbyTraffic(r, r.byId['car-1']);
  const ids = t.map((c) => c.id);
  // 40m/s 의 감속 거리 40²/24 = 66.7m → 앞 146.7m 까지. car-4(200m 앞)·car-5(40m 뒤)는 빠진다
  assert.deepEqual(ids, ['car-3', 'car-2', 'car-6']);
  const c2 = t.find((c) => c.id === 'car-2');
  assert.ok(Math.abs(c2.ds - 20) < 0.05 && Math.abs(c2.space - (c2.ds - CONTACT.length)) < 1e-9 && Math.abs(c2.lateral - 3) < 0.05 && Math.abs(c2.speed - 30) < 0.05 && c2.aligned);
  const c3 = t.find((c) => c.id === 'car-3');
  assert.ok(c3.ds < 0 && Math.abs(c3.space - (c3.ds + CONTACT.length)) < 1e-9, '뒤 차 빈 거리는 −');
  assert.equal(t.find((c) => c.id === 'car-6').aligned, false, '반대 방향');
  assert.ok(Object.isFrozen(t) && Object.isFrozen(c2));
  r.byId['car-2'].ghost = { since: 0, until: 90, max: 300 };
  assert.ok(!nearbyTraffic(r, r.byId['car-1']).some((c) => c.id === 'car-2'), '고스트 차 제외');
  assert.deepEqual([...nearbyTraffic(r, r.byId['car-2'])], [], '자기가 고스트면 빈 목록');
  r.byId['car-3'].finished = true;
  assert.ok(!nearbyTraffic(r, r.byId['car-1']).some((c) => c.id === 'car-3'), '완주 차 제외');
});

test('[2-3b-1] 주변 차가 없으면 2-3a 와 같은 계산: 혼자 달리는 AI 의 입력은 traffic = [] / null 에서 비트까지 같고 기본 라인(옆 거리 0)을 벗어나지 않는다', () => {
  const run = (traffic) => {
    const s = createSession(track, { carId: 'car-1' });
    place(s, 100, 1.5, 0, 20);
    const d = createAiDriver('car-1', track, { pace: 0.95 });
    const out = [];
    for (let t = 1; t <= 60 * 50; t++) {
      const f = d.peek({ tick: t, state: sessionView(s), lead: null, traffic });
      d.commit();
      stepSession(s, f);
      out.push(`${f.steer},${f.throttle},${f.brake}`);
      if (traffic) assert.equal(d.plan.lane, 0);
    }
    return out.join('|');
  };
  assert.equal(run([]), run(null));
  // aiDecide 의 line 기본값 0 = 2-3a 계산
  const v = { x: 0, y: 0, heading: 0, forward: 30, s: 200, lateral: 0, yaw: 0 };
  const p0 = poseAt(track, 200);
  Object.assign(v, { x: p0.x, y: p0.y, heading: p0.heading });
  assert.deepEqual(aiDecide(track, DEFAULT_CAR, v, AI_BASIC, 1, null), aiDecide(track, DEFAULT_CAR, v, AI_BASIC, 1, null, 0));
});

test('[2-3b-1] 같은 빠르기 8대 10랩(충돌 켬): 서로 추월을 시도하지 않는다 — 추월 시작 0, 순위 변화 0, 접촉 0, 완주 순서 = 출발 칸', { timeout: 120000 }, () => {
  const st = raceStats([1, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(st.passStarts, 0);
  assert.equal(st.changes, 0);
  assert.equal(st.contacts, 0);
  assert.deepEqual(st.r.finishOrder, ['car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6', 'car-7', 'car-0']);
});

test('[2-3b-1] 빠른 AI(계수 1.0)는 직선에서 느린 AI(0.80)를 접촉 없이 추월: 옆 빈 줄로 옮겨 지나간 뒤 기본 라인으로 돌아오고, 잔디에 나가지 않는다', () => {
  const { r, drv } = scene({ 'car-1': { s: 150, v: 55, pace: 0.8 }, 'car-2': { s: 118, v: 62, pace: 1 } });
  const modes = new Set();
  let maxLane = 0, passTick = null;
  for (let t = 0; t < 60 * 10; t++) { // 10초 = 직선 끝(약 900m) 전. 그 뒤에는 장면이 1300m~ 에 세워 둔 차에 막힌다
    stepRace(r);
    modes.add(drv['car-2'].plan.mode);
    maxLane = Math.max(maxLane, Math.abs(drv['car-2'].plan.lane));
    assert.equal(S(r, 'car-2').surface, 'asphalt');
    if (passTick === null && lead(r, 'car-2', 'car-1') > 0) passTick = r.tick;
  }
  assert.ok(passTick !== null, '추월함');
  assert.ok(lead(r, 'car-2', 'car-1') > 20, `충분히 앞섬 ${lead(r, 'car-2', 'car-1').toFixed(1)}m`);
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(modes.has('pass') && modes.has('back'), [...modes].join());
  assert.ok(maxLane >= AI_PASS.offset - 0.5 && maxLane <= AI_PASS.offset + 0.5, `옆으로 약 3m (${maxLane.toFixed(2)})`);
  assert.equal(drv['car-2'].plan.mode, 'line', '추월 뒤 기본 라인');
  assert.equal(drv['car-2'].plan.lane, 0);
  assert.equal(drv['car-1'].plan.mode, 'line', '느린 차는 비키거나 막지 않고 자기 라인');
});

test('[2-3b-1] 빈 공간 찾기: 한쪽 줄에 나란히 달리는 차가 있으면 반대쪽으로, 양쪽 다 막히면 옮기지 않고 따라간다(접촉 0)', () => {
  // 느린 차 car-1(가운데) 옆 + 쪽 3m 에 같은 빠르기 car-3 → car-2 는 − 쪽으로 추월
  {
    const { r, drv } = scene({ 'car-1': { s: 150, v: 55, pace: 0.8 }, 'car-3': { s: 150, lat: 3, v: 55, pace: null }, 'car-2': { s: 118, v: 62, pace: 1 } },
      (r) => { let q = 0; setDriver(r, 'car-3', { type: 'test', carId: 'car-3', peek: ({ tick, state }) => makeInputFrame({ carId: 'car-3', tick, seq: q + 1, ...aiDecide(track, DEFAULT_CAR, state, AI_BASIC, 0.8, null, 3) }), commit() { q += 1; }, release() {} }); });
    let side = 0;
    for (let t = 0; t < 60 * 12; t++) { stepRace(r); if (drv['car-2'].plan.mode === 'pass') side = drv['car-2'].plan.side; }
    assert.equal(side, -1, '− 쪽으로');
    assert.equal(starts(r).length, 0);
  }
  // 양쪽(± 3m)에 같은 빠르기 차 → 추월 시작 없음, 따라가기만, 접촉 0
  {
    const lane3 = (id, line) => (r) => { let q = 0; setDriver(r, id, { type: 'test', carId: id, peek: ({ tick, state }) => makeInputFrame({ carId: id, tick, seq: q + 1, ...aiDecide(track, DEFAULT_CAR, state, AI_BASIC, 0.8, null, line) }), commit() { q += 1; }, release() {} }); };
    const { r, drv } = scene({ 'car-1': { s: 150, v: 55, pace: 0.8 }, 'car-3': { s: 150, lat: 3, v: 55, pace: null }, 'car-4': { s: 150, lat: -3, v: 55, pace: null }, 'car-2': { s: 118, v: 62, pace: 1 } },
      (r) => { lane3('car-3', 3)(r); lane3('car-4', -3)(r); });
    for (let t = 0; t < 60 * 12; t++) { stepRace(r); assert.notEqual(drv['car-2'].plan.mode, 'pass'); }
    assert.equal(starts(r).length, 0);
    assert.ok(lead(r, 'car-1', 'car-2') > 0, '앞차 뒤에 남음');
  }
});

test('[2-3b-1] 무리한 추월 금지: 제동 구간·코너(앞 제동 거리 + 40m 안 반지름 150m 미만)에서는 추월을 시작하지 않는다. 같은 조건의 직선에서는 시작한다', () => {
  // 하버 링 첫 코너는 약 900m 부터 굽는다
  const decide = (sAt) => {
    const p = poseAt(track, sAt);
    const v = { x: p.x, y: p.y, heading: p.heading, forward: 70, s: sAt, lateral: 0, yaw: 0 };
    const traffic = [Object.freeze({ id: 'car-9', ds: 12, space: 12 - CONTACT.length, lateral: 0, speed: 60, aligned: true })];
    const lead0 = { id: 'car-9', space: 12 - CONTACT.length, speed: 60 };
    let plan = BASE_PLAN;
    for (let t = 1; t <= 60; t++) plan = planPass(track, DEFAULT_CAR, v, traffic, lead0, plan, t, 1);
    return plan.mode;
  };
  assert.equal(decide(300), 'pass', '직선 한가운데');
  assert.equal(decide(820), 'line', '첫 코너 제동 구간');
  assert.equal(decide(950), 'line', '코너 안');
});

test('[2-3b-1] 좌우 흔들기 방지: 라인을 한쪽으로 옮기기 시작한 뒤 1.5초 안에는 반대쪽으로 옮기지 않는다, 0.3m 안 작은 차이는 따라가지 않는다', () => {
  const p = poseAt(track, 300);
  const v = { x: p.x, y: p.y, heading: p.heading, forward: 70, s: 300, lateral: 0, yaw: 0 };
  const car = (lat) => Object.freeze({ id: 'car-9', ds: 12, space: 12 - CONTACT.length, lateral: lat, speed: 60, aligned: true });
  const lead0 = { id: 'car-9', space: 12 - CONTACT.length, speed: 60 };
  let plan = BASE_PLAN, t = 0;
  while (plan.mode !== 'pass') plan = planPass(track, DEFAULT_CAR, v, [car(0)], lead0, plan, ++t, 1);
  const startDir = Math.sign(plan.side);
  plan = planPass(track, DEFAULT_CAR, v, [car(0)], lead0, plan, ++t, 1); // 한 걸음 옮김
  assert.equal(Math.sign(plan.lane), startDir);
  // 앞차가 갑자기 반대쪽 끝으로 가서 목표가 뒤집혀도 1.5초 안에는 반대로 옮기지 않는다
  const t0 = t, lane0 = plan.lane;
  const far = car(-startDir * 4); // 목표 = 앞차 옆 + 3m → 반대쪽 아님. 대신 추월을 접게 해서 목표 0 쪽으로 (반대 방향)
  let reversedAt = null;
  for (let k = 0; k < 150; k++) {
    plan = planPass(track, DEFAULT_CAR, v, [], null, plan, ++t, 1); // 앞차가 사라짐 → back, 목표 0
    if (reversedAt === null && Math.abs(plan.lane) < Math.abs(lane0) - 1e-9) reversedAt = t;
  }
  assert.ok(reversedAt !== null && reversedAt - t0 >= AI_PASS.hold * 60 - 1, `반대로 옮긴 시각 ${reversedAt - t0} 계산 뒤`);
  void far;
  // 0.3m 안 차이는 따라가지 않음
  let pl = Object.freeze({ ...BASE_PLAN, mode: 'pass', target: 'car-9', side: 1, lane: 3, dir: 1, dirTick: -1e9, modeTick: 0 });
  pl = planPass(track, DEFAULT_CAR, { ...v, lateral: 3 }, [car(0.2)], lead0, pl, 10, 1);
  assert.equal(pl.lane, 3, '목표 3.2m → 그대로 3m');
});

test('[2-3b-1] 나란한 차 존중: 옆 2.3m 안으로 라인을 옮기지 않고, 나란히 서로 조여 오면 둘 다 비켜 접촉 없이 지나간다(밀어내기 금지)', () => {
  // 두 AI 가 옆 거리 ±1.4m(2.8m 간격)로 나란히 같은 빠르기 → 둘 다 기본 라인 0 으로 가려 하지만 서로 비킨다
  const { r, drv } = scene({ 'car-1': { s: 200, lat: 1.4, v: 50, pace: 0.9 }, 'car-2': { s: 201, lat: -1.4, v: 50, pace: 0.9 } });
  let minGap = Infinity;
  for (let t = 0; t < 60 * 20; t++) {
    stepRace(r);
    const a = S(r, 'car-1'), b = S(r, 'car-2');
    if (Math.abs(deltaS(track, a.s, b.s)) < AI_PASS.sideLen) minGap = Math.min(minGap, Math.abs(a.lateral - b.lateral));
  }
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(minGap > CONTACT.width + 0.1, `나란할 때 최소 옆 거리 ${minGap.toFixed(2)}m`);
  void drv;
  // planPass: 옆 + 쪽 2m 에 나란한 차가 있으면 + 쪽으로 라인을 옮기지 않는다
  const p = poseAt(track, 300);
  const v = { x: p.x, y: p.y, heading: p.heading, forward: 60, s: 300, lateral: 0, yaw: 0 };
  let plan = Object.freeze({ ...BASE_PLAN, mode: 'back', lane: 0.5, dir: 1, dirTick: -1e9 });
  const side = [Object.freeze({ id: 'car-9', ds: 1, space: 0, lateral: 2.2, speed: 60, aligned: true })];
  for (let t = 1; t <= 30; t++) { // 비키는 빠르기 yieldRate(5m/s) → 0.6m 는 0.5초 안
    const before = plan.lane;
    plan = planPass(track, DEFAULT_CAR, v, side, null, plan, 1000 + t, 1);
    assert.ok(plan.lane <= before + 1e-12, '옆 차 쪽으로는 한 걸음도 가지 않음');
  }
  assert.ok(plan.lane <= 2.2 - AI_PASS.sideRoom + AI_PASS.sideSlack + 1e-9, `옆 차에서 2.3m(경계 여유 0.15m) 떨어지도록 비킴 (${plan.lane})`);
});

test('[2-3b-1] 라인을 옮긴 뒤에는 목표 라인 쪽 앞차에도 속도를 맞춘다(laneLead), 기본 라인에서는 2-3a 앞차 그대로', () => {
  const v = { lateral: 0 };
  const traffic = [Object.freeze({ id: 'car-9', ds: 20, space: 20 - CONTACT.length, lateral: 3, speed: 30, aligned: true })];
  const near = laneLead(v, traffic, 3, null, DEFAULT_CAR);
  assert.equal(near.id, 'car-9');
  assert.equal(laneLead(v, traffic, -3, null, DEFAULT_CAR), null, '반대쪽 줄 차는 아님');
  const far = { id: 'car-8', space: 60, speed: 60 };
  assert.equal(laneLead(v, traffic, 3, far, DEFAULT_CAR).id, 'car-9', '더 급한 쪽');
});

test('[2-3b-1] 벽 탈출: 스핀 뒤 벽을 보고 멈춘 AI 는 후진하며 앞을 안쪽으로 돌려 스스로 빠져나온다(자동 복구 없음). 달리는 중에는 들어오지 않는다', () => {
  const lim = 7.5 + track.grass - 1; // 직선 벽 한계 16.5m
  const { r, drv } = scene({ 'car-1': { s: 400, lat: lim - 0.05, dh: 0.7, v: 0, pace: 1 } });
  let reversed = false;
  for (let t = 0; t < 60 * 10; t++) { stepRace(r); if (S(r, 'car-1').car.vx * Math.cos(S(r, 'car-1').car.heading) + S(r, 'car-1').car.vy * Math.sin(S(r, 'car-1').car.heading) < -0.1) reversed = true; }
  const a = S(r, 'car-1');
  assert.ok(reversed, '후진함');
  assert.equal(a.recoveries, 0, '자동 복구 없음');
  assert.ok(a.dist > 50, `빠져나와 앞으로 ${a.dist.toFixed(0)}m`);
  void drv;
  const p = poseAt(track, 400);
  const run = { x: p.x, y: p.y, heading: p.heading + 0.7, forward: 30, s: 400, lateral: lim - 0.05, yaw: 0 };
  assert.notEqual(aiDecide(track, DEFAULT_CAR, run).brake === 1 && aiDecide(track, DEFAULT_CAR, run).steer === 1 && aiDecide(track, DEFAULT_CAR, run).throttle === 0 ? 'wall' : 'run', 'wall', '달리는 중에는 벽 탈출 아님');
});

test('[2-3b-1] 빠른 차가 뒤에서 출발하는 10랩(계수 0.86~1.00 거꾸로): 전 차량 완주, 추월 여러 번, 접촉 2회 이하·스핀 0·복구 0·잔디 0, 3초 안 라인 되돌림(비켰다 돌아옴) 3회 이하·3초 안 좌우 두 번 되돌림 0, 가장 빠른 차가 가장 느린 차보다 먼저 완주', { timeout: 120000 }, () => {
  const st = raceStats([0.86, 0.88, 0.90, 0.92, 0.94, 0.96, 0.98, 1.0]);
  assert.equal(st.r.finishOrder.length, 8);
  assert.ok(st.passStarts >= 5, `추월 시작 ${st.passStarts}`);
  assert.ok(st.changes >= 10, `순위 변화 ${st.changes}`);
  assert.ok(st.contacts <= 2, `접촉 ${st.contacts}`);
  assert.equal(st.spins, 0);
  assert.equal(st.recov, 0);
  assert.equal(st.grass, 0);
  assert.ok(st.weave <= 3, `3초 안 라인 되돌림 ${st.weave}`);
  assert.equal(st.zigzag, 0, '3초 안 좌우 두 번 되돌림(흔들기) 없음');
  const order = st.r.finishOrder;
  assert.ok(order.indexOf('car-0') < order.indexOf('car-1'), order.join());
  assert.equal(order[7], 'car-1', '가장 느린 차는 마지막');
  console.log(`  거꾸로 출발 10랩: 완주 ${order.join(' ')} · 추월 시작 ${st.passStarts} · 순위 변화 ${st.changes} · 접촉 ${st.contacts} · 3초 안 되돌림 ${st.weave} · 흔들기 ${st.zigzag}`);
});

test('[2-3b-1] 재현성: 추월이 많은 경기도 같은 입력이면 비트까지 같다 (판단 기억은 commit 때만 바뀜, 난수 없음)', { timeout: 120000 }, () => {
  const run = () => { const st = raceStats([0.86, 0.88, 0.90, 0.92, 0.94, 0.96, 0.98, 1.0], { laps: 3 }); return JSON.stringify({ c: st.r.cars.map((c) => [c.session.car, c.session.dist, c.session.lap]), o: st.r.finishOrder, log: st.r.contact.log }); };
  assert.equal(run(), run());
  // peek 은 상태를 바꾸지 않는다: 같은 입력으로 두 번 peek 해도 같은 결과, commit 전에는 plan 그대로
  const { r, drv } = scene({ 'car-1': { s: 150, v: 55, pace: 0.8 }, 'car-2': { s: 118, v: 62, pace: 1 } });
  for (let t = 0; t < 60 * 3; t++) stepRace(r);
  const d = drv['car-2'], before = d.plan;
  const view = { carId: 'car-2', tick: r.tick + 1, state: sessionView(S(r, 'car-2')), lead: carAhead(r, r.byId['car-2']), traffic: nearbyTraffic(r, r.byId['car-2']) };
  assert.deepEqual(d.peek(view), d.peek(view));
  assert.equal(d.plan, before);
});

test('[2-3b-1] 플레이어 자리 사람 운전자에게는 영향 없음: 사람·정지 운전자는 traffic 을 받아도 쓰지 않고, 충돌을 끈 검사 경기는 traffic 이 없다', () => {
  let seen = null;
  const r = createRace(track, { startLights: false, contacts: false });
  setDriver(r, PLAYER_ID, { type: 'test', carId: PLAYER_ID, peek: (v) => { seen = v; return makeInputFrame({ carId: PLAYER_ID, tick: v.tick, seq: v.tick, steer: 0, throttle: 0, brake: 0 }); }, commit() {}, release() {} });
  stepRace(r);
  assert.equal(seen.traffic, null);
  assert.equal(seen.lead, null);
  void L;
});
