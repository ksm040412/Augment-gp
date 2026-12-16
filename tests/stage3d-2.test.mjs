// 3D-2 첫 세부 작업: 플레이어 차량 형상·리버리 분리·기본 T-Cam 검사 (화면 없이 Node에서 실행).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { CAR_SIZE } from '../js/sim/params.js';
import { wheelMounts, WHEEL_SPIN } from '../js/render/3d/car-wheels.js';
import { buildCarModel, carToWorld, CAR_SLOTS, CAR_DIM } from '../js/render/3d/car-model.js';
import { LIVERIES, DEFAULT_LIVERY, WHEEL_LOOK } from '../js/render/3d/car-livery.js';
import { TCAM, tcamFov, tcamPose, projectTcam } from '../js/render/3d/tcam.js';
import { smoothHeading } from '../js/render/3d/chase-camera.js';
import * as THREE from '../vendor/three/three.module.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
const track = buildTrack(JSON.parse(read('data/tracks.json')).tracks['harbor-ring']);
const M = buildCarModel();
const V = (k) => [M.positions[3 * k], M.positions[3 * k + 1], M.positions[3 * k + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 확인할 화면 크기 (지시서 4종 + iPad 4:3)
const SCREENS = [[568, 320], [844, 390], [1194, 834], [1280, 720], [1024, 768]];

// 2-2d: 바퀴 4개는 몸체와 따로 그린다(car-wheels.js) → 차 전체 크기 = 몸체 ∪ 바퀴 (바퀴 바깥 = 옆면 + 너트)
const MW = wheelMounts();
const BB = (() => {
  const minF = Math.min(M.bounds.minF, ...MW.map((w) => w.f - w.radius)), maxF = Math.max(M.bounds.maxF, ...MW.map((w) => w.f + w.radius));
  const outR = Math.max(M.bounds.maxR, ...MW.map((w) => Math.abs(w.r) + w.width * (0.5 + WHEEL_SPIN.nutOut)));
  return { length: maxF - minF, width: 2 * outR, minU: Math.min(M.bounds.minU, ...MW.map((w) => w.u - w.radius)), maxU: Math.max(M.bounds.maxU, ...MW.map((w) => w.u + w.radius)) };
})();

test('[3D-2] 차 형상: 경기 계산 차 크기(길이 5m·폭 2m) 안, 높이 약 1m, NaN·잘못된 번호·크기 0 삼각형 없음 (2-2d: 몸체 + 따로 그리는 바퀴)', () => {
  assert.ok(BB.length <= CAR_SIZE.length && BB.length > CAR_SIZE.length * 0.95, `길이 ${BB.length}`);
  assert.ok(BB.width <= CAR_SIZE.width && BB.width > CAR_SIZE.width * 0.95, `폭 ${BB.width}`);
  assert.ok(Math.abs(BB.minU) < 1e-9 && BB.maxU <= 1.05, `높이 ${BB.minU}~${BB.maxU}`);
  assert.ok(M.bounds.minU > 0, '몸체는 바닥에서 떠 있고 땅에 닿는 것은 바퀴');
  assert.ok(M.positions.every(Number.isFinite) && M.normals.every(Number.isFinite));
  for (const i of M.indices) assert.ok(i < M.vertexCount);
  for (let t = 0; t < M.triangleCount; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => V(M.indices[3 * t + k]));
    assert.ok(Math.hypot(...cross(sub(b, a), sub(c, a))) > 1e-8, `삼각형 ${t} 크기 0`);
  }
  assert.equal(M.slots.length, M.vertexCount);
});

test('[3D-2] 차 형상: 모든 조각의 면이 바깥을 본다 (앞면만 그려도 구멍·뒤집힘 없음), 법선 = 면 방향', () => {
  for (const p of M.parts) {
    for (let t = p.triStart; t < p.triStart + p.triCount; t++) {
      const ids = [0, 1, 2].map((k) => M.indices[3 * t + k]);
      const [a, b, c] = ids.map(V);
      const n = cross(sub(b, a), sub(c, a));
      const fc = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      assert.ok(dot(n, sub(fc, p.centroid)) > 0, `${p.name} 삼각형 ${t} 이 안쪽을 봄`);
      const vn = [M.normals[3 * ids[0]], M.normals[3 * ids[0] + 1], M.normals[3 * ids[0] + 2]];
      assert.ok(dot(vn, n) > 0, `${p.name} 법선 반대`);
    }
  }
});

test('[3D-2] 협의 디자인 요소: 흰 노즈·카본 헤일로·서스펜션·바닥·검은 타이어 4개·앞뒤 날개·사이드포드·청록 미러 양쪽', () => {
  const by = (re) => M.parts.filter((p) => re.test(p.name));
  const slotOf = (re) => [...new Set(by(re).map((p) => p.slot))];
  assert.deepEqual(slotOf(/^nose$/), ['nose']);
  assert.ok(by(/^halo/).length >= 7); assert.deepEqual(slotOf(/^halo/), ['carbon']);
  assert.equal(by(/^susp/).length, 8); assert.deepEqual(slotOf(/^susp/), ['carbon']);
  // 2-2d: 검은 타이어 4개는 몸체 밖 car-wheels.js (자리 4개, 같은 형상, 안쪽·윗면 고무는 리버리 타이어 색)
  assert.equal(by(/^wheel/).length, 0);
  assert.deepEqual(MW.map((w) => w.name), ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR']);
  assert.equal(WHEEL_LOOK.tire, LIVERIES[DEFAULT_LIVERY].slots.tire);
  assert.ok(by(/^frontWing$/).length === 1 && by(/^rearWing$/).length === 1);
  assert.deepEqual(by(/^sidepod/).map((p) => p.name).sort(), ['sidepodL', 'sidepodR']);
  assert.deepEqual(by(/^mirror[LR]$/).map((p) => p.name).sort(), ['mirrorL', 'mirrorR']); assert.deepEqual(slotOf(/^mirror[LR]$/), ['mirror']);
  // 앞바퀴는 좌우 대칭, 바깥 끝이 차 폭 안
  assert.ok(Math.abs(M.keyPoints.frontWheelOuterL[2] + M.keyPoints.frontWheelOuterR[2]) < 1e-9 && M.keyPoints.frontWheelOuterR[2] <= CAR_SIZE.width / 2);
  // 노즈 끝이 차 앞쪽 (앞날개 바로 뒤), 헤일로는 운전석 위
  assert.ok(M.keyPoints.noseTip[0] > CAR_DIM.wheelFront.f && M.keyPoints.haloTop[1] > 0.8);
});

test('[3D-2] 리버리는 형상과 분리: 형상 파일에 색 값 없음, 기본 리버리 = 협의 색(청록 #00CCCA·흰 노즈·청록 미러), 모든 칸에 색', () => {
  const model = read('js/render/3d/car-model.js').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(model, /#[0-9A-Fa-f]{6}|0x[0-9A-Fa-f]{6}/, '형상 파일에 색 값을 적지 않는다');
  assert.equal(DEFAULT_LIVERY, 'teal');
  const L = LIVERIES[DEFAULT_LIVERY];
  assert.equal(L.slots.body, '#00CCCA'); assert.equal(L.slots.mirror, '#00CCCA'); assert.equal(L.slots.nose, '#F5F5F5');
  for (const k of CAR_SLOTS) assert.match(L.slots[k], /^#[0-9A-F]{6}$/, k);
  assert.deepEqual(Object.keys(L.slots).sort(), [...CAR_SLOTS].sort());
  // 카본·타이어는 어두운 색
  for (const k of ['carbon', 'tire']) { const v = parseInt(L.slots[k].slice(1), 16); assert.ok(((v >> 16) & 255) < 48 && ((v >> 8) & 255) < 48 && (v & 255) < 48, k); }
  // 장면 파일에도 색 값 없음 (팔레트·리버리 자료에서만 읽음)
  assert.doesNotMatch(read('js/render/3d/harbor-scene.js').replace(/\/\/.*$/gm, ''), /#[0-9A-Fa-f]{6}/);
});

test('[3D-2] 순수 계산 파일: 차 형상·리버리·T-Cam 은 Three.js·DOM·난수·시각을 쓰지 않는다, 경기 계산은 3D 를 모른다', () => {
  const imports = (f) => [...read(f).matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports('js/render/3d/car-model.js'), ['../../sim/params.js']);
  assert.deepEqual(imports('js/render/3d/car-livery.js'), []);
  assert.deepEqual(imports('js/render/3d/tcam.js'), []);
  for (const f of ['car-model.js', 'car-livery.js', 'tcam.js']) assert.doesNotMatch(read('js/render/3d/' + f), /document|window|THREE|Math\.random|Date\.now/, f);
  for (const f of readdirSync(ROOT + 'js/sim')) assert.doesNotMatch(read('js/sim/' + f), /render\/|car-model|tcam/, f);
});

test('[3D-2] T-Cam 투영 계산이 Three.js 카메라(lookAt·project)와 같다', () => {
  const car = { x: 120, y: -40, heading: 0.7 };
  for (const [w, h] of SCREENS) {
    const a = w / h, f = tcamFov(a), q = tcamPose(car);
    const cam = new THREE.PerspectiveCamera(f, a, TCAM.near, 4000);
    cam.position.set(q.x, q.height, q.y); cam.up.set(0, 1, 0); cam.lookAt(q.lookX, q.lookHeight, q.lookY); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    for (const kp of Object.values(M.keyPoints)) {
      const p = carToWorld(car, kp);
      const t = new THREE.Vector3(p.x, p.h, p.y).project(cam);
      const mine = projectTcam(q, f, a, p);
      assert.ok(Math.abs((t.x + 1) / 2 - mine.u) < 1e-6 && Math.abs((1 - t.y) / 2 - mine.v) < 1e-6, `${w}x${h}`);
    }
  }
});

// 화면 크기별 구도 (투영 계산): 차 꼭짓점 중 화면 안 점들
function frame(w, h, car = { x: 0, y: 0, heading: 0 }) {
  const a = w / h, f = tcamFov(a), q = tcamPose(car);
  let top = 1, minZ = Infinity;
  for (let k = 0; k < M.vertexCount; k++) {
    const r = projectTcam(q, f, a, carToWorld(car, V(k)));
    if (r.z > 0 && r.u >= 0 && r.u <= 1 && r.v >= 0 && r.v <= 1) { top = Math.min(top, r.v); minZ = Math.min(minZ, r.z); }
  }
  const P = (n) => projectTcam(q, f, a, carToWorld(car, M.keyPoints[n]));
  const horizon = projectTcam(q, f, a, carToWorld(car, [100000, 0, 0])).v;
  return { f, top, minZ, P, horizon };
}

test('[3D-2] T-Cam 구도 (4개 해상도 + 4:3): 차가 화면 아래 약 40~43%, 앞바퀴 양쪽·노즈 끝이 화면 안, 헤일로가 지평선보다 충분히 아래', () => {
  for (const [w, h] of SCREENS) {
    const r = frame(w, h), tag = `${w}x${h}`;
    const share = 1 - r.top;
    assert.ok(share >= 0.40 && share <= 0.43, `${tag} 차 차지 비율 ${share}`); // 협의 초기 목표
    for (const n of ['frontWheelOuterL', 'frontWheelOuterR', 'frontWheelTopL', 'frontWheelTopR', 'noseTip']) {
      const p = r.P(n);
      assert.ok(p.z > 0 && p.u > 0.05 && p.u < 0.95 && p.v > 0 && p.v < 1, `${tag} ${n} 화면 밖 (${p.u}, ${p.v})`);
    }
    assert.ok(r.P('frontWheelOuterL').u < 0.5 && r.P('frontWheelOuterR').u > 0.5, `${tag} 앞바퀴 좌우`);
    // 헤일로 윗면은 지평선(앞차·코너 정점이 보이는 높이)보다 화면 높이의 20% 이상 아래 (제안)
    assert.ok(r.P('haloTop').v - r.horizon >= 0.2, `${tag} 헤일로 ${r.P('haloTop').v} 지평선 ${r.horizon}`);
    // 노즈 끝과 지평선 사이 도로가 화면 높이의 25% 이상 (앞차와 노즈 사이 도로, 제안)
    assert.ok(r.P('noseTip').v - r.horizon >= 0.25, `${tag} 노즈~지평선 ${r.P('noseTip').v - r.horizon}`);
    // 가까운 자르기 면에 차가 잘리지 않음
    assert.ok(r.minZ >= TCAM.near * 2, `${tag} 가장 가까운 부품 ${r.minZ}m`);
  }
});

test('[3D-2] 화면 비율: 넓은 화면은 세로 화각 그대로(차가 확대되지 않음), 좁은 화면만 넓혀 앞바퀴가 잘리지 않음 (최대 75°)', () => {
  for (const [w, h] of SCREENS) assert.equal(tcamFov(w / h), TCAM.vfov, `${w}x${h}`);
  // 정사각형·세로에 가까운 화면 (공식 대상 아님): 세로 화각만 넓어지고, 정사각형에서는 앞바퀴가 여전히 화면 안
  const sq = frame(800, 800);
  assert.ok(sq.f > TCAM.vfov && sq.f <= TCAM.maxVfov);
  for (const n of ['frontWheelOuterL', 'frontWheelOuterR']) { const p = sq.P(n); assert.ok(p.u > 0 && p.u < 1, `정사각형 ${n} ${p.u}`); }
  assert.equal(tcamFov(390 / 844), TCAM.maxVfov); // 세로 휴대폰은 상한에서 멈춤 (기록: 공식 대상 아님)
});

test('[3D-2] T-Cam 은 순회 차를 따라 매끄럽게 움직인다: 2m 구간 경계에서 카메라가 튀지 않음 (10절 안정화 방식과 같음)', () => {
  // 순회 차 자세 = 중심선 위치 + 그리기용 매끄러운 방향. 0.05m 간격으로 한 바퀴 카메라 위치 변화를 본다
  const step = 0.05;
  let worst = 0, worstS = 0, prev = null;
  for (let s = 0; s < track.length; s += step) {
    const p = poseAt(track, s);
    const q = tcamPose({ x: p.x, y: p.y, heading: smoothHeading(track, s) });
    if (prev) { const d = Math.hypot(q.x - prev.x, q.y - prev.y); if (d > worst) { worst = d; worstS = s; } }
    prev = q;
  }
  // 차가 0.05m 움직일 때 카메라 이동은 0.06m 이하 (제안: 카메라가 차 뒤 1.8m 라 코너에서 조금 더 움직임)
  assert.ok(worst <= 0.06, `최대 ${worst}m @ ${worstS}m`);
});
