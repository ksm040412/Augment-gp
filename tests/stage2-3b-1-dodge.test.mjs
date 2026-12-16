// 2-3b-1 후속 (v0.2.46): 정지·극저속 차 선제 우회. 화면 없이 경기 계산만으로 검사한다.
// 옆 우회 라인이 안전하면 멈춘 차 앞에서 서지 않고 미리 옆으로 옮겨 필요한 만큼만 감속해 지나간다.
// 옆이 막히거나 옆 줄 뒤에서 빠른 차가 오면 따라가기·기다림 규칙으로 안전하게 감속·정지하고, 열리면 다시 간다.
// 선제 우회를 끈 설정(AI_PASS.dodge 0)은 v0.2.45 규칙 그대로다(수정 전 비교).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver } from '../js/sim/race.js';
import { createAiDriver, AI_PASS } from '../js/sim/ai.js';
import { racePaces } from '../js/ui/race-setup.js';
import { measure } from '../tools/stop-measure.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEPS = 60;
const OFF = Object.freeze({ ...AI_PASS, dodge: 0 });

function place(s, sAt, lateral, dh = 0, speed = 0) {
  const p = poseAt(track, sAt), h = p.heading;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(h + dh) * speed, vy: Math.sin(h + dh) * speed, steer: 0 });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
// 조작 운전자: input(tick) → { throttle, steer }
const scripted = (id, input = () => ({})) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, steer: 0, throttle: 0, brake: 0, ...input(tick) }), commit() { q += 1; }, release() {} }; };
// 장면: 출발 신호 없음, 쓰지 않는 차는 코스 반대편(1300m~)에 세워 둔다. ai: true 면 AI, 아니면 조작 운전자
function scene(cars, pass = AI_PASS) {
  const r = createRace(track, { startLights: false });
  const drv = {};
  r.cars.forEach((c, k) => { place(c.session, 1300 + 30 * k, 0); setDriver(r, c.id, scripted(c.id)); });
  for (const [id, o] of Object.entries(cars)) {
    place(r.byId[id].session, o.s, o.lat ?? 0, (o.deg ?? 0) * Math.PI / 180, o.v ?? 0);
    if (o.ai) { drv[id] = createAiDriver(id, track, { pace: 1, pass }); setDriver(r, id, drv[id]); }
    else setDriver(r, id, scripted(id, o.input));
  }
  return { r, drv };
}
const S = (r, id) => r.byId[id].session;
const speed = (r, id) => Math.hypot(S(r, id).car.vx, S(r, id).car.vy);
const starts = (r) => r.contact.log.filter((e) => e.type === 'start');
const ahead = (r, a, b) => deltaS(track, S(r, b).s, S(r, a).s); // a 가 b 보다 코스 방향으로 몇 m 앞

// 경기를 n 계산 돌리며 AI 마다 최저 속력·완전 정지(0.5m/s 미만 0.25초 이상) 횟수·선제 우회·저속 우회를 센다
function runScene(r, drv, n, until = null) {
  const m = {};
  for (const id of Object.keys(drv)) m[id] = { minV: Infinity, run: 0, stops: 0, dodged: false, crawled: false };
  for (let t = 0; t < n; t++) {
    stepRace(r);
    for (const [id, d] of Object.entries(drv)) {
      const v = speed(r, id), x = m[id];
      x.minV = Math.min(x.minV, v);
      x.run = v < 0.5 ? x.run + 1 : 0;
      if (x.run === 15) x.stops += 1;
      x.dodged ||= d.plan.dodge;
      x.crawled ||= d.plan.crawl;
    }
    if (until && until(r)) break;
  }
  return m;
}

test('[2-3b-1 후속] 설정: 선제 우회 값은 숫자(제안), 일반 추월·기다림 뒤 우회 값은 그대로', () => {
  for (const k of ['dodge', 'dodgeRate', 'dodgeMargin', 'dodgeRear']) assert.equal(typeof AI_PASS[k], 'number', k);
  assert.equal(AI_PASS.dodge, 1);
  assert.equal(AI_PASS.minSpeed, 30);
  assert.equal(AI_PASS.press, 0.5);
  assert.equal(AI_PASS.stallTime, 1.5);
  assert.equal(AI_PASS.crawlSpeed, 4);
  assert.ok(Math.abs(AI_PASS.stopSpeed - 10 / 3.6) < 1e-12);
});

