// 2-2d 바퀴 조향·회전 표현 (그리기 전용, 순수 계산). Three.js·DOM 없음 → Node 에서 화면 없이 검사한다 (tests/stage2-2d.test.mjs).
// - 바퀴 4개는 차 몸체 형상(car-model.js)과 따로 그린다. 8대 32개 바퀴가 형상·재질 하나를 함께 쓰고(인스턴싱) 장면이 자리만 옮긴다.
// - 앞바퀴 좌우: 물리의 실제 조향 상태 car.steer(−1~1)를 마지막 두 계산 사이 보간한 값 × WHEEL_SPIN.maxSteer 도 (그림 전용).
// - 굴림: 경기 고리(drive-loop·race-loop)가 계산마다 쌓는 '앞 방향으로 실제 움직인 거리'(roll, m)를 보간해서 쓴다.
//   정지하면 거리가 그대로라 회전도 멈추고, 후진하면 거리가 줄어 거꾸로 돈다. 복구로 옮겨진 계산은 거리를 쌓지 않는다.
// - 물리 값을 바꾸거나 되돌려 쓰지 않는다 (docs/3D-MIGRATION.md 2-4절 '표시 전용, 경기 계산에 되돌려 쓰지 않음').
// - 색은 칸 이름만 쓴다 (car-livery.js WHEEL_LOOK). 모든 수치는 제안값이다 (PRD 수치 없음).
import { CAR_DIM } from './car-model.js';

export const WHEEL_SLOTS = Object.freeze(['tire', 'tread', 'mark', 'hub', 'hubGap', 'nut', 'treadBlur', 'markBlur', 'hubBlur']);

export const WHEEL_SPIN = Object.freeze({
  maxSteer: 20,        // 조향 −1 / +1 일 때 앞바퀴가 꺾이는 각도 도 (그림 전용, 제안: 저속 최소 회전 반경 7m·축간 3.1m ≈ 24° 보다 조금 작게)
  segments: 12,        // 바퀴 둘레 면 수 (기존 로우폴리 타이어와 같음)
  period: Math.PI / 3, // 무늬가 같은 모양으로 돌아오는 각도 (윗면 띠 2칸·휠 살 6개 = 60°). 옆면 표시 3칸(120°)은 그 두 배
  blurOn: 0.40,        // 한 프레임 회전이 period 의 이 비율보다 크면 무늬 대신 평균색(흐린 바퀴)으로 (역회전 착시가 생기기 전, 제안)
  blurOff: 0.28,       // 흐린 바퀴는 이 비율보다 느려져야 다시 무늬 바퀴로 (켜고 끄기 사이 간격 → 깜빡임 방지, 제안)
  sharpHold: 6,        // 흐린 → 무늬 복귀는 blurOff 아래가 이 프레임 수만큼 이어질 때만 (v0.2.35 Codex P3: 60·30FPS 간격이 번갈아 오면
                       // 약 20km/h 에서 60프레임 중 59번 바뀌었다 → 1번). 흐림 진입은 그대로 즉시 (역회전 착시 방지 우선, 제안)
  sharpCap: 0.45,      // 무늬 바퀴의 한 프레임 회전 상한 (period 비율). 이보다 크면 거꾸로 도는 것처럼 보일 수 있다
  blurCap: 0.25,       // 흐린 바퀴의 한 프레임 회전 상한 (흐린 바퀴도 너트·안쪽 면이 앞으로 도는 느낌만 남긴다)
  jump: 20,            // 한 프레임에 이보다 많이 굴렀다고 나오면(m) 순간이동으로 보고 돌리지 않는다 (보조 안전장치)
  rim: 0.62,           // 휠 바깥 반지름 (타이어 반지름 비율)
  hubIn: 0.14,         // 휠 살 안쪽 반지름 (비율, 너트가 덮는다)
  nut: 0.18,           // 가운데 너트 육각형 반지름 (비율)
  nutOut: 0.04,        // 너트가 옆면 밖으로 나온 정도 (타이어 폭 비율). 뒷바퀴 바깥 끝이 차 폭 2m 안에 들도록 (0.06 이면 2.008m)
});

