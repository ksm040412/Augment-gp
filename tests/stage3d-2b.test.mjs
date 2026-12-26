// 3D-2 두 번째 작업: T-Cam 차를 실제 플레이어 주행(60Hz 물리)과 연결 (js/sim/drive-loop.js, tcam.js lerpPose).
// 화면 없이 Node 에서 검사한다. 화면 프레임 간격(30·60FPS·불규칙)과 관계없이 같은 입력이면 같은 결과인지,
// 복구 직후·정지 중 그리기 자세가 튀지 않는지, 경기 계산 파일 규칙(DOM·시계·난수 금지)을 지키는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { lerpPose, tcamPose } from '../js/render/3d/tcam.js';
import { createTestDriver } from './helpers/driver.mjs';

const DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(DEF);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// 기준 입력: 검사용 자동 운전자로 2바퀴 + 중간에 제동·후진·복구 요청을 섞은 입력 목록 (계산 순번마다 1개)
function makeScript() {
  const s = createSession(track, { carId: 'car-0' });
  const decide = createTestDriver(track, P);
  const list = [];
  let tick = 0;
  const push = (d) => { list.push(d); stepSession(s, makeInputFrame({ carId: 'car-0', tick: ++tick, seq: tick, ...d })); };
  while (s.lapTimes.length < 2) push(decide(s));
  for (let i = 0; i < 90; i++) push({ steer: 0, throttle: 1, brake: 1 }); // 가속·제동 동시 (제동 우선)
  for (let i = 0; i < 150; i++) push({ steer: 0, throttle: 0, brake: 1 }); // 정지 → 0.5초 뒤 후진
  push({ steer: 0, throttle: 0, brake: 0, recover: true }); // 복구 요청
  for (let i = 0; i < 120; i++) push({ steer: 1, throttle: 1, brake: 0 });
  return { list, ref: s };
}
const { list: SCRIPT, ref: REF } = makeScript();
const state = (s) => ({ tick: s.tick, x: s.car.x, y: s.car.y, heading: s.car.heading, vx: s.car.vx, vy: s.car.vy, lap: s.lap, lapTimes: [...s.lapTimes], recoveries: s.recoveries, nextCp: s.nextCp });

function replay(frameMs) {
  const d = createDriveLoop(track, { carId: 'car-0' });
  d.playInputs(SCRIPT);
  let now = 1000, i = 0;
  d.frame(now, true); // 기준 시각만 잡는다
  while (d.scriptLeft > 0) { now += typeof frameMs === 'function' ? frameMs(i++) : frameMs; d.frame(now, true); }
  return d;
}

test('[3D-2b] 같은 입력은 화면 30·60·144FPS·불규칙 간격에서 같은 위치·랩 결과 (60Hz 고정 계산)', () => {
  assert.ok(SCRIPT.length > 4000 && REF.lapTimes.length === 2 && REF.recoveries >= 1, `${SCRIPT.length} ${REF.lapTimes} ${REF.recoveries}`);
  const want = state(REF);
  for (const ms of [1000 / 60, 1000 / 30, 1000 / 144, (i) => [7, 23, 16.6, 41, 3, 50][i % 6]]) {
    const got = state(replay(ms).session);
    assert.deepEqual(got, want, String(ms));
  }
});

test('[3D-2b] 입력은 차량 ID 가 붙은 입력 프레임으로만 전달된다 (kind set, seq 증가)', () => {
  const d = createDriveLoop(track, { carId: 'car-0' });
  d.setInput({ steer: -1, throttle: 1, brake: 0 });
  d.frame(0, true); d.frame(1000 / 60 * 3, true);
  const f = d.lastFrame;
  assert.equal(f.carId, 'car-0');
  assert.equal(f.kind, 'set');
  assert.equal(f.tick, 3);
  assert.equal(f.seq, 3);
  assert.deepEqual([f.steer, f.throttle, f.brake, f.recover], [-1, 1, 0, 0]);
  assert.equal(d.session.tick, 3);
});

test('[3D-2b] 정지(active=false)·탭 숨김 동안 계산하지 않고, 돌아와도 밀린 시간을 따라잡지 않는다', () => {
  const d = createDriveLoop(track);
  d.setInput({ throttle: 1 });
  d.frame(0, true);
  assert.equal(d.frame(100, true), 5); // 100ms → 6회 분량이지만 한 번에 최대 5회
  const t = d.session.tick;
  for (let now = 100; now < 5000; now += 16) d.frame(now, false);
  assert.equal(d.session.tick, t, '정지 중 계산 없음');
  d.hide(); d.show();
  assert.equal(d.frame(60000, true), 0, '복귀 첫 프레임은 기준 시각만');
  assert.equal(d.frame(60000 + 1000 / 60, true), 1);
});

