// 단독 주행 세션: 차 1대 + 코스. 표면 판정, 벽, 체크포인트·랩, 막힘 복구.
// 화면·DOM·시계 없이 입력 프레임만으로 진행한다 → 같은 입력이면 같은 결과 (PRD 11쪽).
import { DT, DEFAULT_CAR, CAR_SIZE, RECOVERY, PUSH } from './params.js';
import * as carRuntime from './car.js';
import { recordTireTravel } from './tires.js';
import { createCar, stepCar, speedOf, forwardSpeed } from './car.js';
import { project, poseAt, deltaS, wrapS } from './track.js';
import { normalizeTuning, paramsWithTuning, TUNING_DEFAULT } from './tuning.js';

export const tireSessionReady = () => carRuntime.tireMotionVersion === 1;

const START_BEHIND = 20; // 결승선 20m 뒤에서 출발 (제안)

export const SINGLE_START_BEHIND = START_BEHIND;

// 중심선 위치 s에서 옆으로 lateral(m)만큼 옮긴 자세. lateral 양수 = 진행 방향 오른쪽 (project와 같은 기준).
export function gridPose(track, s, lateral = 0) {
  const p = poseAt(track, s);
  const h = p.heading;
  return { x: p.x + Math.cos(h + Math.PI / 2) * lateral, y: p.y + Math.sin(h + Math.PI / 2) * lateral, heading: h };
}

// start: { s, lateral } — 지정하지 않으면 단독 주행 출발 위치(결승선 20m 뒤 중앙). 2-1a 그리드가 이 값을 쓴다.
export function createSession(track, { carParams = DEFAULT_CAR, carId = 'car-0', start: startAt = null } = {}) {
  const startS = startAt ? startAt.s : track.length - START_BEHIND;
  const start = startAt ? gridPose(track, startAt.s, startAt.lateral || 0) : poseAt(track, startS);
  const car = createCar(start);
  const p = project(track, car.x, car.y);
  return {
    track, carId,
    baseParams: { ...carParams },
    tuning: TUNING_DEFAULT,
    tuningLog: [],          // 조절값 변경 기록 [{ tick, tuning }] → 같은 입력+기록이면 같은 결과
    params: { ...carParams },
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
    // 유효 진행 거리: 매 계산의 중심선 이동량(뒤로 가면 −)을 더한 값. 랩 경계를 넘어도 끊기지 않는다.
    dist: 0,
    // 복구 기준점: 마지막 정상 체크포인트(출발 전에는 출발 위치)와 그때의 진행 거리
    anchorS: startS,
    anchorDist: 0,
    anchorBehind: 0,      // 기준점보다 얼마나 뒤에 놓을지 (출발 위치는 0, 체크포인트는 15m)
    // hold 프레임이 오면 쓸 마지막 운전 입력 (일회성 명령 recover 는 저장하지 않는다)
    held: { steer: 0, throttle: 0, brake: 0 },
    // 출발 신호 전 잠금 (2-1b): true면 계산 순번·시간만 흐르고 차는 움직이지 않는다.
    // 조향·가속·제동·후진·복구(수동·자동) 모두 적용하지 않고, 진행 거리·체크포인트도 얻지 않는다.
    // 단독 주행(1단계)은 잠그지 않는다 (기본 false). 경기(race.js)가 신호에 맞춰 켜고 끈다.
    locked: false,
    // 계산 중간 상태 (2-3a): moveSession 과 settleSession 사이에만 있다. 평소에는 null
    pending: null,
    // 충돌 위치 보정으로 앞으로 밀려 '진행에 넣지 않은' 거리(m, 0 이상, 2-3a Codex v0.2.37 P1). 실제 위치 s 는 진행 기준점보다 이만큼 앞이다.
    // 뒤로 밀리는 보정은 이 값부터 갚고 남는 만큼 진행 거리를 줄인다. 복구하면 0.
    pushAhead: 0,
  };
}

