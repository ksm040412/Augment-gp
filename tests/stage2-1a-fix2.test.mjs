// 2-1a 보완 2 (Codex v0.2.1 재검토 2건) 회귀 검사.
// 1) set 입력 프레임의 조작값(조향·가속·제동·복구)과 입력 순번을 계산 전에 검사
// 2) 제어권을 잃은 사람 운전자의 대기 입력을 버려, 다시 연결해도 예전 명령이 실행되지 않음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { makeInputFrame, makeHoldFrame } from '../js/sim/input-frame.js';
import { createRace as createRaceBase, stepRace, setDriver, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createHumanDriver, createRecordedDriver, createStationaryDriver } from '../js/sim/drivers.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
// 2-1a 구조 검사는 출발 신호 없이 바로 주행하는 경기로 한다 (2-1b 신호는 tests/stage2-1b.test.mjs)
const createRace = (t, o = {}) => createRaceBase(t, { startLights: false, ...o });
const run = (race, n) => { for (let i = 0; i < n; i++) stepRace(race); return race; };
const state = (race, id) => { const { track: _t, ...rest } = race.byId[id].session; return JSON.parse(JSON.stringify(rest)); };

// 1~7번 칸: 기록 재생, 8번 칸(플레이어): 사람 운전자(대기 입력 있음)
function makeRace() {
  const drivers = Object.fromEntries(RIVAL_IDS.map((id, k) => [id, createRecordedDriver(id, Array.from({ length: 300 }, (_, i) => ({ steer: ((i + k) % 30 < 15 ? 0.1 : -0.1), throttle: 0.5 + k * 0.05, brake: 0 })))]));
  const human = createHumanDriver(PLAYER_ID);
  drivers[PLAYER_ID] = human;
  const r = createRace(track, { seed: 3, drivers });
  for (let i = 0; i < 40; i++) { human.setInput({ steer: 0.05, throttle: 1 }); stepRace(r); }
  human.setInput({ steer: -0.2, throttle: 0.7, brake: 0 }); // 다음 계산을 기다리는 입력
  return { r, human };
}
const snapAll = (r, human) => JSON.stringify({
  tick: r.tick,
  cars: r.cars.map((c) => state(r, c.id)),
  pos: r.cars.map((c) => c.driver.position ?? null),
  pending: human.peek({ tick: r.tick + 1 }),
});
// 기준 프레임에서 한 칸만 바꾼 set 프레임
const base = (carId, tick) => ({ kind: 'set', carId, tick, seq: 1, steer: 0, throttle: 1, brake: 0, recover: 0 });
const BAD_SET = {
  '조작값 모두 누락': { steer: undefined, throttle: undefined, brake: undefined, recover: undefined },
  '조향 누락': { steer: undefined },
  '조향 NaN': { steer: NaN },
  '조향 Infinity': { steer: Infinity },
  '조향 문자열': { steer: 'bad' },
  '조향 숫자 문자열': { steer: '0.5' },
  '조향 범위 밖(1.01)': { steer: 1.01 },
  '조향 범위 밖(−2)': { steer: -2 },
  '가속 BigInt(1n)': { throttle: 1n },
  '가속 null': { throttle: null },
  '가속 음수': { throttle: -0.1 },
  '가속 1 초과': { throttle: 1.5 },
  '가속 −Infinity': { throttle: -Infinity },
  '제동 NaN': { brake: NaN },
  '제동 1 초과': { brake: 2 },
  '제동 true': { brake: true },
  '복구 문자열 "0"': { recover: '0' },
  '복구 문자열 "1"': { recover: '1' },
  '복구 2': { recover: 2 },
  '복구 true': { recover: true },
  '복구 누락': { recover: undefined },
  '입력 순번 0': { seq: 0 },
  '입력 순번 음수': { seq: -1 },
  '입력 순번 소수': { seq: 1.5 },
  '입력 순번 문자열': { seq: '1' },
  '입력 순번 NaN': { seq: NaN },
  '입력 순번 누락': { seq: undefined },
};
const BAD_HOLD = {
  'hold 입력 순번 0': { seq: 0 },
  'hold 입력 순번 누락': { seq: undefined },
  'hold 입력 순번 문자열': { seq: '2' },
};

