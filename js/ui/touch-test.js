// 멀티터치 확인 순서 (0단계 통과 조건용).
// 실제 터치 손가락 2개만 센다. 키보드, 마우스, 펜, 취소(pointercancel)로는 통과할 수 없다.
// 1) 한 손가락은 조향(◀ 또는 ▶), 다른 손가락은 가속을 누른다.
// 2) 두 손가락 중 하나만 정상적으로 뗀다 → 남은 손가락 입력은 그대로 유지돼야 한다.
// 3) 남은 손가락도 정상적으로 뗀다.
// 취소·탭 이탈·화면 회전이 생기면 reset()으로 처음부터 다시 한다.
export const STEPS = Object.freeze([
  '① 왼손 조향(◀ 또는 ▶)과 오른손 가속을 동시에 누르세요',
  '② 한쪽 손만 떼세요 (다른 손은 계속 누르기)',
  '③ 남은 손도 떼세요',
  '✅ 멀티터치 확인 통과',
]);

const isSteer = (c) => c === 'left' || c === 'right';

export function createTouchTest() {
  let step = 0;
  let released = '';
  const held = new Map(); // 실제 터치 pointerId -> control
  let steerId = null;
  let throttleId = null;

  function reset() {
    step = 0;
    released = '';
    held.clear();
    steerId = null;
    throttleId = null;
  }

  function findPair() {
    for (const [sid, sc] of held) {
      if (!isSteer(sc)) continue;
      for (const [tid, tc] of held) {
        if (tid !== sid && tc === 'throttle') return [sid, tid];
      }
    }
    return null;
  }

  // ev: { type: 'down' | 'up' | 'cancel', pointerId, pointerType, control }
  function handle(ev) {
    if (ev.pointerType !== 'touch') return step; // 마우스·펜은 무시 (키보드는 애초에 여기로 오지 않음)
    if (ev.type === 'cancel') { reset(); return step; }
    if (step === 3) return step;

    if (ev.type === 'down') {
      held.set(ev.pointerId, ev.control);
      if (step === 0) {
        const pair = findPair();
        if (pair) { [steerId, throttleId] = pair; step = 1; }
      }
      return step;
    }

    if (ev.type === 'up') {
      held.delete(ev.pointerId);
      if (step === 0) return step;
      if (step === 1) {
        if (ev.pointerId === throttleId && held.has(steerId)) { step = 2; released = '가속'; }
        else if (ev.pointerId === steerId && held.has(throttleId)) { step = 2; released = '조향'; }
        else if (ev.pointerId === steerId || ev.pointerId === throttleId) reset(); // 둘 다 사라짐
        return step;
      }
      if (step === 2) {
        const remaining = released === '가속' ? steerId : throttleId;
        if (ev.pointerId === remaining) step = 3;
      }
    }
    return step;
  }

  return {
    get step() { return step; },
    get released() { return released; },
    get done() { return step === 3; },
    reset,
    handle,
  };
}
