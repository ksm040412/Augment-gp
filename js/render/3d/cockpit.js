// 3D-3a 콕핏 카메라 (그리기 전용, 순수 계산). Three.js·DOM 없음 → Node에서 화면 없이 검사한다.
// - 운전자 눈 위치에 차에 고정된 카메라. 차의 위치·진행 방향(물리 heading 의 보간값)을 그대로 따른다 (흔들림·동적 화각 없음, 사용자 결정 2026-12-15).
// - 눈 위치는 차 모델이 알려 준다 (car-model.js keyPoints.driverEye). 고급 차 모델로 바꿔도 그 모델의 눈 위치만 바꾸면 된다.
// - 기본 시점은 T-Cam 이고 콕핏은 선택 시점이다 (PRD 1·3쪽).
// - 헤일로 가운데 기둥: 콕핏에서 '내 차'의 기둥만 반투명으로 그린다 (Codex 3D-3a 검토 P1, 2026-12-15). 불투명 기둥은 화면 가운데 약 ±3.3°를 가려
//   25m 앞 같은 차선의 앞차가 통째로 안 보였다. 바깥 헤일로 고리·T-Cam·다른 차의 기둥은 그대로 불투명이다.
// - 아래 값은 모두 제안값이다 (PRD 확정값 아님). 처음 제안(Codex 시각화 시안): 눈높이 0.78m, 차 가운데 뒤 0.11m, 세로 화각 50°, near 0.08m.
//   눈 위치는 0.21m 앞·0.02m 위로 옮겼다 (car-model.js driverEye: f 0.10·u 0.80). 시안 위치에서는 노즈 윗면이 뒤를 보여 노즈가 안 보이고,
//   눈을 더 높이면 헤일로 윗고리가 지평선까지 내려와 먼 도로를 가린다 (docs/3D-MIGRATION.md 18절).
//   near 는 0.15m 로 바꿨다: 화면 안 가장 가까운 차 부품(헤일로 옆 고리·운전석 테두리)이 눈에서 0.24~0.33m 라 잘리지 않고(여유 1.6배),
//   0.08m 보다 먼 곳 깊이 정밀도가 약 2배 좋다 (거리 4,000m 까지 그리는 장면에서 멀리 있는 연석·경계선 깜빡임 위험을 줄임).
export const COCKPIT = Object.freeze({
  pitch: -5,       // 아래로 숙인 각도 도 (제안: 지평선 화면 위 약 41%, 노즈 끝·앞바퀴 윗면이 화면 안)
  lookAhead: 20,   // 보는 점까지 앞쪽 거리 m (방향만 정한다)
  vfov: 50,        // 세로 화각 도 (제안, T-Cam 과 같음)
  minHfov: 60,     // 가로 화각 최소 도 (좁은 화면에서도 앞바퀴 양쪽이 보이게, T-Cam 과 같은 규칙)
  maxVfov: 75,     // 좁은 화면에서 넓힐 수 있는 세로 화각 최대 도
  near: 0.15,      // 가까운 자르기 면 m (제안, 위 설명)
  pillarOpacity: 0.25, // 콕핏에서 내 차 헤일로 가운데 기둥 불투명도 (제안, Codex 초기 제안값). 1 이면 원래처럼 불투명 (반투명 기둥을 그리지 않음)
  seeThroughParts: Object.freeze(['haloPillar']), // 콕핏에서 반투명으로 그릴 내 차 부품 이름 (car-model.js parts)
});

// 콕핏 반투명 부품 나누기 (순수 계산): 차 삼각형 순서를 [나머지 … | 반투명 부품 …] 로 바꾼 색인과 나머지 삼각형 수.
// 그리는 쪽은 이 색인 하나로 T-Cam 에서는 전부(그리기 1회, 모양·색 그대로), 콕핏에서는 앞부분만 불투명으로 그리고
// 뒷부분(기둥)은 같은 점 자료를 쓰는 반투명 덩어리로 그린다 (그리기 +1회). 매 프레임 새로 만들지 않는다.
export function splitSeeThrough(model, names = COCKPIT.seeThroughParts) {
  const tri = (k) => [model.indices[3 * k], model.indices[3 * k + 1], model.indices[3 * k + 2]];
  const see = new Set();
  for (const p of model.parts) if (names.includes(p.name)) for (let k = p.triStart; k < p.triStart + p.triCount; k++) see.add(k);
  const keep = [], through = [];
  for (let k = 0; k < model.triangleCount; k++) (see.has(k) ? through : keep).push(...tri(k));
  return { indices: new Uint32Array([...keep, ...through]), opaqueTriangles: keep.length / 3, seeThroughTriangles: through.length / 3, seeThroughIndices: new Uint32Array(through) };
}

// 화면 비율(가로/세로)에 맞는 세로 화각(도). T-Cam(tcamFov)과 같은 규칙
export function cockpitFov(aspect, c = COCKPIT) {
  const need = (2 * Math.atan(Math.tan((c.minHfov * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(c.maxVfov, Math.max(c.vfov, need));
}

// 차 자세 { x, y, heading } + 눈 위치 [f, u, r](차 기준, m) → 카메라 위치·보는 점 (tcamPose 와 같은 모양: projectTcam 으로 투영 가능)
export function cockpitPose(car, eye, c = COCKPIT) {
  const cx = Math.cos(car.heading), sy = Math.sin(car.heading);
  const [f, u, r] = eye;
  const ex = car.x + cx * f - sy * r, ey = car.y + sy * f + cx * r; // 차 기준 → 평면 (오른쪽 = (−sin, cos))
  return {
    x: ex, y: ey, height: u,
    lookX: ex + cx * c.lookAhead, lookY: ey + sy * c.lookAhead, lookHeight: u + c.lookAhead * Math.tan((c.pitch * Math.PI) / 180),
  };
}
