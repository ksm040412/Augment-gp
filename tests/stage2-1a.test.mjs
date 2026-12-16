// 2단계 2-1a: 차량 8대·고유 ID, 운전자(제어권) 분리와 교체, 플레이어 8번 출발 그리드, 시드 난수 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, project } from '../js/sim/track.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import {
  createRace as createRaceBase, stepRace, setDriver, raceView, gridOrder, gridSlotStart, carsOverlap,
  RACE_CARS, PLAYER_ID, RIVAL_IDS, PLAYER_GRID_SLOT, GRID,
} from '../js/sim/race.js';
import { createHumanDriver, createRecordedDriver, createStationaryDriver } from '../js/sim/drivers.js';
import { createRng, nextFloat, streamSeed, rngState, restoreRng } from '../js/sim/rng.js';
import { createTestDriver } from './helpers/driver.mjs';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
// 2-1a 구조 검사는 출발 신호 없이 바로 주행하는 경기로 한다 (2-1b 신호는 tests/stage2-1b.test.mjs)
const createRace = (t, o = {}) => createRaceBase(t, { startLights: false, ...o });
const decide = createTestDriver(track, P);

// 검사 전용 운전자: 자동 운전 검사기를 운전자 모양으로 감싼다 (게임 AI 아님)
function botDriver(race, carId) {
  let seq = 0;
  return {
    type: 'test-bot', carId,
    peek({ tick }) { return makeInputFrame({ carId, tick, seq: seq + 1, ...decide(race.byId[carId].session) }); },
    commit() { seq += 1; },
  };
}
// 차 상태 비교용: 세션 전체(코스 참조 제외)
const carState = (race, id) => { const { track: _t, ...rest } = race.byId[id].session; return JSON.parse(JSON.stringify(rest)); };
const run = (race, n) => { for (let i = 0; i < n; i++) stepRace(race); return race; };

test('차량 8대, ID가 모두 다르고 매번 같다', () => {
  const a = createRace(track), b = createRace(track, { seed: 99 });
  assert.equal(a.cars.length, RACE_CARS);
  const ids = a.cars.map((c) => c.id);
  assert.equal(new Set(ids).size, 8);
  assert.deepEqual(b.cars.map((c) => c.id), ids, '시드가 달라도 같은 ID·같은 그리드');
  assert.deepEqual([...ids].sort(), ['car-0', ...RIVAL_IDS].sort());
  for (const c of a.cars) assert.equal(c.session.carId, c.id, '세션의 차량 ID = 항목 ID');
  run(a, 120);
  setDriver(a, 'car-3', createHumanDriver('car-3'));
  run(a, 60);
  assert.deepEqual(a.cars.map((c) => c.id), ids, '계산·제어권 교체 뒤에도 ID와 순서가 그대로');
  assert.ok(Object.isFrozen(RIVAL_IDS));
});

test('플레이어는 8번 칸, 경쟁 차량은 시즌 시작 순서대로 1~7번 칸', () => {
  const r = createRace(track);
  assert.equal(PLAYER_GRID_SLOT, 8);
  assert.equal(r.byId[PLAYER_ID].slot, 8);
  assert.ok(r.byId[PLAYER_ID].isPlayer);
  assert.deepEqual(r.cars.slice(0, 7).map((c) => c.id), [...RIVAL_IDS]);
  assert.deepEqual(r.cars.map((c) => c.slot), [1, 2, 3, 4, 5, 6, 7, 8]);
  const order = ['car-5', 'car-2', 'car-7', 'car-1', 'car-6', 'car-3', 'car-4'];
  const r2 = createRace(track, { order });
  assert.deepEqual(r2.cars.map((c) => c.id), [...order, PLAYER_ID], '다른 순서를 주면 그 순서, 플레이어는 여전히 8번');
  assert.throws(() => gridOrder(['car-1', 'car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6']));
  assert.throws(() => gridOrder(['car-0', 'car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6']));
  assert.throws(() => gridOrder(RIVAL_IDS.slice(0, 6)));
});

