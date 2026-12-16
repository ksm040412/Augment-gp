// 2-3a 차량 간 충돌 (PRD 2쪽 '충돌', 10쪽 2단계 '충돌·추월'). 사용자·Codex 확정 기획(2026-12-16)을 따른다.
// 순수 계산: DOM·난수·시계·화면 없음. 같은 입력이면 같은 결과(차 순서 = 출발 칸 순서로 고정).
//
// 한 번(1/60초) 계산 안의 순서 (race.js stepRace):
//   8대 moveSession(입력 → 차 물리 → 벽) → resolveContacts(이 파일) → 8대 settleSession(진행 거리·체크포인트·랩) → updateGhosts
// - 판정: 방향이 있는 사각형(OBB) 분리축 검사. 판정 크기 4.9 × 1.95m(승인값, 실제 그림 크기와 별개). 8대면 최대 28쌍.
// - 충격: 전 차량 같은 질량. 충돌 방향(법선)으로 가까워지는 속도에만 반발계수 0.10 으로 한 번 준다(멀어지는 쌍은 충격 없음).
//   쌍마다 같은 '충돌 전 속도'로 계산해 한꺼번에 더한다 → 처리 순서에 따른 치우침이 없다.
//   방향각(heading)은 바꾸지 않는다(스핀 없음). 파손·리타이어·시간 페널티 없음.
// - 겹침 보정: 위치만 3~4회 반복해 밀어낸다(승인: 4회). 반복 중에는 충격·감속을 다시 주지 않는다. 벽 밖으로 밀지 않는다.
// - 진행 정합성: 보정은 위치만 바꾸고, 진행 거리·체크포인트는 settleSession 이 '계산 시작 위치 → 최종 위치' 한 구간으로 한 번 판정한다.
//   보정만으로 다음 체크포인트(결승선 포함)를 넘지 못하게 막는다.
// - 제외: 출발 잠금 중(차가 움직이지 않음), 완주한 차, 복구 고스트.
// - 접촉 기록: 쌍마다 시작·유지·종료를 구분하고 상대·시각·방향·충격 크기·횟수를 남긴다(L14·R03·L05 증강 연동 준비, 효과는 3단계).
import { DT } from './params.js';
import { deltaS } from './track.js';
import { clampInsideWall } from './session.js';

export const CONTACT = Object.freeze({
  length: 4.9,          // 판정 길이 m (승인)
  width: 1.95,          // 판정 폭 m (승인)
  restitution: 0.10,    // 반발계수 (승인 초기값)
  iterations: 4,        // 겹침 보정 반복 (승인: 3~4회부터)
  extraIterations: 8,   // 4회 뒤에도 1mm 넘게 겹쳐 있으면 더 반복하는 최대 횟수 (제안: 벽-차-차 끼임처럼 사슬로 밀리는 경우)
  tolerance: 0.001,     // 남은 겹침 허용 m (제안)
  ghostTime: 1.5,       // 복구 뒤 충돌 제외 최소 시간 s (승인)
  ghostMax: 5.0,        // 고스트 최대 시간 s (제안): 그때도 겹쳐 있으면 튕기지 않고 천천히 풀며 정상 충돌로 돌아간다
  softPush: 0.10,       // 고스트 강제 종료 뒤 겹침을 푸는 한 계산 최대 이동 m (제안, 충격 없음)
  scrub: 0.10,          // 속도 손실 (제안): 충돌 방향 접근 속도 1m/s 마다 두 차 모두 0.1m/s 감속
  pushGain: 2.0,        // 후방 추돌 첫 충격으로 앞차가 얻는 앞 방향 속도 상한 m/s (제안)
  rearCos: Math.SQRT1_2,// 후방 추돌 판정: 두 차 방향·충돌 방향이 45° 안 (제안)
  near: 0.03,           // 접촉 상태 판정 여유 m (제안): 보정 직후 0 간격으로 시작·종료가 깜빡이지 않게
  endTicks: 6,          // 접촉 종료: 6계산(0.1초) 연속 떨어졌을 때 (제안)
  entryWindow: 2 * DT,  // 충돌 방향 고르기: 이번 계산 안팎에 겹치기 시작한 축만 '충돌 방향' 후보 (제안)
  crossBack: 0.001,     // 보정으로 체크포인트를 넘으면 선 바로 앞(1mm)까지 되돌림
  slop: 0.0001,         // 겹침 보정은 0.1mm 더 떼어 놓는다(소수점 오차로 '딱 닿음'이 겹침으로 남지 않게)
});

