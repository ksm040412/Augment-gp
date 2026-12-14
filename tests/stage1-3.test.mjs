// 1단계 1-3: 헤어핀 구간 측정과 기록표 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createSession, stepSession, sessionView, setTuning } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
import { createHairpinLog, updateHairpin, clearHairpinRuns, summarizeRuns, HAIRPIN_MAX_RUNS } from '../js/sim/hairpin.js';
import { recordsText, groupSummaries, rowCells, HEADERS } from '../js/ui/hairpin-records.js';
import { deviceLabel } from '../js/ui/device.js';
import { createTestDriver } from './helpers/driver.mjs';

const DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(DEF);
const HP = DEF.hairpin;

// 자동 운전으로 laps 랩 달리며 측정. measure=false 면 측정하지 않는다
function botRun(laps, { measure = true, tuningAt = {} } = {}) {
  const s = createSession(track);
  const log = createHairpinLog(track, HP);
  const drive = createTestDriver(track, P);
  const frames = [];
  for (let t = 1; s.lap < laps; t++) {
    if (tuningAt[t]) setTuning(s, tuningAt[t]);
    const f = makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...drive(s) });
    frames.push(f);
    stepSession(s, f);
    if (measure) updateHairpin(log, s);
  }
  return { s, log, frames };
}

// 정해진 값으로 움직이는 가짜 세션 (정의 그대로 세는지 확인용)
function fakeSession() {
  return {
    track, s: 700, time: 0, tick: 0, lap: 0, held: { steer: 0 }, car: { vx: 30, vy: 0 },
    surface: 'asphalt', wallContact: Infinity, recoveries: 0, tuningLog: [], tuning: { steerSensitivity: 1, brakeScale: 1, gripScale: 1 },
  };
}
function fakeStep(log, fs, { ds = 2, steer = 0, surface = 'asphalt', wall = false } = {}) {
  fs.tick += 1; fs.time = fs.tick * DT;
  fs.s = (fs.s + ds + track.length) % track.length;
  fs.held = { steer };
  fs.surface = surface;
  fs.wallContact = wall ? 0 : (fs.wallContact === Infinity ? Infinity : fs.wallContact + DT);
  return updateHairpin(log, fs);
}

// ===== 구간 데이터
test('[구간] 1번 헤어핀 구간: 긴 직선 제동 구간부터 180° 회전과 출구까지 포함 (제안)', () => {
  assert.equal(HP.name, '1번 헤어핀');
  assert.ok(HP.startS >= 0 && HP.endS <= track.length && HP.endS - HP.startS === 400);
  const turn = Math.abs(poseAt(track, HP.endS).heading - poseAt(track, HP.startS).heading) * 180 / Math.PI;
  assert.ok(turn > 170 && turn < 190, `방향 변화 ${turn.toFixed(0)}°`);
  // 시작선 앞 150m 가 직선: 300km/h 에서 제동을 시작할 자리가 구간 안에 있다
  assert.ok(Math.abs(poseAt(track, HP.startS + 150).heading - poseAt(track, HP.startS).heading) < 0.05);
});

// ===== 경기 결과를 바꾸지 않음, 재현
test('[측정] 측정해도 경기 결과가 같다 (읽기만 함)', () => {
  const a = botRun(2, { measure: true });
  const b = botRun(2, { measure: false });
  assert.deepEqual(sessionView(a.s), sessionView(b.s));
  assert.deepEqual({ ...a.s.car }, { ...b.s.car });
});

test('[측정·11쪽] 같은 입력 프레임으로 다시 달리면 헤어핀 기록이 똑같다', () => {
  const a = botRun(3);
  const s = createSession(track);
  const log = createHairpinLog(track, HP);
  for (const f of a.frames) { stepSession(s, f); updateHairpin(log, s); }
  assert.deepEqual(log.runs, a.log.runs);
});

test('[측정] 자동 운전 3랩 → 같은 헤어핀 3회 완료, 시간·진입/최저 속도가 기록된다', () => {
  const { log } = botRun(3);
  assert.equal(log.runs.length, 3);
  for (const r of log.runs) {
    assert.equal(r.status, 'ok');
    assert.ok(r.time > 6 && r.time < 12, `${r.time.toFixed(2)}초`);
    assert.ok(r.entryKmh > 250 && r.minKmh < 150 && r.minKmh > 60, `${r.entryKmh.toFixed(0)}/${r.minKmh.toFixed(0)}`);
    assert.equal(r.offTrack, 0);
    assert.equal(r.corrections, Math.max(0, r.steerInputs - 1));
  }
  assert.deepEqual(log.runs.map((r) => r.n), [1, 2, 3]);
  assert.deepEqual(log.runs.map((r) => r.lap), [0, 1, 2]);
  const sum = summarizeRuns(log.runs);
  assert.equal(sum.runs, 3);
});

