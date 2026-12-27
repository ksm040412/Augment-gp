// 차량 파손 시험판 (2026-12-19, 공식 적용 전 시험판 — 기본 꺼짐). DOM·난수·시계 없음.
// 목적: AI 차를 제동 수단으로 쓰는 충돌 악용을 막는다. 충돌을 피하는 정상 주행이 길게 보아 유리하게 만든다.
// - 경기 계산이 이미 남긴 관측값만 쓴다: 접촉 시작 기록(법선·충격량), 충돌 직전 두 차의 위치·방향·속도, 벽에 닿은 법선 속도.
//   고의성은 판단하지 않는다(관측 불가). 같은 규칙을 사람·AI 차에 똑같이 적용한다.
// - 접촉 '시작'에만 파손을 계산한다(같은 접촉이 여러 계산 이어져도 한 번). 위치 보정·고스트 풀기(soft)·복구·출발 잠금·완주 차는 파손 없음.
// - 성능 계수는 증강 능력치 합산·상하한(augment.js)이 끝난 뒤 따로 곱한다. 증강 계산 규칙은 바꾸지 않는다.
// - 수치는 모두 초기 비교 실험용 **제안**이다(확정 밸런스 아님).
// 추정 한계: 판정 상자는 4.9×1.95m 직사각형이라 날개·바퀴·사이드포드의 실제 모양은 없다. 부위는 접촉점의 차체 앞뒤 위치와
//   접촉 법선 방향으로 추정한다. 바퀴 위치(앞뒤 ±1.6m)는 추정값이다. 같은 접촉 안의 두 번째 큰 충격(기록에 없음)은 세지 않는다.
import { CONTACT, contactPoint } from './contact.js';

export const DAMAGE_PARTS = Object.freeze(['frontWing', 'rearWing', 'sidepod', 'suspension']);
export const DAMAGE_PART_LABELS = Object.freeze({ frontWing: '프론트 윙', rearWing: '리어 윙', sidepod: '사이드포드', suspension: '서스펜션' });
export const DAMAGE_STAGES = Object.freeze([
  { id: 'ok', label: '정상', from: 0, lo: 0, hi: 0 },
  { id: 'minor', label: '경미', from: 10, lo: 2, hi: 4 },
  { id: 'moderate', label: '중간', from: 35, lo: 5, hi: 9 },
  { id: 'severe', label: '심각', from: 70, lo: 10, hi: 15 },
]);
// 부위 → 성능 항목과 비율(1 = 단계 감소율 그대로). 같은 항목 합계는 maxLoss 로 묶는다.
const SOFT_RANGES = Object.freeze([[0,0],[1,3],[4,6],[7,10]].map(a => Object.freeze(a)));
const OPTIONS = Object.freeze({
  control: Object.freeze({}),
  guard: Object.freeze({ rearVictim: 0.1, victimYawScale: 0.35 }),
  soft: Object.freeze({ profile: 'no-pit-10', maxLoss: 0.10 }),
  candidate: Object.freeze({ profile: 'no-pit-10', maxLoss: 0.10, rearVictim: 0.1, victimYawScale: 0.35 }),
});
// Experiment options, never enable damage or affect an ordinary race by themselves.
export function damageTrialOptions(profile) { return Object.hasOwn(OPTIONS, profile) ? OPTIONS[profile] : OPTIONS.control; }

export const DAMAGE_EFFECTS = Object.freeze({
  frontWing: Object.freeze({ grip: 1 }),                       // 코너링 그립
  // 고속 코너 그립·안정성: 물리에 '고속 전용 그립' 수치가 없어 근사한다(한계: 저속 코너 그립도 조금 준다).
  // yawGripMargin = 고속 회전 한계(사람이 한계까지 몰 때), grip 절반 = AI·일반 주행에서도 느껴지는 몫, spinDamp = 충돌 뒤 자세 회복(안정성)
  rearWing: Object.freeze({ yawGripMargin: 0.5, grip: 0.5, spinDamp: 1 }),
  sidepod: Object.freeze({ vmax: 1 }),                         // 최고속도
  suspension: Object.freeze({ steerRise: 1, maxYaw: 1, grip: 0.5 }), // 조향 반응·회전, 코너링 일부
});
export const DAMAGE_STAT_LABELS = Object.freeze({ grip: '코너링 그립', yawGripMargin: '고속 코너 그립', vmax: '최고속도', steerRise: '조향 반응', maxYaw: '회전 한계', spinDamp: '자세 안정성' });