// 차 기준 바퀴 4개 자리: [앞왼, 앞오, 뒤왼, 뒤오]. 바퀴 형상은 반지름 1·폭 1 이고, 장면이 (반지름, 반지름, 폭)으로 늘인다
export function wheelMounts(dim = CAR_DIM) {
  const out = [];
  for (const [front, w] of [[true, dim.wheelFront], [false, dim.wheelRear]]) {
    for (const side of [-1, 1]) {
      out.push({ name: `wheel${front ? 'F' : 'R'}${side > 0 ? 'R' : 'L'}`, front, side, f: w.f, u: w.radius, r: w.r * side, radius: w.radius, width: w.width });
    }
  }
  return out;
}

// 조향 상태 → 앞바퀴 각도 (라디안). 오른쪽 조향(+) = 앞바퀴 앞쪽이 오른쪽(+r)으로
export function steerAngle(steer, cfg = WHEEL_SPIN) {
  const s = Math.max(-1, Math.min(1, Number(steer) || 0));
  return (s * cfg.maxSteer * Math.PI) / 180;
}

// 바퀴 하나의 차 기준 회전 (Euler 'YXZ' 순서 [x, y, z] 라디안): 왼쪽 바퀴는 바깥 옆면이 왼쪽을 보게 반 바퀴(π) 돌리고,
// 앞바퀴는 조향만큼 y 축으로, 굴림은 바퀴 축(z)으로 돌린다. 굴림 각이 늘면 바퀴 위쪽이 차 앞(+f)으로 간다 (전진 = 앞으로 구름)
export function wheelEuler(mount, steerRad, spinAngle) {
  return [0, (mount.side < 0 ? Math.PI : 0) - (mount.front ? steerRad : 0), mount.side > 0 ? -spinAngle : spinAngle];
}

// 마지막 두 계산의 굴린 거리 사이 보간 (lerpPose 와 같은 비율 alpha)
export function lerpRoll(prev, cur, alpha) {
  const k = Math.min(1, Math.max(0, alpha));
  return prev + (cur - prev) * k;
}

// 바퀴 회전 상태 (차 한 대의 앞뒤 축마다 하나). 그린 프레임마다 spinStep 으로 이번 프레임 굴린 거리만큼 돌린다
export function createSpin() { return { roll: null, angle: 0, blur: false, rate: 0, calm: 0 }; }
const TAU = 2 * Math.PI;
export function spinStep(state, roll, radius, cfg = WHEEL_SPIN) {
  if (state.roll === null || !Number.isFinite(state.roll)) { state.roll = Number.isFinite(roll) ? roll : null; state.rate = 0; return state; }
  let d = Number.isFinite(roll) ? roll - state.roll : 0;
  if (Number.isFinite(roll)) state.roll = roll;
  if (Math.abs(d) > cfg.jump) d = 0; // 순간이동·자료 오류: 돌리지 않는다
  const da = d / radius, ratio = Math.abs(da) / cfg.period;
  if (!state.blur) { if (ratio > cfg.blurOn) { state.blur = true; state.calm = 0; } } // 빠르면 바로 흐린 바퀴
  else if (ratio < cfg.blurOff) { if (++state.calm >= cfg.sharpHold) { state.blur = false; state.calm = 0; } } // 느린 프레임이 이어져야 무늬로
  else state.calm = 0;
  const cap = (state.blur ? cfg.blurCap : cfg.sharpCap) * cfg.period;
  const step = Math.max(-cap, Math.min(cap, da));
  state.angle = (((state.angle + step) % TAU) + TAU) % TAU;
  state.rate = da;
  return state;
}
// 같은 차를 처음부터 다시 그릴 때 (복구 여부와 무관하게 다음 프레임부터 새로 잰다)
export function resetSpin(state) { state.roll = null; state.rate = 0; state.blur = false; state.calm = 0; return state; }

