// 2-2d 바퀴 조향·회전 표현 (그리기 전용) 단위 검사. 화면 없이 Node 에서 돈다.
// 앞바퀴 조향각·굴림 회전(정지·전진·후진·복구·멈춤·보간)·고속 흐린 바퀴·바퀴 형상·물리 결과 동일성·파일 규칙을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/three.module.js';
import { buildTrack } from '../js/sim/track.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { goTickOf } from '../js/sim/race.js';
import { CAR_SIZE } from '../js/sim/params.js';
import { racePaces } from '../js/ui/race-setup.js';
import { WHEEL_SPIN, WHEEL_SLOTS, wheelMounts, wheelEuler, steerAngle, lerpRoll, createSpin, spinStep, resetSpin, buildTireModel } from '../js/render/3d/car-wheels.js';
import { WHEEL_LOOK, LIVERIES } from '../js/render/3d/car-livery.js';
import { buildCarModel, CAR_DIM } from '../js/render/3d/car-model.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const STEP = 1000 / 60;
const GO = goTickOf();
const R = CAR_DIM.wheelFront.radius;

test('[2-2d] 앞바퀴 조향각: 오른쪽(+) 조향 = 앞바퀴가 오른쪽으로, 최대 20°(제안), −1~1 밖·NaN 은 잘라냄', () => {
  assert.equal(steerAngle(0), 0);
  assert.ok(Math.abs(steerAngle(1) - (20 * Math.PI) / 180) < 1e-12 && Math.abs(steerAngle(-1) + (20 * Math.PI) / 180) < 1e-12);
  assert.equal(steerAngle(3), steerAngle(1)); assert.equal(steerAngle(NaN), 0);
  assert.ok(Math.abs(steerAngle(0.5) - steerAngle(1) / 2) < 1e-12);
  assert.equal(lerpRoll(10, 12, 0.25), 10.5); assert.equal(lerpRoll(10, 12, 2), 12); assert.equal(lerpRoll(10, 12, -1), 10);
});

test('[2-2d] 굴림 회전: 처음 프레임 0, 정지 = 멈춤, 전진 = 앞으로, 후진 = 거꾸로, 순간이동(20m 초과)은 돌리지 않음', () => {
  const s = createSpin();
  spinStep(s, 100, R); assert.equal(s.angle, 0, '처음 프레임은 기준만 잡는다');
  spinStep(s, 100, R); assert.equal(s.angle, 0, '정지');
  spinStep(s, 100.1, R); assert.ok(Math.abs(s.angle - 0.1 / R) < 1e-12 && s.rate > 0, '전진 0.1m = 0.1/반지름 라디안');
  const a = s.angle;
  spinStep(s, 100.05, R); assert.ok(Math.abs(s.angle - (a - 0.05 / R)) < 1e-12 && s.rate < 0, '후진 = 거꾸로');
  const b = s.angle;
  spinStep(s, 160, R); assert.equal(s.angle, b, '한 프레임 60m = 순간이동 → 돌리지 않음');
  spinStep(s, NaN, R); assert.equal(s.angle, b, '자료 오류 → 돌리지 않음');
  resetSpin(s); spinStep(s, 500, R); assert.equal(s.angle, b, '다시 보이기 시작한 첫 프레임은 돌리지 않음');
  assert.ok(s.angle >= 0 && s.angle < 2 * Math.PI);
});

