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

test('[2-1c] 출발 전·신호 중 순위 = 출발 칸 순서 (플레이어 8위), 결승선까지 거리(실제 투영 위치) = 음수 진행 거리', () => {
  const r = createRace(track);
  const grid = gridOrder();
  assert.deepEqual(ids(raceStandings(r)), grid);
  for (const c of r.cars) {
    // 진행 거리 = 실제 차 위치를 중심선에 투영한 곳에서 결승선까지 거리의 음수 (Codex v0.2.29 P2).
    // 출발 칸 이름 거리(결승선 10m + 8m × (칸−1) 뒤)와는 곡선 투영 때문에 다르다 (하버 링 실측 0~12.1cm, 오른쪽 칸 4·6·8번)
    assert.equal(validProgress(r, c), -deltaS(track, c.session.s, 0));
    const nominal = -(GRID.frontBehind + (c.slot - 1) * GRID.rowGap);
    assert.ok(Math.abs(validProgress(r, c) - nominal) < 0.15, `${c.id} ${validProgress(r, c)} ≈ ${nominal}`);
    assert.equal(gridSlotStart(track, c.slot).s, track.length + nominal);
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
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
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
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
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
  const before = raceStandings(r)[0], beforeDistance = me.session.dist;
  const times = me.session.lapTimes.slice(), { lastLap, bestLap, lapStart } = me.session;
  for (let k = 0; k < 60 * 120; k++) stepRace(r); // 표시용 주행은 계속되어 한 바퀴를 더 이동한다.
  assert.ok(me.session.dist > beforeDistance + track.length, '완주 차 물리는 계속 계산');
  assert.equal(me.session.lap, 10, '이동해도 11번째 공식 랩을 더하지 않음');
  assert.deepEqual(me.session.lapTimes, times);
  assert.deepEqual([me.session.lastLap, me.session.bestLap, me.session.lapStart], [lastLap, bestLap, lapStart]);
  const after = raceStandings(r)[0];
  assert.deepEqual(after, before, '공식 순위·랩·완주 시각·진행 그대로');
  assert.equal(after.progress, 10 * track.length);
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
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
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
  const r = createRace(track, { contacts: false, startLights: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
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
    const r = createRace(track, { contacts: false, laps: 1 }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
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

// ===== Codex v0.2.29 검토 P2: 출발 칸 이름 거리(start.s)와 실제 차 위치를 중심선에 투영한 거리의 차이가 순위에 남던 문제
// 재현: 7번 칸 차와 플레이어를 검사용 자동 운전, 7번 칸 차만 가속을 6틱 늦춤 → 1232틱에서 두 차가 약 12cm 차이로 나란히
function nearRace() {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  setDriver(r, PLAYER_ID, autoDriver(r, PLAYER_ID));
  const id7 = r.cars[6].id;
  let seq = 0;
  setDriver(r, id7, {
    type: 'test-auto', carId: id7,
    peek: ({ tick }) => {
      const ses = r.byId[id7].session;
      const v = ses.locked ? IN() : decide(ses);
      // 가속만 늦춤(조향은 그대로). 불이 꺼진 순번 360부터 세어 6틱(360~365) 동안 가속 0 = Codex 재현 수치와 같음
      return makeInputFrame({ carId: id7, tick, seq: seq + 1, ...(tick <= GO + 5 ? { ...v, throttle: 0 } : v) });
    },
    commit() { seq += 1; },
  });
  return { r, a: r.byId[PLAYER_ID], b: r.byId[id7] };
}
// 실제 위치 순서: 같은 랩이면 지금 중심선 위치(s)가 앞인 차가 앞
const realAhead = (track, x, y) => x.session.lap !== y.session.lap ? x.session.lap > y.session.lap : deltaS(track, y.session.s, x.session.s) > 0;

test('[2-1c 보완 P2] Codex 재현: 1232틱 근접 순위 = 실제 위치 순서 (출발 칸 투영 차이가 남지 않음)', () => {
  const { r, a, b } = nearRace();
  for (let t = 1; t <= 1232; t++) stepRace(r);
  assert.equal(a.session.recoveries + b.session.recoveries, 0);
  assert.ok(b.session.started && a.session.started && a.session.lap === b.session.lap);
  // Codex 재현 수치: car-7 s 670.597950m, car-0 670.479577m (약 11.8cm 차이)
  assert.equal(b.session.s.toFixed(6), '670.597950');
  assert.equal(a.session.s.toFixed(6), '670.479577');
  const gap = deltaS(track, a.session.s, b.session.s);
  assert.ok(gap > 0.11 && gap < 0.12, `7번 칸 차가 근소하게 앞: ${gap.toFixed(4)}m`);
  assert.ok(validProgress(r, b) > validProgress(r, a), `순위 진행 거리 ${validProgress(r, b).toFixed(6)} > ${validProgress(r, a).toFixed(6)}`);
  const st = raceStandings(r);
  assert.ok(st.findIndex((x) => x.id === b.id) < st.findIndex((x) => x.id === PLAYER_ID));
});

test('[2-1c 보완 P2] 결승선을 넘은 뒤 순위 진행 거리 = 완료 랩 × 코스 길이 + 실제 중심선 위치 (체크포인트 사이, 복구 없을 때)', () => {
  const { r, a, b } = nearRace();
  let checked = 0, swaps = 0;
  for (let t = 1; t <= GO + 60 * 200; t++) {
    stepRace(r);
    for (const c of [a, b]) {
      const s = c.session;
      if (!s.started || s.recoveries) continue;
      const want = s.lap * track.length + ((s.s % track.length) + track.length) % track.length;
      const got = validProgress(r, c);
      // 결승선 바로 앞(다음 체크포인트 = 결승선)에서는 s가 0 근처로 감기므로 한 바퀴 기준을 맞춘다
      const diff = Math.abs(((got - want) % track.length + track.length * 1.5) % track.length - track.length / 2);
      assert.ok(diff < 1e-6, `${c.id} 순번 ${r.tick} 진행 ${got} 기대 ${want}`);
      checked++;
    }
    if (a.session.started && b.session.started && !a.session.recoveries && !b.session.recoveries) {
      const ra = realAhead(track, a, b), pa = validProgress(r, a) > validProgress(r, b);
      if (ra !== pa) swaps++;
    }
  }
  assert.ok(checked > 10000, `비교 ${checked}건`);
  assert.equal(swaps, 0, '실제 위치 순서와 순위 판정이 어긋난 순번 0');
});

test('[2-1c 보완 P2] 8대 10랩 (검사용 자동 운전): 매 순번 순위 진행 거리 = 완료 랩 × 길이 + 실제 위치(충돌 보정 앞섬 제외), 순위 = 실제 위치 순서', () => {
  const r = createRace(track);
  for (const c of r.cars) setDriver(r, c.id, autoDriver(r, c.id));
  let compared = 0, orderChecked = 0;
  const L = track.length;
  // 실제 위치 = 진행 기준 위치(s − pushAhead). 2-3a 충돌 위치 보정으로 앞으로 밀린 거리(pushAhead)는 진행에 넣지 않는다 (Codex v0.2.37 P1)
  const real = (c) => c.session.lap * L + ((((c.session.s - c.session.pushAhead) % L) + L) % L);
  while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 20) {
    stepRace(r);
    const live = r.cars.filter((c) => !c.finished && c.session.started && c.session.recoveries === 0);
    for (const c of live) {
      assert.ok(Math.abs(validProgress(r, c) - real(c)) < 1e-6, `${c.id} 순번 ${r.tick}`);
      compared++;
    }
    // 출발 뒤 결승선을 넘은 차끼리 순위 순서 = 실제 위치 순서
    const st = raceStandings(r).filter((x) => live.some((c) => c.id === x.id));
    for (let k = 1; k < st.length; k++) {
      assert.ok(real(r.byId[st[k - 1].id]) >= real(r.byId[st[k].id]) - 1e-9, `순번 ${r.tick} ${st[k - 1].id} ≥ ${st[k].id}`);
      orderChecked++;
    }
  }
  assert.equal(r.finishOrder.length, 8, '8대 10랩 완주');
  assert.ok(r.cars.every((c) => c.session.recoveries === 0));
  assert.ok(compared > 100000 && orderChecked > 100000, `위치 비교 ${compared}건, 순서 비교 ${orderChecked}건`);
});

test('[2-1c 보완 P2] 복구하면 마지막 체크포인트 15m 뒤로 진행 거리가 줄고, 다시 달리면 이어진다 (진행 거리를 얻지 않음)', () => {
  const r = createRace(track, { startLights: false });
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const me = r.byId[PLAYER_ID];
  const ses = me.session;
  while (!(ses.lastCp >= 3 && ses.dist - ses.anchorDist > 30)) { h.setInput(decide(ses)); stepRace(r); }
  const cpS = track.checkpoints[ses.lastCp];
  const before = validProgress(r, me);
  h.setInput({ ...IN(), recover: 1 });
  stepRace(r);
  assert.equal(ses.recoveries, 1);
  assert.ok(Math.abs(validProgress(r, me) - (cpS - 15)) < 1e-9, `복구 뒤 ${validProgress(r, me)} = 체크포인트 ${cpS} − 15`);
  assert.ok(validProgress(r, me) < before);
  for (let k = 0; k < 600; k++) { h.setInput(decide(ses)); stepRace(r); }
  assert.ok(validProgress(r, me) > before, '다시 달려 앞서 있던 곳을 지남');
});

// ===== Codex v0.2.30 검토 (경미): 첫 결승선 통과 전에 복구하면 출발 위치 투영 거리와 복구 기준 위치가 달라 약 12cm 순위 오차
test('[2-1c 보완 v0.2.30] Codex 재현: 첫 결승선 전 복구(401틱) 뒤 540틱, 1.4cm 앞선 플레이어가 7번 칸 차보다 앞으로 판정', () => {
  const r = createRace(track, { contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  const id7 = r.cars[6].id;
  const mk = (id, fn) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick }) => makeInputFrame({ carId: id, tick, seq: q + 1, ...fn(tick) }), commit() { q += 1; } }; };
  setDriver(r, PLAYER_ID, mk(PLAYER_ID, (t) => (t < 361 ? IN() : t === 401 ? { ...IN(), recover: 1 } : IN({ throttle: 1 }))));
  setDriver(r, id7, mk(id7, (t) => (t < 429 ? IN() : IN({ throttle: 1 }))));
  for (let t = 1; t <= 540; t++) stepRace(r);
  const a = r.byId[PLAYER_ID], b = r.byId[id7];
  assert.equal(a.session.recoveries, 1);
  assert.equal(b.session.recoveries, 0);
  assert.ok(!a.session.started && !b.session.started, '둘 다 아직 결승선 전');
  const gap = deltaS(track, b.session.s, a.session.s);
  assert.ok(gap > 0.013 && gap < 0.015, `플레이어가 약 1.4cm 앞: ${gap}`);
  assert.ok(validProgress(r, a) > validProgress(r, b), `${validProgress(r, a)} > ${validProgress(r, b)}`);
  // 결승선 전 순위 진행 거리 = 실제 중심선 위치 − 코스 길이 (복구한 차, 안 한 차 모두)
  for (const c of [a, b]) assert.ok(Math.abs(validProgress(r, c) - (c.session.s - track.length)) < 1e-9, c.id);
  const st = raceStandings(r);
  assert.ok(st.findIndex((x) => x.id === PLAYER_ID) < st.findIndex((x) => x.id === id7));
});

test('[2-1c 보완 v0.2.30] 결승선 전 복구는 세션 위치·복구 기준을 바꾸지 않고(기존 복구 그대로), 진행 거리를 얻지 않는다', () => {
  const r = createRace(track);
  const h = createHumanDriver(PLAYER_ID);
  setDriver(r, PLAYER_ID, h);
  const me = r.byId[PLAYER_ID];
  for (let t = 1; t <= 400; t++) { h.setInput(t <= GO ? IN() : IN({ throttle: 1 })); stepRace(r); }
  const before = validProgress(r, me);
  const anchorS = me.session.anchorS;
  h.setInput({ ...IN(), recover: 1 });
  stepRace(r);
  assert.equal(me.session.recoveries, 1);
  assert.equal(me.session.anchorS, anchorS, '복구 기준점 그대로');
  assert.equal(me.session.anchorS, gridSlotStart(track, 8).s, '복구 기준점 = 출발 칸 이름 거리 (session.js 기존 동작)');
  assert.ok(validProgress(r, me) <= before + 1e-9, '복구로 앞으로 가지 않음');
  assert.ok(Math.abs(validProgress(r, me) - (me.session.s - track.length)) < 1e-9, '복구 뒤 = 실제 중심선 위치 기준');
});
