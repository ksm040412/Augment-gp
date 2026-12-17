// 2-3b-3 추월 사건. AI가 세운 계획이나 화면 순위가 아니라 같은 랩의 실제 진행으로 판정한다.
import { DT } from './params.js';

export const OVERTAKE_HOLD_TICKS = Math.round(0.5 / DT);
export const OVERTAKE_EPS = 1e-6; // 수치상 동률만 흡수한다(m). 차폭·최소 추월 간격이 아니다.

export function createOvertakeState(count) {
  const pairs = [];
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
    pairs.push({ i, j, order: 0, passTick: null });
  }
  return { pairs, prev: [], tick: null, log: [] };
}

// row: { id, lap(완료 랩 수), progress(체크포인트 유효 거리), motion(보정 없는 이번 전진) }
// null: 출발 전·완주·복구·고스트·보정·역방향 등, 추월을 관측할 수 없는 차.
// 한 번의 계산 끝에서만 호출한다. 먼저 앞이 된 틱은 시작점이고, 이후 30틱(0.5초)을 연속 유지해야 기록한다.
export function recordOvertakes(state, tick, rows) {
  if (tick === state.tick) return;
  const prev = tick === state.tick + 1 && state.tick !== null ? state.prev : [];
  for (const pair of state.pairs) {
    const { i, j } = pair;
    const a = rows[i], b = rows[j], pa = prev[i], pb = prev[j];
    const sameLap = a && b && a.lap === b.lap && a.motion >= -OVERTAKE_EPS && b.motion >= -OVERTAKE_EPS;
    const diff = sameLap ? a.progress - b.progress : 0;
    const order = Math.abs(diff) <= OVERTAKE_EPS ? 0 : Math.sign(diff);
    // 새 랩·복구 직후·누락된 관측 등 불연속이면 당시 순서만 기준으로 삼는다.
    const continuous = sameLap && pa && pb && pa.lap === a.lap && pb.lap === b.lap &&
      Math.abs(a.progress - pa.progress - a.motion) <= OVERTAKE_EPS &&
      Math.abs(b.progress - pb.progress - b.motion) <= OVERTAKE_EPS;
    if (!continuous) {
      pair.order = order;
      pair.passTick = null;
    } else if (!order) {
      // 동률은 유지 시간을 끊는다. 슬롯 순서로는 앞선 것으로 보지 않는다.
      pair.passTick = null;
    } else if (order !== pair.order) {
      const relativeMotion = order * (a.motion - b.motion);
      const leader = order > 0 ? a : b;
      pair.passTick = pair.order && relativeMotion > OVERTAKE_EPS && leader.motion > OVERTAKE_EPS ? tick : null;
      pair.order = order;
    } else if (pair.passTick !== null && tick - pair.passTick === OVERTAKE_HOLD_TICKS) {
      const [passer, passed] = order > 0 ? [a, b] : [b, a];
      state.log.push(Object.freeze({
        passerId: passer.id, passedId: passed.id, lap: passer.lap + 1,
        passTick: pair.passTick, tick, time: tick * DT,
      }));
      pair.passTick = null;
    }
  }
  state.prev = rows;
  state.tick = tick;
}
