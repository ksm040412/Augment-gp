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
// 2-3b-2b 실제 접근·옆 공간에 따라 주행선 허용, 직선 진입 준비·한 번의 방어. 양보와 정지차 회피가 우선이다.
// 2-3b-2c 출구에서 안쪽 빈 줄 또는 막힌 안쪽 대신 바깥쪽으로 교차 추월을 시도한다.
// 2-3b-2d: 성향에 따라 안전한 기회에 반응하는 시간만 바꾼다. 인식 범위·차량 수치·페달 상한은 그대로다.
// 2-3b-4: 접근해 오는 뒤차의 조기 관찰과 제동 전에 한 번 방어, 출구의 진행 속도 차 예상.
// 실제 추월 기록은 overtake.js, 증강 선택은 별도 단계.
// DOM·Math.random·실제 시간을 쓰지 않는다.
import { makeInputFrame } from './input-frame.js';
import { poseAt } from './track.js';
import { DEFAULT_CAR, CAR_SIZE, DT } from './params.js';

// 기본 AI 운전 설정 (모두 제안값. 하버 링에서 검사용 자동 운전과 비슷한 랩 시간이 나오도록 정함)
export const AI_BASIC = Object.freeze({
  lookBase: 8,          // 조향 목표점: 진행 거리 앞 8m + 속도(m/s) × 0.35
  lookPerSpeed: 0.35,
  cornerMargin: 0.85,   // 코너 속도: 차 그립의 85%로 낼 수 있는 속도
  brakeMargin: 0.85,    // 제동 계획: 차 제동력의 85%로 계산
  racingBrakeMargin: 0.94, // 자유 주행 경로에서만 적용하는 제동 계획 여유 (제안)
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
  // 정지·극저속 차 우회 (Codex v0.2.41 P2, 모두 제안). 위 일반 추월 조건(minSpeed 등)은 그대로 두고 따로 둔 예외다
  stopSpeed: 10 / 3.6, // 같은 줄 앞차(빈 거리 stallScan 안)가 10km/h 이하면 '멈춘 차'
  stallScan: 30,     //   (+ 내 제동 거리: 빠르게 다가와도 stallSpace 에 설 수 있게 미리 안다)
  waitSpeed: 2,      // 멈춘 차에 2m/s 넘게 달려 다가가면 그 차 뒤 stallSpace(7m)에 선다(돌아갈 자리). 출발 칸에 서 있는 차는 해당 없음
  stallSpace: 7,
  waitMoved: 1,      //   천천히 다가왔어도 출발 뒤 1m 넘게 달린 차면 기다림·우회 대상 (출발 신호 중 출발 칸 차는 진행 거리 0)
  stallTime: 1.5,    // 그 차 뒤에서 1.5초 넘게 막혀 있으면(내 속도 crawlSpeed + 1 미만) 옆 빈 줄로 천천히 돌아간다
  crawlFront: 30,    // 돌아갈 줄은 멈춘 차 앞 30m 까지 비어 있어야 한다 (줄 선 차를 돌아 앞에 또 선 차 뒤로 들어가지 않음)
  crawlRoom: 4,      // 옆으로 겹친 채 빈 거리 4m 안이면 돌아 나가지 않고 먼저 물러난다
  backRoom: 3,       //   뒤(내 몸과 겹치는 줄) 빈 거리 3m 이상일 때만 물러나기 시작, 1.5m 까지 오면 멈춤
  backStop: 1.5,
  backTime: 4,       //   최대 4초
  backSpeed: 1,      //   후진 속도 1m/s 까지 (차 물리: 멈춘 뒤 제동 0.5초 → 후진)
  queueGap: 12,      //   줄: 앞차와 빈 거리 12m 안 (기다림 7m + 여유)
  crawlMax: 25,      //   줄을 다 지나가지 못하면 25초 뒤 접는다 (보통 추월 maxPass 8초 대신)
  crawlSpeed: 4,     // 돌아가는 속도 상한 4m/s(약 14km/h)
  crawlRate: 6,      // 돌아갈 때 목표 라인을 옮기는 빠르기(m/s, 저속이라 빨리 옮겨야 앞으로 가는 동안 옆으로 비킨다)
  crawlLook: 3,      // 돌아갈 때 조향 목표점 = 앞 3m (낮은 속도에서 짧게 돌아 나감)
  crawlGap: 0.8,     // 돌아가는 중 내 몸과 겹치는(아래 crawlSide) 차와 빈 거리 0.8m 를 남기고 선다
  crawlSide: 0.3,    //   내 앞 모서리(그 차 쪽)와 그 차 옆면 사이 옆 거리가 0.3m 안이면 겹침
  bodyLength: 4.9,   //   차 판정 상자 (contact.js CONTACT 와 같은 값, ai.js 는 contact.js 를 불러오지 않는다)
  bodyWidth: 1.95,
  crawlCross: 1,     // 멈춘 차와 옆 거리가 1m 넘게 한쪽에 있으면 그쪽으로만 돌아간다(가로지르지 않음)
  restart: 20 / 3.6, // 멈췄던 차가 20km/h 를 넘으면 다시 출발한 것: 아직 옆에 오지 않았으면 우회를 접고 따라간다
  // 정지 장애물 (Codex v0.2.42 P2-1·P2-2, 제안). '멈춘 차' = 코스 방향 속도와 실제 속력(방향 무관)이 둘 다 stopSpeed 이하
  //   (빠르게 역주행·옆으로 미끄러지는 차는 코스 방향 속도가 0 에 가까워도 멈춘 차가 아니다).
  //   멈춘 차는 방향과 관계없이 내 길(지금 옆 거리 ~ 목표 라인, 내 폭 절반 + crawlSide)을 차지하면 '정지 장애물'로 보고 감속한다(같은 기다림·우회 규칙).
  //   '같은 방향 앞차'(contact.js carAhead)는 반대 방향 차를 빼고 지금 옆 거리 ± 2.4m 만 보므로 따로 본다.
  //   방향이 코스와 10° 넘게 틀어진(반대 방향 포함) 차는 그 차 상자를 감싸는 코스 방향 상자(틀어질수록 옆으로 넓고 앞뒤로 짧음)로 잰다
  obstacleAngle: 10 * Math.PI / 180,
  crawlTurn: 2,      // 틀어진 멈춘 차는 옆으로 넓어 더 많이 비켜야 한다: 넓어진 반폭 1m 마다 기다리는 거리·돌아 나갈 빈 거리를 2m 더 둔다
  jamSpeed: 0.2,     // 돌아가는 중 0.2m/s 밑으로 stallTime(1.5초) 넘게 서 있으면(앞이 너무 가까워 끼임) 접고 물러났다가 다시 돈다
  // 선제 우회 (2-3b-1 후속, 제안): 달리는 중 내 길의 멈춘 차(위 '멈춘 차' 기준, 빈 거리 stallScan + 제동 거리 안)를 보면,
  //   그 옆 우회 라인(위 기다림 뒤 우회와 같은 줄 바깥 ± offset)이 안전할 때 서지 않고 미리 옆으로 옮긴다.
  //   안전 = 도로 안, 옮겨 가는 길 옆에 나란한 차 없음, 그 줄에 멈춘 차·내 뒤 clearBack 안 차 없음, 그 줄 뒤에서 빠르게 다가오는 차 없음(dodgeRear 초 안에 닿음).
  //   그 줄 앞에서 같은 방향으로 달리는 차는 막힘이 아니라 따라간다(laneLead). 안전하지 않거나 도중에 막히면 접고 기존 규칙(따라가기·기다림 뒤 우회)으로 돌아간다.
  //   감속은 필요한 만큼만: '멈춘 차 뒤 crawlGap 전에 옆으로 비켜 끝낼 수 있는 속도'(dodgeCap, 필요하면 crawlSpeed 까지 제동)를 넘지 않는다.
  //   지금 속도로 끝낼 수 없으면 시작하지 않고, 우회 중 끝낼 수 없게 되면 접는다 → 따라가기·기다림 뒤 저속 우회(1.5초·14km/h)가 복구로 맡는다
  dodge: 1,          // 선제 우회 켬 1 / 끔 0 (끄면 v0.2.45 와 같은 규칙: 멈춘 차 뒤에서 기다렸다가 저속 우회. 검사의 비교용)
  dodgeRate: 6,      // 선제 우회 때 목표 라인을 옮기는 빠르기(m/s, 저속 우회 crawlRate 와 같음)
  dodgeMargin: 1.3,  //   비켜 끝낼 거리 예상에 30% 여유 (실제 차는 방향을 틀기까지 늦다)
  dodgeSlack: 1.25,  //   우회 중에는 남은 거리를 1.25배로 봐도 끝낼 수 없을 때만 접는다(시작 조건과 차이를 두어 켜고 끄기 반복 방지)
  dodgeRear: 2,      //   우회 줄 뒤(30m 안)에서 나보다 빠른 차가 2초 안에 내 자리에 닿으면 막힘
});

// 처음 추월 상태: 기본 라인(중심선, 옆 거리 0)
// 제안값(시간 s, 접근 속도 m/s). 공격형은 열린 직선·출구와 접근하는 뒤차에 먼저 반응한다.
// 신중형은 같은 상대·같은 쪽에서 기회가 잠시 이어질 때만 움직인다.
export const AI_STYLES = Object.freeze({
  attack: Object.freeze({ press: 0.12, corner: 0, defenseClose: 0.75 }),
  balanced: Object.freeze({ press: 0.50, corner: 0, defenseClose: 1 }),
  reserved: Object.freeze({ press: 0.50, corner: 0.17, defenseClose: 1.35 }),
});

// Driver-specific *decisions*, not car tuning. The ratios below only change when
// to commit to a clear path and where to look while steering. Nothing here sets
// velocity, modifies a physics parameter, or distinguishes a human opponent.
const COMPETITORS = Object.freeze({
  //                  straight wait, exit wait, defending threshold (m/s), gaze (m), formation probe wait (s)
  'car-1': [0.32, 0.09, 1.10,  0.00, 0.95], // A: repeatable all-rounder
  'car-2': [0.16, 0.04, 0.95, -0.30, 0.70], // B: first clear window
  'car-3': [0.22, 0.15, 1.55,  0.35, 0.74], // C: prefers the straight
  'car-4': [0.40, 0.02, 1.15, -0.55, 1.00], // D: measured straight, quick exit
  'car-5': [0.42, 0.11, 1.25,  0.15, 1.05], // E: more urgency late in the race
  'car-6': [0.19, 0.08, 1.35, -0.10, 0.78], // F: opportunist, seldom defends
  'car-7': [0.59, 0.21, 1.85,  0.65, 1.32], // G: deliberate, rarely defends
});

function competitionSettings(carId, difficulty, cfg, base) {
  const row = Object.hasOwn(COMPETITORS, carId) ? COMPETITORS[carId] : [base.press, base.corner, base.defenseClose, 0, 1];
  const patience = difficulty === 'easy' ? 1.3 : difficulty === 'hard' ? 0.84 : 1;
  const style = Object.freeze({ press: row[0] * patience, corner: row[1] * patience,
    defenseClose: row[2] * patience, formationTicks: Math.ceil(row[4] * patience / DT),
    late: carId === 'car-5' });
  return { style, cfg: Object.freeze({ ...cfg, lookBase: cfg.lookBase + row[3],
    // Pace and grip limits stay unchanged. Use the existing braking planner,
    // taking slightly more planning margin on Easy and less on Hard (never >1).
    racingBrakeMargin: Math.min(1, (cfg.racingBrakeMargin ?? cfg.brakeMargin) *
      (difficulty === 'easy' ? 0.98 : difficulty === 'hard' ? 1.012 : 1)) }) };
}

// Internal benchmark arms. The runner may vary one timing/guard at a time;
// even the sweep minima retain settled-lane, moving rear-car and width checks.
export const COMPETITION_V2_POLICIES = Object.freeze({
  B: 'competition-v2', C: 'competition-v2-personality', D: 'competition-v2-blend',
});
export const COMPETITION_V3_POLICIES = Object.freeze({
  C: 'competition-v3-release', D: 'competition-v3-hold',
});
const TACTICS = Object.freeze({ retryTicks: 150, returnBeforeRetry: true, strictCorridor: true, exitPrep: false });
function competitionGatesFor(raw) {
  if (!raw) return TACTICS;
  const retry = Number.isSafeInteger(raw.retryTicks) ? raw.retryTicks : TACTICS.retryTicks;
  return Object.freeze({ retryTicks: Math.max(60, Math.min(240, retry)),
    returnBeforeRetry: raw.returnBeforeRetry !== false, strictCorridor: raw.strictCorridor !== false,
    exitPrep: raw.exitPrep === true });
}
function v2Settings(arm, carId, difficulty, cfg, base, gates) {
  const v1 = competitionSettings(carId, difficulty, cfg, base);
  if (arm === 'C') {
    // Exact personality/skill-only ablation: reproduce V1's steering, target
    // braking margin and decision thresholds, with every V1 tactic disabled.
    const { formationTicks, late, ...style } = v1.style;
    return { style: Object.freeze(style), cfg: v1.cfg };
  }
  // Keep the baseline speed profile (same grip and braking plan) and let
  // character show through small commitment/steering choices, not lap targets.
  const mix = (a, b) => a + (b - a) * 0.25;
  const style = arm === 'B' ? { ...base } : {
    press: mix(base.press, v1.style.press),
    corner: mix(base.corner, v1.style.corner),
    defenseClose: mix(base.defenseClose, v1.style.defenseClose),
  };
  Object.assign(style, { formationTicks: v1.style.formationTicks, late: false,
    gates: competitionGatesFor(gates) });
  return { style: Object.freeze(style), cfg }; // unchanged physical/target params
}
function fail(tr, reason) {
  if (tr) tr.reasons.add(reason);
}

