// 경기 길이 한 곳 정의 (사용자 결정 2026-12-24: 10랩 / 7랩 / 4랩). 순수 — 화면·저장·시계·난수를 쓰지 않는다.
// 랩 수, 증강 받는 랩, 리롤, XP 비율은 모두 여기서만 읽는다. 다른 파일에 10·4·[1,3,5,7] 을 다시 적지 않는다.
// 랩 수·증강 랩·리롤·마지막 구간 랩은 사용자 결정, 이름·XP 비율·진화 요구량은 **제안**이다.
const format = (id, name, laps, selectionLaps, rerolls, xpPercent) => Object.freeze({
  id, name, laps, selectionLaps: Object.freeze(selectionLaps), cards: selectionLaps.length, rerolls, xpPercent,
});
export const RACE_FORMATS = Object.freeze([
  format('full', '풀 레이스', 10, [1, 3, 5, 7], 4, 100),
  format('standard', '스탠다드', 7, [1, 3, 5], 3, 70),
  format('sprint', '스프린트', 4, [1, 3], 2, 40),
]);
export const FULL_FORMAT = RACE_FORMATS[0];
export const DEFAULT_LAPS = FULL_FORMAT.laps;

// 저장·주소용 엄격한 찾기: 정해진 세 길이의 '정수'만 받는다. 그 밖은 null (추측하지 않는다).
export const raceFormat = (laps) => RACE_FORMATS.find((f) => f.laps === laps) ?? null;
// 길이 표시가 없던 이전 기록(undefined)만 10랩으로 읽는다. 잘못된 값은 null
export const savedFormat = (laps) => (laps === undefined ? FULL_FORMAT : raceFormat(laps));
// 계산용: 검사에서만 쓰는 1~3랩 경기는 이전처럼 기본 규칙(10랩)의 선택 랩을 쓴다
export const formatOf = (laps) => raceFormat(laps) ?? FULL_FORMAT;
// 저장·주소에 덧붙일 칸. 10랩은 아무것도 붙이지 않아 이전 저장본·주소와 글자까지 같다
export const lapsField = (laps) => (laps === DEFAULT_LAPS ? {} : { laps });
// 주소 값: 없으면 10, '7'·'4' 만 인정, 그 밖은 null
export function lapsFromParam(value) {
  if (value === null || value === undefined) return DEFAULT_LAPS;
  return RACE_FORMATS.find((f) => String(f.laps) === value)?.laps ?? null;
}

// 결승 랩·다음 선택
export const isSelectionLap = (laps, lap) => formatOf(laps).selectionLaps.includes(lap);
export const lastSelectionLap = (laps) => formatOf(laps).selectionLaps.at(-1);

// 진화 요구량: 10랩 값(선택 순서별)을 남은 랩 비율로 줄인다. 최소 1. 10랩은 원래 값 그대로다.
//   예) C06 [3,3,2,2] → 7랩 [2,2,1] → 4랩 [1,1]
export function scaledRequirement(values, slot, laps) {
  const f = formatOf(laps), left = f.laps + 1 - f.selectionLaps[slot];
  const base = FULL_FORMAT.laps + 1 - FULL_FORMAT.selectionLaps[slot];
  return Math.max(1, Math.round(values[slot] * left / base));
}

// 마지막 구간의 랩 번호 (사용자 결정 2026-12-24). 카드 R04·L06·R22 와 시너지 '역전의서막'·'최후의질주'가 함께 쓴다.
//   spurt: 마지막 스퍼트가 도는 랩, holdThrough: 올인 페널티가 끝나는 랩, reward: 올인 보상 랩, last: 마지막 랩
const WINDOWS = Object.freeze({
  10: { spurt: [8, 9, 10], holdThrough: 8, reward: [9, 10], last: 10 },
  7: { spurt: [6, 7], holdThrough: 5, reward: [6, 7], last: 7 },
  4: { spurt: [4], holdThrough: 3, reward: [4], last: 4 },
});
for (const w of Object.values(WINDOWS)) { Object.freeze(w.spurt); Object.freeze(w.reward); Object.freeze(w); }
export const lapWindows = (laps) => WINDOWS[formatOf(laps).laps];

