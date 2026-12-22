// 3D 화면용 플레이어 주행 고리 (3D-2 두 번째 작업). 화면·DOM·시계 없이 동작한다 → Node 에서 그대로 검사한다.
// - 2D 단독 주행(?solo=1, js/main.js)과 같은 순서: 60Hz 고정 시계 → 계산 한 번마다 입력 프레임 하나 → stepSession.
//   차 수치·물리·복구 규칙은 session.js 그대로다. 이 파일은 순서만 묶는다.
// - 차량 ID(carId)로 세션을 만든다. 입력은 화면 쪽(키보드·터치·자동 가속)이 setInput 으로 넣는다 (운전자 = 사람).
// - 그리기용 자세: 마지막 두 계산의 차 자세(prev, cur)와 다음 계산까지 지난 비율(alpha)을 돌려준다.
//   그리기 쪽은 이 둘 사이만 보간한다 (화면 주사율이 60Hz 가 아니어도 끊겨 보이지 않게). 물리 값을 고치거나 미리 예측하지 않는다.
//   복구로 차가 옮겨진 계산에서는 prev = cur → 예전 위치에서 끌려오지 않고 새 위치에 바로 그린다.
import { createFixedClock, createFrameTimer } from './clock.js';
import { makeInputFrame } from './input-frame.js';
import { createTapLatch } from './tap-latch.js';
import { createSession, stepSession, sessionView } from './session.js';

const ZERO = Object.freeze({ steer: 0, throttle: 0, brake: 0 });
const poseOfCar = (c) => ({ x: c.x, y: c.y, heading: c.heading });
// 그리기 전용 (2-2d 바퀴 굴림): 한 계산 동안 차 앞 방향으로 움직인 거리 (m, 후진이면 음수). 물리 값을 바꾸지 않는다
const rolled = (a, b) => (b.x - a.x) * Math.cos(b.heading) + (b.y - a.y) * Math.sin(b.heading);

export function createDriveLoop(track, { carId = 'car-0', hz = 60 } = {}) {
  const session = createSession(track, { carId });
  const clock = createFixedClock({ hz });
  const timer = createFrameTimer(clock);
  let input = ZERO;
  let pendingRecover = false;
  let seq = 0;
  let lastFrame = null;
  let prev = poseOfCar(session.car), cur = prev;
  // 그리기 전용 (3D-3b 콕핏 핸들): 마지막 두 계산의 실제 조향 상태(car.steer). 계산에는 쓰지 않는다
  let prevSteer = session.car.steer, curSteer = prevSteer;
  // 그리기 전용 (2-2d 바퀴 굴림): 마지막 두 계산까지 앞 방향으로 굴러간 누적 거리. 복구로 옮겨진 계산은 쌓지 않는다
  let prevRoll = 0, curRoll = 0;
  // 검사 전용: 계산 순번마다 정해 둔 입력을 차례로 넣는다 (같은 입력을 30·60FPS 에서 재생). 평소 null
  let script = null, scriptAt = 0, scriptStop = false;

  const tap = createTapLatch(); // 짧은 조향 탭 보존 (v0.2.47): 두 계산 사이에 누르고 뗀 조향을 다음 계산 한 번에 싣는다
  let throttleTap = false, throttleTapUsed = 0; // 짧은 가속 탭 (race-loop.js 와 같은 규칙). queueThrottleTap 을 부르는 화면(AG07 자유주행)만 쓴다
  function onStep(tick) {
    let drive = input, recover = pendingRecover;
    if (!script) {
      const pulse = throttleTap && !input.throttle && !input.brake && !recover && !session.locked;
      drive = { ...input, steer: tap.take(input.steer), throttle: pulse ? 1 : input.throttle };
      if (pulse) throttleTapUsed++;
    } else tap.clear();
    throttleTap = false;
    if (script) {
      if (scriptAt >= script.length) {
        if (scriptStop) return; // 재생이 끝나면 계산하지 않는다 (같은 순번에서 결과 비교)
        drive = ZERO; recover = false;
      } else { drive = script[scriptAt++]; recover = !!drive.recover; }
    }
    pendingRecover = false;
    lastFrame = makeInputFrame({ carId, tick, seq: ++seq, steer: drive.steer, throttle: drive.throttle, brake: drive.brake, recover });
    const before = session.recoveries;
    prev = poseOfCar(session.car); prevSteer = session.car.steer;
    stepSession(session, lastFrame);
    cur = poseOfCar(session.car); curSteer = session.car.steer;
    prevRoll = curRoll;
    if (session.recoveries !== before) { prev = cur; prevSteer = curSteer; } // 복구 직후: 보간하지 않고 새 위치 (굴린 거리도 그대로)
    else curRoll += rolled(prev, cur);
  }

  return {
    carId,
    session,
    clock,
    // steerHeld: 조향 버튼·키가 하나라도 눌려 있음 (왼쪽·오른쪽 동시로 합이 0 이면 탭 기억을 지운다)
    setInput({ steer = 0, throttle = 0, brake = 0, steerHeld = false } = {}) { input = { steer, throttle, brake }; tap.set(steer, steerHeld); },
    // 짧은 조향 탭 기억 지우기: 입력 취소·정지·재개·초기화 때 (정상 탭이 아님)
    clearTap() { tap.clear(); },
    get tapPending() { return tap.pending; },
    get tapUsed() { return tap.used; }, // 검사용
    get tapApplied() { return tap.applied; }, // 검사용 (v0.2.48): 계산에 실린 왼쪽·오른쪽 조향 횟수
    get input() { return { ...input }; },
    // 복구 요청 (일회성). 다음 계산에서 실행된다. 출발 잠금 중이면 받지 않는다
    requestRecover() { if (!session.locked) pendingRecover = true; return pendingRecover; },
    clearPending() { pendingRecover = false; throttleTap = false; },
    queueThrottleTap() { if (session.locked || pendingRecover || script) return false; throttleTap = true; return true; },
    clearThrottleTap() { throttleTap = false; },
    get throttleTapPending() { return throttleTap; },
    get throttleTapUsed() { return throttleTapUsed; },
    get pendingRecover() { return pendingRecover; },
    // 화면 프레임마다 부른다. active = 계산해도 되는 상태(정지·세로 화면이면 false). 돌린 계산 횟수를 돌려준다
    frame(now, active) {
      if (!active) { throttleTap = false; prev = cur; prevSteer = curSteer; prevRoll = curRoll; } // 멈춘 동안은 마지막 계산 자세 그대로 (보간 비율이 0으로 돌아가도 뒤로 튀지 않게)
      return timer.frame(now, active, onStep);
    },
    hide() { throttleTap = false; timer.hide(); prev = cur; prevSteer = curSteer; prevRoll = curRoll; },
    show() { throttleTap = false; timer.show(); prev = cur; prevSteer = curSteer; prevRoll = curRoll; },
    // 그리기용: 마지막 두 계산 자세와 보간 비율
    poses() { return { prev, cur, alpha: clock.alpha, recoveries: session.recoveries, tick: session.tick, prevSteer, curSteer, prevRoll, curRoll }; },
    view() { return sessionView(session); },
    get lastFrame() { return lastFrame; },
    // 검사 전용
    playInputs(list, { stopAtEnd = true } = {}) { script = list ? list.map((f) => ({ ...f })) : null; scriptAt = 0; scriptStop = stopAtEnd; return script ? script.length : 0; },
    get scriptLeft() { return script ? script.length - scriptAt : 0; },
  };
}