// AI 최소 앞차 감속용 '바로 앞차' 찾기 범위 (제안): 진행 거리 앞 look + 지금 속도로 decel(m/s²) 감속해 서는 거리, 옆 거리 차 lane 안
export const AHEAD = Object.freeze({ look: 40, decel: 12, lane: 2.4 });

const SIZE = { hl: CONTACT.length / 2, hw: CONTACT.width / 2 };
const QUICK2 = (CONTACT.length + CONTACT.width + CONTACT.near) ** 2; // 중심 거리 빠른 제외

function box(car) {
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  return { x: car.x, y: car.y, fx: c, fy: s, rx: -s, ry: c };
}
const radius = (b, ax, ay) => SIZE.hl * Math.abs(b.fx * ax + b.fy * ay) + SIZE.hw * Math.abs(b.rx * ax + b.ry * ay);

// 분리축 4개 각각의 겹침 깊이. 한 축이라도 떨어져 있으면 null. pad 만큼 가까우면 겹친 것으로 본다(접촉 상태 판정용)
export function overlapAxes(A, B, pad = 0) {
  const dx = B.x - A.x, dy = B.y - A.y;
  const out = [];
  for (const [ax, ay] of [[A.fx, A.fy], [A.rx, A.ry], [B.fx, B.fy], [B.rx, B.ry]]) {
    const d = dx * ax + dy * ay;
    const depth = radius(A, ax, ay) + radius(B, ax, ay) + pad - Math.abs(d);
    if (depth <= 0) return null;
    const sg = d < 0 ? -1 : 1; // A → B 방향
    out.push({ nx: ax * sg, ny: ay * sg, depth });
  }
  return out;
}
// 두 차(차 객체 {x, y, heading})의 판정 사각형이 겹치는가
export const boxesOverlap = (a, b, pad = 0) => !!overlapAxes(box(a), box(b), pad);

// 충돌 방향(A → B 단위 벡터) 고르기: 이번 계산에 가장 늦게 겹치기 시작한 축(깊이 ÷ 접근 속도가 가장 작은 축).
// 고속 정면충돌처럼 깊이 들어가도 옆으로 튕기지 않고 앞뒤 방향으로 밀어낸다. 그런 축이 없으면(나란히 겹침) 가장 얕은 축.
function chooseNormal(axes, ca, cb) {
  let best = null, bestT = Infinity;
  for (const a of axes) {
    const closing = (ca.vx - cb.vx) * a.nx + (ca.vy - cb.vy) * a.ny;
    if (closing > 1e-9) { const t = a.depth / closing; if (t < bestT) { bestT = t; best = a; } }
  }
  if (best && bestT <= CONTACT.entryWindow) return best;
  return axes.reduce((m, a) => (a.depth < m.depth ? a : m));
}
// 정해진 방향 n 으로 잰 겹침 깊이 (부호 있음: 음수면 그 방향으로는 떨어져 있음)
const depthAlong = (A, B, nx, ny) => radius(A, nx, ny) + radius(B, nx, ny) - ((B.x - A.x) * nx + (B.y - A.y) * ny);

// 같은 방향으로 달리다 뒤차가 앞차를 민 접촉인가: 뒤차 번호 또는 -1. n 은 a → b
function rearOf(a, b, A, B, nx, ny) {
  const c = CONTACT.rearCos;
  if (A.fx * B.fx + A.fy * B.fy < c) return -1;
  const na = A.fx * nx + A.fy * ny, nb = B.fx * nx + B.fy * ny;
  if (Math.abs(na) < c || Math.abs(nb) < c) return -1;
  return na > 0 ? a : b; // n 이 a 의 앞쪽이면 b 가 앞차 → a 가 뒤차
}

const forwardOf = (car) => car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
const pairKey = (a, b) => `${a}:${b}`;

