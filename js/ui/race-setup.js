// 2-2b 경기 설정 (경기 번호·난이도) 읽기 (순수, 제안).
//   시즌 화면(대진·난이도 선택)은 아직 없다(5단계). 지금은 기본 1전·보통이고,
//   계수를 실제로 비교해 볼 수 있게 주소 뒤 &round=1~10, &diff=easy|normal|hard 로만 바꾼다.
//   잘못된 값은 기본값으로 둔다(화면이 멈추지 않게).
import { DIFFICULTY_PACE, DIFFICULTY_NAMES, SEASON_ROUNDS, TEAMS, aiPace } from '../sim/teams.js';
import { createSeasonGrid, DEFAULT_SEASON_SEED } from '../sim/season-grid.js';
import { streamSeed } from '../sim/rng.js';

export const RACE_SETUP_DEFAULT = Object.freeze({ round: 1, difficulty: 'normal' });

export function parseRaceSetup(params) {
  const get = (k) => (params && typeof params.get === 'function' ? params.get(k) : null);
  const r = get('round');
  const round = r !== null && /^\d{1,2}$/.test(r) && +r >= 1 && +r <= SEASON_ROUNDS ? +r : RACE_SETUP_DEFAULT.round;
  const d = get('diff');
  const difficulty = d !== null && Object.prototype.hasOwnProperty.call(DIFFICULTY_PACE, d) ? d : RACE_SETUP_DEFAULT.difficulty;
  return { round, difficulty };
}

// 시즌 시작/저장 화면이 생기기 전에는 주소의 같은 시즌 시드로 한 시즌 순서를 재현한다.
// 경기 번호·난이도와는 관계가 없으며 경기용 고정 시드도 바꾸지 않는다.
export function raceGridSettings(params) {
  const raw = typeof params?.get === 'function' ? params.get('seasonSeed') : null;
  const seasonSeed = typeof raw === 'string' && raw.length > 0 && raw.length <= 10 && !/[^0-9]/.test(raw) && +raw <= 0xffffffff ? +raw : DEFAULT_SEASON_SEED;
  return Object.freeze({ seasonSeed, order: createSeasonGrid(seasonSeed) });
}

// AG07의 새 출전은 새 카드 조합을 만든다. 확정 launchSeed로 어느 조합도 재현할 수
// 있으나 신호가 뽑는 값(대기 길이), 그리드 및 주행 AI 난수에서는 값을 소비하지 않는다.
export function raceCardSeed(seasonSeed, round, launchSeed) {
  const legacy = streamSeed(seasonSeed, 'race-card:' + round);
  return launchSeed === undefined ? legacy : streamSeed(legacy, 'ag07-card-race-v1:' + launchSeed);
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