export const DAMAGE_TRIAL = Object.freeze({
  // 충돌: 법선 접근 속도(m/s) = 충격량 × 2 / (1 + 반발). 이보다 느린 접촉은 파손 없음(가벼운 접촉)
  minClosing: 4,
  perClosing: 3.5,            // 접근 속도 1m/s 초과분마다 파손도
  // 책임 계수 (관측 가능한 물리 정보만)
  rearAggressor: 1,           // 명백한 후방 추돌: 앞부분으로 받은 차
  rearVictim: 0.2,            // 일방적으로 받힌 앞차
  sideScale: 0.6,             // 측면 경합: 양측 경감
  sidePassive: 0.5,           // 측면에서 다가간 몫이 0 인 차의 비율 (다가간 몫 1 = 1)
  unclear: 0.5,               // 머리 맞댐 등 책임 불분명: 보수적으로 양측 같게
  chainTicks: 12,             // 이 계산 수 안의 두 번째 접촉 = 연쇄 2차 피해
  chainScale: 0.25,
  alignedNormal: 0.8,         // |법선·진행 방향| 이 이 값 이상이면 앞뒤 충돌로 본다
  wheelHalfBase: 1.6, wheelZone: 0.65, // 바퀴 앞뒤 위치(추정)와 그 범위
  strongSuspension: 20,       // 이 접근 속도 이상 앞뒤 충돌은 서스펜션에도 일부
  // 벽: 벽 쪽 법선 속도(m/s)
  wallMin: 8, perWall: 3, wallCooldown: 30, wallPushedScale: 0.25,
  // 성능: 같은 항목 최대 감소
  maxLoss: 0.15,
  step: 0.005,                // 감소율 0.5% 단위 (AI 속도표 재계산을 줄인다)
  // 파손 단계 상승 알림 기록 최대 수
  noticeLimit: 64,
});

const states = new WeakMap();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;
const zero = () => Object.fromEntries(DAMAGE_PARTS.map((p) => [p, 0]));

export function stageOf(value) {
  let s = DAMAGE_STAGES[0];
  for (const st of DAMAGE_STAGES) if (value >= st.from) s = st;
  return s;
}
// 부위 파손도 → 그 부위 성능 감소율(0~0.15). 단계 안에서는 선형, 0.5% 단위.
export function lossOf(value, cfg = DAMAGE_TRIAL) {
  const st = stageOf(value);
  if (st.id === 'ok') return 0;
  const i = DAMAGE_STAGES.indexOf(st), next = DAMAGE_STAGES[i + 1];
  const top = next ? next.from - 1 : 100;
  const t = top > st.from ? clamp((value - st.from) / (top - st.from), 0, 1) : 1;
  const range = cfg.profile === 'no-pit-10' ? SOFT_RANGES[i] : null;
  const lo = range ? range[0] : st.lo, hi = range ? range[1] : st.hi;
  const pct = (lo + (hi - lo) * t) / 100;
  return Math.round(pct / cfg.step) * cfg.step;
}

// 파손 상태 → 성능 항목별 계수(1 = 그대로). 같은 항목은 곱으로 합치고 maxLoss 아래로는 내려가지 않는다.
// 고속 코너 한계는 grip × yawGripMargin 의 곱이므로 둘을 합친 감소도 maxLoss 로 묶는다(앞·뒤 날개가 같은 능력을 이중으로 깎지 않게).
export function damageFactors(parts, cfg = DAMAGE_TRIAL) {
  const f = {};
  for (const part of DAMAGE_PARTS) {
    const loss = lossOf(parts[part] || 0, cfg);
    if (!loss) continue;
    for (const [stat, w] of Object.entries(DAMAGE_EFFECTS[part])) f[stat] = (f[stat] ?? 1) * (1 - loss * w);
  }
  const floor = 1 - cfg.maxLoss;
  for (const k of Object.keys(f)) f[k] = Math.max(floor, f[k]);
  if (f.yawGripMargin) {
    const g = f.grip ?? 1;
    if (g * f.yawGripMargin < floor) f.yawGripMargin = Math.min(1, floor / g);
  }
  for (const k of Object.keys(f)) if (f[k] >= 1) delete f[k];
  return f;
}