// 경기 하나의 접촉 상태 (race.js createRace 가 만든다)
export function createContactState(race) {
  for (const c of race.cars) {
    c.ghost = null;                                     // 복구 고스트 { since, until, max } (계산 순번)
    c.seenRecoveries = c.session.recoveries;
    c.contact = { count: 0, active: [], last: null };   // 접촉 시작 횟수, 지금 닿아 있는 상대 ID, 마지막 접촉 시작 기록
  }
  return { pairs: new Map(), soft: new Set(), log: [] };
}

function endPair(race, key, rec, tick, reason) {
  const st = race.contact;
  const A = race.cars[rec.a], B = race.cars[rec.b];
  st.pairs.delete(key);
  st.soft.delete(key);
  A.contact.active = A.contact.active.filter((id) => id !== B.id);
  B.contact.active = B.contact.active.filter((id) => id !== A.id);
  st.log.push({ type: 'end', tick, time: tick * DT, a: A.id, b: B.id, startTick: rec.start, ticks: rec.ticks, peak: rec.peak, total: rec.total, reason });
}

// 한 차가 이번 접촉에서 받은 방향(밀린 방향)과 크기를 그 차 기준(앞 +, 오른쪽 +)으로도 남긴다
function hitRecord(car, otherId, tick, px, py, impulse) {
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  return { other: otherId, tick, time: tick * DT, dirX: px, dirY: py, forward: px * c + py * s, lateral: -px * s + py * c, impulse };
}

