// 3-0: data-only, race-local augmentation. Nothing is installed or drawn by the game yet.
import { formatOf, isSelectionLap, raceFormat } from './race-format.js';
import { createRng, nextFloat, streamSeed } from './rng.js';
import { goTickOf, gridSlotStart, raceStandings, PLAYER_ID } from './race.js';
import { createSession } from './session.js';
import { TRIAL_AUGMENTS, STAGE4_AUGMENTS, CATALOG30_AUGMENTS, trialCatalog, planGridContract } from './augment-catalog.js';
import * as catalogVersion from './augment-catalog.js';
import * as effectVersion from './catalog30-effects.js';
import { commitTrialEffect, initTrialState, needsTrialMotion, needsTrialRank, projectTrialEffect } from './augment-trial-effects.js';
import { deltaS, isCatalog30Track, isStage4Harbor, powerZonesForTrack } from './track.js';
import { DT } from './params.js';
import * as c06Runtime from './stage4-restart.js';
const { initC06, c06Active, settleC06, cancelC06, evolveC06Window } = c06Runtime;
const isRestart = data => data.effects[0].kind === 'strict-restart'; // C06. 규칙마다 카드 객체가 다르므로 효과 종류로 가린다
import { feedbackScope, captureFeedback, noteFeedback, publishFeedback } from './augment-feedback.js';

import { catalog30NeedsRank, catalog30NeedsSettledRank, catalog30Progress, commitCatalog30Effect,
  initCatalog30Effect, projectCatalog30Effect } from './catalog30-effects.js';

import * as evolutionRuntime from './evolution.js';
import { acquisitionLap, lapWindowTick, sharedStageLap } from './shared-stage.js';
const {createEvolution,evolutionView,needsEvolutionMotion,settleEvolution,evolvedProjection,evolvedTrialEffect,evolvedWindow}=evolutionRuntime;
const evolutionRaces=new WeakSet(), extendedEvolutionRaces=new WeakSet();
export const isEvolutionRace=race=>evolutionRaces.has(race);
export const isExtendedEvolutionRace=race=>extendedEvolutionRaces.has(race);
export function enableEvolution(race,extended=false){
  if(!isCatalog30Race(race)||race.tick!==0||races.has(race))throw new RangeError('Evolution requires a fresh 30-card selection race');
  // A browser can combine this entry with the previous cached C06 module.
  // Never enable a partial evolution ruleset in that comparison-safe race.
  if(typeof evolveC06Window!=='function')return false;
  evolutionRaces.add(race);
  if(extended===true&&typeof evolvedTrialEffect==='function')extendedEvolutionRaces.add(race);
  return true;
}
const BP = 10_000;
export const AUGMENT_STAT_CAPS = Object.freeze({
  vmax: 3000, engineAccel: 5000, grip: 3000, brakeDecel: 3000,
});
export const AUGMENT_STAT_FLOOR = -2000;
const STATS = Object.keys(AUGMENT_STAT_CAPS);
const ENGINE_INDEX = STATS.indexOf('engineAccel');
const TYPES = new Set(['stat', 'conditional', 'timed', 'growth', 'rule']);
const EVENTS = new Set(['lap-complete', 'overtake']);
const U32 = 2 ** 32;
const races = new WeakMap(), stage4Races = new WeakSet(), catalog30Races = new WeakSet();
export const isStage4Race = race => stage4Races.has(race)||catalog30Races.has(race);
export const isCatalog30Race = race => catalog30Races.has(race);
export const legendaryTrialOf=race=>race?.legendaryTrial??null;
export const legendaryOverridesOf=race=>race?.legendaryOverrides??null;
export function enableCatalog30(race,legendaryTrial=null,legendaryOverrides=null) {
  // Mixed caches retain the complete official deck, never a partly applied arm.
  if((legendaryOverrides!==null&&!catalogVersion.normalizeLegendaryOverrides)||
     (legendaryTrial!==null&&(!catalogVersion.isLegendaryTrial||effectVersion.legendaryRuleVersion!==1))){
    legendaryTrial=null;legendaryOverrides=null;
  }
  const overrides=legendaryOverrides===null?null:catalogVersion.normalizeLegendaryOverrides(legendaryTrial,legendaryOverrides);
  if(legendaryTrial!==null&&!catalogVersion.isLegendaryTrial(legendaryTrial))throw new RangeError('Invalid legendary experiment');
  if(!isCatalog30Track(race.track)||race.tick!==0||!raceFormat(race.laps)||!race.lights||race.cars.length!==8
    ||!race.cars.at(-1).isPlayer||races.has(race)||isStage4Race(race)) {
    throw new RangeError('Catalog 30 requires an approved initial 8-car track');
  }
  if(legendaryTrial!==null)Object.defineProperty(race,'legendaryTrial',{value:legendaryTrial});
  if(overrides)Object.defineProperty(race,'legendaryOverrides',{value:overrides});
  catalog30Races.add(race);
}
export function enableHarborStage4(race) {
  if(!isStage4Harbor(race.track)||race.tick!==0||race.laps!==10||!race.lights||race.cars.length!==8
    ||!race.cars.at(-1).isPlayer||races.has(race)||isStage4Race(race)) {
    throw new RangeError('Stage 4 requires the official initial 8-car Harbor grid and L05 zones');
  }
  stage4Races.add(race);
}

