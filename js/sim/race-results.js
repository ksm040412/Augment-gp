// 2-4 한 경기만 다룬다. 정식 완주 순서는 race.js, 점수표는 PRD 2쪽.
import { goTickOf, stepRace } from './race.js';
import { sportingReviewOf } from './sporting-review.js';
import { DT } from './params.js';
import { endRaceAugments, finishedAugmentIds } from './augment.js';
import { endOpponentAugments } from './opponent-augments.js';

export const RACE_POINTS = Object.freeze([10, 8, 6, 5, 4, 3, 2, 1]);
const FINISH_LIMIT = 10 * 60 * 60; // 제안: 플레이어 완주 뒤 최대 10분의 경기 계산, 이 안에 못 끝내면 점수 없음
const MAX_BATCH = 48;
// 경기 객체가 달라지면 새 경기. 결과를 열고 닫을 때에는 이 불변 기록만 읽고 점수를 다시 더하지 않는다.
const results = new WeakMap();

export function getRaceResult(race) {
  const previous = results.get(race);
  if (previous) return previous;
  if (race.finishOrder.length !== RACE_POINTS.length || new Set(race.finishOrder).size !== RACE_POINTS.length) return null;
  const cars = race.finishOrder.map(id => race.byId[id]);
  if (cars.some(c => !c?.finished || !Number.isFinite(c.finishTime))) return null;
  const startDelay = race.lights ? goTickOf(race.lights) * DT : 0;
  const classified=cars.map((car,order)=>({car,order,steward:sportingReviewOf(race,car.id)}));
  if(classified.some(x=>x.steward?.seconds>0))
    classified.sort((a,b)=>(a.car.finishTime+(a.steward?.seconds??0))-(b.car.finishTime+(b.steward?.seconds??0))||a.order-b.order);
  const entries = classified.map(({car:c,steward}, i) => {
    const entry = { carId: c.id, rank: i + 1, points: RACE_POINTS[i], finishTime: c.finishTime,
      elapsedTime: Math.max(0, c.finishTime - startDelay), bestLap: c.session.bestLap };
    if(steward){
      entry.sportingReview=steward;
      entry.adjustedElapsedTime=entry.elapsedTime+steward.seconds;
    }
    const augments = finishedAugmentIds(race, c.id);
    if (augments) entry.augments = augments;
    return Object.freeze(entry);
  });
  const result = Object.freeze({ entries: Object.freeze(entries), pointsTotal: entries.reduce((n, v) => n + v.points, 0) });
  results.set(race, result);
  return result;
}

// 기존 60Hz 한 틱을 여러 번 호출할 뿐, 물리·AI·충돌·완주 판정을 바꾸지 않는다.
export function createRaceFinish(race, { limitTicks = FINISH_LIMIT } = {}) {
  if (!Number.isSafeInteger(limitTicks) || limitTicks < 1) throw new Error('결과 계산 한도 오류');
  const player = race.cars.find(c => c.isPlayer);
  const total = race.cars.length;
  const clearIncomplete = () => { endRaceAugments(race); endOpponentAugments(race); };
  const snapshot = () => {
    const finished = race.finishOrder.length;
    if (!player.finished) return { phase: 'racing', finished, total, result: null };
    const result = getRaceResult(race);
    const exhausted = race.tick - player.finishTick >= limitTicks;
    return { phase: result ? 'complete' : exhausted || finished === total ? 'incomplete' : 'settling', finished, total, result };
  };
  return {
    snapshot,
    advance(maxSteps = MAX_BATCH, canStep = () => true) {
      if (!Number.isSafeInteger(maxSteps) || maxSteps < 0) throw new Error('한 묶음 계산 수 오류');
      const phase = snapshot().phase;
      if (phase === 'incomplete') clearIncomplete();
      if (phase !== 'settling' || maxSteps === 0) return 0;
      const endTick = player.finishTick + limitTicks;
      // 완주 뒤 플레이어의 새 입력은 받지 않는다. 완주한 AI를 포함한 나머지는 이전과 같은 운전자다.
      if (player.driver.type === 'human') player.driver.setInput?.();
      let steps = 0;
      while (steps < Math.min(maxSteps, MAX_BATCH) && race.tick < endTick && race.finishOrder.length < total && canStep()) {
        stepRace(race);
        steps++;
      }
      if (race.tick >= endTick && race.finishOrder.length < total) clearIncomplete();
      return steps;
    },
  };
}
