// 1단계 1-3c: 제동 거리판(그림), 코스 이탈 위치·구역 기록 (화면 없이 실행). 주행 물리는 바꾸지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
import { createHairpinLog, updateHairpin, zoneAt } from '../js/sim/hairpin.js';
import { offTrackText, offTrackByZone, recordsText } from '../js/ui/hairpin-records.js';
import { brakeBoardPoints, drawBrakeBoardLabels } from '../js/render/track-view.js';
import { createCamera, updateCamera, cameraMatrix } from '../js/render/camera.js';
import { createCar } from '../js/sim/car.js';
import { createTestDriver } from './helpers/driver.mjs';

const DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(DEF);
const HP = DEF.hairpin;
const deg = (r) => r * 180 / Math.PI;

// ===== 구역 정의
test('[구역] 제동·회전·출구: 회전 시작 전 = 제동, 180° 도달 전 = 회전, 끝선까지 = 출구 (제안)', () => {
  assert.deepEqual(HP.zones.map((z) => z.name), ['제동', '회전', '출구']);
  assert.equal(HP.zones.at(-1).until, HP.endS);
  assert.equal(HP.turn, 'right');
  assert.ok(Math.abs(deg(poseAt(track, HP.zones[0].until - 20).heading)) < 5, '제동 구역 끝 20m 앞은 아직 거의 직선 (곡선 보간으로 반대쪽 약 2° 흔들림)');
  assert.ok(Math.abs(deg(poseAt(track, HP.zones[0].until + 20).heading)) > 10, '회전 구역 20m 안은 꺾이는 중');
  assert.ok(Math.abs(deg(poseAt(track, HP.zones[1].until).heading)) > 170, '회전 구역 끝은 거의 180°');
});

test('[구역] 위치 → 구역 경계', () => {
  const log = createHairpinLog(track, HP);
  const z = (s) => zoneAt(log.section, track, s);
  assert.deepEqual([740, 899.9, 900, 1079.9, 1080, 1139.9].map(z), ['제동', '제동', '회전', '회전', '출구', '출구']);
});

test('[구역] 구역 정보가 없는 구간은 전체를 "구간" 하나로 본다', () => {
  const log = createHairpinLog(track, { name: 'x', startS: 100, endS: 300 });
  assert.equal(zoneAt(log.section, track, 200), '구간');
  assert.equal(log.section.turn, 'right');
});

// ===== 이탈 위치 (가짜 세션으로 정의 확인)
function fake() {
  return { track, s: 700, time: 0, tick: 0, lap: 0, held: { steer: 0 }, car: { vx: 30, vy: 0 }, lateral: 0,
    surface: 'asphalt', wallContact: Infinity, recoveries: 0, tuningLog: [], tuning: { steerSensitivity: 1, brakeScale: 1, gripScale: 1 } };
}
function step(log, fs, { surface = 'asphalt', lateral = 0 } = {}) {
  fs.tick += 1; fs.time = fs.tick * DT; fs.s = (fs.s + 2) % track.length; fs.surface = surface; fs.lateral = lateral;
  return updateHairpin(log, fs);
}

test('[이탈 위치] 나간 순간의 위치(m)·구역·안쪽/바깥쪽을 순서대로 적는다, 횟수와 같다', () => {
  const log = createHairpinLog(track, HP);
  const fs = fake();
  let run = null;
  while (!run) {
    const a = fs.s;
    const grass = (a >= 738 && a < 744) || (a >= 948 && a < 960) || (a >= 1098 && a < 1104);
    const lateral = a >= 948 && a < 960 ? 9 : -9; // 오른쪽(+) = 오른쪽 헤어핀의 안쪽
    run = step(log, fs, { surface: grass ? 'grass' : 'asphalt', lateral });
  }
  assert.equal(run.offTrack, 3);
  assert.deepEqual(run.offTrackAt, [
    { s: 740, zone: '제동', side: '바깥쪽' },
    { s: 950, zone: '회전', side: '안쪽' },
    { s: 1100, zone: '출구', side: '바깥쪽' },
  ]);
  assert.ok(Object.isFrozen(run.offTrackAt));
});

test('[이탈 위치] 실제 주행: 헤어핀 입구에서 꺾지 않고 직진하면 "바깥쪽"으로 나간다', () => {
  const s = createSession(track);
  const log = createHairpinLog(track, HP);
  const drive = createTestDriver(track, P);
  for (let t = 1; log.runs.length === 0 && t < 60 * 60; t++) {
    const d = drive(s);
    const input = s.s > 880 && s.s < 1200 ? { steer: 0, throttle: 0, brake: 1 } : d; // 헤어핀에서 핸들을 꺾지 않고 제동만
    stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...input }));
    updateHairpin(log, s);
    if (log.active && log.active.offTrack > 0) break;
  }
  const at = log.active ? log.active.offTrackAt : log.runs[0].offTrackAt;
  assert.ok(at.length >= 1);
  assert.equal(at[0].side, '바깥쪽');
  assert.ok(['회전', '출구'].includes(at[0].zone), at[0].zone);
});

