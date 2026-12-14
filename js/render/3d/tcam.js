// 3D-2 기본 T-Cam (그리기 전용, 순수 계산). Three.js·DOM 없음 → Node에서 화면 없이 검사한다.
// - 운전자 뒤쪽 위(엔진 덮개 위)에서 차의 진행 방향 앞을 본다. 카메라는 차에 붙어 있다 (코스 중심선이 아니라 차 자세를 따른다).
// - 구도 목표 (Codex·사용자 협의, 몰입형 75%·넓은 시야형 25%의 중간):
//   앞바퀴 양쪽과 노즈 끝이 보이고, 차가 화면 아래 약 40~43%를 차지하고, 헤일로가 지평선(앞차·코너 정점)보다 아래에 있다.
// - PRD 에 없는 값(위치·화각 등)은 모두 제안값이며 TCAM 한 곳에서 조절한다.
// - 화면 비율: 세로 화각(vfov)은 고정하고, 좁은 화면(가로 화각이 minHfov 보다 작아지는 경우)만 세로 화각을 넓혀
//   앞바퀴가 잘리지 않게 한다 (최대 maxVfov). 넓은 화면에서는 차 크기가 같고 옆이 더 보인다 → 차가 지나치게 커지지 않는다.
export const TCAM = Object.freeze({
  back: 1.8,       // 차 가운데에서 카메라까지 뒤쪽 거리 m (엔진 덮개 위, 제안: 헤일로가 화면 폭의 약 22%)
  up: 1.5,         // 카메라 높이 m (제안)
  lookAhead: 20,   // 차 앞 이 거리의 점을 본다 m (제안)
  lookUp: -1.85,   // 그 점의 높이 m (음수 = 땅보다 아래 → 아래로 숙여 차가 화면 아래쪽을 차지, 제안)
  vfov: 50,        // 세로 화각 도 (제안)
  minHfov: 60,     // 가로 화각 최소 도 (앞바퀴 양쪽이 잘리지 않게, 제안)
  maxVfov: 75,     // 좁은 화면에서 넓힐 수 있는 세로 화각 최대 도 (제안)
  near: 0.5,       // 가까운 자르기 면 m (장면과 같은 값 → 깊이 정밀도 그대로. 화면 안 가장 가까운 차 부품은 약 1.5m)
});

// 화면 비율(가로/세로)에 맞는 세로 화각(도)
export function tcamFov(aspect, c = TCAM) {
  const need = (2 * Math.atan(Math.tan((c.minHfov * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(c.maxVfov, Math.max(c.vfov, need));
}

// 차 자세 { x, y, heading } → 카메라 위치·보는 점 (평면 x, y 와 높이). heading 은 그리기용으로 매끄러운 값을 넘긴다.
export function tcamPose(car, c = TCAM) {
  const cx = Math.cos(car.heading), sy = Math.sin(car.heading);
  return {
    x: car.x - cx * c.back, y: car.y - sy * c.back, height: c.up,
    lookX: car.x + cx * c.lookAhead, lookY: car.y + sy * c.lookAhead, lookHeight: c.lookUp,
  };
}

// 실제 주행 차의 그리기 자세 (3D-2 두 번째 작업): 마지막 두 물리 계산 자세 a(이전)·b(지금) 사이를 t(0~1)만큼 잇는다.
// 진행 방향은 물리 차의 방향(car.heading) 그대로이고, 짧은 쪽으로 돈다(±π 경계). 두 계산 밖으로 예측하지 않는다 →
// 조향 반응이 늦어지거나 과장되지 않는다(최대 계산 1회 = 1/60초 뒤의 모습). 복구 계산은 a = b 라 새 위치가 바로 그려진다.
export function lerpPose(a, b, t) {
  const k = Math.min(1, Math.max(0, t));
  const d = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, heading: a.heading + d * k };
}

// 검사용 투영 (Three.js PerspectiveCamera.lookAt 과 같은 규칙): 평면 점 (x, y, 높이 h) → 화면 비율 (u 왼→오, v 위→아래), 깊이 z(m)
export function projectTcam(pose, vfovDeg, aspect, p) {
  const eye = [pose.x, pose.height, pose.y], at = [pose.lookX, pose.lookHeight, pose.lookY];
  const n = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const fwd = n([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  const right = n([fwd[1] * 0 - fwd[2] * 1, fwd[2] * 0 - fwd[0] * 0, fwd[0] * 1 - fwd[1] * 0]); // fwd × (0,1,0)
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const d = [p.x - eye[0], p.h - eye[1], p.y - eye[2]];
  const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
  const x = d[0] * right[0] + d[1] * right[1] + d[2] * right[2], y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
  const t = Math.tan((vfovDeg * Math.PI) / 360);
  return { u: 0.5 + x / (2 * z * t * aspect), v: 0.5 - y / (2 * z * t), z };
}