const cases = [
  ...Object.entries(BAD_SET).map(([n, patch]) => [n, (id, tick) => ({ ...base(id, tick), ...patch })]),
  ...Object.entries(BAD_HOLD).map(([n, patch]) => [n, (id, tick) => ({ kind: 'hold', carId: id, tick, seq: 1, ...patch })]),
];

for (const [slotName, index] of [['첫 번째', 0], ['중간', 3], ['마지막(플레이어 앞)', 6]]) {
  test(`[검토1] ${slotName} 차(${index + 1}번 칸)의 잘못된 조작값·입력 순번 ${cases.length}종: 거부, 경기·8대·운전자 불변`, () => {
    for (const [name, make] of cases) {
      const { r, human } = makeRace();
      const id = r.cars[index].id;
      const good = r.cars[index].driver;
      let commits = 0;
      setDriver(r, id, { type: 'bad', carId: id, peek: ({ tick }) => make(id, tick), commit() { commits += 1; } }, { log: false });
      const before = snapAll(r, human);
      assert.throws(() => stepRace(r), /오류/, name);
      assert.equal(snapAll(r, human), before, `${name}: 경기 순번·8대 상태·기록 위치·사람 대기 입력 그대로`);
      assert.equal(commits, 0, `${name}: 소비 없음`);
      for (const c of r.cars) {
        assert.ok(Number.isFinite(c.session.car.x) && Number.isFinite(c.session.car.y), `${name}: ${c.id} 좌표 정상`);
        assert.equal(c.session.tick, r.tick, `${name}: ${c.id} 순번 = 경기 순번`);
      }
      assert.equal(r.byId[id].session.recoveries, 0, `${name}: 복구 실행 안 됨`);
      // 정상 운전자로 되돌리면 이어서 계산되고 대기 입력이 그때 적용된다
      setDriver(r, id, good, { log: false });
      stepRace(r);
      assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: -0.2, throttle: 0.7, brake: 0 }, `${name}: 대기 입력 적용`);
      for (const c of r.cars) assert.equal(c.session.tick, r.tick);
    }
  });
}

test('[검토1] 플레이어(8번 칸) 자리의 잘못된 입력도 같은 방식으로 거부', () => {
  const { r } = makeRace();
  const before = JSON.stringify(r.cars.map((c) => state(r, c.id)));
  setDriver(r, PLAYER_ID, { type: 'bad', carId: PLAYER_ID, peek: ({ tick }) => ({ ...base(PLAYER_ID, tick), throttle: 1n }), commit() {} }, { log: false });
  assert.throws(() => stepRace(r), /가속 값 오류/);
  assert.equal(JSON.stringify(r.cars.map((c) => ({ ...state(r, c.id), held: c.id === PLAYER_ID ? null : state(r, c.id).held }))),
    JSON.stringify(JSON.parse(before).map((s, k) => ({ ...s, held: r.cars[k].id === PLAYER_ID ? null : s.held }))), '교체로 비운 유지 입력 외에는 그대로');
  assert.equal(r.cars.every((c) => c.session.tick === r.tick), true);
});

test('[검토1] 올바른 경계값과 규격 프레임은 받아들인다', () => {
  const r = createRace(track);
  const vals = [
    { steer: -1, throttle: 0, brake: 1, recover: 0 },
    { steer: 1, throttle: 1, brake: 0, recover: 0 },
    { steer: 0, throttle: 0.5, brake: 0.5, recover: 0 },
    { steer: -0, throttle: 0, brake: 0, recover: 1 },
  ];
  let i = 0, seq = 0;
  setDriver(r, 'car-2', { type: 'edge', carId: 'car-2', peek: ({ tick }) => ({ kind: 'set', carId: 'car-2', tick, seq: seq + 1, ...vals[i] }), commit() { seq += 1; i += 1; } });
  run(r, 4);
  assert.equal(r.tick, 4);
  assert.equal(r.byId['car-2'].session.recoveries, 1, '복구 1은 한 번 실행');
  setDriver(r, 'car-2', createStationaryDriver('car-2')); // 준비한 경계값 4개를 다 썼다
  // makeInputFrame·makeHoldFrame 결과(얼린 객체)는 그대로 통과
  let s2 = 0;
  setDriver(r, 'car-3', { type: 'std', carId: 'car-3', peek: ({ tick }) => (tick % 2 ? makeHoldFrame({ carId: 'car-3', tick, seq: s2 + 1 }) : makeInputFrame({ carId: 'car-3', tick, seq: s2 + 1, steer: 0.3, throttle: 1, brake: 0 })), commit() { s2 += 1; } });
  run(r, 10);
  assert.equal(r.tick, 14);
  for (const c of r.cars) assert.equal(c.session.tick, 14);
});