// 1전 기본 출발 칸, 플레이어 정지, 출발 신호 뒤 180초: 수정 전(선제 우회 끔 = v0.2.45) 과 비교
for (const diff of ['easy', 'normal', 'hard']) {
  test(`[2-3b-1 후속] 기본 출발 칸 플레이어 정지 (1전 ${diff}, 신호 뒤 180초): 옆이 빈 정지 0회, 접촉·스핀·복구 0, 수정 전보다 최장 정지 짧고 랩 같거나 많음`, { timeout: 120000 }, () => {
    const before = measure(diff, 180, { pass: OFF });
    const after = measure(diff, 180);
    console.log(`  ${diff} 수정 전: 최장 정지 ${before.maxStop}s · 정지 ${before.stops}(빈 옆 ${before.freeStops}/막힘 ${before.blockedStops}/기타 ${before.otherStops}) · 통과 ${before.passes} · 접촉 ${before.contacts} · 스핀 ${before.spins} · 복구 ${before.recoveries} · 랩 ${before.laps.join(',')}`);
    console.log(`  ${diff} 수정 후: 최장 정지 ${after.maxStop}s · 정지 ${after.stops}(빈 옆 ${after.freeStops}/막힘 ${after.blockedStops}/기타 ${after.otherStops}) · 통과 ${after.passes} · 접촉 ${after.contacts} · 스핀 ${after.spins} · 복구 ${after.recoveries} · 랩 ${after.laps.join(',')}`);
    assert.ok(before.freeStops > 0, '수정 전에는 옆이 빈데도 선 정지가 있었다 (재현)');
    assert.equal(after.freeStops, 0, '옆이 빈 정지 없음');
    assert.ok(after.maxStop < before.maxStop, `최장 정지 ${before.maxStop} → ${after.maxStop}`);
    assert.equal(after.contacts, 0); assert.equal(after.spins, 0); assert.equal(after.recoveries, 0);
    after.laps.forEach((l, k) => assert.ok(l >= before.laps[k], `완료 랩 ${before.laps[k]} → ${l}`));
    assert.ok(after.passes >= before.passes, `멈춘 플레이어 지나감 ${before.passes} → ${after.passes}`);
  });
}

test('[2-3b-1 후속] 옆이 빈 멈춘 차 하나: 서지 않고 미리 옆으로 옮겨 지나간다 (40·60m/s, 옆 거리 0·±1.5, 수정 전은 섰다가 저속 우회)', () => {
  for (const v of [40, 60]) for (const lat of [0, 1.5, -1.5]) {
    const a = scene({ 'car-1': { s: 500, lat }, 'car-2': { s: 300, v, ai: true } });
    const m = runScene(a.r, a.drv, 30 * STEPS, (r) => ahead(r, 'car-2', 'car-1') > 10)['car-2'];
    const b = scene({ 'car-1': { s: 500, lat }, 'car-2': { s: 300, v, ai: true } }, OFF);
    const mb = runScene(b.r, b.drv, 30 * STEPS, (r) => ahead(r, 'car-2', 'car-1') > 10)['car-2'];
    assert.ok(ahead(a.r, 'car-2', 'car-1') > 10, `${v}m/s·${lat}: 지나감`);
    assert.equal(starts(a.r).length, 0, `${v}m/s·${lat}: 접촉 없음`);
    assert.equal(m.stops, 0, `${v}m/s·${lat}: 완전 정지 없음 (최저 ${(m.minV * 3.6).toFixed(1)}km/h)`);
    assert.ok(m.dodged && !m.crawled, '선제 우회로 (저속 우회 아님)');
    assert.equal(S(a.r, 'car-2').surface, 'asphalt');
    console.log(`  ${v}m/s·옆 ${lat}: 수정 전 최저 ${(mb.minV * 3.6).toFixed(1)}km/h·정지 ${mb.stops} → 수정 후 최저 ${(m.minV * 3.6).toFixed(1)}km/h·정지 ${m.stops}, ${(a.r.tick / STEPS).toFixed(2)}초에 지나감 (수정 전 ${(b.r.tick / STEPS).toFixed(2)}초)`);
  }
});

test('[2-3b-1 후속] 옆 줄 뒤에서 빠른 차가 오면 들어가지 않고 감속, 그 차가 지나간 뒤 돌아 지나간다 (접촉 없음)', () => {
  // 오른쪽(+3m)은 멈춘 차로 막힘, 왼쪽(−3m) 줄 뒤에서 car-3 이 60m/s 로 온다
  const { r, drv } = scene({ 'car-1': { s: 500, lat: 0 }, 'car-4': { s: 500, lat: 3 }, 'car-3': { s: 360, lat: -3, v: 60, input: () => ({ throttle: 1 }) }, 'car-2': { s: 400, v: 40, ai: true } });
  // 주변 차 요약은 내 뒤 30m 까지만 보인다(contact.js nearbyTraffic). 그보다 멀 때 시작한 우회는 그 차가 보이면 바로 접는다
  let late = 0, sawDodge = false;
  for (let t = 0; t < 25 * STEPS && !(ahead(r, 'car-2', 'car-1') > 10); t++) {
    stepRace(r);
    const d = ahead(r, 'car-3', 'car-2');
    sawDodge ||= drv['car-2'].plan.dodge;
    if (drv['car-2'].plan.dodge && d < -5 && d > -28) late += 1; // 보이는 빠른 차가 아직 뒤에 있는데 우회 줄에 남아 있음
  }
  console.log(`  빠른 차 보인 뒤 우회 유지 ${late}계산, 우회 시도 ${sawDodge}, 접촉 ${starts(r).length}`);
  assert.ok(late <= 1, `빠른 차가 보이면 곧바로 접는다 (${late}계산)`);
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(ahead(r, 'car-2', 'car-1') > 10, '그 뒤 지나감');
});

