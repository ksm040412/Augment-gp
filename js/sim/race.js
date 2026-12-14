// 여러 대 경기 (2-1a). 차량 8대 + 운전자(제어권) 분리 + 출발 그리드.
// PRD 2쪽 "플레이어는 8위에서 출발한다. AI는 시즌 시작 순서대로 배치한다."
// PRD 11쪽 "차량마다 고유 ID를 둔다. 운전자 유형만 교체한다. 제어권을 바꿔도 위치, 속도와 랩이 유지된다."
// DOM·Math.random·실제 시간을 쓰지 않는다. 같은 시드·같은 입력이면 같은 결과.
//
// 출발 신호(2-1b)는 lightsAt·lockedAt. 아직 없는 것: 여러 대 순위(2-1c), AI(2-2), 차끼리 충돌(2-3a).
// 그래서 지금은 차끼리 겹쳐 지나갈 수 있다.
import { DEFAULT_CAR, CAR_SIZE } from './params.js';
import { createSession, stepSession, sessionView } from './session.js';
import { createRng, streamSeed } from './rng.js';
import { createStationaryDriver } from './drivers.js';

export const RACE_CARS = 8;
export const PLAYER_ID = 'car-0';         // 단독 주행과 같은 ID (기존 입력 경로 유지)
// 경쟁 차량 7대의 고정 ID. 시즌 시작 순서 = 이 순서 (팀 이름·계수는 2-2b에서 붙인다)
export const RIVAL_IDS = Object.freeze(['car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6', 'car-7']);
export const PLAYER_GRID_SLOT = 8;        // PRD 2쪽

// 그리드 배치 (제안): 1번 칸은 결승선 10m 뒤, 한 칸마다 8m씩 뒤로, 좌우 2.5m 엇갈림.
// 차 길이 5m·폭 2m → 앞뒤 차 사이 3m, 같은 줄 옆차와는 16m 떨어져 겹치지 않는다.
export const GRID = Object.freeze({ frontBehind: 10, rowGap: 8, lateral: 2.5 });

// 출발 신호 (2-1b, PRD 2쪽 "빨간 신호등 다섯 개가 차례로 켜지고 모두 꺼지면 주행을 시작한다. 그전에는 조향과 가속으로 차가 움직이지 않는다.")
// 시각은 모두 '계산 순번(tick, 1/60초)'으로 센다 → 화면 FPS와 관계없이 같은 순번에 출발한다.
// 값은 제안: 경기 시작 1초 뒤 첫 불, 1초 간격으로 5개, 다섯째 불 1초 뒤 모두 꺼짐 → 360번째 계산(6.0초)에 출발.
export const START_LIGHTS = Object.freeze({ count: 5, firstTick: 60, gapTicks: 60, holdTicks: 60 });
export const goTickOf = (L = START_LIGHTS) => L.firstTick + (L.count - 1) * L.gapTicks + L.holdTicks;

// 경기 순번 tick 시점(그 계산까지 끝난 상태)의 신호 상태
//   phase: 'grid'(첫 불 전) | 'lights'(불이 켜지는 중) | 'go'(모두 꺼짐, 주행 중)
//   lit  : 켜진 불 수 0~5
export function lightsAt(race, tick = race.tick) {
  const L = race.lights;
  if (!L) return { phase: 'go', lit: 0, goTick: 0 };
  const goTick = goTickOf(L);
  if (tick >= goTick) return { phase: 'go', lit: 0, goTick };
  if (tick < L.firstTick) return { phase: 'grid', lit: 0, goTick };
  return { phase: 'lights', lit: Math.min(L.count, 1 + Math.floor((tick - L.firstTick) / L.gapTicks)), goTick };
}

// 이번 계산(순번 tick)에서 차가 잠겨 있는가: 출발 순번까지는 잠금, 그다음 계산부터 움직인다.
// 예) goTick=360 → 1~360번 계산은 잠금, 360번 계산이 끝난 순간 불이 모두 꺼지고 361번 계산부터 주행.
export const lockedAt = (race, tick) => !!race.lights && tick <= goTickOf(race.lights);

// slot: 1~8. 홀수 칸은 왼쪽(lateral −), 짝수 칸은 오른쪽(+).
export function gridSlotStart(track, slot) {
  const s = track.length - GRID.frontBehind - (slot - 1) * GRID.rowGap;
  const lateral = slot % 2 === 1 ? -GRID.lateral : GRID.lateral;
  return { s, lateral };
}

