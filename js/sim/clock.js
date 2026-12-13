// 초당 60회 고정 간격 계산 시계 (PRD 8쪽).
// 화면 프레임 사이 시간을 받아 필요한 만큼 계산을 돌린다.
// 계산 한 번마다 tick 이 1씩 오르고, onStep(tick) 이 그 tick 으로 한 번씩 불린다.
// 예: 60Hz에서 35ms가 지나면 onStep(1), onStep(2) 순서로 불린다 (같은 tick 이 두 번 나오지 않는다).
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
    advance(elapsedMs, onStep) {
      if (!(elapsedMs > 0)) return 0;
      acc += elapsedMs;
      let steps = Math.floor(acc / stepMs);
      acc -= steps * stepMs;
      if (steps > maxSteps) {
        steps = maxSteps;
        acc = 0; // 밀린 시간은 버린다
      }
      for (let i = 0; i < steps; i++) {
        tick += 1;
        if (onStep) onStep(tick);
      }
      return steps;
    },
    // 일시정지·탭 복귀 때 남은 시간을 비운다.
    resetAccumulator() {
      acc = 0;
    },
  };
}

// 화면 프레임 시각(requestAnimationFrame 의 now)을 받아 시계를 돌리는 장치.
// - 정지 중이거나 탭이 숨겨진 동안의 시간은 계산하지 않는다.
// - 탭 복귀(resume) 뒤 첫 프레임은 기준 시각만 다시 잡고 계산하지 않는다.
export function createFrameTimer(clock) {
  let prev = null; // null 이면 다음 프레임에서 기준 시각만 잡는다
  let hidden = false;

  return {
    // now: 프레임 시각(ms), active: 계산해도 되는 상태인지(정지·세로 화면이면 false)
    frame(now, active, onStep) {
      if (hidden || !active || prev === null) {
        prev = now;
        clock.resetAccumulator();
        return 0;
      }
      const elapsed = now - prev;
      prev = now;
      return clock.advance(elapsed, onStep);
    },
    hide() {
      hidden = true;
      prev = null;
      clock.resetAccumulator();
    },
    show() {
      hidden = false;
      prev = null; // 이전 프레임 기준 시각을 버린다
      clock.resetAccumulator();
    },
  };
}
