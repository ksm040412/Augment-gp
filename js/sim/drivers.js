// 운전자(제어권) — PRD 11쪽 "운전자 유형만 사람·AI·자동주행으로 교체한다".
// 운전자는 차를 직접 움직이지 않는다. 매 계산마다 그 차의 입력 프레임 하나만 돌려준다.
// 차의 위치·속도·랩·체크포인트는 경기(race.js)의 차량 항목에 있고, 운전자를 바꿔도 그대로 남는다.
//
// 공통 모양: { type, carId, peek(view) → 입력 프레임, commit() }
//   view = { carId, tick(이번에 계산할 순번), state(sessionView 결과) }
//   peek  : 이번 계산에 낼 입력을 보여 주기만 한다. 여러 번 불러도 운전자 상태(기록 위치·대기 입력·순번)는 그대로.
//   commit: 경기가 8대 입력을 모두 검사한 뒤에 부른다. 이때 입력을 '소비'한다 (Codex v0.2.0 검토 2).
//   next  : peek + commit (경기 밖에서 한 대만 쓸 때 편의용)
//   release (있으면): 제어권을 잃을 때 경기가 부른다. 대기 입력을 버린다. 기록 재생 위치 같은 진행 상태는 그대로.
// type: 'human'      사람 (키보드·터치에서 넣은 값)
//       'recorded'   기록된 입력 재생 (테스트용)
//       'stationary' 제자리 정지 (테스트용) — AI가 아니다
//       'ai'          기본 AI (2-2a, js/sim/ai.js createAiDriver)
//       'autopilot'은 아직 없다. 테스트 운전자(stationary·recorded)를 AI로 부르지 않는다.
import { makeInputFrame, makeHoldFrame } from './input-frame.js';

function withNext(driver) {
  driver.next = (view) => { const f = driver.peek(view); driver.commit(); return f; };
  return driver;
}

// 사람: 화면 쪽에서 setInput()으로 값을 넣는다. 새 값이 없으면 hold(이전 값 유지)를 보낸다.
export function createHumanDriver(carId) {
  let pending = null;
  let seq = 0;
  return withNext({
    type: 'human',
    carId,
    setInput({ steer = 0, throttle = 0, brake = 0, recover = 0 } = {}) {
      pending = { steer, throttle, brake, recover };
    },
    peek({ tick }) {
      if (!pending) return makeHoldFrame({ carId, tick, seq: seq + 1 });
      return makeInputFrame({ carId, tick, seq: seq + 1, ...pending });
    },
    commit() { seq += 1; pending = null; },
    // 제어권을 잃으면 아직 쓰이지 않은 입력(복구 명령 포함)을 버린다 (Codex v0.2.1 검토 2)
    release() { pending = null; },
  });
}

// 기록 재생: inputs[i] = i번째로 받은 계산의 { steer, throttle, brake, recover } (없으면 hold).
// 기록이 끝나면 hold. 이 운전자가 처음 받은 계산부터 센다 → 중간에 넘겨받아도 기록 처음부터 재생한다.
export function createRecordedDriver(carId, inputs) {
  let i = 0;
  let seq = 0;
  return withNext({
    type: 'recorded',
    carId,
    get position() { return i; }, // 다음에 재생할 기록 위치 (검사용)
    peek({ tick }) {
      const v = inputs[i];
      if (!v) return makeHoldFrame({ carId, tick, seq: seq + 1 });
      return makeInputFrame({ carId, tick, seq: seq + 1, ...v });
    },
    commit() { seq += 1; i += 1; },
  });
}

// 제자리 정지: 조향·가속·제동 모두 0. (정지 상태에서 제동을 0.5초 넘게 누르면 후진하므로 제동도 0)
// 경기를 만들 때 운전자를 주지 않은 차의 기본값이고, 검사에서 다른 차 자리를 채운다 (게임 화면의 경쟁 차량은 2-2a부터 기본 AI).
export function createStationaryDriver(carId) {
  let seq = 0;
  return withNext({
    type: 'stationary',
    carId,
    peek({ tick }) { return makeInputFrame({ carId, tick, seq: seq + 1, steer: 0, throttle: 0, brake: 0 }); },
    commit() { seq += 1; },
  });
}