// 화면·검사용: 항목별 감소율(%, 음수)
export function performanceOf(parts, cfg = DAMAGE_TRIAL) {
  const f = damageFactors(parts, cfg);
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, round1((v - 1) * 100)]));
}

export function enableDamage(race, options = {}) {
  if (!race || !race.contacts || race.tick !== 0 || states.has(race)) return false;
  const cfg = Object.freeze({ ...DAMAGE_TRIAL, ...options });
  if (Number.isFinite(cfg.victimYawScale) && cfg.victimYawScale >= 0 && cfg.victimYawScale < 1)
    race.contact.victimYawScale = cfg.victimYawScale;
  const cars = new Map(race.cars.map((c) => [c.id, newCar()]));
  states.set(race, { cfg, cars, log: [], notices: [], cache: new Map() });
  return true;
}
const newCar = () => ({ parts: zero(), lastHit: -1e9, lastStruck: -1e9, lastWall: -1e9, hits: 0 });
export const damageEnabled = (race) => states.has(race);
export function damageRuleIdentity(race) {
  const cfg = states.get(race)?.cfg;
  return cfg ? JSON.stringify(Object.entries(cfg).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)) : null;
}

export function damageOf(race, carId) {
  const st = states.get(race);
  const row = st?.cars.get(carId);
  if (!row) return null;
  const parts = { ...row.parts };
  return Object.freeze({
    parts: Object.freeze(parts),
    stages: Object.freeze(Object.fromEntries(DAMAGE_PARTS.map((p) => [p, stageOf(parts[p]).id]))),
    performance: Object.freeze(performanceOf(parts, st.cfg)),
    damaged: DAMAGE_PARTS.some((p) => stageOf(parts[p]).id !== 'ok'),
    hits: row.hits,
  });
}
export const damageLog = (race) => states.get(race)?.log ?? [];
export const damageNotices = (race) => states.get(race)?.notices ?? [];
// Internal trial recovery boundary. Positive raw damage counts even below the performance threshold.
export function repairableDamage(race, carId) {
  const st = states.get(race);
  const parts = st?.cars.get(carId)?.parts;
  if (st?.archive || !parts) return null;
  let part = null;
  for (const p of DAMAGE_PARTS) if (parts[p] > (part ? parts[part] : 0)) part = p;
  return part;
}
export function predictDamageReduction(race, carId, amount) {
  const st = states.get(race);
  const part = repairableDamage(race, carId);
  if (!part || !Number.isFinite(amount) || amount <= 0) return null;
  const parts = st.cars.get(carId).parts;
  const before = parts[part], after = Math.min(before, round1(Math.max(0, before - amount)));
  return { part, before, after, lossBefore: performanceOf(parts, st.cfg),
    lossAfter: performanceOf({ ...parts, [part]: after }, st.cfg) };
}
export function reduceDamage(race, carId, amount) {
  const repair = predictDamageReduction(race, carId, amount);
  if (!repair || repair.before === repair.after) return null;
  states.get(race).cars.get(carId).parts[repair.part] = repair.after;
  return repair;
}


// 증강까지 반영한 차 수치(params)에 파손 계수를 곱한다. 파손이 없거나 꺼져 있으면 그대로 돌려준다(같은 객체).
// 같은 (수치, 파손 계수) 조합은 같은 객체를 돌려준다 → AI 속도표가 계산마다 다시 만들어지지 않는다.
export function damagedParams(race, carId, params) {
  const st = states.get(race);
  const row = st?.cars.get(carId);
  if (!row) return params;
  const f = damageFactors(row.parts, st.cfg);
  const keys = Object.keys(f);
  if (!keys.length) return params;
  const key = keys.sort().map((k) => k + f[k]).join('|');
  let byBase = st.cache.get(params);
  if (!byBase) st.cache.set(params, byBase = new Map());
  let out = byBase.get(key);
  if (!out) {
    out = { ...params };
    for (const k of keys) out[k] = params[k] * f[k];
    out = Object.freeze(out);
    byBase.set(key, out);
  }
  return out;
}

