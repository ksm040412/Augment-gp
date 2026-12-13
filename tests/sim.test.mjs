// 1단계 1-1 하버 링 단독 주행: 경기 계산 검사 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project, deltaS } from '../js/sim/track.js';
import { createCar, stepCar, forwardSpeed } from '../js/sim/car.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame, makeHoldFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P, DT, CAR_SIZE, RECOVERY } from '../js/sim/params.js';
import { createTestDriver } from './helpers/driver.mjs';

const DATA = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8'));
const track = buildTrack(DATA.tracks['harbor-ring']);
const kmh = (v) => v * 3.6;
const IN = (o = {}) => ({ steer: 0, throttle: 0, brake: 0, ...o });
let seqN = 0;
const frame = (o = {}) => makeInputFrame({ carId: 'car-0', tick: 0, seq: ++seqN, ...IN(o) });

function timeUntil(startKmh, input, cond, surface = 'asphalt') {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = startKmh / 3.6;
  let t = 0;
  while (!cond(c) && t < 120) { stepCar(c, input, P, surface, DT); t += DT; }
  return { t, c };
}

// ---- 단위와 코스
test('[단위] 60Hz 고정 계산, 차 길이 약 5m', () => {
  assert.equal(DT, 1 / 60);
  assert.ok(CAR_SIZE.length >= 4.5 && CAR_SIZE.length <= 5.5);
});

test('[코스] 하버 링: 도로 폭 12~15m, 닫힌 코스, 체크포인트 순서', () => {
  for (let i = 0; i < track.count; i++) {
    assert.ok(track.hw[i] * 2 >= 12 - 1e-9 && track.hw[i] * 2 <= 15 + 1e-9, `폭 ${track.hw[i] * 2}`);
  }
  const first = poseAt(track, 0), last = poseAt(track, track.length - 0.01);
  assert.ok(Math.hypot(first.x - last.x, first.y - last.y) < 3, '처음과 끝이 이어짐');
  assert.equal(track.checkpoints[0], 0, '0번 체크포인트 = 결승선');
  for (let k = 1; k < track.checkpoints.length; k++) assert.ok(track.checkpoints[k] > track.checkpoints[k - 1]);
});

test('[코스] 벽이 서로 겹치지 않음: 최소 반경 > 반폭+잔디, 다른 구간과 벽 사이 여유', () => {
  let minR = Infinity;
  for (let i = 0; i < track.count; i++) minR = Math.min(minR, 1 / Math.abs(track.curvature[i] || 1e-9));
  const maxOuter = Math.max(...track.hw) + track.grass;
  assert.ok(minR > maxOuter + 5, `최소 반경 ${minR.toFixed(1)}m`);
  let minGap = Infinity;
  for (let i = 0; i < track.count; i += 2) for (let j = 0; j < track.count; j += 2) {
    const ds = Math.abs(track.cum[i] - track.cum[j]);
    if (Math.min(ds, track.length - ds) < 150) continue;
    minGap = Math.min(minGap, Math.hypot(track.xs[i] - track.xs[j], track.ys[i] - track.ys[j]) - (track.hw[i] + track.hw[j] + 2 * track.grass));
  }
  assert.ok(minGap > 10, `구간 사이 벽 간격 ${minGap.toFixed(1)}m`);
});

// ---- PRD 3쪽 주행 모델 수치
test('[가속] 정지 → 100km/h 약 3초 (2.7~3.3초)', () => {
  const { t } = timeUntil(0, IN({ throttle: 1 }), (c) => kmh(forwardSpeed(c)) >= 100);
  assert.ok(t >= 2.7 && t <= 3.3, `${t.toFixed(2)}초`);
});

test('[최고속도] 300km/h 를 넘지 않고 거의 도달', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  let top = 0;
  for (let i = 0; i < 60 * 60; i++) { stepCar(c, IN({ throttle: 1 }), P, 'asphalt', DT); top = Math.max(top, kmh(forwardSpeed(c))); }
  assert.ok(top <= 300.0001 && top >= 295, `${top.toFixed(1)}km/h`);
});

