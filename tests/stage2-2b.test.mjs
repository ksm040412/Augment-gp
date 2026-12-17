// 2단계 2-2b 팀별 AI 속도 계수 (화면 없이 실행, PRD v1.8 263·265·271행).
//   계수 = 팀 등급(1.00·0.97·0.94) × 진행(1전 0.92·2전 0.96·3~10전 1.00, 제안) × 난이도(0.95·1.00·1.03).
//   계수는 AI 목표 속도에만 곱하고 차 물리는 그대로다. 경기 내내 고정(순위로 바꾸지 않음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { createRace, stepRace, setDriver, raceView, goTickOf, gridSlotStart, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createAiDriver, aiDecide, AI_BASIC } from '../js/sim/ai.js';
import { TEAMS, TIER_PACE, DIFFICULTY_PACE, aiPace, roundPace, teamOf } from '../js/sim/teams.js';
import { parseRaceSetup, racePaces, setupLine, RACE_SETUP_DEFAULT } from '../js/ui/race-setup.js';
import { headline } from '../js/render/drive-hud.js';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const GO = goTickOf();
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ROUNDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const DIFFS = ['easy', 'normal', 'hard'];

// 같은 출발 칸에서 AI 단독 3랩: 랩 시간, 복구, 잔디, 최고 속력
function soloLaps(pace, laps = 3, freedom = 1) {
  const s = createSession(track, { start: gridSlotStart(track, 1) });
  let grass = 0, vMax = 0;
  for (let t = 1; s.lap < laps && t < 60 * 60 * 5; t++) {
    stepSession(s, makeInputFrame({ carId: PLAYER_ID, tick: t, seq: t, ...aiDecide(track, DEFAULT_CAR, sessionView(s), AI_BASIC, pace, null, 0, Infinity, freedom) }));
    if (s.surface === 'grass') grass++;
    vMax = Math.max(vMax, Math.hypot(s.car.vx, s.car.vy));
  }
  return { lapTimes: [...s.lapTimes], recoveries: s.recoveries, grass, vMax };
}

test('[2-2b] 계수 표: PRD 값 그대로(등급 1.00·0.97·0.94, 진행 0.92·0.96·1.00, 난이도 0.95·1.00·1.03)와 곱', () => {
  assert.deepEqual({ ...TIER_PACE }, { top: 1.00, mid: 0.97, low: 0.94 });
  assert.deepEqual({ ...DIFFICULTY_PACE }, { easy: 0.95, normal: 1.00, hard: 1.03 });
  assert.deepEqual(ROUNDS.map(roundPace), [0.92, 0.96, 1, 1, 1, 1, 1, 1, 1, 1]);
  for (const tier of Object.keys(TIER_PACE)) for (const r of ROUNDS) for (const d of DIFFS) {
    const want = TIER_PACE[tier] * roundPace(r) * DIFFICULTY_PACE[d];
    assert.ok(Math.abs(aiPace(tier, r, d) - want) < 5e-5, `${tier} ${r}전 ${d}`);
  }
  assert.equal(aiPace('top', 3, 'normal'), 1);       // 기본 차 성능
  assert.equal(aiPace('top', 3, 'hard'), 1.03);      // PRD 265행: 어려움 3~10전 상위 AI는 기본 차보다 빠르다
  assert.equal(aiPace('top', 1, 'normal'), 0.92);
  assert.equal(aiPace('low', 1, 'easy'), 0.8216);    // 가장 느린 값
  for (const bad of [[ 'x', 1, 'normal'], ['top', 0, 'normal'], ['top', 11, 'normal'], ['top', 1.5, 'normal'], ['top', 1, 'hardest']]) {
    assert.throws(() => aiPace(...bad));
  }
});

test('[2-2b] 7개 가상 팀: 상위 2·중위 3·하위 2, 경쟁 차량 ID와 하나씩 짝, 실제 팀 이름 아님', () => {
  assert.equal(TEAMS.length, 7);
  const count = (t) => TEAMS.filter((x) => x.tier === t).length;
  assert.deepEqual([count('top'), count('mid'), count('low')], [2, 3, 2]);
  assert.deepEqual(TEAMS.map((t) => t.carId), [...RIVAL_IDS]);
  assert.equal(new Set(TEAMS.map((t) => t.id)).size, 7);
  assert.equal(teamOf(PLAYER_ID), null);
  for (const t of TEAMS) {
    assert.equal(teamOf(t.carId), t);
    assert.doesNotMatch(t.name, /F1|Formula/i);
  }
  assert.ok(Object.isFrozen(TEAMS) && TEAMS.every(Object.isFrozen));
});

