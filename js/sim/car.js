// 차 한 대의 주행 계산 (PRD 3쪽 주행 모델). DOM·난수·시계 없이 dt 고정으로 실행한다.
// 좌표: x 오른쪽, y 아래, heading 은 라디안(0 = +x).
export function createCar({ x, y, heading }) {
  return { x, y, heading, vx: 0, vy: 0, steer: 0, reverseHold: 0 };
}

export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function speedOf(car) {
  return Math.hypot(car.vx, car.vy);
}

function approach(v, target, maxDelta) {
  if (v < target) return Math.min(target, v + maxDelta);
  return Math.max(target, v - maxDelta);
}

// input: { steer -1~1, throttle 0~1, brake 0~1 }, surface: 'asphalt' | 'grass'
export function stepCar(car, input, P, surface, dt) {
  const grass = surface === 'grass';

  // 1) 조향: 누른 시간에 따라 부드럽게
  const target = Math.max(-1, Math.min(1, input.steer));
  const sameDir = target !== 0 && (car.steer === 0 || Math.sign(target) === Math.sign(car.steer));
  const rate = (sameDir ? P.steerRise : P.steerReturn) * (sameDir ? P.steerSensitivity : 1);
  car.steer = approach(car.steer, target, rate * dt);

  // 2) 앞뒤 방향 속도
  let hx = Math.cos(car.heading), hy = Math.sin(car.heading);
  let u = car.vx * hx + car.vy * hy;
  let w = -car.vx * hy + car.vy * hx;
  let a = 0;
  const STOP = 0.3;

  if (input.brake > 0) {
    // 가속과 브레이크를 함께 누르면 제동 우선 [PRD 3쪽]
    if (u > STOP) {
      car.reverseHold = 0;
      a = -P.brakeDecel * input.brake;
    } else if (u < -STOP) {
      a = -P.reverseAccel; // 이미 후진 중이면 계속 후진
    } else {
      car.reverseHold += dt;
      a = car.reverseHold >= P.reverseDelay ? -P.reverseAccel : -u / dt; // 멈춘 뒤 0.5초 더 누르면 후진
    }
  } else {
    car.reverseHold = 0;
    if (input.throttle > 0 && u < -STOP) {
      a = P.brakeDecel; // 후진 중 가속 = 먼저 멈춤
    } else if (input.throttle > 0) {
      const r = Math.max(0, u) / P.vmax;
      a = input.throttle * P.engineAccel * (1 - r * r) * (grass ? P.grassAccel : 1);
    } else {
      a = -Math.sign(u) * (P.rollDrag + P.airDrag * u * u);
    }
  }
  if (grass) {
    // 고속(90km/h 초과)은 급감속 그대로. 저속 저항은 속도에 비례해 0에서 시작한다
    // → 잔디에 멈춰도 가속(앞)이나 후진(뒤)으로 스스로 빠져나올 수 있다 (Codex 검토 3, 제안값).
    const absU = Math.abs(u);
    const factor = absU > P.grassMaxSpeed ? P.grassHighFactor : P.grassLowFactor * Math.min(1, absU / P.grassLowRamp);
    a -= Math.sign(u) * P.grassDrag * P.offTrackDragScale * factor;
  }
  let uNew = u + a * dt;
  // 감속(제동·마찰·잔디)이 0을 넘어 반대 방향으로 밀지 않게 한다.
  // 의도된 방향 전환은 두 가지뿐: 정지 후 0.5초 브레이크(후진), 후진 중 가속(전진).
  const reversing = input.brake > 0 && car.reverseHold >= P.reverseDelay;
  if (u > 0 && uNew < 0 && !(reversing && u <= STOP)) uNew = 0;
  if (u < 0 && uNew > 0 && !(input.throttle > 0 && input.brake === 0)) uNew = 0;
  u = Math.max(-P.reverseMax, uNew);

  // 3) 회전: 저속은 최소 반경, 고속은 그립으로 제한 → 고속 급조향은 궤적이 넓어진다 [PRD 3쪽]
  const grip = P.grip * (grass ? P.grassGrip : 1);
  const absU = Math.abs(u);
  const yawLimit = absU < 0.05 ? 0 : Math.min(P.maxYaw * P.steerSensitivity, absU / P.minRadius, (P.yawGripMargin * grip) / absU);
  car.heading += car.steer * yawLimit * Math.sign(u) * dt;
  if (car.heading > Math.PI) car.heading -= 2 * Math.PI;
  if (car.heading < -Math.PI) car.heading += 2 * Math.PI;

  // 4) 새 방향 기준으로 옆미끄럼을 그립만큼만 없앤다
  const vxOld = u * hx - w * hy, vyOld = u * hy + w * hx;
  hx = Math.cos(car.heading); hy = Math.sin(car.heading);
  let u2 = vxOld * hx + vyOld * hy;
  let w2 = -vxOld * hy + vyOld * hx;
  const slide = Math.abs(w2);
  w2 = approach(w2, 0, grip * dt);
  if (slide > 0.5) u2 -= Math.sign(u2) * Math.min(Math.abs(u2), P.slideScrub * Math.min(slide, 10) * dt);

  car.vx = u2 * hx - w2 * hy;
  car.vy = u2 * hy + w2 * hx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
}
