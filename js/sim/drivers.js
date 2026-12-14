// 운전자(제어권) — PRD 11쪽 "운전자 유형만 사람·AI·자동주행으로 교체한다".
// 운전자는 차를 직접 움직이지 않는다. 매 계산마다 그 차의 입력 프레임 하나만 돌려준다.
// 차의 위치·속도·랩·체크포인트는 경기(race.js)의 차량 항목에 있고, 운전자를 바꿔도 그대로 남는다.
//
// 공통 모양: { type, carId, next(view) → 입력 프레임 }
//   view = { carId, tick(이번에 계산할 순번), state(sessionView 결과) }
// type: 'human'      사람 (키보드·터치에서 넣은 값)
//       'recorded'   기록된 입력 재생 (테스트용)
//       'stationary' 제자리 정지 (테스트용) — AI가 아니다
//       'ai'·'autopilot'은 2-2a 이후에 만든다. 지금 있는 테스트 운전자를 AI 완성으로 부르지 않는다.
import { makeInputFrame, makeHoldFrame } from './input-frame.js';

// 사람: 화면 쪽에서 setInput()으로 값을 넣는다. 새 값이 없으면 hold(이전 값 유지)를 보낸다.
export function createHumanDriver(carId) {
  let pending = null;
  let seq = 0;
  return {
    type: 'human',
    carId,
    setInput({ steer = 0, throttle = 0, brake = 0, recover = 0 } = {}) {
      pending = { steer, throttle, brake, recover };
    },
    next({ tick }) {
      seq += 1;
      if (!pending) return makeHoldFrame({ carId, tick, seq });
      const f = makeInputFrame({ carId, tick, seq, ...pending });
      pending = null;
      return f;
    },
  };
}

// 기록 재생: inputs[i] = i번째로 받은 계산의 { steer, throttle, brake, recover } (없으면 hold).
// 기록이 끝나면 hold. 이 운전자가 처음 받은 계산부터 센다 → 중간에 넘겨받아도 기록 처음부터 재생한다.
export function createRecordedDriver(carId, inputs) {
  let i = 0;
  let seq = 0;
  return {
    type: 'recorded',
    carId,
    next({ tick }) {
      seq += 1;
      const v = inputs[i++];
      if (!v) return makeHoldFrame({ carId, tick, seq });
      return makeInputFrame({ carId, tick, seq, ...v });
    },
  };
}

// 제자리 정지: 조향·가속·제동 모두 0. (정지 상태에서 제동을 0.5초 넘게 누르면 후진하므로 제동도 0)
// 2-2a AI 전까지 다른 7대 자리를 채우는 테스트 운전자다.
export function createStationaryDriver(carId) {
  let seq = 0;
  return {
    type: 'stationary',
    carId,
    next({ tick }) {
      seq += 1;
      return makeInputFrame({ carId, tick, seq, steer: 0, throttle: 0, brake: 0 });
    },
  };
}