test('[제동] 250 → 100km/h 최대 제동 약 2초 (1.8~2.2초)', () => {
  const { t } = timeUntil(250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100);
  assert.ok(t >= 1.8 && t <= 2.2, `${t.toFixed(2)}초`);
});

test('[제동 우선] 가속과 브레이크를 함께 누르면 브레이크만 누른 것과 같다', () => {
  const a = timeUntil(250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100).t;
  const b = timeUntil(250, IN({ brake: 1, throttle: 1 }), (c) => kmh(forwardSpeed(c)) <= 100).t;
  assert.equal(a, b);
});

test('[후진] 정지 후 브레이크를 0.5초 더 눌러야 후진', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = 5;
  let stoppedAt = null, reverseAt = null, t = 0;
  for (let i = 0; i < 60 * 3; i++) {
    stepCar(c, IN({ brake: 1 }), P, 'asphalt', DT);
    t += DT;
    const u = forwardSpeed(c);
    if (stoppedAt === null && Math.abs(u) < 0.31) stoppedAt = t;
    if (reverseAt === null && u < -0.05) reverseAt = t;
  }
  assert.ok(stoppedAt !== null && reverseAt !== null);
  const wait = reverseAt - stoppedAt;
  assert.ok(wait >= 0.5 - 1e-9 && wait <= 0.6, `정지 후 ${wait.toFixed(3)}초 뒤 후진`);
  assert.ok(forwardSpeed(c) >= -P.reverseMax - 1e-9);
});

test('[후진] 브레이크를 떼면 후진 대기 시간이 처음부터', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  for (let i = 0; i < 20; i++) stepCar(c, IN({ brake: 1 }), P, 'asphalt', DT); // 0.33초
  stepCar(c, IN(), P, 'asphalt', DT);
  for (let i = 0; i < 20; i++) stepCar(c, IN({ brake: 1 }), P, 'asphalt', DT);
  assert.ok(forwardSpeed(c) > -0.05, '0.33초 + 0.33초로는 후진하지 않음');
});

test('[감속] 가속을 떼면 서서히 줄고, 정지에서 반대로 움직이지 않음', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = 10;
  for (let i = 0; i < 60 * 30; i++) stepCar(c, IN(), P, 'asphalt', DT);
  assert.equal(forwardSpeed(c), 0);
});

test('[조향] 누른 시간에 따라 부드럽게: 0.1초 뒤 아직 끝까지 안 감', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = 20;
  for (let i = 0; i < 6; i++) stepCar(c, IN({ steer: -1, throttle: 1 }), P, 'asphalt', DT);
  assert.ok(c.steer < 0 && c.steer > -1, `조향 상태 ${c.steer.toFixed(2)}`);
});

test('[회전] 고속에서 급하게 꺾으면 궤적이 넓어진다 (80 vs 250km/h 회전 반경)', () => {
  const radius = (v) => {
    const c = createCar({ x: 0, y: 0, heading: 0 });
    c.vx = v / 3.6; c.steer = 1;
    let path = 0, turned = 0, prevH = c.heading;
    for (let i = 0; i < 30; i++) {
      stepCar(c, IN({ steer: 1, throttle: 1 }), P, 'asphalt', DT);
      path += Math.hypot(c.vx, c.vy) * DT;
      turned += Math.abs(c.heading - prevH); prevH = c.heading;
    }
    return path / turned;
  };
  const slow = radius(80), fast = radius(250);
  assert.ok(fast > slow * 3, `80km/h ${slow.toFixed(0)}m, 250km/h ${fast.toFixed(0)}m`);
});

test('[잔디] 속도가 급격히 떨어진다: 200km/h, 가속을 밟아도 1초 뒤 130km/h 미만', () => {
  const grass = timeUntil(200, IN({ throttle: 1 }), () => false, 'grass');
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = 200 / 3.6;
  for (let i = 0; i < 60; i++) stepCar(c, IN({ throttle: 1 }), P, 'grass', DT);
  const asphalt = createCar({ x: 0, y: 0, heading: 0 });
  asphalt.vx = 200 / 3.6;
  for (let i = 0; i < 60; i++) stepCar(asphalt, IN({ throttle: 1 }), P, 'asphalt', DT);
  assert.ok(kmh(forwardSpeed(c)) < 130, `${kmh(forwardSpeed(c)).toFixed(0)}km/h`);
  assert.ok(kmh(forwardSpeed(asphalt)) > 200);
  assert.ok(grass);
});

