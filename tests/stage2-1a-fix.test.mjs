// 2-1a 보완 (Codex v0.2.0 검토 2건) 회귀 검사.
// 1) 제어권 교체 때 이전 운전자의 유지 입력(held)이 남아 새 운전자가 아무것도 안 해도 차가 가속하던 문제
// 2) 잘못된 입력 프레임을 거부할 때 일부 차만 계산돼 경기·차량 계산 순번이 어긋나던 문제
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame, makeHoldFrame } from '../js/sim/input-frame.js';
import { forwardSpeed } from '../js/sim/car.js';
import { createRace as createRaceBase, stepRace, setDriver, gridSlotStart, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createHumanDriver, createRecordedDriver, createStationaryDriver } from '../js/sim/drivers.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
// 2-1a 구조 검사는 출발 신호 없이 바로 주행하는 경기로 한다 (2-1b 신호는 tests/stage2-1b.test.mjs)
const createRace = (t, o = {}) => createRaceBase(t, { startLights: false, ...o });
const run = (race, n) => { for (let i = 0; i < n; i++) stepRace(race); return race; };
const state = (race, id) => { const { track: _t, ...rest } = race.byId[id].session; return JSON.parse(JSON.stringify(rest)); };
const without = (o, ...keys) => { const c = { ...o }; for (const k of keys) delete c[k]; return c; };
const kmh = (car) => forwardSpeed(car) * 3.6;
const ZERO = { steer: 0, throttle: 0, brake: 0 };

// ===== 검토 1: 제어권 교체 때 유지 입력 초기화
test('[검토1 재현] 가속 1·조향 1 한 번 → 새 사람 운전자, 무입력 60회: 가속하지 않는다', () => {
  const r = createRace(track);
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, [{ steer: 1, throttle: 1, brake: 0 }]));
  stepRace(r);
  setDriver(r, PLAYER_ID, createHumanDriver(PLAYER_ID));
  const v0 = kmh(r.byId[PLAYER_ID].session.car);
  run(r, 60);
  const s = r.byId[PLAYER_ID].session;
  assert.deepEqual(s.held, ZERO);
  assert.ok(kmh(s.car) <= v0 + 1e-9, `교체 후 속도 ${kmh(s.car).toFixed(2)}km/h (교체 시 ${v0.toFixed(2)}), 고치기 전 34.83km/h`);
});

// 앞부분 입력(pre)으로 달리다 교체 → 무입력 n회 = 같은 출발점 단독 세션에 '0 입력'을 n회 준 것과 같아야 한다
for (const [name, pre] of [
  ['가속·조향 중', Array(180).fill({ steer: 0.08, throttle: 1, brake: 0 })],
  ['제동 중', [...Array(180).fill({ steer: 0, throttle: 1, brake: 0 }), ...Array(20).fill({ steer: 0, throttle: 0, brake: 1 })]],
  ['조향만 하며 타력 주행 중', [...Array(150).fill({ steer: 0, throttle: 1, brake: 0 }), ...Array(30).fill({ steer: -1, throttle: 0, brake: 0 })]],
]) {
  test(`[검토1] ${name} 제어권 교체: 상태 보존, 무입력이면 조향·가속·제동 0으로 계산`, () => {
    const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
    setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, pre));
    run(r, pre.length);
    const before = state(r, PLAYER_ID);
    assert.notDeepEqual(before.held, ZERO, '교체 전에는 입력이 있었다');
    assert.ok(Math.hypot(before.car.vx, before.car.vy) > 5, '달리는 중');
    setDriver(r, PLAYER_ID, createHumanDriver(PLAYER_ID));
    const after = state(r, PLAYER_ID);
    assert.deepEqual(without(after, 'held'), without(before, 'held'), '위치·속도·방향·랩·체크포인트·진행 거리·기록 그대로');
    assert.deepEqual(after.held, ZERO, '유지 입력만 비움');

    const solo = createSession(track, { carId: PLAYER_ID, start: gridSlotStart(track, 8) });
    let t = 0;
    for (const v of pre) { t += 1; stepSession(solo, makeInputFrame({ carId: PLAYER_ID, tick: t, seq: t, ...v })); }
    for (let i = 0; i < 60; i++) { t += 1; stepSession(solo, makeInputFrame({ carId: PLAYER_ID, tick: t, seq: t, ...ZERO })); }
    run(r, 60);
    const { track: _t, ...soloState } = solo;
    assert.deepEqual(without(state(r, PLAYER_ID), 'lastSeq'), without(JSON.parse(JSON.stringify(soloState)), 'lastSeq'));
    assert.ok(kmh(r.byId[PLAYER_ID].session.car) < kmh(before.car), '가속하지 않음');
  });
}

