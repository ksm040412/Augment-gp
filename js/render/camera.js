// 카메라 2종 (PRD 3쪽: 트랙 고정형과 차량 진행 방향 회전형을 같은 코스에서 비교).
// - 'fixed'  트랙 고정형: 북쪽(코스 그림의 위)이 항상 화면 위.
// - 'rotate' 진행 방향 회전형: 차가 달리는 방향이 항상 화면 위.
// 두 방식 모두 차 앞쪽 도로가 더 넓게 보이도록 진행 방향으로 화면 중심을 옮기고,
// 고속에서는 조금 멀리서 보여 준다 [PRD 3쪽]. 그리기 전용이며 차 상태를 바꾸지 않는다.
export const CAMERA_MODES = Object.freeze(['fixed', 'rotate']);
export const CAMERA_LABEL = Object.freeze({ fixed: '트랙 고정', rotate: '진행 방향 회전' });

const LOOK_AHEAD_TIME = 0.55; // 초 (제안)
const LOOK_AHEAD_MAX = 38;    // m (제안)
const VIEW_MIN = 130;         // 정지 시 화면 짧은 변에 보이는 거리 m (제안)
const VIEW_PER_MS = 0.75;     // 속도 1m/s 당 추가로 보이는 거리 (제안)
const DIR_MIN_SPEED = 3;      // 이 속도(m/s, 약 11km/h) 미만·후진이면 진행 방향 대신 차 방향을 쓴다 (제안)
const TURN_RATE = 5;          // 회전형 화면이 따라 도는 빠르기 (1/초, 제안)
const MOVE_RATE = 6;          // 화면 중심이 따라가는 빠르기 (1/초, 제안)
const ZOOM_RATE = 1.5;        // 확대·축소가 따라가는 빠르기 (1/초, 제안)

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createCamera(mode = 'fixed') {
  return { mode: CAMERA_MODES.includes(mode) ? mode : 'fixed', x: 0, y: 0, view: VIEW_MIN, angle: 0, ready: false };
}

export function setCameraMode(cam, mode) {
  if (CAMERA_MODES.includes(mode)) cam.mode = mode;
  return cam.mode;
}

export function nextCameraMode(cam) {
  return setCameraMode(cam, CAMERA_MODES[(CAMERA_MODES.indexOf(cam.mode) + 1) % CAMERA_MODES.length]);
}

// 다음 updateCamera 에서 따라가기 없이 차 위치·방향·확대로 바로 맞춘다.
// 복구처럼 차가 순간 이동할 때만 쓴다. 카메라 방식(mode)은 그대로 둔다.
export function snapCamera(cam) {
  cam.ready = false;
  return cam;
}

// 진행 방향(라디안, 0 = +x). 앞으로 충분히 빠르면 속도 방향, 아니면 차가 향한 방향.
export function travelDirection(car) {
  const sp = Math.hypot(car.vx, car.vy);
  const fwd = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
  return sp >= DIR_MIN_SPEED && fwd > 0 ? Math.atan2(car.vy, car.vx) : car.heading;
}

export function updateCamera(cam, car, dtSec) {
  const sp = Math.hypot(car.vx, car.vy);
  const ahead = Math.min(LOOK_AHEAD_MAX, sp * LOOK_AHEAD_TIME);
  const ux = sp > 0 ? car.vx / sp : 0, uy = sp > 0 ? car.vy / sp : 0;
  const tx = car.x + ux * ahead;
  const ty = car.y + uy * ahead;
  const tv = VIEW_MIN + VIEW_PER_MS * sp;
  const dir = travelDirection(car);
  if (!cam.ready) { cam.x = tx; cam.y = ty; cam.view = tv; cam.angle = dir; cam.ready = true; return cam; }
  const k = 1 - Math.exp(-dtSec * MOVE_RATE);
  const kz = 1 - Math.exp(-dtSec * ZOOM_RATE);
  const ka = 1 - Math.exp(-dtSec * TURN_RATE);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  cam.view += (tv - cam.view) * kz;
  cam.angle = wrapAngle(cam.angle + wrapAngle(dir - cam.angle) * ka); // 가장 짧은 쪽으로 돈다
  return cam;
}

// 화면 변환 [a, b, c, d, e, f] (CSS px). 화면 x = a·x + c·y + e, 화면 y = b·x + d·y + f.
// 회전형은 cam.angle 방향이 화면 위(−y)를 향하도록 세상을 돌린다.
export function cameraMatrix(cam, width, height) {
  const s = Math.min(width, height) / cam.view; // 1m 당 CSS px
  const rot = cam.mode === 'rotate' ? -Math.PI / 2 - cam.angle : 0;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const a = cos * s, b = sin * s, c = -sin * s, d = cos * s;
  return [a, b, c, d, width / 2 - (a * cam.x + c * cam.y), height / 2 - (b * cam.x + d * cam.y)];
}

// 세상 좌표(m) → 화면 좌표(CSS px). 검사용.
export function worldToScreen(m, x, y) {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

// 캔버스 변환을 세운다. 이후 그리기는 m 단위 좌표로 한다.
export function applyCamera(ctx, cam, width, height, dpr) {
  const m = cameraMatrix(cam, width, height);
  ctx.setTransform(m[0] * dpr, m[1] * dpr, m[2] * dpr, m[3] * dpr, m[4] * dpr, m[5] * dpr);
  return Math.min(width, height) / cam.view;
}
