// 경기 길이 한 곳 정의 (사용자 결정 2026-12-24: 10랩 / 7랩 / 4랩). 순수 — 화면·저장·시계·난수를 쓰지 않는다.
// 랩 수, 증강 받는 랩, 리롤, XP 비율은 모두 여기서만 읽는다. 다른 파일에 10·4·[1,3,5,7] 을 다시 적지 않는다.
// 이름·리롤 횟수·XP 비율과 아래 카드·진화 조정값은 **제안**이다.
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

// 랩에 묶인 카드 (제안값, 측정 뒤 조정). 10랩 줄은 없다 → 카드 목록의 원래 값을 그대로 쓴다.
//   R04·L06·R22 의 랩 번호는 사용자 결정, L06 페널티 크기와 R03·R21 값은 제안
const FORMAT_CARDS = Object.freeze({
  7: {
    R04: { effect: { table: { 6: { vmax: 600, engineAccel: 1000 }, 7: { vmax: 900, engineAccel: 1500 } } },
      desc: () => '6·7랩 최고속도 +6/9%, 가속 +10/15%' },
    R21: { effect: { perLap: { 1: 400, 3: 500, 5: 750 } },
      desc: () => '장착 후 완료한 랩당 가속 +4/5/7.5%p (1·3·5랩 장착 순), 최대 +15%.' },
    R22: { effect: { gateLap: 6 },
      desc: () => '6랩 종료 시 바로 앞차와 결승선 통과 시각이 1초 이내면 7랩 동안 최고속도 +10%, 가속 +12%.' },
    L06: { effect: { penalties: { 1: -700, 3: -1000, 5: -1500 }, throughLap: 5 }, rewardLaps: [6, 7],
      desc: (r) => `1·3·5랩 장착 시 5랩까지 가속 −7/−10/−15%. 6·7랩 가속 +${r.engineAccel / 100}%, 최고속도 +${r.vmax / 100}%, 그립 +${r.grip / 100}%.` },
  },
  4: {
    R03: { effect: { perLap: 400, maxSteps: 1 }, desc: () => '장착 뒤 이탈 없이 한 랩을 완주하면 최고속도 +4%' },
    R04: { effect: { table: { 4: { vmax: 900, engineAccel: 1500 } } }, desc: () => '4랩(마지막 랩) 최고속도 +9%, 가속 +15%' },
    R21: { effect: { perLap: { 1: 500, 3: 1500 } },
      desc: () => '장착 후 완료한 랩당 가속 +5/15%p (1·3랩 장착 순), 최대 +15%.' },
    R22: { effect: { gateLap: 3 },
      desc: () => '3랩 종료 시 바로 앞차와 결승선 통과 시각이 1초 이내면 4랩 동안 최고속도 +10%, 가속 +12%.' },
    L06: { effect: { penalties: { 1: -1000, 3: -1500 }, throughLap: 3 }, rewardLaps: [4],
      desc: (r) => `1·3랩 장착 시 3랩까지 가속 −10/−15%. 4랩 가속 +${r.engineAccel / 100}%, 최고속도 +${r.vmax / 100}%, 그립 +${r.grip / 100}%.` },
  },
});
const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(deepFreeze); Object.freeze(v); } return v; };
const decks = new WeakMap();
// 같은 카드 목록·길이는 늘 같은 객체다(카드 원본 확인이 객체 동일성을 본다). 10랩은 받은 목록을 그대로 돌려준다.
// 카드 ID·등급·순서는 바꾸지 않으므로 추첨 결과가 달라지지 않는다.
export function cardsForLaps(deck, laps) {
  const revisions = FORMAT_CARDS[formatOf(laps).laps];
  if (!revisions) return deck;
  let byLaps = decks.get(deck);
  if (!byLaps) decks.set(deck, byLaps = new Map());
  if (!byLaps.has(laps)) {
    byLaps.set(laps, deepFreeze(Object.fromEntries(Object.entries(deck).map(([id, card]) => {
      const r = revisions[id];
      if (!r) return [id, card];
      const effect = { ...card.effects[0], ...r.effect };
      const reward = r.rewardLaps && Object.values(card.effects[0].rewards)[0];
      if (reward) effect.rewards = Object.fromEntries(r.rewardLaps.map((lap) => [lap, reward]));
      return [id, { ...card, desc: r.desc(reward), effects: [effect, ...card.effects.slice(1)] }];
    }))));
  }
  return byLaps.get(laps);
}

// 성장 시너지: 완성 뒤 공식 랩 완료당 가속(1/100 %)과 최대 횟수 (제안). 4랩은 재료 3장을 모을 수 없다
export const GROWTH_SYNERGY = Object.freeze({
  10: Object.freeze({ perLap: 300, maxSteps: 5 }), 7: Object.freeze({ perLap: 750, maxSteps: 2 }),
});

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