test('[2-2d] 고속 착시 방지: 한 프레임 회전이 무늬 주기 40% 넘으면 흐린 바퀴, 28% 밑으로 내려와야 무늬 바퀴 (사이 간격 → 깜빡임 없음), 한 프레임 회전 상한', () => {
  const P = WHEEL_SPIN.period, d = (ratio) => ratio * P * R; // 주기 비율 → 굴린 거리
  const s = createSpin();
  let roll = 0;
  spinStep(s, roll, R);
  const go = (ratio) => { roll += d(ratio); const before = s.angle; spinStep(s, roll, R); let da = s.angle - before; if (da < -Math.PI) da += 2 * Math.PI; if (da > Math.PI) da -= 2 * Math.PI; return da; };
  assert.ok(Math.abs(go(0.3) - 0.3 * P) < 1e-9 && !s.blur, '느림 = 무늬, 실제 회전 그대로');
  go(0.39); assert.ok(!s.blur);
  const fast = go(1.7); assert.ok(s.blur, '빠름 = 흐린 바퀴');
  assert.ok(fast > 0 && fast <= WHEEL_SPIN.blurCap * P + 1e-12, `흐린 바퀴 회전 상한 ${fast}`);
  go(0.35); assert.ok(s.blur, '28~40% 사이는 그대로 (켜고 끄기 간격)');
  for (let k = 1; k < WHEEL_SPIN.sharpHold; k++) { go(0.27); assert.ok(s.blur, `28% 밑 ${k}프레임째는 아직 흐림 (v0.2.35 P3 안정화)`); }
  go(0.27); assert.ok(!s.blur, `28% 밑이 ${WHEEL_SPIN.sharpHold}프레임 이어지면 무늬`);
  const back = go(-1.7); assert.ok(s.blur && back < 0, '빠른 후진도 흐린 바퀴, 회전 방향은 뒤');
  // 무늬 바퀴는 한 프레임 주기의 45% 를 넘게 돌지 않는다 (반 주기 넘으면 거꾸로 도는 것처럼 보임)
  assert.ok(WHEEL_SPIN.sharpCap < 0.5 && WHEEL_SPIN.blurOn < WHEEL_SPIN.sharpCap && WHEEL_SPIN.blurOff < WHEEL_SPIN.blurOn);
});

test('[2-2d] 같은 거리면 FPS 와 무관하게 같은 회전 (느린 구간, 30·60·120FPS)', () => {
  const total = 3.3; // m, 무늬 바퀴 범위 안의 속도
  const out = [30, 60, 120].map((fps) => {
    const s = createSpin(); spinStep(s, 0, R);
    const n = fps; for (let k = 1; k <= n; k++) spinStep(s, (total * k) / n, R); // 1초 동안 3.3m (약 12km/h)
    return s.angle;
  });
  for (const a of out) assert.ok(Math.abs(a - (total / R) % (2 * Math.PI)) < 1e-9, `${out}`);
});

test('[2-2d] 바퀴 회전 방향 (Three.js 행렬): 굴림 각이 늘면 네 바퀴 모두 위쪽이 앞(+f)으로, 오른쪽 조향이면 앞바퀴만 오른쪽(+r)으로, 바깥 옆면은 바깥', () => {
  const M = (w, st, spin) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...wheelEuler(w, st, spin), 'YXZ'));
  for (const w of wheelMounts()) {
    const top0 = new THREE.Vector3(0, 1, 0).applyMatrix4(M(w, 0, 0)), top1 = new THREE.Vector3(0, 1, 0).applyMatrix4(M(w, 0, 0.1));
    assert.ok(top1.x - top0.x > 0.09, `${w.name} 굴림 방향 ${top1.x - top0.x}`);
    const out = new THREE.Vector3(0, 0, 1).applyMatrix4(M(w, 0, 0));
    assert.ok(Math.sign(out.z) === w.side && Math.abs(out.z) > 0.999, `${w.name} 바깥 옆면`);
    const fwd = new THREE.Vector3(1, 0, 0).applyMatrix4(M(w, steerAngle(1), 0)).multiplyScalar(w.side < 0 ? -1 : 1); // 왼쪽 바퀴는 반 바퀴 돌아 있다
    if (w.front) assert.ok(fwd.z > 0.33 && Math.abs(Math.atan2(fwd.z, fwd.x) - steerAngle(1)) < 1e-9, `${w.name} 오른쪽 조향 ${fwd.z}`);
    else assert.ok(Math.abs(fwd.z) < 1e-12, `${w.name} 뒷바퀴는 꺾이지 않음`);
  }
});