test('[측정] 구간 시간은 계산 간격 안에서 보간된다 (1/60초 배수가 아님)', () => {
  const { log } = botRun(1);
  const t = log.runs[0].time;
  assert.ok(Math.abs(t / DT - Math.round(t / DT)) > 1e-6);
});

// ===== 정의대로 세기
test('[정의] 조향 입력은 새로 꺾거나 방향을 바꾼 횟수, 보정 = 입력 − 1, 이탈·벽·잔디 시간', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  for (let i = 0; i < 25; i++) fakeStep(log, fs); // 700 → 750 (740 에서 시작)
  assert.ok(log.active);
  // 조향: 오른쪽 길게(1) → 뗌 → 오른쪽(2) → 왼쪽(3) → 왼쪽 유지 → 뗌 → 왼쪽(4)
  for (const st of [1, 1, 1, 0, 1, -1, -1, 0, -1]) fakeStep(log, fs, { steer: st });
  // 잔디 2번 나감(2스텝 + 3스텝), 벽 1번(연속 2스텝)
  for (const sf of ['grass', 'grass', 'asphalt', 'grass', 'grass', 'grass', 'asphalt']) fakeStep(log, fs, { surface: sf });
  fakeStep(log, fs, { wall: true }); fakeStep(log, fs, { wall: true }); fakeStep(log, fs);
  let run = null;
  while (!run) run = fakeStep(log, fs);
  assert.equal(run.status, 'ok');
  assert.equal(run.steerInputs, 4);
  assert.equal(run.corrections, 3);
  assert.equal(run.offTrack, 2);
  assert.equal(run.wallHits, 1);
  assert.ok(Math.abs(run.grassTime - 5 * DT) < 1e-12);
  // 400m 를 한 계산에 2m 씩 → 200 계산
  assert.ok(Math.abs(run.time - 200 * DT) < 1e-9, run.time);
});

test('[정의] 조향을 한 번도 안 하거나 한 번만 꺾으면 보정 0', () => {
  for (const pattern of [[], [1, 1, 1]]) {
    const log = createHairpinLog(track, HP);
    const fs = fakeSession();
    let run = null, i = 0;
    while (!run) run = fakeStep(log, fs, { steer: fs.s > 760 ? (pattern[i++] ?? 0) : 0 });
    assert.equal(run.corrections, 0);
  }
});

test('[무효] 구간 안에서 복구 → 무효(복구), 다음 정방향 통과는 새 기록', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  for (let i = 0; i < 40; i++) fakeStep(log, fs);
  fs.recoveries = 1; fs.s = 720; // 복구로 시작선 뒤로 이동
  const r = fakeStep(log, fs, { ds: 0 });
  assert.equal(r.status, '복구');
  assert.equal(r.time, null);
  assert.equal(log.active, null);
  let run = null;
  while (!run) run = fakeStep(log, fs);
  assert.equal(run.status, 'ok');
  assert.equal(run.n, 2);
});

test('[무효] 구간 안에서 조절값을 바꾸면 무효(조절 변경)', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  for (let i = 0; i < 40; i++) fakeStep(log, fs);
  fs.tuningLog = [{ tick: fs.tick, tuning: {} }];
  assert.equal(fakeStep(log, fs).status, '조절 변경');
});

test('[무효] 구간 안에서 시작선보다 5m 넘게 뒤로 가면 무효, 뒤로 넘어 들어오면 시작하지 않는다', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  for (let i = 0; i < 22; i++) fakeStep(log, fs); // 744
  let r = null;
  for (let i = 0; i < 10 && !r; i++) r = fakeStep(log, fs, { ds: -2 });
  assert.equal(r.status, '역주행');
  // 구간 안쪽(800)에서 뒤로 달려 시작선을 거꾸로 넘어도 시작하지 않는다
  const log2 = createHairpinLog(track, HP);
  const f2 = fakeSession(); f2.s = 800;
  for (let i = 0; i < 40; i++) fakeStep(log2, f2, { ds: -2 });
  assert.equal(log2.active, null);
  assert.equal(log2.runs.length, 0);
});

test('[무효] 복구로 시작선 앞에 놓여도 구간을 시작하지 않는다', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession(); fs.s = 735;
  fakeStep(log, fs, { ds: 0 });
  fs.recoveries = 1; fs.s = 760;
  fakeStep(log, fs, { ds: 0 });
  assert.equal(log.active, null);
});

test('[기록] 화면에는 최근 30개만 남고 번호는 계속 이어진다, 지우기', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  while (log.count < HAIRPIN_MAX_RUNS + 2) fakeStep(log, fs, { ds: 20 });
  assert.equal(log.runs.length, HAIRPIN_MAX_RUNS);
  assert.equal(log.runs[0].n, 3);
  clearHairpinRuns(log);
  assert.equal(log.runs.length, 0);
  assert.equal(log.count, HAIRPIN_MAX_RUNS + 2);
});

