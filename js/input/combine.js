// 여러 입력 장치의 눌림 상태를 하나의 운전 입력으로 합친다.
// 조향 -1(왼쪽)~1(오른쪽), 가속·제동 0~1 (PRD 8쪽 구현 계약).
// 좌우를 함께 누르면 조향 0. 가속과 제동을 함께 누르면 둘 다 1로 넘기고,
// '제동 우선' 규칙은 경기 계산(js/sim) 쪽에서 적용한다 (1단계).
export function combineInputs(...pressedSets) {
  const has = (c) => pressedSets.some((s) => s.has(c));
  return {
    steer: (has('right') ? 1 : 0) - (has('left') ? 1 : 0),
    throttle: has('throttle') ? 1 : 0,
    brake: has('brake') ? 1 : 0,
  };
}