test('[2-2d] 바퀴 형상: 98 삼각형, 모든 면이 바깥을 봄·법선 일치, 옆면 표시 3칸·휠 살 6개·너트, 흐린 바퀴는 무늬 없이 평균색, 반지름 1·폭 1 (+너트)', () => {
  for (const blurred of [false, true]) {
    const T = buildTireModel({ blurred });
    assert.equal(T.triangleCount, 98); assert.equal(T.slots.length, T.vertexCount);
    assert.ok(T.positions.every(Number.isFinite));
    for (let t = 0; t < T.triangleCount; t++) {
      const v = [0, 1, 2].map((k) => { const i = T.indices[3 * t + k]; return [T.positions[3 * i], T.positions[3 * i + 1], T.positions[3 * i + 2]]; });
      const n = [0, 1, 2].map((c) => { const a = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], b = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]; return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]][c]; });
      const i0 = T.indices[3 * t], vn = [T.normals[3 * i0], T.normals[3 * i0 + 1], T.normals[3 * i0 + 2]];
      assert.ok(Math.hypot(...n) > 1e-9, `${t} 크기 0`);
      assert.ok(n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] > 0, `${blurred} ${t} 법선 반대`);
      const c = [0, 1, 2].map((k) => (v[0][k] + v[1][k] + v[2][k]) / 3);
      assert.ok(c[0] * vn[0] + c[1] * vn[1] + c[2] * vn[2] > 0, `${blurred} ${t} 안쪽을 봄`); // 가운데(원점)에서 바깥으로
    }
    const used = new Set([...T.slots].map((k) => WHEEL_SLOTS[k]));
    if (blurred) assert.deepEqual([...used].sort(), ['hubBlur', 'markBlur', 'nut', 'tire', 'treadBlur']);
    else assert.deepEqual([...used].sort(), ['hub', 'hubGap', 'mark', 'nut', 'tire', 'tread']);
    for (let k = 0; k < T.vertexCount; k++) {
      assert.ok(Math.hypot(T.positions[3 * k], T.positions[3 * k + 1]) <= 1 + 1e-6);
      assert.ok(T.positions[3 * k + 2] >= -0.5 - 1e-6 && T.positions[3 * k + 2] <= 0.5 + WHEEL_SPIN.nutOut + 1e-6);
    }
  }
  const T = buildTireModel();
  const faceSlots = (name) => { const p = T.parts.find((q) => q.name === name); return Array.from({ length: p.triCount }, (_, j) => WHEEL_SLOTS[T.slots[T.indices[3 * (p.triStart + j)]]]); };
  assert.equal(faceSlots('sidewall').filter((s) => s === 'mark').length / 2, 3, '옆면 표시 3칸');
  assert.equal(faceSlots('hub').filter((s) => s === 'hub').length / 2, 6, '휠 살 6개');
  assert.equal(faceSlots('tread').filter((s) => s === 'tread').length / 2, 6, '윗면 띠 명암 6칸');
});

