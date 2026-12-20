// 차 한 대의 주행 계산 (PRD 3쪽 주행 모델). DOM·난수·시계 없이 dt 고정으로 실행한다.
// 좌표: x 오른쪽, y 아래, heading 은 라디안(0 = +x).
export function createCar({ x, y, heading }) {
  // yaw: 2-3a-2 충돌로 생긴 회전 각속도(rad/s, + = heading 이 커지는 쪽). 충돌이 없으면 늘 0
  return { x, y, heading, vx: 0, vy: 0, steer: 0, reverseHold: 0, yaw: 0 };
}

export const FORWARD_STOP_SPEED = 0.3; // existing longitudinal stopped/reverse branch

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
export function stepCar(car, input, P, surface, dt, observation = null, wake = null) {
  const grass = surface === 'grass';
  // Offline opt-in only. Shadow one car step only when a pending new C06
  // episode overlaps its own bonus from the previous lap; never give that
  // bonus credit for turning a dip into a physically positive gain.
  const restart = observation?.c06;
  if (restart) {
    restart.advanced = true;
    restart.beforeSpeed = speedOf(car);
    restart.beforeForward = forwardSpeed(car);
    restart.throttle = input.throttle;
    restart.brake = input.brake;
    if (restart.counterfactualEngineAccel !== undefined && input.throttle > 0 && input.brake === 0) {
      const reference = { ...car };
      stepCar(reference, input, { ...P, engineAccel: restart.counterfactualEngineAccel }, surface, dt, null, wake ? { reduction:wake.reduction } : null);
      restart.withoutSelf = { speed: speedOf(reference), forward: forwardSpeed(reference) };
    }
  }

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
  const STOP = FORWARD_STOP_SPEED;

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
  // Trial only. Under power the existing opposing term is throttle*engineAccel*r²;
  // under coast there is explicit aero drag airDrag*u². Never scale rolling
  // resistance, brake, grip, engine stats or vmax. The last 4% of effective
  // vmax tapers the powered benefit to zero; no abrupt speed clamp or free
  // overspeed after a temporary augment expires. Units here are m/s².
  if (wake && wake.reduction > 0 && !grass && u > STOP && input.brake === 0) {
    let relief;
    if (input.throttle > 0) {
      const r = u / P.vmax;
      relief = input.throttle * P.engineAccel * r*r * wake.reduction *
        Math.min(1, Math.max(0, (1-r)/.04));
      relief = Math.min(relief, Math.max(0, (P.vmax-u)/dt-a));
    } else relief = P.airDrag * u*u * wake.reduction;
    a += relief;
    wake.deltaAccel = relief;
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
  if ((restart || (observation && Object.hasOwn(observation,'serviceBrake'))) && !grass && input.brake>0 && u>STOP) {
    // Only service-brake longitudinal loss, before slip, grass, wall and car impulses.
    const loss = u - Math.max(0,uNew);
    if (Object.hasOwn(observation,'serviceBrake')) observation.serviceBrake = loss;
    if (restart) {
      restart.serviceBrake = loss;
      restart.afterServiceBrakeSpeed = Math.hypot(Math.max(0,uNew),w);
    }
  }
  u = Math.max(-P.reverseMax, uNew);

  // 3) 회전: 저속은 최소 반경, 고속은 그립으로 제한 → 고속 급조향은 궤적이 넓어진다 [PRD 3쪽]
  const grip = P.grip * (grass ? P.grassGrip : 1);
  const absU = Math.abs(u);
  const yawLimit = absU < 0.05 ? 0 : Math.min(P.maxYaw * P.steerSensitivity, absU / P.minRadius, (P.yawGripMargin * grip) / absU);
  car.heading += car.steer * yawLimit * Math.sign(u) * dt;
  // 3-2) 2-3a-2 충돌 회전: 충돌로 받은 각속도만큼 더 돌고, 타이어 그립으로 점점 줄어든다(정해진 각도로 바꾸지 않는다).
  //   반대 조향(카운터 스티어)은 조향 자체의 반대 회전에 더해 줄어드는 정도를 키우고, 같은 방향 조향은 줄인다. 가속·제동 입력은 그대로.
  //   충돌 회전이 없으면(yaw 0) 이 부분을 건너뛴다 → 충돌 없는 주행은 이전과 같은 계산.
  if (car.yaw) {
    const along = Math.sign(car.yaw) * car.steer * Math.sign(u); // + 같은 방향 조향, − 반대 조향
    const counter = along < 0 ? 1 + P.spinCounter * -along : 1 - P.spinSame * along;
    const damp = P.spinDamp * (P.spinRecover ?? 1) * (grip / P.grip) * counter;
    car.heading += car.yaw * dt;
    car.yaw = approach(car.yaw, 0, damp * dt);
    if (Math.abs(car.yaw) < P.spinStop) car.yaw = 0;
  }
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
  if (restart) {
    restart.afterSpeed = speedOf(car);
    restart.afterForward = forwardSpeed(car);
  }
}
