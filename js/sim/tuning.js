// 1단계 개발용 조절값 (PRD 3쪽: 감도·제동·그립을 조절하는 개발용 패널).
// 기본 차량값(DEFAULT_CAR)은 바꾸지 않고, 배율을 곱한 사본을 만든다. DOM 없음.
// 범위와 한 칸 크기는 모두 Claude 제안값이다.
export const TUNING_DEFAULT = Object.freeze({ steerSensitivity: 1, brakeScale: 1, gripScale: 1 });

export const TUNING_LIMITS = Object.freeze({
  steerSensitivity: Object.freeze({ min: 0.5, max: 2.0, step: 0.1, label: '조향 감도' }), // 배율 (제안)
  brakeScale: Object.freeze({ min: 0.5, max: 1.5, step: 0.1, label: '제동' }),            // 제동력 배율 (제안)
  gripScale: Object.freeze({ min: 0.5, max: 1.5, step: 0.1, label: '그립' }),              // 그립 배율 (제안)
});

const round1 = (v) => Math.round(v * 10) / 10;

// 범위 밖·숫자가 아닌 값은 기본값 또는 경계로 맞춘다. 0.1 단위로 반올림해 같은 값이 같은 결과를 내게 한다.
export function normalizeTuning(t = {}) {
  const out = {};
  for (const [k, lim] of Object.entries(TUNING_LIMITS)) {
    const v = Number(t[k]);
    out[k] = Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, round1(v))) : TUNING_DEFAULT[k];
  }
  return Object.freeze(out);
}

// 한 칸 올리기(+1)·내리기(−1)
export function stepTuning(t, key, dir) {
  const lim = TUNING_LIMITS[key];
  if (!lim) return normalizeTuning(t);
  return normalizeTuning({ ...t, [key]: t[key] + dir * lim.step });
}

export function paramsWithTuning(base, tuning) {
  const t = normalizeTuning(tuning);
  return {
    ...base,
    steerSensitivity: base.steerSensitivity * t.steerSensitivity,
    brakeDecel: base.brakeDecel * t.brakeScale,
    grip: base.grip * t.gripScale, // 잔디 그립(grassGrip)은 배율이라 함께 따라간다
  };
}