test('[2-3b-1 후속] 양쪽이 막히면 안전하게 서고, 한쪽이 열리면 다시 간다 (접촉 없음)', () => {
  const { r, drv } = scene({ 'car-1': { s: 500, lat: 0 }, 'car-3': { s: 500, lat: 3, input: (t) => ({ throttle: t >= 600 ? 0.6 : 0 }) }, 'car-4': { s: 500, lat: -3 }, 'car-2': { s: 300, v: 50, ai: true } });
  const m = runScene(r, drv, 25 * STEPS, (rr) => ahead(rr, 'car-2', 'car-1') > 10)['car-2'];
  assert.equal(starts(r).length, 0, '접촉 없음');
  assert.ok(m.stops >= 1, '막혀서 섰다 (정상)');
  assert.ok(ahead(r, 'car-2', 'car-1') > 10, '열린 뒤 지나감');
  assert.equal(S(r, 'car-2').surface, 'asphalt');
});

test('[2-3b-1 후속] 선제 우회 중 멈춘 차가 다시 출발해도 충돌 없음 (다가오는 중·옮기는 중·옆에 있을 때)', () => {
  for (const at of [0.5, 1.5, 2.5, 3.0, 3.5, 4.0, 5.0]) {
    const goAt = Math.round(at * STEPS);
    const { r, drv } = scene({ 'car-1': { s: 500, lat: 0, input: (t) => ({ throttle: t >= goAt ? 0.5 : 0 }) }, 'car-2': { s: 300, v: 60, ai: true } });
    runScene(r, drv, 15 * STEPS);
    assert.equal(starts(r).length, 0, `${at}초에 다시 출발: 접촉 없음`);
    assert.ok(speed(r, 'car-2') > 20, `${at}초: AI 도 계속 달림 (${speed(r, 'car-2').toFixed(1)}m/s)`);
    assert.equal(S(r, 'car-2').surface, 'asphalt');
  }
});

test('[2-3b-1 후속] 여러 AI 가 같은 빈 공간으로 다가와도 접촉 없이 모두 지나간다 (줄지어 3대·엇갈린 2대·멈춘 줄)', () => {
  const cases = {
    '줄 3대': { 'car-1': { s: 600, lat: 0 }, 'car-2': { s: 400, v: 50, ai: true }, 'car-3': { s: 375, v: 50, ai: true }, 'car-4': { s: 350, v: 50, ai: true } },
    '엇갈린 2대': { 'car-1': { s: 600, lat: 0 }, 'car-2': { s: 400, lat: -1.5, v: 45, ai: true }, 'car-3': { s: 390, lat: 1.5, v: 45, ai: true } },
    '멈춘 줄 2대': { 'car-1': { s: 600, lat: 0 }, 'car-5': { s: 607, lat: 0.3 }, 'car-2': { s: 400, v: 50, ai: true }, 'car-3': { s: 370, v: 50, ai: true } },
  };
  for (const [name, cars] of Object.entries(cases)) {
    const { r, drv } = scene(cars);
    const ids = Object.keys(drv);
    const m = runScene(r, drv, 40 * STEPS, (rr) => ids.every((id) => ahead(rr, id, 'car-1') > 15));
    assert.equal(starts(r).length, 0, `${name}: 접촉 없음`);
    for (const id of ids) { assert.ok(ahead(r, id, 'car-1') > 15, `${name} ${id}: 지나감`); assert.equal(S(r, id).surface, 'asphalt'); }
    console.log(`  ${name}: ${ids.map((id) => `${id} 최저 ${(m[id].minV * 3.6).toFixed(1)}km/h·정지 ${m[id].stops}·${m[id].dodged ? '선제' : m[id].crawled ? '저속' : '없음'}`).join(' / ')}, ${(r.tick / STEPS).toFixed(1)}초`);
  }
});

test('[2-3b-1 후속] 멈춘 차가 없는 경기는 선제 우회를 끈 설정과 비트까지 같다 (8대 AI, 1전 보통, 90초)', { timeout: 60000 }, () => {
  const paces = racePaces({ round: 1, difficulty: 'normal' });
  const runRace = (pass) => {
    const r = createRace(track, {});
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: c.isPlayer ? 1 : paces[c.id], pass }));
    for (let t = 0; t < 90 * STEPS; t++) stepRace(r);
    return r.cars.map((c) => [c.id, c.session.car.x, c.session.car.y, c.session.car.heading, c.session.lap, c.session.dist]);
  };
  assert.deepEqual(runRace(AI_PASS), runRace(OFF));
});