const validId = id => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(id);
const int = (n, lo, hi) => Number.isSafeInteger(n) && n >= lo && n <= hi;
const bound = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const fail = message => { throw new TypeError(message); };

function effectData(raw) {
  if (!raw || !TYPES.has(raw.kind)) fail('Invalid augment effect kind');
  const { kind } = raw;
  if (kind === 'rule') {
    // Reserved output for a future explicitly supported rule handler. It never changes the race.
    if (!validId(raw.key) || typeof raw.value !== 'boolean') fail('Invalid augment rule descriptor');
    return Object.freeze({ kind, key: raw.key, value: raw.value });
  }
  const { stat, bp } = raw;
  if (typeof stat !== 'string' || !Object.hasOwn(AUGMENT_STAT_CAPS, stat) || !int(bp, -1e6, 1e6)) fail('Invalid augment stat/basis points');
  if (kind === 'stat') return Object.freeze({ kind, stat, bp });
  if (kind === 'conditional') {
    const { field, atLeast } = raw;
    if (field === 'surface') {
      if (raw.equals !== 'asphalt' && raw.equals !== 'grass') fail('Invalid surface condition');
      return Object.freeze({ kind, stat, bp, field, equals: raw.equals });
    }
    if ((field !== 'lap' && field !== 'position') || !int(atLeast, 1, field === 'position' ? 8 : 1e6)) fail('Invalid numeric condition');
    return Object.freeze({ kind, stat, bp, field, atLeast });
  }
  const { trigger } = raw;
  if (kind === 'timed') {
    if ((!EVENTS.has(trigger) && trigger !== 'acquire') || !int(raw.durationTicks, 1, 1e6)) fail('Invalid timed augment');
    return Object.freeze({ kind, stat, bp, trigger, durationTicks: raw.durationTicks });
  }
  if (!EVENTS.has(trigger) || !int(raw.maxSteps, 1, 1e4)) fail('Invalid growth augment');
  return Object.freeze({ kind, stat, bp, trigger, maxSteps: raw.maxSteps });
}

function definitionData(raw) {
  if (!raw || !validId(raw.id) || !Array.isArray(raw.effects) || !int(raw.effects.length, 1, 24)) fail('Invalid augment definition');
  return Object.freeze({ id: raw.id, effects: Object.freeze(Array.from(raw.effects, effectData)) });
}

function runtimeOf(race) {
  let runtime = races.get(race);
  if (!runtime) races.set(race, runtime = { cars: new Map(), summary: new Map(), draws: new Map(), ended: false });
  return runtime;
}

function raceCar(race, carId) {
  if (typeof carId !== 'string' || !Object.hasOwn(race.byId, carId)) throw new RangeError('Unknown augment car ID');
  return race.byId[carId];
}

function setTimer(at, tick, length) {
  at.from = tick;
  at.until = tick + length;
}

// Explicit acquisition only, by vehicle identity. Copies/validates all effect data before mutation.
export function grantAugment(race, carId, definition) {
  return installAugment(race,carId,definition);
}

const stage4Only = id=>Object.hasOwn(STAGE4_AUGMENTS,id)&&!Object.hasOwn(TRIAL_AUGMENTS,id);
const catalog30Only = id=>Object.hasOwn(CATALOG30_AUGMENTS,id)&&!Object.hasOwn(STAGE4_AUGMENTS,id);
function validStage4Acquisition(race,s) {
  const lap=acquisitionLap(race,s);
  if(lap!==1&&sharedStageLap(race)!==null)return isSelectionLap(race.laps,lap); // 함께 멈춘 단계: 랩 중간의 차도 받는다
  return lap===1 ? race.tick===0&&!!race.lights :
    isSelectionLap(race.laps,lap)&&s.started&&s.lapTimes.length===s.lap&&s.lastCp===0&&s.nextCp===1
      &&s.lapStart>race.tick*DT-DT&&s.lapStart<=race.tick*DT;
}