test('[2-2b] 계수가 클수록 랩이 빠르다(0.8216~1.03 단조), 계수 1 = 2-2a 랩 시간, 모든 계수에서 복구 0·잔디 0', () => {
  const paces = [0.8216, 0.874, 0.92, 0.94, 0.97, 1.0, 1.03];
  const res = paces.map((p) => ({ p, ...soloLaps(p) }));
  for (const r of res) {
    assert.equal(r.recoveries, 0, `계수 ${r.p} 복구`);
    assert.equal(r.grass, 0, `계수 ${r.p} 잔디`);
    assert.equal(r.lapTimes.length, 3);
  }
  for (let i = 1; i < res.length; i++) {
    assert.ok(res[i].lapTimes[2] < res[i - 1].lapTimes[2] - 0.1, `계수 ${res[i].p} 랩 ${res[i].lapTimes[2]} < ${res[i - 1].p} 랩 ${res[i - 1].lapTimes[2]}`);
  }
  const one = res.find((r) => r.p === 1);
  const center = soloLaps(1, 3, 0);
  assert.ok(Math.abs(center.lapTimes[2] - 38.47) < 0.05, `기존 중심선 계수 1 랩 ${center.lapTimes[2]}`);
  assert.ok(Math.abs(one.lapTimes[2] - 37.05) < 0.05, `계수 1 랩 ${one.lapTimes[2]}`);
});

test('[2-2b] 실제 속도는 차 물리 한계 안: 계수 1.03 이어도 최고 속력 ≤ 차 vmax, 차 수치는 바뀌지 않음', () => {
  const before = JSON.stringify(DEFAULT_CAR);
  const r = soloLaps(1.03, 2);
  assert.ok(r.vMax <= DEFAULT_CAR.vmax + 1e-9, `최고 ${r.vMax * 3.6}km/h`);
  assert.equal(JSON.stringify(DEFAULT_CAR), before);
  // 계수는 목표 속도에만 곱한다: 직선 목표가 vmax 를 넘어도 물리가 막는다
  assert.ok(DEFAULT_CAR.vmax * 1.03 > DEFAULT_CAR.vmax);
});

test('[2-2b] 계수 1 = 2-2a 기본 AI 와 비트까지 같다 (기본값 유지)', () => {
  const run = (opts) => {
    const r = createRace(track, { laps: 2 });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, opts));
    while (r.finishOrder.length < 8) stepRace(r);
    return JSON.stringify(raceView(r));
  };
  assert.equal(run({ pace: 1 }), run(undefined));
});

test('[2-2b] 러버밴딩 없음: 다른 차가 빠르든 느리든(앞서든 뒤처지든) 한 차의 주행은 비트까지 같다', () => {
  const run = (others) => {
    const r = createRace(track, { laps: 3, contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용) — 앞차 감속도 꺼서 계수만 비교
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: c.id === 'car-4' ? 0.97 : others }));
    const trace = [];
    while (!r.byId['car-4'].finished) { stepRace(r); const s = r.byId['car-4'].session; trace.push(`${s.car.x},${s.car.y},${s.car.vx},${s.car.vy}`); }
    return { trace: trace.join('|'), pos: raceView(r).cars.find((c) => c.id === 'car-4').position };
  };
  const slow = run(0.8216), fast = run(1.03);
  assert.equal(slow.trace, fast.trace);
  assert.notEqual(slow.pos, fast.pos, '순위는 달라도 (선두 ↔ 뒤쪽) 속도는 같다');
  const src = read('js/sim/ai.js').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /position|standings|finishOrder|gap/, '순위·간격을 보지 않음');
});

test('[2-2b] 1전·보통 8대 10랩(플레이어 자리도 계수 1 AI, 충돌 끔): 모두 완주, 복구 0·잔디 0, 상위 → 중위 → 하위 순 완주', () => {
  const paces = racePaces({ round: 1, difficulty: 'normal' });
  const r = createRace(track, { contacts: false }); // 2-3a: 추월 AI(2-3b) 전에는 충돌을 켜면 출발 칸 순서로 달린다 → stage2-3a 검사
  for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: paces[c.id] ?? 1 }));
  const grass = new Map(r.cars.map((c) => [c.id, 0]));
  while (r.finishOrder.length < 8 && r.tick < GO + 60 * 60 * 10) {
    stepRace(r);
    for (const c of r.cars) if (c.session.surface === 'grass') grass.set(c.id, grass.get(c.id) + 1);
  }
  assert.equal(r.finishOrder.length, 8);
  for (const c of r.cars) {
    assert.equal(c.session.recoveries, 0, `${c.id} 복구`);
    assert.equal(grass.get(c.id), 0, `${c.id} 잔디`);
  }
  // 8번 칸 플레이어 자리(계수 1)가 1전 AI(최대 0.92)를 모두 앞지른다. 같은 등급은 출발 칸 순서
  assert.deepEqual(r.finishOrder, [PLAYER_ID, 'car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6', 'car-7']);
});

