// 3D 화면용 8대 경기 고리 (2-2c 3D 실제 경기 연결). 화면·DOM·시계 없이 동작한다 → Node 에서 그대로 검사한다.
// - 2D 8대 경기(js/main.js)와 같은 순서: 60Hz 고정 시계 → 계산 한 번마다 사람 운전자에 지금 입력을 넣고 stepRace(8대 동시).
//   경기 계산(race.js: 출발 신호·잠금·체크포인트·랩·순위·완주)과 AI(ai.js, 팀 계수 pace)는 그대로 쓴다. 이 파일은 순서만 묶는다.
// - 단독 주행 고리(drive-loop.js)와 같은 모양(setInput·requestRecover·frame·poses·view·playInputs …)을 돌려준다
//   → 3D 화면은 어느 고리든 같은 방법으로 내 차를 그린다. 경기 고리는 race·others() 를 더 준다.
// - 그리기용 자세: 8대 모두 마지막 두 계산 자세(prev, cur)를 둔다. 그리기 쪽은 시계 alpha 로 그 사이만 보간한다(예측 없음).
//   복구로 옮겨진 차는 그 계산에서 prev = cur (예전 위치에서 끌려오지 않게).
import { createFixedClock, createFrameTimer } from './clock.js';
import { createStartReaction,inputTick } from './start-reaction.js';
import { makeLapCheckpointControl } from './lap-checkpoint.js?v=tires1';
import { enableTires, isCompound } from './tires.js';
import * as tireRuntime from './tires.js';
import { createTapLatch } from './tap-latch.js';
import { sessionView } from './session.js';
import * as raceRuntime from './race.js?v=tires1';
const { createRace, stepRace, setDriver, lightsAt, goTickOf, raceStandings, PLAYER_ID } = raceRuntime;
import { createHumanDriver } from './drivers.js';
import { createAiDriver } from './ai.js';
import * as playerSelectionApi from './race-selection.js';
import * as opponentSelectionApi from './opponent-augments.js';
import { createRaceSelection } from './race-selection.js';
import * as augmentRuntime from './augment.js';
import { installOpponentAugments } from './opponent-augments.js';

const ZERO = Object.freeze({ steer: 0, throttle: 0, brake: 0 });
const poseOfCar = (c) => ({ x: c.x, y: c.y, heading: c.heading });
// 2-3a: 충돌 대상이 아닌 차 (복구 고스트·완주) — 그리기용 표시
const noContact = (c) => !!(c.ghost || c.finished);
// 그리기 전용 (2-2d 바퀴 굴림): 한 계산 동안 차 앞 방향으로 움직인 거리 (m, 후진이면 음수). drive-loop.js 와 같다
const rolled = (a, b) => (b.x - a.x) * Math.cos(b.heading) + (b.y - a.y) * Math.sin(b.heading);

export const legendaryRetestLoopVersion=1;
export const TIRE_TRIAL_LOOP_VERSION=2;