test('그리드: 서로 겹치지 않고, 모두 아스팔트 위·결승선 뒤·정방향, 번호 순서대로 앞에서 뒤', () => {
  const r = createRace(track);
  const views = r.cars.map((c) => ({ ...c.session.car, s: c.session.s, slot: c.slot, ses: c.session }));
  for (let i = 0; i < views.length; i++) {
    for (let j = i + 1; j < views.length; j++) {
      assert.equal(carsOverlap(views[i], views[j]), false, `${i + 1}번 칸과 ${j + 1}번 칸 겹침`);
      const d = Math.hypot(views[i].x - views[j].x, views[i].y - views[j].y);
      assert.ok(d > 5, `${i + 1}·${j + 1}번 칸 중심 거리 ${d.toFixed(2)}m`);
    }
  }
  for (const v of views) {
    assert.equal(v.ses.surface, 'asphalt');
    assert.ok(Math.abs(v.ses.lateral) + 1 <= v.ses.halfWidth, '차 폭까지 도로 안');
    assert.equal(v.ses.started, false, '결승선을 아직 넘지 않음');
    assert.ok(v.s > track.length - 80 && v.s < track.length, `결승선 뒤 ${(track.length - v.s).toFixed(1)}m`);
    const p = project(track, v.x, v.y);
    const dh = Math.abs(Math.atan2(Math.sin(v.heading - track.heading[p.index]), Math.cos(v.heading - track.heading[p.index])));
    assert.ok(dh < (5 * Math.PI) / 180, '진행 방향을 향함');
  }
  for (let k = 1; k < views.length; k++) assert.ok(views[k - 1].s > views[k].s, '앞 번호가 결승선에 더 가깝다');
  // 좌우 엇갈림: 홀수 칸 왼쪽(−), 짝수 칸 오른쪽(+) — 제안 값
  for (const v of views) {
    assert.ok(Math.abs(Math.abs(v.ses.lateral) - GRID.lateral) < 0.05);
    assert.equal(Math.sign(v.ses.lateral), v.slot % 2 ? -1 : 1);
  }
  assert.deepEqual(gridSlotStart(track, 8), { s: track.length - GRID.frontBehind - 7 * GRID.rowGap, lateral: GRID.lateral });
});

test('겹침 검사기 자체 확인 (그리드 검사가 헛돌지 않는지)', () => {
  const a = { x: 0, y: 0, heading: 0 };
  assert.equal(carsOverlap(a, { x: 4.9, y: 0, heading: 0 }), true);
  assert.equal(carsOverlap(a, { x: 5.1, y: 0, heading: 0 }), false);
  assert.equal(carsOverlap(a, { x: 0, y: 1.9, heading: 0 }), true);
  assert.equal(carsOverlap(a, { x: 0, y: 2.1, heading: 0 }), false);
  assert.equal(carsOverlap(a, { x: 3, y: 0, heading: Math.PI / 2 }), true);
});

test('기본 운전자는 테스트용 정지 운전자 (AI 아님): 7대는 제자리, 플레이어만 움직인다', () => {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  for (const c of r.cars) assert.equal(c.driver.type, 'stationary');
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, Array(300).fill({ steer: 0, throttle: 1, brake: 0 })));
  const before = r.cars.map((c) => ({ x: c.session.car.x, y: c.session.car.y }));
  run(r, 300);
  r.cars.forEach((c, i) => {
    const moved = Math.hypot(c.session.car.x - before[i].x, c.session.car.y - before[i].y);
    if (c.isPlayer) assert.ok(moved > 50, `플레이어 이동 ${moved.toFixed(1)}m`);
    else assert.ok(moved < 1e-9, `${c.id} 이동 ${moved}`);
  });
  assert.equal(r.tick, 300);
  for (const c of r.cars) assert.equal(c.session.tick, 300, '모든 차가 같은 계산 순번');
  assert.equal(raceView(r).cars.find((c) => c.id === PLAYER_ID).control, 'recorded');
});

