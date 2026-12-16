// 2-3b-1 보완: 정지·극저속 차 우회 (Codex v0.2.41 P2, 화면 없이 경기 계산만으로 검사)
// 멈춘 차 뒤에서 기다렸다가(stallSpace) 1.5초 넘게 막히면 옆 빈 줄로 천천히(crawlSpeed) 돌아간다.
// 양쪽이 막히면 기다림, 멈춘 차가 다시 출발해도 충돌 없음, 벽 쪽으로는 돌지 않음, 스핀 중·출발 신호 중에는 시작 안 함.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver, PLAYER_ID } from '../js/sim/race.js';
import { createAiDriver, planPass, AI_PASS, BASE_PLAN } from '../js/sim/ai.js';
import { racePaces } from '../js/ui/race-setup.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEPS = 60;

function place(s, sAt, lateral, dh = 0, speed = 0) {
  const p = poseAt(track, sAt), h = p.heading;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(h + dh) * speed, vy: Math.sin(h + dh) * speed, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
// 조작 운전자: go(tick) 가 참이면 가속, 아니면 정지
const scripted = (id, go = () => false) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, steer: 0, throttle: go(tick) ? 1 : 0, brake: 0 }), commit() { q += 1; }, release() {} }; };
// 장면: 출발 신호 없음, 쓰지 않는 차는 코스 반대편(1300m~)에 세워 둔다
function scene(cars) {
  const r = createRace(track, { startLights: false });
  const drv = {};
  r.cars.forEach((c, k) => { place(c.session, 1300 + 30 * k, 0); setDriver(r, c.id, scripted(c.id)); });
  for (const [id, o] of Object.entries(cars)) {
    place(r.byId[id].session, o.s, o.lat ?? 0, 0, o.v ?? 0);
    if (o.ai) { drv[id] = createAiDriver(id, track, { pace: o.pace ?? 1 }); setDriver(r, id, drv[id]); }
    else setDriver(r, id, scripted(id, o.go));
  }
  return { r, drv };
}
const S = (r, id) => r.byId[id].session;
const speed = (r, id) => Math.hypot(S(r, id).car.vx, S(r, id).car.vy);
const starts = (r) => r.contact.log.filter((e) => e.type === 'start');
const ahead = (r, a, b) => deltaS(track, S(r, b).s, S(r, a).s); // a 가 b 보다 코스 방향으로 몇 m 앞

// 기본 출발 칸 경기: 플레이어 car-0 은 끝까지 조작 없음(정지), AI 7대는 1전 난이도별 실제 계수
function stoppedPlayerRace(difficulty, ticks = 10800) {
  const paces = racePaces({ round: 1, difficulty });
  const r = createRace(track, {});
  const drv = {};
  for (const c of r.cars) if (!c.isPlayer) { drv[c.id] = createAiDriver(c.id, track, { pace: paces[c.id] }); setDriver(r, c.id, drv[c.id]); }
  let grass = 0, lightsWait = 0, crawls = 0, dodges = 0;
  const wasCrawl = {}, wasDodge = {};
  while (r.tick < ticks) {
    const locked = r.cars[0].session.locked;
    stepRace(r);
    for (const c of r.cars) {
      if (c.isPlayer) continue;
      const p = drv[c.id].plan;
      if (locked && (p.wait || p.stall || p.crawl)) lightsWait += 1;
      if (p.crawl && !wasCrawl[c.id]) crawls += 1;
      wasCrawl[c.id] = p.crawl;
      if (p.dodge && !wasDodge[c.id]) dodges += 1;
      wasDodge[c.id] = p.dodge;
      if (c.session.surface === 'grass') grass += 1;
    }
  }
  const log = r.contact.log;
  return { r, drv, grass, lightsWait, crawls, dodges, contacts: log.filter((e) => e.type === 'start').length, spins: log.filter((e) => e.type === 'spin').length, recov: r.cars.reduce((a, c) => a + c.session.recoveries, 0) };
}