// 출발 순서: 경쟁 차량은 order(기본 = 시즌 시작 순서) 대로 1~7번 칸, 플레이어는 8번 칸.
export function gridOrder(order = RIVAL_IDS) {
  const ids = [...order];
  if (ids.length !== RACE_CARS - 1 || new Set(ids).size !== ids.length || ids.includes(PLAYER_ID)
    || ids.some((id) => !RIVAL_IDS.includes(id))) {
    throw new Error('경쟁 차량 순서가 올바르지 않습니다');
  }
  ids.splice(PLAYER_GRID_SLOT - 1, 0, PLAYER_ID);
  return ids; // ids[k] = (k+1)번 칸의 차
}

// options.drivers: { [carId]: driver } — 없으면 테스트용 정지 운전자
// startLights: true(기본, PRD 규칙) = 신호등 출발. false = 신호 없이 바로 주행 (2-1a 구조 검사용).
export function createRace(track, { seed = 1, carParams = DEFAULT_CAR, order = RIVAL_IDS, drivers = {}, startLights = true, lights = START_LIGHTS } = {}) {
  const slots = gridOrder(order);
  const cars = slots.map((id, k) => ({
    id,
    slot: k + 1,
    isPlayer: id === PLAYER_ID,
    session: createSession(track, { carParams, carId: id, start: gridSlotStart(track, k + 1) }),
    driver: null,
  }));
  const race = {
    track,
    seed: seed >>> 0,
    // AI 전용 난수 갈래. 카드 추첨(3단계)은 streamSeed(seed, 'card')로 따로 만든다.
    aiRng: createRng(streamSeed(seed, 'ai')),
    tick: 0,
    cars,                                   // 그리드 순서 (계산 순서도 이 순서로 고정)
    byId: Object.fromEntries(cars.map((c) => [c.id, c])),
    controlLog: [],                         // 제어권 교체 기록 [{ tick, carId, from, to }]
    lights: startLights ? { ...lights } : null, // 출발 신호 설정 (없으면 즉시 주행)
  };
  for (const c of cars) c.session.locked = lockedAt(race, 1);
  for (const c of cars) setDriver(race, c.id, drivers[c.id] || createStationaryDriver(c.id), { log: false });
  return race;
}

// 제어권 교체: 차의 상태(위치·속도·방향·랩·체크포인트·진행 거리·기록)는 건드리지 않고 운전자만 바꾼다.
// 다음 계산부터 새 운전자의 입력을 쓴다. 이전 운전자를 돌려준다.
// 이전 운전자의 '유지 입력'(hold 때 쓰는 마지막 조향·가속·제동)은 비운다 (Codex v0.2.0 검토 1).
//   → 새 운전자가 아무것도 보내지 않으면 조향·가속·제동 0. 새 운전자가 보낸 값은 그대로 적용.
//   같은 운전자를 다시 넣으면 교체가 아니므로 아무것도 바꾸지 않는다 (같은 운전자 안의 hold 유지).
export function setDriver(race, carId, driver, { log = true } = {}) {
  const entry = race.byId[carId];
  if (!entry) throw new Error(`없는 차량 ID: ${carId}`);
  if (!driver || typeof driver.peek !== 'function' || typeof driver.commit !== 'function') throw new Error('운전자 형식이 아닙니다');
  if (driver.carId !== carId) throw new Error(`운전자 차량 ID 불일치: ${driver.carId} ≠ ${carId}`);
  const prev = entry.driver;
  if (prev === driver) return prev;
  // 제어권을 잃는 운전자의 대기 입력(아직 계산에 쓰이지 않은 조작·복구 명령)을 버린다 (Codex v0.2.1 검토 2).
  // 나중에 같은 운전자를 다시 연결해도 예전 명령이 실행되지 않는다. 새 운전자가 준비한 입력은 건드리지 않는다.
  if (prev && typeof prev.release === 'function') prev.release();
  entry.driver = driver;
  entry.session.held = { steer: 0, throttle: 0, brake: 0 };
  if (log) race.controlLog.push({ tick: race.tick, carId, from: prev ? prev.type : null, to: driver.type });
  return prev;
}

const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