function installAugment(race, carId, definition, gridPrepared = false, stage4Transaction = false) {
  const car = raceCar(race, carId);
  const id=definition?.id;
  const stage4=isStage4Race(race);
  const catalog30=isCatalog30Race(race);
  if(catalog30Only(id)&&(!catalog30||!stage4Transaction||!validStage4Acquisition(race,car.session)))return false;
  const isNew=stage4Only(id)&&(stage4||definition===STAGE4_AUGMENTS[id]);
  if(isNew&&(!stage4Transaction||!stage4||!validStage4Acquisition(race,car.session)))return false;
  const catalog=trialCatalog(stage4,catalog30,legendaryTrialOf(race),legendaryOverridesOf(race),race.laps);
  if((id==='L12'||id==='L13')&&(!Object.hasOwn(catalog,id)||!stage4Transaction||!validStage4Acquisition(race,car.session)))return false;
  const trial = Object.hasOwn(catalog,id) ? catalog[id] : null;
  if (trial && trial !== definition) fail('Trial card must use its immutable canonical data');
  const data = trial ?? definitionData(definition);
  if (data.id === 'L03' && !gridPrepared) return false; // never through ordinary grant
  const openingTick = race.lights ? goTickOf(race.lights) + 1 : 1;
  if (data.id === 'C02' && race.tick >= openingTick) return false;
  if (data.id === 'L06' && !Object.hasOwn(data.effects[0].penalties,acquisitionLap(race,car.session))) return false;
  const zones = data.id === 'L05'&&(!catalog30||isStage4Harbor(race.track)) ? powerZonesForTrack(race.track) : null;
  if (data.id === 'L05' && !zones) return false;
  const prior = races.get(race);
  const held = prior?.cars.get(carId);
  if (car.finished || prior?.ended || race.finishOrder.length === race.cars.length
      || held?.some(card => card.data.id === data.id) || held?.length >= formatOf(race.laps).cards) return false;
  const runtime = prior ?? runtimeOf(race);
  const evoContext=isExtendedEvolutionRace(race)?{
    extended:true,track:race.track,rank:id==='R02'?raceStandings(race).find(r=>r.id===car.id)?.position:null,
  }:null;
  const card = {
    data, acquiredTick: race.tick,
    ...(isEvolutionRace(race)&&trial?{evolution:createEvolution(id,car,race,evoContext)}:{}),
    progress: data.effects.map(effect => {
      const at = { from: 0, until: 0, steps: 0 };
      if (effect.kind === 'timed' && effect.trigger === 'acquire') setTimer(at, race.tick + 1, effect.durationTicks);
      if (effect.kind === 'strict-restart') { at.special = initC06(race,carId); if (effect.belowKmh) at.belowKmh = effect.belowKmh; }
      if (effect.kind === 'catalog30') at.special = initCatalog30Effect(effect,acquisitionLap(race,car.session),Math.max(openingTick,race.tick+1));
      if (effect.kind === 'trial') {
        at.special = initTrialState(effect,car.session,openingTick,zones,acquisitionLap(race,car.session));
        if (effect.mechanic === 'launch') setTimer(at,openingTick,effect.durationTicks);
        if (effect.mechanic === 'lap-window') setTimer(at,race.tick===0?openingTick:lapWindowTick(race,car.session)+1,effect.durationTicks);
      }
      return at;
    }),
  };
  if (held) held.push(card);
  else runtime.cars.set(carId, [card]);
  return true;
}

// Explicit Stage 3 trial acquisition by stable vehicle ID.
export function grantTrialAugment(race, carId, cardId) {
  const catalog=trialCatalog(isStage4Race(race),isCatalog30Race(race),legendaryTrialOf(race),legendaryOverridesOf(race),race.laps);
  if (typeof cardId !== 'string' || !Object.hasOwn(catalog,cardId)) throw new RangeError('Unknown trial card ID');
  return installAugment(race,carId,catalog[cardId],false,true);
}

// L03 has its own tick-zero transaction. Validate and prepare the entire new
// grid before recording the card; neither car identity nor control is replaced.
export function grantTrialGridContract(race,carId,initialOrder,remainingRerolls,receiptPlan) {
  if (carId!==PLAYER_ID||race.tick!==0||!race.lights||!receiptPlan
      ||race.contact.pairs.size||race.finishOrder.length
      ||race.cars.some(c=>c.session.tick!==0||c.session.started||c.session.pending)) return false;
  const card=trialCatalog(isStage4Race(race),isCatalog30Race(race),legendaryTrialOf(race),legendaryOverridesOf(race),race.laps).L03;
  const plan=planGridContract({initialOrder,order:race.cars.map(c=>c.id),carId,preStart:true,lap:1,remainingRerolls,card});
  if(!plan||receiptPlan.spentRerolls!==plan.spentRerolls||receiptPlan.remainingRerolls!==plan.remainingRerolls
      ||!Array.isArray(receiptPlan.order)||receiptPlan.order.length!==plan.order.length
      ||plan.order.some((id,i)=>id!==receiptPlan.order[i]))return false;
  const next=gridMoves(race,plan.order);
  if(!installAugment(race,carId,card,true))return false;
  placeGrid(race,next);
  return true;
}