// 개발용 조절값 적용 (1-2). 다음 계산부터 반영하고, 몇 번째 계산 뒤에 바꿨는지 기록한다.
export function setTuning(session, tuning) {
  const t = normalizeTuning(tuning);
  // 정규화한 값이 지금과 같으면 아무것도 바꾸지 않고 기록하지 않는다 (Codex v0.1.4 검토 2)
  if (Object.keys(t).every((k) => t[k] === session.tuning[k])) return session.tuning;
  session.tuning = t;
  session.params = paramsWithTuning(session.baseParams, t);
  session.tuningLog.push({ tick: session.tick, tuning: t });
  return t;
}

function surfaceOf(lateral, halfWidth) {
  return Math.abs(lateral) <= halfWidth ? 'asphalt' : 'grass';
}

// 최근 정상 체크포인트 뒤에서 정지 상태로 다시 시작. 진행 거리는 얻지 않는다 [PRD 3쪽].
// 이미 그보다 뒤에 있으면(후진·역주행) 지금 진행 거리 그대로 중심선 위에 놓는다 → 복구로 앞으로 가지 않는다.
// 출발 잠금 중에는 아무것도 바꾸지 않는다(Codex 2-1b 지적: 직접 호출 시 2.5m 이동·복구 횟수 증가).
export function recover(session) {
  if (session.locked) return;
  const { track } = session;
  const offsetNow = session.dist - session.anchorDist; // 기준점 대비 지금 위치(뒤면 −)
  const offset = Math.min(-session.anchorBehind, offsetNow);
  const pose = poseAt(track, session.anchorS + offset);
  Object.assign(session.car, { x: pose.x, y: pose.y, heading: pose.heading, vx: 0, vy: 0, steer: 0, reverseHold: 0, yaw: 0 });
  const p = project(track, pose.x, pose.y, pose.index);
  session.index = p.index;
  session.s = p.s;
  session.lateral = p.lateral;
  session.halfWidth = p.halfWidth;
  session.surface = surfaceOf(p.lateral, p.halfWidth);
  session.dist = session.anchorDist + offset;
  session.stuck = 0;
  session.wallContact = Infinity;
  session.recoveries += 1;
  session.pushAhead = 0;
}

// sPrev: 이번 계산 시작 위치, ds: 이번 계산의 진행 거리(부호 있음). 보정 앞섬이 없을 때의 한 구간 판정 (2-3a 이전과 같은 계산)
function crossCheckpoints(session, sPrev, ds, countLap) {
  const { track } = session;
  if (ds <= 0) return; // 정지·역주행으로는 체크포인트를 통과하지 않는다
  const cpS = track.checkpoints[session.nextCp];
  const before = deltaS(track, sPrev, cpS);
  if (!(before > 0 && before <= ds)) return;
  markCross(session, before / ds, session.dist - ds + before, countLap);
}

// 다음 체크포인트 통과 처리. frac: 이번 계산 안에서 선을 넘은 시각 비율(0~1), anchorDist: 선을 지난 순간의 진행 거리
function markCross(session, frac, anchorDist, countLap) {
  const { track } = session;
  // 완주 뒤에는 이동·복구 기준만 계속 갱신하고, 공식 랩/최고 기록은 더하지 않는다.
  if (countLap && session.nextCp === 0) {
    const crossTime = session.time - DT + DT * frac; // 이번 계산 안에서 선을 넘은 시각을 보간 [PRD 2쪽]
    if (session.started) {
      // 모든 체크포인트를 순서대로 지난 뒤 정방향으로 결승선 통과 → 랩 완료
      const lapTime = crossTime - session.lapStart;
      session.lap += 1;
      session.lastLap = lapTime;
      session.bestLap = session.bestLap === null ? lapTime : Math.min(session.bestLap, lapTime);
      session.lapTimes.push(lapTime);
      session.lapStart = crossTime;
    } else {
      session.started = true;
      session.lapStart = crossTime;
    }
  }
  session.lastCp = session.nextCp;
  session.nextCp = (session.nextCp + 1) % track.checkpoints.length;
  session.anchorS = track.checkpoints[session.lastCp];
  session.anchorDist = anchorDist;
  session.anchorBehind = RECOVERY.behindCheckpoint;
}