test('제어권 교체: 위치·속도·방향·랩·체크포인트·진행 거리·기록이 그대로 유지된다', () => {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  setDriver(r, PLAYER_ID, botDriver(r, PLAYER_ID));
  run(r, 3000); // 약 50초 → 1랩 이상 완료
  const before = carState(r, PLAYER_ID);
  assert.ok(before.lap >= 1 && before.lastCp >= 0 && before.dist > 2302, `랩 ${before.lap}, 진행 ${before.dist.toFixed(0)}m`);
  assert.ok(Math.hypot(before.car.vx, before.car.vy) > 10, '달리는 중에 교체');
  const prev = setDriver(r, PLAYER_ID, createHumanDriver(PLAYER_ID));
  assert.equal(prev.type, 'test-bot');
  // 유지 입력(held)은 이전 운전자의 것이므로 교체 때 비운다 (Codex v0.2.0 검토 1). 그 밖의 상태는 모두 같아야 한다.
  const { held: _h, ...rest } = before;
  const noHeld = (o) => { const { held: _x, ...r2 } = o; return r2; };
  assert.deepEqual(noHeld(carState(r, PLAYER_ID)), rest, '사람으로 바꾼 직후 상태 동일');
  assert.deepEqual(carState(r, PLAYER_ID).held, { steer: 0, throttle: 0, brake: 0 });
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, []));
  setDriver(r, PLAYER_ID, createStationaryDriver(PLAYER_ID));
  assert.deepEqual(noHeld(carState(r, PLAYER_ID)), rest, '여러 번 바꿔도 상태 동일');
  assert.deepEqual(r.controlLog.map((e) => [e.tick, e.carId, e.from, e.to]), [
    [0, PLAYER_ID, 'stationary', 'test-bot'],
    [3000, PLAYER_ID, 'test-bot', 'human'], [3000, PLAYER_ID, 'human', 'recorded'], [3000, PLAYER_ID, 'recorded', 'stationary'],
  ]);
});

test('제어권 교체 후에도 같은 입력이면 교체 안 한 경기와 결과가 같다 (사람↔자동 이어받기)', () => {
  const a = createRace(track, { seed: 7, contacts: false });
  setDriver(a, PLAYER_ID, botDriver(a, PLAYER_ID));
  run(a, 3600);

  const b = createRace(track, { seed: 7, contacts: false });
  setDriver(b, PLAYER_ID, botDriver(b, PLAYER_ID));
  run(b, 1500);
  const human = createHumanDriver(PLAYER_ID);
  setDriver(b, PLAYER_ID, human); // 자동 → 사람: 사람이 자동 운전과 같은 값을 넣는다
  for (let i = 0; i < 1000; i++) { human.setInput(decide(b.byId[PLAYER_ID].session)); stepRace(b); }
  setDriver(b, PLAYER_ID, botDriver(b, PLAYER_ID)); // 사람 → 자동
  run(b, 1100);
  assert.equal(b.tick, 3600);
  // 입력 순번(lastSeq)은 운전자마다 따로 세므로 교체하면 달라진다. 그 밖의 주행 상태는 모두 같아야 한다.
  const noSeq = (o) => { const { lastSeq: _s, ...rest } = o; return rest; };
  assert.deepEqual(noSeq(carState(b, PLAYER_ID)), noSeq(carState(a, PLAYER_ID)));
  assert.ok(a.byId[PLAYER_ID].session.lap >= 1);
});

test('사람 운전자: 새 입력이 없으면 hold(이전 값 유지)를 보내고, 복구는 한 번만', () => {
  const h = createHumanDriver('car-0');
  assert.equal(h.next({ tick: 1 }).kind, 'hold');
  h.setInput({ steer: 0.5, throttle: 1, recover: 1 });
  const f = h.next({ tick: 2 });
  assert.deepEqual([f.kind, f.carId, f.tick, f.steer, f.throttle, f.brake, f.recover], ['set', 'car-0', 2, 0.5, 1, 0, 1]);
  assert.equal(h.next({ tick: 3 }).kind, 'hold');
  assert.ok(h.next({ tick: 4 }).seq > f.seq, '입력 순번 증가');
});

test('잘못된 교체·입력은 거부한다', () => {
  const r = createRace(track);
  assert.throws(() => setDriver(r, 'car-9', createHumanDriver('car-9')), /없는 차량/);
  assert.throws(() => setDriver(r, 'car-1', createHumanDriver('car-2')), /불일치/);
  assert.throws(() => setDriver(r, 'car-1', {}), /형식/);
  const liar = { type: 'human', carId: 'car-1', commit() {}, peek: ({ tick }) => makeInputFrame({ carId: 'car-2', tick, seq: 1, steer: 0, throttle: 1, brake: 0 }) };
  setDriver(r, 'car-1', liar);
  assert.throws(() => stepRace(r), /입력 프레임 차량 ID/);
});

