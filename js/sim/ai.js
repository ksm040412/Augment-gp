// 2-2a 기본 AI 운전자 (PRD 2쪽 '경쟁 차량', 11쪽 '운전자 유형만 사람·AI·자동주행으로 교체').
// AI는 차를 직접 움직이지 않는다. 사람과 같은 입력 프레임(조향 −1~1, 가속·제동 0~1)만 내고,
// 차는 플레이어와 같은 물리(car.js·session.js)로 움직인다. 물리·차 수치를 따로 갖지 않는다.
//
// 판단에 쓰는 것: 코스 자료(중심선·곡률)와 자기 차 상태(sessionView), 그리고 2-3a부터 경기 계산이 넘겨 주는
//   '같은 방향 바로 앞차' 요약(lead: 빈 거리·속도, contact.js carAhead) 하나뿐이다.
//   그 밖의 다른 차 정보, 플레이어 입력, 미래 정보, 난수는 쓰지 않는다 → 같은 상태면 같은 입력 (재현·저장에 유리).
// 팀별 속도 계수(2-2b, teams.js)는 목표 속도에만 곱한다(pace). 차 물리 수치는 바꾸지 않는다.
// 2-3a 최소 앞차 감속: 바로 앞차와 부딪히지 않도록 목표 속도만 낮춘다(조향·라인은 그대로).
// 지금 없는 것(뒤 단계): 비키기·추월·방어·라인 바꾸기·빈 공간 찾기(2-3b), 증강 선택(3단계).
// DOM·Math.random·실제 시간을 쓰지 않는다.
import { makeInputFrame } from './input-frame.js';
import { poseAt } from './track.js';
import { DEFAULT_CAR } from './params.js';

