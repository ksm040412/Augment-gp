// 초당 60회 고정 간격 계산 시계 (PRD 8쪽).
// 화면 프레임 사이 시간을 받아 필요한 만큼 계산을 돌린다.
// 계산 한 번마다 tick 이 1씩 오르고, onStep(tick) 이 그 tick 으로 한 번씩 불린다.
// 예: 60Hz에서 35ms가 지나면 onStep(1), onStep(2) 순서로 불린다 (같은 tick 이 두 번 나오지 않는다).
// 숨긴 탭에서 돌아왔을 때 밀린 시간을 따라잡지 않도록 한 번에 최대 maxSteps까지만 계산하고 나머지는 버린다.
// 부동소수점 경계 보정: 누적 시간을 'ms'가 아니라 '계산 몇 번 분량'으로 센다.
// 33.333…ms(30FPS) 두 번과 16.666…ms(60FPS) 네 번이 같은 시각인데도
// 0.9999999 처럼 경계 바로 아래로 떨어져 계산 순번이 1 어긋나는 일을 막는다 (Codex 검토 4).
const EDGE_EPS = 1e-6; // 계산 1회의 백만분의 1 (약 17나노초) 이내면 경계에 닿은 것으로 본다

export function createFixedClock({ hz = 60, maxSteps = 5 } = {}) {
  const stepMs = 1000 / hz;
  let acc = 0; // 단위: 계산 횟수 (1 = stepMs)
  let tick = 0;

  return {
    stepMs,
    get tick() {
      return tick;
    },
    // 다음 계산까지 지난 비율 0~1 (읽기 전용). 그리기 쪽이 마지막 두 계산 사이를 보간할 때만 쓴다 (3D-2). 계산 결과에는 영향 없음
    get alpha() {
      return Math.min(1, Math.max(0, acc));
    },
    advance(elapsedMs, onStep) {
      if (!(elapsedMs > 0)) return 0;
      acc += (elapsedMs * hz) / 1000;
      let steps = Math.floor(acc + EDGE_EPS);
      acc -= steps;
      if (acc < 0) acc = 0; // 경계 보정으로 생긴 아주 작은 음수 제거
      if (steps > maxSteps) {
        steps = maxSteps;
        acc = 0; // 밀린 시간은 버린다
      }
      for (let i = 0; i < steps; i++) {
        tick += 1;
        // An explicit false means the current tick committed and opened a stop
        // boundary (e.g. a real race offer). No extra tick or fractional catch-up.
        if (onStep && onStep(tick) === false) {
          acc = 0;
          return i + 1;
        }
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