test('[잔디] 코스 이탈 추가 감속 배율(카드 C05용)이 반영된다', () => {
  const run = (scale) => {
    const c = createCar({ x: 0, y: 0, heading: 0 });
    c.vx = 150 / 3.6;
    for (let i = 0; i < 60; i++) stepCar(c, IN(), { ...P, offTrackDragScale: scale }, 'grass', DT);
    return forwardSpeed(c);
  };
  assert.ok(run(0.5) > run(1));
});

// ---- 세션: 표면, 벽, 체크포인트, 랩, 복구
function placeAt(session, s, lateral, heading = null, speed = 0) {
  const pose = poseAt(track, s);
  const i = pose.index;
  Object.assign(session.car, {
    x: pose.x - track.ty[i] * lateral, y: pose.y + track.tx[i] * lateral,
    heading: heading ?? pose.heading, vx: Math.cos(heading ?? pose.heading) * speed, vy: Math.sin(heading ?? pose.heading) * speed,
  });
  const p = project(track, session.car.x, session.car.y, i);
  Object.assign(session, { index: p.index, s: p.s, lateral: p.lateral, halfWidth: p.halfWidth });
}

test('[출발] 결승선 뒤 도로 위에서 정지 상태로 시작, 1랩 전', () => {
  const s = createSession(track);
  const v = sessionView(s);
  assert.equal(v.surface, 'asphalt');
  assert.equal(v.speed, 0);
  assert.equal(v.started, false);
  assert.ok(Math.abs(v.lateral) < 0.5);
});

test('[표면] 도로 밖으로 나가면 잔디로 판정', () => {
  const s = createSession(track);
  placeAt(s, 200, track.hw[100] + 3);
  stepSession(s, frame());
  assert.equal(s.surface, 'grass');
});

test('[벽] 벽 쪽으로 달리면 속도가 줄고 트랙 쪽으로 밀려난다', () => {
  const s = createSession(track);
  const pose = poseAt(track, 300);
  const outward = pose.heading - Math.PI / 2; // 왼쪽(=lateral +) 벽을 향해 비스듬히
  placeAt(s, 300, track.hw[pose.index] + track.grass - 2, pose.heading - 0.6, 30);
  const before = Math.hypot(s.car.vx, s.car.vy);
  let maxOut = 0;
  for (let i = 0; i < 60; i++) {
    stepSession(s, frame({ throttle: 1, steer: -1 }));
    maxOut = Math.max(maxOut, Math.abs(s.lateral) - (s.halfWidth + track.grass - CAR_SIZE.width / 2));
  }
  assert.ok(maxOut <= 1e-6, `벽 밖으로 ${maxOut.toFixed(3)}m`);
  assert.ok(Math.hypot(s.car.vx, s.car.vy) < before, '속도 감소');
  assert.ok(Number.isFinite(outward));
});

test('[랩] 체크포인트를 순서대로 지나고 결승선을 정방향으로 넘을 때만 랩이 오른다', () => {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  for (let t = 0; t < 60 * 120 && s.lap < 2; t++) stepSession(s, frame(drive(s)));
  assert.equal(s.lap, 2);
  assert.equal(s.lapTimes.length, 2);
  assert.equal(s.recoveries, 0);
});