test('[2-2b] 계수가 순위를 정한다: 하위 팀을 앞 칸, 상위 팀을 뒤 칸에 둬도 상위 → 하위 순으로 완주 (충돌 없음, 겹쳐 지나감)', () => {
  const tierOf = { 'car-1': 'low', 'car-2': 'low', 'car-3': 'mid', 'car-4': 'mid', 'car-5': 'mid', 'car-6': 'top', 'car-7': 'top' };
  const r = createRace(track, { laps: 4, contacts: false }); // 2-3a: 이 검사는 겹쳐 지나가는 계산만 본다 (충돌 끔, 검사 전용)
  for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, { pace: c.isPlayer ? 0.8 : aiPace(tierOf[c.id], 3, 'normal') }));
  while (r.finishOrder.length < 8) stepRace(r);
  assert.deepEqual(r.finishOrder, ['car-6', 'car-7', 'car-3', 'car-4', 'car-5', 'car-1', 'car-2', PLAYER_ID]);
});

test('[2-2b] createAiDriver: 계수를 운전자에 보관하고, 잘못된 계수는 거부', () => {
  assert.equal(createAiDriver('car-1', track).pace, 1);
  assert.equal(createAiDriver('car-1', track, { pace: 0.92 }).pace, 0.92);
  for (const bad of [0, -1, NaN, Infinity, 0.5, 1.5, '1']) assert.throws(() => createAiDriver('car-1', track, { pace: bad }), String(bad));
});

test('[2-2b] 경기 설정 읽기: 기본 1전·보통, &round=1~10 &diff=easy|normal|hard, 잘못된 값은 기본값', () => {
  const P = (q) => parseRaceSetup(new URLSearchParams(q));
  assert.deepEqual(P(''), { ...RACE_SETUP_DEFAULT });
  assert.deepEqual(RACE_SETUP_DEFAULT, { round: 1, difficulty: 'normal' });
  assert.deepEqual(P('round=3&diff=hard'), { round: 3, difficulty: 'hard' });
  assert.deepEqual(P('round=10&diff=easy'), { round: 10, difficulty: 'easy' });
  for (const q of ['round=0', 'round=11', 'round=2.5', 'round=abc', 'round=-1', 'round=', 'diff=HARD', 'diff=toString', 'diff=__proto__']) {
    assert.deepEqual(P(q), { ...RACE_SETUP_DEFAULT }, q);
  }
  assert.deepEqual(parseRaceSetup(null), { ...RACE_SETUP_DEFAULT });
  const paces = racePaces({ round: 1, difficulty: 'normal' });
  assert.deepEqual(paces, { 'car-1': 0.92, 'car-2': 0.92, 'car-3': 0.8924, 'car-4': 0.8924, 'car-5': 0.8924, 'car-6': 0.8648, 'car-7': 0.8648 });
  assert.equal(setupLine({ round: 1, difficulty: 'normal' }, paces), '1전 · 보통 · AI 7대 계수 0.86~0.92 · 차량 충돌 있음');
  assert.equal(setupLine({ round: 3, difficulty: 'hard' }, racePaces({ round: 3, difficulty: 'hard' })), '3전 · 어려움 · AI 7대 계수 0.97~1.03 · 차량 충돌 있음');
  assert.equal(typeof headline, 'function');
});

test('[2-2b] 파일 규칙: teams.js 순수(난수·시계·화면 없음), 화면은 경기 시작 전 계수를 넘기기만 한다', () => {
  const src = read('js/sim/teams.js');
  const code = src.replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.now|performance|window|document|import /);
  assert.doesNotMatch(src, /결승선 전|출발 대기/);
  const main = read('js/main.js');
  assert.match(main, /createAiDriver\(c\.id, track, \{ pace: RACE_PACES\[c\.id\], style: RACE_STYLES\[c\.id\] \}\)/);
  assert.match(main, /const RACE_PACES = racePaces\(RACE_SETUP\)/);
  // 계수는 차 물리 수치에 곱하지 않는다 (증강 보너스와 이중 적용 금지, PRD 271행)
  assert.doesNotMatch(read('js/sim/race.js') + read('js/sim/session.js') + read('js/sim/car.js'), /pace/i);
});