test('[검토1] 교체 후 새 운전자가 보낸 입력은 그대로 적용되고, 그 운전자 안에서는 hold가 유지된다', () => {
  const r = createRace(track);
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, Array(60).fill({ steer: -1, throttle: 0, brake: 1 })));
  run(r, 60);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  h.setInput({ steer: 0.25, throttle: 1 });
  stepRace(r);
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: 0.25, throttle: 1, brake: 0 });
  const v1 = kmh(r.byId[PLAYER_ID].session.car);
  run(r, 60); // 새 입력 없음 → 같은 운전자의 hold: 가속 계속
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: 0.25, throttle: 1, brake: 0 });
  assert.ok(kmh(r.byId[PLAYER_ID].session.car) > v1 + 20, '같은 운전자 hold로 가속 유지');
  // 같은 운전자를 다시 넣는 것은 교체가 아니다: 유지 입력·기록 그대로
  const logLen = r.controlLog.length;
  assert.equal(setDriver(r, PLAYER_ID, h), h);
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: 0.25, throttle: 1, brake: 0 });
  assert.equal(r.controlLog.length, logLen);
});

test('[검토1] 복구와 제어권 교체: 복구 결과·횟수 보존, 새 운전자의 복구 요청도 적용', () => {
  const r = createRace(track);
  const pre = [...Array(240).fill({ steer: 0, throttle: 1, brake: 0 }), { steer: 0, throttle: 1, brake: 0, recover: 1 }];
  setDriver(r, PLAYER_ID, createRecordedDriver(PLAYER_ID, pre));
  run(r, pre.length);
  const s = r.byId[PLAYER_ID].session;
  assert.equal(s.recoveries, 1);
  const before = state(r, PLAYER_ID);
  setDriver(r, PLAYER_ID, createStationaryDriver(PLAYER_ID));
  assert.deepEqual(without(state(r, PLAYER_ID), 'held'), without(before, 'held'), '복구 직후 교체해도 위치·복구 횟수 그대로');
  run(r, 30);
  assert.equal(s.recoveries, 1);
  assert.ok(Math.hypot(s.car.vx, s.car.vy) < 1e-9, '복구 뒤 정지 운전자: 제자리');
  // 다시 사람에게 넘기고 가속 → 그다음 복구 요청
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  h.setInput({ throttle: 1 });
  run(r, 120);
  const moved = s.dist;
  h.setInput({ throttle: 1, recover: 1 });
  stepRace(r);
  assert.equal(s.recoveries, 2, '새 운전자의 복구 요청 적용');
  assert.ok(s.dist <= moved, '복구로 앞으로 가지 않음');
  assert.ok(Math.hypot(s.car.vx, s.car.vy) < 1e-9);
  // 복구는 일회성: 다음 계산은 hold(가속 1 유지)이고 다시 복구하지 않는다
  stepRace(r);
  assert.equal(s.recoveries, 2);
});

// ===== 검토 2: 입력을 모두 검사한 뒤에만 계산
// 모든 차에 서로 다른 기록 재생 운전자를 둔 경기 (bad = { index, make(tick) })
function makeRecordings() {
  const ids = [...RIVAL_IDS, PLAYER_ID];
  return Object.fromEntries(ids.map((id, k) => [id, Array.from({ length: 200 }, (_, i) => ({ steer: ((i + k) % 40 < 20 ? 0.2 : -0.2), throttle: k % 3 === 0 ? 1 : 0.6, brake: 0 }))]));
}
function raceWith(rec) {
  const drivers = Object.fromEntries(Object.entries(rec).map(([id, inp]) => [id, createRecordedDriver(id, inp)]));
  return createRace(track, { seed: 11, drivers });
}
const snapAll = (race) => JSON.stringify({ tick: race.tick, cars: race.cars.map((c) => state(race, c.id)), pos: race.cars.map((c) => c.driver.position ?? null) });

const BAD = {
  '차량 ID 오류': (carId) => ({ tick }) => makeInputFrame({ carId: carId === 'car-1' ? 'car-2' : 'car-1', tick, seq: 1, steer: 0, throttle: 1, brake: 0 }),
  '계산 순번 오류(미래)': (carId) => ({ tick }) => makeInputFrame({ carId, tick: tick + 1, seq: 1, steer: 0, throttle: 1, brake: 0 }),
  '계산 순번 오류(과거)': (carId) => ({ tick }) => makeHoldFrame({ carId, tick: tick - 1, seq: 1 }),
  '형식 오류(빈 값)': () => () => null,
  '형식 오류(종류)': (carId) => ({ tick }) => ({ kind: 'move', carId, tick, seq: 1 }),
  '운전자 자체 오류': () => () => { throw new Error('운전자 고장'); },
};

