// 멀티터치 확인 순서 (0단계 통과 조건용).
// 1) 왼손 조향(◀ 또는 ▶)과 오른손 가속을 동시에 누른다.
// 2) 한쪽만 뗀다 → 남은 쪽 입력이 그대로 유지돼야 한다.
// 3) 모두 뗀다 → 조향·가속이 0으로 돌아와야 한다.
export const STEPS = Object.freeze([
  '① 왼손 조향(◀ 또는 ▶)과 오른손 가속을 동시에 누르세요',
  '② 한쪽 손만 떼세요 (다른 손은 계속 누르기)',
  '③ 남은 손도 떼세요',
  '✅ 멀티터치 확인 통과',
]);

export function createTouchTest() {
  let step = 0;
  let released = ''; // 2단계에서 먼저 뗀 쪽

  return {
    get step() {
      return step;
    },
    get released() {
      return released;
    },
    get done() {
      return step === 3;
    },
    reset() {
      step = 0;
      released = '';
    },
    update({ steer, throttle }) {
      const steering = steer !== 0;
      const accel = throttle === 1;
      if (step === 0 && steering && accel) step = 1;
      else if (step === 1) {
        if (steering && !accel) { step = 2; released = '가속'; }
        else if (!steering && accel) { step = 2; released = '조향'; }
        else if (!steering && !accel) step = 0; // 동시에 다 떼면 처음부터
      } else if (step === 2 && !steering && !accel) step = 3;
      return step;
    },
  };
}