// ===== 검토 2: 제어권을 잃은 사람 운전자의 대기 입력 폐기
test('[검토2 재현] 복구 대기 → 다른 운전자로 교체·1회 계산 → 원래 사람 재연결·1회: 예전 복구가 실행되지 않는다', () => {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  for (let i = 0; i < 120; i++) { h.setInput({ throttle: 1 }); stepRace(r); }
  h.setInput({ throttle: 1, recover: 1 });
  setDriver(r, PLAYER_ID, createStationaryDriver(PLAYER_ID));
  stepRace(r);
  const before = state(r, PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  assert.equal(h.peek({ tick: r.tick + 1 }).kind, 'hold', '대기 입력 없음');
  stepRace(r);
  const s = r.byId[PLAYER_ID].session;
  assert.equal(s.recoveries, 0, '고치기 전: 1');
  assert.deepEqual(s.held, { steer: 0, throttle: 0, brake: 0 }, '예전 가속도 적용되지 않음');
  assert.ok(s.dist > before.dist, '복구로 되돌아가지 않고 앞으로 굴러감');
});

test('[검토2] 대기 중이던 조작값도 버린다, 새 운전자가 연결 전에 준비한 입력은 보존', () => {
  const r = createRace(track);
  const h1 = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h1);
  h1.setInput({ steer: 1, throttle: 1 });
  const h2 = createHumanDriver(PLAYER_ID);
  h2.setInput({ steer: -0.5, throttle: 0.4, brake: 0 }); // 새 운전자가 미리 준비
  setDriver(r, PLAYER_ID, h2);
  assert.equal(h1.peek({ tick: 1 }).kind, 'hold', '이전 운전자의 대기 입력 폐기');
  stepRace(r);
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: -0.5, throttle: 0.4, brake: 0 }, '새 운전자 입력 적용');
});

test('[검토2] 같은 운전자 재등록은 교체가 아니다: 대기 입력 유지', () => {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  h.setInput({ steer: 0.3, throttle: 1, recover: 0 });
  setDriver(r, PLAYER_ID, h);
  stepRace(r);
  assert.deepEqual(r.byId[PLAYER_ID].session.held, { steer: 0.3, throttle: 1, brake: 0 });
});

test('[검토2] 기록 재생 운전자는 제어권을 잃었다 돌아와도 재생 위치를 이어 간다, 차량 상태 보존', () => {
  const r = createRace(track);
  const inputs = Array.from({ length: 100 }, (_, i) => ({ steer: 0, throttle: i < 50 ? 1 : 0.5, brake: 0 }));
  const rec = createRecordedDriver('car-5', inputs);
  setDriver(r, 'car-5', rec);
  run(r, 30);
  assert.equal(rec.position, 30);
  const before = state(r, 'car-5');
  setDriver(r, 'car-5', createHumanDriver('car-5'));
  const { held: _a, ...b1 } = before;
  const { held: _b, ...a1 } = state(r, 'car-5');
  assert.deepEqual(a1, b1, '교체 직후 차량 상태 보존');
  run(r, 10);
  setDriver(r, 'car-5', rec);
  assert.equal(rec.position, 30, '재생 위치 보존');
  stepRace(r);
  assert.equal(rec.position, 31);
  assert.equal(r.byId['car-5'].session.held.throttle, 1, '31번째 기록 값 적용');
});