// 충돌 계산 직전 관측: 두 차의 속도(충격 전)와 로그 위치
export function observeDamageStep(race, locked) {
  const st = states.get(race);
  if (!st || st.archive || locked) return null;
  return {
    st,
    offset: race.contact.log.length,
    before: new Map(race.cars.map((c) => [c.id, { vx: c.session.car.vx, vy: c.session.car.vy }])),
  };
}

function addDamage(st, race, tick, carId, amounts, info) {
  const row = st.cars.get(carId);
  if (!row) return;
  const beforeStages = Object.fromEntries(DAMAGE_PARTS.map((p) => [p, stageOf(row.parts[p]).id]));
  const added = {};
  for (const [part, v] of Object.entries(amounts)) {
    if (!(v > 0)) continue;
    const prev = row.parts[part];
    row.parts[part] = round1(clamp(prev + v, 0, 100));
    if (row.parts[part] > prev) added[part] = round1(row.parts[part] - prev);
  }
  if (!Object.keys(added).length) return;
  row.hits += 1;
  st.log.push(Object.freeze({ tick, carId, added: Object.freeze(added), ...info }));
  const perf = performanceOf(row.parts, st.cfg);
  for (const part of Object.keys(added)) {
    const now = stageOf(row.parts[part]);
    if (now.id !== beforeStages[part] && now.id !== 'ok') {
      const effects = Object.keys(DAMAGE_EFFECTS[part]).filter((k) => perf[k] !== undefined).map((k) => ({ stat: k, label: DAMAGE_STAT_LABELS[k], pct: perf[k] }));
      st.notices.push(Object.freeze({ tick, carId, part, label: DAMAGE_PART_LABELS[part], stage: now.id, stageLabel: now.label, value: row.parts[part], effects: Object.freeze(effects) }));
      if (st.notices.length > st.cfg.noticeLimit) st.notices.shift();
    }
  }
}

// 접촉점의 차체 기준 위치(u: 앞 +, v: 오른쪽 +)
function localPoint(car, p) {
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  const dx = p.x - car.x, dy = p.y - car.y;
  return { u: dx * c + dy * s, v: -dx * s + dy * c };
}
const boxOf = (car) => { const c = Math.cos(car.heading), s = Math.sin(car.heading); return { x: car.x, y: car.y, fx: c, fy: s, rx: -s, ry: c }; };

// 부위 나누기: 법선이 앞뒤 방향이면 날개(+ 강하면 서스펜션 일부), 옆 방향이면 사이드포드·서스펜션(바퀴 위치)
export function partsFor(car, point, nx, ny, amount, closing, cfg = DAMAGE_TRIAL) {
  const h = { x: Math.cos(car.heading), y: Math.sin(car.heading) };
  const along = nx * h.x + ny * h.y; // 이 차에서 접촉점 쪽을 향한 법선의 앞 방향 성분
  const lp = localPoint(car, point);
  const out = {};
  if (Math.abs(along) >= cfg.alignedNormal) {
    out[along > 0 ? 'frontWing' : 'rearWing'] = amount;
    if (closing >= cfg.strongSuspension) out.suspension = amount * 0.25;
  } else {
    const nearWheel = Math.min(Math.abs(lp.u - cfg.wheelHalfBase), Math.abs(lp.u + cfg.wheelHalfBase)) <= cfg.wheelZone;
    if (nearWheel) { out.suspension = amount * 0.7; out.sidepod = amount * 0.3; }
    else out.sidepod = amount;
  }
  return out;
}