// 온라인 8대: 출발 전에 그리드 계약을 고른 사람들을 3번 칸부터 차례로 세운다(제안). 한 사람이면 위 거래와 같은 자리다.
// 누가 앞인지는 부르는 쪽(방)이 먼저 확정한 순서로 정해 carIds 순서로 넘긴다. 하나라도 맞지 않으면 아무것도 바꾸지 않는다.
export function grantSharedGridContracts(race,carIds,initialOrder,receipts) {
  if(race.tick!==0||!race.lights||race.contact.pairs.size||race.finishOrder.length||!carIds.length||new Set(carIds).size!==carIds.length
      ||race.cars.some((c,i)=>c.id!==initialOrder[i]||c.session.tick!==0||c.session.started||c.session.pending))return false;
  const card=trialCatalog(isStage4Race(race),isCatalog30Race(race),legendaryTrialOf(race),legendaryOverridesOf(race)).L03;
  const {destinationSlot}=card.effects[0],held=races.get(race)?.cars;
  if(carIds.some(id=>receipts[id]?.cardId!=='L03'||!receipts[id].gridPlan||held?.get(id)?.length))return false;
  const order=initialOrder.filter(id=>!carIds.includes(id));
  order.splice(destinationSlot-1,0,...carIds);
  const next=gridMoves(race,order);
  for(const id of carIds)if(!installAugment(race,id,card,true))throw new Error('shared grid contract '+id);
  placeGrid(race,next);
  return true;
}

const gridMoves=(race,order)=>order.map((id,i)=>{
  const c=race.byId[id],slot=i+1;
  // Only affected places move. Parameters/tuning remain tied to each vehicle.
  const start=c.slot===slot?null:createSession(race.track,{carId:id,start:gridSlotStart(race.track,slot)});
  return {c,slot,start};
});
function placeGrid(race,next) {
  for(const {c,slot,start} of next){
    if(!start)continue;
    const s=c.session;
    Object.assign(s.car,start.car);
    for(const key of ['index','s','lateral','halfWidth','anchorS']) s[key]=start[key];
    c.startBehind=deltaS(race.track,s.s,0);
    c.slot=slot;
  }
  // Initial contact/overtake tables are empty; preserve stable entry objects
  // while putting their subsequent iteration back in actual grid order.
  race.cars.splice(0,race.cars.length,...next.map(e=>e.c));
}

// Shared race-tier draw and independent per-car draw streams. No gameplay RNG is consumed.
export function drawAugmentIndex(race, scope, length) {
  if (!int(length, 1, U32)) throw new RangeError('Invalid augment draw size');
  if (scope !== 'race' && raceCar(race, scope).finished) throw new RangeError('Augment car has finished');
  if (races.get(race)?.ended || race.finishOrder.length === race.cars.length) throw new RangeError('Augment race has ended');
  if (length === 1) return 0;
  const { draws } = runtimeOf(race);
  if (!draws.has(scope)) {
    const seed = streamSeed(race.seed, 'card');
    draws.set(scope, createRng(scope === 'race' ? seed : streamSeed(seed, scope)));
  }
  const rng = draws.get(scope);
  const limit = U32 - U32 % length;
  let word;
  do { word = nextFloat(rng) * U32; } while (word >= limit);
  return word % length;
}

const values = new WeakMap(); // derived parameter memoization only, not simulation state
function effectiveParams(base, amounts, drag = 1) {
  const applied = amounts.map((n, i) => bound(n, AUGMENT_STAT_FLOOR, AUGMENT_STAT_CAPS[STATS[i]]));
  if (drag === 1 && applied.every(n => n === 0)) return null;
  const key = applied.join(',') + ':' + drag;
  const saved = values.get(base);
  if (saved?.key === key) return saved.params;
  const params = { ...base };
  for (const [i, stat] of STATS.entries()) if (applied[i] !== 0) params[stat] = base[stat] * (1 + applied[i] / BP);
  if (drag !== 1) params.offTrackDragScale = base.offTrackDragScale * drag;
  const frozen = Object.freeze(params);
  values.set(base, { key, params: frozen });
  return frozen;
}

function condition(effect, session, position) {
  if (effect.field === 'surface') return session.surface === effect.equals;
  return (effect.field === 'position' ? position : session.lap + 1) >= effect.atLeast;
}