for (const [slotName, index] of [['첫 번째', 0], ['중간', 3], ['마지막', 7]]) {
  for (const [badName, makePeek] of Object.entries(BAD)) {
    test(`[검토2] ${slotName} 차(${index + 1}번 칸) ${badName}: 거부, 전 차량·운전자 불변, 정상 재실행 시 순번 일치`, () => {
      const rec = makeRecordings();
      const r = raceWith(rec);
      run(r, 50);
      const id = r.cars[index].id;
      const good = r.cars[index].driver;
      let commits = 0;
      setDriver(r, id, { type: 'bad', carId: id, peek: makePeek(id), commit() { commits += 1; } }, { log: false });
      // 교체로 유지 입력이 비는 효과는 이 검사와 무관하므로, 원래 운전자로 돌아갈 때 같은 조건이 되도록 비교 대상도 똑같이 교체한다
      const before = snapAll(r);
      assert.throws(() => stepRace(r));
      assert.throws(() => stepRace(r), '두 번 실패해도');
      assert.equal(snapAll(r), before, '경기 순번·8대 상태·기록 재생 위치 모두 그대로');
      assert.equal(commits, 0, '잘못된 운전자 입력도 소비되지 않음');
      assert.equal(r.tick, 50);
      for (const c of r.cars) assert.equal(c.session.tick, 50);

      setDriver(r, id, good, { log: false });
      run(r, 100);
      assert.equal(r.tick, 150);
      for (const c of r.cars) assert.equal(c.session.tick, 150, `${c.id} 순번`);

      // 같은 교체(나쁜 운전자 → 원래 운전자)를 했지만 실패한 계산이 없던 경기와 결과가 같다 → 입력 건너뜀·중복 없음
      const ref = raceWith(rec);
      run(ref, 50);
      const refGood = ref.cars[index].driver;
      setDriver(ref, id, createStationaryDriver(id), { log: false });
      setDriver(ref, id, refGood, { log: false });
      run(ref, 100);
      assert.equal(snapAll(r), snapAll(ref));
    });
  }
}

test('[검토2] 사람 운전자의 대기 입력은 다른 차 오류로 실패한 계산에서 소비되지 않는다', () => {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  h.setInput({ throttle: 1, steer: 0.5 });
  const bad = { type: 'bad', carId: 'car-4', peek: ({ tick }) => makeInputFrame({ carId: 'car-5', tick, seq: 1, steer: 0, throttle: 0, brake: 0 }), commit() {} };
  const prev = setDriver(r, 'car-4', bad);
  assert.throws(() => stepRace(r), /차량 ID/);
  assert.equal(r.byId[PLAYER_ID].session.tick, 0);
  setDriver(r, 'car-4', prev);
  stepRace(r);
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: 0.5, throttle: 1, brake: 0 }, '실패 전에 넣은 입력이 다음 정상 계산에 적용');
  const f = h.peek({ tick: 2 });
  assert.equal(f.kind, 'hold', '한 번 적용된 입력은 소비됨');
  assert.equal(f.seq, 2, '입력 순번은 성공한 계산만 센다');
});

test('[검토2] peek는 여러 번 불러도 운전자 상태를 바꾸지 않는다', () => {
  const rec = createRecordedDriver('car-1', [{ steer: 1, throttle: 1, brake: 0 }, { steer: -1, throttle: 0, brake: 1 }]);
  const a = rec.peek({ tick: 1 }), b = rec.peek({ tick: 1 });
  assert.deepEqual(a, b);
  assert.equal(rec.position, 0);
  rec.commit();
  assert.equal(rec.position, 1);
  assert.equal(rec.peek({ tick: 2 }).steer, -1);
  const h = createHumanDriver('car-0');
  h.setInput({ throttle: 1 });
  assert.deepEqual(h.peek({ tick: 1 }), h.peek({ tick: 1 }));
  assert.equal(h.peek({ tick: 1 }).kind, 'set');
  const n = h.next({ tick: 1 });
  assert.equal(n.kind, 'set');
  assert.equal(h.next({ tick: 2 }).kind, 'hold', 'next = peek + commit');
});

test('[검토2] peek/commit 없는 운전자는 연결하지 않는다', () => {
  const r = createRace(track);
  assert.throws(() => setDriver(r, 'car-1', { type: 'x', carId: 'car-1', next() {} }), /형식/);
  assert.throws(() => setDriver(r, 'car-1', { type: 'x', carId: 'car-1', peek() {} }), /형식/);
});