// 충돌 계산 뒤: 이번 계산의 접촉 시작 기록과 벽 충돌로 파손을 정한다.
export function settleDamageStep(race, tick, witness) {
  if (!witness) return;
  const { st, offset, before } = witness, q = st.cfg;
  const starts = race.contact.log.slice(offset).filter((e) => e.type === 'start' && e.tick === tick);
  const struck = new Set();
  for (const e of starts) {
    if (e.soft || !(e.impulse > 0)) continue;
    const A = race.byId[e.a], B = race.byId[e.b];
    if (!A || !B || A.finished || B.finished || A.ghost || B.ghost) continue;
    const closing = (e.impulse * 2) / (1 + CONTACT.restitution);
    if (closing < q.minClosing) continue; // 가벼운 접촉
    const ca = A.session.car, cb = B.session.car;
    const p = contactPoint(boxOf(ca), boxOf(cb), e.nx, e.ny);
    // n: A → B. A 쪽 접촉 방향 = +n, B 쪽 = −n
    const ha = { x: Math.cos(ca.heading), y: Math.sin(ca.heading) }, hb = { x: Math.cos(cb.heading), y: Math.sin(cb.heading) };
    const alongA = e.nx * ha.x + e.ny * ha.y, alongB = -(e.nx * hb.x + e.ny * hb.y);
    const va = before.get(A.id), vb = before.get(B.id);
    // 다가간 몫: 각 차가 상대 쪽으로 움직인 법선 속도
    const appA = Math.max(0, va.vx * e.nx + va.vy * e.ny), appB = Math.max(0, -(vb.vx * e.nx + vb.vy * e.ny));
    let fa, fb, kind;
    const aligned = Math.abs(alongA) >= q.alignedNormal && Math.abs(alongB) >= q.alignedNormal;
    if (aligned && alongA > 0 && alongB < 0) { kind = 'rear'; fa = q.rearAggressor; fb = q.rearVictim; }        // A 앞부분 → B 뒷부분
    else if (aligned && alongB > 0 && alongA < 0) { kind = 'rear'; fb = q.rearAggressor; fa = q.rearVictim; }
    else if (Math.abs(alongA) < q.alignedNormal && Math.abs(alongB) < q.alignedNormal) {
      kind = 'side';
      const sum = appA + appB;
      const sa = sum > 1e-6 ? appA / sum : 0.5;
      fa = q.sideScale * (q.sidePassive + (1 - q.sidePassive) * sa);
      fb = q.sideScale * (q.sidePassive + (1 - q.sidePassive) * (1 - sa));
    } else { kind = 'unclear'; fa = fb = q.unclear; }
    for (const [entry, f, sign] of [[A, fa, 1], [B, fb, -1]]) {
      const row = st.cars.get(entry.id);
      if (!row) continue;
      let scale = f;
      const chain = tick - row.lastHit <= q.chainTicks;
      if (chain) scale *= q.chainScale;
      const amount = q.perClosing * (closing - q.minClosing) * scale;
      const car = entry.session.car;
      const parts = partsFor(car, p, sign * e.nx, sign * e.ny, amount, closing, q);
      addDamage(st, race, tick, entry.id, parts, { source: 'car', kind, other: entry === A ? B.id : A.id, closing: round1(closing), share: round1(f), chain });
    }
    for (const entry of [A, B]) st.cars.get(entry.id).lastHit = tick;
    if (kind === 'rear') struck.add(fa < fb ? A.id : B.id);
    else if (kind === 'side') { if (appA < appB) struck.add(A.id); else if (appB < appA) struck.add(B.id); }
  }
  for (const id of struck) st.cars.get(id).lastStruck = tick;
  // 벽 (단독 사고): 벽 쪽 법선 속도가 기준 이상일 때만. 잔디·연석은 파손 없음(표면 판정과 관계없음)
  for (const entry of race.cars) {
    const w = entry.session.wallHit;
    if (!w || w.tick !== entry.session.tick || entry.finished || entry.ghost) continue;
    const row = st.cars.get(entry.id);
    if (!row || w.vn < q.wallMin || tick - row.lastWall < q.wallCooldown) continue;
    row.lastWall = tick;
    const pushed = tick - row.lastStruck <= q.chainTicks;
    const amount = q.perWall * (w.vn - q.wallMin) * (pushed ? q.wallPushedScale : 1);
    const car = entry.session.car;
    const h = { x: Math.cos(car.heading), y: Math.sin(car.heading) };
    const along = w.nx * h.x + w.ny * h.y;
    const parts = Math.abs(along) >= q.alignedNormal
      ? { [along > 0 ? 'frontWing' : 'rearWing']: amount }
      : { sidepod: amount * 0.5, suspension: amount * 0.5 };
    addDamage(st, race, tick, entry.id, parts, { source: 'wall', kind: 'wall', closing: round1(w.vn), share: pushed ? q.wallPushedScale : 1, chain: pushed });
  }
}

