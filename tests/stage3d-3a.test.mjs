// 3D-3a 콕핏 카메라 (js/render/3d/cockpit.js, car-model keyPoints.driverEye) 화면 없는 검사.
// 구도(노즈·앞바퀴·헤일로·지평선), 가까운 자르기 면(near)에서 차가 잘리지 않는지, 시점 목록·파일 규칙을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCarModel, carToWorld, CAR_DIM } from '../js/render/3d/car-model.js';
import { COCKPIT, cockpitFov, cockpitPose } from '../js/render/3d/cockpit.js';
import { TCAM, tcamFov, projectTcam } from '../js/render/3d/tcam.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const M = buildCarModel();
const EYE = M.keyPoints.driverEye;
const ASPECTS = [568 / 320, 667 / 375, 844 / 390, 1194 / 834, 1280 / 720];

test('[3D-3a] 콕핏 값: 화각 50°(T-Cam 과 같음)·좁은 화면 규칙 같음, near 0.15m, 눈 위치는 모델 기준점', () => {
  assert.equal(COCKPIT.vfov, 50);
  assert.equal(TCAM.vfov, 50, 'T-Cam 화각 50° 유지 (사용자 결정)');
  for (const a of [...ASPECTS, 1, 0.6]) assert.equal(cockpitFov(a), tcamFov(a));
  assert.equal(COCKPIT.near, 0.15);
  assert.deepEqual(EYE, [CAR_DIM.driverEye.f, CAR_DIM.driverEye.u, 0]);
  assert.deepEqual([EYE[0], EYE[1]], [0.10, 0.80]);
  // 눈은 운전석(cockpit 테두리 f −0.30~0.60) 안, 헤일로 고리(0.90m) 아래
  assert.ok(EYE[0] > -0.30 && EYE[0] < 0.60 && EYE[1] < CAR_DIM.haloTop);
});

test('[3D-3a] cockpitPose: 차에 고정 (차가 움직이고 돌면 같은 만큼), 진행 방향 그대로, 아래로 5°', () => {
  for (const pose of [{ x: 0, y: 0, heading: 0 }, { x: 120.5, y: -33, heading: 2.4 }, { x: -7, y: 9, heading: -Math.PI + 0.01 }]) {
    const q = cockpitPose(pose, EYE);
    const e = carToWorld(pose, EYE);
    assert.ok(Math.abs(q.x - e.x) < 1e-12 && Math.abs(q.y - e.y) < 1e-12 && q.height === EYE[1]);
    const dir = Math.atan2(q.lookY - q.y, q.lookX - q.x);
    assert.ok(Math.abs(Math.atan2(Math.sin(dir - pose.heading), Math.cos(dir - pose.heading))) < 1e-12, '보는 방향 = 차 진행 방향');
    const pitch = Math.atan2(q.lookHeight - q.height, Math.hypot(q.lookX - q.x, q.lookY - q.y)) * 180 / Math.PI;
    assert.ok(Math.abs(pitch - COCKPIT.pitch) < 1e-9, String(pitch));
  }
});

test('[3D-3a] 구도: 앞바퀴 양쪽 윗면·노즈 끝이 화면 안, 헤일로 윗고리는 지평선보다 위 (먼 도로를 가리지 않음)', () => {
  const pose = { x: 0, y: 0, heading: 0 };
  const q = cockpitPose(pose, EYE);
  for (const a of ASPECTS) {
    const f = cockpitFov(a), P = (p) => projectTcam(q, f, a, carToWorld(pose, p));
    const wl = P(M.keyPoints.frontWheelTopL), wr = P(M.keyPoints.frontWheelTopR), nose = P([2.3, 0.30, 0]);
    const horizon = projectTcam(q, f, a, { x: 3000, y: 0, h: 0 }).v;
    const haloBottom = P([0.62, CAR_DIM.haloTop - 0.025, 0]).v; // 헤일로 앞 고리 아래면
    assert.ok(wl.u > 0.02 && wl.u < 0.5 && wr.u > 0.5 && wr.u < 0.98 && wl.v > horizon && wl.v < 0.98, `바퀴 ${a}`);
    assert.ok(nose.v > horizon && nose.v < 0.95, `노즈 ${a}`);
    assert.ok(horizon - haloBottom >= 0.12, `헤일로↔지평선 ${(horizon - haloBottom).toFixed(3)} (${a})`);
    assert.ok(horizon > 0.35 && horizon < 0.45, `지평선 ${horizon}`);
  }
});