// 랩에 묶인 카드. 수치(%)는 카드 목록의 원래 값 그대로 두고 랩 번호만 옮긴다. 10랩은 카드 목록을 그대로 쓴다.
//   R04: 마지막 랩부터 거꾸로 맞춘다(마지막 랩은 늘 +9%). L06: 장착 랩별 페널티도 원래 값
const signed = (bp) => (bp < 0 ? '−' : '+') + Math.abs(bp) / 100 + '%';
const slashed = (values) => values.map((bp, i) => (bp < 0 ? '−' : i ? '' : '+') + Math.abs(bp) / 100).join('/');
// R21 이 그 길이에서 실제로 닿는 최대값: 장착 랩마다 (남은 랩 × 랩당 값), 상한은 카드 값 그대로
export const lateGrowthMax = ({ perLap, maxBp }, laps) => { const f = formatOf(laps); return Math.min(maxBp, Math.max(...f.selectionLaps.map((lap) => perLap[lap] * (f.laps - lap)))); };
const REVISE = Object.freeze({
  R04(card, f, w) {
    const from = card.effects[0].table, rows = w.spurt.map((lap) => from[FULL_FORMAT.laps - f.laps + lap]);
    return { desc: `${w.spurt.join('·')}랩 최고속도 ${slashed(rows.map((r) => r.vmax))}%, 가속 ${slashed(rows.map((r) => r.engineAccel))}%`,
      effect: { table: Object.fromEntries(w.spurt.map((lap, i) => [lap, rows[i]])) } };
  },
  R21(card, f) {
    const { perLap } = card.effects[0];
    return { desc: `장착 후 완료한 랩당 가속 ${slashed(f.selectionLaps.map((lap) => perLap[lap]))}%p (${f.selectionLaps.join('·')}랩 장착 순), 최대 ${signed(lateGrowthMax(card.effects[0], f.laps))}.`, effect: {} };
  },
  R22(card, f, w) {
    return { desc: `${w.last - 1}랩 종료 시 바로 앞차와 결승선 통과 시각이 1초 이내면 ${w.last}랩 동안 최고속도 +10%, 가속 +12%.`, effect: { gateLap: w.last - 1 } };
  },
  L06(card, f, w) {
    const { penalties, rewards } = card.effects[0], reward = Object.values(rewards)[0];
    return { desc: `${f.selectionLaps.join('·')}랩 장착 시 ${w.holdThrough}랩까지 가속 ${slashed(f.selectionLaps.map((lap) => penalties[lap]))}%. ${w.reward.join('·')}랩 가속 ${signed(reward.engineAccel)}, 최고속도 ${signed(reward.vmax)}, 그립 ${signed(reward.grip)}.`,
      effect: { throughLap: w.holdThrough, rewards: Object.fromEntries(w.reward.map((lap) => [lap, reward])) } };
  },
});
const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
const decks = new WeakMap();
// 같은 카드 목록·길이는 늘 같은 객체다(카드 원본 확인이 객체 동일성을 본다). 10랩은 받은 목록을 그대로 돌려준다.
// 카드 ID·등급·순서는 바꾸지 않으므로 추첨 결과가 달라지지 않는다.
export function cardsForLaps(deck, laps) {
  const f = formatOf(laps);
  if (f === FULL_FORMAT) return deck;
  let byLaps = decks.get(deck);
  if (!byLaps) decks.set(deck, byLaps = new Map());
  if (!byLaps.has(f.laps)) {
    byLaps.set(f.laps, deepFreeze(Object.fromEntries(Object.entries(deck).map(([id, card]) => {
      const change = REVISE[id]?.(card, f, lapWindows(f.laps));
      return [id, change ? { ...card, desc: change.desc, effects: [{ ...card.effects[0], ...change.effect }, ...card.effects.slice(1)] } : card];
    }))));
  }
  return byLaps.get(f.laps);
}

// 예상 시간: 서킷별 평균 한 바퀴(초) × 바퀴 수. 2026-12-24 화면 없는 8대 경기(보통, 시드 3개)의 8대 평균 측정값이라 **제안** 안내값이다.
// 카드를 고르는 동안 멈춘 시간은 넣지 않는다. 다시 재기: node tools/race-format-measure.mjs
const LAP_SECONDS = Object.freeze({
  'harbor-ring': 38.7, 'aero-field': 39.2, 'ridge-park': 52.3, 'copper-works': 56.6, 'salt-run': 43.3,
  'crescent-bay': 34.0, 'red-quarry': 46.6, 'lumen-city': 61.3, 'glass-gate': 75.5, 'meridian-gp': 64.3,
});
export function estimatedMinutes(laps, trackId) {
  const all = Object.values(LAP_SECONDS);
  // 코스를 정하지 않은 시즌 화면은 10개 서킷 평균
  const lap = trackId === undefined ? all.reduce((a, b) => a + b, 0) / all.length : LAP_SECONDS[trackId];
  return lap === undefined ? null : Math.max(1, Math.round(lap * formatOf(laps).laps / 60));
}
// 화면 문구 '10랩 · 증강 4장 · 약 8분'
export function formatSummary(laps, trackId) {
  const f = formatOf(laps), min = estimatedMinutes(laps, trackId);
  return `${f.laps}랩 · 증강 ${f.cards}장` + (min === null ? '' : ` · 약 ${min}분`);
}
