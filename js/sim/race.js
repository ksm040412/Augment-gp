// 여러 대 경기 (2-1a). 차량 8대 + 운전자(제어권) 분리 + 출발 그리드.
// PRD 2쪽 "플레이어는 8위에서 출발한다. AI는 시즌 시작 순서대로 배치한다."
// PRD 11쪽 "차량마다 고유 ID를 둔다. 운전자 유형만 교체한다. 제어권을 바꿔도 위치, 속도와 랩이 유지된다."
// DOM·Math.random·실제 시간을 쓰지 않는다. 같은 시드·같은 입력이면 같은 결과.
//
// 출발 신호(2-1b)는 lightsAt·lockedAt. 체크포인트·랩·완주·순위(2-1c)는 raceStandings.
// 기본 AI 운전자는 js/sim/ai.js(2-2a). 경기를 만들 때 운전자를 주지 않으면 테스트용 정지 운전자다.
// 차끼리 충돌(2-3a)은 js/sim/contact.js. 아직 없는 것: 추월·방어 AI(2-3b), 결과·점수(2-4).
import { DEFAULT_CAR, CAR_SIZE, DT } from './params.js';
import { createSession, moveSession, settleSession, sessionView } from './session.js';
import { observeSportingStep, settleSportingStep, observeRepairFault } from './sporting-review.js';
import { damagedParams, observeDamageStep, settleDamageStep, endRaceDamage } from './damage.js';
import { observeRepairDriving, settleRepairDriving } from './repair-driving.js';
import { endRaceRepair } from './damage-recovery.js';
import { createContactState, resolveContacts, updateGhosts, updateSpins, carAhead, nearbyTraffic } from './contact.js';
import { deltaS } from './track.js';
import * as sessionRuntime from './session.js';
import * as augmentRuntime from './augment.js';
import * as aiRuntime from './ai.js';
import * as tireRuntime from './tires.js';
import { tireState, unaugmentedTireParams } from './tires.js';
import { createRng, streamSeed } from './rng.js';
import { createStationaryDriver } from './drivers.js';
import { createOvertakeState, OVERTAKE_EPS, recordOvertakes } from './overtake.js';
import { prepareAugmentStep, captureAugmentMotion, settleAugmentStep } from './augment.js';
import { captureOpponentAugmentStep, settleOpponentAugments } from './opponent-augments.js';

// An old browser cache must never run a partly upgraded tire race. Do not
// make new named exports in longstanding modules mandatory for the OFF route.
export function tireRaceReady() {
  return tireRuntime.TIRE_VERSION===1 && sessionRuntime.tireSessionReady?.()===true &&
    augmentRuntime.tireLedgerVersion===1 && aiRuntime.tireProfileVersion===1;
}