export const BASE_PLAN = Object.freeze({ mode: 'line', lane: 0, target: null, side: 0, dir: 0, dirTick: -1e9, modeTick: 0, held: null, press: 0, tuck: null, wait: null, stall: 0, crawl: false, backup: 0, crawlX: 0, jam: 0, dodge: false });

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

// 2-3b-2a. 제안값은 거리(m) 기준. 부호 있는 곡률을 좁게/넓게 평균한 차로
// 굽은 곳 안쪽, 그 앞뒤 바깥쪽을 잇는다. 이웃 코너 기여도 한 번에 합친다.
const routes = new WeakMap();
function racingRoute(track) {
  if (routes.has(track)) return routes.get(track);
  const { count: n, curvature, hw, xs, ys, tx, ty } = track;
  const step = track.length / n;
  const at = i => ((i % n) + n) % n;
  const radius = Math.ceil(150 / step);
  const weights = sigma => {
    const w = Array.from({ length: 2 * radius + 1 }, (_, j) =>
      Math.exp(-0.5 * ((j - radius) * step / sigma) ** 2));
    const sum = w.reduce((a, b) => a + b);
    return w.map(a => a / sum);
  };
  const broad = weights(62);
  const kernel = weights(24).map((w, j) => w - broad[j]);
  const lane = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let bend = 0, width = hw[i];
    for (let j = -radius; j <= radius; j++) {
      const k = at(i + j);
      bend += curvature[k] * kernel[j + radius];
      if (Math.abs(j * step) <= 20) width = Math.min(width, hw[k]);
    }
    const room = Math.max(0, width - CAR_SIZE.width / 2 - 2);
    lane[i] = Math.min(3, room) * Math.tanh(220 * bend);
    x[i] = xs[i] - ty[i] * lane[i];
    y[i] = ys[i] + tx[i] * lane[i];
  }
  // 세 경로점의 외접원 곡률과 경로상 실제 구간 길이.
  const k = new Float64Array(n), ds = new Float64Array(n);
  const span = Math.max(1, Math.round(24 / step));
  for (let i = 0; i < n; i++) {
    const a = at(i - span), b = at(i + span);
    const ax = x[i] - x[a], ay = y[i] - y[a], bx = x[b] - x[i], by = y[b] - y[i];
    k[i] = 2 * Math.abs(ax * by - ay * bx) /
      Math.max(1e-6, Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(ax + bx, ay + by));
    ds[i] = Math.hypot(x[at(i + 1)] - x[i], y[at(i + 1)] - y[i]);
  }
  const route = { lane, k, ds };
  routes.set(track, route);
  return route;
}

// 경로는 공유하고 제동 한계는 차량별로 역산한다. 두 바퀴로 결승선 너머까지 연결.
// 차 수치가 달라지면 다시 계산한다. 매 틱에는 현재 구간과 바로 다음 구간만 읽는다.
// Physics parameter objects may be recreated by conditional/timed cards. The
// profile itself only depends on these four exact numeric inputs; engineAccel
// and the remaining values still flow unmodified into each driver's decisions.
// Set a hard LRU limit per built track and let discarded tracks be collected.
const PROFILE_LIMIT = 96;
const profiles = new WeakMap();
export function racingProfileMetrics(track) {
  const store = profiles.get(track);
  return Object.freeze({ requests: store?.requests ?? 0, hits: store?.hits ?? 0,
    builds: store?.builds ?? 0, evictions: store?.evictions ?? 0,
    size: store?.items.size ?? 0, limit: PROFILE_LIMIT });
}
function racingProfile(track, P, cfg, pace) {
  const { lane, k, ds } = racingRoute(track);
  let store = profiles.get(track);
  if (!store) profiles.set(track, store = { items: new Map(), requests: 0, hits: 0, builds: 0, evictions: 0 });
  const lateral = P.grip * cfg.cornerMargin;
  const brake = P.brakeDecel * (cfg.racingBrakeMargin ?? cfg.brakeMargin);
  const vmax = P.vmax;
  // Number stringification round-trips exact finite IEEE-754 values; no
  // rounding/bins. Non-finite custom diagnostics aren't admitted to the cache.
  const key = Number.isFinite(lateral) && Number.isFinite(brake) &&
    Number.isFinite(vmax) && Number.isFinite(pace) ? vmax+':'+lateral+':'+brake+':'+pace : null;
  const prev = key===null ? null : store.items.get(key);
  store.requests++;
  if (prev) {
    store.hits++;
    store.items.delete(key);
    store.items.set(key, prev);
    return prev;
  }
  const speed = k.map(c => Math.min(vmax, Math.sqrt(lateral / Math.max(c, 1e-6))) * pace);
  const n = k.length;
  for (let j = 2 * n - 1; j >= 0; j--) {
    const i = j % n;
    speed[i] = Math.min(speed[i], Math.sqrt(speed[(i + 1) % n] ** 2 + 2 * brake * ds[i]));
  }
  const profile = { lane, speed };
  store.builds++;
  if (key!==null) {
    if (store.items.size>=PROFILE_LIMIT) {
      store.items.delete(store.items.keys().next().value);
      store.evictions++;
    }
    store.items.set(key, profile);
  }
  return profile;
}

