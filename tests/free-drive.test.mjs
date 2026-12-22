// AI 없는 자유주행: 10개 서킷, 내 차 한 대, 첫 가속 전 정지, 랩·베스트랩, 정식 경기와 분리.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { buildTrack } from '../js/sim/track.js';
import { createFreeDrive } from '../js/sim/free-drive.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createAiDriver } from '../js/sim/ai.js';
import { ag06Telemetry } from '../js/ui/ag06-race-state.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const defs = { ...JSON.parse(read('data/tracks.json')).tracks, ...JSON.parse(read('data/ag07-courses.json')).tracks };
const trackOf = (id) => buildTrack(defs[id]);
const STEP = 1000 / 60;
// 화면 프레임 흉내. 한 프레임 = 계산 한 번
function driver(drive) { let now = 0; drive.frame(now, true); return (n = 1, active = true) => { let k = 0; for (let i = 0; i < n; i++) k += drive.frame(now += STEP, active); return k; }; }
// 연습 주행을 대신 할 운전자: 경기 AI 의 판단만 빌려 입력을 만든다 (자유주행 고리에는 AI 가 없다)
function lapWith(drive, track, laps, limit = 60 * 400) {
  const ai = createAiDriver('car-0', track, {}), run = driver(drive);
  for (let i = 0; i < limit && drive.session.lap < laps; i++) {
    const f = ai.peek({ carId: 'car-0', tick: drive.session.tick + 1, state: drive.view(), lead: null, traffic: null }); ai.commit();
    drive.setInput({ steer: f.steer, throttle: f.throttle || (drive.waiting ? 1 : 0), brake: f.brake }); run();
  }
}

test('첫 가속 전에는 계산이 돌지 않고, 기다린 시간은 기록에 들어가지 않는다', () => {
  const d = createFreeDrive(trackOf('aero-field')), run = driver(d);
  d.setInput({ steer: 1, brake: 1 });
  assert.equal(run(600), 0); assert.equal(d.waiting, true); assert.equal(d.race.tick, 0);
  assert.equal(!!d.requestRecover(), false); assert.equal(d.pendingRecover, false);
  d.setInput({ throttle: 1 });
  assert.equal(run(30, false), 0); assert.equal(d.waiting, true, '정지·세로 화면에서는 출발하지 않는다');
  assert.ok(run(5) >= 4); assert.equal(d.waiting, false); assert.equal(d.race.tick, d.session.tick);
  d.setInput({}); const t = d.race.tick; run(10); assert.ok(d.race.tick >= t + 9, '가속을 놓아도 주행은 이어진다');
});

test('물리 계산이 한 번도 돌기 전에 가속이 취소되면 계속 출발 대기다', () => {
  // 240Hz 화면: 가속이 보이는 프레임이 있어도 60Hz 계산은 아직 돌지 않는다
  for (const press of [(d) => d.setInput({ throttle: 1 }), (d) => d.queueThrottleTap()]) {
    const d = createFreeDrive(trackOf('aero-field')); let now = 0, steps = 0; const run = (n) => { for (let i = 0; i < n; i++) steps += d.frame(now += 1000 / 240, true); };
    run(8); press(d); run(2); assert.equal(steps, 0);
    d.setInput({}); d.clearThrottleTap(); run(240);
    assert.equal(d.waiting, true); assert.equal(steps, 0); assert.equal(d.race.tick, 0); assert.equal(d.lastFrame, null);
    assert.equal(!!d.requestRecover(), false, '아직 출발 전이다');
    press(d); run(8);
    assert.equal(d.waiting, false); assert.ok(d.race.tick >= 1); assert.ok(d.view().speed > 0, '첫 계산에 가속이 실렸다');
  }
});

test('제동을 밟은 채 친 가속 탭은 계산에 실리지 않으므로 출발시키지 않는다', () => {
  const d = createFreeDrive(trackOf('aero-field')), run = driver(d);
  d.setInput({ brake: 1 }); d.queueThrottleTap(); run(10);
  assert.equal(d.waiting, true); assert.equal(d.race.tick, 0);
});

test('프레임 사이에 끝난 짧은 가속 탭은 한 틱만 실리고, 취소한 탭은 출발시키지 않는다', () => {
  const d = createFreeDrive(trackOf('aero-field')), run = driver(d);
  d.setInput({ throttle: 1 }); d.setInput({}); d.queueThrottleTap(); d.clearThrottleTap();
  run(5); assert.equal(d.waiting, true);
  d.queueThrottleTap(); run(5);
  assert.equal(d.waiting, false); assert.equal(d.throttleTapUsed, 1);
  d.queueThrottleTap(); d.clearPending(); run(3); assert.equal(d.throttleTapUsed, 1);
});

test('출발한 뒤 계산은 단독 주행 고리와 비트까지 같다', () => {
  const track = trackOf('ridge-park'), a = createFreeDrive(track), b = createDriveLoop(track);
  const input = { throttle: 1, steer: 0.1 }; a.setInput(input); b.setInput(input);
  const ra = driver(a), rb = driver(b); ra(400); rb(400);
  assert.deepEqual(a.session.car, b.session.car); assert.equal(a.session.tick, b.session.tick);
});

for (const { id, ko } of AG07_COURSES) test(`${ko}: 차 한 대로 두 랩을 이어 달리고 직전·베스트 랩이 나온다`, () => {
  const track = trackOf(id), d = createFreeDrive(track);
  assert.deepEqual(d.race.cars.map((c) => c.id), ['car-0']); assert.equal(d.others, undefined); assert.equal(d.selection, undefined);
  lapWith(d, track, 2);
  const s = d.session;
  assert.equal(s.lap, 2); assert.equal(s.lapTimes.length, 2);
  assert.equal(s.bestLap, Math.min(...s.lapTimes)); assert.equal(s.lastLap, s.lapTimes[1]);
  const info = d.raceInfo(); assert.equal(info.finished, false); assert.equal(info.position, null); assert.equal(info.laps, null);
  const hud = ag06Telemetry({ raceInfo: info, view: d.view(), car: d.race.byId['car-0'], artView: 'cockpit', dash: { speed: 1 }, trackName: ko, paused: false });
  assert.equal(hud.free, true); assert.equal(hud.lap, 3); assert.equal(hud.rank, null); assert.equal(hud.maxLaps, null);
  assert.equal(hud.best, s.bestLap); assert.equal(hud.last, s.lastLap);
});

test('복구는 출발 뒤에만 되고 차를 코스로 돌려놓는다', () => {
  const d = createFreeDrive(trackOf('harbor-ring')), run = driver(d);
  d.setInput({ throttle: 1 }); run(120); d.requestRecover(); run(2);
  assert.equal(d.session.recoveries, 1); assert.equal(d.session.surface, 'asphalt');
});

test('파일 규칙: 자유주행 고리는 경기·AI·증강·저장을 불러오지 않고, 기존 단독 주행 주소와 분리된다', () => {
  const src = read('js/sim/free-drive.js');
  assert.deepEqual([...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]), ['./drive-loop.js']);
  assert.doesNotMatch(src.replace(/\/\/.*/g, ''), /window|document|Date\.now|Math\.random|Storage/);
  const view = read('js/ui/view3d.js');
  assert.match(view, /const FREE = SCENE === 'harbor' && !RACE && !SEASON_ROUTE && PARAMS\.get\('free'\) === '1';/);
  assert.match(view, /if\(RACE&&!ACADEMY\)raceResults/);
});