export const RACE_CARS = 8;
export const PLAYER_ID = 'car-0';         // 단독 주행과 같은 ID (기존 입력 경로 유지)
// 경쟁 차량 7대의 고정 ID. 시즌 시작 순서 = 이 순서 (팀 이름·계수는 2-2b에서 붙인다)
export const RIVAL_IDS = Object.freeze(['car-1', 'car-2', 'car-3', 'car-4', 'car-5', 'car-6', 'car-7']);
export const PLAYER_GRID_SLOT = 8;        // PRD 2쪽
// 경기 길이 (PRD v1.6~v1.8 10쪽 '10랩', 2쪽 '경기마다 10랩')
export const RACE_LAPS = 10;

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
// laps: 완주에 필요한 랩 수 (기본 RACE_LAPS = 10). 검사에서만 줄여 쓴다.
// contacts: 차량 간 충돌(2-3a, 기본 true = PRD 규칙). false 는 검사 전용으로 2-2 이전처럼 겹쳐 지나가고 AI 앞차 감속도 없다
//   (겹쳐 지나가는 순위·랩·제어권 계산만 따로 검사할 때). 게임 화면(main.js·race-loop.js)은 쓰지 않는다.
export function createRace(track, { seed = 1, carParams = DEFAULT_CAR, order = RIVAL_IDS, drivers = {}, startLights = true, lights = START_LIGHTS, laps = RACE_LAPS, contacts = true } = {}) {
  if (!Number.isSafeInteger(laps) || laps < 1) throw new Error(`경기 랩 수 오류: ${String(laps)}`);
  const slots = gridOrder(order);
  const cars = slots.map((id, k) => {
    const start = gridSlotStart(track, k + 1);
    return {
      id,
      slot: k + 1,
      isPlayer: id === PLAYER_ID,
      session: createSession(track, { carParams, carId: id, start }),
      driver: null,
      // 출발 위치에서 결승선까지 거리(m). 출발 칸 이름 거리(start.s)가 아니라 실제 차 위치를 중심선에 투영한 거리(세션 s)로 잰다.
      // 옆으로 2.5m 비켜 선 곳은 곡선에서 투영 위치가 조금 달라진다 (Codex v0.2.29 검토 P2). 결승선을 넘기 전 순위에만 쓴다.
      startBehind: 0,
      // 완주 (2-1c): 정해진 랩을 마친 순간 기록하고 다시 바꾸지 않는다
      finished: false,
      finishTime: null,   // 결승선을 넘은 경기 시각(초, 계산 안에서 보간한 값 = 세션 랩 시작 시각과 같은 방식)
      finishTick: null,   // 그 계산 순번
    };
  });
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
    laps,                                   // 완주 랩 수
    overtakes: createOvertakeState(cars.length), // 2-3b-3 동일 랩의 실제 추월과 확인 순번
    finishOrder: [],                        // 완주한 차 ID (완주 순서, 한 번 들어가면 바뀌지 않음)
    contacts: contacts !== false,           // 차량 간 충돌 사용 (2-3a)
  };
  // 2-3a 차량 충돌 상태 (접촉 기록·복구 고스트). 차마다 ghost·contact 칸도 여기서 만든다
  race.contact = createContactState(race);
  for (const c of cars) c.startBehind = deltaS(track, c.session.s, 0);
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
  const locked = lockedAt(race, tick);
  const augment = prepareAugmentStep(race, tick, raceStandings, locked);
  const tires = tireState(race);
  const frames = race.cars.map((c, k) => {
    if (c.session.tick !== race.tick) throw new Error(`계산 순번 불일치: ${c.id} ${c.session.tick} ≠ ${race.tick}`);
    // lead (2-3a): 같은 방향 바로 앞차 요약 (AI 최소 감속용, 계산 전 상태). traffic (2-3b-1): 주변 차 요약 (AI 추월·라인 변경용).
    // 사람·정지 운전자는 쓰지 않는다. 충돌을 끈 검사용 경기(contacts: false)는 둘 다 없다(겹쳐 지나감)
    const view = { carId: c.id, tick, state: sessionView(c.session), lead: race.contacts ? carAhead(race, c) : null, traffic: race.contacts ? nearbyTraffic(race, c) : null };
    // 파손 시험판(기본 꺼짐): 증강까지 반영한 수치에 파손 계수를 곱한다. 꺼져 있으면 같은 객체 그대로
    const row = augment?.rows[k], tire = tires?.byId[c.id];
    const base = !row && tire ? unaugmentedTireParams(tire, c.session.params) : (row?.params ?? c.session.params);
    const effectiveParams = damagedParams(race, c.id, base);
    if (row?.params || effectiveParams !== base || tire) view.effectiveParams = effectiveParams;
    if (tire) {
      tire.stepParams = effectiveParams; // same pre-motion state for driver and integrator
      view.state.tireProfileBase = c.session.params;
    }
    const f = c.driver.peek(view);
    checkFrame(f, c.id, tick);
    // 고스트 중 수동 복구 요청은 실행하지 않고 버린다 (반복 복구로 고스트를 끝없이 늘리지 못하게, Codex v0.2.37 P2).
    // 운전 입력(조향·가속·제동)은 그대로 쓴다. 막힘 자동 복구는 그대로 일어난다(session.js)
    if (c.ghost && f.recover) return Object.freeze({ ...f, recover: 0 });
    return f;
  });
  race.cars.forEach((c) => c.driver.commit());
  const start=race.launchReaction?.active?race.launchReaction:null;
  if(start)race.cars.forEach((c,k)=>{
    frames[k]=start.step(c,tick,frames[k]);
  });
  const opponentLapEdges = locked ? null : captureOpponentAugmentStep(race);
  // 2-3a: 8대 모두 움직인 뒤(입력 → 차 물리 → 벽) 차끼리 충돌을 한 번에 풀고, 그 최종 위치로 진행 거리·체크포인트·랩을 정한다.
  // 잠금 중이면 차가 움직이지 않으므로 충돌 계산도 없다. 접촉이 없는 차는 2-3a 이전과 같은 계산이다.
  const steward = observeSportingStep(race,tick,frames,augment,locked);
  const clean = observeRepairDriving(race, locked, validProgress);
  const fault = clean ? observeRepairFault(race,tick,frames,augment,locked,steward) : null;
  const wreck = observeDamageStep(race, locked);
  const moved = race.cars.map((c, k) => {
    c.session.locked = locked;
    const row = augment?.rows[k], tire = tires?.byId[c.id];
    const params = tire ? tire.stepParams : damagedParams(race, c.id, row?.params ?? c.session.params);
    return moveSession(c.session, frames[k], params, row?.motion, c.finished ? null : tire);
  });
  if (race.contacts) resolveContacts(race, tick, moved);
  const inReview = settleSportingStep(race,tick,steward);
  const severe = fault === steward ? inReview : settleSportingStep(race,tick,fault,true);
  settleDamageStep(race, tick, wreck);
  captureAugmentMotion(race, augment);
  // 정산에서 pending을 비우므로 위치 보정 여부, 실제 물리 이동과 복구 횟수를 미리 읽는다.
  const passMotion = locked ? null : race.cars.map((c, k) => {
    const s = c.session, p = s.pending;
    if (c.finished || !p || p.touched || c.ghost || s.pushAhead > 0) return null;
    const motion = deltaS(race.track, p.sPrev, p.sMove);
    // 투영 위치가 실제 차량으로 한 틱 안에 갈 수 있는 범위를 벗어나면 불연속으로 취급(제안).
    if (motion < -OVERTAKE_EPS || motion > (augment?.rows[k]?.params ?? s.params).vmax * DT * 1.5 + 0.25) return null;
    return { motion, recoveries: s.recoveries };
  });
  for (const c of race.cars) settleSession(c.session, !c.finished);
  // 다음 계산의 잠금 상태를 미리 맞춰 둔다 (화면·검사가 '지금 잠겨 있는지'를 바로 읽을 수 있게)
  const nextLocked = lockedAt(race, tick + 1);
  for (const c of race.cars) c.session.locked = nextLocked;
  race.tick = tick;
  recordFinishes(race, tick);
  if (race.contacts) { updateGhosts(race, tick); updateSpins(race, tick); } // 복구 고스트 시작·종료, 완주 차 접촉 정리 (2-3a), 스핀 회복 기록 (2-3a-2)
  if (passMotion) {
    const { checkpoints } = race.track;
    recordOvertakes(race.overtakes, tick, race.cars.map((c, i) => {
      const m = passMotion[i], s = c.session;
      if (!m || !s.started || s.lastCp < 0 || c.finished || c.ghost || c.spin.active ||
          s.pushAhead > 0 || s.recoveries !== m.recoveries) return null;
      const gap = deltaS(race.track, checkpoints[s.lastCp], checkpoints[s.nextCp]);
      if (s.dist - s.anchorDist >= gap) return null; // 건너뛴 체크포인트 앞의 상한을 추월로 세지 않는다
      return { id: c.id, lap: s.lap, progress: validProgress(race, c), motion: m.motion };
    }));
  }
  settleRepairDriving(race, clean, passMotion, severe, validProgress);
  settleAugmentStep(race, augment);
  settleOpponentAugments(race, opponentLapEdges, raceStandings);
  return race;
}

