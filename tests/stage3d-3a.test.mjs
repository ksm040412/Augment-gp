// 3D-3a 콕핏 카메라 (js/render/3d/cockpit.js, car-model keyPoints.driverEye) 화면 없는 검사.
// 구도(노즈·앞바퀴·헤일로·지평선), 가까운 자르기 면(near)에서 차가 잘리지 않는지, 시점 목록·파일 규칙을 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCarModel, carToWorld, CAR_DIM } from '../js/render/3d/car-model.js';
import { COCKPIT, cockpitFov, cockpitPose, splitSeeThrough } from '../js/render/3d/cockpit.js';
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

// ───── Codex 3D-3a 검토 P1: 콕핏 내 차 헤일로 가운데 기둥 반투명 ─────
test('[3D-3a 보완] 반투명 부품 나누기: 기둥 삼각형만 뒤로, 나머지 순서·삼각형 집합 그대로 (형상 불변)', () => {
  assert.equal(COCKPIT.pillarOpacity, 0.25, '초기 제안값 25%');
  assert.deepEqual([...COCKPIT.seeThroughParts], ['haloPillar'], '가운데 기둥만 (바깥 고리 haloSide·haloRear 는 불투명 유지)');
  const sp = splitSeeThrough(M);
  const pillar = M.parts.find((p) => p.name === 'haloPillar');
  assert.equal(sp.seeThroughTriangles, pillar.triCount);
  assert.equal(sp.opaqueTriangles + sp.seeThroughTriangles, M.triangleCount);
  assert.equal(sp.indices.length, M.indices.length);
  // 같은 삼각형들의 순서만 바뀜 (정점 자료는 그대로 공유)
  const key = (a, k) => `${a[3 * k]},${a[3 * k + 1]},${a[3 * k + 2]}`;
  const before = new Set(Array.from({ length: M.triangleCount }, (_, k) => key(M.indices, k)));
  const after = Array.from({ length: M.triangleCount }, (_, k) => key(sp.indices, k));
  assert.equal(new Set(after).size, before.size); for (const t of after) assert.ok(before.has(t));
  // 뒷부분 = 기둥 삼각형, 그 점은 모두 기둥 막대 안 (카본 칸)
  const tail = after.slice(sp.opaqueTriangles);
  const pillarTris = Array.from({ length: pillar.triCount }, (_, k) => key(M.indices, pillar.triStart + k));
  assert.deepEqual(tail, pillarTris);
  assert.deepEqual([...sp.seeThroughIndices], [...sp.indices.slice(sp.opaqueTriangles * 3)]);
  const haloRing = M.parts.filter((p) => /^halo(Side|Rear)/.test(p.name));
  assert.equal(haloRing.length, 6, '바깥 고리 6조각은 불투명 쪽');
});

test('[3D-3a 보완] 근거: 불투명 기둥은 콕핏 눈에서 25m 앞 같은 차선 차를 통째로 가린다 (가로 각도 비교)', () => {
  // 기둥 단면 0.06m 를 눈에서 본 가로 반각 vs 25m 앞 차(폭 bounds.width)의 가로 반각
  const pillar = M.parts.find((p) => p.name === 'haloPillar');
  const fNear = 0.62 - EYE[0]; // 기둥 윗끝(헤일로 앞 가운데)까지 앞쪽 거리
  const pillarHalf = Math.atan(0.03 / fNear), carHalf = Math.atan(M.bounds.width / 2 / (25 - EYE[0]));
  assert.ok(pillar && pillarHalf > carHalf, `기둥 ±${(pillarHalf * 180 / Math.PI).toFixed(2)}° > 앞차 ±${(carHalf * 180 / Math.PI).toFixed(2)}°`);
});

test('[3D-3a 보완] 장면: 반투명 기둥은 처음에 한 번 만들고, 깊이 기록 없음·불투명 장면 뒤에 그림, 콕핏·내 차에서만 켬, 검사 앞차는 경기와 무관', () => {
  const sc = read('js/render/3d/harbor-scene.js');
  assert.match(sc, /transparent: true, opacity: pillarOpacity, depthWrite: false/);
  assert.match(sc, /cockpitOwn = current === 'cockpit' && followId === own\.id, on = cockpitOwn && pillarOpacity < 1/); // 3D-3b: 같은 조건으로 핸들도 켬
  assert.match(sc, /setDrawRange\(0, on \? seeThrough\.opaqueTriangles \* 3 : Infinity\)/);
  // 프레임마다 부르는 함수(onboard·render)에서 재질·형상을 만들지 않는다
  const body = (name) => { const i = sc.indexOf(`function ${name}(`); return sc.slice(i, sc.indexOf('\n  }\n', i)); };
  for (const f of ['onboard', 'applySeeThrough', 'place']) assert.doesNotMatch(body(f), /new THREE\./, f);
  // 검사 앞차: 경기 계산·AI 를 부르지 않음 (그림만)
  const tc = sc.slice(sc.indexOf('setTestCar(pose)'), sc.indexOf('// 검사용: 평면 점'));
  assert.doesNotMatch(tc, /session|drive|race|driver|stepSession|cars\.push/);
  for (const f of ['js/sim/race.js', 'js/sim/drivers.js', 'js/sim/session.js']) { try { assert.doesNotMatch(read(f), /testCar|setTestCar/); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
});

test('[3D-3a 보완] 시점 버튼: 이 버튼에서 누른 손가락이 버튼 안에서 떨어질 때만 전환, 취소·밖에서 떼기는 무시, 터치 뒤 click 중복 방지', () => {
  const v = read('js/ui/view3d.js');
  assert.match(v, /const mine = viewDown\.delete\(e\.pointerId\);\s*if \(mine && insideView\(e\)\) toggleOnboard\(\);/);
  assert.match(v, /addEventListener\('pointercancel', \(e\) => \{ if \(viewDown\.delete\(e\.pointerId\)\) touchEndedAt = performance\.now\(\); \}\)/);
  // Codex 3D-3a 재검토: click 은 출처를 가려 터치 뒤 중복만 무시한다 (키보드 detail 0·마우스는 받음, js/input/click-source.js)
  assert.match(v, /addEventListener\('click', \(e\) => \{\s*if \(acceptClick\(\{ detail: e\.detail, pointerType: e\.pointerType, lastDownType, sinceTouchEndMs: performance\.now\(\) - touchEndedAt \}\)\) toggleOnboard\(\);/);
  assert.match(v, /addEventListener\('pointerdown', \(e\) => \{ lastDownType = e\.pointerType;/);
});