// Pure with respect to visible race state. This runs before input validation;
// expiry, growth and event ledgers are never committed on an invalid tick.
// probe: 화면 예측용 미리보기(온라인). 준 차 모형만 계산하고 관측 기록도 남기지 않는다. 경기 계산은 넘기지 않는다.
export function prepareAugmentStep(race, tick, standings, locked = false, probe = null) {
  const runtime = races.get(race);
  if (!runtime) return null;
  if (!runtime.cars.size) return runtime.ended ? null : { runtime, rows: [], overtakeFrom: 0 };
  let ranks;
  const rankOf = id => {
    if (!ranks) {
      const rows = standings(race);
      ranks = { rows,indices:new Map(rows.map((row,i)=>[row.id,i])) };
    }
    return {rows:ranks.rows,index:ranks.indices.get(id)};
  };
  const rows = (probe??race.cars).map(car => {
    const cards = runtime.cars.get(car.id);
    if (!cards || car.finished) return null;
    const { session } = car;
    const totals = [0, 0, 0, 0];
    let drag = 1, motion = null, chaseTarget = null, c06At = null, c06Bp = 0, catalog30;
    const feedback=!locked&&!probe&&feedbackScope(race,car.id)?[]:null;
    const combo=locked?null:race.synergyTrial?.cars.get(car.id);
    // Negative source contributions only, prior to netting against positive cards.
    const negatives=combo?.entries.has('gambling')?[]:null;
    for (const { data, progress, evolution } of cards) {
      const evidence=feedback&&captureFeedback(data.id);
      if(evidence)feedback.push(evidence);
      if(!locked&&needsEvolutionMotion(evolution)){
        motion??={};
        if(data.id==='C04'){motion.serviceBrake=0;motion.evolutionBeforeSpeed=Math.hypot(session.car.vx,session.car.vy);}
      }
      if(evolution?.evolvedTick!=null){
        const replacement=evolvedProjection(data.id,car,tick,progress[0],evolution);
        if(replacement){
          if(data.id==='C05')drag=Math.min(drag,.25); // evolved off-track *extra* loss (-75%), not road grip
          for(const [stat,bp,kind] of replacement){
            const index=STATS.indexOf(stat); totals[index]+=bp; if(negatives&&bp<0)negatives.push([data.id,index,bp]);
            if(evidence)noteFeedback(evidence,index,bp,kind,evolution.pulseUntil?{from:evolution.pulseFrom,until:evolution.pulseUntil}:progress[0],tick);
          }
          continue;
        }
      }
      for (const [i, effect] of data.effects.entries()) {
      const at = progress[i];
      let factor = 1;
      if (effect.kind === 'rule') continue;
      if (effect.kind === 'strict-restart') {
        c06At = at;
        if (!locked && c06Active(at,tick)) {
          c06Bp = at.windowBp ?? effect.engineAccel;
          totals[ENGINE_INDEX] += c06Bp;
          if(evidence)noteFeedback(evidence,ENGINE_INDEX,c06Bp,effect,at,tick,{durationTicks:at.until-at.from});
        }
        if (!locked) {
          motion ??= {};
          motion.c06 = { serviceBrake:0, priorContact:car.contact.active.length>0, priorPush:session.pushAhead };
        }
        continue;
      }
      if (effect.kind === 'trial') {
        const rank = needsTrialRank(effect.mechanic) ? rankOf(car.id) : null;
        const base = projectTrialEffect(effect,at,car,race,tick,rank);
        const current=evolution?.evolvedTick!=null&&evolvedTrialEffect?evolvedTrialEffect(data.id,base):base;
        if (current.stat) for (const [stat,bp] of Object.entries(current.stat)) {
          const index=STATS.indexOf(stat);
          totals[index] += bp; if(negatives&&bp<0)negatives.push([data.id,index,bp]);
          if(evidence){
            const kind=evolution?.evolvedTick!=null&&data.id==='R02'&&stat==='engineAccel'?{kind:'stat'}:effect;
            noteFeedback(evidence,index,bp,kind,at,tick);
          }
        }
        if (current.drag) drag = Math.min(drag,current.drag);
        if (effect.mechanic === 'chase') chaseTarget = current.target;
        if (!locked && needsTrialMotion(effect.mechanic)) {
          motion ??= {};
          if (effect.mechanic === 'power-bank') motion.serviceBrake = 0;
        }
        continue;
      }
      if (effect.kind === 'catalog30') {
        if(!locked){
          const rank=catalog30NeedsRank(effect.mechanic)?rankOf(car.id):null;
          if(effect.mechanic==='phoenix'||effect.mechanic==='turbine')motion??={};
          const current=projectCatalog30Effect(effect,at,car,race,tick,rank);
          (catalog30??=new Map()).set(at,current);
          if(current?.stats)for(const [stat,bp] of Object.entries(current.stats)){
            const index=STATS.indexOf(stat);
            totals[index]+=bp; if(negatives&&bp<0)negatives.push([data.id,index,bp]);
            if(evidence)noteFeedback(evidence,index,bp,effect,at,tick,current);
          }
        }
        continue;
      }
      if (effect.kind === 'conditional') {
        const position = effect.field === 'position' ? rankOf(car.id).index+1 : null;
        if (!condition(effect, session, position)) continue;
      }
      if (effect.kind === 'timed' && !(tick >= at.from && tick < at.until)) continue;
      if (effect.kind === 'growth') factor = at.steps;
      const index=STATS.indexOf(effect.stat), bp=factor*effect.bp;
      totals[index] += bp; if(negatives&&bp<0)negatives.push([data.id,index,bp]);
      if(evidence)noteFeedback(evidence,index,bp,effect,at,tick);
      }
    }
    const synergy=combo?.mask?race.synergyTrial.project(combo,race,car,tick,cards,totals,rankOf,negatives):null;
    if(synergy?.observeSprint||synergy?.observeBank)motion??={};
    // Book marginal card contributions after the common cap (before damage).
    // Keep this opt-in bench/HUD witness independent of local control ownership.
    if(catalog30&&race.legendaryTrial)for(const current of catalog30.values()){
      if(!current?.legendary)continue;
      const actual={vmax:0,engineAccel:0};
      for(const [k,v] of Object.entries(current.stats??{})){
        const total=totals[STATS.indexOf(k)],cap=AUGMENT_STAT_CAPS[k];
        actual[k]=bound(total,AUGMENT_STAT_FLOOR,cap)-bound(total-v,AUGMENT_STAT_FLOOR,cap);
      }
      current.actualBp=actual;
    }
    // Do not report a displaced portion of L04 as an independently working effect.
    if(feedback&&(synergy?.suppressL04||synergy?.relieveL04)){
      const f=feedback.find(f=>f.id==='L04');
      if(f){if(synergy.suppressL04){f.reactive.fill(0);f.timer=null;}else f.reactive[2]+=synergy.redzoneGripRelief??400;}
    }
    if(feedback&&synergy?.gamblingRelief)for(const [id,i,relief] of synergy.gamblingRelief){
      const f=feedback.find(x=>x.id===id);
      if(f)(f.reactive[i]<0?f.reactive:f.passive)[i]+=relief;
    }
    if (motion?.c06 && c06Bp && c06At.special.pending) {
      const prior = bound(totals[ENGINE_INDEX]-c06Bp,AUGMENT_STAT_FLOOR,AUGMENT_STAT_CAPS.engineAccel);
      motion.c06.counterfactualEngineAccel = session.params.engineAccel * (1 + prior / BP);
    }
    // session.params remains the non-augmented baseline (including existing tuning);
    // it is never assigned here, or handed to callers as writable augmented state.
    return { lap:session.lap, started:session.started, s:session.s, surface:session.surface,
      recoveries:session.recoveries, contacts:car.contact.count, hadContact:car.contact.active.length>0, ghost:!!car.ghost, spinning:car.spin.active,
      params:effectiveParams(session.params,totals,drag), motion, chaseTarget, catalog30, ...(synergy?{synergy}:{}),
      ...(feedback?{feedback,feedbackTotals:totals}:null) };
  });
  return { runtime, rows, locked, overtakeFrom: race.overtakes.log.length };
}

