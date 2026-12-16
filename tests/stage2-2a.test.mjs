// 2단계 2-2a 기본 AI (화면 없이 실행). AI는 사람과 같은 입력 프레임만 내고, 차는 플레이어와 같은 물리로 움직인다.
// 팀 속도 계수(2-2b)는 stage2-2b 에서 검사한다(이 파일은 계수 1 = 기본값). 아직 없는 것: 차끼리 충돌·추월(2-3). 그래서 AI 차끼리 겹쳐 지나갈 수 있다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver, raceStandings, raceView, goTickOf, gridSlotStart, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createAiDriver, aiDecide, AI_BASIC } from '../js/sim/ai.js';
import { createTestDriver } from './helpers/driver.mjs';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const GO = goTickOf();
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function aiRace(opts = {}) {
  const r = createRace(track, opts);
  for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track));
  return r;
}

test('[2-2a] AI 운전자 모양: type ai, 입력 프레임 규격(조향 −1~1·가속·제동 0~1), peek 은 상태를 바꾸지 않고 commit 에서만 순번이 오른다', () => {
  const r = createRace(track, { startLights: false });
  const d = createAiDriver(PLAYER_ID, track);
  assert.equal(d.type, 'ai');
  assert.equal(d.carId, PLAYER_ID);
  const view = { carId: PLAYER_ID, tick: 1, state: sessionView(r.byId[PLAYER_ID].session) };
  const a = d.peek(view), b = d.peek(view);
  assert.deepEqual(a, b);
  assert.equal(a.kind, 'set');
  assert.equal(a.seq, 1);
  assert.equal(a.recover, 0);
  d.commit();
  assert.equal(d.peek({ ...view, tick: 2 }).seq, 2);
  assert.equal(d.next({ ...view, tick: 2 }).seq, 2);
  assert.equal(d.peek({ ...view, tick: 3 }).seq, 3);
  // 경기 안에서 여러 상태를 돌며 값 범위 확인
  setDriver(r, PLAYER_ID, createAiDriver(PLAYER_ID, track));
  for (let t = 0; t < 600; t++) {
    const v = sessionView(r.byId[PLAYER_ID].session);
    const o = aiDecide(track, DEFAULT_CAR, v);
    assert.ok(o.steer >= -1 && o.steer <= 1 && o.throttle >= 0 && o.throttle <= 1 && o.brake >= 0 && o.brake <= 1);
    assert.ok(!(o.throttle > 0 && o.brake > 0), '가속·제동 동시 없음');
    stepRace(r);
  }
});

test('[2-2a] 판단은 자기 차 상태와 코스만 본다: 같은 상태면 같은 입력, 상태 객체를 바꾸지 않음, 난수·시계·화면 없음', () => {
  const s = createSession(track, { start: gridSlotStart(track, 3) });
  const v = sessionView(s);
  const snap = JSON.stringify(v);
  assert.deepEqual(aiDecide(track, DEFAULT_CAR, v), aiDecide(track, DEFAULT_CAR, JSON.parse(snap)));
  assert.equal(JSON.stringify(v), snap);
  const src = read('js/sim/ai.js').replace(/\/\/.*$/gm, ''); // 주석 빼고 코드만
  assert.doesNotMatch(src, /Math\.random|Date\.now|performance|window|document|requestAnimationFrame/);
  assert.doesNotMatch(src, /race\.|byId|cars\b/, '다른 차 정보를 읽지 않음');
  assert.doesNotMatch(src, /stepCar|\.car\.(vx|vy|x|y)\s*=/, '차를 직접 움직이지 않음');
  for (const k of Object.keys(AI_BASIC)) assert.equal(typeof AI_BASIC[k], 'number');
  assert.ok(Object.isFrozen(AI_BASIC));
});

test('[2-2a] AI 8대 10랩: 모두 완주, 복구 0, 잔디 0, 랩 10개씩(중복 없음), 2랩부터 랩 시간 37~40초', () => {
  const r = aiRace();
  const grass = new Map(r.cars.map((c) => [c.id, 0]));
  while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 10) {
    stepRace(r);
    for (const c of r.cars) {
      if (c.session.surface === 'grass') grass.set(c.id, grass.get(c.id) + 1);
      if (!c.finished) assert.ok(c.session.lap <= 10);
    }
  }
  assert.equal(r.finishOrder.length, 8, `완주 ${r.finishOrder.length}대 (순번 ${r.tick})`);
  for (const c of r.cars) {
    assert.equal(c.session.recoveries, 0, `${c.id} 복구`);
    assert.equal(grass.get(c.id), 0, `${c.id} 잔디`);
    assert.equal(c.session.lapTimes.length, 10, `${c.id} 랩 수`);
    for (const t of c.session.lapTimes.slice(1)) assert.ok(t > 37 && t < 40, `${c.id} 랩 ${t}`);
  }
  // 충돌·팀 계수가 없어 모두 같은 AI·같은 차 → 출발 칸 순서대로 완주 (플레이어 자리 car-0 도 AI로 달림)
  assert.deepEqual(r.finishOrder, [...RIVAL_IDS, PLAYER_ID]);
});