// 검증용 시작 파손. 주행 UI에는 임의 변경이나 정비 동작이 없다.
export function applyDamage(race, carId, part, amount, info = { source: 'test' }) {
  const st = states.get(race);
  if (!st || st.archive || !st.cars.has(carId) || !DAMAGE_PARTS.includes(part) || !Number.isFinite(amount) || !(amount > 0)) return false;
  addDamage(st, race, race.tick, carId, { [part]: amount }, { kind: 'manual', ...info });
  return true;
}
// JSON 형식: 모든 차량의 4부위 값을 한 단위로 저장/복원한다. 경기 정비 기능이 아니다.
export const DAMAGE_SAVE_VERSION = 2;
export function serializeDamage(race) {
  const st = states.get(race);
  if (!st) return null;
  return { v: DAMAGE_SAVE_VERSION, cars: Object.fromEntries([...st.cars].map(([id, r]) => [id, { ...r.parts }])) };
}
const record = (x) => x !== null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
// JSON 데이터의 own 값만 읽는다. 역직렬화되지 않은 배열/접근자/상속 필드는 저장 필드가 아니다.
const field = (o, k) => Object.getOwnPropertyDescriptor(o, k)?.value;
export function restoreDamage(race, data) {
  const st = states.get(race);
  if (!st || st.archive || !record(data)) return false;
  const version = field(data, 'v'), cars = field(data, 'cars');
  if ((version !== DAMAGE_SAVE_VERSION && version !== 1) || !record(cars) ||
      !st.cars.size || Object.keys(cars).length !== st.cars.size) return false;
  const staged = new Map();
  for (const id of st.cars.keys()) {
    const src = field(cars, id);
    if (!record(src)) return false;
    // v1 개발 저장본의 폐기된 피트 카운터만 읽어 버린다. 게임 규칙/수리로 변환하지 않는다.
    const legacy = version === 1 && Object.hasOwn(src, 'pits');
    if (legacy && ![0, 1].includes(field(src, 'pits'))) return false;
    if (Object.keys(src).length !== DAMAGE_PARTS.length + Number(legacy)) return false;
    const parts = {};
    for (const p of DAMAGE_PARTS) {
      const n = field(src, p);
      if (!Number.isFinite(n) || n < 0 || n > 100) return false;
      parts[p] = n;
    }
    staged.set(id, parts);
  }
  for (const [id, parts] of staged) st.cars.get(id).parts = parts;
  return true;
}

// 끝까지 달린 뒤에만 동작: 검토용 불변 요약을 분리하고, 라이브 부위·효과·알림·캐시를 초기화한다.
// 차 한 대가 먼저 완주한 것만으로 다른 차의 손상은 초기화하지 않는다.
export const archivedDamage = (race) => states.get(race)?.archive ?? null;
export function endRaceDamage(race) {
  const st = states.get(race);
  if (!st || st.archive || race.finishOrder.length + (race.retired?.length ?? 0) !== st.cars.size ||
    !race.cars.every(c => c.finished || race.retired?.includes(c.id))) return false;
  const cars = Object.freeze(Object.fromEntries([...st.cars.keys()].map(id => [id, damageOf(race, id)])));
  st.archive = Object.freeze({ cars, hits: st.log.length });
  for (const id of st.cars.keys()) st.cars.set(id, newCar());
  st.log.length = 0; st.notices.length = 0; st.cache.clear();
  return true;
}