test('[랩] 출발 직후 결승선 통과는 랩이 아니고, 선 위 왕복과 역주행으로도 랩이 오르지 않는다', () => {
  const s = createSession(track);
  // 결승선을 넘어 1랩 시작
  for (let i = 0; i < 60 * 4; i++) stepSession(s, frame({ throttle: 1 }));
  assert.equal(s.started, true);
  assert.equal(s.lap, 0);
  // 후진으로 결승선 뒤로 갔다가 다시 앞으로 (선 위 왕복)
  for (let i = 0; i < 60 * 6; i++) stepSession(s, frame({ brake: 1 }));
  for (let i = 0; i < 60 * 6; i++) stepSession(s, frame({ throttle: 1 }));
  assert.equal(s.lap, 0);
  // 긴 직선에서 반대 방향으로 달리기 (역주행): 체크포인트를 거꾸로 2개 이상 지나도 통과로 세지 않는다
  const s2 = createSession(track);
  for (let i = 0; i < 60 * 4; i++) stepSession(s2, frame({ throttle: 1 })); // 1랩 시작
  placeAt(s2, 650, 0, poseAt(track, 650).heading + Math.PI);
  const before2 = { nextCp: s2.nextCp, lastCp: s2.lastCp, s: s2.s };
  for (let i = 0; i < 60 * 9; i++) stepSession(s2, frame({ throttle: 1 }));
  assert.ok(before2.s - s2.s > 2 * track.length / track.checkpoints.length, `역주행 거리 ${(before2.s - s2.s).toFixed(0)}m`);
  assert.equal(s2.recoveries, 0);
  assert.equal(s2.lap, 0);
  assert.equal(s2.nextCp, before2.nextCp, '역주행으로 체크포인트 통과 없음');
  assert.equal(s2.lastCp, before2.lastCp);
});

test('[랩] 결승선 통과 시각을 계산 간격 안에서 보간한다', () => {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  for (let t = 0; t < 60 * 120 && s.lap < 1; t++) stepSession(s, frame(drive(s)));
  const lt = s.lapTimes[0];
  // 보간하지 않으면 랩 시간은 항상 1/60초의 배수가 된다
  const frac = Math.abs(lt * 60 - Math.round(lt * 60));
  assert.ok(frac > 1e-6, `1/60초 배수와의 차이 ${frac}`);
  assert.ok(lt > 30 && lt < 60, `랩 ${lt.toFixed(3)}초`);
});

test('[복구] 최근 체크포인트 뒤에서 정지 상태로 시작, 진행 거리를 얻지 않는다', () => {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  while (s.lastCp < 3) stepSession(s, frame(drive(s)));
  for (let i = 0; i < 30; i++) stepSession(s, frame(drive(s)));
  const before = { lap: s.lap, nextCp: s.nextCp, s: s.s, lastCp: s.lastCp };
  stepSession(s, frame({ recover: 1 }));
  const cpS = track.checkpoints[before.lastCp];
  assert.equal(Math.hypot(s.car.vx, s.car.vy), 0, '정지 상태');
  assert.ok(Math.abs(s.s - (cpS - RECOVERY.behindCheckpoint)) < 0.5, `체크포인트 ${cpS.toFixed(0)}m 뒤 ${(cpS - s.s).toFixed(1)}m`);
  assert.ok(s.s < before.s, '진행 거리 줄어듦');
  assert.equal(s.nextCp, before.nextCp);
  assert.equal(s.lap, before.lap);
  assert.equal(s.recoveries, 1);
  assert.equal(s.surface, 'asphalt');
  // 다시 체크포인트를 넘어도 같은 체크포인트를 두 번 세지 않는다
  for (let i = 0; i < 60 * 3; i++) stepSession(s, frame(drive(s)));
  assert.ok(s.lastCp === before.lastCp || s.lastCp === before.nextCp);
});

test('[복구] 잔디에서 3초 멈춰 있으면 자동 복구 (제안)', () => {
  const s = createSession(track);
  placeAt(s, 400, track.hw[200] + 4);
  for (let i = 0; i < Math.ceil(60 * (RECOVERY.stuckTime + 0.2)); i++) stepSession(s, frame());
  assert.equal(s.recoveries, 1);
  assert.equal(s.surface, 'asphalt');
});

test('[11쪽] 기록된 입력으로 화면 없이 한 바퀴를 재현하면 결과가 똑같다', () => {
  const a = createSession(track);
  const drive = createTestDriver(track, P);
  const recorded = [];
  for (let t = 1; t <= 60 * 120 && a.lap < 1; t++) {
    const f = makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...drive(a), recover: t === 900 ? 1 : 0 });
    recorded.push(f);
    stepSession(a, f);
  }
  const b = createSession(track);
  for (const f of recorded) stepSession(b, f);
  assert.equal(a.lap, 1);
  assert.deepEqual(sessionView(b), sessionView(a));
  assert.deepEqual(b.lapTimes, a.lapTimes);
  assert.deepEqual({ ...b.car }, { ...a.car });
});