// 2-1c 완주 기록. 같은 계산에서 여러 대가 넘으면 선을 넘은 보간 시각순으로 정한다 (PRD 2쪽).
// 보간 시각까지 같으면 출발 칸 번호순 (제안: 순서가 항상 하나로 정해지게).
// 완주한 차는 운전자 입력대로 움직이지만, 순위·완주 시각·공식 랩과 최고 기록은 고정한다.
function recordFinishes(race, tick) {
  const now = race.cars.filter((c) => !c.finished && c.session.lap >= race.laps);
  if (!now.length) return;
  for (const c of now) {
    c.finished = true;
    // 마지막 랩을 끝낸 계산에서 세션이 lapStart 에 '선을 넘은 보간 시각'을 넣어 둔다 (session.js crossCheckpoints)
    c.finishTime = c.session.lapStart;
    c.finishTick = tick;
  }
  now.sort((a, b) => a.finishTime - b.finishTime || a.slot - b.slot);
  for (const c of now) race.finishOrder.push(c.id);
  if (race.finishOrder.length === race.cars.length) { endRaceRepair(race); endRaceDamage(race); }
}

// 유효 코스 진행 거리(m, 결승선 = 0, 출발 칸은 음수). 2-1c 순위에 쓴다.
//   아직 결승선을 넘지 않은 차(체크포인트를 하나도 안 지남): 실제 투영 위치 기준 결승선까지 남은 거리의 음수(복구 뒤에는 복구 기준점 기준). 결승선(0)을 넘는 만큼은 세지 않는다.
//   결승선을 넘은 뒤: 완료 랩 × 코스 길이 + 마지막으로 지난 체크포인트 위치 + 그 체크포인트를 지난 뒤 진행 거리.
//     기준점(anchorDist)은 세션이 체크포인트를 지난 순간(보간)의 진행 거리라서 차마다 출발 위치 차이가 남지 않는다 (Codex v0.2.29 P2).
//     아직 지나지 않은 다음 체크포인트보다 앞으로는 세지 않는다 → 체크포인트를 건너뛴 거리는 순위에 들어가지 않는다.
//     후진·역주행·복구로 기준점보다 뒤로 가면 그만큼 줄어든다.
export function validProgress(race, entry) {
  const { track } = race;
  const s = entry.session;
  if (s.lastCp < 0) {
    // 복구 전: 출발 위치의 실제 투영 거리 기준.
    // 복구 뒤: 복구는 차를 기준점(anchorS = 출발 칸 이름 거리)에서 진행 거리 차이만큼 떨어진 '중심선 위'에 놓고 dist 도 같은 기준으로 맞춘다
    //   (session.js recover). 그래서 기준을 anchorS 로 바꾼다 (Codex v0.2.30 검토: 복구 뒤 약 12cm 오차).
    const behind = s.recoveries ? deltaS(track, s.anchorS, 0) : entry.startBehind;
    return Math.min(s.dist - behind, 0);
  }
  const cps = track.checkpoints;
  const gap = deltaS(track, cps[s.lastCp], cps[s.nextCp]);
  return s.lap * track.length + cps[s.lastCp] + Math.min(s.dist - s.anchorDist, gap);
}

