// 2-2a 기본 AI 운전자 (PRD 2쪽 '경쟁 차량', 11쪽 '운전자 유형만 사람·AI·자동주행으로 교체').
// AI는 차를 직접 움직이지 않는다. 사람과 같은 입력 프레임(조향 −1~1, 가속·제동 0~1)만 내고,
// 차는 플레이어와 같은 물리(car.js·session.js)로 움직인다. 물리·차 수치를 따로 갖지 않는다.
//
// 판단에 쓰는 것: 코스 자료(중심선·곡률)와 자기 차 상태(sessionView), 그리고 2-3a부터 경기 계산이 넘겨 주는
//   '같은 방향 바로 앞차' 요약(lead: 빈 거리·속도, contact.js carAhead), 2-3b-1부터 주변 차 요약(traffic)뿐이다.
//   그 밖의 다른 차 정보(순위·간격·원본 상태), 플레이어 입력, 미래 정보, 난수는 쓰지 않는다 → 같은 상태면 같은 입력 (재현·저장에 유리).
// 팀별 속도 계수(2-2b, teams.js)는 목표 속도에만 곱한다(pace). 차 물리 수치는 바꾸지 않는다.
// 2-3a 최소 앞차 감속: 바로 앞차와 부딪히지 않도록 목표 속도만 낮춘다.
// 2-3b-1 라인 변경·빈 공간 추월: 경기 계산이 넘기는 주변 차 요약(traffic, contact.js nearbyTraffic)으로
//   느린 앞차 옆의 빈 줄을 찾아 목표 라인(중심선에서 옆 거리)을 천천히 옮겨 지나가고, 지나간 뒤 길이 비면 기본 라인으로 돌아온다.
//   빈 줄이 없으면 옮기지 않고 따라간다(앞차 감속). 판단 기억(추월 상태)은 운전자 안에 두고 commit 때만 바꾼다(peek 는 순수).
//   순위·간격·플레이어 입력·난수는 보지 않는다. 같은 상태·같은 주변 차면 같은 입력.
// 지금 없는 것(뒤 단계): 방어·코너 레이싱 라인(2-3b-2), 추월 기록·통합 검증(2-3b-3), 증강 선택(3단계).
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
  // 2-3b-1 벽 탈출 (제안): 거의 멈췄고(앞 방향 속도 1m/s 미만) 벽까지 3m 안이며 차 앞이 벽 쪽(코스 방향과 각도 sin > 0.2)이면
  //   제동을 계속 눌러 후진하며(차 물리: 멈춘 뒤 0.5초) 앞이 안쪽을 향하도록 꺾는다. 스핀 뒤 벽을 보고 멈춰 앞으로도 돌지도 못하는 경우용.
  //   평소 주행(달리는 중·도로 안)에서는 들어오지 않는다
  wallSpeed: 1,
  wallRoom: 3,
  wallFacing: 0.2,
});

