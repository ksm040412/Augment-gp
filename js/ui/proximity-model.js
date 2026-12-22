// 2-3c-3: 표시용 관측. 경기 객체에 어떤 값도 다시 쓰지 않는다.
import { CAR_SIZE } from '../sim/params.js';
import { CONTACT } from '../sim/contact.js';
import { deltaS } from '../sim/track.js';

export const PROXIMITY = Object.freeze({
  off: 0, approach: 1, alongside: 2, danger: 3,
  sideMin: CAR_SIZE.width * 0.55, // 차 중앙이 아니라 옆줄에 있는 차
  approachSide: CAR_SIZE.width * 2.3,
  alongsideSide: CAR_SIZE.width * 2.125,
  alongsideLength: CAR_SIZE.length + 0.6,
  rearReach: CAR_SIZE.length * 4.8,
  rearClosing: 1.25, rearArrival: 2, // m/s, s
  alertHorizon: 0.45, alertPad: 0.12, // 같은 자세·속도를 잠깐 유지한다고 본 표시 전용 여유
  centerBand: CAR_SIZE.width * 0.225,
  holdTicks: 8,
});

const P = PROXIMITY, eps = 1e-8;
const halfLength = CONTACT.length / 2, halfWidth = CONTACT.width / 2;
const contactDistance2 = CONTACT.length ** 2 + CONTACT.width ** 2;

// A의 몸체 좌표에서 상대 B는 (f,l), 속도차 (df,dl), 방향 상대각의 cos/sin = (c,s).
// 기존 충돌 사각형의 네 분리축에서 겹치는 시간 구간들이 실제로 만나는지 검사한다.
// 사각형을 원으로 바꾸거나 스핀/역주행을 속력만으로 오판하지 않는다. 충돌 계산의 대체가 아니다.
export function sweptCollisionTime(f, l, df, dl, c, s, horizon, pad = 0) {
  const a = Math.abs(c), b = Math.abs(s);
  const long = halfLength * (1 + a) + halfWidth * b + pad;
  const wide = halfWidth * (1 + a) + halfLength * b + pad;
  let first = 0, last = horizon;
  for (let axis = 0; axis < 4; axis++) {
    const x = axis === 0 ? f : axis === 1 ? l : axis === 2 ? f * c + l * s : -f * s + l * c;
    const v = axis === 0 ? df : axis === 1 ? dl : axis === 2 ? df * c + dl * s : -df * s + dl * c;
    const reach = axis % 2 ? wide : long;
    if (Math.abs(v) < eps) {
      if (Math.abs(x) >= reach) return Infinity;
    } else {
      const t1 = (-reach - x) / v, t2 = (reach - x) / v;
      first = Math.max(first, Math.min(t1, t2));
      last = Math.min(last, Math.max(t1, t2));
      if (first > last) return Infinity;
    }
  }
  return first;
}

const eligible = entry => !entry.finished && !entry.ghost && entry.session.recoveries === entry.seenRecoveries;
const movingBack = car => car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading) < -0.7;