// moved[k]: 이번 계산에 k번째 차가 움직였는가 (moveSession 결과). 잠금 중이면 모두 false → 아무것도 하지 않는다
export function resolveContacts(race, tick, moved) {
  const st = race.contact;
  const C = CONTACT;
  const cars = race.cars;
  const bodies = [];
  cars.forEach((c, k) => { if (moved[k] && !c.finished && !c.ghost && c.session.recoveries === c.seenRecoveries) bodies.push(k); });
  const inBody = new Set(bodies);
  // 충돌 대상에서 빠진 차(완주·고스트·복구)의 접촉은 바로 끝낸다
  for (const [key, rec] of st.pairs) if (!inBody.has(rec.a) || !inBody.has(rec.b)) endPair(race, key, rec, tick, 'excluded');
  if (bodies.length < 2) return;

  const car = (k) => cars[k].session.car;
  const boxes = new Map(bodies.map((k) => [k, box(car(k))]));
  // 1) 판정: 접촉 상태(여유 near 포함)와 실제 겹침
  const near = new Set();
  const hits = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      const A = boxes.get(a), B = boxes.get(b);
      if ((B.x - A.x) ** 2 + (B.y - A.y) ** 2 > QUICK2) continue;
      if (!overlapAxes(A, B, C.near)) continue;
      const key = pairKey(a, b);
      near.add(key);
      const axes = overlapAxes(A, B, 0);
      if (!axes) continue;
      const n = chooseNormal(axes, car(a), car(b));
      hits.push({ a, b, key, nx: n.nx, ny: n.ny, rear: rearOf(a, b, A, B, n.nx, n.ny), j: 0 });
    }
  }
  // 2) 접촉 시작·유지·종료: 실제로 겹쳐야 시작하고, 여유(near) 안에 있는 동안 유지, endTicks 동안 떨어져 있으면 끝.
  //    지속 접촉은 한 번의 접촉으로 센다(매 계산 새 충돌로 세지 않는다)
  const started = [];
  for (const h of hits) {
    if (st.pairs.has(h.key)) continue;
    const rec = { a: h.a, b: h.b, start: tick, last: tick, ticks: 0, peak: 0, total: 0 };
    st.pairs.set(h.key, rec);
    started.push(rec);
  }
  for (const key of near) {
    const rec = st.pairs.get(key);
    if (!rec) continue;
    rec.last = tick;
    rec.ticks += 1;
  }
  for (const [key, rec] of st.pairs) if (!near.has(key) && tick - rec.last >= C.endTicks) endPair(race, key, rec, tick, 'apart');

  // 3) 충격 (쌍마다 한 번, 충돌 전 속도로 계산해 한꺼번에 더한다)
  const before = new Map(bodies.map((k) => [k, { vx: car(k).vx, vy: car(k).vy, fwd: forwardOf(car(k)) }]));
  const dv = new Map(bodies.map((k) => [k, { x: 0, y: 0, scrub: 0, gainCap: Infinity }]));
  for (const h of hits) {
    if (st.soft.has(h.key)) continue; // 고스트 강제 종료 뒤 겹침: 충격 없이 천천히 푼다
    const va = before.get(h.a), vb = before.get(h.b);
    const vn = (vb.vx - va.vx) * h.nx + (vb.vy - va.vy) * h.ny; // 음수 = 가까워지는 중
    if (!(vn < 0)) continue;                                       // 멀어지거나 나란히: 추가 충격 금지
    const jn = (-(1 + C.restitution) * vn) / 2;                    // 같은 질량: 차마다 바뀌는 법선 속도
    h.j = jn;
    const da = dv.get(h.a), db = dv.get(h.b);
    da.x -= h.nx * jn; da.y -= h.ny * jn;
    db.x += h.nx * jn; db.y += h.ny * jn;
    const rec = st.pairs.get(h.key);
    // 상대 속도에 비례한 속도 손실: 접촉이 시작된 계산에만 (지속 접촉에서 매 계산 감속을 쌓지 않는다 → 밀리는 앞차가 손해 보지 않음)
    if (rec.start === tick) { da.scrub += C.scrub * -vn; db.scrub += C.scrub * -vn; }
    if (h.rear >= 0) {
      // 후방 추돌: 앞차의 앞 방향 속도 이득을 제한한다. 첫 충격은 pushGain 까지, 지속 밀기(이미 닿아 있던 쌍)는 0.
      // 그리고 뒤차의 충돌 전 앞 방향 속도를 넘지 못한다 → 밀어서 더 빨라지는 이득이 없다
      const front = h.rear === h.a ? h.b : h.a;
      const cap = Math.min(rec.start < tick ? 0 : C.pushGain, Math.max(0, before.get(h.rear).fwd - before.get(front).fwd));
      const df = dv.get(front);
      df.gainCap = Math.min(df.gainCap, cap);
    }
    rec.peak = Math.max(rec.peak, jn);
    rec.total += jn;
  }
  for (const k of bodies) {
    const d = dv.get(k);
    if (!d.x && !d.y && !d.scrub) continue;
    const c = car(k);
    c.vx += d.x; c.vy += d.y;
    if (d.gainCap < Infinity) {
      const fx = Math.cos(c.heading), fy = Math.sin(c.heading);
      const gain = forwardOf(c) - before.get(k).fwd;
      if (gain > d.gainCap) { c.vx -= fx * (gain - d.gainCap); c.vy -= fy * (gain - d.gainCap); }
    }
    if (d.scrub > 0) {
      const sp = Math.hypot(c.vx, c.vy);
      const keep = sp > 0 ? Math.max(0, sp - d.scrub) / sp : 0;
      c.vx *= keep; c.vy *= keep;
    }
  }

  // 접촉 시작 기록 (충격 크기 포함)
  for (const rec of started) {
    const h = hits.find((x) => x.a === rec.a && x.b === rec.b);
    const A = cars[rec.a], B = cars[rec.b];
    const { nx, ny } = h;
    const jn = h.j;
    const soft = st.soft.has(pairKey(rec.a, rec.b));
    A.contact.count += 1; B.contact.count += 1;
    A.contact.active.push(B.id); B.contact.active.push(A.id);
    A.contact.last = hitRecord(car(rec.a), B.id, tick, -nx, -ny, jn);
    B.contact.last = hitRecord(car(rec.b), A.id, tick, nx, ny, jn);
    st.log.push({ type: 'start', tick, time: tick * DT, a: A.id, b: B.id, nx, ny, impulse: jn, soft });
  }

  // 4) 겹침 보정 (위치만, 4회 반복). 쌍마다 밀 거리를 모아 한꺼번에 옮긴다(처리 순서 치우침 없음)
  const fixed = new Map(hits.map((h) => [h.key, h]));
  const pinned = new Map(); // 벽에 붙어 더 밀 수 없는 차 → 바깥 법선. 벽에 붙은 차에 기대 있는 차도 같은 방향으로 막힌 것으로 본다
  const softUsed = new Map(); // 천천히 푸는 쌍이 이번 계산에 쓴 이동 거리
  const track = race.track;
  const sMove = new Map(bodies.map((k) => [k, cars[k].session.pending.p.s]));
  for (let it = 0; it < C.iterations + C.extraIterations; it++) {
    const corr = new Map();
    let worst = 0;
    for (const k of bodies) boxes.set(k, box(car(k)));
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        const A = boxes.get(a), B = boxes.get(b);
        if ((B.x - A.x) ** 2 + (B.y - A.y) ** 2 > QUICK2) continue;
        const axes = overlapAxes(A, B, 0);
        if (!axes) continue;
        const key = pairKey(a, b);
        const f = fixed.get(key);
        const n = f || chooseNormal(axes, car(a), car(b));
        let depth = depthAlong(A, B, n.nx, n.ny);
        if (!(depth > 0)) continue;
        worst = Math.max(worst, depth);
        depth += C.slop;
        if (st.soft.has(key)) {
          const used = softUsed.get(key) || 0;
          depth = Math.min(depth, C.softPush - used);
          if (!(depth > 0)) continue;
          softUsed.set(key, used + depth);
        }
        // 나누기: 기본 반반. 같은 방향 후방 접촉은 뒤차만 물러난다(밀어서 앞차를 앞으로 보내는 이득 없음).
        // 벽에 붙은 차를 벽 쪽으로 미는 몫은 상대 차가 모두 가진다(벽과 차 사이 끼임)
        const rear = f ? f.rear : rearOf(a, b, A, B, n.nx, n.ny);
        let wa = rear === a ? 1 : rear === b ? 0 : 0.5;
        const pa = pinned.get(a), pb = pinned.get(b);
        const wallA = !!pa && -(n.nx * pa.nx + n.ny * pa.ny) > 0; // a 를 미는 방향(−n)이 a 의 벽 쪽
        const wallB = !!pb && n.nx * pb.nx + n.ny * pb.ny > 0;    // b 를 미는 방향(+n)이 b 의 벽 쪽
        if (wallA && wallB) wa = 0.5;
        else if (wallA) { wa = 0; if (!pinned.has(b)) pinned.set(b, { nx: pa.nx, ny: pa.ny }); } // b 도 a 너머 벽에 막힘
        else if (wallB) { wa = 1; if (!pinned.has(a)) pinned.set(a, { nx: pb.nx, ny: pb.ny }); }
        const wb = 1 - wa;
        const ca = corr.get(a) || { x: 0, y: 0 }, cb = corr.get(b) || { x: 0, y: 0 };
        ca.x -= n.nx * depth * wa; ca.y -= n.ny * depth * wa;
        cb.x += n.nx * depth * wb; cb.y += n.ny * depth * wb;
        corr.set(a, ca); corr.set(b, cb);
      }
    }
    if (!corr.size || (it >= C.iterations && worst <= C.tolerance)) break;
    for (const [k, d] of corr) {
      if (!d.x && !d.y) continue;
      const ses = cars[k].session, c = ses.car;
      c.x += d.x; c.y += d.y;
      ses.pending.touched = true;
      const w = clampInsideWall(ses);
      if (w) pinned.set(k, w);
      // 보정만으로 다음 체크포인트(결승선 포함)를 넘지 않는다: 자기 주행으로 넘지 않았는데 보정으로 넘었으면 선 바로 앞으로
      const pend = ses.pending;
      const cpS = track.checkpoints[ses.nextCp];
      const toCp = deltaS(track, pend.sPrev, cpS);
      const byMove = deltaS(track, pend.sPrev, sMove.get(k));
      const now = deltaS(track, pend.sPrev, pend.p.s);
      if (toCp > 0 && !(toCp <= byMove) && toCp <= now) {
        const back = now - toCp + C.crossBack, i = pend.p.index;
        c.x -= track.tx[i] * back; c.y -= track.ty[i] * back;
        clampInsideWall(ses);
      }
    }
  }
}

