// 3D-3b 콕핏 임시 핸들·간단한 계기판 화면 없는 검사 (js/render/3d/cockpit-wheel.js, drive-loop 조향 기록, 파일 규칙).
// 실제로 그려진 화면(차 몸체 밖 시야 손실 0, 앞차, 버튼 겹침, 화면 5종)은 tests/cockpit3d-3b.check.mjs 가 브라우저로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createDriveLoop } from '../js/sim/drive-loop.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { buildCarModel, CAR_SLOTS } from '../js/render/3d/car-model.js';
import { COCKPIT } from '../js/render/3d/cockpit.js';
import { TCAM } from '../js/render/3d/tcam.js';
import { WHEEL, wheelAngle, lerpSteer, buildWheelModel, wheelToCar } from '../js/render/3d/cockpit-wheel.js';

const DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(DEF);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const EYE = buildCarModel().keyPoints.driverEye;
const W = buildWheelModel();
const deg = (r) => (r * 180) / Math.PI;

test('[3D-3b] 핸들 값(제안): 가운데 f 0.40·u 0.62, 기울기 20°, 최대 회전 40°, 콕핏·T-Cam 값은 그대로', () => {
  assert.deepEqual([WHEEL.center.f, WHEEL.center.u, WHEEL.tilt, WHEEL.maxAngle], [0.40, 0.62, 20, 40]);
  assert.ok(Object.isFrozen(WHEEL) && Object.isFrozen(WHEEL.center));
  // 사용자 결정 유지: T-Cam·콕핏 세로 화각 50°, 내 차 가운데 기둥 25%, 눈 위치
  assert.equal(TCAM.vfov, 50);
  assert.equal(COCKPIT.vfov, 50);
  assert.equal(COCKPIT.pillarOpacity, 0.25);
  assert.deepEqual([EYE[0], EYE[1]], [0.10, 0.80]);
});

test('[3D-3b] wheelAngle: 조향 −1~1 → ±40°, 범위 밖·이상한 값은 잘라 냄, 오른쪽(+) = 핸들 위쪽이 오른쪽', () => {
  assert.equal(wheelAngle(0), 0);
  assert.ok(Math.abs(deg(wheelAngle(1)) - 40) < 1e-12 && Math.abs(deg(wheelAngle(-1)) + 40) < 1e-12);
  assert.ok(Math.abs(deg(wheelAngle(0.5)) - 20) < 1e-12);
  assert.equal(wheelAngle(3), wheelAngle(1));
  assert.equal(wheelAngle(-7), wheelAngle(-1));
  assert.equal(wheelAngle(NaN), 0);
  assert.equal(wheelAngle(undefined), 0);
  // 위쪽 가운데 표시: 오른쪽 조향이면 +r, 왼쪽이면 −r, 0이면 가운데
  const top = W.keyPoints.topMark;
  assert.ok(wheelToCar(top, 1)[2] > 0.02 && wheelToCar(top, -1)[2] < -0.02 && Math.abs(wheelToCar(top, 0)[2]) < 1e-12);
});

test('[3D-3b] lerpSteer: lerpPose 와 같은 비율로 두 계산 사이만 보간 (alpha 0~1 밖은 잘라 냄)', () => {
  assert.equal(lerpSteer(0.2, 0.6, 0), 0.2);
  assert.equal(lerpSteer(0.2, 0.6, 1), 0.6);
  assert.ok(Math.abs(lerpSteer(0.2, 0.6, 0.25) - 0.3) < 1e-12);
  assert.equal(lerpSteer(0.2, 0.6, -1), 0.2);
  assert.equal(lerpSteer(0.2, 0.6, 2), 0.6);
});

test('[3D-3b] 핸들 형상: 상자 5개, 리버리 칸 이름만, 면 법선 = 삼각형 방향, 회전해도 눈에서 near 의 1.5배 이상 떨어짐', () => {
  assert.deepEqual(W.parts.map((p) => p.name), ['plate', 'gripL', 'gripR', 'topBar', 'topMark']);
  assert.equal(W.triangleCount, 5 * 12);
  for (const s of W.slots) assert.ok(s >= 0 && s < CAR_SLOTS.length, '알 수 없는 색 칸');
  const P = W.positions, N = W.normals, I = W.indices;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]].map((k) => [P[3 * k], P[3 * k + 1], P[3 * k + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const n = [N[3 * I[t]], N[3 * I[t] + 1], N[3 * I[t] + 2]];
    assert.ok(cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0, `삼각형 ${t / 3} 방향이 법선과 반대`);
  }
  let minD = Infinity;
  for (const st of [-1, -0.5, 0, 0.5, 1]) for (let k = 0; k < W.vertexCount; k++) {
    const q = wheelToCar([P[3 * k], P[3 * k + 1], P[3 * k + 2]], st);
    minD = Math.min(minD, Math.hypot(q[0] - EYE[0], q[1] - EYE[1], q[2] - EYE[2]));
  }
  assert.ok(minD >= 1.5 * COCKPIT.near, `눈에서 가장 가까운 핸들 점 ${minD.toFixed(3)}m`);
  // 핸들은 운전석 테두리(f −0.30~0.60, 좌우 ±0.30) 안
  for (const st of [-1, 0, 1]) for (let k = 0; k < W.vertexCount; k++) {
    const q = wheelToCar([P[3 * k], P[3 * k + 1], P[3 * k + 2]], st);
    assert.ok(q[0] > -0.30 && q[0] < 0.60 && Math.abs(q[2]) < 0.30);
  }
});