function observe(cards, event, tick) {
  if (!cards) return;
  for (const { data, progress, evolution } of cards) for (const [i, effect] of data.effects.entries()) {
    if (effect.trigger !== event) continue;
    const at = progress[i];
    if (effect.kind === 'timed') {
      if(data.id==='R01'&&evolution?.evolvedTick!=null){at.evolvedPass=true;setTimer(at,tick+1,300);}
      else setTimer(at, tick + 1, effect.durationTicks);
    }
    if (effect.kind === 'growth') at.steps = Math.min(effect.maxSteps, at.steps + 1);
  }
}

function finishAugmentCar(runtime, carId, evolution) {
  const cards = runtime.cars.get(carId);
  if (!cards) return;
  runtime.summary.set(carId, Object.freeze(cards.map(c => c.data.id)));
  if(evolution){
    runtime.evolutionSummary??=new Map();
    runtime.evolutionSummary.set(carId, Object.freeze(cards.filter(c=>c.evolution?.available)
      .map(c=>Object.freeze(evolutionView(c.evolution)))));
  }
  runtime.cars.delete(carId);
  runtime.draws.delete(carId);
}

// Move/resolveContacts have run; normal physical projection still exists before settleSession clears it.
export function captureAugmentMotion(race, step) {
  if (!step) return;
  for (const [i,row] of step.rows.entries()) {
    if (!row?.motion&&!row?.feedback) continue;
    const car=race.cars[i],s=car.session,p=s.pending;
    if (!p) continue;
    if(row.feedback)row.feedbackMoved=true;
    if(!row.motion)continue;
    Object.assign(row.motion,{
      moved:true, s:p.sMove, surface:Math.abs(p.p.lateral)<=p.p.halfWidth?'asphalt':'grass',
      touched:p.touched || car.contact.count!==row.contacts || car.contact.active.length>0, wall:s.wallContact===0,
    });
  }
}