// 2-3b-1 추월·라인 변경 설정 (모두 제안값). 길이 m, 속도 m/s, 시간 s
export const AI_PASS = Object.freeze({
  scan: 40,          // 같은 줄 앞차와 빈 거리 40m 안일 때만 추월을 생각한다
  want: 1.0,         // 앞차 때문에 막힘 = 앞차 속도가 '앞차 자리에서 내가 낼 목표 속도'보다 1m/s 넘게 낮고(코너 앞 감속은 느린 차가 아님),
                     //   앞차 감속 상한 때문에 가속을 떼야 하거나(지금 속도 ≥ 상한) 앞차에 다가가는 중(close 넘게 빠름).
                     //   같은 빠르기 차끼리는 직선에서 거리가 줄지 않아 서로 추월하지 않는다
  close: 0.3,        // 앞차보다 0.3m/s 넘게 빠르면 다가가는 중
  minSpeed: 30,      // 30m/s(108km/h) 밑에서는 막힘을 세지 않는다 (출발 직후·느린 코너 혼잡 속 추월 금지)
  press: 0.5,        // 막힌 계산이 0.5초어치 쌓여야 추월을 시작한다 (막힌 계산 +1, 아닌 계산 −1, 앞차가 바뀌면 0)
                     // 줄지어 달리면(앞차 앞 같은 줄 scan 안에 또 차) 줄 맨 앞 차도 '그 자리에서 내 목표 속도'보다 want 넘게 느려야 한다
                     //   (앞차가 자기 앞차 때문에 감속하는 것은 느린 차가 아니다 → 같은 빠르기 줄에서 연쇄 추월 없음)
  offset: 3.0,       // 추월 라인 = 앞차 옆 거리 ± 3m (차 폭 1.95m + 옆 여유 약 1m)
  edge: 1.3,         // 목표 라인은 도로 가장자리(아스팔트)에서 1.3m 안쪽 (차 폭 절반 + 0.3m)
  laneWidth: 2.5,    // 옆 거리 차가 이 안이면 같은 줄
  clearBack: 8,      // 옮길 줄이 비었는지: 내 뒤 8m ~ 앞차 앞 12m 에 그 줄 차가 없어야 한다
  clearFront: 12,
  sideLen: 5.6,      // 앞뒤 중심 거리 5.6m 안 = 나란히(옆) 있는 차
  sideRoom: 2.3,     // 나란한 차 쪽으로 목표 라인을 옆 거리 2.3m 안까지 옮기지 않는다 (밀어내기 금지)
  sideSlack: 0.15,   // 이미 2.3m 에 가까우면(0.15m 안) 더 가까이 가지만 않고, 그보다 깊이 들어와 있을 때만 비킨다 (경계에서 작게 흔들지 않음)
  yieldRate: 5,      // 비킬 때 목표 라인을 옮기는 빠르기(m/s)
  cornerRoom: 0.7,   // 지금 자리가 반지름 100m 미만 코너면 나란한 차와 옆 거리를 0.7m 더 둔다 (코너에서는 라인을 덜 정확히 따라감)
  abortAhead: 2,     // 추월 중 코너·제동 구간이 다가오는데 앞차 중심이 아직 내 중심보다 2m 넘게 앞이면 추월을 접고 앞차 뒤로 들어간다
  rate: 2.5,         // 목표 라인을 옮기는 빠르기(m/s): 3m 옮기는 데 1.2초
  deadband: 0.3,     // 목표가 지금 라인과 0.3m 안이면 옮기지 않는다 (앞차의 작은 좌우 움직임을 따라 흔들지 않음. 기본 라인 0 으로는 끝까지 감)
  hold: 1.5,         // 라인을 한쪽으로 옮기기 시작한 뒤 1.5초 안에는 반대쪽으로 옮기지 않는다 (좌우 흔들기 방지)
  done: 7,           // 앞차 중심이 내 뒤 7m 가 되면 추월 끝
  backDelay: 1.0,    // 추월이 끝나고 1초 뒤부터 기본 라인으로 돌아간다 (지나간 차 앞으로 바로 끼어들지 않음)
  backClear: 8,      // 돌아갈 길에 앞뒤 8m 안 차가 있으면 기다린다
  backAhead: 20,     // 돌아갈 줄 앞 빈 거리 20m + (내 속도 − 그 차 속도) × 2초 안에 차가 있으면 기다린다 (느린 차 바로 앞뒤로 끼어들지 않음)
  maxPass: 8,        // 8초 동안 지나가지 못하면 추월을 접고 따라간다
  startCurv: 1 / 150, // 지금 ~ 앞 (내 제동 거리 + 40m) 에 곡률이 이보다 큰 곳(반지름 150m 미만)이 있으면 새 추월을 시작하지 않는다
  startLook: 40,     //   (코너 안·제동 구간에서 시작하는 무리한 추월 금지. 줄지어 달리다 코너 앞에서 생기는 연쇄 감속도 추월로 착각하지 않음)
  passGain: 3,       // 추월 거리 어림에 쓰는 최소 다가가는 속도(m/s). 실제로는 앞차 상한이 풀려 더 빨리 다가간다
  passRunMax: 400,   // 추월 거리 어림 상한(m)
});