// 벽 한계: 잔디 바깥 경계에서 차 폭 절반만큼 안쪽 (단독 주행·경기 모두 같은 값)
const wallLimitOf = (track, p) => p.halfWidth + track.grass - CAR_SIZE.width / 2;

// 2-3a 차량 충돌용: 위치만 벽 안으로 되돌린다(속도는 그대로). 차끼리 밀어낸 위치 보정이 벽을 넘지 않게 contact.js 가 부른다.
// 밀었으면 바깥쪽 법선 { nx, ny }, 아니면 null. 벽 접촉 시각(wallContact)은 0 으로 둔다(막힘 자동 복구 판정에 쓴다).
export function clampInsideWall(session) {
  const { track, car } = session;
  const pend = session.pending;
  const p = project(track, car.x, car.y, pend ? pend.p.index : session.index);
  if (pend) pend.p = p;
  const limit = wallLimitOf(track, p);
  if (Math.abs(p.lateral) < limit) return null;
  const side = Math.sign(p.lateral) || 1;
  const push = Math.abs(p.lateral) - limit;
  const nx = -track.ty[p.index] * side, ny = track.tx[p.index] * side;
  car.x -= nx * push;
  car.y -= ny * push;
  session.wallContact = 0;
  if (pend) pend.p = project(track, car.x, car.y, p.index);
  return { nx, ny };
}