test('[3D-3a] 노즈 윗면이 눈 쪽을 향함 (눈이 노즈 경사면보다 위 → 노즈가 보임). 처음 시안(−0.11, 0.78)은 안 보였음', () => {
  // 노즈 윗면: (0.95, 0.58) → (2.30, 0.30). 눈이 이 면의 연장선 위에 있어야 윗면이 보인다
  const slope = (0.58 - 0.30) / (2.30 - 0.95);
  const above = (eye) => eye[1] - (0.58 + slope * (0.95 - eye[0]));
  assert.ok(above(EYE) > 0.02, String(above(EYE)));
  assert.ok(above([-0.11, 0.78, 0]) < 0, '시안 위치에서는 노즈 윗면이 뒤를 봄');
});

test('[3D-3a] 가까운 자르기 면: 화면 안에 들어오는 차 부품은 모두 near 의 1.5배보다 멀다 (삼각형 안쪽 점까지 표본)', () => {
  const pose = { x: 0, y: 0, heading: 0 };
  const q = cockpitPose(pose, EYE);
  for (const a of [...ASPECTS, 4 / 3, 1]) {
    const f = cockpitFov(a);
    let min = Infinity, part = '';
    for (const P of M.parts) for (let t = P.triStart; t < P.triStart + P.triCount; t++) {
      const v = [0, 1, 2].map((k) => { const i = M.indices[3 * t + k]; return [M.positions[3 * i], M.positions[3 * i + 1], M.positions[3 * i + 2]]; });
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8 - i; j++) {
        const w = [i / 8, j / 8, 1 - (i + j) / 8];
        const p = [0, 1, 2].map((c) => w[0] * v[0][c] + w[1] * v[1][c] + w[2] * v[2][c]);
        const r = projectTcam(q, f, a, carToWorld(pose, p));
        if (r.z > 0 && r.u >= 0 && r.u <= 1 && r.v >= 0 && r.v <= 1 && r.z < min) { min = r.z; part = P.name; }
      }
    }
    assert.ok(min >= COCKPIT.near * 1.5, `${a.toFixed(2)}: ${min.toFixed(3)}m (${part})`);
  }
});

test('[3D-3a] 시점 목록: 콕핏 추가, T-Cam 기본 유지, 장면은 모델 눈 위치로 콕핏을 놓음, 경기 계산은 콕핏을 모름', () => {
  const scene = read('js/render/3d/harbor-scene.js');
  assert.match(scene, /export const VIEWS = Object\.freeze\(\['overview', 'straight', 'left', 'right', 'tour', 'tcam', 'cockpit'\]\)/);
  assert.match(scene, /export const ONBOARD = Object\.freeze\(\['tcam', 'cockpit'\]\)/);
  assert.match(scene, /cockpitPose\(pose, carModel\.keyPoints\.driverEye\)/);
  // 두 시점이 같은 차 자세(poseOf 한 번)를 쓴다
  assert.match(scene, /function onboard\(kind\) \{\s*const c = carById\(followId\);\s*const pose = poseOf\(c\);/);
  const v = read('js/ui/view3d.js');
  assert.match(v, /PARAMS\.get\('cam'\) \|\| \(DRIVE \? 'tcam' : 'overview'\)/, '주행 모드 기본 시점 = T-Cam');
  assert.match(v, /e\.code === 'KeyC'/);
  // 시점 전환은 그리기만 바꾼다: 주행 고리·입력을 건드리지 않는다
  const toggle = v.slice(v.indexOf('function toggleOnboard()'), v.indexOf('function labelViews()'));
  assert.ok(!/drive\.|setPaused|clearAll|refreshInput|touch\.|keys\./.test(toggle), toggle);
  for (const f of ['js/render/3d/cockpit.js']) assert.ok(!/three|document|window|Date\.now|Math\.random/.test(read(f).replace(/\/\/.*$/gm, '')), f);
  for (const f of ['js/sim/drive-loop.js', 'js/sim/session.js', 'js/sim/car.js']) assert.ok(!/cockpit/i.test(read(f)), f);
});