// ===== Codex v0.1.0 검토 회귀 검사 =====

// --- 1. 복구로 앞으로 가는 악용
function driveUntilCp(s, cp) {
  const drive = createTestDriver(track, P);
  while (s.lastCp !== cp) stepSession(s, frame(drive(s)));
}
function reverseFor(s, sec) {
  for (let i = 0; i < Math.round(60 * sec); i++) stepSession(s, frame({ brake: 1 }));
}

test('[검토1] 체크포인트를 지나 멀리 후진한 뒤 수동 복구: 앞으로 가지 않는다', () => {
  const s = createSession(track);
  driveUntilCp(s, 2);
  reverseFor(s, 30);
  const cpS = track.checkpoints[2];
  const behind = deltaS(track, cpS, s.s);
  assert.ok(behind < -RECOVERY.behindCheckpoint - 10, `체크포인트 대비 ${behind.toFixed(1)}m`);
  const before = { s: s.s, dist: s.dist, nextCp: s.nextCp, lap: s.lap };
  stepSession(s, frame({ recover: 1 }));
  assert.ok(deltaS(track, before.s, s.s) <= 1e-6, `복구 이동 ${deltaS(track, before.s, s.s).toFixed(3)}m`);
  assert.ok(s.dist <= before.dist + 1e-6);
  assert.equal(s.nextCp, before.nextCp);
  assert.equal(s.lap, before.lap);
  assert.equal(Math.hypot(s.car.vx, s.car.vy), 0);
});

test('[검토1] 체크포인트 바로 뒤(15m 안)까지만 후진했다면 기존처럼 체크포인트 15m 뒤로 복구', () => {
  const s = createSession(track);
  driveUntilCp(s, 2);
  // 멈춘 뒤 아주 조금만 후진 → 아직 체크포인트 앞쪽 또는 15m 안
  reverseFor(s, 3);
  const before = s.s;
  stepSession(s, frame({ recover: 1 }));
  const target = track.checkpoints[2] - RECOVERY.behindCheckpoint;
  assert.ok(Math.abs(deltaS(track, target, s.s)) < 0.5 || deltaS(track, before, s.s) <= 1e-6);
  assert.ok(deltaS(track, before, s.s) <= 1e-6, '어느 경우든 앞으로 가지 않음');
});

test('[검토1] 랩 경계: 결승선(0번)을 지나 1랩을 마친 뒤 결승선 뒤로 후진하고 복구', () => {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  while (s.lap < 1) stepSession(s, frame(drive(s)));
  assert.equal(s.lastCp, 0);
  reverseFor(s, 35);
  const before = { s: s.s, dist: s.dist, lap: s.lap, nextCp: s.nextCp };
  assert.ok(deltaS(track, 0, s.s) < -RECOVERY.behindCheckpoint, `결승선 대비 ${deltaS(track, 0, s.s).toFixed(1)}m`);
  stepSession(s, frame({ recover: 1 }));
  assert.ok(deltaS(track, before.s, s.s) <= 1e-6, `복구 이동 ${deltaS(track, before.s, s.s).toFixed(3)}m`);
  assert.equal(s.lap, before.lap);
  // 다시 앞으로 달려 결승선을 넘어도 랩이 오르지 않는다 (다음 체크포인트는 1번)
  for (let i = 0; i < 60 * 8; i++) stepSession(s, frame({ throttle: 1 }));
  assert.equal(s.lap, before.lap);
});

test('[검토1] 출발 전 후진 뒤 복구: 출발 위치로 끌어올려지지 않는다', () => {
  const s = createSession(track);
  const start = s.s;
  reverseFor(s, 6);
  const before = s.s;
  assert.ok(deltaS(track, start, before) < -5, `출발 대비 ${deltaS(track, start, before).toFixed(1)}m`);
  stepSession(s, frame({ recover: 1 }));
  assert.ok(deltaS(track, before, s.s) <= 1e-6);
  assert.equal(s.started, false);
  // 출발 전 앞으로만 갔다면 기존처럼 출발 위치로
  const t = createSession(track);
  for (let i = 0; i < 30; i++) stepSession(t, frame({ throttle: 1 }));
  stepSession(t, frame({ recover: 1 }));
  assert.ok(Math.abs(deltaS(track, start, t.s)) < 0.5);
});