test('[3D-3b] drive-loop 조향 기록: prevSteer·curSteer = 직전·현재 계산의 car.steer, 복구·정지·숨김 때 끌려오지 않음, 물리 결과는 그대로', () => {
  const d = createDriveLoop(track, { carId: 'car-0' });
  const ref = createSession(track, { carId: 'car-0' });
  const inputs = [...Array(120).fill({ steer: 0, throttle: 1, brake: 0 }), ...Array(40).fill({ steer: 1, throttle: 1, brake: 0 }), ...Array(30).fill({ steer: -1, throttle: 0.5, brake: 0 })];
  d.frame(0, true);
  let now = 0, seq = 0, prevRef = ref.car.steer;
  for (const inp of inputs) {
    d.setInput(inp);
    now += 1000 / 60;
    assert.equal(d.frame(now + 0.001, true), 1);
    prevRef = ref.car.steer;
    stepSession(ref, makeInputFrame({ carId: 'car-0', tick: ref.tick, seq: ++seq, ...inp, recover: false }));
    const p = d.poses();
    assert.equal(p.prevSteer, prevRef);
    assert.equal(p.curSteer, ref.car.steer);
    assert.equal(d.session.car.x, ref.car.x); // 조향 기록이 물리를 바꾸지 않음
    assert.equal(d.session.car.speed, ref.car.speed);
  }
  assert.ok(Math.abs(d.poses().curSteer) > 0.3, '조향 상태가 움직였다');
  // 정지(active false): 마지막 계산 값 그대로
  d.frame(now + 5, false);
  assert.equal(d.poses().prevSteer, d.poses().curSteer);
  // 복구한 계산: prev = cur (예전 조향에서 끌려오지 않음)
  d.setInput({ steer: 1, throttle: 1, brake: 0 });
  for (let i = 0; i < 30; i++) { now += 1000 / 60; d.frame(now + 0.001, true); }
  assert.ok(d.poses().curSteer > 0.5);
  const r0 = d.session.recoveries;
  d.requestRecover();
  now += 1000 / 60; d.frame(now + 0.001, true);
  assert.equal(d.session.recoveries, r0 + 1);
  assert.equal(d.poses().prevSteer, d.poses().curSteer);
  d.hide(); d.show();
  assert.equal(d.poses().prevSteer, d.poses().curSteer);
});

test('[3D-3b] 파일 규칙: 계산(js/sim)은 핸들 파일을 모름, 핸들 파일은 Three.js·DOM·색 숫자 없음, 계기판에 없는 기어·RPM 표시 없음', () => {
  for (const f of readdirSync(new URL('../js/sim/', import.meta.url))) assert.doesNotMatch(read(`js/sim/${f}`), /cockpit-wheel|render\//, f);
  const w = read('js/render/3d/cockpit-wheel.js');
  assert.doesNotMatch(w, /from ['"][^'"]*three|document|window|0x[0-9a-f]{3,}|#[0-9a-f]{6}/i);
  const v = read('js/ui/view3d.js');
  const dash = v.slice(v.indexOf('view3d-dash'), v.indexOf('view3d-dash') + 3000);
  assert.doesNotMatch(dash, /rpm|gear|기어/i);
  // 3D-3c: 계기판 글자 계산은 js/ui/hud3d.js dashState 로 옮김 (view3d 는 dashState 만 부른다)
  assert.match(read('js/ui/hud3d.js'), /speed\) \* 3\.6/);
  assert.match(v, /const view\s*=\s*drive\.view\(\);\s*const d = dashState\(view,\s*\{/);
  // 주행 모드는 진단 창을 접고 시작 (시야 개선)
  assert.match(v, /let infoOpen = !DRIVE && !isCompactScreen\(/);
  // 계기판은 손가락을 가로채지 않음, 안내창 중 숨김
  const css = read('css/main.css');
  assert.match(css, /#view3d-dash\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /#view3d\[data-msg\][^{]*#view3d-dash[^{]*\{[^}]*display:\s*none/);
});
