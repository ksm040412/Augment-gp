// 여러 입력 장치의 눌림 상태를 하나의 운전 입력으로 합친다.
// 조향 -1(왼쪽)~1(오른쪽), 가속·제동 0~1 (PRD 8쪽 구현 계약).
// 좌우를 함께 누르면 조향 0. 가속과 제동을 함께 누르면 둘 다 1로 넘기고,
// '제동 우선' 규칙은 경기 계산(js/sim/car.js) 쪽에서 적용한다.
export function combineInputs(...pressedSets) {
  const has = (c) => pressedSets.some((s) => s.has(c));
  return {
    steer: (has('right') ? 1 : 0) - (has('left') ? 1 : 0),
    throttle: has('throttle') ? 1 : 0,
    brake: has('brake') ? 1 : 0,
  };
}

// 자동 가속 (PRD 3쪽): 켜면 브레이크를 누르지 않은 동안 가속 1.
// 브레이크를 놓는 순간(바로 다음 계산) 다시 가속한다. 브레이크를 누르는 동안은 손으로 누른 가속만 남기며,
// 그때도 경기 계산이 제동을 우선한다. 입력 프레임에 결과 값이 그대로 실리므로 재현에 별도 정보가 필요 없다.
export function applyAutoAccel(input, on) {
  if (!on || input.brake > 0) return input;
  return { ...input, throttle: 1 };
}