// ===== 기록표 글
const rec = (o) => ({
  n: 1, status: 'ok', time: 8.5, steerInputs: 3, corrections: 2, offTrack: 0, wallHits: 0, grassTime: 0, entryKmh: 280, minKmh: 110, lap: 0,
  tuning: { steerSensitivity: 1, brakeScale: 1, gripScale: 1 }, device: 'iPad Safari', camera: '트랙 고정', autoAccel: '끔', ...o,
});

test('[기록표] 기기·카메라·설정·자동 가속이 같은 것끼리 묶어 완료 기록만 평균', () => {
  const rs = [
    rec({ n: 1, time: 8, corrections: 2 }), rec({ n: 2, time: 9, corrections: 4, offTrack: 1 }), rec({ n: 3, status: '복구', time: null }),
    rec({ n: 4, camera: '진행 방향 회전', time: 7 }),
    rec({ n: 5, tuning: { steerSensitivity: 1.2, brakeScale: 1, gripScale: 1 } }),
  ];
  const g = groupSummaries(rs);
  assert.equal(g.length, 3);
  assert.equal(g[0].tries, 3);
  assert.equal(g[0].summary.runs, 2);
  assert.equal(g[0].summary.time, 8.5);
  assert.equal(g[0].summary.corrections, 3);
  assert.equal(g[0].summary.offTrack, 0.5);
  assert.match(g[2].key, /1\.2×/);
});

test('[기록표] 복사 글: 제목·머리줄·기록 줄·요약 줄, 무효는 시간 없이 이유 표시', () => {
  const text = recordsText([rec({}), rec({ n: 2, status: '복구', time: null })], { version: '9.9.9', section: { name: '1번 헤어핀', startS: 740, endS: 1140 } });
  const lines = text.split('\n');
  assert.equal(lines[0], '증강 GP v9.9.9 · 1번 헤어핀(740~1140m) 기록');
  assert.equal(lines[1], HEADERS.join(' | '));
  assert.equal(lines[2], '1 | iPad Safari | 트랙 고정 | 1.0× · 100% · 100% | 끔 | 8.50 | 2 | 0 | - | 0 | 0.0 | 280/110 | 완료'); // v0.1.6: '이탈 위치' 칸 추가
  assert.match(lines[3], /^2 \| .* \| - \| .* \| 무효\(복구\)$/);
  assert.match(lines[4], /^\[요약\] iPad Safari · 트랙 고정 .*: 시도 2회 중 완료 1회, 평균 8\.50초/);
  assert.equal(rowCells(rec({})).length, HEADERS.length);
  assert.match(recordsText([], { version: '1', section: { name: 'x', startS: 1, endS: 2 } }), /아직 기록 없음/);
});