// Only on committed ticks. Real checkpoint-qualified laps and confirmed passes feed the next tick.
export function settleAugmentStep(race, step) {
  if (!step) return;
  const { runtime, rows, overtakeFrom, locked } = step;
  const stage4=isStage4Race(race);
  const catalog30=isCatalog30Race(race);
  const passers = new Map();
  let received;
  let postRanks, postIndices;
  const settledRank=catalog30?id=>{
    if(!postRanks){
      postRanks=raceStandings(race);
      postIndices=new Map(postRanks.map((row,i)=>[row.id,i]));
    }
    return {rows:postRanks,index:postIndices.get(id)};
  }:null;
  if (runtime.cars.size) for (let i=overtakeFrom;i<race.overtakes.log.length;i++) {
    const pass=race.overtakes.log[i];
    if (!passers.has(pass.passerId)) passers.set(pass.passerId,[]);
    passers.get(pass.passerId).push(pass);
    if(catalog30){
      received??=new Map();
      if(!received.has(pass.passedId))received.set(pass.passedId,[]);
      received.get(pass.passedId).push(pass);
    }
  }
  for (const [i, car] of race.cars.entries()) {
    if (car.finished) {
      const row = rows[i];
      if (row?.motion?.c06) for (const {data,progress} of runtime.cars.get(car.id)??[]) {
        if (isRestart(data)) settleC06(progress[0],car,race,race.tick,row,{terminal:true});
      }
      // Finish is itself a checkpoint-qualified lap event. Archive a detached
      // result before deleting this car's mutable ledger; never alter its finishing tick.
      const evolution=isEvolutionRace(race);
      if(evolution&&row&&!locked)for(const card of runtime.cars.get(car.id)??[])
        settleEvolution(card.evolution,car,race,race.tick,row,passers.get(car.id),()=>settledRank(car.id).rows);
      if(row?.synergy)race.synergyTrial.settle(row.synergy,car,race,row,passers.get(car.id),runtime.cars.get(car.id),()=>settledRank(car.id));
      race.synergyTrial?.finish(car.id);
      finishAugmentCar(runtime, car.id, evolution);
      if(feedbackScope(race,car.id))publishFeedback(race,car.id,race.tick,null,null);
      continue;
    }
    const row = rows[i];
    if (!row) continue;
    const cards = runtime.cars.get(car.id), passes = passers.get(car.id);
    // Record whether this exact committed step used the current time window
    // BEFORE new receipts/trigger refreshes start a following window.
    if (stage4&&!locked) for (const {data,progress} of cards) for (const [k,effect] of data.effects.entries()) {
      if (!effect.durationTicks||effect.kind==='catalog30'||(data.id==='L04'&&row.synergy?.suppressL04)) continue;
      const at=progress[k];
      if (at.from>0&&race.tick>=at.from&&race.tick<at.until&&
          (effect.mechanic!=='launch'||row.lap===0)&&(effect.kind!=='strict-restart'||row.motion?.c06?.advanced)){
        at.activeTick=race.tick;
        if(isEvolutionRace(race))at.activeDurationTicks=at.evolvedPass?300:(at.windowTicks??effect.durationTicks);
        at.activeRemainingTicks=at.until-race.tick-1;
      }
    }
    if (car.session.lap > row.lap) observe(cards,'lap-complete',race.tick);
    if (passes) observe(cards,'overtake',race.tick);
    if (!locked) for (const {data,progress,evolution} of cards) for (const [k,effect] of data.effects.entries()) {
      if (effect.kind==='strict-restart') settleC06(progress[k],car,race,race.tick,row,{evolved:evolution?.evolvedTick!=null});
      if (effect.kind==='trial'&&!(data.id==='C05'&&evolution?.evolvedTick!=null)) {
        const at=progress[k], perfect=data.id==='L07'&&row.synergy?.st.perfect;
        const wasDirty=perfect&&at.special.dirty;
        commitTrialEffect(effect,at,car,race,race.tick,row,passes);
        if(perfect){
          // Continuous contact with the grass or wall is a single mistake.
          const hazard=row.surface==='grass'||row.motion?.surface==='grass'||car.session.surface==='grass'||!!row.motion?.wall;
          if(car.session.lap!==row.lap)perfect.protected=false;
          if(hazard&&!perfect.hazard&&!perfect.spent&&!wasDirty&&at.special.dirty){
            perfect.spent=true;perfect.episode=true;perfect.protected=true;
          }
          if(!hazard)perfect.episode=false;
          perfect.hazard=hazard;
          if(perfect.episode)at.special.dirty=false;
          if(at.special.dirty)perfect.protected=false;
        }
      }
      if (effect.kind==='catalog30') {
        const at=progress[k];
        commitCatalog30Effect(effect,at,car,race,race.tick,row,row.catalog30?.get(at),
          passes,received?.get(car.id),catalog30NeedsSettledRank(effect.mechanic)?()=>settledRank(car.id):null);
      }
    }
    if(!locked && isEvolutionRace(race))for(const card of cards){
      settleEvolution(card.evolution,car,race,race.tick,row,passes,()=>settledRank(car.id).rows);
      if(card.data.id==='C06'&&card.evolution?.evolvedTick===race.tick)evolveC06Window(card.progress[0],race.tick);
    }
    if(row.synergy)race.synergyTrial.settle(row.synergy,car,race,row,passes,cards,()=>settledRank(car.id));
    if(row.feedback&&row.feedbackMoved)publishFeedback(race,car.id,race.tick,row,cards,STATS,AUGMENT_STAT_FLOOR,AUGMENT_STAT_CAPS);
    else if(feedbackScope(race,car.id))publishFeedback(race,car.id,race.tick,null,null);
  }
  if (race.finishOrder.length === race.cars.length) endRaceAugments(race);
}