test('[2-3b-1 보완] 설정: 정지 차 우회 값은 숫자·고정이고 일반 추월 조건(minSpeed 30m/s 등)은 그대로다', () => {
  for (const k of ['stopSpeed', 'stallScan', 'waitSpeed', 'stallSpace', 'stallTime', 'crawlSpeed', 'crawlLook', 'crawlGap', 'crawlSide', 'crawlCross', 'restart']) assert.equal(typeof AI_PASS[k], 'number', k);
  assert.ok(Math.abs(AI_PASS.stopSpeed - 10 / 3.6) < 1e-12, '멈춘 차 = 10km/h 이하 (Codex 제안값)');
  assert.equal(AI_PASS.stallTime, 1.5, '1.5초 막히면 (Codex 제안값)');
  assert.equal(AI_PASS.minSpeed, 30);
  assert.equal(AI_PASS.press, 0.5);
  assert.equal(BASE_PLAN.crawl, false);
  assert.equal(BASE_PLAN.wait, null);
});

for (const diff of ['easy', 'normal', 'hard']) {
  test(`[2-3b-1 보완] 기본 출발 칸에서 플레이어가 멈춰 있어도 AI 7대가 돌아서 지나간다 (1전 ${diff}, 180초): 모두 2랩 넘게, 접촉·스핀·복구·잔디 0, 출발 신호 중에는 기다림·우회 없음`, { timeout: 120000 }, () => {
    const st = stoppedPlayerRace(diff);
    const p = S(st.r, PLAYER_ID);
    assert.ok(Math.abs(p.lateral - 2.5) < 0.01 && Math.hypot(p.car.vx, p.car.vy) < 0.01, '플레이어는 출발 칸에 그대로 (밀리지 않음)');
    for (const c of st.r.cars) if (!c.isPlayer) assert.ok(c.session.lap >= 2, `${c.id} 완료 랩 ${c.session.lap}`);
    assert.equal(st.contacts, 0, '접촉 없음');
    assert.equal(st.spins, 0);
    assert.equal(st.recov, 0, '자동 복구 없음');
    assert.equal(st.grass, 0, '잔디로 돌아가지 않음');
    assert.equal(st.lightsWait, 0, '출발 신호 중(서 있는 출발 칸)에는 멈춘 차로 보지 않음');
    assert.ok(st.crawls + st.dodges >= 1, `우회 ${st.crawls}·선제 우회 ${st.dodges}번 (옆 거리가 이미 떨어진 차는 우회 없이 지나간다)`);
    console.log(`  플레이어 정지 ${diff}: 완료 랩 ${st.r.cars.filter((c) => !c.isPlayer).map((c) => c.session.lap).join('·')} · 저속 우회 ${st.crawls} · 선제 우회 ${st.dodges} · 접촉 ${st.contacts}`);
  });
}

// v0.2.46: 옆이 비면 서지 않고 미리 돌아가므로(stage2-3b-1-dodge), 이 검사는 '양쪽이 막혀 섰다가 한쪽이 열리면' 복구용 기다림·저속 우회를 본다.
//   왼쪽(−3m) 차는 처음부터, 오른쪽(+3m) 차는 9초 뒤 출발해 비켜 준다
test('[2-3b-1 보완] 기다림·우회 시작: 달려와서 멈춘 차 뒤 약 7m 에 서고, 1.5초 넘게 막힌(5m/s 미만) 뒤에만 옆으로 돌아간다(그 전에는 그대로)', () => {
  const { r, drv } = scene({ 'car-1': { s: 400, lat: 0 }, 'car-3': { s: 400, lat: 3, go: (tick) => tick >= 540 }, 'car-4': { s: 400, lat: -3 }, 'car-2': { s: 300, v: 40, ai: true } });
  let stopTick = null, crawlTick = null;
  for (let t = 0; t < 60 * 20; t++) {
    stepRace(r);
    if (stopTick === null && t > 30 && speed(r, 'car-2') < AI_PASS.crawlSpeed + 1) stopTick = r.tick; // 막힘 시작(5m/s 미만)
    assert.equal(drv['car-2'].plan.dodge, false, '양쪽이 막혀 서 있던 차는 선제 우회가 아니라 복구용 저속 우회');
    if (crawlTick === null && drv['car-2'].plan.crawl) crawlTick = r.tick;
    if (stopTick !== null && crawlTick === null && speed(r, 'car-2') < 0.3) {
      const gap = ahead(r, 'car-1', 'car-2') - 4.9;
      assert.ok(gap > 5 && gap < 9, `멈춘 차 뒤 빈 거리 ${gap.toFixed(2)}m`);
    }
  }
  assert.ok(stopTick !== null && crawlTick !== null);
  assert.ok(crawlTick - stopTick >= AI_PASS.stallTime * STEPS, `막힌 뒤 ${((crawlTick - stopTick) / 60).toFixed(2)}초에 우회 시작`);
  assert.ok(ahead(r, 'car-2', 'car-1') > 20, `지나감 ${ahead(r, 'car-2', 'car-1').toFixed(1)}m`);
  assert.equal(starts(r).length, 0);
  assert.equal(S(r, 'car-2').surface, 'asphalt');
});

