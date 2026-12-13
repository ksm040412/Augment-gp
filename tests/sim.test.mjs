// 1단계 1-1 하버 링 단독 주행: 경기 계산 검사 (화면 없이 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createCar, stepCar, forwardSpeed } from '../js/sim/car.js';
import { createSession, stepSession, sessionView } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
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