// 기본 AI 운전 설정 (모두 제안값. 하버 링에서 검사용 자동 운전과 비슷한 랩 시간이 나오도록 정함)
export const AI_BASIC = Object.freeze({
  lookBase: 8,          // 조향 목표점: 진행 거리 앞 8m + 속도(m/s) × 0.35
  lookPerSpeed: 0.35,
  cornerMargin: 0.85,   // 코너 속도: 차 그립의 85%로 낼 수 있는 속도
  brakeMargin: 0.85,    // 제동 계획: 차 제동력의 85%로 계산
  horizonExtra: 40,     // 앞을 살필 거리 = 지금 속도의 제동 거리 + 40m
  scanStep: 4,          // 앞을 살피는 간격(m)
  brakeBand: 1,         // 목표 속도보다 1m/s 넘게 빠르면 제동
  // 방향 돌리기 (Codex v0.2.31 검토 P2): 조향 목표점이 차 뒤쪽(방향 차이 90° 넘음)이면
  // 고속 역주행을 이어가지 않고 이 속도(m/s, 약 29km/h)까지 줄인 뒤 끝까지 꺾어 정방향으로 돌아선다
  turnAngle: Math.PI / 2,
  turnSpeed: 8,
  // 거의 정반대(160° 넘음)일 때는 sin(차이)가 0에 가까워 방향을 정하기 어렵다 → 코스 폭이 더 넓은 쪽으로 돈다
  reverseAngle: Math.PI - 0.35,
  // 2-3a 최소 앞차 감속 (제안): 앞차와 빈 거리 3m 를 남기고 서도록, 앞차 속도 + 제동 계획(brakeMargin)으로 목표 속도 상한을 둔다
  followSpace: 3,
  // 2-3a-2 충돌 스핀 (제안): 충돌 회전 각속도(v.yaw)가 이보다 크면 가속을 떼고 조향 목표점을 따라 방향을 되찾는다.
  //   조향 목표점 추종은 차가 돌아간 반대쪽으로 꺾게 되므로 그대로 카운터 스티어가 된다(사람과 같은 물리, 전용 보정·면역 없음)
  spinYaw: 0.5,
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// 진행 거리 sAt 의 중심선 점으로 가는 원호를 따르는 조향량과 방향 차이 (순수)
function pursuit(track, P, v, u, sAt) {
  const look = poseAt(track, sAt);
  const dx = look.x - v.x, dy = look.y - v.y;
  const d = Math.hypot(dx, dy);
  const alpha = wrapAngle(Math.atan2(dy, dx) - v.heading);
  // 목표점으로 가는 원호의 곡률 → 필요한 회전 속도 → 조향량 (물리의 회전 한계로 나눔)
  const yawLimit = u < 0.05 ? 0 : Math.min(P.maxYaw * P.steerSensitivity, u / P.minRadius, (P.yawGripMargin * P.grip) / u);
  const steer = yawLimit < 0.2 || d < 1e-6
    ? clamp(2 * alpha, -1, 1)                                     // 거의 멈춤: 방향 차이만큼
    : clamp(((2 * Math.sin(alpha)) / d) * u / yawLimit, -1, 1);
  return { steer, alpha };
}

// 이번 계산에 낼 조작값 { steer, throttle, brake } (순수 함수).
//   track: buildTrack 결과, P: 차 수치(경기와 같은 carParams), v: sessionView 결과,
//   pace: 속도 계수(2-2b, 기본 1 = 기본 차 성능). 경기 내내 같은 값이다(순위를 보지 않는다).
//   lead: 같은 방향 바로 앞차 { space, speed } 또는 null (2-3a, 경기 계산이 넘긴다. 없으면 2-2b 와 같은 결과)
export function aiDecide(track, P, v, cfg = AI_BASIC, pace = 1, lead = null) {
  const u = Math.max(0, v.forward); // 앞 방향 속도
  const ahead = cfg.lookBase + cfg.lookPerSpeed * u;
  // 1) 조향: 앞쪽 중심선 위 목표점(앞 8m + 속도 × 0.35)
  const { steer, alpha } = pursuit(track, P, v, u, v.s + ahead);
  // 0-1) 2-3a-2 스핀 중: 가속을 떼고 목표점 쪽으로 꺾어 자세를 되찾는다 (크게 돌아 목표점이 뒤쪽이면 아래 방향 돌리기와 같다)
  if (Math.abs(v.yaw || 0) > cfg.spinYaw && Math.abs(alpha) <= cfg.turnAngle) return { steer, throttle: 0, brake: 0 };
  // 0) 목표점이 차 뒤쪽(코스 반대 방향): 방향 돌리기 (Codex v0.2.31 P2, 정상 주행에서는 들어오지 않는다)
  if (Math.abs(alpha) > cfg.turnAngle) {
    // 빠르면: 지금 달리는 쪽(코스 뒤쪽) 중심선을 따라가며 제동한다 → 감속하는 동안 코스 밖·벽으로 가지 않는다
    if (u > cfg.turnSpeed + cfg.brakeBand) return { steer: pursuit(track, P, v, u, v.s - ahead).steer, throttle: 0, brake: 1 };
    // 느려지면 끝까지 꺾어 돈다. 거의 정반대면 sin(차이) ≈ 0 이라 방향이 흔들리므로 코스 폭이 더 넓은 쪽으로 돈다:
    // 조향 + 는 방향각을 키운다 → 역방향 차는 옆 거리(lateral)가 줄어드는 쪽으로 간다. 그래서 lateral ≥ 0 이면 +.
    const dir = Math.abs(alpha) > cfg.reverseAngle ? (v.lateral >= 0 ? 1 : -1) : Math.sign(alpha);
    return { steer: dir, throttle: u < cfg.turnSpeed ? 1 : 0, brake: 0 };
  }
  // 2) 속도: 앞으로 만날 굽은 곳에서 낼 수 있는 속도와 제동 거리로 지금 낼 목표 속도를 정한다
  const aLat = P.grip * cfg.cornerMargin;
  const brake = P.brakeDecel * cfg.brakeMargin;
  const horizon = (u * u) / (2 * brake) + cfg.horizonExtra;
  // 속도 계수(2-2b): 목표 속도(직선 최고·코너 속도)에 곱한다. 제동력·그립·엔진은 차 물리 그대로라 실제 속도는 물리 한계를 넘지 않는다
  let target = P.vmax * pace;
  for (let dist = 0; dist <= horizon; dist += cfg.scanStep) {
    const k = Math.abs(track.curvature[poseAt(track, v.s + dist).index]);
    if (k < 1e-4) continue;
    const vCorner = Math.sqrt(aLat / k) * pace;
    target = Math.min(target, Math.sqrt(vCorner * vCorner + 2 * brake * dist));
  }
  // 3) 2-3a 최소 앞차 감속: 앞차 뒤 followSpace 에서 앞차 속도로 맞출 수 있는 속도를 넘지 않는다 (팀 계수와 상관없이 같은 규칙)
  if (lead) {
    const room = lead.space - cfg.followSpace;
    target = Math.min(target, room > 0 ? Math.sqrt(lead.speed * lead.speed + 2 * brake * room) : Math.max(0, lead.speed - cfg.brakeBand));
  }
  if (u > target + cfg.brakeBand) return { steer, throttle: 0, brake: 1 };
  if (u < target) return { steer, throttle: 1, brake: 0 };
  return { steer, throttle: 0, brake: 0 };
}

// AI 운전자 (drivers.js 와 같은 모양: peek / commit / next / release)
//   peek: 경기가 넘겨 준 자기 차 상태(view.state)로 이번 조작을 정한다. 운전자 안에 쌓는 판단 기억은 없다(입력 순번만).
export function createAiDriver(carId, track, { carParams = DEFAULT_CAR, cfg = AI_BASIC, pace = 1 } = {}) {
  if (!(Number.isFinite(pace) && pace > 0.5 && pace < 1.5)) throw new Error(`AI 속도 계수 오류: ${pace}`);
  let seq = 0;
  const driver = {
    type: 'ai',
    carId,
    pace,
    peek({ tick, state, lead = null }) {
      return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, carParams, state, cfg, pace, lead) });
    },
    commit() { seq += 1; },
    release() {},
  };
  driver.next = (view) => { const f = driver.peek(view); driver.commit(); return f; };
  return driver;
}