test('[이탈 위치] 자동 운전 3랩: 이탈 위치 개수 = 이탈 횟수 (이탈 0)', () => {
  const s = createSession(track);
  const log = createHairpinLog(track, HP);
  const drive = createTestDriver(track, P);
  for (let t = 1; s.lap < 3; t++) { stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...drive(s) })); updateHairpin(log, s); }
  for (const r of log.runs) assert.equal(r.offTrackAt.length, r.offTrack);
});

// ===== 기록표 글
const rec = (o) => ({ n: 1, status: 'ok', time: 9, steerInputs: 2, corrections: 1, offTrack: 0, offTrackAt: [], wallHits: 0, grassTime: 0, entryKmh: 280, minKmh: 100,
  tuning: { steerSensitivity: 1, brakeScale: 1, gripScale: 1 }, device: 'iPad Safari', camera: '트랙 고정', autoAccel: '끔', ...o });

test('[기록표] 이탈 위치 칸과 구역별 이탈 수 (무효 기록은 세지 않음)', () => {
  const a = rec({ offTrack: 2, offTrackAt: [{ s: 935.4, zone: '회전', side: '바깥쪽' }, { s: 1101, zone: '출구', side: '안쪽' }] });
  assert.equal(offTrackText(a), '회전 바깥쪽 935m · 출구 안쪽 1101m');
  assert.equal(offTrackText(rec({})), '-');
  assert.equal(offTrackText({ offTrack: 0 }), '-', '예전 기록(위치 없음)도 깨지지 않음');
  const inval = rec({ status: '복구', offTrack: 1, offTrackAt: [{ s: 800, zone: '제동', side: '바깥쪽' }] });
  assert.equal(offTrackByZone([a, inval], HP.zones), '제동 0 · 회전 1 · 출구 1');
  const text = recordsText([a], { version: '0', section: { ...HP } });
  assert.match(text, /\| 2 \| 회전 바깥쪽 935m · 출구 안쪽 1101m \|/);
  assert.match(text, /코스 이탈 평균 2\.0\(제동 0 · 회전 1 · 출구 1\)/);
});

// ===== 제동 거리판
test('[거리판] 헤어핀 시작(900m) 300·200·100m 앞, 도로 양쪽 잔디 위 6개, 직선 구간', () => {
  const pts = brakeBoardPoints(track, DEF.brakeBoards);
  assert.equal(pts.length, 6);
  assert.deepEqual(pts.map((p) => p.dist), [300, 300, 200, 200, 100, 100]);
  for (const p of pts) {
    const q = project(track, p.x, p.y);
    assert.ok(Math.abs(q.s - (DEF.brakeBoards.cornerS - p.dist)) < 0.5, `${p.dist}: ${q.s.toFixed(1)}m`);
    assert.ok(Math.abs(q.lateral) > q.halfWidth + 2 && Math.abs(q.lateral) < q.halfWidth + track.grass - 2, '잔디 위, 벽에서 떨어짐');
    assert.ok(Math.abs(deg(p.heading)) < 2, '직선');
  }
  assert.deepEqual(brakeBoardPoints(track, undefined), []);
});

test('[거리판] 숫자는 두 카메라 모두에서 화면에 똑바로 쓰이고, 회전형에서는 가까운 판이 아래에 보인다', () => {
  const pts = brakeBoardPoints(track, DEF.brakeBoards);
  const pose = poseAt(track, 640); // 300m 판 40m 뒤, 200m 판 60m 앞
  for (const mode of ['fixed', 'rotate']) {
    const cam = createCamera(mode);
    const car = createCar(pose); car.vx = 40;
    updateCamera(cam, car, 1 / 60);
    const calls = [];
    const ctx = { save() {}, restore() {}, fillRect() {}, fillText: (t, x, y) => calls.push({ t, x, y }), set font(v) {}, set textAlign(v) {}, set textBaseline(v) {}, set fillStyle(v) {} };
    const drawn = drawBrakeBoardLabels(ctx, pts, cameraMatrix(cam, 1194, 834), 1194, 834);
    assert.ok(drawn.length >= 4, `${mode}: ${drawn.length}개`);
    assert.equal(calls.length, drawn.length);
    if (mode === 'rotate') {
      const y = (d) => Math.max(...drawn.filter((b) => b.dist === d).map((b) => b.y));
      assert.ok(y(300) > y(200), '가까운 300m 판이 화면 아래');
    }
  }
});

test('[물리] 1-3c 는 주행 계산을 바꾸지 않는다: 기본 수치 그대로', () => {
  // 수치 자체는 tests/sim.test.mjs [검토4] 와 tools/measure.mjs 가 확인한다. 여기서는 기본값이 그대로인지 본다.
  assert.equal(P.vmax, 300 / 3.6);
  assert.equal(P.engineAccel, 9.6);
  assert.equal(P.brakeDecel, 20.5);
  assert.equal(P.grip, 28.0);
});