// 복구 고스트 (settleSession·완주 기록 뒤에 부른다): 복구한 차는 최소 1.5초 동안 다른 차와 부딪히지 않는다.
// 1.5초가 지나도 겹쳐 있으면 겹침이 풀릴 때 끝낸다(끝나는 순간 튕김 없음). 최대 5초가 지나도 겹쳐 있으면 끝내되
// 그 쌍은 충격 없이 천천히 푼다(soft). 고스트 중 다시 복구하면 1.5초를 새로 세지만 최대 시간은 처음 고스트에서 늘리지 않는다
// (단, 마지막 복구 뒤 1.5초는 보장) → 반복 복구로 끝없이 고스트를 유지할 수 없다.
export function updateGhosts(race, tick) {
  const C = CONTACT;
  // 완주한 차는 그 계산부터 충돌 대상이 아니다: 남은 접촉을 바로 끝낸다
  for (const [key, rec] of race.contact.pairs) if (race.cars[rec.a].finished || race.cars[rec.b].finished) endPair(race, key, rec, tick, 'finished');
  const ticksOf = (s) => Math.round(s / DT);
  for (const c of race.cars) {
    if (c.session.recoveries !== c.seenRecoveries) {
      c.seenRecoveries = c.session.recoveries;
      const until = tick + ticksOf(C.ghostTime);
      c.ghost = c.ghost ? { since: c.ghost.since, until, max: Math.max(c.ghost.max, until) } : { since: tick, until, max: tick + ticksOf(C.ghostMax) };
      race.contact.log.push({ type: 'ghost', tick, time: tick * DT, a: c.id });
    }
  }
  const active = race.cars.map((c, k) => k).filter((k) => !race.cars[k].finished && !race.cars[k].ghost);
  race.cars.forEach((c, k) => {
    if (!c.ghost || tick < c.ghost.until) return;
    const over = active.filter((o) => boxesOverlap(c.session.car, race.cars[o].session.car));
    if (!over.length || tick >= c.ghost.max) {
      for (const o of over) race.contact.soft.add(o < k ? pairKey(o, k) : pairKey(k, o));
      c.ghost = null;
      race.contact.log.push({ type: 'ghost-end', tick, time: tick * DT, a: c.id, overlapped: over.map((o) => race.cars[o].id) });
      active.push(k);
    }
  });
  // 천천히 풀던 쌍은 떨어지면 보통 쌍으로 돌아간다
  for (const key of [...race.contact.soft]) {
    const [a, b] = key.split(':').map(Number);
    const A = race.cars[a], B = race.cars[b];
    if (A.finished || B.finished || A.ghost || B.ghost || !boxesOverlap(A.session.car, B.session.car)) race.contact.soft.delete(key);
  }
}