test('[3D-2b] 그리기 자세: 두 계산 사이 보간, 복구 직후·정지 중에는 뒤로 튀지 않음', () => {
  const d = createDriveLoop(track);
  d.setInput({ throttle: 1 });
  let now = 0; d.frame(now, true);
  for (let i = 0; i < 120; i++) { now += 1000 / 60; d.frame(now, true); }
  now += 1000 / 120; d.frame(now, true); // 반 칸
  let q = d.poses();
  assert.ok(q.alpha > 0.45 && q.alpha < 0.55, String(q.alpha));
  const mid = lerpPose(q.prev, q.cur, q.alpha);
  assert.ok(Math.hypot(mid.x - q.prev.x, mid.y - q.prev.y) > 0.05 && Math.hypot(mid.x - q.cur.x, mid.y - q.cur.y) > 0.05);
  // 정지: 보간 비율이 0으로 돌아가도 prev = cur 이라 그리기 자세가 마지막 계산 자세 그대로
  d.frame(now + 5, false);
  q = d.poses();
  assert.deepEqual(lerpPose(q.prev, q.cur, q.alpha), { ...q.cur });
  // 복구 직후: 보간 없이 새 위치 (T-Cam 이 복구 지점을 바로 따라감)
  d.requestRecover();
  d.frame(now + 10, true); d.frame(now + 10 + 1000 / 60, true);
  q = d.poses();
  assert.equal(q.recoveries, 1);
  assert.deepEqual(q.prev, q.cur);
  const p = lerpPose(q.prev, q.cur, 0.7);
  assert.ok(Math.abs(p.x - q.cur.x) < 1e-9 && Math.abs(p.y - q.cur.y) < 1e-9);
  const cam = tcamPose(p);
  assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.lookY));
});

test('[3D-2b] 복구 요청은 일회성이고 clearPending 으로 비운다 (입력 고착 방지)', () => {
  const d = createDriveLoop(track);
  assert.equal(d.requestRecover(), true);
  d.clearPending();
  d.frame(0, true); d.frame(1000 / 60, true);
  assert.equal(d.session.recoveries, 0);
  d.requestRecover();
  d.frame(2000 / 60, true); d.frame(3000 / 60, true);
  assert.equal(d.session.recoveries, 1);
  assert.equal(d.pendingRecover, false);
  d.frame(4000 / 60, true);
  assert.equal(d.lastFrame.recover, 0, '다음 계산에는 복구 명령이 없다');
});

test('[3D-2b] lerpPose: ±π 경계에서 짧은 쪽으로 돌고, 비율은 0~1로 제한', () => {
  const a = { x: 0, y: 0, heading: Math.PI - 0.1 }, b = { x: 2, y: 0, heading: -Math.PI + 0.1 };
  const m = lerpPose(a, b, 0.5);
  assert.ok(Math.abs(Math.abs(m.heading) - Math.PI) < 1e-9, String(m.heading));
  assert.equal(m.x, 1);
  const e = lerpPose(a, b, 2);
  assert.ok(e.x === 2 && Math.abs(e.heading - (Math.PI + 0.1)) < 1e-12, JSON.stringify(e));
  assert.deepEqual(lerpPose(a, b, -1), { ...a });
});

