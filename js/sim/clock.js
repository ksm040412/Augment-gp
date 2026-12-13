// 초당 60회 고정 간격 계산 시계 (PRD 8쪽).
// 화면 프레임 사이 시간을 받아 '몇 번 계산할지'를 돌려준다.
// 숨긴 탭에서 돌아왔을 때 밀린 시간을 따라잡지 않도록 한 번에 최대 maxSteps까지만 계산하고 나머지는 버린다.
export function createFixedClock({ hz = 60, maxSteps = 5 } = {}) {
  const stepMs = 1000 / hz;
  let acc = 0;
  let tick = 0;

  return {
    stepMs,
    get tick() {
      return tick;
    },
    advance(elapsedMs) {
      if (!(elapsedMs > 0)) return 0;
      acc += elapsedMs;
      let steps = Math.floor(acc / stepMs);
      acc -= steps * stepMs;
      if (steps > maxSteps) {
        steps = maxSteps;
        acc = 0; // 밀린 시간은 버린다
      }
      tick += steps;
      return steps;
    },
    // 일시정지·탭 복귀 때 남은 시간을 비운다.
    resetAccumulator() {
      acc = 0;
    },
  };
}
