// 카메라. 1-1에서는 '트랙 고정형'(북쪽이 항상 위)만 쓴다. 차량 방향 회전형은 1-2에서 추가한다.
// 차 앞쪽 도로가 더 넓게 보이도록 진행 방향으로 화면 중심을 옮기고, 고속에서는 조금 멀리서 보여 준다 [PRD 3쪽].
const LOOK_AHEAD_TIME = 0.55; // 초 (제안)
const LOOK_AHEAD_MAX = 38;    // m (제안)
const VIEW_MIN = 130;         // 정지 시 화면 짧은 변에 보이는 거리 m (제안)
const VIEW_PER_MS = 0.75;     // 속도 1m/s 당 추가로 보이는 거리 (제안)

export function createCamera() {
  return { x: 0, y: 0, view: VIEW_MIN, ready: false };
}

export function updateCamera(cam, car, dtSec) {
  const ahead = Math.min(LOOK_AHEAD_MAX, Math.hypot(car.vx, car.vy) * LOOK_AHEAD_TIME);
  const sp = Math.hypot(car.vx, car.vy) || 1;
  const tx = car.x + (car.vx / sp) * ahead;
  const ty = car.y + (car.vy / sp) * ahead;
  const tv = VIEW_MIN + VIEW_PER_MS * Math.hypot(car.vx, car.vy);
  if (!cam.ready) { cam.x = tx; cam.y = ty; cam.view = tv; cam.ready = true; return; }
  const k = 1 - Math.exp(-dtSec * 6);
  const kz = 1 - Math.exp(-dtSec * 1.5);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.view += (tv - cam.view) * kz;
}

// 캔버스 변환을 세운다. 이후 그리기는 m 단위 좌표로 한다.
export function applyCamera(ctx, cam, width, height, dpr) {
  const ppm = Math.min(width, height) / cam.view; // 1m 당 CSS px
  ctx.setTransform(dpr * ppm, 0, 0, dpr * ppm, dpr * (width / 2 - cam.x * ppm), dpr * (height / 2 - cam.y * ppm));
  return ppm;
}
