// 2단계 2-1c: 8대 체크포인트·랩·완주와 순위 (화면 없이 실행).
// 경쟁 차량은 테스트용 정지 운전자 또는 검사용 자동 운전(게임 AI 아님)이다. 이 검사는 실제 AI 경기가 아니다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, deltaS } from '../js/sim/track.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DT, DEFAULT_CAR } from '../js/sim/params.js';
import {
  createRace, stepRace, setDriver, raceView, raceStandings, validProgress, goTickOf, gridOrder, gridSlotStart,
  RACE_LAPS, PLAYER_ID, RIVAL_IDS, GRID,
} from '../js/sim/race.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createTestDriver } from './helpers/driver.mjs';
import { headline } from '../js/render/drive-hud.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const decide = createTestDriver(track, DEFAULT_CAR);
const GO = goTickOf();
const IN = (o = {}) => ({ steer: 0, throttle: 0, brake: 0, ...o });

// 검사용 자동 운전자 (게임 AI 아님): 자기 차 세션을 보고 사람과 같은 디지털 입력을 낸다
function autoDriver(race, carId) {
  let seq = 0;
  return {
    type: 'test-auto', carId,
    peek: ({ tick }) => makeInputFrame({ carId, tick, seq: seq + 1, ...(race.byId[carId].session.locked ? IN() : decide(race.byId[carId].session)) }),
    commit() { seq += 1; },
    next(v) { const f = this.peek(v); this.commit(); return f; },
  };
}
const ids = (rows) => rows.map((r) => r.id);
const posOf = (race, id) => raceStandings(race).find((r) => r.id === id).position;

test('[2-1c] 경기 길이 = 10랩 (PRD 10쪽), 잘못된 랩 수는 거절', () => {
  assert.equal(RACE_LAPS, 10);
  assert.equal(createRace(track).laps, 10);
  assert.equal(createRace(track, { laps: 2 }).laps, 2);
  for (const bad of [0, -1, 1.5, '3', NaN]) assert.throws(() => createRace(track, { laps: bad }), /랩 수/);
});

test('[2-1c] 출발 전·신호 중 순위 = 출발 칸 순서 (플레이어 8위), 결승선까지 거리 = 음수 진행 거리', () => {
  const r = createRace(track);
  const grid = gridOrder();
  assert.deepEqual(ids(raceStandings(r)), grid);
  for (const c of r.cars) {
    const want = -(GRID.frontBehind + (c.slot - 1) * GRID.rowGap);
    assert.ok(Math.abs(validProgress(r, c) - want) < 1e-6, `${c.id} ${validProgress(r, c)} ≈ ${want}`);
    assert.ok(Math.abs(c.startBehind - deltaS(track, gridSlotStart(track, c.slot).s, 0)) < 1e-9);
  }
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  for (let t = 1; t <= GO; t++) { h.setInput(IN({ throttle: 1 })); stepRace(r); }
  assert.deepEqual(ids(raceStandings(r)), grid, '가속을 눌러도 잠금 중에는 순위가 그대로');
  assert.equal(posOf(r, PLAYER_ID), 8);
  const v = raceView(r);
  assert.equal(v.laps, 10);
  assert.deepEqual(v.order, grid);
  assert.equal(v.cars.find((c) => c.id === PLAYER_ID).position, 8);
});

