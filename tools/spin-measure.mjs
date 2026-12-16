// 2-3a-2 충돌 스핀 측정 (개발용, 게임 실행에 필요 없음): 상황별로 맞은 차의 최대 방향 변화·속도 손실·회복 시간을 출력한다.
// node tools/spin-measure.mjs  → 표. 화면 없이 경기 계산(race.js)만 쓴다.
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createRace, stepRace, setDriver } from '../js/sim/race.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { CONTACT } from '../js/sim/contact.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const D = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function put(s, x, y, h, v) {
  Object.assign(s.car, { x, y, heading: h, vx: Math.cos(h) * v, vy: Math.sin(h) * v, steer: 0, yaw: 0 });
  const q = project(track, x, y);
  Object.assign(s, { index: q.index, s: q.s, lateral: q.lateral, halfWidth: q.halfWidth, surface: Math.abs(q.lateral) <= q.halfWidth ? 'asphalt' : 'grass' });
}
const scripted = (id, fn) => { let q = 0; return { type: 'test', carId: id, peek: ({ tick, state }) => makeInputFrame({ carId: id, tick, seq: q + 1, ...fn(tick, state) }), commit() { q += 1; }, release() {} }; };
const coast = () => ({ steer: 0, throttle: 0, brake: 0 });

// A(car-1)는 sA 에서 코스 방향 vA 로 달린다. B(car-2)는 A 기준 앞뒤 x 지점 옆면(side = +1 왼쪽 판정 면)을 각도 dh(코스 기준)·속력 vB 로 친다.
// mode 'rear' / 'head' 는 정중앙 후방·정면.
export function scenario({ sA = 400, vA, vB, x = 0, dh = 0, mode = 'side', steerA = coast, steerB = coast, ticks = 240, steer0 = 0 }) {
  const r = createRace(track, { startLights: false });
  r.cars.forEach((c, k) => { const p = poseAt(track, 1300 + 30 * k); put(c.session, p.x, p.y, p.heading, 0); setDriver(r, c.id, scripted(c.id, coast)); });
  const A = r.byId['car-1'].session, B = r.byId['car-2'].session;
  const p = poseAt(track, sA), h = p.heading, tx = Math.cos(h), ty = Math.sin(h), nx = -ty, ny = tx;
  put(A, p.x, p.y, h, vA);
  A.car.steer = steer0; // 충돌 순간 이미 꺾고 있던 조향 (코너 흉내)
  const hl = CONTACT.length / 2, hw = CONTACT.width / 2;
  if (mode === 'rear') put(B, p.x - tx * (2 * hl + 0.3), p.y - ty * (2 * hl + 0.3), h, vB);
  else if (mode === 'head') put(B, p.x + tx * (2 * hl + 0.3), p.y + ty * (2 * hl + 0.3), h + Math.PI, vB);
  else {
    const side = dh < 0 ? 1 : -1; // dh<0 면 왼쪽(+n)에서 들어온다
    const hb = h + dh, bx = Math.cos(hb), by = Math.sin(hb);
    const rel = [bx * vB - tx * vA, by * vB - ty * vA], rl = Math.hypot(...rel);
    const qx = p.x + tx * x + nx * hw * side, qy = p.y + ty * x + ny * hw * side;
    const fx = qx - (rel[0] / rl) * 0.3, fy = qy - (rel[1] / rl) * 0.3;
    put(B, fx - bx * hl, fy - by * hl, hb, vB);
  }
  setDriver(r, 'car-1', scripted('car-1', steerA)); setDriver(r, 'car-2', scripted('car-2', steerB));
  // 기준: 충돌 없는 같은 출발(A 혼자)
  const ref = createRace(track, { startLights: false, contacts: false });
  ref.cars.forEach((c, k) => { const q = poseAt(track, 1300 + 30 * k); put(c.session, q.x, q.y, q.heading, 0); setDriver(ref, c.id, scripted(c.id, coast)); });
  put(ref.byId['car-1'].session, p.x, p.y, h, vA); ref.byId['car-1'].session.car.steer = steer0; setDriver(ref, 'car-1', scripted('car-1', steerA));
  let maxTurn = 0, peakYaw = 0, spinTicks = 0, hit = null, v1 = null, vref1 = null;
  for (let t = 0; t < ticks; t++) {
    stepRace(r); stepRace(ref);
    const d = Math.abs(wrap(A.car.heading - ref.byId['car-1'].session.car.heading));
    maxTurn = Math.max(maxTurn, d);
    peakYaw = Math.max(peakYaw, Math.abs(A.car.yaw));
    if (A.car.yaw) spinTicks += 1;
    if (hit === null && r.contact.log.some((e) => e.type === 'start')) hit = t;
    if (hit !== null && t === hit + 60) { v1 = Math.hypot(A.car.vx, A.car.vy); vref1 = Math.hypot(ref.byId['car-1'].session.car.vx, ref.byId['car-1'].session.car.vy); }
  }
  const st = r.contact.log.find((e) => e.type === 'start');
  return { hit, impulse: st ? st.impulse : 0, turnDeg: maxTurn / D, peakYaw, spinTicks, lossKmh: v1 === null ? null : (vref1 - v1) * 3.6, spins: r.byId['car-1'].spin.count, recovered: r.byId['car-1'].spin.recovered, r };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // 뒷부분 측면 = 차 중심 1m 뒤 옆면, 앞 모서리 = 2m 앞 옆면 (tests/stage2-3a-2.test.mjs 와 같은 장면). 맞는 차 180km/h
  const rows = [
    ['가벼운 측면 (40·40, 2°)', { vA: 40, vB: 40, x: 0, dh: -2 * D }],
    ['정중앙 후방 추돌 (앞 30·뒤 60)', { vA: 30, vB: 60, mode: 'rear' }],
    ['정중앙 정면충돌 (40·40)', { vA: 40, vB: 40, mode: 'head' }],
    ['저속 뒷부분 측면 (8·10, 30°)', { vA: 8, vB: 10, x: -1, dh: -30 * D }],
    ['중앙 측면 약 (50·56, 5°)', { vA: 50, vB: 56, x: 0, dh: -5 * D }],
    ['앞 모서리 측면 중 (50·57, 10°)', { vA: 50, vB: 57, x: 2, dh: -10 * D }],
    ['앞 모서리 측면 강 (50·59, 20°)', { vA: 50, vB: 59, x: 2, dh: -20 * D }],
    ['뒷부분 측면 약 (50·56, 5°)', { vA: 50, vB: 56, x: -1, dh: -5 * D }],
    ['뒷부분 측면 중 (50·57, 10°)', { vA: 50, vB: 57, x: -1, dh: -10 * D }],
    ['뒷부분 측면 강 (50·59, 20°)', { vA: 50, vB: 59, x: -1, dh: -20 * D }],
    ['뒷부분 측면 심각 (50·62, 35°)', { vA: 50, vB: 62, x: -1, dh: -35 * D }],
    ['뒷부분 측면 강 + 반대 조향', { vA: 50, vB: 59, x: -1, dh: -20 * D, steerA: (t, s) => ({ steer: s.yaw ? -Math.sign(s.yaw) : 0, throttle: 0, brake: 0 }) }],
    ['뒷부분 측면 강 + 같은 방향 조향', { vA: 50, vB: 59, x: -1, dh: -20 * D, steerA: (t, s) => ({ steer: s.yaw ? Math.sign(s.yaw) : 0, throttle: 0, brake: 0 }) }],
    ['최고속 뒷부분 측면 (82·83.3, 40°)', { vA: 82, vB: 83.3, x: -1, dh: -40 * D }],
  ];
  console.log('상황 | 충격 m/s | 최대 방향 변화° | 최대 각속도 rad/s | 회전 지속 s | 1초 뒤 속도 손실 km/h | 스핀 기록');
  for (const [name, o] of rows) {
    const m = scenario(o);
    console.log(`${name} | ${m.impulse.toFixed(2)} | ${m.turnDeg.toFixed(1)} | ${m.peakYaw.toFixed(2)} | ${(m.spinTicks / 60).toFixed(2)} | ${m.lossKmh === null ? '-' : m.lossKmh.toFixed(1)} | ${m.spins}`);
  }
}
