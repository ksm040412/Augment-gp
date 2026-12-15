// 3D-3b 콕핏 임시 핸들 (그리기 전용, 순수 계산). Three.js·DOM 없음 → Node 에서 화면 없이 검사한다 (tests/stage3d-3b.test.mjs).
// - 물리의 실제 조향 상태(car.steer, −1~1, 누른 시간에 따라 부드럽게 움직이는 값)를 마지막 두 계산 사이 보간해 돌려 보여 준다.
//   입력 버튼 값이 아니라 차가 실제로 꺾고 있는 정도다. 물리 값을 바꾸거나 예측하지 않는다.
// - 원칙 (시야): 핸들은 원래 내 차 몸체(운전석 테두리·노즈)가 가리던 화면 안에만 보이게 둔다 → 바깥(도로·거리판·앞차·신호) 시야 손실 0.
//   그래서 핸들 아래쪽은 운전석 테두리 속에 묻히고 윗부분(손잡이 위·가운데 흰 표시)만 보인다. 검사: tests/cockpit3d-3b.check.mjs 화면 차이.
// - 차 기준 좌표 (f, u, r) = (앞, 위, 오른쪽) m. 핸들 면 안에서는 (v 위, r 오른쪽), 두께 방향은 f.
// - 색은 차 리버리 칸 이름만 쓴다 (carbon 판·tire 손잡이·nose 흰 위 막대·mirror 가운데 표시). 색 숫자 없음.
// - 모든 값은 제안값이다 (PRD 수치 없음). 고급 모델링·실제 계기 화면은 하지 않는다 (사용자 지시 2026-12-15).
import { CAR_SLOTS } from './car-model.js';

export const WHEEL = Object.freeze({
  center: Object.freeze({ f: 0.40, u: 0.62 }), // 핸들 가운데 (차 기준, 눈 f 0.10·u 0.80 에서 앞 0.30m·아래 0.18m)
  tilt: 20,          // 위쪽이 운전자 쪽으로 기운 각도 도 (조향 기둥 기울기)
  maxAngle: 40,      // 조향 −1 / +1 일 때 핸들이 도는 각도 도 (그림 전용, 물리와 무관). 60°·45°는 끝까지 꺾으면 핸들이 차 몸체 밖 도로를 가렸다 (docs/3D-MIGRATION.md 21절)
  halfWidth: 0.13,   // 손잡이 바깥까지 반 폭 m
  plate: Object.freeze({ r: 0.09, v0: -0.06, v1: 0.035 }), // 가운데 판 (카본)
  grip: Object.freeze({ r0: 0.09, v0: -0.08, v1: 0.03 }),  // 양쪽 손잡이 (검정): 아래로 길다
  bar: Object.freeze({ r: 0.11, v0: 0.035, v1: 0.05 }),   // 위쪽 흰 막대: 기울기로 핸들이 도는 것이 보인다
  thick: 0.04,       // 판 두께 m
})

// 조향 상태 (−1~1) → 핸들 회전각 (라디안). 오른쪽 조향(+) = 핸들 위쪽이 오른쪽(+r)으로
export function wheelAngle(steer, w = WHEEL) {
  const s = Math.max(-1, Math.min(1, Number(steer) || 0));
  return (s * w.maxAngle * Math.PI) / 180;
}

// 마지막 두 계산의 조향 상태 사이 보간 (lerpPose 와 같은 비율 alpha)
export function lerpSteer(prev, cur, alpha) {
  const k = Math.min(1, Math.max(0, alpha));
  return prev + (cur - prev) * k;
}