test('[검토1] 자동 복구도 앞으로 가지 않는다 (후진 후 잔디에서 3초 정지)', () => {
  const s = createSession(track);
  driveUntilCp(s, 2);
  reverseFor(s, 30);
  // 같은 진행 거리에서 옆 잔디로 옮겨 멈춰 둔다 (진행 거리 변화 없음)
  const pose = poseAt(track, s.s);
  const i = pose.index, lat = track.hw[i] + 4;
  Object.assign(s.car, { x: pose.x - track.ty[i] * lat, y: pose.y + track.tx[i] * lat, vx: 0, vy: 0 });
  const before = s.s;
  for (let k = 0; k < Math.ceil(60 * (RECOVERY.stuckTime + 0.3)); k++) stepSession(s, frame());
  assert.equal(s.recoveries, 1);
  assert.ok(deltaS(track, before, s.s) <= 0.5, `자동 복구 이동 ${deltaS(track, before, s.s).toFixed(2)}m`);
});

test('[검토1] 진행 거리(dist)는 후진하면 줄고, 정상 주행 1랩이면 코스 길이만큼 는다', () => {
  const s = createSession(track);
  const drive = createTestDriver(track, P);
  while (s.lap < 1) stepSession(s, frame(drive(s)));
  const atLap = s.dist;
  while (s.lap < 2) stepSession(s, frame(drive(s)));
  assert.ok(Math.abs(s.dist - atLap - track.length) < 2, `1랩 진행 ${(s.dist - atLap).toFixed(1)}m / 코스 ${track.length.toFixed(1)}m`);
  const d0 = s.dist;
  reverseFor(s, 10);
  assert.ok(s.dist < d0);
});

// --- 2. hold 입력
test('[검토2] 가속 뒤 hold 프레임: 좌표·방향·속도가 NaN 이 아니고 이전 입력을 유지한다', () => {
  const a = createSession(track), b = createSession(track);
  for (let i = 1; i <= 60; i++) {
    const f = makeInputFrame({ carId: 'car-0', tick: i, seq: i, steer: -1, throttle: 1, brake: 0 });
    stepSession(a, f); stepSession(b, f);
  }
  for (let i = 61; i <= 120; i++) {
    stepSession(a, makeHoldFrame({ carId: 'car-0', tick: i, seq: i }));
    stepSession(b, makeInputFrame({ carId: 'car-0', tick: i, seq: i, steer: -1, throttle: 1, brake: 0 }));
  }
  for (const k of ['x', 'y', 'heading', 'vx', 'vy']) assert.ok(Number.isFinite(a.car[k]), k);
  assert.deepEqual({ ...a.car }, { ...b.car }, 'hold 60회 = 같은 입력 60회');
});

test('[검토2] 복구 뒤 hold 프레임은 복구를 반복하지 않는다', () => {
  const s = createSession(track);
  for (let i = 0; i < 120; i++) stepSession(s, frame({ throttle: 1 }));
  stepSession(s, frame({ throttle: 1, recover: 1 }));
  assert.equal(s.recoveries, 1);
  for (let i = 0; i < 60; i++) stepSession(s, makeHoldFrame({ carId: 'car-0', tick: 0, seq: 0 }));
  assert.equal(s.recoveries, 1);
  assert.ok(Math.hypot(s.car.vx, s.car.vy) > 1, 'hold 는 복구 프레임의 운전 입력(가속)을 유지');
});

test('[검토2] 첫 입력이 hold 면 입력 없음(0)으로 처리한다', () => {
  const s = createSession(track);
  for (let i = 0; i < 30; i++) stepSession(s, makeHoldFrame({ carId: 'car-0', tick: i, seq: i }));
  assert.equal(Math.hypot(s.car.vx, s.car.vy), 0);
  assert.ok(Number.isFinite(s.car.x));
});

// --- 3. 잔디 저속 탈출
test('[검토3] 잔디에 멈춘 차가 가속 3초로 스스로 움직인다 (5m 이상)', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  for (let i = 0; i < 180; i++) stepCar(c, IN({ throttle: 1 }), P, 'grass', DT);
  assert.ok(c.x > 5, `${c.x.toFixed(2)}m`);
});