// 입력 프레임 검사 (PRD 11쪽 '운전 입력'): 하나라도 틀리면 오류. 이 검사는 운전자 입력을 소비(commit)하기 전에 한다.
//   공통: kind 'set'|'hold', 차량 ID, 계산 순번 = 이번 순번, 입력 순번 = 1 이상의 정수
//   set : 조향 −1~1, 가속·제동 0~1 (유한한 숫자), recover 0 또는 1 (숫자) — Codex v0.2.1 검토 1
//   hold: 조작값 없이 이전 값 유지 (makeHoldFrame 규격)
function checkFrame(frame, carId, tick) {
  if (!frame || typeof frame !== 'object' || (frame.kind !== 'set' && frame.kind !== 'hold')) throw new Error(`입력 프레임 형식 오류: ${carId}`);
  if (frame.carId !== carId) throw new Error(`입력 프레임 차량 ID 불일치: ${frame.carId} ≠ ${carId}`);
  if (frame.tick !== tick) throw new Error(`입력 프레임 계산 순번 불일치: ${carId} ${frame.tick} ≠ ${tick}`);
  if (!Number.isSafeInteger(frame.seq) || frame.seq < 1) throw new Error(`입력 순번 오류: ${carId} ${String(frame.seq)}`);
  if (frame.kind === 'hold') return;
  if (!isNum(frame.steer, -1, 1)) throw new Error(`조향 값 오류: ${carId} ${String(frame.steer)}`);
  if (!isNum(frame.throttle, 0, 1)) throw new Error(`가속 값 오류: ${carId} ${String(frame.throttle)}`);
  if (!isNum(frame.brake, 0, 1)) throw new Error(`제동 값 오류: ${carId} ${String(frame.brake)}`);
  if (frame.recover !== 0 && frame.recover !== 1) throw new Error(`복구 값 오류: ${carId} ${String(frame.recover)}`);
}

// 한 번(1/60초) 계산. 모든 차가 같은 순번으로 그리드 순서대로 한 칸씩 움직인다.
// 1) 8대 입력을 모두 받아(peek) 검사한다. 하나라도 틀리면 오류를 내고, 경기·차량·운전자 모두 그대로다.
// 2) 모두 맞으면 그때 운전자 입력을 소비(commit)하고 8대 물리를 계산한다 (Codex v0.2.0 검토 2).
export function stepRace(race) {
  const tick = race.tick + 1;
  const frames = race.cars.map((c) => {
    if (c.session.tick !== race.tick) throw new Error(`계산 순번 불일치: ${c.id} ${c.session.tick} ≠ ${race.tick}`);
    const f = c.driver.peek({ carId: c.id, tick, state: sessionView(c.session) });
    checkFrame(f, c.id, tick);
    return f;
  });
  race.cars.forEach((c) => c.driver.commit());
  const locked = lockedAt(race, tick);
  race.cars.forEach((c, k) => { c.session.locked = locked; stepSession(c.session, frames[k]); });
  // 다음 계산의 잠금 상태를 미리 맞춰 둔다 (화면·검사가 '지금 잠겨 있는지'를 바로 읽을 수 있게)
  const nextLocked = lockedAt(race, tick + 1);
  for (const c of race.cars) c.session.locked = nextLocked;
  race.tick = tick;
  return race;
}

export function raceView(race) {
  return {
    tick: race.tick,
    lights: lightsAt(race),
    cars: race.cars.map((c) => ({ id: c.id, slot: c.slot, isPlayer: c.isPlayer, control: c.driver.type, ...sessionView(c.session) })),
  };
}

// 두 차의 차체(5m×2m 직사각형)가 겹치는지 (분리축 검사). 그리드 검사에 쓰고, 2-3a 충돌에서 다시 쓴다.
export function carsOverlap(a, b, size = CAR_SIZE) {
  const axes = [a.heading, a.heading + Math.PI / 2, b.heading, b.heading + Math.PI / 2];
  const corners = (c) => {
    const ca = Math.cos(c.heading), sa = Math.sin(c.heading);
    const hl = size.length / 2, hw = size.width / 2;
    return [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw]].map(([u, v]) => [c.x + ca * u - sa * v, c.y + sa * u + ca * v]);
  };
  const pa = corners(a), pb = corners(b);
  for (const ang of axes) {
    const ax = Math.cos(ang), ay = Math.sin(ang);
    const proj = (pts) => pts.map(([x, y]) => x * ax + y * ay);
    const A = proj(pa), B = proj(pb);
    if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A)) return false;
  }
  return true;
}