test('재현: 같은 시드·같은 입력이면 8대 결과가 완전히 같다', () => {
  const make = () => {
    const r = createRace(track, { seed: 42 });
    setDriver(r, PLAYER_ID, botDriver(r, PLAYER_ID));
    setDriver(r, 'car-4', botDriver(r, 'car-4'));
    setDriver(r, 'car-6', createRecordedDriver('car-6', Array.from({ length: 400 }, (_, i) => ({ steer: i % 50 < 25 ? 0.3 : -0.3, throttle: 1, brake: 0 }))));
    return run(r, 1800);
  };
  const a = make(), b = make();
  assert.equal(JSON.stringify(raceView(a)), JSON.stringify(raceView(b)));
  assert.deepEqual(a.aiRng, b.aiRng);
});

test('기존 물리 재사용: 경기 안의 차 = 같은 출발점의 단독 세션 (다른 차가 영향을 주지 않음)', () => {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  setDriver(r, PLAYER_ID, botDriver(r, PLAYER_ID));
  const solo = createSession(track, { carId: PLAYER_ID, start: gridSlotStart(track, 8) });
  for (let i = 1; i <= 2700; i++) {
    stepRace(r);
    stepSession(solo, makeInputFrame({ carId: PLAYER_ID, tick: i, seq: i, ...decide(solo) }));
  }
  assert.deepEqual(sessionView(r.byId[PLAYER_ID].session), sessionView(solo));
  assert.ok(solo.lap >= 1, `8번 칸에서 출발해 랩 완료 (${solo.lap}랩, 첫 랩 ${solo.lapTimes[0]?.toFixed(2)}초)`);
});

test('단독 주행 경로는 그대로: 출발 위치 결승선 20m 뒤 중앙, 기본 ID car-0', () => {
  const s = createSession(track);
  assert.equal(s.carId, 'car-0');
  assert.ok(Math.abs(s.s - (track.length - 20)) < 0.01);
  assert.ok(Math.abs(s.lateral) < 0.01);
});

test('시드 난수: 같은 시드면 같은 수열, AI와 카드 갈래는 서로 독립', () => {
  const seq = (rng, n) => Array.from({ length: n }, () => nextFloat(rng));
  const a = seq(createRng(123), 50), b = seq(createRng(123), 50);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, seq(createRng(124), 50));
  for (const v of a) assert.ok(v >= 0 && v < 1);
  assert.notEqual(streamSeed(5, 'ai'), streamSeed(5, 'card'));
  // 카드 갈래에서 몇 번을 뽑든 AI 갈래 수열은 그대로
  const ai1 = createRng(streamSeed(5, 'ai'));
  const ai2 = createRng(streamSeed(5, 'ai')); const card = createRng(streamSeed(5, 'card'));
  seq(card, 17);
  assert.deepEqual(seq(ai1, 20), seq(ai2, 20));
  // 상태 저장·복원
  const r = createRng(9); seq(r, 10);
  const saved = rngState(r);
  assert.deepEqual(seq(r, 5), seq(restoreRng(saved), 5));
  // 경기의 AI 난수 = 시드의 'ai' 갈래
  assert.equal(createRace(track, { seed: 5 }).aiRng.state, streamSeed(5, 'ai'));
  // 평균이 대략 0.5 (치우침 확인)
  const many = seq(createRng(1), 20000);
  const mean = many.reduce((x, y) => x + y, 0) / many.length;
  assert.ok(Math.abs(mean - 0.5) < 0.01, `평균 ${mean}`);
});

test('기본 차량 수치 그대로 (300km/h 등)', () => {
  assert.ok(Math.abs(P.vmax * 3.6 - 300) < 1e-9);
  assert.equal(P.engineAccel, 9.6);
  assert.equal(P.brakeDecel, 20.5);
  assert.equal(P.grip, 28);
});