// paces: 차량 ID → AI 속도 계수 (2-2b racePaces 결과). 없는 차는 계수 1
export function createRaceLoop(track, { carId = PLAYER_ID, paces = {}, styles = null, hz = 60, seed = 1, order, selectAugments = false, selectOpponentAugments = false, selectionSeed = seed, lights, stage4 = false, catalog30 = false, legendaryTrial = null, legendaryOverrides = null, evolution = false, extendedEvolution = false, enableSynergy = null, startReaction = null, tireTrial = null } = {}) {
  if(legendaryTrial!==null&&!catalog30)throw new RangeError('Legendary experiment requires the expanded catalog');
  if(legendaryOverrides!==null&&(!catalog30||legendaryTrial!=='candidate'))throw new RangeError('Legendary retest requires the candidate catalog');
  if(typeof catalog30!=='boolean'||(catalog30&&stage4))throw new RangeError('Catalog modes are mutually exclusive');
  if((stage4||catalog30)&&(!selectAugments||!selectOpponentAugments||hz!==60))throw new RangeError('Stage 4 requires both selectors at 60Hz');
  if(tireTrial!==null&&(raceRuntime.tireRaceReady?.()!==true||!catalog30||hz!==60||tireRuntime.hasTireProfile?.(tireTrial?.profile)!==true||
    !Number.isSafeInteger(tireTrial.seasonSeed)||tireTrial.seasonSeed<0||tireTrial.seasonSeed>0xffffffff||
    !Number.isSafeInteger(tireTrial.round)||tireTrial.round<1||tireTrial.round>10))
    throw new RangeError('Unsupported tire trial setup');
  const race = createRace(track, { seed, order, lights });
  const tireSetup=tireTrial===null?null:Object.freeze({profile:tireTrial.profile,seasonSeed:tireTrial.seasonSeed,round:tireTrial.round});
  if(tireSetup)race.tireTrial=tireSetup;
  let tireChosen=false;
  const tirePending=()=>!!tireSetup&&!tireChosen;
  if(stage4===true)augmentRuntime.enableHarborStage4(race);
  const baseReady=playerSelectionApi.legendarySelectorReady&&opponentSelectionApi.legendarySelectorReady;
  const retestReady=playerSelectionApi.legendaryRetestSelectorReady&&opponentSelectionApi.legendaryRetestSelectorReady&&
    typeof augmentRuntime.legendaryOverridesOf==='function'&&
    (typeof enableSynergy!=='function'||enableSynergy.legendaryRetestVersion===1);
  // Stale consumers must not label an old effect as the requested test arm.
  if(catalog30)augmentRuntime.enableCatalog30(race,
    baseReady&&(legendaryOverrides===null||retestReady)?legendaryTrial:null,
    baseReady&&retestReady?legendaryOverrides:null);
  if(evolution===true)augmentRuntime.enableEvolution?.(race,extendedEvolution); // safe with an earlier cached augmentation module
  if(catalog30 && typeof enableSynergy==='function')enableSynergy(race);
  if (!race.byId[carId] || !race.byId[carId].isPlayer) throw new Error(`플레이어 차량 ID 오류: ${carId}`);
  const human = createHumanDriver(carId);
  setDriver(race, carId, human, { log: false });
  for (const c of race.cars) if (!c.isPlayer) setDriver(race, c.id, createAiDriver(c.id, track, { pace: paces[c.id] ?? 1, style: styles?.[c.id] ?? null }), { log: false });
  const start=startReaction && hz===60 && race.lights ? createStartReaction(race.cars,goTickOf(race.lights),startReaction.seed,startReaction.difficulty,styles,startReaction.ranges,startReaction.gridOrder) : null;
  if(start)race.launchReaction=start;
  let inputClock=null;
  const entry = race.byId[carId];
  const session = entry.session;
  let checkpoint=null;
  const rawSelection = selectAugments ? createRaceSelection(race,selectionSeed) : null;
  // Keep real scope-bound methods/getters. Only successful decisions enter the journal.
  const selection=rawSelection&&Object.create(rawSelection,{
    reroll:{value(action){const outcome=rawSelection.reroll(action);if(outcome.ok)checkpoint?.decision(['r',action.index,outcome.replaced.from]);return outcome;}},
    emergencyRepair:{value(action){const outcome=rawSelection.emergencyRepair(action);if(outcome.ok)checkpoint?.decision(['m']);return outcome;}}
  });
  if (selectOpponentAugments) installOpponentAugments(race,{seed:selectionSeed,raceId:selection?.raceId});
  const clock = createFixedClock({ hz });
  const timer = createFrameTimer(clock);
  let input = ZERO;
  let pendingRecover = false;
  let throttleTap = false, throttleTapUsed = 0;
  let lastFrame = null;
  // 차마다 마지막 두 계산 자세·조향 상태·굴린 누적 거리 (그리기 전용)
  const poses = new Map(race.cars.map((c) => { const p = poseOfCar(c.session.car); return [c.id, { prev: p, cur: p, prevSteer: c.session.car.steer, curSteer: c.session.car.steer, prevRoll: 0, curRoll: 0 }]; }));
  let script = null, scriptAt = 0, scriptStop = false; // 검사 전용 입력 재생 (drive-loop.js 와 같음)

  const tap = createTapLatch(); // 짧은 조향 탭 보존 (v0.2.47): 두 계산 사이에 누르고 뗀 조향을 다음 계산 한 번에 싣는다
  function onStep(tick) {
    let drive = input, recover = pendingRecover;
    if (!script) {
      // A genuine touch released before any 60Hz sample may supply exactly
      // one tick. Held input wins, and braking/recovery can never queue gas.
      const pulse=throttleTap&&!input.throttle&&!input.brake&&!recover&&!session.locked;
      drive = { ...input, steer: tap.take(input.steer), throttle:pulse?1:input.throttle };
      if(pulse)throttleTapUsed++;
    } else tap.clear();
    throttleTap=false;
    if (script) {
      if (scriptAt >= script.length) {
        if (scriptStop) return;
        drive = ZERO; recover = false;
      } else { drive = script[scriptAt++]; recover = !!drive.recover; }
    }
    if(script&&start?.active){start.input(carId,race.tick+1,drive.throttle,drive.brake);checkpoint?.edge(race.tick+1,drive.throttle,drive.brake);}
    return commitFrame(tick,drive,recover);
  }
  function commitFrame(tick,drive,recover){
    pendingRecover = false;
    human.setInput({ steer: drive.steer, throttle: drive.throttle, brake: drive.brake, recover: recover ? 1 : 0 });
    lastFrame = human.peek({ carId, tick });
    checkpoint?.frame(lastFrame);
    const before = new Map(race.cars.map((c) => [c.id, c.session.recoveries]));
    for (const c of race.cars) { const q = poses.get(c.id); q.prev = poseOfCar(c.session.car); q.prevSteer = c.session.car.steer; }
    const previousLap=session.lap;
    stepRace(race);
    for (const c of race.cars) {
      const q = poses.get(c.id);
      q.cur = poseOfCar(c.session.car); q.curSteer = c.session.car.steer; q.prevRoll = q.curRoll;
      if (c.session.recoveries !== before.get(c.id)) { q.prev = q.cur; q.prevSteer = q.curSteer; } // 복구: 굴린 거리도 쌓지 않는다
      else q.curRoll += rolled(q.prev, q.cur);
    }
    const held=selection?.afterRaceStep(previousLap)===false;
    if(session.lap===previousLap+1&&!entry.finished)checkpoint?.boundary(held?'offer':'lap');
    if(held){freeze();return false;}
  }
  const stepUntilFinish = (tick) => { if (!entry.finished) return onStep(tick); };
  const freeze = () => { for (const q of poses.values()) { q.prev = q.cur; q.prevSteer = q.curSteer; q.prevRoll = q.curRoll; } };

  const api={
    enableLapCheckpoints(opts={}){
      if(checkpoint||race.tick!==0||!selection||!selectOpponentAugments||hz!==60)throw new Error('랩 체크포인트 시작 경계 오류');
      const settings={track:track.id??track.name,length:track.length,carId,paces,styles,hz,seed:race.seed,selectionSeed,
        grid:race.cars.map(c=>c.id),lights:race.lights,legendaryTrial,legendaryOverrides,
        stage4,catalog30,evolution,extendedEvolution,synergy:!!race.synergyTrial,startReaction,
        ...(tireSetup?{tireTrial:tireSetup}:{})};
      checkpoint=makeLapCheckpointControl(api,settings,opts,
        f=>clock.advance(clock.stepMs,tick=>commitFrame(tick,f,f.recover)),
        ()=>{input=ZERO;tap.clear();throttleTap=false;pendingRecover=false;inputClock=null;script=null;freeze();timer.show();});
      return checkpoint.public;
    },
    carId,
    race,
    session,
    selection,
    tireTrial:tireSetup,
    get tirePending(){return tirePending();},
    confirmTires(compound){
      if(!tirePending()||race.tick!==0||selection.held||selection.snapshot().owned.length!==1||
        !isCompound(compound)||checkpoint?.failed)return false;
      enableTires(race,{...tireSetup,playerCompound:compound});
      tireChosen=true;
      input=ZERO;inputClock=null;tap.clear();throttleTap=false;pendingRecover=false;
      timer.show();freeze();
      checkpoint?.decision(['t',compound]);
      return true;
    },
    confirmSelection(action) {
      const confirmed=selection?.confirm(action);
      if(!confirmed?.ok)return confirmed;
      if(confirmed.gridChanged)for(const c of race.cars){
        const q=poses.get(c.id);q.cur=poseOfCar(c.session.car);q.curSteer=c.session.car.steer;
      }
      timer.show();freeze(); // restore the exact rendered pose, no accumulated real time
      checkpoint?.decision(['e',action.cardId]);
      return confirmed;
    },
    clock,
    // steerHeld: 조향 버튼·키가 하나라도 눌려 있음 (왼쪽·오른쪽 동시로 합이 0 이면 탭 기억을 지운다)
    setInput({ steer = 0, throttle = 0, brake = 0, steerHeld = false, autoAccel=false, manualThrottle=autoAccel?false:throttle>0, atMs } = {}) {
      if(tirePending()||checkpoint?.replaying||checkpoint?.failed)return;
      input = { steer, throttle, brake }; tap.set(steer, steerHeld);
      if(start?.active&&!selection?.held&&!script){
        const t=inputTick(race.tick,clock.alpha,atMs,inputClock);
        start.input(carId,t,manualThrottle,brake);checkpoint?.edge(t,manualThrottle,brake);
      }
    },
    clearStartInput(){if(checkpoint?.replaying)return;if(start?.active){start.clear(carId);checkpoint?.clear();}inputClock=null;},
    // 짧은 조향 탭 기억 지우기: 입력 취소·정지·재개·초기화 때 (정상 탭이 아님)
    clearTap() { tap.clear(); },
    get tapPending() { return tap.pending; },
    get tapUsed() { return tap.used; }, // 검사용
    get tapApplied() { return tap.applied; }, // 검사용 (v0.2.48): 계산에 실린 왼쪽·오른쪽 조향 횟수
    get input() { return { ...input }; },
    // 복구 요청 (일회성). 출발 잠금 중이면 받지 않는다 (2D 와 같음)
    requestRecover() { if (!session.locked) pendingRecover = true; return pendingRecover; },
    clearPending() { pendingRecover = false; throttleTap=false; },
    queueThrottleTap() {
      if (session.locked||entry.finished||selection?.held||pendingRecover||script) return false;
      throttleTap=true;
      return true;
    },
    clearThrottleTap() { throttleTap=false; },
    get throttleTapUsed() { return throttleTapUsed; },
    get pendingRecover() { return pendingRecover; },
    frame(now, active, stopAtFinish = false) {
      active=active&&!tirePending()&&!selection?.held&&!checkpoint?.replaying&&!checkpoint?.failed;
      if (!active) { throttleTap=false; freeze(); } // 멈춘 동안은 8대 모두 마지막 계산 자세 그대로
      inputClock=active?now:null;
      return timer.frame(now, active, stopAtFinish ? stepUntilFinish : onStep);
    },
    hide() { inputClock=null;if(!checkpoint?.replaying&&start?.active){start.clear(carId);checkpoint?.clear();}throttleTap=false; timer.hide(); freeze(); },
    show() { inputClock=null;throttleTap=false; timer.show(); freeze(); },
    // 내 차 그리기용 (drive-loop.js 와 같은 모양)
    // ghost (2-3a): 지금 다른 차와 충돌하지 않는 차인가 (복구 고스트 또는 완주). 그리기 쪽은 반투명으로만 보여 준다
    poses() { const q = poses.get(carId); return { prev: q.prev, cur: q.cur, alpha: clock.alpha, recoveries: session.recoveries, tick: session.tick, prevSteer: q.prevSteer, curSteer: q.curSteer, prevRoll: q.prevRoll, curRoll: q.curRoll, ghost: noContact(entry) }; },
    // 다른 차 7대 그리기용: [{ id, slot, prev, cur, prevSteer, curSteer, prevRoll, curRoll, ghost }] (출발 칸 순서). alpha 는 poses().alpha 와 같다
    others() { return race.cars.filter((c) => c.id !== carId).map((c) => { const q = poses.get(c.id); return { id: c.id, slot: c.slot, prev: q.prev, cur: q.cur, prevSteer: q.prevSteer, curSteer: q.curSteer, prevRoll: q.prevRoll, curRoll: q.curRoll, ghost: noContact(c) }; }); },
    view() { return sessionView(session); },
    // 경기 상태 (읽기만): 신호·순위·랩·완주
    raceInfo() {
      const standings = raceStandings(race);
      const me = standings.find((r) => r.id === carId);
      return { tick: race.tick, lights: lightsAt(race), laps: race.laps, cars: race.cars.length, slot: entry.slot,
        position: me.position, finished: entry.finished, finishTime: entry.finishTime, finishOrder: [...race.finishOrder], standings };
    },
    get lastFrame() { return lastFrame; },
    playInputs(list, { stopAtEnd = true } = {}) { script = list ? list.map((f) => ({ ...f })) : null; scriptAt = 0; scriptStop = stopAtEnd; return script ? script.length : 0; },
    get scriptLeft() { return script ? script.length - scriptAt : 0; },
  };
  return api;
}