test('[2-3b-1 보완] 양쪽이 막히면(멈춘 차 좌우 3m 에 차) 무리하게 들어가지 않고 뒤에서 기다린다', () => {
  const { r, drv } = scene({ 'car-1': { s: 400, lat: 0 }, 'car-3': { s: 400, lat: 3 }, 'car-4': { s: 400, lat: -3 }, 'car-2': { s: 300, v: 40, ai: true } });
  for (let t = 0; t < 60 * 15; t++) { stepRace(r); assert.equal(drv['car-2'].plan.crawl, false); assert.notEqual(drv['car-2'].plan.mode, 'pass'); }
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(ahead(r, 'car-1', 'car-2') > 4.9 + 3, '뒤에서 기다림');
  assert.ok(speed(r, 'car-2') < 0.3);
});

test('[2-3b-1 보완] 벽 쪽: 멈춘 차가 도로 가장자리에 있으면 벽 쪽으로 돌지 않고 안쪽으로만, 안쪽도 막히면 기다린다 (planPass)', () => {
  const p = poseAt(track, 300), hw = p.halfWidth, edge = hw - 1.5;
  const v = { x: p.x, y: p.y, heading: p.heading, forward: 0, s: 300, lateral: edge, yaw: 0 };
  const lead = { id: 'car-9', space: 7.1, speed: 0 };
  const stopped = Object.freeze({ id: 'car-9', ds: 12, space: 7.1, lateral: edge, speed: 0, aligned: true });
  const run = (traffic, n = 150) => { let plan = BASE_PLAN; for (let t = 1; t <= n; t++) plan = planPass(track, DEFAULT_CAR, t === 1 ? { ...v, forward: 5 } : v, traffic, lead, plan, t, 1); return plan; };
  // v0.2.46: 40m 앞 멈춘 차에 20m/s 로 달려오면 그 순간 선제 우회가 정해진다 (멈춘 상태로 1.5초 넘게 묶어 두면 끼임으로 보고 접는다 — 실제 경기에서는 계속 움직임)
  const far = Object.freeze({ ...stopped, ds: 40, space: 35.1 });
  const a = (() => { let plan = BASE_PLAN; for (let t = 1; t <= 2; t++) plan = planPass(track, DEFAULT_CAR, { ...v, forward: 20 }, [far], { ...lead, space: 35.1 }, plan, t, 1); return plan; })();
  assert.ok(a.mode === 'pass' && a.dodge, '돌아감 (v0.2.46: 달려오는 차는 선제 우회)');
  assert.equal(a.side, -1, '안쪽(−)으로 (바깥 ' + (edge + AI_PASS.offset).toFixed(1) + 'm 는 도로 한계 밖)');
  const b = run([stopped, Object.freeze({ id: 'car-8', ds: 12, space: 7.1, lateral: edge - AI_PASS.offset, speed: 0, aligned: true })]);
  assert.equal(b.crawl, false, '안쪽도 막히면 기다림');
  assert.equal(b.dodge, false);
  assert.equal(b.mode, 'line');
  const b2 = planPass(track, DEFAULT_CAR, { ...v, forward: 20 }, [far, Object.freeze({ ...far, id: 'car-8', lateral: edge - AI_PASS.offset })], { ...lead, space: 35.1 }, BASE_PLAN, 1, 1);
  assert.equal(b2.dodge, false, '40m 앞에서도 안쪽이 막히면 선제 우회 없음');
  assert.equal(b2.mode, 'line');
});

