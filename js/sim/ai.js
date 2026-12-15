// 2-2a 기본 AI 운전자 (PRD 2쪽 '경쟁 차량', 11쪽 '운전자 유형만 사람·AI·자동주행으로 교체').
// AI는 차를 직접 움직이지 않는다. 사람과 같은 입력 프레임(조향 −1~1, 가속·제동 0~1)만 내고,
// 차는 플레이어와 같은 물리(car.js·session.js)로 움직인다. 물리·차 수치를 따로 갖지 않는다.
//
// 판단에 쓰는 것: 코스 자료(중심선·곡률)와 자기 차 상태(sessionView)뿐이다.
//   다른 차, 플레이어 입력, 미래 정보, 난수는 쓰지 않는다 → 같은 상태면 같은 입력 (재현·저장에 유리).
// 지금 없는 것(뒤 단계): 팀별 속도 계수(2-2b), 다른 차를 보고 비키기·추월·막히면 감속(2-3b), 증강 선택(3단계).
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
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// 이번 계산에 낼 조작값 { steer, throttle, brake } (순수 함수).
//   track: buildTrack 결과, P: 차 수치(경기와 같은 carParams), v: sessionView 결과
export function aiDecide(track, P, v, cfg = AI_BASIC) {
  const u = Math.max(0, v.forward); // 앞 방향 속도
  // 1) 조향: 앞쪽 중심선 위 목표점으로 가는 원호의 곡률 → 필요한 회전 속도 → 조향량 (물리의 회전 한계로 나눔)
  const look = poseAt(track, v.s + cfg.lookBase + cfg.lookPerSpeed * u);
  const dx = look.x - v.x, dy = look.y - v.y;
  const d = Math.hypot(dx, dy);
  const alpha = wrapAngle(Math.atan2(dy, dx) - v.heading);
  let steer;
  const yawLimit = u < 0.05 ? 0 : Math.min(P.maxYaw * P.steerSensitivity, u / P.minRadius, (P.yawGripMargin * P.grip) / u);
  if (yawLimit < 0.2 || d < 1e-6) steer = clamp(2 * alpha, -1, 1);          // 거의 멈춤: 방향 차이만큼
  else steer = clamp(((2 * Math.sin(alpha)) / d) * u / yawLimit, -1, 1);
  // 2) 속도: 앞으로 만날 굽은 곳에서 낼 수 있는 속도와 제동 거리로 지금 낼 목표 속도를 정한다
  const aLat = P.grip * cfg.cornerMargin;
  const brake = P.brakeDecel * cfg.brakeMargin;
  const horizon = (u * u) / (2 * brake) + cfg.horizonExtra;
  let target = P.vmax;
  for (let dist = 0; dist <= horizon; dist += cfg.scanStep) {
    const k = Math.abs(track.curvature[poseAt(track, v.s + dist).index]);
    if (k < 1e-4) continue;
    const vCorner = Math.sqrt(aLat / k);
    target = Math.min(target, Math.sqrt(vCorner * vCorner + 2 * brake * dist));
  }
  if (u > target + cfg.brakeBand) return { steer, throttle: 0, brake: 1 };
  if (u < target) return { steer, throttle: 1, brake: 0 };
  return { steer, throttle: 0, brake: 0 };
}

// AI 운전자 (drivers.js 와 같은 모양: peek / commit / next / release)
//   peek: 경기가 넘겨 준 자기 차 상태(view.state)로 이번 조작을 정한다. 운전자 안에 쌓는 판단 기억은 없다(입력 순번만).
export function createAiDriver(carId, track, { carParams = DEFAULT_CAR, cfg = AI_BASIC } = {}) {
  let seq = 0;
  const driver = {
    type: 'ai',
    carId,
    peek({ tick, state }) {
      return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, carParams, state, cfg) });
    },
    commit() { seq += 1; },
    release() {},
  };
  driver.next = (view) => { const f = driver.peek(view); driver.commit(); return f; };
  return driver;
}