test('[검토3] 잔디에 멈춘 차가 후진으로도 빠져나온다 (3초 동안 2m 이상)', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  for (let i = 0; i < 180; i++) stepCar(c, IN({ brake: 1 }), P, 'grass', DT);
  assert.ok(c.x < -2, `${c.x.toFixed(2)}m`);
});

test('[검토3] 잔디 고속 급감속은 그대로: 200km/h에서 1초 뒤 130km/h 미만', () => {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = 200 / 3.6;
  for (let i = 0; i < 60; i++) stepCar(c, IN({ throttle: 1 }), P, 'grass', DT);
  assert.ok(kmh(forwardSpeed(c)) < 130, `${kmh(forwardSpeed(c)).toFixed(0)}km/h`);
});

test('[검토3] 세션: 잔디에 멈춘 차가 가속으로 도로에 돌아오고 자동 복구가 일어나지 않는다', () => {
  const s = createSession(track);
  placeAt(s, 300, track.hw[150] + 6, poseAt(track, 300).heading - 0.5); // 도로 쪽으로 비스듬히
  stepSession(s, frame());
  assert.equal(s.surface, 'grass');
  let back = false;
  for (let i = 0; i < 60 * 10 && !back; i++) { stepSession(s, frame({ throttle: 1 })); back = s.surface === 'asphalt'; }
  assert.ok(back, '10초 안에 도로 복귀');
  assert.equal(s.recoveries, 0);
});

// --- 4. FPS별 계산 순번
import { createFixedClock, createFrameTimer } from '../js/sim/clock.js';
function ticksAtCommonTimes(fps, seconds, commonHz) {
  const c = createFixedClock({ hz: 60 });
  const t = createFrameTimer(c);
  const every = fps / commonHz;
  const out = [];
  for (let k = 0; k <= seconds * fps; k++) {
    t.frame((k * 1000) / fps, true);
    if (k % every === 0) out.push(c.tick);
  }
  return out;
}

test('[검토4] 120초 동안 30/60/120 FPS 공통 시각의 계산 순번이 모두 같다', () => {
  const a = ticksAtCommonTimes(30, 120, 30), b = ticksAtCommonTimes(60, 120, 30), c = ticksAtCommonTimes(120, 120, 30);
  assert.equal(a.length, 3601);
  let diff = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] || b[i] !== c[i]) diff++;
  assert.equal(diff, 0, `${diff}개 시각에서 순번 차이`);
  assert.equal(b.at(-1), 7200, '120초 = 7200회');
});

test('[검토4] 같은 입력이면 30/60 FPS 화면에서 같은 시각의 차 위치가 같다', () => {
  const run = (fps) => {
    const c = createFixedClock({ hz: 60 });
    const t = createFrameTimer(c);
    const s = createSession(track);
    const drive = createTestDriver(track, P);
    const pos = [];
    for (let k = 0; k <= 60 * fps; k++) {
      t.frame((k * 1000) / fps, true, (tick) => stepSession(s, makeInputFrame({ carId: 'car-0', tick, seq: tick, ...drive(s) })));
      if (k % (fps / 30) === 0) pos.push([s.car.x, s.car.y]);
    }
    return pos;
  };
  const a = run(30), b = run(60);
  let maxD = 0;
  for (let i = 0; i < a.length; i++) maxD = Math.max(maxD, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  assert.equal(maxD, 0, `최대 위치 차이 ${maxD}m`);
});

test('[검토4] 기본 수치는 바뀌지 않았다: 300km/h, 0→100 3.02초, 250→100 2.03초', () => {
  const t100 = timeUntil(0, IN({ throttle: 1 }), (c) => kmh(forwardSpeed(c)) >= 100).t;
  const tb = timeUntil(250, IN({ brake: 1 }), (c) => kmh(forwardSpeed(c)) <= 100).t;
  assert.equal(t100.toFixed(2), '3.02');
  assert.equal(tb.toFixed(2), '2.03');
  assert.equal(P.vmax * 3.6, 300);
});