export function createProximityModel(race) {
  const player = race.cars.find(car => car.isPlayer);
  const output = { left: P.off, right: P.off };
  const latches = [
    { entry: null, risk: P.off, until: 0, wider: false },
    { entry: null, risk: P.off, until: 0, wider: false },
  ];
  // 방향별로 화면에 접근을 올린 그 차만 보관한다. 빨강이나 다른 옆차에게 자격을 넘기지 않는다.
  const handoff = [null, null];
  let lastTick = -1, playerRecoveries = player.session.recoveries;
  function clear() {
    lastTick = -1;
    playerRecoveries = player.session.recoveries;
    output.left = output.right = P.off;
    handoff.fill(null);
    for (const l of latches) { l.entry = null; l.risk = P.off; l.until = 0; l.wider = false; }
    return output;
  }
  return {
    clear,
    source(side){return latches[side==='left'?0:1].entry?.id;},
    sample() {
      if (player.session.locked || !eligible(player)) return clear();
      const tick = race.tick;
      if (tick === lastTick) return output;
      if (tick < lastTick || playerRecoveries !== player.session.recoveries) clear();
      lastTick = tick;
      const pa = player.session, a = pa.car, c = Math.cos(a.heading), s = Math.sin(a.heading);
      const playerUnstable = player.spin?.active || movingBack(a);
      const best = [0, 1].map(() => ({ entry: null, risk: P.off, distance: Infinity, wider: false }));
      const mayHold = [false, false], keepHandoff = [false, false];
      for (const entry of race.cars) {
        if (entry === player || !eligible(entry) || entry.session.locked) continue;
        const q = entry.session, b = q.car, dx = b.x - a.x, dy = b.y - a.y;
        const dfWorld = b.vx - a.vx, dlWorld = b.vy - a.vy;
        const dist2 = dx * dx + dy * dy;
        const reach = Math.max(P.rearReach + 4, Math.hypot(dfWorld, dlWorld) * P.alertHorizon + 6);
        if (dist2 > reach * reach) continue;
        const f = dx * c + dy * s, l = -dx * s + dy * c;
        const df = dfWorld * c + dlWorld * s, dl = -dfWorld * s + dlWorld * c;
        const angle = b.heading - a.heading, co = Math.cos(angle), si = Math.sin(angle);
        const closing = f * df + l * dl;
        // 굽은 코스도 허용하되, 화면에서 가까워 보이는 먼 반대쪽 구간은 예측/일반 표시에서 제외.
        // 랩 경계를 감는 s 차이만 사용하며 순위나 기록상의 진행 거리는 쓰지 않는다.
        const sameRoad = Math.abs(deltaS(race.track, pa.s, q.s)) <= Math.max(10, Math.sqrt(dist2) * 1.55 + 5);
        const centered = Math.abs(l) <= P.centerBand;
        const side = l < 0 ? 0 : 1;
        const soft = sameRoad && !playerUnstable && !entry.spin?.active && !movingBack(b) && co > 0.5;
        const bareOverlap = dist2 < contactDistance2 && sweptCollisionTime(f, l, 0, 0, co, si, 0) === 0;
        // 차 중심이 잠시 멀어져도 옆면/모서리를 가로지를 수 있다. 실제 사각형 교차가 우선이다.
        // 12cm 여유에만 중심 접근 조건을 붙여 그냥 나란히 달리는 차를 빨갛게 만들지 않는다.
        const danger = bareOverlap || sameRoad && (
          sweptCollisionTime(f, l, df, dl, co, si, P.alertHorizon) !== Infinity ||
          closing < -eps && sweptCollisionTime(f, l, df, dl, co, si, P.alertHorizon, P.alertPad) !== Infinity
        );

        const lateral = Math.abs(l), softSide = soft && lateral >= P.sideMin;
        const beside = softSide && Math.abs(f) <= P.alongsideLength;
        let approaches = false;
        if (softSide && f < -P.alongsideLength && f >= -P.rearReach && lateral <= P.approachSide && df >= P.rearClosing) {
          const t = (-f - P.alongsideLength) / df, arrivalSide = (l + dl * t) * (side === 0 ? -1 : 1);
          approaches = t <= P.rearArrival && arrivalSide >= P.sideMin * 0.5 && arrivalSide <= P.approachSide + 0.7;
        }
        const prior = handoff[side];
        const continues = prior?.entry === entry && prior.recoveries === q.recoveries &&
          lateral <= P.approachSide && (approaches || beside);
        if (continues) keepHandoff[side] = true;
        const wider = beside && continues && lateral > P.alongsideSide;
        const risk = danger ? P.danger : beside && (lateral <= P.alongsideSide || wider) ? P.alongside
          : approaches ? P.approach : P.off;
        for (let k = 0; k < 2; k++) {
          if ((k === side || centered && risk === P.danger) &&
            (risk > best[k].risk || risk > P.off && risk === best[k].risk && dist2 < best[k].distance)) {
            best[k].entry = entry; best[k].risk = risk; best[k].distance = dist2;
            best[k].wider = risk === P.alongside && wider;
          }
          if (latches[k].entry === entry && (k === side || centered && latches[k].risk === P.danger)) {
            // 가까운 경계의 흔들림만 버틴다. 멀어짐, 고스트/복구, 반대쪽 이동 등은 즉시 지운다.
            mayHold[k] = latches[k].risk === P.danger ? dist2 <= 64 && closing <= eps
              : soft && f >= -P.rearReach - 1 && f <= P.alongsideLength + 0.7 &&
                lateral >= P.sideMin - 0.35 && lateral <= P.approachSide + 0.55 &&
                (!latches[k].wider || beside && continues);
          }
        }
      }
      for (let k = 0; k < 2; k++) {
        const current = latches[k], next = best[k];
        if (!keepHandoff[k]) handoff[k] = null;
        if ((next.risk !== P.off && next.risk >= current.risk) || tick >= current.until || !mayHold[k]) {
          current.entry = next.entry; current.risk = next.risk; current.until = tick + P.holdTicks; current.wider = next.wider;
          if (next.risk === P.approach && handoff[k]?.entry !== next.entry)
            handoff[k] = { entry: next.entry, recoveries: next.entry.session.recoveries };
        }
      }
      output.left = latches[0].risk;
      output.right = latches[1].risk;
      return output;
    },
  };
}