test('[2-3b-1 보완] 멈춘 차가 다시 출발해도 충돌 없음: 우회 전·우회 시작 직후·옆에 있을 때 다시 출발하는 경우 모두', () => {
  for (const after of [0.5, 2.2, 3.0, 4.0, 5.0, 6.0]) {
    const goAt = Math.round(after * STEPS) + 360; // 다가가 멈추는 데 약 6초
    const { r, drv } = scene({ 'car-1': { s: 400, lat: 0, go: (tick) => tick >= goAt }, 'car-2': { s: 300, v: 40, ai: true } });
    let crawled = false;
    for (let t = 0; t < 60 * 20; t++) { stepRace(r); crawled ||= drv['car-2'].plan.crawl; }
    assert.equal(starts(r).length, 0, `다시 출발 ${after}초: 접촉 없음`);
    assert.equal(S(r, 'car-2').surface, 'asphalt');
    assert.ok(speed(r, 'car-2') > 20, `다시 출발 ${after}초: AI 도 다시 달림 (${speed(r, 'car-2').toFixed(1)}m/s, 우회 ${crawled})`);
  }
});

test('[2-3b-1 보완] 스핀 중·달리는 중에는 우회를 시작하지 않고, 서 있는 차(출발 칸)는 기다림 대상이 아니다 (planPass)', () => {
  const p = poseAt(track, 300);
  const stoppedAhead = [Object.freeze({ id: 'car-9', ds: 12, space: 7.1, lateral: 0, speed: 0, aligned: true })];
  const lead = { id: 'car-9', space: 7.1, speed: 0 };
  const run = (v0, n) => { let plan = BASE_PLAN; for (let t = 1; t <= n; t++) plan = planPass(track, DEFAULT_CAR, t === 1 ? { ...v0, forward: 5 } : v0, stoppedAhead, lead, plan, t, 1); return plan; };
  const still = { x: p.x, y: p.y, heading: p.heading, forward: 0, s: 300, lateral: 0, yaw: 0 };
  // v0.2.46: 40m 앞 멈춘 차에 20m/s 로 달려오는 중 옆이 비어 있으면 바로 선제 우회 (기다리지 않음). 스핀 중에는 시작하지 않음
  const farAhead = [Object.freeze({ ...stoppedAhead[0], ds: 40, space: 35.1 })];
  const dodgeRun = (v0) => planPass(track, DEFAULT_CAR, { ...v0, forward: 20 }, farAhead, { ...lead, space: 35.1 }, BASE_PLAN, 1, 1);
  const d1 = dodgeRun(still);
  assert.ok(d1.mode === 'pass' && d1.dodge && !d1.crawl, '달려오는 중 옆이 비면 선제 우회');
  assert.equal(dodgeRun({ ...still, yaw: 2 }).dodge, false, '스핀 중 선제 우회 없음');
  // 12m 앞(빈 거리 7.1m)은 5m/s 로도 옆으로 비켜 끝낼 거리가 모자람(조향 목표점 거리 8m 이상) → 선제 우회 없이 기존 기다림 규칙
  const d0 = run(still, 1);
  assert.equal(d0.dodge, false, '가까우면 선제 우회 안 함');
  assert.equal(d0.wait, 'car-9', '멈춘 차 뒤에서 기다림');
  // 서서히 다가와 이미 선 차(출발 뒤 달린 거리로 기다림 대상, 5m/s 넘지 않음) → 1.5초 뒤 저속 우회 (복구 경로)
  const run2 = (v0, n) => { let plan = BASE_PLAN; for (let t = 1; t <= n; t++) plan = planPass(track, DEFAULT_CAR, v0, stoppedAhead, lead, plan, t, 1); return plan; };
  const moved = { ...still, dist: 5 };
  assert.equal(run2(moved, 80).crawl, false, '1.5초 전');
  assert.equal(run2(moved, 100).crawl, true, '1.5초 뒤');
  assert.equal(run2(moved, 100).dodge, false, '선 뒤에는 선제 우회가 아니라 복구용 저속 우회');
  // 스핀 중이면 세지 않음
  assert.equal(run2({ ...moved, yaw: 2 }, 200).crawl, false, '스핀 중');
  // 처음부터 서 있던 차(달려오지 않음): 출발 칸처럼 기다림 대상 아님
  let plan = BASE_PLAN;
  for (let t = 1; t <= 200; t++) plan = planPass(track, DEFAULT_CAR, still, stoppedAhead, lead, plan, t, 1);
  assert.equal(plan.wait, null);
  assert.equal(plan.crawl, false);
});
