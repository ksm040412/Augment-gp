// 단독 주행 세션: 차 1대 + 코스. 표면 판정, 벽, 체크포인트·랩, 막힘 복구.
// 화면·DOM·시계 없이 입력 프레임만으로 진행한다 → 같은 입력이면 같은 결과 (PRD 11쪽).
import { DT, DEFAULT_CAR, CAR_SIZE, RECOVERY } from './params.js';
import { createCar, stepCar, speedOf, forwardSpeed } from './car.js';
import { project, poseAt, deltaS, wrapS } from './track.js';

const START_BEHIND = 20; // 결승선 20m 뒤에서 출발 (제안)

export function createSession(track, { carParams = DEFAULT_CAR, carId = 'car-0' } = {}) {
  const start = poseAt(track, track.length - START_BEHIND);
  const car = createCar(start);
  const p = project(track, car.x, car.y);
  return {
    track, carId, params: { ...carParams },
    car,
    tick: 0,
    time: 0,              // 경기 시계(초) = tick × DT
    index: p.index,       // 중심선 위치 힌트
    s: p.s,               // 진행 거리(m)
    lateral: p.lateral,
    halfWidth: p.halfWidth,
    surface: 'asphalt',   // 'asphalt' | 'grass'
    wallContact: 0,       // 마지막 벽 접촉 후 지난 시간(초), 접촉 없으면 Infinity
    started: false,       // 결승선을 처음 넘어 1랩 시작
    nextCp: 0,            // 다음에 지나야 할 체크포인트 번호 (0 = 결승선)
    lastCp: -1,           // 마지막으로 정상 통과한 체크포인트
    lap: 0,               // 완료한 랩 수
    lapStart: 0,
    lastLap: null,
    bestLap: null,
    lapTimes: [],
    stuck: 0,
    recoveries: 0,
    lastSeq: 0,
  };
}

function surfaceOf(lateral, halfWidth) {
  return Math.abs(lateral) <= halfWidth ? 'asphalt' : 'grass';
}

// 최근 정상 체크포인트 뒤에서 정지 상태로 다시 시작. 진행 거리는 얻지 않는다 [PRD 3쪽].
export function recover(session) {
  const { track } = session;
  const baseS = session.lastCp >= 0 ? track.checkpoints[session.lastCp] : track.length - START_BEHIND + RECOVERY.behindCheckpoint;
  const pose = poseAt(track, baseS - RECOVERY.behindCheckpoint);
  Object.assign(session.car, { x: pose.x, y: pose.y, heading: pose.heading, vx: 0, vy: 0, steer: 0, reverseHold: 0 });
  const p = project(track, pose.x, pose.y, pose.index);
  session.index = p.index;
  session.s = p.s;
  session.lateral = p.lateral;
  session.halfWidth = p.halfWidth;
  session.surface = surfaceOf(p.lateral, p.halfWidth);
  session.stuck = 0;
  session.wallContact = Infinity;
  session.recoveries += 1;
}

function crossCheckpoints(session, sPrev, sNow) {
  const { track } = session;
  const ds = deltaS(track, sPrev, sNow);
  if (ds <= 0) return; // 정지·역주행으로는 체크포인트를 통과하지 않는다
  const cpS = track.checkpoints[session.nextCp];
  const before = deltaS(track, sPrev, cpS);
  if (!(before > 0 && before <= ds)) return;
  if (session.nextCp === 0) {
    if (session.started) {
      // 모든 체크포인트를 순서대로 지난 뒤 정방향으로 결승선 통과 → 랩 완료
      const frac = before / ds; // 이번 계산 안에서 선을 넘은 시각을 보간 [PRD 2쪽]
      const crossTime = session.time - DT + DT * frac;
      const lapTime = crossTime - session.lapStart;
      session.lap += 1;
      session.lastLap = lapTime;
      session.bestLap = session.bestLap === null ? lapTime : Math.min(session.bestLap, lapTime);
      session.lapTimes.push(lapTime);
      session.lapStart = crossTime;
    } else {
      session.started = true;
      session.lapStart = session.time - DT + DT * (before / ds);
    }
  }
  session.lastCp = session.nextCp;
  session.nextCp = (session.nextCp + 1) % track.checkpoints.length;
}

// frame: makeInputFrame 결과 (steer, throttle, brake, recover)
export function stepSession(session, frame) {
  const { track, car, params } = session;
  session.tick += 1;
  session.time = session.tick * DT;
  session.lastSeq = frame.seq ?? session.lastSeq;

  if (frame.recover) { recover(session); return session; }

  stepCar(car, frame, params, session.surface, DT);

  // 위치 → 중심선 투영
  const sPrev = session.s;
  let p = project(track, car.x, car.y, session.index);

  // 벽: 잔디 바깥 경계. 차 폭 절반만큼 안쪽에서 막는다.
  const limit = p.halfWidth + track.grass - CAR_SIZE.width / 2;
  if (Math.abs(p.lateral) > limit) {
    const side = Math.sign(p.lateral);
    const push = Math.abs(p.lateral) - limit;
    const i = p.index;
    const nx = -track.ty[i] * side, ny = track.tx[i] * side; // 바깥쪽 법선
    car.x -= nx * push;
    car.y -= ny * push;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      // 바깥 방향 속도는 없애고 조금 튕기며, 남은 속도도 줄인다
      car.vx -= nx * vn * (1 + params.wallBounce);
      car.vy -= ny * vn * (1 + params.wallBounce);
    }
    car.vx *= params.wallSpeedKeep ** (DT * 10);
    car.vy *= params.wallSpeedKeep ** (DT * 10);
    session.wallContact = 0;
    p = project(track, car.x, car.y, p.index);
  } else {
    session.wallContact += DT;
  }

  session.index = p.index;
  session.s = p.s;
  session.lateral = p.lateral;
  session.halfWidth = p.halfWidth;
  session.surface = surfaceOf(p.lateral, p.halfWidth);
  crossCheckpoints(session, sPrev, session.s);

  // 막힘 자동 복구 (제안): 잔디 위이거나 0.5초 안에 벽에 닿았고, 거의 멈춘 채 3초
  const blocked = session.surface === 'grass' || session.wallContact < 0.5;
  if (blocked && speedOf(car) < RECOVERY.stuckSpeed) session.stuck += DT;
  else session.stuck = 0;
  if (session.stuck >= RECOVERY.stuckTime) recover(session);
  return session;
}

export function sessionView(session) {
  const { car } = session;
  return {
    x: car.x, y: car.y, heading: car.heading,
    speed: speedOf(car), forward: forwardSpeed(car), steer: car.steer,
    surface: session.surface, lap: session.lap, started: session.started,
    lapTime: session.started ? session.time - session.lapStart : 0,
    lastLap: session.lastLap, bestLap: session.bestLap,
    s: session.s, lateral: session.lateral, nextCp: session.nextCp, lastCp: session.lastCp,
    recoveries: session.recoveries, tick: session.tick, time: session.time,
    progress: wrapS(session.track, session.s) / session.track.length,
  };
}
