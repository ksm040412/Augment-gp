// AI 없는 자유주행 고리 (?view=3d&free=1). 화면·DOM·시계 없이 동작한다 → Node 에서 그대로 검사한다.
// - 물리·랩 판정·복구는 단독 주행 고리(drive-loop.js → session.js) 그대로다. 경쟁 차·AI·증강·파손·출발 신호를 만들지 않는다.
// - 첫 가속(페달·키·자동 가속)이 들어오기 전에는 계산을 돌리지 않는다. 그래서 기다린 시간은 랩타임에 들어가지 않는다.
// - AG07 화면 부품은 경기 모양(cars·byId·track·tick)을 읽으므로 내 차 한 대짜리 읽기 전용 모양을 준다. race.js 의 경기가 아니다.
// - 기록은 이 고리 안(session.bestLap·lastLap)에만 있다. 저장하지 않으므로 시즌·커리어·정식 기록과 섞이지 않는다.
import { createDriveLoop } from './drive-loop.js';

const GO = Object.freeze({ phase: 'go', lit: 0, goTick: 0 });

export function createFreeDrive(track, { carId = 'car-0', hz = 60 } = {}) {
  const loop = createDriveLoop(track, { carId, hz });
  const { session } = loop;
  let waiting = true;
  const car = Object.freeze({ id: carId, slot: 1, isPlayer: true, session, finished: false, finishTime: null, ghost: null, spin: Object.freeze({ active: false, count: 0 }) });
  const race = Object.freeze({ free: true, track, cars: Object.freeze([car]), byId: Object.freeze({ [carId]: car }), get tick() { return session.tick; } });
  return Object.create(loop, {
    race: { value: race },
    waiting: { get: () => waiting },
    requestRecover: { value: () => !waiting && loop.requestRecover() },
    frame: { value(now, active) {
      if (!waiting) return loop.frame(now, active);
      // 가속이 실제 물리 계산에 실렸을 때만 출발로 확정한다. 계산이 돌기 전에 취소된 입력은 출발이 아니다
      const press = loop.input.throttle > 0 || (loop.throttleTapPending && !loop.input.brake) || loop.scriptLeft > 0;
      const steps = loop.frame(now, active && press);
      if (steps > 0) waiting = false;
      return steps;
    } },
    raceInfo: { value: () => ({ free: true, tick: session.tick, lights: GO, laps: null, cars: 1, slot: null, position: null, finished: false, finishTime: null, finishOrder: [], standings: [] }) },
  });
}
