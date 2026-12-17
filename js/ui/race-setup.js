// 2-2b 경기 설정 (경기 번호·난이도) 읽기 (순수, 제안).
//   시즌 화면(대진·난이도 선택)은 아직 없다(5단계). 지금은 기본 1전·보통이고,
//   계수를 실제로 비교해 볼 수 있게 주소 뒤 &round=1~10, &diff=easy|normal|hard 로만 바꾼다.
//   잘못된 값은 기본값으로 둔다(화면이 멈추지 않게).
import { DIFFICULTY_PACE, DIFFICULTY_NAMES, SEASON_ROUNDS, TEAMS, aiPace } from '../sim/teams.js';

export const RACE_SETUP_DEFAULT = Object.freeze({ round: 1, difficulty: 'normal' });

export function parseRaceSetup(params) {
  const get = (k) => (params && typeof params.get === 'function' ? params.get(k) : null);
  const r = get('round');
  const round = r !== null && /^\d{1,2}$/.test(r) && +r >= 1 && +r <= SEASON_ROUNDS ? +r : RACE_SETUP_DEFAULT.round;
  const d = get('diff');
  const difficulty = d !== null && Object.prototype.hasOwnProperty.call(DIFFICULTY_PACE, d) ? d : RACE_SETUP_DEFAULT.difficulty;
  return { round, difficulty };
}

// 차량 ID → 속도 계수 (경기 시작 전 한 번 계산)
export function racePaces({ round, difficulty }) {
  const out = {};
  for (const t of TEAMS) out[t.carId] = aiPace(t.tier, round, difficulty);
  return out;
}

// 같은 팀은 경기 번호·난이도와 무관하게 같은 성향을 쓴다 (목표 속도 계수와 독립).
export function raceStyles() {
  return Object.freeze(Object.fromEntries(TEAMS.map(t => [t.carId, t.style])));
}

// HUD 안내 줄: '1전 · 보통 · AI 7대 계수 0.86~0.92 · 차량 충돌 있음' (2-3a부터 차끼리 부딪힌다)
export function setupLine(setup, paces) {
  const vals = Object.values(paces);
  const lo = Math.min(...vals).toFixed(2), hi = Math.max(...vals).toFixed(2);
  return `${setup.round}전 · ${DIFFICULTY_NAMES[setup.difficulty]} · AI 7대 계수 ${lo}~${hi} · 차량 충돌 있음`;
}