test('[2-2d] 바퀴 색·자리: 슬릭 = 리버리 타이어 색, 표시·명암은 어두운 회색(절제), 흐린 색 = 무늬 평균, 네 바퀴 좌우 대칭·차 크기 안·땅에 닿음', () => {
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  assert.equal(WHEEL_LOOK.tire, LIVERIES.teal.slots.tire);
  for (const k of WHEEL_SLOTS) assert.match(WHEEL_LOOK[k], /^#[0-9A-F]{6}$/, k);
  assert.ok(lum(WHEEL_LOOK.tread) - lum(WHEEL_LOOK.tire) < 16 && lum(WHEEL_LOOK.mark) - lum(WHEEL_LOOK.tire) < 40, '은은한 명암');
  assert.ok(lum(WHEEL_LOOK.tire) < lum(WHEEL_LOOK.treadBlur) && lum(WHEEL_LOOK.treadBlur) < lum(WHEEL_LOOK.tread));
  assert.ok(lum(WHEEL_LOOK.hubGap) < lum(WHEEL_LOOK.hubBlur) && lum(WHEEL_LOOK.hubBlur) < lum(WHEEL_LOOK.hub));
  const W = wheelMounts();
  assert.equal(W.length, 4);
  for (const w of W) {
    assert.equal(w.u, w.radius, `${w.name} 땅에 닿음`);
    assert.ok(Math.abs(w.r) + w.width * (0.5 + WHEEL_SPIN.nutOut) <= CAR_SIZE.width / 2, `${w.name} 차 폭 안`);
    const twin = W.find((q) => q.front === w.front && q.side === -w.side);
    assert.ok(twin.r === -w.r && twin.f === w.f && twin.radius === w.radius);
  }
  // 몸체 형상은 바퀴를 빼고 가벼워졌다 (기존 620 → 바퀴 4 × 44 삼각형 뺀 444)
  assert.equal(buildCarModel().triangleCount, 444);
});

test('[2-2d] 단독 주행 고리: 굴린 거리 = 앞 방향 이동 누적 (전진 +, 정지 그대로, 후진 −), 복구한 계산은 쌓지 않음, 멈추면 prev = cur, 물리는 직접 계산과 비트까지 같음', () => {
  // 가속 3초 → 브레이크로 정지 → 계속 눌러 후진 → 복구 1회 → 정지
  const S = [];
  for (let i = 0; i < 180; i++) S.push({ steer: i > 90 ? 0.4 : 0, throttle: 1, brake: 0 });
  for (let i = 0; i < 260; i++) S.push({ steer: 0, throttle: 0, brake: 1 });
  S.push({ steer: 0, throttle: 0, brake: 0, recover: true });
  for (let i = 0; i < 30; i++) S.push({ steer: 0, throttle: 0, brake: 0 });
  const L = createDriveLoop(track);
  const ref = createSession(track, { carId: 'car-0' });
  L.playInputs(S);
  let now = 0, seq = 0, minRoll = Infinity, maxRoll = -Infinity, sawReverse = false, recTick = 0, path = 0;
  L.frame(now, true);
  while (L.scriptLeft > 0) {
    now += STEP;
    const before = L.poses();
    L.frame(now, true);
    const q = L.poses();
    if (q.tick === before.tick) continue;
    const f = S[q.tick - 1];
    stepSession(ref, makeInputFrame({ carId: 'car-0', tick: q.tick, seq: ++seq, steer: f.steer, throttle: f.throttle, brake: f.brake, recover: !!f.recover }));
    assert.deepEqual([L.session.car.x, L.session.car.y, L.session.car.heading, L.session.car.vx, L.session.car.vy], [ref.car.x, ref.car.y, ref.car.heading, ref.car.vx, ref.car.vy], `순번 ${q.tick} 물리 같음`);
    assert.equal(q.prevRoll, before.curRoll, '이번 계산의 prev = 지난 cur');
    if (q.recoveries !== before.recoveries) { recTick = q.tick; assert.equal(q.curRoll, q.prevRoll, '복구한 계산은 굴린 거리를 쌓지 않음'); }
    else {
      const d = (q.cur.x - q.prev.x) * Math.cos(q.cur.heading) + (q.cur.y - q.prev.y) * Math.sin(q.cur.heading);
      assert.ok(Math.abs(q.curRoll - q.prevRoll - d) < 1e-12);
      path += Math.hypot(q.cur.x - q.prev.x, q.cur.y - q.prev.y);
      if (q.curRoll < q.prevRoll - 1e-6) sawReverse = true;
    }
    minRoll = Math.min(minRoll, q.curRoll); maxRoll = Math.max(maxRoll, q.curRoll);
  }
  assert.ok(recTick > 0 && sawReverse, `복구 ${recTick}, 후진 ${sawReverse}`);
  assert.ok(maxRoll > 40 && L.poses().curRoll < maxRoll - 0.5, `전진 뒤 후진으로 줄어듦 ${maxRoll} → ${L.poses().curRoll}`);
  assert.ok(maxRoll <= path + 1e-9, '앞 방향 거리는 실제 이동 거리를 넘지 않음');
  const end = L.poses();
  assert.ok(Math.abs(end.curRoll - end.prevRoll) < 1e-9 || end.cur.x === end.prev.x, '마지막 정지');
  // 멈춤(정지·숨김): prev = cur 이라 보간해도 바퀴가 돌지 않음
  L.frame(now + 5, false);
  const z = L.poses(); assert.equal(z.prevRoll, z.curRoll);
  L.hide(); L.show(); assert.equal(L.poses().prevRoll, L.poses().curRoll);
});

test('[2-2d] 8대 경기 고리: 8대 모두 굴린 거리·조향 상태를 그리기용으로 줌 (출발 전 0 = 바퀴 멈춤), 출발 뒤 AI 7대 굴림 증가, 멈추면 prev = cur', () => {
  const L = createRaceLoop(track, { paces: racePaces({ round: 1, difficulty: 'normal' }) });
  const S = Array.from({ length: GO + 240 }, (_, i) => ({ steer: 0, throttle: i > GO ? 1 : 0, brake: 0 }));
  L.playInputs(S);
  let now = 0;
  L.frame(now, true);
  while (L.race.tick < GO - 1) { now += STEP; L.frame(now, true); }
  for (const o of [L.poses(), ...L.others()]) assert.ok(o.curRoll === 0 && o.prevRoll === 0, '출발 전 (잠금) 굴림 없음');
  while (L.scriptLeft > 0) { now += STEP; L.frame(now, true); }
  const others = L.others();
  assert.equal(others.length, 7);
  for (const o of others) {
    assert.ok(o.curRoll > 20 && Number.isFinite(o.prevSteer) && Number.isFinite(o.curSteer), `${o.id} 굴림 ${o.curRoll}`);
    assert.ok(o.curRoll - o.prevRoll > 0, `${o.id} 마지막 계산도 전진`);
  }
  assert.ok(L.poses().curRoll > 20);
  L.frame(now + 1, false);
  for (const o of [L.poses(), ...L.others()]) assert.equal(o.prevRoll, o.curRoll);
});

test('[2-2d] 파일 규칙: 바퀴는 그리기 전용 (물리 수치·경기 계산 미참조), 색은 car-livery.js 에만, 장면은 인스턴싱 2덩어리·형상 한 번만, sim 고리는 화면 파일을 모름', () => {
  const cw = read('js/render/3d/car-wheels.js').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(cw, /#[0-9A-Fa-f]{6}|0x[0-9A-Fa-f]{6}|THREE|document|window|Math\.random|Date\.now/);
  assert.deepEqual([...read('js/render/3d/car-wheels.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]), ['./car-model.js']);
  const scene = read('js/render/3d/harbor-scene.js');
  assert.equal((scene.match(/new THREE\.InstancedMesh\(/g) || []).length, 1, 'InstancedMesh 만드는 곳 한 곳 (무늬·흐린 바퀴 두 번 부름)');
  assert.match(scene, /const wheelsSharp = makeWheels\(tireModel, 'wheels'\), wheelsBlur = makeWheels\(tireBlurModel, 'wheels-blur'\);/);
  const pw = scene.slice(scene.indexOf('function placeWheels('), scene.indexOf('const wheelInfo'));
  assert.doesNotMatch(pw, /new THREE|buildTireModel|tireGeometry|\.steer\s*=[^=]|\.roll\s*=[^=]/, '매 프레임 형상·객체를 새로 만들지 않고, 받은 조향·굴림 값을 바꾸지 않는다');
  assert.doesNotMatch(scene, /DEFAULT_CAR|params\.js|stepSession|stepRace/);
  for (const f of ['js/sim/drive-loop.js', 'js/sim/race-loop.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /render\/|car-wheels|THREE/);
    assert.match(src, /const rolled = \(a, b\) => \(b\.x - a\.x\) \* Math\.cos\(b\.heading\) \+ \(b\.y - a\.y\) \* Math\.sin\(b\.heading\);/);
  }
  const v = read('js/ui/view3d.js');
  assert.match(v, /roll: \(\) => \{ const q = drive\.poses\(\); return lerpRoll\(q\.prevRoll, q\.curRoll, q\.alpha\); \}/);
});

test('[2-2d P3] 흐림 → 무늬 복귀 안정화: 느린 프레임 6개 연속일 때만 복귀, 중간에 빠른 프레임이 끼면 처음부터, 흐림 진입은 즉시, 정지·초기화 유지', () => {
  const P = WHEEL_SPIN.period, d = (ratio) => ratio * P * R;
  assert.equal(WHEEL_SPIN.sharpHold, 6);
  const s = createSpin(); let roll = 0; spinStep(s, roll, R);
  const go = (ratio) => { roll += d(ratio); spinStep(s, roll, R); };
  go(0.5); assert.ok(s.blur && s.calm === 0, '진입은 한 프레임에 바로');
  for (let k = 0; k < 5; k++) go(0.2);
  assert.ok(s.blur && s.calm === 5);
  go(0.33); assert.ok(s.blur && s.calm === 0, '28~40% 프레임이 끼면 세기를 처음부터');
  for (let k = 0; k < 5; k++) go(0.2);
  go(0.45); assert.ok(s.blur && s.calm === 0, '빠른 프레임이 끼어도 처음부터');
  // 정지: 흐린 바퀴로 멈추면 회전 0 인 채로 6프레임 뒤 무늬
  const a = s.angle;
  for (let k = 0; k < 6; k++) go(0);
  assert.ok(!s.blur && s.angle === a, '정지 6프레임 뒤 무늬, 회전 0');
  // 초기화: 흐림·세던 값 모두 지움
  go(0.6); go(0.1); assert.ok(s.blur && s.calm === 1);
  resetSpin(s); assert.ok(!s.blur && s.calm === 0 && s.roll === null);
  const before = s.angle; spinStep(s, roll + 99, R); assert.equal(s.angle, before, '초기화 뒤 첫 프레임은 돌리지 않음');
});

test('[2-2d P3] 불규칙 프레임 회귀: 약 20km/h 에서 60·30FPS 간격이 번갈아 오면 60프레임 동안 무늬·흐림 전환 1번 이하 (안정화 없으면 59번)', () => {
  const v = 20 / 3.6; // m/s
  const flips = (cfg) => {
    const s = createSpin(); let roll = 0, n = 0, last = null;
    spinStep(s, roll, R, cfg);
    for (let k = 0; k < 60; k++) {
      roll += v * (k % 2 ? 1 / 30 : 1 / 60); // 16.7ms · 33.3ms 번갈아
      spinStep(s, roll, R, cfg);
      if (last !== null && s.blur !== last) n++;
      last = s.blur;
    }
    return n;
  };
  const old = flips({ ...WHEEL_SPIN, sharpHold: 1 }); // v0.2.35 규칙 (바로 복귀)
  const now = flips(WHEEL_SPIN);
  assert.ok(old >= 50, `안정화 전 재현 ${old}번`);
  assert.ok(now <= 1, `안정화 뒤 ${now}번`);
  // 같은 거리면 회전도 그대로 이어진다 (흐림 상한 안이라 굴림 방향 유지): 전진 중 뒤로 도는 프레임 없음
  const s = createSpin(); let roll = 0; spinStep(s, roll, R);
  for (let k = 0; k < 60; k++) { const b = s.angle; roll += v * (k % 2 ? 1 / 30 : 1 / 60); spinStep(s, roll, R); let da = s.angle - b; if (da < -Math.PI) da += 2 * Math.PI; assert.ok(da > 0, `프레임 ${k}`); }
});