function sample(track, values, s) {
  const i = poseAt(track, s).index;
  const t = ((s % track.length + track.length) % track.length - track.cum[i]) /
    (track.cum[i + 1] - track.cum[i]);
  return values[i] + t * (values[(i + 1) % track.count] - values[i]);
}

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
//   line: 목표 라인 옆 거리(2-3b-1, 기본 0. 빈 길에서만 레이싱 라인 사용)
//   maxSpeed: 속도 상한(멈춘 차 우회 중 저속, 기본 없음)
export function aiDecide(track, P, v, cfg = AI_BASIC, pace = 1, lead = null, line = 0, maxSpeed = Infinity, freedom = 1) {
  const u = Math.max(0, v.forward); // 앞 방향 속도
  const ahead = cfg.lookBase + cfg.lookPerSpeed * u;
  // 1) 조향: 앞쪽 목표 라인 위 목표점(앞 8m + 속도 × 0.35)
  const free = freedom > 0 && line === 0 && maxSpeed === Infinity && !v.yaw;
  const weight = free && Math.abs(v.lateral) < poseAt(track, v.s).halfWidth - CAR_SIZE.width / 2
    ? freedom * clamp((u - 10) / 12, 0, 1) : 0;
  const profile = weight ? racingProfile(track, P, cfg, pace) : null;
  if (profile) line = weight * sample(track, profile.lane, v.s + ahead);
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
  // 앞차의 안전 상한은 두 경로에 공통이다. 감지 여부로 조향을 바꾸지 않는다.
  // 가까운 차나 급감속이 필요한 차는 경로 혼합과 무관하게 먼저 제동한다.
  let cap = maxSpeed;
  if (lead) {
    const room = lead.space - cfg.followSpace;
    cap = Math.min(cap, room > 0 ? Math.sqrt(lead.speed ** 2 + 2 * brake * room) : Math.max(0, lead.speed - cfg.brakeBand));
  }
  if (u > cap + cfg.brakeBand) return { steer, throttle: 0, brake: 1 };

  // 뒤차가 30m 경계를 지날 때에도 페달을 잇는다.
  // 혼잡 구간은 기존 속도 계획을 지키고, 복귀 마지막 1/4에서 두 계획을 전환한다.
  // 제동은 음수로 합쳐 두 페달이 동시에 눌리지 않게 한다.
  const share = clamp((weight - 0.75) * 4, 0, 1);
  let pedal = 0;
  if (share < 1) {
    const target = freeTarget(track, P, v, u, cfg, pace, line);
    pedal = (1 - share) * (u > target + cfg.brakeBand ? -1 : u < target ? 1 : 0);
  }
  if (share > 0) {
    const here = sample(track, profile.speed, v.s);
    const soon = sample(track, profile.speed, v.s + u * 0.15);
    // 0.15초 뒤 속도 한계의 기울기를 미리 따라가고 현재 오차를 보정한다.
    const demand = (soon - here) / 0.15 + (here - u) * 6;
    const available = P.engineAccel * Math.max(0.01, 1 - (u / P.vmax) ** 2);
    pedal += share * (demand < -0.5 ? Math.max(-1, demand / P.brakeDecel) : clamp(demand / available, 0, 1));
  }
  return { steer, throttle: u < cap ? Math.max(0, pedal) : 0, brake: Math.max(0, -pedal) };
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

// 차 판정 상자를 코스 방향으로 잰 반폭(lat)·반길이(lon) (순수). rel = 코스 대비 방향(없으면 나란함).
//   기운 상자를 감싸는 코스 방향 상자라서 실제보다 조금 크게(안전 쪽으로) 잰다
export function footprint(c, pc = AI_PASS) {
  const r = c.rel || 0, sn = Math.abs(Math.sin(r)), cs = Math.abs(Math.cos(r));
  return { lat: (pc.bodyLength / 2) * sn + (pc.bodyWidth / 2) * cs, lon: (pc.bodyLength / 2) * cs + (pc.bodyWidth / 2) * sn };
}
// 그 차가 코스에서 차지하는 반폭·반길이 (순수): 거의 나란한(obstacleAngle 안) 같은 방향 차는 앞차 규칙과 같은 판정 상자(반폭 0.975·반길이 2.45),
//   많이 틀어진 차(반대 방향 포함)는 footprint. aligned 가 없으면(내 차) 방향만 본다
export function occupied(c, pc = AI_PASS) {
  return c.aligned !== false && Math.abs(c.rel || 0) <= pc.obstacleAngle ? { lat: pc.bodyWidth / 2, lon: pc.bodyLength / 2 } : footprint(c, pc);
}
// 실제로 멈춘 차인가: 코스 방향 속도와 실제 속력이 둘 다 stopSpeed 이하 (rate 가 없으면 코스 방향 속도 크기로 봄)
export function isStill(c, pc = AI_PASS) {
  return c.speed <= pc.stopSpeed && (c.rate ?? Math.abs(c.speed)) <= pc.stopSpeed;
}
// 정지 장애물 (순수): 멈춘 차 중 내 길(옆 거리 v.lateral ~ 목표 라인 lane, ± 내 폭 절반 + crawlSide)을 차지하는 가장 가까운 차를
//   { id, space: 그 차 상자 앞까지 빈 거리, speed: 코스 방향 속도(0 이상) } 로 돌려준다. 없으면 null.
//   방향이 obstacleAngle 넘게 틀어진(반대 방향 포함) 차는 실제 방향의 상자로 내 길 전체를 본다.
//   거의 나란한 같은 방향 차는 앞차 규칙과 같은 상자(빈 거리 = 중심 거리 − 차 길이)로, 목표 라인을 차지할 때만 본다:
//   같은 방향 앞차(carAhead)는 지금 옆 거리 ± 2.4m 만 보므로, 코너를 돌며 잠깐 옆으로 밀려나도(목표 라인으로 돌아올 길) 멈춘 차를 놓치지 않게 한다
export function obstacleLead(v, traffic, lane, pc = AI_PASS) {
  if (!traffic) return null;
  const half = pc.bodyWidth / 2 + pc.crawlSide;
  const lo = Math.min(v.lateral, lane) - half, hi = Math.max(v.lateral, lane) + half;
  let best = null;
  for (const c of traffic) {
    if (c.ds <= 0 || !isStill(c, pc)) continue;
    const parallel = c.aligned && Math.abs(c.rel || 0) <= pc.obstacleAngle;
    const f = occupied(c, pc);
    // 나란한 차는 지금 옆 거리 쪽은 앞차 규칙(± 2.4m)이 이미 보므로 목표 라인을 차지할 때만 더 본다 (옆을 비켜 지나갈 수 있는 차 앞에서 서지 않음)
    if (parallel ? Math.abs(c.lateral - lane) >= f.lat + half : c.lateral + f.lat <= lo || c.lateral - f.lat >= hi) continue;
    const space = c.ds - (f.lon + pc.bodyLength / 2);
    if (!best || space < best.space) best = { id: c.id, space, speed: Math.max(0, c.speed) }; // 코스 방향 속도(앞차 규칙과 같음, 역방향이면 0)
  }
  return best;
}
// 틀어진 멈춘 차 뒤에서 더 둘 거리 (순수): 거의 나란한 같은 방향 차는 0 (지금까지와 같음)
export function skewRoom(c, pc = AI_PASS) {
  if (!c || (c.aligned && Math.abs(c.rel || 0) <= pc.obstacleAngle)) return 0;
  return pc.crawlTurn * Math.max(0, occupied(c, pc).lat - pc.bodyWidth / 2);
}
// 선제 우회 속도 상한 (순수): 멈춘 차들 옆을 우회 라인 x 로 비켜 지나가려면 지금 몇 m/s 까지 괜찮은가 (겹칠 멈춘 차가 없으면 Infinity)
//   조향 목표점 거리 L = lookBase + lookPerSpeed × w 로 쫓아가면 남은 옆 거리 e 가 진행 거리 L 마다 1/e 로 줄어든다 →
//   남은 겹침 need 를 비키는 데 a + b × w m 가 든다 (a = lookBase × ln(e ÷ (e − need)) × dodgeMargin,
//   b = lookPerSpeed × 같은 값 + 목표 라인 남은 이동 ÷ dodgeRate). 옆 이동은 달린 거리에 비례하므로 서 버리면 비키지 못한다.
//   상한 = 그대로 비켜 끝낼 속도 (room − a) ÷ b, 또는 제동해 crawlSpeed 까지 줄인 뒤 비켜 끝낼 수 있는 가장 빠른 속도 중 큰 값.
//   room = 그 차 뒤 crawlGap 까지 남은 빈 거리. 비켜 끝낼 수 없으면(e ≤ need 또는 거리 부족) 0 → 선제 우회를 하지 않는다(기다림·저속 우회로)
export function dodgeCap(v, traffic, x, lane, brake, cfg = AI_BASIC, pc = AI_PASS, slack = 1) {
  let cap = Infinity;
  for (const c of traffic) {
    if (c.ds <= 0 || !isStill(c, pc)) continue;
    const f = occupied(c, pc);
    const need = f.lat + pc.bodyWidth / 2 + pc.crawlSide - Math.abs(v.lateral - c.lateral); // 아직 남은 옆 겹침(m)
    if (need <= 0) continue;
    const e = Math.abs(x - v.lateral);
    if (e <= need) return 0;
    const room = Math.max(0, c.ds - f.lon - pc.bodyLength / 2 - pc.crawlGap) * slack;
    const lg = Math.log(e / (e - need)) * pc.dodgeMargin;
    const a = cfg.lookBase * lg, b = cfg.lookPerSpeed * lg + Math.abs(x - lane) / pc.dodgeRate, w = pc.crawlSpeed;
    const side = Math.max(0, (room - a) / b);
    const slow = room - a - b * w >= 0 ? Math.sqrt(2 * brake * (room - a - b * w) + w * w) : 0;
    cap = Math.min(cap, Math.max(side, slow));
  }
  return cap;
}
// 두 앞차 중 감속 상한(aiDecide 3)과 같은 식)이 더 낮은 쪽 (순수)
export function lowerLead(a, b, P, cfg = AI_BASIC) {
  if (!b) return a;
  if (!a) return b;
  const brake = P.brakeDecel * cfg.brakeMargin;
  const cap = (l) => { const room = l.space - cfg.followSpace; return room > 0 ? Math.sqrt(l.speed * l.speed + 2 * brake * room) : l.speed - cfg.brakeBand; };
  return cap(b) < cap(a) ? b : a;
}

// 2-3b-1 추월 계획 한 걸음 (순수): 이번 계산의 목표 라인과 다음 추월 상태를 정한다.
//   P: 차 수치, v: 자기 차 상태, traffic: 주변 차 요약(없으면 null → 기본 라인 그대로), lead: 같은 줄 바로 앞차(2-3a 와 같은 값),
//   plan: 지금 상태, tick: 계산 순번, pace: 내 속도 계수. 돌려주는 plan 은 commit 때 운전자가 저장한다.
// Compare a proposed return against occupied vehicle envelopes over the
// lateral sweep. Use the original front headway and rear clearance; only
// cars whose projected envelopes do not intersect the swept lane are
// omitted. No self acceleration or speed caps are altered.
function returnSweep(track, P, v, lane, traffic, room, limit, u, pc, cfg) {
  if (Math.max(Math.abs(v.lateral), Math.abs(lane)) > limit) return true;
  const start = Math.abs(v.lateral) >= Math.abs(lane) ? v.lateral : lane;
  const pathLo = Math.min(v.lateral, lane, 0), pathHi = Math.max(v.lateral, lane, 0);
  const lag = 0.30;
  const shiftTime = Math.max(0.5, lag + Math.abs(start) / pc.rate);
  const here = poseAt(track, v.s);
  const body = footprint({ rel: wrapAngle(v.heading - here.heading) }, pc);
  const braking = P.brakeDecel * cfg.brakeMargin;
  const phases = 4;
  const moveAt = t => start * Math.max(0, 1 - Math.max(0, t - lag) / (shiftTime - lag));
  return traffic.some(c => {
    const f = footprint(c, pc);
    const margin = Math.max(room, body.lat + f.lat + 0.35);
    const clearance = body.lon + f.lon;
    // A sideways/wrong-way vehicle or a fast approach from behind uses the
    // full envelope across the move. We do not expect it to steer away.
    const wide = c.lateral > pathLo - margin && c.lateral < pathHi + margin;
    if (!c.aligned || Math.abs(c.rel || 0) > pc.obstacleAngle) {
      const drift = Math.max(Math.abs(c.speed), c.rate || 0) * Math.sin(c.rel || 0) * shiftTime;
      const toward = Math.max(c.lateral, c.lateral + drift) > pathLo - margin &&
        Math.min(c.lateral, c.lateral + drift) < pathHi + margin;
      return toward && c.ds >= -pc.backClear - clearance &&
        c.ds <= pc.backAhead + u * Math.max(2, shiftTime) + clearance;
    }
    if (c.ds <= 0) return wide && -c.ds < pc.backClear +
      Math.max(0, c.speed - u) * Math.max(2, shiftTime);
    const closing = Math.max(0, u - c.speed);
    const needed = Math.max(pc.backAhead + closing * Math.max(2, shiftTime),
      cfg.followSpace + closing * shiftTime + closing * closing / (2 * braking));
    const spread = Math.min(0.6, Math.abs(lane - v.lateral));
    for (let phase = 0; phase < phases; phase++) {
      const from = shiftTime * phase / phases, to = shiftTime * (phase + 1) / phases;
      const x0 = moveAt(from), x1 = moveAt(to);
      const lateralReserve = spread + (0.12 + Math.abs(Math.sin(c.rel || 0)) * Math.max(c.speed, 0)) * to;
      if (c.lateral <= Math.min(x0, x1) - margin - lateralReserve ||
          c.lateral >= Math.max(x0, x1) + margin + lateralReserve) continue;
      // Same minimum longitudinal reserve, evaluated when sides could
      // overlap. Charge 1.5 m/s² relative uncertainty rather than assuming
      // the leading vehicle will continuously open its gap under throttle.
      const dsAt = t => c.ds + (c.speed - u) * t - 0.75 * t * t;
      if (Math.min(dsAt(from), dsAt(to)) - clearance < needed) return true;
    }
    return false;
  });
}

// V4 E/F: a bounded, observed-state prediction for passing ONE moving car.
// No throttle overrides. The live laneLead cap, flank protection, steering
// rate, abort, cooldown, and settled-offset recovery remain authoritative.
function v4Observation(old, front, tick) {
  if (!front || front.space <= 0 || front.space > AI_PASS.scan || !front.aligned) return null;
  if (!old || old.id !== front.id) return { id: front.id, tick, speed: front.speed, accel: null };
  const n = tick - old.tick;
  if (n < 12) return old;
  const a = (front.speed - old.speed) / (n * DT);
  return { id: front.id, tick, speed: front.speed, accel: old.accel == null ? a : .5 * (a + old.accel) };
}

// Evaluate within 5.5s; never borrow the whole subsequent straight's wake.
// The previous delivered acceleration is not a permanent engine bonus. Once
// the wheel-centres separate, at most a short fading tail is credited.
// Returns distances/times for tests; absence means no predicted safe finish.
export function predictV4Pass(P, v, f, sight, wake, cfg, pc, lane, pace) {
  if (!sight || sight.id !== f.id || !Number.isFinite(sight.accel) || sight.accel < -1.8) return null;
  const u = v.forward, closing = u - f.speed;
  const shift = .30 + Math.max(0, pc.sideRoom + .2 - Math.abs(v.lateral - f.lateral)) / pc.rate;
  const brake = P.brakeDecel * cfg.brakeMargin;
  // Contact still occupies our swept lane until lateral clearance is real.
  if (f.space <= 1.2 + Math.max(0, closing) * shift +
      Math.max(0, closing) ** 2 / (2 * brake)) return null;
  const top = Math.min(P.vmax, P.vmax * pace);
  const wakeA = wake?.targetId === f.id && Number.isFinite(wake.deltaAccel) ? Math.max(0, wake.deltaAccel) : 0;
  const behind = Math.max(0, 1.5 - Math.abs(v.lateral - f.lateral));
  const full = Math.min(shift, behind / pc.rate);
  const waking = full + Math.min(.7, Math.abs(lane - v.lateral) / pc.rate);
  const clear = f.ds + pc.done, h = .25;
  // Extend only currently observed leader acceleration, not a future input.
  // Do not credit a slowing leader; a slowing car may be entering a corner.
  const otherAccel = Math.max(.25, sight.accel);
  let ours = u, theirs = f.speed, ridden = 0, gain = 0;
  for (let k = 1; k <= 22; k++) {
    const t = k * h, mid = t - h/2;
    const extra = mid <= full ? wakeA : wakeA * clamp((waking - mid) / Math.max(.001, waking-full), 0, 1);
    const engine = Math.max(0, P.engineAccel * (1 - (ours / P.vmax) ** 2));
    // While bodies still share a lane, do not assume free-track acceleration
    // into the leader. Only use the speed safely reachable under the same cap.
    let vmax = top;
    if (mid < shift) {
      const room = f.space - gain - cfg.followSpace;
      vmax = Math.min(vmax,room > 0 ? Math.sqrt(theirs**2 + 2*brake*room) : Math.max(0,theirs-cfg.brakeBand));
    }
    const next = Math.min(ours + (engine + extra) * h, Math.max(ours, vmax));
    const leadNext = theirs + otherAccel * h;
    ridden += (ours + next)*.5*h;
    gain += ((ours + next) - (theirs + leadNext))*.5*h;
    ours = next; theirs = leadNext;
    if (gain >= clear && t >= shift) return { time:t, run:ridden, terminal:ours, shift, waking };
  }
  return null;
}

// A slower bend is allowed AFTER completion only when the current effective
// braking/grip can reach its corner speed. Sample each actual path segment;
// test the candidate lane's width all the way through, not just its entrance.
function v4Runway(track, P, v, cfg, pc, pace, lane, pred) {
  const braking = P.brakeDecel * cfg.brakeMargin;
  const scan = pred.run + pred.terminal**2 / (2*braking) + 8;
  const step = track.length / track.count;
  const i0 = poseAt(track, v.s).index;
  const n = Math.ceil(scan / step) + 1;
  for (let j=0; j<=n; j++) {
    const i = (i0+j)%track.count, dist = Math.max(0,(j-1)*step);
    const k = track.curvature[i] / Math.max(.2, 1-track.curvature[i]*lane);
    if (dist <= pred.run + 8 && (Math.abs(lane) > track.hw[i]-pc.edge || Math.abs(k) > pc.startCurv)) return false;
    if (!k) continue;
    const corner = pace * Math.sqrt(P.grip * cfg.cornerMargin / Math.abs(k));
    const stop = Math.max(0,(pred.terminal**2 - corner**2)/(2*braking));
    if (stop > 0 && dist < pred.run+stop+4) return false;
  }
  return true;
}

export function planPass(track, P, v, traffic, lead, plan, tick, pace = 1, cfg = AI_BASIC, pc = AI_PASS, style = null, trace = null, observedWake = null) {
  if (!traffic) return plan;
  let { mode, lane, target, side, dir, dirTick, modeTick, held, press, wait, stall, crawl, backup, crawlX, jam = 0, dodge = false } = plan;
  let tuck = null;
  let exit = plan.exit || null;
  let exitRetry = plan.exitRetry || 0;
  let cornerReady = null;
  const trial = style?.formationTicks > 0;
  const recoveryV3 = style?.recoveryV3 ?? null;
  let recovery = null, offsetHold = null;
  const preRecovery = mode === 'back';
  const gates = trial ? style.gates ?? TACTICS : null;
  let matchedTicks = 0;
  let retryTarget = trial && tick < (plan.retryUntil || 0) ? plan.retryTarget : null;
  let retryUntil = retryTarget ? plan.retryUntil : 0;
  const steps = 60; // 계산 1초 = 60번 (params.DT 와 같음)
  const hw = narrowest(track, v.s, 60);
  const limit = Math.max(0, hw - pc.edge);
  const clampLane = (x) => Math.max(-limit, Math.min(limit, x));
  const find = (id) => traffic.find((c) => c.id === id) || null;
  // 그 줄이 비었는가: blk(앞차)를 빼고, 내 뒤 clearBack ~ 앞차 앞 clearFront 안에 그 줄(옆 거리 차 laneWidth 안) 차가 없고,
  // 옮겨 가는 길(내 옆 거리 ~ 그 줄) 옆에 나란한 차가 없어야 한다
  //   queue: 멈춘 차 우회는 내 뒤의 느린 차(crawlSpeed + 2m/s 미만, 줄 서서 기다리거나 같이 돌아가는 차)는 보지 않는다 (끼어들어 막을 빠른 차가 아님)
  const laneFree = (x, blk, queue = false) => traffic.every((c) => {
    if (blk && c.id === blk.id) return true;
    if (queue && c.ds < 0 && c.speed < pc.crawlSpeed + 2) return true;
    if (c.ds >= -pc.clearBack && c.ds <= (blk ? blk.ds : 0) + (queue ? pc.crawlFront : pc.clearFront) && Math.abs(c.lateral - x) < pc.laneWidth) return false;
    const lo = Math.min(v.lateral, x) - pc.sideRoom, hi = Math.max(v.lateral, x) + pc.sideRoom;
    if (Math.abs(c.ds) < pc.sideLen && c.lateral > lo && c.lateral < hi && Math.abs(c.lateral - v.lateral) > 0.5) return false;
    return true;
  });
  const spinning = Math.abs(v.yaw || 0) > cfg.spinYaw || (style?.predictive && v.passAdmissionBlocked === true);
  const u = Math.max(0, v.forward);
  // 옆 거리 a ~ b 사이(± sideRoom)를 지나가는 길 앞에 가까운 느린 차가 있는가 (돌아가기·라인 옮기기 전 확인)
  const aheadBlocked = (a, b) => traffic.some((c) => c.aligned && c.space > 0 &&
    c.space < pc.backAhead + Math.max(0, u - c.speed) * 2 &&
    c.lateral > Math.min(a, b) - pc.sideRoom && c.lateral < Math.max(a, b) + pc.sideRoom && Math.abs(c.lateral - v.lateral) > 0.5);
  const brakeLook = (u * u) / (2 * P.brakeDecel * cfg.brakeMargin) + pc.startLook;
  // 1) 추월 중: 앞차를 지나갔거나(중심 done m 뒤), 목록에서 사라졌거나(고스트·완주·멀어짐), 너무 오래 걸리면 끝.
  //    코너·제동 구간이 다가오는데 아직 앞서지 못했으면 접고 그 차 뒤로 들어간다(tuck: 그 차보다 느리게 → 뒤로 빠진 뒤 라인 복귀)
  if (mode === 'pass' && dodge) {
    // 선제 우회 중: 지나갔거나(줄 맨 앞 중심이 done m 뒤)·사라졌거나·오래 걸리면 끝. 멈춘 차가 다시 출발했는데 아직 옆이 아니면 접고 따라간다.
    //   우회 줄이 막히면(아래 dodgeFree) 아직 비켜 지나가지 못했을 때만 접는다 → 따라가기·기다림 규칙이 안전하게 세운다
    const t = find(target);
    if (!t || t.ds < -pc.done || tick - modeTick > pc.crawlMax * steps) { mode = 'back'; modeTick = tick; target = null; dodge = false; }
    else if (t.speed > pc.restart && t.ds > pc.sideLen) { mode = 'back'; modeTick = tick; target = null; dodge = false; }
    else if (jam >= pc.stallTime * steps) { mode = 'back'; modeTick = tick; target = null; dodge = false; } // 비키지 못하고 1.5초 넘게 섰으면 접는다 → 기다림·물러나기 규칙
  } else if (mode === 'pass') {
    const t = find(target);
    if (!t || t.ds < -pc.done || tick - modeTick > (crawl ? pc.crawlMax : pc.maxPass) * steps) { mode = 'back'; modeTick = tick; target = null; crawl = false; }
    else if (!crawl && u < pc.minSpeed / 2) { mode = 'back'; modeTick = tick; target = null; } // 보통 추월 중 15m/s 밑으로 느려지면(앞이 막힘) 접는다
    else if (crawl && t.speed > pc.restart && t.ds > pc.sideLen) { mode = 'back'; modeTick = tick; target = null; crawl = false; } // 다시 출발: 옆에 오기 전이면 접고 따라감
    else if (crawl && t.speed > pc.restart) crawl = false; // 옆에서 다시 출발: 저속 상한을 풀고 보통 추월처럼(나란한 차 존중 그대로)
    else if (crawl && jam >= pc.stallTime * steps) { mode = 'back'; modeTick = tick; target = null; crawl = false; } // 돌다가 끼여 1.5초 넘게 못 움직이면 접는다 → 아래에서 물러났다가 다시 돈다
    else if (!crawl && !exit && t.ds > pc.abortAhead && curveAhead(track, v.s, brakeLook).kMax > pc.startCurv) { mode = 'back'; modeTick = tick; target = null; tuck = t.id; }
  }
  jam = (crawl || dodge) && u < pc.jamSpeed ? jam + 1 : 0;
  if (!tuck && plan.tuck) { const t = find(plan.tuck); if (t && t.speed > pc.stopSpeed && Math.abs(t.ds) < pc.sideLen + 1 && Math.abs(t.lateral - v.lateral) < pc.offset + 1) tuck = t.id; } // 아직 나란하면 이어감(뒤로 빠지면 끝, 그 뒤는 앞차 따라가기)
  // 막힘 세기: 같은 줄 바로 앞차(lead, scan 안)가 내 목표 속도보다 want 넘게 느리면 그 차를 지켜본다(held).
  //   앞차 감속 상한(aiDecide 3)과 같은 식) 때문에 이번에 가속을 떼야 하거나 앞차에 다가가는 중이면 press +1, 아니면 −1(0 아래로 안 감). 지켜보는 차가 바뀌면 0
  // Keep the effective lead in the present lane during an adopted episode;
  // standard laneLead still compares the live immediate lead and headway.
  if (recoveryV3 === 'D' && preRecovery && plan.offsetHold)
    lead = laneLead(v, traffic, plan.offsetHold.lane, lead, P, cfg, pc);
  let blk = lead && lead.space <= pc.scan && u >= pc.minSpeed ? find(lead.id) : null;
  // Do not use the slowest car at the head of the train as the target.
  // Preserve this direct observation before the legacy queue-head veto.
  const v4Front = style?.predictive && lead ? find(lead.id) : null;
  const sight = style?.predictive ? v4Observation(plan.sight,v4Front,tick) : null;
  const slow = (c) => c.speed < freeTarget(track, P, { s: v.s + c.ds }, Math.max(0, c.speed), cfg, pace, lane) - pc.want;
  if (trace) {
    trace.target = blk?.id ?? lead?.id ?? null;
    trace.opportunity = !!blk && blk.aligned && blk.ds > 0;
    if (!lead) fail(trace, 'no-lead');
    else if (u < pc.minSpeed) fail(trace, 'low-speed');
    else if (lead.space > pc.scan) fail(trace, 'outside-range');
  }
  if (blk && !slow(blk)) { fail(trace, 'leader-not-slower'); blk = null; }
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
    if (head !== blk && !slow(head)) { fail(trace, 'queue-head-not-slower'); blk = null; }
    if (blk && (blk.speed <= pc.stopSpeed || head.speed <= pc.stopSpeed)) { fail(trace, 'stationary-obstacle'); blk = null; } // 줄 맨 앞이 멈춘 차면 보통 추월이 아니라 멈춘 차 우회(아래)로
  }
  if (!blk) { held = null; press = 0; }
  else {
    const room = lead.space - cfg.followSpace, brake = P.brakeDecel * cfg.brakeMargin;
    const cap = room > 0 ? Math.sqrt(lead.speed * lead.speed + 2 * brake * room) : Math.max(0, lead.speed - cfg.brakeBand);
    // Stable, equal-speed following used to drain the pressure counter even
    // when both an adjacent lane and real acceleration headroom remained.
    // Demand sustained evidence from the same moving leader on asphalt;
    // a compact queue may pass one car only if the full corridor is clear.
    if (trial && held === blk.id && v.surface === 'asphalt' && v.started &&
        lead.space > 3 && lead.space < 18 && Math.abs(u - blk.speed) < 1.2 &&
        Math.abs((plan.frontSpeed ?? blk.speed) - blk.speed) < 1.0 / steps &&
        P.engineAccel * (1 - (u / P.vmax) ** 2) > 1.0) {
      matchedTicks = Math.min(style.formationTicks, (plan.matchedTicks || 0) + 1);
    }
    if (trace) {
      trace.eligible = true;
      if (P.engineAccel * (1 - (u / P.vmax) ** 2) <= 1) fail(trace, 'insufficient-gain');
      else if (held !== blk.id || Math.abs((plan.frontSpeed ?? blk.speed) - blk.speed) >= 1 / steps) fail(trace, 'unstable-approach');
    }
    if (blk.id !== held) { held = blk.id; press = 0; }
    const sustained = trial && matchedTicks >= style.formationTicks * (style.late && v.lap >= 7 ? 0.70 : 1);
    press = sustained || u >= cap || u - blk.speed > pc.close ? press + 1 : Math.max(0, press - 1);
  }
  // 1-2) 멈춘 차 우회 (Codex v0.2.41 P2): 같은 줄 앞차가 stopSpeed 이하로 멈춰 있으면, 달려서 다가간 차는 그 뒤 stallSpace 에 서서(wait)
  //   기다린다. stallTime 넘게 막혀 있고 옆(앞차 ± offset, 도로 안) 줄이 비었으면 crawlSpeed 로 천천히 돌아간다. 비지 않았으면 계속 기다린다.
  //   일반 추월의 속도·코너 조건(minSpeed·startCurv)과 따로다. 스핀 중에는 시작하지 않는다
  //   멈춘 차 = 지금 속도를 막는 차(기본 라인이면 lead, 라인을 옮겼으면 laneLead 와 같은 기준)
  const holder = mode === 'line' && lane === 0 ? lead : laneLead(v, traffic, lane, lead, P, cfg, pc);
  const hc = holder && holder.space <= pc.stallScan + (u * u) / (2 * P.brakeDecel * cfg.brakeMargin) && holder.speed <= pc.stopSpeed ? find(holder.id) : null;
  const stopped = hc && isStill(hc, pc) ? hc : null; // 실제 속력도 봄: 빠르게 역주행·옆으로 미끄러지는 차는 멈춘 차가 아니다
  if (!stopped) { wait = null; stall = 0; }
  else {
    if (stopped.id !== wait) { stall = 0; wait = u > pc.waitSpeed || (v.dist || 0) > pc.waitMoved ? stopped.id : null; }
    if (wait && u < pc.crawlSpeed + 1 && !spinning) stall += 1; else if (wait) stall = 0;
  }
  // 멈춘 차 앞으로 이어진 줄 (기다림 뒤 우회·선제 우회 공통): 같은 줄(옆 거리 laneWidth 안)·느린 차(crawlSpeed + 1 미만)·바로 앞(빈 거리 queueGap 안)
  const chainOf = (first) => {
    const chain = [first];
    for (let n = 0; n < 8; n++) {
      const last = chain[chain.length - 1];
      let next = null;
      for (const c of traffic) if ((c.aligned || isStill(c, pc)) && c.ds > last.ds && c.ds - last.ds - pc.bodyLength <= pc.queueGap && Math.abs(c.lateral - last.lateral) < pc.laneWidth && c.speed < pc.crawlSpeed + 1 && !chain.includes(c) && (!next || c.ds < next.ds)) next = c;
      if (!next) break;
      chain.push(next);
    }
    return chain;
  };
  // 줄 바깥 우회 라인: 줄에서 가장 바깥 차 상자 옆면(틀어진 차는 넓게) + 내 폭 절반 + 옆 여유 (나란한 차면 옆 거리 ± offset 과 같다)
  const bypassX = (chain, sd) => (sd > 0 ? Math.max(...chain.map((c) => c.lateral + occupied(c, pc).lat)) : Math.min(...chain.map((c) => c.lateral - occupied(c, pc).lat))) + sd * (pc.offset - pc.bodyWidth / 2);
  // 선제 우회 줄이 안전한가: 줄의 차를 빼고, 그 줄(옆 거리 laneWidth 안)에 멈춘 차·내 뒤 clearBack 안 차·뒤에서 dodgeRear 초 안에 닿을 차가 없고,
  //   옮겨 가는 길 옆(앞뒤 sideLen 안, 옆 거리 내 자리 ~ x ± sideRoom)에 나란한 차가 없어야 한다. 그 줄 앞에서 달리는 같은 방향 차는 따라간다(막힘 아님)
  const brakeD = P.brakeDecel * cfg.brakeMargin;
  const dodgeFree = (x, ids, head) => traffic.every((c) => {
    if (ids.has(c.id)) return true;
    const lo = Math.min(v.lateral, x) - pc.sideRoom, hi = Math.max(v.lateral, x) + pc.sideRoom;
    if (Math.abs(c.ds) < pc.sideLen && c.lateral > lo && c.lateral < hi && Math.abs(c.lateral - v.lateral) > 0.5) return false;
    if (Math.abs(c.lateral - x) >= pc.laneWidth || c.ds > head.ds + pc.crawlFront) return true;
    if (c.ds > 0) return c.aligned && !isStill(c, pc) && c.ds >= pc.sideLen;
    if (Math.abs(c.lateral - v.lateral) < Math.abs(c.lateral - x)) return true; // 바로 내 뒤(우회 줄보다 내 줄에 가까움)를 따라오는 차는 옮겨도 그대로 내 뒤다
    if (c.ds >= -pc.clearBack) return false;
    const close = c.speed - u;
    return !(close > 0 && -c.space < close * pc.dodgeRear);
  });
  // 선제 우회 시작: 달려서 다가가는(waitSpeed 넘음, 또는 출발 뒤 waitMoved 넘게 달린) 차가 내 길의 멈춘 차를 보면, 안전한 쪽이 있을 때 미리 옮긴다
  //   이미 서서 기다리는 중(stall)·너무 가까움(빈 거리 crawlRoom + 틀어진 만큼 이하)이면 시작하지 않는다 → 기다림 뒤 우회·물러나기가 맡는다
  // 선제 우회 대상: 기다림 대상(stopped)이 없어도, 달리는 앞차 너머 내 길(지금 옆 거리 ~ 목표 라인, 내 몸 + 옆 여유)을 막은 멈춘 차를 본다
  //   (바로 앞 달리는 차가 먼저 그 멈춘 차를 비켜 가면 그 차가 갑자기 내 앞차가 된다). 기다림·저속 우회의 대상 판단은 그대로다
  let still = stopped;
  if (!still && pc.dodge) {
    const half = pc.bodyWidth / 2 + pc.crawlSide, lo = Math.min(v.lateral, lane) - half, hi = Math.max(v.lateral, lane) + half;
    const scanS = pc.stallScan + (u * u) / (2 * brakeD);
    for (const c of traffic) {
      if (c.ds <= 0 || c.space > scanS || !isStill(c, pc)) continue;
      const f = occupied(c, pc);
      if (c.lateral + f.lat <= lo || c.lateral - f.lat >= hi) continue;
      if (!still || c.ds < still.ds) still = c;
    }
  }
  if (pc.dodge && mode !== 'pass' && still && !spinning && !backup && u > pc.waitSpeed && !stall && still.space > pc.crawlRoom + skewRoom(still, pc)) {
    const stopped = still;
    const chain = chainOf(stopped), head = chain[chain.length - 1], ids = new Set(chain.map((c) => c.id));
    const nose = Math.abs(Math.sin(stopped.rel || 0)) > Math.sin(pc.obstacleAngle) ? Math.sign(Math.sin(stopped.rel)) : 0;
    let best = null;
    for (const sd of [1, -1]) {
      const x = bypassX(chain, sd);
      if ((v.lateral - stopped.lateral) * sd < -pc.crawlCross) continue; // 멈춘 차를 가로질러 반대쪽으로 가지 않는다
      if (Math.abs(x) > limit || !dodgeFree(x, ids, head) || dodgeCap(v, traffic, x, lane, brakeD, cfg, pc) < u) continue; // 지금 속도에서 (필요하면 제동하며) 비켜 끝낼 수 있어야
      const score = Math.abs(x - v.lateral) + (sd === nose ? 100 : 0); // 덜 옮기는 쪽, 틀어진 차는 꼬리 쪽
      if (!best || score < best.score) best = { sd, score, x };
    }
    if (best) { mode = 'pass'; target = head.id; side = best.sd; modeTick = tick; dodge = true; crawl = false; wait = null; stall = 0; crawlX = best.x; }
  }
  // 선제 우회 중 우회 줄이 막히면: 아직 비켜 지나가지 못한(줄 맨 앞이 앞에 있음) 경우 접는다 → 따라가기·기다림 규칙이 세운다
  if (mode === 'pass' && dodge) {
    const t = find(target);
    const first = traffic.find((c) => c.id === (stopped && stopped.id)) || t;
    const ids = new Set(chainOf(first).map((c) => c.id)); ids.add(target);
    // 접을 때 목표 라인을 지금 실제 옆 거리까지 되돌린다(막힌 줄 쪽으로 더 가지 않음, backDelay 동안 그 자리 유지 → 그 뒤 기본 라인으로)
    // 비켜 끝낼 수 없게 됐을 때(예상보다 늦음, 여유 dodgeSlack 배 거리로 봐도 지금 속도가 상한 넘음)도 접는다
    if (t && t.ds > 0 && (!dodgeFree(crawlX, ids, t) || dodgeCap(v, traffic, crawlX, lane, brakeD, cfg, pc, pc.dodgeSlack) < u)) { mode = 'back'; modeTick = tick; target = null; dodge = false; if (Math.abs(v.lateral) < Math.abs(lane)) lane = clampLane(v.lateral); }
    else { wait = null; stall = 0; }
  }
  // 너무 가까이(빈 거리 crawlRoom 미만, 옆으로도 겹침) 서 있으면 돌아 나갈 수 없다: 뒤가 비었으면(backRoom) 곧게 천천히 물러난다(backup, 최대 backTime)
  const rearGap = traffic.reduce((m, c) => (c.ds < 0 && Math.abs(c.lateral - v.lateral) < pc.bodyWidth + pc.crawlSide ? Math.min(m, -c.space) : m), Infinity);
  const tight = stopped && Math.abs(stopped.lateral - v.lateral) < occupied(stopped, pc).lat + pc.bodyWidth / 2 + pc.crawlSide; // 틀어진 차는 옆으로 넓다
  const room0 = stopped ? pc.crawlRoom + skewRoom(stopped, pc) : 0; // 돌아 나갈 빈 거리 (틀어진 차는 더)
  if (backup) backup = stopped && wait && tight && stopped.space < room0 + 0.5 && rearGap > pc.backStop && backup < pc.backTime * steps ? backup + 1 : 0;
  if (mode !== 'pass' && wait && stall >= pc.stallTime * steps && tight && stopped.space < room0) {
    if (!backup && rearGap >= pc.backRoom && !spinning) backup = 1;
  } else if (mode !== 'pass' && wait && stall >= pc.stallTime * steps && !backup) {
    // 멈춘 줄 전체를 한 번에 돈다: 멈춘 차 앞으로 같은 줄(옆 거리 laneWidth 안)·느린 차(crawlSpeed + 1 미만)·바로 앞(빈 거리 queueGap 안)을 차례로 따라가 줄 맨 앞(head)을 찾는다.
    //   우회 라인 = 줄에서 가장 바깥 차 옆 ± offset. 그 라인은 줄 맨 앞 앞 crawlFront 까지 비어야 한다 → 이미 누가 돌고 있으면 그 뒤에서 기다린다(한 번에 한 줄씩)
    const chain = chainOf(stopped);
    const head = chain[chain.length - 1];
    const ids = new Set(chain.map((c) => c.id));
    const queueFree = (x) => traffic.every((c) => ids.has(c.id) || !(c.ds >= -pc.clearBack && c.ds <= head.ds + pc.crawlFront && Math.abs(c.lateral - x) < pc.laneWidth && !(c.ds < 0 && c.speed < pc.crawlSpeed + 2))) && laneFree(x, stopped, true);
    let best = null;
    // 틀어진 멈춘 차는 다시 출발하면 앞(코 쪽)으로 움직인다: 양쪽이 다 비었으면 꼬리 쪽으로 돈다
    const nose = Math.abs(Math.sin(stopped.rel || 0)) > Math.sin(pc.obstacleAngle) ? Math.sign(Math.sin(stopped.rel)) : 0;
    for (const sd of [1, -1]) {
      // 줄에서 가장 바깥 차 상자 옆면(틀어진 차는 넓게) + 내 폭 절반 + 옆 여유 (나란한 차면 옆 거리 ± offset 과 같다)
      const x = bypassX(chain, sd);
      if ((v.lateral - stopped.lateral) * sd < -pc.crawlCross) continue; // 멈춘 차를 가로질러 반대쪽으로 가지 않는다
      if (Math.abs(x) > limit || !queueFree(x)) continue;
      const score = Math.abs(x - v.lateral) + (sd === nose ? 100 : 0);
      if (!best || score < best.score) best = { sd, score, x };
    }
    if (best) { mode = 'pass'; target = head.id; side = best.sd; modeTick = tick; crawl = true; wait = null; stall = 0; backup = 0; crawlX = best.x; }
  }
  // 2-3b-2b. 직선 전 바깥쪽 준비 또는 제동 전 안쪽 방어를 한 번만 선택한다.
  // 공격·방어 모두 옆차·정지차보다 낮은 우선순위. 상대의 좌우 움직임을 쫓지 않는다.
  const passRun = c => Math.min(pc.passRunMax, u * (c.ds + pc.done) / Math.max(u - c.speed, pc.passGain));
  let tactic = plan.tactic;
  let defendRetry = plan.defendRetry || 0;
  let defenseReady = null;
  const defenseStyle = style || AI_STYLES.balanced;
  const defendFor = (trial ? 1.8 : 2.4) * steps;
  const defendCooldown = 8 * steps;
  const open = (x, other) => Math.abs(x) <= limit && laneFree(x, other) &&
    !traffic.some(c => c.ds < 0 && Math.abs(c.lateral - x) < pc.laneWidth &&
      c.speed > u && -c.space < (c.speed - u) * pc.dodgeRear);
  // 일반 직선 추월과 별개인 출구 계획(제안): 같은 라인을 유지하고, 다시 시도하기 전에 한 코너를 비운다.
  const kAt = s => track.curvature[poseAt(track, s).index];
  const bendNow = kAt(v.s);
  const exitOpen = (x, t, frontTime = 1.6) => open(x, t) && traffic.every(c => {
    if (c.id === t.id) return true;
    const f = occupied(c, pc);
    const closeLat = c.lateral > Math.min(v.lateral, x) - f.lat - 1.6 && c.lateral < Math.max(v.lateral, x) + f.lat + 1.6;
    return !closeLat || c.ds < -pc.clearBack - Math.max(0, c.speed - u) * 2 ||
      c.ds > Math.max(t.ds, 0) + pc.clearFront + Math.max(0, u - c.speed) * frontTime;
  });
  // 현재 속도에서 정지하는 거리 대신 실제 코너 목표 속도까지의 거리.
  // 이미 코너·제동에 들어갔거나, 한 번 자리잡을 시간도 없으면 방어하지 않는다.
  const earlyDefenseLane = (rear) => {
    if (!style || u < 34 || Math.abs(bendNow) > pc.startCurv * 0.8) return 0;
    const closing = rear.speed - u;
    const horizon = Math.min(170, u * 2.8);
    for (let dist = 4; dist <= horizon; dist += 4) {
      const k = kAt(v.s + dist);
      if (Math.abs(k) <= pc.startCurv) continue;
      const side = Math.sign(k);
      if (dist < u * 1.05 || side * kAt(v.s + dist + 12) <= pc.startCurv) return 0;
      const lane = side * 1.5;
      if (freeTarget(track, P, v, u, cfg, pace, lane) < u) return 0;
      // 내 차와 뒤차가 제동 지점에 닿는 시간 차: 이미 옆으로 빠진 차를 뒤늦게 막는 대신,
      // 아직 후방에 있을 때 접근을 예상한다. 둘 다 같은 안전 속도 추정식으로 비교한다.
      const time = 0.85;
      const self = freeTarget(track, P, { s: v.s + u * time }, u, cfg, pace, lane);
      const next = freeTarget(track, P, { s: v.s + rear.ds + rear.speed * time }, rear.speed, cfg, pace, rear.lateral);
      const gain = Math.max(closing, Math.min(rear.speed, next) - Math.min(u, self));
      return gain >= style.defenseClose && rear.ds + gain * (dist / u + 1.2) > -17 ? lane : 0;
    }
    return 0;
  };
  if (exit && mode === 'pass' && !crawl && !dodge) {
    const t = find(target);
    const separated = (v.lateral - t.lateral) * exit.side >= pc.sideRoom + 0.15;
    if (spinning || still || wait || tuck || u < 18 || !t.aligned || t.speed < 15 ||
        Math.abs(exit.lane - t.lateral) < pc.sideRoom + 0.4 || !exitOpen(exit.lane, t) || (!separated && t.ds <= pc.sideLen + 1.6) ||
        (t.ds > pc.abortAhead && curveAhead(track, v.s + 42, Math.max(42, brakeLook - 42)).kMax > 0.014)) {
      mode = 'back'; target = null; modeTick = tick;
      // 가려던 줄이 닫혔으면 그쪽으로 더 들어가지 않는다. 페달의 안전 상한은 기존 경로가 맡는다.
      lane = clampLane(v.lateral);
    }
  }
  if (exit && (mode !== 'pass' || crawl || dodge)) { exit = null; exitRetry = tick + 5 * steps; }
  if (mode === 'stage' || mode === 'defend') {
    const t = find(tactic.id);
    const prep = mode === 'stage';
    if (!t || spinning || still || !t.aligned || t.speed <= pc.stopSpeed || u < 20 ||
        (prep ? tick - modeTick > (tactic.lookahead ? 2.0 : 5) * steps || t.ds > 26 || t.ds < -pc.done ||
          !(tactic.lookahead ? exitOpen(tactic.lane, t) : open(tactic.lane, t)) :
          tick - modeTick >= defendFor || t.ds >= -pc.sideLen || !exitOpen(tactic.lane, t))) {
      mode = 'back'; modeTick = tick;
    } else if (prep && u - t.speed > pc.close && t.ds > 0 && Math.abs(tactic.lane - t.lateral) >= pc.laneWidth &&
               (!tactic.lookahead || Math.abs(v.lateral - t.lateral) >= pc.sideRoom) &&
               curveAhead(track, v.s, brakeLook + passRun(t)).kMax <= pc.startCurv) {
      mode = 'pass'; target = t.id; side = Math.sign(tactic.lane - t.lateral); modeTick = tick;
    }
  }
  // An abandoned move cannot immediately restart on the same car as the
  // line recentres. Other opponents and emergency evasions are not penalised.
  if (trial && plan.mode === 'pass' && mode === 'back' && !plan.crawl && !plan.dodge) {
    const attempted = find(plan.target);
    if (attempted && attempted.ds > -pc.done) {
      retryTarget = attempted.id;
      retryUntil = tick + gates.retryTicks;
    }
  }
  if ((mode === 'line' || mode === 'stage') && tick >= exitRetry && u >= 22 && u < 48 &&
      !still && !wait && !tuck && !spinning && !backup && Math.abs(v.lateral) < 3) {
    const f = find(mode === 'stage' ? tactic.id : lead?.id);
    const inside = Math.sign(bendNow);
    const k = Math.abs(bendNow);
    // 감기는 쪽이나 꼭짓점에 늦게 파고들지 않는다. 같은 코너 안에서 앞으로 확실하게 펴질 때만 선택한다.
    if (f && f.id !== retryTarget && f.aligned && f.ds >= 11 && f.ds <= 26 && f.speed >= 18 &&
        Math.abs(f.rel || 0) < 0.27 && k > pc.startCurv && k < 0.032 &&
        Math.abs(kAt(v.s + 36)) < k * 0.60 && inside * kAt(v.s + 24) > -0.002 &&
        curveAhead(track, v.s + 42, Math.max(40, brakeLook - 42)).kMax <= 0.012 &&
        u >= f.speed + 2.1) {
      const covered = inside * f.lateral >= 0.6;
      const sd = covered ? -inside : inside;
      const x = f.lateral + sd * (pc.offset + 0.6);
      const needed = Math.max(0, pc.sideRoom + 0.2 - sd * (v.lateral - f.lateral));
      const closing = Math.max(0.5, u - f.speed);
      const laneSpeed = freeTarget(track, P, v, u, cfg, pace, x);
      const frontRoom = f.ds - pc.sideLen - 1.6;
      const canShift = frontRoom > closing * (0.5 + needed / pc.rate);
      if (canShift && sd * (f.lateral - v.lateral) < 1.2 && exitOpen(x, f) && laneSpeed - f.speed >= 1.1 &&
          freeTarget(track, P, { s: v.s + 36 }, u, cfg, pace, x) > f.speed + 3) {
        const frontSpeed = Math.max(f.speed, f.rate || 0);
        const headroom = freeTarget(track, P, { s: v.s + f.ds }, f.speed, cfg, pace, f.lateral) - frontSpeed;
        // 출구를 먼저 차지해도 상대가 같은 진행 속도를 낼 수 있으면 밀어 넣지 않는다.
        // 앞차가 가속한다고 가정하고 같은 물리 한계·각 줄의 예상 코너 속도로 비교한다.
        let projected = false;
        if (style && headroom < 2.7) {
          const horizon = 0.85;
          const accelBound = speed => P.engineAccel * Math.max(0, 1 - (speed / P.vmax) ** 2) * horizon;
          const ourS = v.s + u * horizon, theirS = v.s + f.ds + f.speed * horizon;
          const ours = Math.min(u + accelBound(u), freeTarget(track, P, { s: ourS }, u, cfg, pace, x));
          const theirs = Math.max(frontSpeed, Math.min(frontSpeed + accelBound(frontSpeed),
            freeTarget(track, P, { s: theirS }, f.speed, cfg, pace, f.lateral)));
          // 같은 속력이라도 안쪽 주행선의 실제 진행 거리는 다르다.
          const advance = (speed, s, line) => speed / Math.max(0.8, 1 - kAt(s) * line);
          projected = advance(ours, ourS, x) - advance(theirs, theirS, f.lateral) >= 1.8;
        }
        if (headroom >= 2.7 || projected) {
          const n = plan.cornerReady?.id === f.id && plan.cornerReady.side === sd ? plan.cornerReady.ticks + 1 : 1;
          const time = projected ? Math.max(style.corner, style.press / 4, 0.07) : style?.corner || 0;
          if (n >= time * steps) {
            mode = 'pass'; target = f.id; side = sd; modeTick = tick;
            exit = Object.freeze({ lane: x, side: sd, kind: covered ? 'cutback' : 'inside' });
          } else {
            fail(trace, 'corner-observation');
            cornerReady = Object.freeze({ id: f.id, side: sd, ticks: n });
          }
        } else fail(trace, 'exit-gain');
      } else if (trace) {
        if (!canShift) fail(trace, 'shift-time');
        if (Math.abs(x) > limit) fail(trace, 'corridor-width');
        else if (!exitOpen(x, f)) fail(trace, 'exit-blocked');
        if (laneSpeed + cfg.brakeBand < u) fail(trace, 'anticipated-brake');
        else if (laneSpeed - f.speed < 1.1 || freeTarget(track, P, { s:v.s+36 }, u, cfg, pace, x) <= f.speed + 3)
          fail(trace, 'exit-gain');
      }
    } else if (trace && f && f.aligned && f.ds >= 11 && f.ds <= 26 && k > pc.startCurv) {
      if (u < f.speed + 2.1) fail(trace, 'approach-speed');
      if (Math.abs(kAt(v.s + 36)) >= k * 0.6 || inside * kAt(v.s + 24) <= -0.002 ||
          curveAhead(track, v.s + 42, Math.max(40, brakeLook - 42)).kMax > 0.012)
        fail(trace, 'corner-exit-geometry');
    }
  }
  if (mode === 'line' && u >= 25 && tick - dirTick > 3 * steps && Math.abs(v.lateral) < 1.5 &&
      !still && !wait && !tuck && !spinning && !backup) {
    const front = lead && find(lead.id);
    const rear = traffic.find(c => c.ds < 0 && c.aligned);
    const bend = track.curvature[poseAt(track, v.s).index];
    // 직선이 열리는 코너 출구에서 앞차 너머까지 열려 있으면, 가속할 공간부터 확보한다.
    if (front && front.ds > pc.sideLen && front.ds < 18 && front.speed < u + 2 && front.speed > 20 &&
        Math.abs(bend) > pc.startCurv && (Math.abs(bend) > 0.012 || front.space < cfg.followSpace + 1.5) &&
        curveAhead(track, v.s + 42, 390).kMax <= pc.startCurv) {
      const x = -Math.sign(bend) * pc.offset;
      const blocked = traffic.some(c => c.ds > front.ds && c.ds < front.ds + 18 && Math.abs(c.lateral - front.lateral) < pc.laneWidth);
      if (!blocked && open(x, front) && Math.abs(x - front.lateral) >= pc.laneWidth) {
        mode = 'stage'; modeTick = tick; tactic = Object.freeze({ id: front.id, lane: x });
      }
    }
    // Never instigate a block inside a moving train; the running line is
    // faster for everyone and an occupied flank always has priority.
    const boxed = trial && rear && traffic.some(c => c.id !== rear.id && c.aligned && Math.abs(c.ds) < 22);
    if (!boxed && mode === 'line' && rear && rear.ds < -10 && rear.ds >= -28 &&
        Math.abs(rear.lateral - v.lateral) <= 1 && rear.speed >= u - 0.15 &&
        Math.abs(rear.rel || 0) <= 0.16 && tick >= defendRetry) {
      // 직선·조기 방어 모두 같은 상대를 관찰한 뒤 같은 안전 관문을 통과한다.
      // 도로 조건이 바뀌어도 이동 방향을 바꾸거나 관찰/재시도 제한을 건너뛰지 않는다.
      const prior = plan.defenseReady;
      const n = Math.min(steps, prior?.id === rear.id ? prior.ticks + 1 : 1);
      const closing = rear.speed - u;
      const frontCap = front ? Math.max(0, front.speed) ** 2 +
        2 * P.brakeDecel * cfg.brakeMargin * Math.max(0, front.space - cfg.followSpace) : Infinity;
      let x = 0, early = false;
      if (n >= steps * Math.max(0.10, defenseStyle.corner) && (!front || front.ds >= 24) &&
          u * u <= frontCap && rear.ds + Math.max(0, closing) * 1.8 <= -(pc.sideLen + 2)) {
        if ((!front || front.ds > 30) && rear.ds > -24 && rear.speed > u + 1 && closing >= defenseStyle.defenseClose &&
            Math.abs(rear.lateral - v.lateral) < 0.9 && u > 40 && Math.abs(bend) < pc.startCurv &&
            curveAhead(track, v.s, brakeLook).kMax <= pc.startCurv) {
          const turn = curveAhead(track, v.s + brakeLook, 120);
          const lane = turn.inside * 1.5;
          if (lane && turn.kMax > pc.startCurv && open(lane, null) && exitOpen(lane, rear)) x = lane;
        }
        if (!x) {
          const lane = earlyDefenseLane(rear);
          if (lane && exitOpen(lane, rear)) { x = lane; early = true; }
        }
      }
      if (x) {
        mode = 'defend'; modeTick = tick;
        defendRetry = tick + defendCooldown;
        tactic = Object.freeze({ id: rear.id, lane: x, ...(early ? { early } : {}) });
      } else defenseReady = Object.freeze({ id: rear.id, ticks: n });
    }
  }
  if (defendRetry && tick >= defendRetry) defendRetry = 0;
  // Internal exit-preparation arm, disabled in B/C/D. This only claims a
  // measured empty lane on an opening bend; the ordinary straight/clearance
  // gate still controls when the staging decision can turn into an overtake.
  if (gates?.exitPrep && mode === 'line' && blk && matchedTicks >= style.formationTicks &&
      !spinning && !wait && !tuck && !backup && !still && tick >= exitRetry && blk.id !== retryTarget &&
      tick - dirTick > 3 * steps && u >= 25 && u < 48 && Math.abs(v.lateral) < 1.5 &&
      blk.ds >= 14 && blk.ds <= 26 && blk.aligned && blk.speed >= 20 &&
      Math.abs(blk.rel || 0) < 0.22) {
    const k = Math.abs(bendNow);
    if (k > pc.startCurv && k < 0.028 && Math.abs(kAt(v.s + 24)) < k * 0.76 &&
        Math.sign(bendNow) * kAt(v.s + 24) >= -0.001 &&
        curveAhead(track, v.s + 28, 85).kMax <= pc.startCurv) {
      const accel = P.engineAccel * Math.max(0, 1 - (u / P.vmax) ** 2);
      let best = null;
      for (const sd of [1, -1]) {
        const x = blk.lateral + sd * (pc.offset + 0.4);
        const shiftTime = 0.45 + Math.abs(x - v.lateral) / pc.rate;
        const free = blk.ds - pc.sideLen - 1.6;
        // Assume the leader doesn't accelerate and we can deliver all
        // available power; reject if even this upper closing distance is
        // unsafe before the wheels have cleared the other car's lane.
        const closing = Math.max(0, u - blk.speed) * shiftTime + 0.5 * accel * shiftTime ** 2;
        if (free <= closing) { fail(trace, 'shift-time'); continue; }
        if (!exitOpen(x, blk)) { fail(trace, Math.abs(x) > limit ? 'corridor-width' : 'exit-blocked'); continue; }
        const now = freeTarget(track, P, v, u, cfg, pace, x);
        const ahead = freeTarget(track, P, { s:u * 0.65 + v.s }, u, cfg, pace, x);
        if (now < u || ahead < blk.speed + 2) {
          fail(trace, now < u ? 'anticipated-brake' : 'exit-gain');
          continue;
        }
        const score = ahead - Math.abs(x - v.lateral) * 0.6;
        if (!best || score > best.score) best = { x, score };
      }
      if (best) {
        mode = 'stage'; modeTick = tick;
        tactic = Object.freeze({ id: blk.id, lane: best.x, lookahead: true });
        fail(trace, 'exit-prepared');
      }
    } else fail(trace, 'corner-exit-geometry');
  }
  // 2) 추월 시작: 막힌 상태가 press 초 이어졌고, 직선·완만한 곳, 빈 줄이 있을 때만
  const curvature = track.curvature[poseAt(track, v.s).index];
  const room = pc.sideRoom + (Math.abs(curvature) > 0.01 ? pc.cornerRoom : 0);
  if (mode === 'back' && (recoveryV3 || trace)) {
    const holdDelay = tick - modeTick < pc.backDelay * steps;
    const flank = traffic.some(c => Math.abs(c.ds) < pc.backClear &&
      c.lateral > Math.min(lane, 0) - room - pc.sideSlack &&
      c.lateral < Math.max(lane, 0) + room + pc.sideSlack &&
      Math.abs(c.lateral - v.lateral) > 0.5);
    const blocked = aheadBlocked(lane, 0);
    const basePose = poseAt(track, v.s);
    const rel = Math.abs(wrapAngle(v.heading - basePose.heading));
    const normal = v.surface === 'asphalt' && v.started && u >= pc.minSpeed && !spinning &&
      !wait && !tuck && !backup && !crawl && !dodge && rel < 0.22 && Math.abs(v.yaw || 0) < 0.20;
    const sweptRisk = returnSweep(track, P, v, lane, traffic, room, limit, u, pc, cfg);
    const laneViable = normal && Math.abs(lane) <= limit - 0.1 &&
      Math.abs(v.lateral - lane) <= 0.24 && Math.abs(v.steer || 0) <= 0.18 &&
      !traffic.some(c => Math.abs(c.ds) < pc.sideLen &&
        Math.abs(c.lateral - lane) < room);
    const cleared = !holdDelay && !flank && !blocked;
    const release = recoveryV3 === 'C' && normal && !holdDelay && !flank && blocked && !sweptRisk &&
      Math.abs(curvature) <= pc.startCurv; // do not relax a technical corner
    if (recoveryV3 === 'D' && !cleared && !holdDelay && laneViable && Math.abs(lane) > pc.deadband &&
        tick - dirTick >= pc.hold * steps) {
      const old = plan.offsetHold;
      // One home for this episode; don't repeatedly reset it or sweep across
      // a neighboring vehicle. Live squeeze logic can still evict the hold.
      offsetHold = old && Math.abs(old.lane - lane) <= 0.24 ? old :
        Object.freeze({ lane, startTick: tick });
    }
    recovery = { state: release || cleared ? 'returning' : offsetHold ? 'adopted' : normal ? 'holding' : 'fallback',
      holdDelay, flank, aheadBlocked: blocked, sweptRisk, laneViable,
      released: !!release, adopted: !!offsetHold, rivalEligible: !!blk && blk.id !== retryTarget,
      passDeniedByBack: false, actualLateral: v.lateral, planLane: lane,
      leader: blk?.id ?? lead?.id ?? null, leaderSpace: lead?.space ?? null };
  }
  const settledReturn = gates?.returnBeforeRetry === false && mode === 'back' && !wait && !tuck && !backup &&
    v.surface === 'asphalt' && v.started && tick - modeTick >= (pc.backDelay + 0.2) * steps &&
    Math.abs(v.lateral - lane) <= 0.24 && Math.abs(v.steer || 0) <= 0.18 &&
    Math.abs(v.yaw || 0) < 0.12 && Math.abs(bendNow) < pc.startCurv * 0.8;
  const lookFromOffset = !!offsetHold && Math.abs(curvature) < pc.startCurv * 0.8 &&
    tick - offsetHold.startTick >= 12;
  const canSearch = !trial || mode === 'line' || settledReturn || lookFromOffset;
  // Run the forward search at 5 Hz. Before the next sample all regular
  // safety/abort decisions still run at the full 60Hz. Respect actual
  // settled direction, and do not steer across an adjacent train member.
  let predictiveTarget = mode === 'pass' ? plan.predictiveTarget ?? null : null;
  if (style?.predictive && tick % 12 === 0 && canSearch && (mode === 'line' || lookFromOffset) &&
      v.started && v.surface === 'asphalt' && u>=pc.minSpeed && !spinning && !wait && !still && !tuck && !backup &&
      Math.abs(curvature)<=pc.startCurv && Math.abs(v.steer || 0) < .35 && sight?.accel != null &&
      v4Front?.id !== retryTarget && v4Front.speed>pc.minSpeed*.7 && Math.abs(v4Front.rel||0)<.20) {
    let best = null;
    for (const sd of [1,-1]) {
      const f = v4Front, x = f.lateral + sd*pc.offset;
      if ((v.lateral - f.lateral)*sd < -.6 || !open(x,f)) continue;
      const pred = predictV4Pass(P,v,f,sight,observedWake,cfg,pc,x,pace);
      if (!pred || !v4Runway(track,P,v,cfg,pc,pace,x,pred)) continue;
      // Reserve the proposed lane through nose clearance, not the centre
      // lane past the rest of the pack. Allow a peer to stay on its OWN
      // lane only if its observed footprint does not sweep across ours.
      const occupiedExit = traffic.some(c => {
        if (c.id===f.id) return false;
        const drift = Math.sin(c.rel || 0)*Math.max(0,c.rate ?? c.speed)*Math.min(pred.time,1.5);
        const min = Math.min(c.lateral,c.lateral+drift), max = Math.max(c.lateral,c.lateral+drift);
        const margin = Math.max(pc.sideRoom,occupied(c,pc).lat + pc.bodyWidth/2 + .35);
        if (min>=x+margin || max<=x-margin) return false;
        if (c.ds<0) return -c.ds < pc.clearBack + Math.max(0,c.speed-u)*Math.min(pred.time,2.5);
        return !c.aligned || c.ds + Math.max(0,c.speed)*pred.time - pred.run < pc.clearFront;
      });
      if (occupiedExit) continue;
      const cost = Math.abs(x-v.lateral);
      if (!best || cost<best.cost) best = { cost,sd };
    }
    if (best) {
      mode='pass'; target=v4Front.id; side=best.sd; modeTick=tick;
      predictiveTarget=target; fail(trace,'predictive-single');
    }
  }
  if (mode !== 'pass' && mode !== 'defend' && mode !== 'stage' && !spinning &&
      (canSearch || trace && recovery)) {
    // 추월을 끝낼 직선이 남았는지: 앞차 앞 done m 까지 가는 동안 달릴 거리(지금 다가가는 속도, 최소 passGain) + 제동 거리
    const run = blk ? passRun(blk) : 0;
    const decisionTime = (style?.press ?? pc.press) * (trial && style.late && v.lap >= 7 ? 0.8 : 1);
    const enough = blk && blk.id !== retryTarget && press >= decisionTime * steps;
    const bend = enough ? curveAhead(track, v.s, brakeLook + run) : null;
    if (trace && blk) {
      if (blk.id === retryTarget) fail(trace, 'same-target-retry');
      else if (!enough) fail(trace, 'closing-window');
      else if (bend.kMax > pc.startCurv) fail(trace, 'corner-entry');
    }
    if (bend && bend.kMax <= pc.startCurv) {
      const { inside } = bend;
      let best = null;
      for (const sd of [1, -1]) {
        const x = blk.lateral + sd * pc.offset;
        if (Math.abs(x) > limit) { fail(trace, 'corridor-width'); continue; }
        if (!laneFree(x, blk)) { fail(trace, 'side-occupied'); continue; }
        // Reuse the same lane/width/fast-rear gates. An adopted lane cannot
        // be an excuse to cross the leader's path or start a second weave.
        if (lookFromOffset && sd * (v.lateral - blk.lateral) < -0.5) {
          fail(trace, 'offset-cross');
          continue;
        }
        if ((settledReturn && sd * (v.lateral - blk.lateral) < -0.5) ||
            (lookFromOffset && Math.abs(x - v.lateral) > pc.deadband)) {
          const shift = 0.5 + Math.abs(x - v.lateral) / pc.rate;
          const availableDrive = P.engineAccel * Math.max(0, 1 - (u / P.vmax) ** 2);
          const closing = Math.max(0, u - blk.speed) * shift + 0.5 * availableDrive * shift ** 2;
          if (blk.ds - pc.sideLen - 1.6 < closing) { fail(trace, 'shift-time'); continue; }
        }
        const frontTime = gates?.strictCorridor === false && press >= pc.press * steps ? 1.3 : 1.6;
        if (style && (trial || press < pc.press * steps) && !exitOpen(x, blk, frontTime)) {
          if (trace) {
            const rear = traffic.some(c => c.ds < 0 && Math.abs(c.lateral - x) < pc.laneWidth &&
              c.speed > u && -c.space < (c.speed - u) * pc.dodgeRear);
            fail(trace, rear ? 'rear-approach' : 'exit-blocked');
          }
          continue;
        }
        // 덜 옮기는 쪽, 같으면 다음 굽은 곳 안쪽(1m 가산), 그래도 같으면 + 쪽
        const score = Math.abs(x - v.lateral) - (sd === inside ? 1 : 0);
        if (!best || score < best.score) best = { sd, score };
      }
      if (best && canSearch) { mode = 'pass'; target = blk.id; side = best.sd; modeTick = tick; }
      else if (best && recovery) recovery.passDeniedByBack = true;
    }
  }
  // 3) 이번 목표 라인(goal): 추월 중 = 앞차 옆 ± offset (그 줄이 막히면 지금 라인 유지),
  //    돌아가는 중 = 추월 끝 backDelay 뒤 기본 라인 0 (길이 막히면 기다림), 평소 = 0
  // 나란한 차와 둘 옆 거리: 직선 sideRoom, 반지름 100m 미만 코너는 cornerRoom 더
  let goal = 0;
  if (mode === 'pass') {
    const t = find(target);
    if (crawl || dodge) goal = clampLane(crawlX); // 우회 라인은 시작할 때 정한 줄 바깥 ± offset 그대로 (안전은 운전자의 겹침 감속이 맡는다)
    else {
      goal = clampLane(exit ? exit.lane : t.lateral + side * pc.offset);
      if (!laneFree(goal, t)) goal = lane;
    }
  } else if (mode === 'stage' || mode === 'defend') {
    goal = tactic.lane;
  } else if (mode === 'back') {
    const blocked = tick - modeTick < pc.backDelay * steps || traffic.some((c) => Math.abs(c.ds) < pc.backClear &&
      c.lateral > Math.min(lane, 0) - room - pc.sideSlack && c.lateral < Math.max(lane, 0) + room + pc.sideSlack && Math.abs(c.lateral - v.lateral) > 0.5) ||
      aheadBlocked(lane, 0);
    goal = recovery?.released ? 0 : blocked ? clampLane(offsetHold?.lane ?? lane) : 0;
  }
  // 3-1) 나란한 차 존중: 앞뒤 sideLen 안 차와 옆 거리 sideRoom 을 지키도록 목표 라인을 내 쪽으로 비킨다(서로 같은 규칙 → 조여 들어가지 않음).
  //      양쪽에 차가 있어 지킬 수 없으면 지금 라인을 유지한다. 비키는 움직임은 좌우 흔들기 제한(hold)보다 먼저다
  let lo = -limit, hi = limit, squeeze = null;
  for (const c of traffic) {
    // 코너 안쪽에서는 같은 진행 거리라도 실제 앞뒤 간격이 더 짧다.
    const inside = curvature * (v.lateral + c.lateral) / 2;
    const anticipate = !crawl && !dodge && c.aligned && c.speed > pc.stopSpeed &&
      inside > 0 && Math.abs(v.lateral - c.lateral) > 1.5;
    const sideLen = anticipate ? pc.sideLen / Math.max(0.75, 1 - inside) : pc.sideLen;
    if (Math.abs(c.ds) >= sideLen) continue;
    if ((crawl || dodge) && c.id === target && (v.lateral - c.lateral) * side > 0) continue; // 이미 우회 쪽에 있으면 멈춘 차는 우회 라인(± offset)으로 떨어져 있다
    if (v.lateral >= c.lateral) lo = Math.max(lo, c.lateral + room);
    else hi = Math.min(hi, c.lateral - room);
    if (c.ds > 0 && c.speed > pc.stopSpeed && (!squeeze || c.ds > squeeze.ds)) squeeze = c; // 멈춘 차 뒤로는 빠지지 않는다(끝없이 기다림)
  }
  let yieldNow = false;
  // 공간이 모자라면(양쪽 차·도로 끝) 라인은 그대로 두고, 나보다 앞선 나란한 차가 있으면 그 차 뒤로 빠진다
  if (lo > hi) { goal = lane; if (squeeze && !tuck) tuck = squeeze.id; }
  else if (lane >= lo - pc.sideSlack && lane <= hi + pc.sideSlack) goal = Math.max(Math.min(lane, lo), Math.min(Math.max(lane, hi), goal)); // 더 가까이만 안 감
  else { const g = Math.max(lo, Math.min(hi, goal)); yieldNow = Math.abs(g - lane) > 1e-9; goal = g; }
  // 양보한 직후 기본 라인으로 다시 조여 들어가지 않는다.
  if (mode === 'back' && yieldNow) modeTick = tick;
  if (yieldNow || lo > hi) offsetHold = null;
  // 4) 목표 라인을 rate 빠르기로 옮긴다. 시작한 방향과 반대로는 hold 초 뒤에만(좌우 흔들기 방지),
  //    나란한 차 쪽으로 sideRoom 안까지는 옮기지 않는다(밀어내기 금지). 멈추는 것은 언제나 된다
  const d = goal - lane, max = (yieldNow ? pc.yieldRate : crawl ? pc.crawlRate : dodge ? pc.dodgeRate : pc.rate) / steps;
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
  if (mode !== 'pass') dodge = false;
  if (trace) {
    if (recovery) trace.recovery = Object.freeze({ ...recovery, yielding: yieldNow || lo > hi,
      returning: recovery.state === 'returning' && !yieldNow && lo <= hi && Math.abs(lane) <= Math.abs(recovery.planLane),
      positionSettled: !!offsetHold, maneuver: mode === 'pass' && lookFromOffset ? 'new-pass' : null });
    trace.target = target ?? tactic?.id ?? trace.target;
    trace.attempted = mode === 'pass' && !crawl && !dodge &&
      (plan.mode !== 'pass' || plan.target !== target);
    if (plan.mode === 'pass' && !plan.crawl && !plan.dodge && mode !== 'pass') {
      const t = find(plan.target);
      if (t && t.ds < -pc.done) fail(trace, 'completion');
      else fail(trace, 'abort');
    }
    trace.hold = mode === 'back' ? 'lane-return' :
      retryTarget && retryTarget === trace.target ? 'same-target-retry' : null;
    trace.reason = trace.attempted ? 'attempt' : spinning ? 'spin' : mode === 'pass' ? 'already-passing' :
      mode === 'defend' ? 'defending' : mode === 'stage' ? 'preparing' :
      trace.hold ?? ['stationary-obstacle','corner-entry','rear-approach','side-occupied','corridor-width',
        'exit-blocked','queue-head-not-slower','leader-not-slower','anticipated-brake','shift-time',
        'insufficient-gain','unstable-approach','approach-speed','closing-window','exit-gain',
        'corner-exit-geometry','corner-observation','low-speed','outside-range','no-lead'].find(x => trace.reasons.has(x)) ?? 'clear';
  }
  return Object.freeze({ mode, lane, target, side, dir, dirTick, modeTick, held, press, tuck, wait, stall, crawl, backup, crawlX, jam, dodge,
    ...(retryTarget ? { retryTarget, retryUntil } : {}),
    ...(sight ? {sight} : {}),
    ...(predictiveTarget && mode==='pass' && target===predictiveTarget ? {predictiveTarget} : {}),
    ...(offsetHold && mode === 'back' ? { offsetHold } : {}),
    ...(trial && blk ? { frontSpeed: blk.speed, matchedTicks } : {}), tactic: mode === 'stage' || mode === 'defend' ? tactic : null, exit, exitRetry, ...(defendRetry ? { defendRetry } : {}), ...(defenseReady && mode === 'line' ? { defenseReady } : {}), ...(cornerReady ? { cornerReady } : {}) });
}