test('[2-2a] 같은 경기·같은 입력이면 같은 결과 (재현), 경기 시드가 달라도 AI는 난수를 쓰지 않아 같다', () => {
  const run = (seed) => {
    const r = aiRace({ seed, laps: 2 });
    while (r.finishOrder.length < 8) stepRace(r);
    return JSON.stringify({ v: raceView(r), st: raceStandings(r) });
  };
  assert.equal(run(1), run(1));
  assert.equal(run(1), run(99));
});

test('[2-2a] 출발 신호 전에는 AI 차도 움직이지 않고, 361번 계산부터 출발한다', () => {
  const r = aiRace();
  const at = () => r.cars.map((c) => `${c.session.car.x},${c.session.car.y},${c.session.dist}`).join('|');
  const p0 = at();
  for (let t = 1; t <= GO; t++) { stepRace(r); assert.equal(at(), p0, `순번 ${t}`); }
  stepRace(r);
  for (const c of r.cars) assert.ok(c.session.dist > 0, `${c.id} 361에서 출발`);
});

test('[2-2a] AI 차의 계산 = 같은 출발 칸 단독 세션에 같은 AI 입력을 넣은 결과 (경기 안에서 다른 물리를 쓰지 않음)', () => {
  const r = aiRace({ startLights: false, contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  for (let t = 1; t <= 1800; t++) stepRace(r);
  const c = r.byId[RIVAL_IDS[3]];
  const solo = createSession(track, { carId: c.id, start: gridSlotStart(track, c.slot) });
  for (let t = 1; t <= 1800; t++) stepSession(solo, makeInputFrame({ carId: c.id, tick: t, seq: t, ...aiDecide(track, DEFAULT_CAR, sessionView(solo)) }));
  for (const k of ['x', 'y', 'heading', 'vx', 'vy', 'steer']) assert.equal(c.session.car[k], solo.car[k], k);
  assert.equal(c.session.dist, solo.dist);
});

test('[2-2a] 제어권 교체: 사람 → AI → 사람으로 바꿔도 위치·속도·랩이 그대로 이어지고, AI가 운전을 이어받는다', () => {
  const r = createRace(track, { startLights: false, contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const me = r.byId[PLAYER_ID];
  const decide = createTestDriver(track, DEFAULT_CAR);
  for (let t = 0; t < 600; t++) { h.setInput(decide(me.session)); stepRace(r); }
  const before = { ...me.session.car, lap: me.session.lap, dist: me.session.dist };
  setDriver(r, PLAYER_ID, createAiDriver(PLAYER_ID, track));
  assert.deepEqual({ ...me.session.car, lap: me.session.lap, dist: me.session.dist }, before, '교체 순간 상태 그대로');
  for (let t = 0; t < 60 * 50; t++) stepRace(r);
  assert.ok(me.session.lap >= 1 && me.session.dist > before.dist + 1500, 'AI가 이어서 주행');
  assert.equal(me.session.recoveries, 0);
  setDriver(r, PLAYER_ID, h);
  assert.deepEqual(r.controlLog.slice(-2).map((e) => `${e.from}>${e.to}`), ['human>ai', 'ai>human']);
});

// 놓인 자리를 바꾼다 (검사 전용: 코스 밖·반대 방향 등)
function placeCar(s, sAt, lateral, dh, speed = 0) {
  const p = poseAt(track, sAt);
  const h = p.heading;
  Object.assign(s.car, { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h + dh, vx: Math.cos(h + dh) * speed, vy: Math.sin(h + dh) * speed });
  const q = project(track, s.car.x, s.car.y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}

test('[2-2a] 코스 밖·반대 방향·벽으로 달리는 상태에서도 코스로 돌아와 정방향으로 달린다 (필요하면 기존 막힘 자동 복구, 제안)', () => {
  const cases = [
    ['반대 방향', 500, 0, Math.PI, 0],
    ['오른쪽 잔디, 바깥을 봄', 800, 14, Math.PI / 2, 0],
    ['왼쪽 잔디', 1200, -15, -0.3, 0],
    ['216km/h로 벽 쪽', 300, 0, 0.6, 60],
  ];
  for (const [name, sAt, lat, dh, sp] of cases) {
    const r = createRace(track, { startLights: false, contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
    const me = r.byId[PLAYER_ID];
    setDriver(r, PLAYER_ID, createAiDriver(PLAYER_ID, track));
    placeCar(me.session, sAt, lat, dh, sp);
    const d0 = me.session.dist;
    for (let t = 0; t < 60 * 30; t++) stepRace(r);
    const v = sessionView(me.session);
    assert.ok(me.session.dist - d0 > 500, `${name}: 30초에 정방향 ${(me.session.dist - d0).toFixed(0)}m`);
    assert.equal(v.surface, 'asphalt', name);
    assert.ok(me.session.recoveries <= 1, `${name}: 복구 ${me.session.recoveries}회`);
  }
});

test('[2-2a] 파일 규칙: ai.js 는 sim 안 순수 계산(입력 프레임·코스·차 수치만 불러옴), 화면은 AI 결과를 그리기만 한다', () => {
  const src = read('js/sim/ai.js');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['./input-frame.js', './params.js', './track.js']);
  const main = read('js/main.js');
  assert.match(main, /createAiDriver\(c\.id, track[,)]/); // 2-2b부터 { pace } 를 함께 넘긴다
  assert.match(main, /if \(!c\.isPlayer\) setDriver\(race, c\.id, createAiDriver/);
});

// ===== Codex v0.2.31 검토 P2: 직선에서 코스 반대 방향으로 고속 주행하면 sin(방향 차이) ≈ 0 이라 조향하지 않고 역주행 가속을 이어감
test('[2-2a 보완 P2] Codex 재현: s=500m 중앙선, 정반대 방향, 45m/s → 감속하고 돌아서서 정방향 복귀 (복구 없이)', () => {
  const r = createRace(track, { startLights: false });
  const me = r.byId[PLAYER_ID];
  setDriver(r, PLAYER_ID, createAiDriver(PLAYER_ID, track));
  placeCar(me.session, 500, 0, Math.PI, 45);
  const d0 = me.session.dist;
  let minD = 0;
  // 허용: 45m/s 제동 거리(AI 제동 계획 85% 기준 58m) + 30m
  const allow = -((45 * 45) / (2 * AI_BASIC.brakeMargin * DEFAULT_CAR.brakeDecel) + 30);
  for (let t = 1; t <= 600; t++) { stepRace(r); minD = Math.min(minD, me.session.dist - d0); if (t === 300) assert.ok(me.session.dist - d0 > allow, `5초 ${(me.session.dist - d0).toFixed(0)}m (고치기 전 −293m)`); }
  assert.ok(me.session.dist - d0 > minD + 20, `10초 ${(me.session.dist - d0).toFixed(0)}m, 돌아선 지점 ${minD.toFixed(0)}m (고치기 전 10초 −576m)`);
  assert.ok(me.session.dist - d0 > -20, `10초 ${(me.session.dist - d0).toFixed(0)}m: 출발 지점 근처까지 돌아옴`);
  assert.ok(minD > allow, `가장 뒤로 간 거리 ${minD.toFixed(0)}m (허용 ${allow.toFixed(0)}m)`);
  assert.equal(me.session.recoveries, 0);
  assert.ok(sessionView(me.session).forward > 10, '정방향으로 달림');
});

test('[2-2a 보완 P2] 코스 위치 3곳(직선·곡선) × 각도 7개(115~245°) × 옆 −5·0·+5m × 속도 0·20·45·70m/s: 10초 안에 복구 없이 정방향 복귀, 뒤로 간 거리 ≤ 제동 거리 + 30m', () => {
  let n = 0;
  for (const sAt of [500, 1200, 1800]) {
    for (const dh of [Math.PI, Math.PI - 0.05, Math.PI + 0.05, Math.PI - 0.3, Math.PI + 0.3, 2.0, -2.0]) {
      for (const lat of [-5, 0, 5]) {
        for (const sp of [0, 20, 45, 70]) {
          const r = createRace(track, { startLights: false });
          const me = r.byId[PLAYER_ID];
          setDriver(r, PLAYER_ID, createAiDriver(PLAYER_ID, track));
          placeCar(me.session, sAt, lat, dh, sp);
          const d0 = me.session.dist;
          let minD = 0;
          for (let t = 0; t < 600; t++) { stepRace(r); minD = Math.min(minD, me.session.dist - d0); }
          const name = `s ${sAt}m 각도 ${(dh * 180 / Math.PI).toFixed(0)}° 옆 ${lat}m ${sp}m/s`;
          const allow = -((sp * sp) / (2 * AI_BASIC.brakeMargin * DEFAULT_CAR.brakeDecel) + 30);
          let da = me.session.car.heading - poseAt(track, me.session.s).heading;
          while (da > Math.PI) da -= 2 * Math.PI;
          while (da < -Math.PI) da += 2 * Math.PI;
          assert.equal(me.session.recoveries, 0, `${name}: 복구`);
          assert.ok(minD >= allow, `${name}: 뒤로 ${minD.toFixed(0)}m (허용 ${allow.toFixed(0)}m)`);
          assert.ok(Math.abs(da) < Math.PI / 4 && sessionView(me.session).forward > 5, `${name}: 정방향 아님 (방향 차 ${da.toFixed(2)})`);
          assert.ok(me.session.dist - d0 > minD + 20, `${name}: 돌아선 뒤 20m 이상 전진`);
          n++;
        }
      }
    }
  }
  assert.equal(n, 252);
});

test('[2-2a 보완 P2] 정상 주행에는 영향 없음: 방향 돌리기를 끈 설정과 8대 2랩 결과가 비트까지 같다', () => {
  const run = (cfg) => {
    const r = createRace(track, { laps: 2 });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { cfg }));
    while (r.finishOrder.length < 8) stepRace(r);
    return JSON.stringify(raceView(r));
  };
  assert.equal(run(AI_BASIC), run({ ...AI_BASIC, turnAngle: Infinity }));
});