// 바퀴 형상: 반지름 1·폭 1, 축 = r(세 번째 좌표), 바깥 옆면 = +r. 좌표 [f, u, r], 원점 = 바퀴 가운데.
// blurred = true 이면 같은 모양을 무늬 대신 평균색 칸으로 칠한다 (빠를 때 쓰는 흐린 바퀴)
export function buildTireModel({ blurred = false } = {}, cfg = WHEEL_SPIN) {
  const pos = [], nor = [], idx = [], slotOf = [], parts = [];
  const n = cfg.segments, h = 0.5;
  const slot = (s) => WHEEL_SLOTS.indexOf(s);
  // 평면 다각형 하나: 법선 n 쪽에서 보았을 때 반시계가 되게 순서를 맞춘다 (앞면만 그려도 바깥에서 보임)
  function face(poly, normal, s) {
    const a = poly[0], b = poly[1], c = poly[2];
    const u1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
    const p = cr[0] * normal[0] + cr[1] * normal[1] + cr[2] * normal[2] >= 0 ? poly : [...poly].reverse();
    const base = pos.length / 3;
    for (const v of p) { pos.push(...v); nor.push(...normal); slotOf.push(slot(s)); }
    for (let k = 1; k + 1 < p.length; k++) idx.push(base, base + k, base + k + 1);
  }
  const part = (name, fn) => { const t0 = idx.length / 3; fn(); parts.push({ name, triStart: t0, triCount: idx.length / 3 - t0 }); };
  const ang = (k) => (TAU * k) / n;
  const at = (k, rad, z) => [Math.cos(ang(k)) * rad, Math.sin(ang(k)) * rad, z];
  // 윗면 띠 (둘레): 한 칸 걸러 명암 → 위에서 보아도 도는 것이 보인다
  part('tread', () => {
    for (let k = 0; k < n; k++) {
      const m = (ang(k) + ang(k + 1)) / 2;
      face([at(k, 1, -h), at(k + 1, 1, -h), at(k + 1, 1, h), at(k, 1, h)], [Math.cos(m), Math.sin(m), 0], blurred ? 'treadBlur' : (k % 2 ? 'tread' : 'tire'));
    }
  });
  // 바깥 옆면 고무 고리: 120° 마다 은은한 표시 한 칸
  part('sidewall', () => {
    for (let k = 0; k < n; k++) face([at(k, cfg.rim, h), at(k + 1, cfg.rim, h), at(k + 1, 1, h), at(k, 1, h)], [0, 0, 1], blurred ? 'markBlur' : (k % 4 === 0 ? 'mark' : 'tire'));
  });
  // 휠: 살 6개 (한 칸 걸러 금속·틈)
  part('hub', () => {
    for (let k = 0; k < n; k++) face([at(k, cfg.hubIn, h), at(k + 1, cfg.hubIn, h), at(k + 1, cfg.rim, h), at(k, cfg.rim, h)], [0, 0, 1], blurred ? 'hubBlur' : (k % 2 ? 'hubGap' : 'hub'));
  });
  // 가운데 너트: 옆면 밖으로 조금 나온 육각 기둥 (윗면 + 옆 6면)
  part('nut', () => {
    const z1 = h + cfg.nutOut, hex = (j, z) => [Math.cos((TAU * j) / 6) * cfg.nut, Math.sin((TAU * j) / 6) * cfg.nut, z];
    face(Array.from({ length: 6 }, (_, j) => hex(j, z1)), [0, 0, 1], 'nut');
    for (let j = 0; j < 6; j++) {
      const m = (TAU * (j + 0.5)) / 6;
      face([hex(j, h), hex(j + 1, h), hex(j + 1, z1), hex(j, z1)], [Math.cos(m), Math.sin(m), 0], 'nut');
    }
  });
  // 안쪽 옆면 (차 쪽): 평평한 고무 뚜껑
  part('inner', () => face(Array.from({ length: n }, (_, k) => at(k, 1, -h)), [0, 0, -1], 'tire'));
  return {
    positions: new Float32Array(pos), normals: new Float32Array(nor), indices: new Uint32Array(idx), slots: new Uint8Array(slotOf),
    vertexCount: pos.length / 3, triangleCount: idx.length / 3, parts, blurred,
  };
}