// 처음 추월 상태: 기본 라인(중심선, 옆 거리 0)
export const BASE_PLAN = Object.freeze({ mode: 'line', lane: 0, target: null, side: 0, dir: 0, dirTick: -1e9, modeTick: 0, held: null, press: 0, tuck: null });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// 진행 거리 sAt 의 중심선 점으로 가는 원호를 따르는 조향량과 방향 차이 (순수)
//   line: 목표점의 옆 거리(m, 진행 방향 왼쪽 법선 쪽 +, sessionView.lateral 과 같은 부호). 0 이면 중심선
function pursuit(track, P, v, u, sAt, line = 0) {
  const look = poseAt(track, sAt);
  if (line) { look.x -= track.ty[look.index] * line; look.y += track.tx[look.index] * line; }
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
//   line: 목표 라인 옆 거리(2-3b-1, 기본 0 = 중심선. 0 이면 2-3a 와 같은 계산)
export function aiDecide(track, P, v, cfg = AI_BASIC, pace = 1, lead = null, line = 0) {
  const u = Math.max(0, v.forward); // 앞 방향 속도
  const ahead = cfg.lookBase + cfg.lookPerSpeed * u;
  // 1) 조향: 앞쪽 목표 라인 위 목표점(앞 8m + 속도 × 0.35)
  const { steer, alpha } = pursuit(track, P, v, u, v.s + ahead, line);
  // 0-1) 2-3a-2 스핀 중: 가속을 떼고 목표점 쪽으로 꺾어 자세를 되찾는다 (크게 돌아 목표점이 뒤쪽이면 아래 방향 돌리기와 같다)
  if (Math.abs(v.yaw || 0) > cfg.spinYaw && Math.abs(alpha) <= cfg.turnAngle) return { steer, throttle: 0, brake: 0 };
  // 0-2) 벽 탈출: 멈춰서 벽을 보고 있으면 후진하며 앞을 안쪽으로 돌린다 (후진 중 조향 + 는 방향각을 줄인다 → 옆 거리 + 쪽 벽이면 +)
  if (v.forward < cfg.wallSpeed) {
    const pose = poseAt(track, v.s), side = v.lateral >= 0 ? 1 : -1;
    if (Math.abs(v.lateral) > pose.halfWidth + track.grass - cfg.wallRoom && Math.sin(wrapAngle(v.heading - pose.heading)) * side > cfg.wallFacing) return { steer: side, throttle: 0, brake: 1 };
  }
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
  const brake = P.brakeDecel * cfg.brakeMargin;
  let target = freeTarget(track, P, v, u, cfg, pace, line);
  // 3) 2-3a 최소 앞차 감속: 앞차 뒤 followSpace 에서 앞차 속도로 맞출 수 있는 속도를 넘지 않는다 (팀 계수와 상관없이 같은 규칙)
  if (lead) {
    const room = lead.space - cfg.followSpace;
    target = Math.min(target, room > 0 ? Math.sqrt(lead.speed * lead.speed + 2 * brake * room) : Math.max(0, lead.speed - cfg.brakeBand));
  }
  if (u > target + cfg.brakeBand) return { steer, throttle: 0, brake: 1 };
  if (u < target) return { steer, throttle: 1, brake: 0 };
  return { steer, throttle: 0, brake: 0 };
}

// 앞차를 생각하지 않고 낼 목표 속도 (순수). 목표 라인이 옆으로 비켜 있으면 그 라인의 굽은 정도(반지름 = 중심선 반지름 − 옆 거리)로 잰다
function freeTarget(track, P, v, u, cfg, pace, line = 0) {
  const aLat = P.grip * cfg.cornerMargin;
  const brake = P.brakeDecel * cfg.brakeMargin;
  const horizon = (u * u) / (2 * brake) + cfg.horizonExtra;
  // 속도 계수(2-2b): 목표 속도(직선 최고·코너 속도)에 곱한다. 제동력·그립·엔진은 차 물리 그대로라 실제 속도는 물리 한계를 넘지 않는다
  let target = P.vmax * pace;
  for (let dist = 0; dist <= horizon; dist += cfg.scanStep) {
    let kk = track.curvature[poseAt(track, v.s + dist).index];
    if (line) kk /= Math.max(0.2, 1 - kk * line);
    const k = Math.abs(kk);
    if (k < 1e-4) continue;
    const vCorner = Math.sqrt(aLat / k) * pace;
    target = Math.min(target, Math.sqrt(vCorner * vCorner + 2 * brake * dist));
  }
  return target;
}

// 진행 거리 s 에서 앞 to(m)까지 가장 좁은 도로 반폭 (목표 라인 한계용)
function narrowest(track, s, to) {
  let hw = Infinity;
  for (let d = 0; d <= to; d += 4) hw = Math.min(hw, poseAt(track, s + d).halfWidth);
  return hw;
}
// 지금 ~ 앞 look(m) 의 가장 큰 곡률 절댓값과, 앞 150m 굽은 쪽(+1 = 옆 거리 + 쪽이 안쪽, −1, 0)
function curveAhead(track, s, look) {
  let kMax = 0, sum = 0;
  for (let d = 0; d <= Math.max(150, look); d += 4) {
    const k = track.curvature[poseAt(track, s + d).index];
    if (d <= look) kMax = Math.max(kMax, Math.abs(k));
    if (d <= 150) sum += k;
  }
  return { kMax, inside: sum > 1e-3 ? 1 : sum < -1e-3 ? -1 : 0 };
}

// 목표 라인 쪽 앞차 (순수): 같은 방향으로 앞에 있고 옆 거리가 지금 위치 ~ 목표 라인 사이(± laneWidth)인 가장 가까운 차.
//   경기가 넘긴 lead(지금 줄 앞차)와 둘 중 감속 상한이 더 낮은 쪽을 쓴다 → 라인을 옮기는 중·옮긴 뒤에도 앞차를 들이받지 않는다
export function laneLead(v, traffic, lane, lead, P, cfg = AI_BASIC, pc = AI_PASS) {
  if (!traffic) return lead;
  let best = null;
  const lo = Math.min(v.lateral, lane) - pc.laneWidth, hi = Math.max(v.lateral, lane) + pc.laneWidth;
  for (const c of traffic) {
    if (!c.aligned || c.space <= 0 || c.lateral <= lo || c.lateral >= hi) continue;
    if (!best || c.ds < best.ds) best = c;
  }
  if (!best) return lead;
  if (!lead) return { id: best.id, space: best.space, speed: Math.max(0, best.speed) };
  const brake = P.brakeDecel * cfg.brakeMargin;
  const cap = (l) => { const room = l.space - cfg.followSpace; return room > 0 ? Math.sqrt(l.speed * l.speed + 2 * brake * room) : l.speed - cfg.brakeBand; };
  const mine = { id: best.id, space: best.space, speed: Math.max(0, best.speed) };
  return cap(mine) < cap(lead) ? mine : lead;
}

// 2-3b-1 추월 계획 한 걸음 (순수): 이번 계산의 목표 라인과 다음 추월 상태를 정한다.
//   P: 차 수치, v: 자기 차 상태, traffic: 주변 차 요약(없으면 null → 기본 라인 그대로), lead: 같은 줄 바로 앞차(2-3a 와 같은 값),
//   plan: 지금 상태, tick: 계산 순번, pace: 내 속도 계수. 돌려주는 plan 은 commit 때 운전자가 저장한다.
export function planPass(track, P, v, traffic, lead, plan, tick, pace = 1, cfg = AI_BASIC, pc = AI_PASS) {
  if (!traffic) return plan;
  let { mode, lane, target, side, dir, dirTick, modeTick, held, press } = plan;
  let tuck = null;
  const steps = 60; // 계산 1초 = 60번 (params.DT 와 같음)
  const hw = narrowest(track, v.s, 60);
  const limit = Math.max(0, hw - pc.edge);
  const clampLane = (x) => Math.max(-limit, Math.min(limit, x));
  const find = (id) => traffic.find((c) => c.id === id) || null;
  // 그 줄이 비었는가: blk(앞차)를 빼고, 내 뒤 clearBack ~ 앞차 앞 clearFront 안에 그 줄(옆 거리 차 laneWidth 안) 차가 없고,
  // 옮겨 가는 길(내 옆 거리 ~ 그 줄) 옆에 나란한 차가 없어야 한다
  const laneFree = (x, blk) => traffic.every((c) => {
    if (blk && c.id === blk.id) return true;
    if (c.ds >= -pc.clearBack && c.ds <= (blk ? blk.ds : 0) + pc.clearFront && Math.abs(c.lateral - x) < pc.laneWidth) return false;
    const lo = Math.min(v.lateral, x) - pc.sideRoom, hi = Math.max(v.lateral, x) + pc.sideRoom;
    if (Math.abs(c.ds) < pc.sideLen && c.lateral > lo && c.lateral < hi && Math.abs(c.lateral - v.lateral) > 0.5) return false;
    return true;
  });
  const spinning = Math.abs(v.yaw || 0) > cfg.spinYaw;
  const u = Math.max(0, v.forward);
  // 옆 거리 a ~ b 사이(± sideRoom)를 지나가는 길 앞에 가까운 느린 차가 있는가 (돌아가기·라인 옮기기 전 확인)
  const aheadBlocked = (a, b) => traffic.some((c) => c.aligned && c.space > 0 &&
    c.space < pc.backAhead + Math.max(0, u - c.speed) * 2 &&
    c.lateral > Math.min(a, b) - pc.sideRoom && c.lateral < Math.max(a, b) + pc.sideRoom && Math.abs(c.lateral - v.lateral) > 0.5);
  const brakeLook = (u * u) / (2 * P.brakeDecel * cfg.brakeMargin) + pc.startLook;
  // 1) 추월 중: 앞차를 지나갔거나(중심 done m 뒤), 목록에서 사라졌거나(고스트·완주·멀어짐), 너무 오래 걸리면 끝.
  //    코너·제동 구간이 다가오는데 아직 앞서지 못했으면 접고 그 차 뒤로 들어간다(tuck: 그 차보다 느리게 → 뒤로 빠진 뒤 라인 복귀)
  if (mode === 'pass') {
    const t = find(target);
    if (!t || t.ds < -pc.done || tick - modeTick > pc.maxPass * steps) { mode = 'back'; modeTick = tick; target = null; }
    else if (t.ds > pc.abortAhead && curveAhead(track, v.s, brakeLook).kMax > pc.startCurv) { mode = 'back'; modeTick = tick; target = null; tuck = t.id; }
  }
  if (!tuck && plan.tuck) { const t = find(plan.tuck); if (t && Math.abs(t.ds) < pc.sideLen + 1 && Math.abs(t.lateral - v.lateral) < pc.offset + 1) tuck = t.id; } // 아직 나란하면 이어감(뒤로 빠지면 끝, 그 뒤는 앞차 따라가기)
  // 막힘 세기: 같은 줄 바로 앞차(lead, scan 안)가 내 목표 속도보다 want 넘게 느리면 그 차를 지켜본다(held).
  //   앞차 감속 상한(aiDecide 3)과 같은 식) 때문에 이번에 가속을 떼야 하거나 앞차에 다가가는 중이면 press +1, 아니면 −1(0 아래로 안 감). 지켜보는 차가 바뀌면 0
  let blk = lead && lead.space <= pc.scan && u >= pc.minSpeed ? find(lead.id) : null;
  const slow = (c) => c.speed < freeTarget(track, P, { s: v.s + c.ds }, Math.max(0, c.speed), cfg, pace, lane) - pc.want;
  if (blk && !slow(blk)) blk = null;
  if (blk) {
    // 줄 맨 앞 차 찾기: 같은 방향·같은 줄(옆 거리 차 laneWidth 안)에서 바로 앞 빈 거리 scan 안 차를 차례로 따라간다
    const len = blk.ds - blk.space;
    let head = blk;
    for (let n = 0; n < 8; n++) {
      let next = null;
      for (const c of traffic) if (c.aligned && c.ds > head.ds && c.ds - head.ds - len <= pc.scan && Math.abs(c.lateral - head.lateral) < pc.laneWidth && (!next || c.ds < next.ds)) next = c;
      if (!next) break;
      head = next;
    }
    if (head !== blk && !slow(head)) blk = null;
  }
  if (!blk) { held = null; press = 0; }
  else {
    const room = lead.space - cfg.followSpace, brake = P.brakeDecel * cfg.brakeMargin;
    const cap = room > 0 ? Math.sqrt(lead.speed * lead.speed + 2 * brake * room) : Math.max(0, lead.speed - cfg.brakeBand);
    if (blk.id !== held) { held = blk.id; press = 0; }
    press = u >= cap || u - blk.speed > pc.close ? press + 1 : Math.max(0, press - 1);
  }
  // 2) 추월 시작: 막힌 상태가 press 초 이어졌고, 직선·완만한 곳, 빈 줄이 있을 때만
  if (mode !== 'pass' && !spinning) {
    // 추월을 끝낼 직선이 남았는지: 앞차 앞 done m 까지 가는 동안 달릴 거리(지금 다가가는 속도, 최소 passGain) + 제동 거리
    const run = blk ? Math.min(pc.passRunMax, (u * (blk.ds + pc.done)) / Math.max(u - blk.speed, pc.passGain)) : 0;
    const bend = blk && press >= pc.press * steps ? curveAhead(track, v.s, brakeLook + run) : null;
    if (bend && bend.kMax <= pc.startCurv) {
      const { inside } = bend;
      let best = null;
      for (const sd of [1, -1]) {
        const x = blk.lateral + sd * pc.offset;
        if (Math.abs(x) > limit || !laneFree(x, blk)) continue;
        // 덜 옮기는 쪽, 같으면 다음 굽은 곳 안쪽(1m 가산), 그래도 같으면 + 쪽
        const score = Math.abs(x - v.lateral) - (sd === inside ? 1 : 0);
        if (!best || score < best.score) best = { sd, score };
      }
      if (best) { mode = 'pass'; target = blk.id; side = best.sd; modeTick = tick; }
    }
  }
  // 3) 이번 목표 라인(goal): 추월 중 = 앞차 옆 ± offset (그 줄이 막히면 지금 라인 유지),
  //    돌아가는 중 = 추월 끝 backDelay 뒤 기본 라인 0 (길이 막히면 기다림), 평소 = 0
  // 나란한 차와 둘 옆 거리: 직선 sideRoom, 반지름 100m 미만 코너는 cornerRoom 더
  const room = pc.sideRoom + (Math.abs(track.curvature[poseAt(track, v.s).index]) > 0.01 ? pc.cornerRoom : 0);
  let goal = 0;
  if (mode === 'pass') {
    const t = find(target);
    goal = clampLane(t.lateral + side * pc.offset);
    if (!laneFree(goal, t)) goal = lane;
  } else if (mode === 'back') {
    const blocked = tick - modeTick < pc.backDelay * steps || traffic.some((c) => Math.abs(c.ds) < pc.backClear &&
      c.lateral > Math.min(lane, 0) - room - pc.sideSlack && c.lateral < Math.max(lane, 0) + room + pc.sideSlack && Math.abs(c.lateral - v.lateral) > 0.5) ||
      aheadBlocked(lane, 0);
    goal = blocked ? clampLane(lane) : 0;
  }
  // 3-1) 나란한 차 존중: 앞뒤 sideLen 안 차와 옆 거리 sideRoom 을 지키도록 목표 라인을 내 쪽으로 비킨다(서로 같은 규칙 → 조여 들어가지 않음).
  //      양쪽에 차가 있어 지킬 수 없으면 지금 라인을 유지한다. 비키는 움직임은 좌우 흔들기 제한(hold)보다 먼저다
  let lo = -limit, hi = limit, squeeze = null;
  for (const c of traffic) {
    if (Math.abs(c.ds) >= pc.sideLen) continue;
    if (v.lateral >= c.lateral) lo = Math.max(lo, c.lateral + room);
    else hi = Math.min(hi, c.lateral - room);
    if (c.ds > 0 && (!squeeze || c.ds > squeeze.ds)) squeeze = c;
  }
  let yieldNow = false;
  // 공간이 모자라면(양쪽 차·도로 끝) 라인은 그대로 두고, 나보다 앞선 나란한 차가 있으면 그 차 뒤로 빠진다
  if (lo > hi) { goal = lane; if (squeeze && !tuck) tuck = squeeze.id; }
  else if (lane >= lo - pc.sideSlack && lane <= hi + pc.sideSlack) goal = Math.max(Math.min(lane, lo), Math.min(Math.max(lane, hi), goal)); // 더 가까이만 안 감
  else { const g = Math.max(lo, Math.min(hi, goal)); yieldNow = Math.abs(g - lane) > 1e-9; goal = g; }
  // 4) 목표 라인을 rate 빠르기로 옮긴다. 시작한 방향과 반대로는 hold 초 뒤에만(좌우 흔들기 방지),
  //    나란한 차 쪽으로 sideRoom 안까지는 옮기지 않는다(밀어내기 금지). 멈추는 것은 언제나 된다
  const d = goal - lane, max = (yieldNow ? pc.yieldRate : pc.rate) / steps;
  if (Math.abs(d) < pc.deadband && !(goal === 0 && mode === 'back') && !yieldNow) goal = lane;
  const dd = goal - lane;
  let step = dd > max ? max : dd < -max ? -max : dd;
  const ndir = step > 0 ? 1 : step < 0 ? -1 : 0;
  if (ndir && dir && ndir !== dir && tick - dirTick < pc.hold * steps && !yieldNow) step = 0;
  if (step && traffic.some((c) => Math.abs(c.ds) < pc.sideLen && (c.lateral - v.lateral) * ndir > 0 && Math.abs(c.lateral - (lane + step)) < room)) step = 0;
  if (step) { if (ndir !== dir) dirTick = tick; dir = ndir; lane += step; }
  if (lane > limit || lane < -limit) lane = clampLane(lane); // 도로가 좁아지면 라인도 도로 한계 안으로
  if (mode === 'back' && lane === 0) { mode = 'line'; modeTick = tick; side = 0; }
  if (mode === 'line' && lane !== 0) { mode = 'back'; modeTick = tick; } // 비켜서 기본 라인을 벗어났으면 길이 비면 돌아간다
  return Object.freeze({ mode, lane, target, side, dir, dirTick, modeTick, held, press, tuck });
}

// AI 운전자 (drivers.js 와 같은 모양: peek / commit / next / release)
//   peek: 경기가 넘겨 준 자기 차 상태(view.state)·앞차(lead)·주변 차(traffic)로 이번 조작을 정한다(상태는 바꾸지 않음).
//   판단 기억은 입력 순번과 추월 상태(plan)뿐이고, commit 때만 바꾼다 (경기가 입력 검사에 실패하면 그대로 남는다).
export function createAiDriver(carId, track, { carParams = DEFAULT_CAR, cfg = AI_BASIC, pace = 1, pass = AI_PASS } = {}) {
  if (!(Number.isFinite(pace) && pace > 0.5 && pace < 1.5)) throw new Error(`AI 속도 계수 오류: ${pace}`);
  let seq = 0;
  let plan = BASE_PLAN, pending = BASE_PLAN;
  const driver = {
    type: 'ai',
    carId,
    pace,
    get plan() { return plan; },
    peek({ tick, state, lead = null, traffic = null }) {
      pending = traffic ? planPass(track, carParams, state, traffic, lead, plan, tick, pace, cfg, pass) : plan;
      // 기본 라인(중심선)을 달리는 동안은 2-3a 와 같은 앞차(lead)만 본다. 라인을 옮기는 중·옮긴 뒤에는 목표 라인 쪽 앞차도 본다
      let near = traffic && (pending.mode !== 'line' || pending.lane !== 0) ? laneLead(state, traffic, pending.lane, lead, carParams, cfg, pass) : lead;
      // 뒤로 빠지기(tuck): 그 차를 바로 앞차(빈 거리 0)로 보고 그 차보다 느리게 달린다
      const tc = pending.tuck && traffic.find((c) => c.id === pending.tuck);
      if (tc) near = { id: tc.id, space: 0, speed: Math.max(0, tc.speed) };
      return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, carParams, state, cfg, pace, near, pending.lane) });
    },
    commit() { seq += 1; plan = pending; },
    release() {},
  };
  driver.next = (view) => { const f = driver.peek(view); driver.commit(); return f; };
  return driver;
}