// AI 최소 앞차 감속용: 같은 진행 방향으로 바로 앞(진행 거리 40m + 지금 속도의 감속 거리 안, 옆 거리 차 2.4m 안)에 있는 차.
// { id, space: 앞뒤 차 사이 빈 거리(m), speed: 그 차의 코스 방향 속도(m/s) } 또는 null. 읽기만 한다.
// 완주한 차·고스트 차는 부딪히지 않으므로 보지 않는다. 자기가 고스트면 보지 않는다.
export function carAhead(race, entry) {
  if (entry.finished || entry.ghost) return null;
  const { track } = race;
  const me = entry.session;
  const v = Math.max(0, forwardOf(me.car));
  const look = AHEAD.look + (v * v) / (2 * AHEAD.decel);
  let best = null;
  for (const c of race.cars) {
    if (c === entry || c.finished || c.ghost) continue;
    const o = c.session;
    const ds = deltaS(track, me.s, o.s);
    if (!(ds > 0 && ds <= look)) continue;
    if (Math.abs(o.lateral - me.lateral) >= AHEAD.lane) continue;
    const tx = track.tx[o.index], ty = track.ty[o.index];
    if (Math.cos(o.car.heading) * tx + Math.sin(o.car.heading) * ty <= 0) continue; // 반대 방향 차는 '앞차'가 아니다
    if (!best || ds < best.ds) best = { id: c.id, ds, space: ds - CONTACT.length, speed: Math.max(0, o.car.vx * tx + o.car.vy * ty) };
  }
  return best && { id: best.id, space: best.space, speed: best.speed };
}