// 핸들 형상 (핸들 기준 좌표: [f, v, r], 원점 = 핸들 가운데, 기울기·회전 전). 차 형상과 같은 모양의 자료를 돌려준다
export function buildWheelModel(w = WHEEL) {
  const pos = [], nor = [], idx = [], slotOf = [], parts = [];
  const t = w.thick / 2;
  // 축에 나란한 상자 (앞뒤 f0~f1, 위아래 v0~v1, 좌우 r0~r1): 면마다 평면 법선 (로우폴리 평면 음영)
  function box(name, slot, f0, f1, v0, v1, r0, r1) {
    const t0 = idx.length / 3;
    const faces = [
      [[f0, v0, r0], [f0, v1, r0], [f0, v1, r1], [f0, v0, r1], [-1, 0, 0]], // 운전자 쪽 (−f)
      [[f1, v0, r0], [f1, v0, r1], [f1, v1, r1], [f1, v1, r0], [1, 0, 0]],
      [[f0, v1, r0], [f1, v1, r0], [f1, v1, r1], [f0, v1, r1], [0, 1, 0]],
      [[f0, v0, r0], [f0, v0, r1], [f1, v0, r1], [f1, v0, r0], [0, -1, 0]],
      [[f0, v0, r1], [f0, v1, r1], [f1, v1, r1], [f1, v0, r1], [0, 0, 1]],
      [[f0, v0, r0], [f1, v0, r0], [f1, v1, r0], [f0, v1, r0], [0, 0, -1]],
    ];
    for (const [a, b, c, d, n] of faces) {
      const base = pos.length / 3;
      for (const p of [a, b, c, d]) { pos.push(...p); nor.push(...n); slotOf.push(CAR_SLOTS.indexOf(slot)); }
      // 앞면(반시계)이 법선 쪽을 보게: (b−a)×(c−a) 가 n 과 같은 쪽인지 보고 순서를 정한다
      const u1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const cr = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    parts.push({ name, slot, triStart: t0, triCount: idx.length / 3 - t0 });
  }
  const P = w.plate, G = w.grip, H = w.halfWidth, B = w.bar;
  box('plate', 'carbon', -t, t, P.v0, P.v1, -P.r, P.r);
  box('gripL', 'tire', -t * 1.3, t * 1.3, G.v0, G.v1, -H, -G.r0);
  box('gripR', 'tire', -t * 1.3, t * 1.3, G.v0, G.v1, G.r0, H);
  box('topBar', 'nose', -t * 0.8, t * 0.8, B.v0, B.v1, -B.r, B.r);
  box('topMark', 'mirror', -t * 1.2, -t * 0.4, B.v0 - 0.004, B.v1 + 0.006, -0.012, 0.012); // 가운데 표시 (리버리 거울 색)
  const f32 = (a) => new Float32Array(a);
  return {
    positions: f32(pos), normals: f32(nor), indices: new Uint32Array(idx), slots: new Uint8Array(slotOf),
    vertexCount: pos.length / 3, triangleCount: idx.length / 3, parts,
    keyPoints: { topMark: [-t * 1.2, w.bar.v1 + 0.006, 0] },
  };
}

// 핸들 기준 점 [f, v, r] → 차 기준 점 [f, u, r] (조향 회전 → 기울기 → 가운데로 옮김).
// 그리는 쪽(Three.js)도 같은 순서다: 기울기 묶음(rotation.z = tilt) 안에 핸들(rotation.x = 조향각)
export function wheelToCar([f, v, r], steer, w = WHEEL) {
  const a = wheelAngle(steer, w), t = (w.tilt * Math.PI) / 180;
  // 조향: f 축 회전 (v, r) → (v cos a − r sin a, v sin a + r cos a)
  const v1 = v * Math.cos(a) - r * Math.sin(a), r1 = v * Math.sin(a) + r * Math.cos(a);
  // 기울기: r 축 회전 (f, v) → (f cos t − v sin t, f sin t + v cos t): 위쪽이 운전자 쪽(−f)으로
  const f2 = f * Math.cos(t) - v1 * Math.sin(t), v2 = f * Math.sin(t) + v1 * Math.cos(t);
  return [w.center.f + f2, w.center.u + v2, r1];
}