// 리타이어한 차의 장착 카드·진화·시너지를 완주한 차와 같은 결과 기록으로 남긴다. 새로 발동시키지 않는다.
export function retireAugments(race, carIds) {
  const runtime = races.get(race);
  if (runtime) for (const id of carIds) {
    for (const { data, progress } of runtime.cars.get(id) ?? []) if (isRestart(data)) cancelC06(progress[0]);
    race.synergyTrial?.finish(id);
    finishAugmentCar(runtime, id, isEvolutionRace(race));
    if (feedbackScope(race, id)) publishFeedback(race, id, race.tick, null, null);
  }
  endRaceAugments(race); // 8대가 모두 들어왔을 때와 같은 끝
}

// Terminal incomplete/abandoned runs get no fabricated standings; clear only working state.
export function endRaceAugments(race) {
  const runtime = runtimeOf(race);
  for (const cards of runtime.cars.values()) for (const {data,progress} of cards) {
    if (isRestart(data)) cancelC06(progress[0]);
  }
  runtime.cars.clear();
  runtime.draws.clear();
  runtime.ended = true;
  race.synergyTrial?.end();
  for(const car of race.cars)if(feedbackScope(race,car.id))publishFeedback(race,car.id,race.tick,null,null);
}

export function finishedAugmentIds(race, carId) {
  return races.get(race)?.summary.get(carId) ?? null;
}

// A detached read view, not a save/restore format or a live game control.
export function augmentationView(race, carId) {
  raceCar(race, carId);
  const runtime = races.get(race);
  const cards = runtime?.cars.get(carId) ?? [], stage4=isStage4Race(race);
  return {
    cards: cards.map(({ data, acquiredTick, progress, evolution }) => ({
      id: data.id, acquiredTick,
      ...(evolution?{evolution:evolutionView(evolution)}:{}),
      progress: progress.map((at,i) => {
        const upgraded=i===0&&evolvedWindow?.(evolution,race.tick);
        if(upgraded)return {...upgraded,steps:0};
        const {from,until,steps,special,activeTick,activeRemainingTicks}=at;
        const replaced=data.id==='L04'&&race.byId[carId].session.lap===race.laps-1&&race.synergyTrial?.cars.get(carId)?.entries.has('final-sprint');
        return {
        kind: data.effects[i].kind, startsAt: from, remainingTicks: replaced?0:stage4&&activeTick===race.tick
          ? activeRemainingTicks : Math.max(0, until - Math.max(from, race.tick + 1)), steps,
        ...(stage4&&data.effects[i].durationTicks?{durationTicks:activeTick===race.tick&&at.activeDurationTicks!==undefined?at.activeDurationTicks:(at.evolvedPass?300:(at.windowTicks??data.effects[i].durationTicks)),active:!replaced&&activeTick===race.tick,
          queued:!replaced&&from===race.tick+1&&until>from}:{}),
        ...(data.effects[i].mechanic==='power-bank' ? {chargeMps:special.chargeMps,armed:special.armed,...(race.synergyTrial?.cars.get(carId)?.entries.has('overcharge')?{requiredChargeMps:data.effects[i].chargeMps*.8}:{})} : {}),
        ...(data.effects[i].kind==='catalog30'?catalog30Progress(data.effects[i],at,race.tick):{}),
        };
      }),
    })),
    rules: cards.flatMap(c => c.data.effects.filter(e => e.kind === 'rule').map(e => ({ cardId: c.data.id, key: e.key, value: e.value }))),
    ...(isEvolutionRace(race)?{finishedEvolutions:(runtime?.evolutionSummary?.get(carId)??[]).map(e=>({...e}))}:{}),
    finishedIds: [...(runtime?.summary.get(carId) ?? [])],
  };
}