// AI 운전자 (drivers.js 와 같은 모양: peek / commit / next / release)
//   peek: 경기가 넘겨 준 자기 차 상태(view.state)·앞차(lead)·주변 차(traffic)로 이번 조작을 정한다(상태는 바꾸지 않음).
//   판단 기억은 입력 순번과 추월 상태(plan), 라인 복귀 비율(blend)이고, commit 때만 바꾼다 (경기가 입력 검사에 실패하면 그대로 남는다).
export function createAiDriver(carId, track, { carParams = DEFAULT_CAR, cfg = AI_BASIC, pace = 1, pass = AI_PASS, style = null, aiPolicy = null, difficulty = 'normal', competitionArm = null, competitionGates = null, onAiDecision = null } = {}) {
  if (!(Number.isFinite(pace) && pace > 0.5 && pace < 1.5)) throw new Error(`AI 속도 계수 오류: ${pace}`);
  let behavior = typeof style === 'string' && Object.hasOwn(AI_STYLES, style) ? AI_STYLES[style] : null;
  const v1 = aiPolicy === 'competition-v1';
  const v4 = aiPolicy === 'competition-v4';
  const recoveryV3 = v4 ? 'D' : aiPolicy === COMPETITION_V3_POLICIES.C ? 'C' : aiPolicy === COMPETITION_V3_POLICIES.D ? 'D' : null;
  const arm = aiPolicy === COMPETITION_V2_POLICIES.B ? (Object.hasOwn(COMPETITION_V2_POLICIES, competitionArm) ? competitionArm : 'B') :
    aiPolicy === COMPETITION_V2_POLICIES.C ? 'C' : aiPolicy === COMPETITION_V2_POLICIES.D ? 'D' : null;
  if (v1) {
    const settings = competitionSettings(carId, difficulty, cfg, behavior || AI_STYLES.balanced);
    cfg = settings.cfg;
    behavior = settings.style;
  } else if (arm || recoveryV3) {
    const settings = v2Settings(arm ?? 'B', carId, difficulty, cfg, behavior || AI_STYLES.balanced,
      recoveryV3 ? null : competitionGates);
    cfg = settings.cfg;
    behavior = recoveryV3 ? Object.freeze({ ...settings.style, recoveryV3, ...(v4 ? {predictive:true} : {}) }) : settings.style;
  }
  const report = typeof onAiDecision === 'function' ? onAiDecision : null;
  let nextDiagnostic = null;
  racingProfile(track, carParams, cfg, pace);
  // 주변이 비어도 급하게 레이싱 라인으로 꺾지 않는다. peek 반복은 기억을 바꾸지 않는다.
  let blend = 1, nextBlend = 1;
  let seq = 0;
  let plan = BASE_PLAN, pending = BASE_PLAN;
  const crawlCfg = Object.freeze({ ...cfg, lookBase: pass.crawlLook, lookPerSpeed: 0 });
  const driver = {
    type: 'ai',
    ...(v4 ? { policy: 'competition-v4' } : v1 ? { policy: 'competition-v1' } : recoveryV3 ? { policy: COMPETITION_V3_POLICIES[recoveryV3] } : arm ? { policy: COMPETITION_V2_POLICIES[arm], competitionArm: arm } : {}),
    carId,
    pace,
    get plan() { return plan; },
    peek({ tick, state, lead = null, traffic = null, effectiveParams: P = carParams, observedWake = null }) {
      // 정지 장애물(방향이 틀어진 멈춘 차)이 내 길에 있으면 같은 방향 앞차와 둘 중 감속 상한이 낮은 쪽을 앞차로 본다 (없으면 그대로)
      if (traffic) lead = lowerLead(lead, obstacleLead(state, traffic, plan.lane, pass), P, cfg);
      nextBlend = 0;
      const trace = report && { reasons: new Set(), target: null, opportunity: false, eligible: false };
      pending = traffic ? planPass(track, P, state, traffic, lead, plan, tick, pace, cfg, pass, behavior, trace, observedWake) : plan;
      if (trace) nextDiagnostic = Object.freeze({ tick, carId, target: trace.target,
        reason: trace.reason ?? 'no-lead', flags: Object.freeze([...trace.reasons]), mode: pending.mode,
        opportunity: trace.opportunity, eligible: trace.eligible, hold: trace.hold ?? null,
        attempted: !!trace.attempted, lane: pending.lane,
        ...(trace.recovery ? { recovery: trace.recovery } : {}) });
      // 기본 라인(중심선)을 달리는 동안은 2-3a 와 같은 앞차(lead)만 본다. 라인을 옮기는 중·옮긴 뒤에는 목표 라인 쪽 앞차도 본다
      let near = traffic && (pending.mode !== 'line' || pending.lane !== 0) ? laneLead(state, traffic, pending.lane, lead, P, cfg, pass) : lead;
      if (traffic) near = lowerLead(near, obstacleLead(state, traffic, pending.lane, pass), P, cfg);
      // 뒤로 빠지기(tuck): 그 차를 바로 앞차(빈 거리 0)로 보고 그 차보다 느리게 달린다
      const tc = pending.tuck && traffic.find((c) => c.id === pending.tuck);
      if (tc) near = { id: tc.id, space: 0, speed: Math.max(0, tc.speed) };
      // 멈춘 차 뒤에서 기다림: 그 차 뒤 stallSpace 에 선다 (followSpace 대신)
      if (pending.wait && near && near.id === pending.wait) near = { ...near, space: near.space - (pass.stallSpace - cfg.followSpace) - skewRoom(traffic.find((c) => c.id === near.id), pass) };
      // 물러나기: 코스 방향으로 펴며 후진 속도 backSpeed 까지만 제동(=후진)을 누른다
      if (pending.backup) {
        const rel = wrapAngle(state.heading - poseAt(track, state.s).heading); // 후진 중 조향 + 는 방향각을 줄인다 → 코스와 나란하게 펴며 물러남
        return makeInputFrame({ carId, tick, seq: seq + 1, steer: clamp(2 * rel, -1, 1), throttle: 0, brake: state.forward > -pass.backSpeed ? 1 : 0 });
      }
      // 멈춘 차 우회 중: 짧은 목표점으로 crawlSpeed 이하, 내 몸과 겹치는 앞차와는 crawlGap 을 남기고 선다
      if (pending.crawl) {
        let cap = pass.crawlSpeed;
        const brake = P.brakeDecel * cfg.brakeMargin;
        // 내 앞 모서리 중 그 차 쪽 모서리와 그 차 옆면 사이 옆 거리 (내 방향이 코스와 틀어진 만큼 모서리가 옆으로 나간다. 그 차는 코스 방향으로 봄)
        const here = poseAt(track, state.s), rel = wrapAngle(state.heading - here.heading), k = track.curvature[here.index];
        const mine = occupied({ rel }, pass);
        for (const c of traffic) {
          // 그 차는 실제 방향(rel)으로 차지하는 코스 방향 상자로 본다 (Codex v0.2.42 P2-2: 비스듬히 선 차의 옆면·앞뒤 끝)
          const f = occupied(c, pass);
          const dl = state.lateral - c.lateral, sg = dl >= 0 ? 1 : -1;
          const clear = sg * dl + sg * (pass.bodyLength / 2) * Math.sin(rel) - (pass.bodyWidth / 2) * Math.abs(Math.cos(rel)) - f.lat;
          // 코너 안쪽(옆 거리 쪽 반지름이 작음)에서는 실제 앞뒤 거리가 중심선 거리보다 짧다: 두 차 옆 거리 평균 반지름으로 고친다
          const space = c.ds * (1 - k * (state.lateral + c.lateral) / 2) - mine.lon - f.lon;
          if (space <= 0 || c.ds <= 0 || clear >= pass.crawlSide) continue;
          cap = Math.min(cap, Math.sqrt(2 * brake * Math.max(0, space - pass.crawlGap)));
        }
        const d = aiDecide(track, P, state, crawlCfg, pace, null, pending.lane, cap);
        // 저속이라 제동 여유(brakeBand 1m/s)를 두지 않고 상한을 넘으면 바로 제동 (앞으로 가는 중에만: 멈춘 뒤 제동은 후진이 된다)
        const over = state.forward > cap + 0.05 && state.forward > 0.05;
        return makeInputFrame({ carId, tick, seq: seq + 1, steer: d.steer, throttle: over ? 0 : d.throttle, brake: over ? 1 : d.brake });
      }
      // 선제 우회 중: 멈춘 차는 앞차로 보지 않고, 멈춘 차마다 '비켜 끝낼 수 있는 속도'와 '그 앞에 설 수 있는 속도' 중 큰 값을 상한으로 둔다.
      //   달리는 같은 방향 앞차(목표 라인 쪽 포함)는 그대로 따라간다
      if (pending.dodge) {
        const still = (id) => { const c = traffic.find((x) => x.id === id); return !!c && isStill(c, pass); };
        const moving = traffic.filter((c) => !isStill(c, pass));
        let ahead = laneLead(state, moving, pending.lane, lead && !still(lead.id) ? lead : null, P, cfg, pass);
        if (tc) ahead = near;
        // 비켜 끝낼 수 있는 속도까지만 (필요한 만큼만 감속). 끝낼 수 없게 되면 계획이 접는다 → 다음 계산부터 따라가기·기다림
        const cap = dodgeCap(state, traffic, pending.crawlX, pending.lane, P.brakeDecel * cfg.brakeMargin, cfg, pass);
        return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, P, state, cfg, pace, ahead, pending.lane, cap) });
      }
      // 뒤차 감지 경계, 정지·저속 차와 역방향 차는 기존 제한을 유지한다.
      let freedom = pending.mode === 'line' && !pending.wait && !pending.tuck ? Math.min(1, blend + DT) : 0;
      // 주변 목록 없이 앞차 요약만 받은 경우에도 가까운 차의 공간을 지킨다.
      if (!traffic && near) freedom = Math.min(freedom, clamp((near.space + CAR_SIZE.length - 50) / 50, 0, 1));
      if (traffic) for (const c of traffic) {
        const straightRoom = c.ds < 0 ? (-c.ds - 10) / 20 : (c.ds - 50) / 50;
        // 앞차가 충분히 옆이거나 1.5초 뒤에도 여유가 있으면 주행선부터 서서히 연다.
        // 페달의 앞차 안전 상한은 완화하지 않는다. 숫자는 모두 제안값이다.
        let room = straightRoom;
        if (c.ds > pass.sideLen && c.aligned && c.speed > 10) {
          const moving = clamp((c.speed - 10) / 15, 0, 1);
          const width = Math.abs(c.lateral - state.lateral);
          const sideRoom = clamp((width - 3) / 2, 0, 1) * clamp((c.ds - 10) / 20, 0, 1);
          const projected = c.space - Math.max(0, state.forward - c.speed) * 1.5;
          room = Math.max(room, moving * Math.max(sideRoom, clamp((projected - 18) / 25, 0, 1)));
        }
        freedom = Math.min(freedom, clamp(room, 0, 1));
      }
      nextBlend = freedom;
      return makeInputFrame({ carId, tick, seq: seq + 1, ...aiDecide(track, P, state, cfg, pace, near, pending.lane, Infinity, freedom) });
    },
    commit() {
      seq += 1; plan = pending; blend = nextBlend;
      if (nextDiagnostic) {
        const event = nextDiagnostic;
        nextDiagnostic = null;
        report(event);
      }
    },
    release() {},
  };
  driver.next = (view) => { const f = driver.peek(view); driver.commit(); return f; };
  return driver;
}