test('[2-1c] 플레이어가 정지 차량을 지날 때마다 순위가 하나씩 오른다 (8→1), 순위는 항상 1~8 하나씩', () => {
  const r = createRace(track);
  setDriver(r, PLAYER_ID, autoDriver(r, PLAYER_ID));
  const seen = [];
  for (let t = 1; t <= GO + 900; t++) {
    stepRace(r);
    const st = raceStandings(r);
    assert.deepEqual(st.map((x) => x.position), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(new Set(ids(st)).size, 8);
    const p = posOf(r, PLAYER_ID);
    if (seen[seen.length - 1] !== p) seen.push(p);
  }
  assert.deepEqual(seen, [8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(r.byId[PLAYER_ID].session.lap, 0, '아직 1랩 중');
});

test('[2-1c] 10랩 완주: 랩 10개, 완주 시각 = 마지막 선을 넘은 보간 시각, 그 뒤로는 순위·완주 기록이 바뀌지 않는다', () => {
  const r = createRace(track);
  setDriver(r, PLAYER_ID, autoDriver(r, PLAYER_ID));
  const me = r.byId[PLAYER_ID];
  let firstLapStart = null;
  while (!me.finished && r.tick < GO + 60 * 60 * 20) {
    stepRace(r);
    if (firstLapStart === null && me.session.started) firstLapStart = me.session.lapStart;
  }
  assert.ok(me.finished, '20분 안에 완주');
  assert.equal(me.session.lap, 10);
  assert.equal(me.session.lapTimes.length, 10);
  assert.equal(me.finishTick, r.tick);
  const sum = me.session.lapTimes.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(me.finishTime - (firstLapStart + sum)) < 1e-9, '완주 시각 = 첫 통과 + 랩 시간 합');
  assert.ok(me.finishTime > (r.tick - 1) * DT && me.finishTime <= r.tick * DT, '마지막 계산 안의 보간 시각');
  assert.deepEqual(r.finishOrder, [PLAYER_ID]);
  const before = JSON.stringify(raceStandings(r)[0]);
  for (let k = 0; k < 60 * 120; k++) stepRace(r); // 완주 뒤에도 계속 달려 한 바퀴 더
  assert.ok(me.session.lap >= 11, '완주 뒤 계산은 계속된다 (결과 처리는 2-4)');
  const after = raceStandings(r)[0];
  assert.equal(JSON.stringify({ ...after, progress: JSON.parse(before).progress }), before, '완주 차 순위·랩 10·완주 시각 그대로');
  assert.deepEqual(r.finishOrder, [PLAYER_ID], '완주 기록은 한 번만');
  assert.equal(raceView(r).cars.find((c) => c.id === PLAYER_ID).finished, true);
});

test('[2-1c] 8대 모두 검사용 자동 운전 2랩: 모두 완주, 완주 순서 = 보간 시각순, 완주한 차가 달리는 차보다 앞', () => {
  const r = createRace(track, { laps: 2 });
  for (const c of r.cars) setDriver(r, c.id, autoDriver(r, c.id));
  let mixedChecked = false;
  while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 8) {
    stepRace(r);
    const st = raceStandings(r);
    const k = st.findIndex((x) => !x.finished);
    if (k > 0) { mixedChecked = true; assert.ok(st.slice(k).every((x) => !x.finished), '완주한 차가 모두 앞'); }
  }
  assert.equal(r.finishOrder.length, 8, '8대 완주');
  assert.ok(mixedChecked, '일부만 완주한 상태도 확인');
  const times = r.finishOrder.map((id) => r.byId[id].finishTime);
  for (let k = 1; k < 8; k++) assert.ok(times[k] >= times[k - 1], `완주 시각순 ${k}`);
  assert.deepEqual(ids(raceStandings(r)), r.finishOrder);
  for (const c of r.cars) {
    assert.equal(c.session.lapTimes.length >= 2, true);
    assert.equal(c.session.recoveries, 0, `${c.id} 복구 없음`);
  }
});

test('[2-1c] 같은 계산에서 두 대가 넘으면 선을 넘은 보간 시각이 이른 차가 앞, 시각까지 같으면 출발 칸 순서 (제안)', () => {
  const r = createRace(track, { laps: 1, startLights: false });
  const [a, b, c] = [r.cars[0], r.cars[1], r.cars[2]];
  a.session.lap = 1; a.session.lapStart = 0.010;
  b.session.lap = 1; b.session.lapStart = 0.005; // 2번 칸이 같은 계산 안에서 먼저 넘음
  stepRace(r);
  assert.deepEqual(r.finishOrder, [b.id, a.id]);
  c.session.lap = 1; c.session.lapStart = 0.02;
  r.cars[3].session.lap = 1; r.cars[3].session.lapStart = 0.02;
  stepRace(r);
  assert.deepEqual(r.finishOrder, [b.id, a.id, c.id, r.cars[3].id]);
  assert.deepEqual(raceStandings(r).slice(0, 4).map((x) => x.position), [1, 2, 3, 4]);
});

test('[2-1c] 출발 직후·선 위 왕복은 랩이 아니다: 결승선을 넘고 후진으로 되돌아갔다가 다시 넘어도 랩 0, 진행 거리는 줄었다 늘어남', () => {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const me = r.byId[PLAYER_ID];
  const s = () => me.session;
  let phase = 'go';
  let minProg = Infinity, crossedBack = false;
  for (let t = 1; t <= GO + 60 * 40 && phase !== 'done'; t++) {
    // 앞으로 갈 때는 검사용 자동 운전(조향은 코스를 따라감), 되돌아갈 때는 제동만 계속 (조향 0)
    let inp = t <= GO ? IN() : decide(s());
    if (phase === 'go' && validProgress(r, me) > 15) phase = 'back';
    if (phase === 'back') {
      inp = IN({ brake: 1 }); // 멈춘 뒤 0.5초 더 누르면 후진 (PRD 3쪽)
      if (validProgress(r, me) < -10) { phase = 'fwd'; crossedBack = true; }
    }
    if (phase === 'fwd' && validProgress(r, me) > 15) phase = 'done';
    h.setInput(inp);
    stepRace(r);
    if (phase === 'back') minProg = Math.min(minProg, validProgress(r, me));
  }
  assert.equal(phase, 'done');
  assert.ok(crossedBack, '후진으로 결승선 뒤까지 돌아감');
  assert.ok(minProg < -10);
  assert.equal(s().lap, 0, '왕복으로 랩이 오르지 않음');
  assert.equal(s().started, true);
  assert.equal(s().nextCp, 1, '결승선 다음 체크포인트를 기다림');
  assert.equal(s().lapTimes.length, 0);
});

test('[2-1c] 유효 진행 거리는 아직 지나지 않은 다음 체크포인트를 넘지 않는다 (건너뛴 거리는 순위에 안 들어감)', () => {
  const r = createRace(track, { startLights: false });
  setDriver(r, PLAYER_ID, autoDriver(r, PLAYER_ID));
  const me = r.byId[PLAYER_ID];
  for (let t = 1; t <= 600; t++) stepRace(r);
  const ses = me.session;
  const cpGap = deltaS(track, track.checkpoints[ses.lastCp], track.checkpoints[ses.nextCp]);
  const capAbs = ses.anchorDist + cpGap - me.startBehind;
  assert.ok(validProgress(r, me) <= capAbs + 1e-9);
  ses.dist += 500; // 진행 거리만 비정상으로 늘어난 경우 (체크포인트는 그대로)
  assert.ok(Math.abs(validProgress(r, me) - capAbs) < 1e-9, '다음 체크포인트 위치에서 멈춤');
});

test('[2-1c] 같은 입력이면 같은 순위·완주 기록 (재현)', () => {
  const run = () => {
    const r = createRace(track, { laps: 1 });
    for (const id of [PLAYER_ID, RIVAL_IDS[2], RIVAL_IDS[5]]) setDriver(r, id, autoDriver(r, id));
    for (let t = 1; t <= GO + 60 * 70; t++) stepRace(r);
    return JSON.stringify({ v: raceView(r), st: raceStandings(r), f: r.finishOrder });
  };
  const a = run();
  assert.equal(a, run());
  assert.equal(JSON.parse(a).f.length, 3, '자동 운전 3대 완주');
});

test('[2-1c] 순위 계산은 경기 상태를 바꾸지 않는다 (읽기 전용)', () => {
  const r = createRace(track, { laps: 1 });
  setDriver(r, PLAYER_ID, autoDriver(r, PLAYER_ID));
  for (let t = 1; t <= GO + 300; t++) stepRace(r);
  const snap = JSON.stringify(r.cars.map((c) => ({ ...c, driver: null, session: { ...c.session, track: null } })));
  for (let k = 0; k < 5; k++) { raceStandings(r); raceView(r); validProgress(r, r.cars[k]); }
  assert.equal(JSON.stringify(r.cars.map((c) => ({ ...c, driver: null, session: { ...c.session, track: null } }))), snap);
});

// ===== 화면 문구 (js/render/drive-hud.js headline, 그리기 없이 문구만)
test('[2-1c] 위쪽 첫 줄: 출발 대기·주행 중·마지막 랩·완주, 단독 주행은 기존 문구', () => {
  const R = (o) => ({ race: { waiting: false, slot: 8, cars: 8, position: 8, laps: 10, finished: false, ...o } });
  assert.equal(headline({ lap: 0, started: false, ...R({ waiting: true }) }), '출발 대기 · 8번 칸 · 8위');
  assert.equal(headline({ lap: 0, started: false, ...R({}) }), '8위/8 · 랩 1/10', '결승선 전에도 랩 1/10');
  assert.equal(headline({ lap: 3, started: true, ...R({ position: 2 }) }), '2위/8 · 랩 4/10');
  assert.equal(headline({ lap: 9, started: true, ...R({ position: 1 }) }), '1위/8 · 랩 10/10');
  assert.equal(headline({ lap: 10, started: true, ...R({ position: 3, finished: true }) }), '완주 3위 · 10랩');
  assert.equal(headline({ lap: 12, started: true, ...R({ position: 1 }) }), '1위/8 · 랩 10/10', '랩 표시는 10을 넘지 않음');
  assert.equal(headline({ lap: 0, started: false }), '출발 전: 결승선을 넘으면 1랩 시작');
  assert.equal(headline({ lap: 2, started: true }), '랩 3');
});
