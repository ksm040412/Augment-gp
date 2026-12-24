// 2-2b 팀별 AI 속도 계수 (PRD v1.8 263·265·271행).
//   7개 가상 팀을 상위 2대, 중위 3대, 하위 2대로 나눈다. 초기 목표 속도 계수는 1.00 / 0.97 / 0.94.
//   진행 계수(제안, PRD) 1전 0.92 · 2전 0.96 · 3~10전 1.00 과 난이도 계수 쉬움 0.95 · 보통 1.00 · 어려움 1.03 을 곱한다.
//   계수 1.00 = 증강이 하나도 없는 플레이어 차가 낼 수 있는 성능. 실제 속도에는 차 물리 한계를 그대로 적용한다.
// 계수는 경기 시작 전에 정해져 경기 내내 바뀌지 않는다. 순위·간격으로 속도를 바꾸지 않는다(러버밴딩 없음).
// 계수는 AI가 정하는 목표 속도에만 곱한다. 차 물리(엔진·그립·제동) 수치는 바꾸지 않는다
//   → 나중에 증강 보너스가 차 물리에 붙어도 계수와 두 번 곱해지지 않는다(PRD 271행 공정성).
// 화면 코드·난수·시계를 쓰지 않는다.

export const TIER_PACE = Object.freeze({ top: 1.00, mid: 0.97, low: 0.94 });
export const DIFFICULTY_PACE = Object.freeze({ easy: 0.95, normal: 1.00, hard: 1.03 });
export const DIFFICULTY_NAMES = Object.freeze({ easy: '쉬움', normal: '보통', hard: '어려움' });
export const SEASON_ROUNDS = 10;

// 7개 가상 팀 (이름·배정은 제안: 모두 지어낸 이름이며 실제 팀·상표가 아니다. 저장에는 id 만 쓴다. 차량 ID는 출발 칸과 무관하게 그대로 유지)
export const TEAMS = Object.freeze([
  { id: 'team-a', name: '크레스트윈드', tier: 'top', carId: 'car-1', style: 'balanced' },
  { id: 'team-b', name: '아이언헤론', tier: 'top', carId: 'car-2', style: 'attack' },
  { id: 'team-c', name: '문레이크', tier: 'mid', carId: 'car-3', style: 'reserved' },
  { id: 'team-d', name: '스톰페더', tier: 'mid', carId: 'car-4', style: 'attack' },
  { id: 'team-e', name: '오로라폭스', tier: 'mid', carId: 'car-5', style: 'balanced' },
  { id: 'team-f', name: '그레이릿지', tier: 'low', carId: 'car-6', style: 'attack' },
  { id: 'team-g', name: '솔트핀치', tier: 'low', carId: 'car-7', style: 'reserved' },
].map((t) => Object.freeze(t)));

// 진행 계수 (PRD 제안값): 1전 0.92, 2전 0.96, 3~10전 1.00
export function roundPace(round) {
  if (!Number.isInteger(round) || round < 1 || round > SEASON_ROUNDS) throw new Error(`경기 번호 오류: ${round}`);
  return round === 1 ? 0.92 : round === 2 ? 0.96 : 1.00;
}

// 팀 등급 × 진행 × 난이도. 소수 계산 흔들림을 없애려고 소수 넷째 자리로 맞춘다.
// 등급·난이도 이름은 표의 자체 속성만 받는다 (Codex v0.2.32 검토 P3: 'in' 은 constructor·toString 같은 상속 이름도 통과시켜 NaN 이 나왔다)
const own = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
export function aiPace(tier, round, difficulty) {
  if (!own(TIER_PACE, tier)) throw new Error(`팀 등급 오류: ${tier}`);
  if (!own(DIFFICULTY_PACE, difficulty)) throw new Error(`난이도 오류: ${difficulty}`);
  return Math.round(TIER_PACE[tier] * roundPace(round) * DIFFICULTY_PACE[difficulty] * 1e4) / 1e4;
}

export function teamOf(carId) {
  return TEAMS.find((t) => t.carId === carId) || null;
}