test('[3D-2b] 경기 계산 규칙: drive-loop 는 DOM·실제 시각·난수를 쓰지 않고 그리기 파일을 불러오지 않는다', () => {
  const src = read('js/sim/drive-loop.js').replace(/\/\/.*$/gm, '');
  assert.ok(!/document|window|Date\.now|Math\.random|performance\.now|requestAnimationFrame/.test(src));
  assert.ok(!/from '\.\.\/(render|ui|input)\//.test(src));
  // 시계의 alpha 는 읽기 전용 (계산 결과에 영향 없음): advance 안에서 쓰지 않는다
  const clock = read('js/sim/clock.js');
  assert.match(clock, /get alpha\(\) \{\s*return Math\.min\(1, Math\.max\(0, acc\)\);/);
});

test('[3D-2b] 주행 모드 화면 흐름: ?view=3d&drive=1 만 실제 주행, 기본 T-Cam·차량 ID car-0, 입력 부품은 2D 와 같음', () => {
  const v = read('js/ui/view3d.js');
  assert.match(v, /evolutionActive=catalog\.evolution===true/);
  assert.match(v, /evolutionActive=evolutionActive&&augmentRuntime\.isEvolutionRace\?\.\(drive\.race\)===true/);
  assert.match(v, /const DRIVE = SCENE === 'harbor' && \(PARAMS\.get\('drive'\) === '1' \|\| CIRCUIT\)/); // 2-2c: &race=1(8대 경기)과 &free=1(자유주행)도 실제 주행
  assert.match(v, /const CIRCUIT = RACE \|\| FREE;/);
  assert.match(v, /const RACE = SCENE === 'harbor' && PARAMS\.get\('race'\) === '1'/);
  // 경기 설정(raceOptions)은 경기일 때만 만들고, 경기 · 자유주행 · 단독 주행이 서로 다른 고리를 쓴다. ?view=3d&drive=1 은 그대로 단독 세션
  const options = /const raceOptions = RACE \? \{([\s\S]*?)\} : null;/.exec(v)?.[1]; assert.ok(options);
  assert.match(options, /carId: PLAYER_CAR, paces: RACE_PACES, styles: raceStyles\(\), order: RACE_GRID\.order,/);
  assert.match(options, /selectAugments: !ag07Practice,\s*selectionSeed: raceCardSeed\(RACE_GRID\.seasonSeed,RACE_SETUP\.round,ag07Launch\?\.seed\),\s*selectOpponentAugments: !!ag07Presentation && !ag07Practice, lights:ag07Launch\?\.lights, stage4:stage4Active, catalog30:catalog30Active, evolution:evolutionActive, extendedEvolution, legendaryTrial, legendaryOverrides, enableSynergy $/);
  // 새 규칙이 기본이다. 예전 저장을 이어 갈 때만 표시가 없으면 규칙 1, 2면 규칙 2를 쓴다
  assert.match(v, /let enableSynergy=synergyApi\?\.enableSynergies,legacyRules=0;/);
  assert.match(v, /if\(prior\.kind==='checkpoint'&&prior\.payload\.synergyRules===undefined\)\{\s*enableSynergy=\(await import\('\.\.\/sim\/synergy-runtime-v1\.js'\)\)\.enableSynergiesV1;\s*legendaryOverrides=ag07RaceOptions\.AG07_LEGACY_LEGENDARY;legacyRules=1;/);
  assert.match(v, /else if\(prior\.kind==='checkpoint'&&prior\.payload\.synergyRules===2\)\{\s*legendaryOverrides=ag07RaceOptions\.AG07_RULES2_LEGENDARY;legacyRules=2;/);
  assert.match(v, /drive=RACE\?createRaceLoop\(track,raceOptions\):FREE\?createFreeDrive\(track,\{carId:PLAYER_CAR\}\):createDriveLoop\(track,\{carId:PLAYER_CAR\}\);/);
  assert.match(v, /const FREE = SCENE === 'harbor' && !RACE && !SEASON_ROUTE && PARAMS\.get\('free'\) === '1';/);
  assert.deepEqual([...v.matchAll(/createRaceLoop\(track,([^;]*)\);/g)].map((m) => m[1]).slice(1), ['{...raceOptions,legendaryTrial:null,legendaryOverrides:null}'], '경기 고리를 다시 만드는 곳은 전설 시험값을 끄는 한 곳뿐');
  assert.match(v, /extendedEvolution=evolutionActive&&\(catalog\.extendedEvolution\?\?\(evolutionOption==='extended'\)\)/);
  assert.match(v, /if\(RACE&&catalog30Active&&\(catalog\.synergy\?\?\(synergyOption==='1'\)\)\)/);
  assert.match(v, /const PLAYER_CAR = 'car-0'/);
  assert.match(read('js/main.js'), /'car-0'/);
  for (const name of ['createPointerTracker', 'createKeyState', 'combineInputs', 'applyAutoAccel', 'bindTouchButtons', 'bindKeyboard', 'bindSafetyClear', 'blockPageGestures']) assert.ok(v.includes(`${name}(`), name);
  assert.match(v, /PARAMS\.get\('cam'\) \|\| \(DRIVE \? 'tcam' : 'overview'\)/);
  // 장면 파일은 실제 주행 차를 player.pose()(보간된 물리 자세)로만 그린다. 물리 상태를 바꾸지 않는다
  const scene = read('js/render/3d/harbor-scene.js').replace(/\/\/.*$/gm, '');
  assert.ok(!/stepSession|recover\(|setInput|session\./.test(scene));
});