// 한 번 계산의 앞부분: 입력·복구·잠금 → 차 물리 → 벽. 진행 거리·체크포인트는 아직 반영하지 않는다(settleSession).
// 경기(race.js)는 8대 모두 moveSession → 차끼리 충돌(contact.js) → 8대 모두 settleSession 순서로 부른다.
// 차가 움직였으면 true (잠금·복구 명령으로 끝났으면 false).
export function moveSession(session, frame, params = session.params, observation = null, tireRow = null) {
  const { track, car } = session;
  session.pending = null;
  session.wallHit = null; // 파손 시험판용 관측(이번 계산의 벽 법선 속도). 물리에는 쓰지 않는다
  session.tick += 1;
  session.time = session.tick * DT;
  session.lastSeq = frame.seq ?? session.lastSeq;

  let drive;
  if (frame.kind === 'hold') {
    drive = session.held;
  } else {
    drive = { steer: frame.steer, throttle: frame.throttle, brake: frame.brake };
    session.held = drive;
    // 잠금 중 복구 요청은 실행하지 않고 버린다 (일회성 명령이라 출발 뒤에도 실행되지 않는다)
    if (frame.recover && !session.locked) { recover(session); return false; }
  }
  // 출발 전 잠금: 누르고 있는 값은 held 에 남겨 두고(신호가 꺼지는 순간부터 적용 — 제안) 차는 그대로 둔다
  if (session.locked) return false;

  stepCar(car, drive, params, session.surface, DT, observation, tireRow);
  if (tireRow && tireRow.forwardMotion) {
    const i = session.index;
    // Motion integrated before wall/contact pushes, not a difference of positions
    // across a relocation. Driving while in contact still consumes this distance.
    recordTireTravel(tireRow, (car.vx*track.tx[i] + car.vy*track.ty[i])*DT,
      tireRow.lateralAccel, tireRow.brakeAccel, session.params);
  }

  // 위치 → 중심선 투영
  const sPrev = session.s;
  let p = project(track, car.x, car.y, session.index);

  // 벽: 잔디 바깥 경계. 차 폭 절반만큼 안쪽에서 막는다.
  const limit = wallLimitOf(track, p);
  if (Math.abs(p.lateral) > limit) {
    const side = Math.sign(p.lateral);
    const push = Math.abs(p.lateral) - limit;
    const i = p.index;
    const nx = -track.ty[i] * side, ny = track.tx[i] * side; // 바깥쪽 법선
    car.x -= nx * push;
    car.y -= ny * push;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      session.wallHit = { vn, nx, ny, tick: session.tick };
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
  // touched: 이번 계산에서 차끼리 충돌로 위치가 바뀌었는가 (contact.js 가 켠다)
  // sMove: 차 물리·벽까지 끝낸 '실제 주행' 위치. 이 뒤 충돌 보정으로 옮겨진 양과 구분한다
  session.pending = { sPrev, sMove: p.s, p, touched: false };
  return true;
}

// 보정 앞섬(pushAhead)이 있거나 이번 계산에 앞으로 밀린 차의 진행 판정 (Codex v0.2.37 P1·v0.2.38 P2).
//   진행 기준 위치 = 실제 위치 − pushAhead. 진행 거리는 진행 기준 위치의 이동이다(순위 validProgress 가 이 값을 쓴다).
//   체크포인트·랩·완주는 둘 중 하나일 때만 얻는다:
//     (가) 이번 계산의 실제 이동 구간이 선을 넘음 → 실제 위치로 판정·보간(과거 충돌이 정상 통과 순서를 바꾸지 않음).
//         실제 이동 = min(차 물리 이동(시작 → sMove), 시작 → 최종 위치). 앞으로 밀린 보정은 빼고(보정만으로 통과 금지),
//         뒤로 밀려 최종 위치가 선 앞이면 통과가 아니다(Codex v0.2.39 P1). 그래서 pushAhead 가 있든 없든
//         보정 앞섬 없는 차의 '시작 → 최종 위치' 판정(settleSession)과 같은 결과다.
//     (나) 보정으로 선 너머에 놓여 있던 차의 진행 기준 위치가 이번 계산에 선을 넘음 → 보정 거리만큼 더 달려야 통과(누락 없음).
//         진행 기준 위치는 실제 위치 이하라서, 뒤로 밀려 실제 위치가 선 앞이면 넘지 않는다.
//   보정만으로는 어느 쪽도 일어나지 않는다. 선을 넘으면 남은 pushAhead 를 해제(그 뒤 진행 = 실제 위치),
//   평소에는 실제 앞 방향 주행의 PUSH.release 비율만큼 갚는다(선 너머에 놓여 있는 동안은 갚지 않음 → 갚기로 선을 넘지 않는다).
function settleWithPush(session, sPrev, sMove, sNow, a0, corr, countLap) {
  const { track } = session;
  const cpS = track.checkpoints[session.nextCp];
  const phys = deltaS(track, sPrev, sMove);       // 차 물리 이동
  const real = Math.min(phys, phys + corr);       // 실제 이동 (앞 보정 제외, 뒤로 밀리면 최종 위치까지)
  const ref0 = a0 ? wrapS(track, sPrev - a0) : sPrev;
  const byMove = deltaS(track, sPrev, cpS);
  const byRef = deltaS(track, ref0, cpS);
  const carried = a0 > 0 && byMove <= 0 && byRef > 0;
  // 선을 넘지 않을 때의 보정 앞섬 (선 너머에 놓여 있는 동안은 갚지 않는다)
  const keep = Math.max(0, (carried ? a0 : Math.max(0, a0 - PUSH.release * Math.max(0, phys))) + corr);
  let frac = -1;
  if (real > 0 && byMove > 0 && byMove <= real) frac = byMove / real;
  else if (carried) {
    const refMove = deltaS(track, ref0, keep ? wrapS(track, sNow - keep) : sNow); // 진행 기준 위치의 이동
    if (refMove > 0 && byRef <= refMove) frac = byRef / refMove;
  }
  const a = frac >= 0 ? Math.max(0, corr) : keep;
  const ref1 = a ? wrapS(track, sNow - a) : sNow;
  session.pushAhead = a;
  session.dist += deltaS(track, ref0, ref1);
  if (frac >= 0) markCross(session, frac, session.dist - deltaS(track, cpS, ref1), countLap);
}

// 한 번 계산의 뒷부분: 최종 위치로 진행 거리·체크포인트·랩·막힘 복구를 정한다.
// 진행은 계산마다 한 구간으로 한 번만 판정한다 → 한 계산 안에서 같은 체크포인트를 두 번 얻지 않는다.
// 충돌 위치 보정으로 앞으로 밀린 거리는 진행·체크포인트·완주에 넣지 않는다(settleWithPush).
export function settleSession(session, countLap = true) {
  const pend = session.pending;
  if (!pend) return session;
  session.pending = null;
  const { track, car } = session;
  let p = pend.p;
  if (pend.touched) {
    // 충돌 보정으로 옮겨졌으면 최종 위치로 다시 투영하고 벽 안인지 한 번 더 확인 (위치만)
    p = project(track, car.x, car.y, p.index);
    const limit = wallLimitOf(track, p);
    if (Math.abs(p.lateral) > limit) {
      const side = Math.sign(p.lateral);
      const push = Math.abs(p.lateral) - limit;
      car.x += track.ty[p.index] * side * push;
      car.y -= track.tx[p.index] * side * push;
      session.wallContact = 0;
      p = project(track, car.x, car.y, p.index);
    }
  }
  const sPrev = pend.sPrev;
  const a0 = session.pushAhead;
  const corr = pend.touched ? deltaS(track, pend.sMove, p.s) : 0; // 충돌 보정량(코스 방향, 앞 +)
  session.index = p.index;
  session.s = p.s;
  session.lateral = p.lateral;
  session.halfWidth = p.halfWidth;
  session.surface = surfaceOf(p.lateral, p.halfWidth);
  if (!a0 && !(corr > 0)) {
    // 보정 앞섬 없음: '시작 위치 → 최종 위치' 한 구간 (접촉 없는 차는 2-3a 이전과 같은 계산, 뒤로 밀린 보정은 그대로 진행에서 빠진다)
    const ds = deltaS(track, sPrev, p.s);
    session.dist += ds;
    crossCheckpoints(session, sPrev, ds, countLap);
  } else {
    settleWithPush(session, sPrev, pend.sMove, p.s, a0, corr, countLap);
  }

  // 막힘 자동 복구 (제안): 잔디 위이거나 0.5초 안에 벽에 닿았고, 거의 멈춘 채 3초
  const blocked = session.surface === 'grass' || session.wallContact < 0.5;
  if (blocked && speedOf(car) < RECOVERY.stuckSpeed) session.stuck += DT;
  else session.stuck = 0;
  if (session.stuck >= RECOVERY.stuckTime) recover(session);
  return session;
}

// frame: makeInputFrame 결과 (kind 'set': steer, throttle, brake, recover)
//        또는 makeHoldFrame 결과 (kind 'hold': 이전 운전 입력 유지, 일회성 명령은 없음)
// 단독 주행: 앞부분과 뒷부분을 바로 이어 부른다 (차끼리 충돌 없음, 2-3a 이전과 같은 계산 순서)
export function stepSession(session, frame) {
  if (moveSession(session, frame)) settleSession(session);
  return session;
}

export function sessionView(session) {
  const { car } = session;
  return {
    x: car.x, y: car.y, heading: car.heading,
    speed: speedOf(car), forward: forwardSpeed(car), steer: car.steer, yaw: car.yaw || 0,
    surface: session.surface, lap: session.lap, started: session.started,
    lapTime: session.started ? session.time - session.lapStart : 0,
    lastLap: session.lastLap, bestLap: session.bestLap,
    s: session.s, lateral: session.lateral, nextCp: session.nextCp, lastCp: session.lastCp,
    recoveries: session.recoveries, tick: session.tick, time: session.time, dist: session.dist,
    progress: wrapS(session.track, session.s) / session.track.length,
    tuning: session.tuning,
  };
}
