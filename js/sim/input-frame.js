// 운전 입력 한 칸 (PRD 11쪽 '운전 입력').
// 차량 ID, 물리 계산 순번(tick), 입력 순번(seq), 조향 -1~1, 가속·제동 0~1.
// recover: 1이면 이번 계산에서 막힘 복구 요청 (제안: 재현할 수 있도록 입력에 포함).
//          숫자 1 또는 true만 복구 요청이다. 문자열('0', '1')·다른 숫자·객체 등은 모두 0 (Codex v0.2.2 검토).
// kind: 'set'  = 이번 계산에 쓸 새 값
//       'hold' = 새 입력이 없으니 이전 조향·가속·제동을 그대로 쓴다 (입력 없음과 이전 입력 유지를 구분).
//                복구(recover) 같은 일회성 명령은 hold 로 반복되지 않는다.
const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);

export function makeInputFrame({ carId, tick, seq, steer, throttle, brake, recover = 0 }) {
  return Object.freeze({
    kind: 'set',
    carId: String(carId),
    tick: tick | 0,
    seq: seq | 0,
    steer: clamp(steer, -1, 1),
    throttle: clamp(throttle, 0, 1),
    brake: clamp(brake, 0, 1),
    recover: recover === 1 || recover === true ? 1 : 0,
  });
}

export function makeHoldFrame({ carId, tick, seq }) {
  return Object.freeze({ kind: 'hold', carId: String(carId), tick: tick | 0, seq: seq | 0 });
}

export function sameValues(a, b) {
  return !!a && !!b && a.steer === b.steer && a.throttle === b.throttle && a.brake === b.brake;
}