// 순위 (PRD 2쪽 '랩과 순위 판정'):
//   1) 완주한 차가 앞, 완주 순서대로 (선을 넘은 보간 시각순)
//   2) 달리는 차는 완료 랩이 많은 순, 같으면 유효 코스 진행 거리순
//   3) 그래도 같으면 출발 칸 번호순 (제안)
// 출발 전에는 진행 거리가 출발 칸 순서와 같아서 순위 = 그리드 순서다 (플레이어 8위).
// 계산 결과만 읽는다. 경기 상태를 바꾸지 않는다.
export function raceStandings(race) {
  const running = race.cars.filter((c) => !c.finished).map((c) => ({ c, lap: c.session.lap, prog: validProgress(race, c) }));
  running.sort((a, b) => b.lap - a.lap || b.prog - a.prog || a.c.slot - b.c.slot);
  const finished = race.finishOrder.map((id) => race.byId[id]);
  return [
    ...finished.map((c, k) => ({ id: c.id, position: k + 1, finished: true, lap: race.laps, finishTime: c.finishTime, progress: race.laps * race.track.length })),
    ...running.map((r, k) => ({ id: r.c.id, position: finished.length + k + 1, finished: false, lap: r.lap, finishTime: null, progress: r.prog })),
  ];
}

export function raceView(race) {
  const standings = raceStandings(race);
  const pos = Object.fromEntries(standings.map((r) => [r.id, r]));
  return {
    tick: race.tick,
    lights: lightsAt(race),
    laps: race.laps,
    order: standings.map((r) => r.id),
    cars: race.cars.map((c) => ({
      id: c.id, slot: c.slot, isPlayer: c.isPlayer, control: c.driver.type, ...sessionView(c.session),
      position: pos[c.id].position, finished: c.finished, finishTime: c.finishTime, raceProgress: pos[c.id].progress,
      ghost: !!c.ghost, contacts: c.contact.count, touching: [...c.contact.active], spinning: c.spin.active, spins: c.spin.count,
    })),
  };
}

// 두 차의 차체(5m×2m 직사각형)가 겹치는지 (분리축 검사). 그리드 검사에 쓴다. 2-3a 충돌 판정은 contact.js(4.9×1.95m)가 따로 한다.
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