test('[기기] 기기 이름: iPad Safari(데스크톱 모드 포함), PC Chrome, PC Edge', () => {
  assert.equal(deviceLabel({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', maxTouchPoints: 5 }), 'iPad Safari');
  assert.equal(deviceLabel({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', maxTouchPoints: 5 }), 'iPad Safari');
  assert.equal(deviceLabel({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36', maxTouchPoints: 0 }), 'PC Chrome');
  assert.equal(deviceLabel({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0', maxTouchPoints: 0 }), 'PC Edge');
  assert.equal(deviceLabel({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 0 }), '기타');
});

test('[구조] 화면 글은 textContent 로만 넣는다 (innerHTML 없음), hairpin.js 는 DOM 을 쓰지 않는다', () => {
  for (const dir of ['../js/', '../js/ui/', '../js/render/', '../js/sim/']) {
    const u = new URL(dir, import.meta.url);
    for (const f of readdirSync(u).filter((n) => n.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(f, u), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML/, f);
  }
  assert.doesNotMatch(readFileSync(new URL('../js/sim/hairpin.js', import.meta.url), 'utf8'), /\b(document|window|navigator)\./);
});

// ===== Codex v0.1.4 검토 1: 시작선·끝선을 넘는 계산에서 새로 생긴 이탈·벽 접촉
import { TUNING_DEFAULT, stepTuning } from '../js/sim/tuning.js';

function runWith(stepOpts) {
  // stepOpts(sBefore, sAfter) → fakeStep 옵션. 700m 에서 2m 씩, 738→740 계산이 시작선을 넘는다
  const log = createHairpinLog(track, HP);
  const fs = fakeSession();
  let run = null;
  while (!run) { const before = fs.s; run = fakeStep(log, fs, stepOpts(before, (before + 2) % track.length)); }
  return run;
}

test('[검토1] 시작선을 넘는 계산에서 도로→잔디로 나가면 코스 이탈 1회', () => {
  const run = runWith((a) => ({ surface: a >= 738 && a < 760 ? 'grass' : 'asphalt' }));
  assert.equal(run.offTrack, 1);
  assert.ok(Math.abs(run.grassTime - 11 * DT) < 1e-12, run.grassTime);
});

test('[검토1] 시작선 전부터 잔디에 있었으면 이탈로 세지 않는다 (잔디 시간은 구간 안만)', () => {
  const run = runWith((a) => ({ surface: a >= 730 && a < 760 ? 'grass' : 'asphalt' }));
  assert.equal(run.offTrack, 0);
  assert.ok(Math.abs(run.grassTime - 11 * DT) < 1e-12, run.grassTime);
});

test('[검토1] 시작선을 넘는 계산에서 벽에 새로 닿으면 1회, 전부터 닿아 있었으면 0회', () => {
  assert.equal(runWith((a) => ({ wall: a === 738 })).wallHits, 1);
  assert.equal(runWith((a) => ({ wall: a === 736 || a === 738 })).wallHits, 0);
});

test('[검토1] 끝선을 넘는 계산에서 새로 생긴 이탈·벽 접촉도 센다 (1138→1140)', () => {
  const run = runWith((a) => ({ surface: a === 1138 ? 'grass' : 'asphalt', wall: a === 1138 }));
  assert.equal(run.status, 'ok');
  assert.equal(run.offTrack, 1);
  assert.equal(run.wallHits, 1);
  assert.ok(Math.abs(run.grassTime - DT) < 1e-12);
});

test('[검토1] 끝선을 넘은 다음 계산의 이탈은 세지 않는다', () => {
  const run = runWith((a) => ({ surface: a === 1140 ? 'grass' : 'asphalt' }));
  assert.equal(run.offTrack, 0);
});

test('[검토1] Codex 재현: 739.990m → 741.287m 계산에서 잔디로 나가면 이탈 1회', () => {
  const log = createHairpinLog(track, HP);
  const fs = fakeSession(); fs.s = 739.990;
  fakeStep(log, fs, { ds: 0 });
  fakeStep(log, fs, { ds: 1.297, surface: 'grass' });
  assert.ok(log.active);
  let run = null;
  for (let i = 0; i < 63; i++) fakeStep(log, fs, { surface: 'grass' });
  while (!run) run = fakeStep(log, fs);
  assert.equal(run.offTrack, 1);
  assert.ok(Math.abs(run.grassTime - 64 * DT) < 1e-12, run.grassTime);
});

// ===== Codex v0.1.4 검토 2: 실제 값이 같은 조절은 기록하지 않는다
test('[검토2] 기본값에 기본값을 다시 적용하면 변경 기록이 생기지 않는다', () => {
  const s = createSession(track);
  const params = s.params;
  setTuning(s, TUNING_DEFAULT);
  setTuning(s, { steerSensitivity: 1, brakeScale: 1, gripScale: 1.0000001 }); // 정규화하면 같은 값
  assert.equal(s.tuningLog.length, 0);
  assert.equal(s.params, params);
});

test('[검토2] 최대·최소에서 같은 버튼을 더 눌러도 기록은 실제로 바뀐 횟수만큼', () => {
  const s = createSession(track);
  let t = s.tuning;
  for (let i = 0; i < 9; i++) { t = stepTuning(t, 'gripScale', 1); setTuning(s, t); }
  assert.equal(s.tuning.gripScale, 1.5);
  assert.equal(s.tuningLog.length, 5); // 1.1, 1.2, 1.3, 1.4, 1.5
  for (let i = 0; i < 15; i++) { t = stepTuning(t, 'steerSensitivity', -1); setTuning(s, t); }
  assert.equal(s.tuning.steerSensitivity, 0.5);
  assert.equal(s.tuningLog.length, 10); // 0.9 ~ 0.5
  setTuning(s, TUNING_DEFAULT);
  assert.equal(s.tuningLog.length, 11);
});

test('[검토2] 헤어핀 구간 안에서 같은 값을 다시 적용해도 측정은 무효가 아니다, 실제로 바꾸면 무효', () => {
  for (const [t, expect] of [[TUNING_DEFAULT, 'ok'], [{ gripScale: 1.1 }, '조절 변경']]) {
    const s = createSession(track);
    const log = createHairpinLog(track, HP);
    const drive = createTestDriver(track, P);
    let applied = false;
    for (let i = 1; log.runs.length === 0; i++) {
      if (log.active && !applied) { setTuning(s, t); applied = true; }
      stepSession(s, makeInputFrame({ carId: 'car-0', tick: i, seq: i, ...drive(s) }));
      updateHairpin(log, s);
    }
    assert.equal(log.runs[0].status, expect);
  }
});
