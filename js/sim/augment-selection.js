// 3-2 pure trial offers and prospective receipts. Not imported by the actual race or UI.
import { trialCatalog, planGridContract } from './augment-catalog.js';
import * as catalogVersion from './augment-catalog.js';
import { isCatalog30Track, isStage4Harbor, powerZonesForTrack } from './track.js';
import { FULL_FORMAT, formatOf, savedFormat, lapsField } from './race-format.js';
import { createRng, nextFloat, streamSeed } from './rng.js';

const SCHEMA = 'agp-trial-selection-v1', U32 = 2 ** 32;
export const TRIAL_SELECTION_LAPS = FULL_FORMAT.selectionLaps;
export const TRIAL_REROLLS = FULL_FORMAT.rerolls;
const lapsOf=state=>formatOf(state.laps).selectionLaps;
export const TRIAL_RECOVERY_POLICIES = Object.freeze({poolOtherTiers:'pool-other-eligible-tiers'});
const CAR_IDS = Object.freeze(Array.from({length:8},(_,i)=>'car-'+i));
const TIERS = ['common','rare','legendary'];
const ID = value => typeof value==='string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(value);
const object = v => v!==null && typeof v==='object' && !Array.isArray(v);

// PRD 5p proposal, conditioned on not drawing AAAA (Stage 3 trial rule).
// 45%/55% = 9/20, 11/20; combine exact integer weights with a common
// 12 * 100 * 20^4 denominator. 12 is lcm of the equally likely K placements.
const LEGENDARY_COUNT = [15,45,30,8,2], POSITIONS = [1,4,6,4,1];
const weighted = [], stage4Weighted=[];
for (const a of TIERS) for (const b of TIERS) for (const c of TIERS) for (const d of TIERS) {
  const tiers=Object.freeze([a,b,c,d]);
  const k=tiers.filter(t=>t==='legendary').length, ordinary=tiers.filter(t=>t==='common').length;
  const weight=LEGENDARY_COUNT[k]*(12/POSITIONS[k])*20**k*9**ordinary*11**(4-k-ordinary);
  stage4Weighted.push(Object.freeze({tiers,weight}));
  if(!(a===b&&b===c&&c===d))weighted.push({tiers,weight});
}
const totalWeight = weighted.reduce((sum,e)=>sum+e.weight,0);
export const STAGE4_WEIGHTS=Object.freeze(stage4Weighted);
const stage4Total=stage4Weighted.reduce((s,e)=>s+e.weight,0);
export function stage4TierOrder(seed){
  if(!validSeed(seed))throw new RangeError('Invalid Stage 4 selection seed');
  let word=drawIndex(createRng(selectionSeed(seed,'tiers')),stage4Total);
  for(const {tiers,weight} of stage4Weighted){if(word<weight)return tiers;word-=weight;}
  throw new Error('Invalid Stage 4 tier order');
}
export const TRIAL_TIER_SEQUENCES = Object.freeze(weighted.map(e=>e.tiers));

function drawIndex(rng, length) {
  if (length===1) return 0; // no randomness is needed for a single possible index
  const limit=U32-U32%length;
  let word;
  do { word=nextFloat(rng)*U32; } while(word>=limit);
  return word%length;
}

const validSeed = v => Number.isSafeInteger(v)&&v>=0&&v<U32;
const selectionSeed = (seed,label) => streamSeed(streamSeed(seed,'card'),'trial-selection-v1:'+label);

export function trialTierOrder(seed) {
  if(!validSeed(seed)) throw new RangeError('Invalid trial selection seed');
  let word=drawIndex(createRng(selectionSeed(seed,'tiers')),totalWeight);
  for(const {tiers,weight} of weighted) {
    if(word<weight) return tiers;
    word-=weight;
  }
  throw new Error('Invalid weighted trial tier order');
}

// raceId identifies the selection lifecycle; only seed sets the deterministic draws.
export const legendaryOfferVersion=1;
export const legendaryRetestOfferVersion=1;
export function createTrialSelection({raceId,seed,carIds=CAR_IDS,stage4,catalog30,legendaryTrial=null,legendaryOverrides=null,laps}={}) {
  const format=savedFormat(laps);
  if(!format)throw new RangeError('Invalid race length');
  if(legendaryTrial!==null&&(!catalog30||!catalogVersion.isLegendaryTrial?.(legendaryTrial)))throw new TypeError('Invalid legendary experiment');
  const overrides=legendaryOverrides===null?null:catalogVersion.normalizeLegendaryOverrides?.(legendaryTrial,legendaryOverrides)??null;
  if(stage4!==undefined&&typeof stage4!=='boolean')throw new TypeError('Invalid Stage 4 selector option');
  if(catalog30!==undefined&&(typeof catalog30!=='boolean'||(catalog30&&stage4)))throw new TypeError('Invalid Catalog 30 selector option');
  if(!ID(raceId)) throw new TypeError('Invalid trial race ID');
  if(!validSeed(seed)) throw new RangeError('Invalid trial selection seed');
  if(!Array.isArray(carIds)||!carIds.length||carIds.length>8) throw new TypeError('Invalid trial car IDs');
  const ids=Array.from(carIds);
  if(ids.some(id=>!ID(id))||new Set(ids).size!==ids.length) throw new TypeError('Invalid trial car IDs');
  const cars=Object.freeze(Object.fromEntries(ids.map(id=>[id,Object.freeze({
    id, rngState:selectionSeed(seed,'car:'+id), remainingRerolls:format.rerolls,
    owned:Object.freeze([]), history:Object.freeze([]), offer:null,
  })])));
  return Object.freeze({schema:SCHEMA,raceId,seed,tierOrder:stage4||catalog30?stage4TierOrder(seed):trialTierOrder(seed),cars,...lapsField(format.laps),
    ...(legendaryTrial?{legendaryTrial}:{}),...(overrides?{legendaryOverrides:overrides}:{}),...(stage4?{stage4:true}:catalog30?{catalog30:true}:{})});
}

const reject = (state,error,extra={}) => Object.freeze({ok:false,state,error,...extra});
const success = (state,car,extra) => Object.freeze({
  ok:true,state:Object.freeze({...state,cars:Object.freeze({...state.cars,[car.id]:Object.freeze(car)})}),...extra,
});

function scopeError(state, req) {
  if(!object(state)||state.schema!==SCHEMA||!object(state.cars)) return 'invalid-state';
  if(!object(req)||!ID(req.raceId)||!ID(req.carId)||!lapsOf(state).includes(req.lap)) return 'invalid-request';
  if(req.raceId!==state.raceId) return 'wrong-race';
  if(!Object.hasOwn(state.cars,req.carId)) return 'unknown-car';
  return null;
}

function getOffer(state,req) {
  const bad=scopeError(state,req);
  if(bad) return {bad};
  if(typeof req.offerId!=='string'||!req.offerId) return {bad:'invalid-request'};
  const car=state.cars[req.carId], offer=car.offer;
  if(!offer||offer.lap!==req.lap||offer.id!==req.offerId) return {bad:'stale-offer'};
  return {car,offer};
}

const validGrid = (grid,cars) => Array.isArray(grid)&&grid.length===8
  && Array.from(grid).every(id=>typeof id==='string'&&Object.hasOwn(cars,id)) && new Set(grid).size===8;

function contextData(raw, state, lap) {
  if (raw!==undefined && !object(raw)) return null;
  if (raw && (Object.hasOwn(raw,'cornerZones')||Object.hasOwn(raw,'trackLength'))) return null;
  const {preStart=false,initialOrder,order,track}=raw??{};
  if (typeof preStart!=='boolean'||(lap!==1&&preStart)) return null;
  if ((initialOrder!==undefined||order!==undefined)&&(!validGrid(initialOrder,state.cars)||!validGrid(order,state.cars))) return null;
  if(state.stage4&&!isStage4Harbor(track))return null;
  if(state.catalog30&&!isCatalog30Track(track))return null;
  const zones=state.catalog30&&!isStage4Harbor(track)?null:powerZonesForTrack(track);
  return Object.freeze({preStart,...(state.catalog30?{track}:{}),
    initialOrder:initialOrder===undefined?null:Object.freeze([...initialOrder]),
    order:order===undefined?null:Object.freeze([...order]),
    cornerZones:zones});
}

function gridPlan(car,lap,context,card) {
  return planGridContract({initialOrder:context.initialOrder,order:context.order,carId:car.id,lap,
    preStart:context.preStart,remainingRerolls:car.remainingRerolls,card});
}

function eligible(id,car,lap,context) {
  if(id==='C02') return lap===1&&context.preStart;
  if(id==='L03') return gridPlan(car,lap,context)!==null;
  if(id==='L05') return context.cornerZones!==null;
  return true;
}

const catalog=state=>trialCatalog(state.stage4,state.catalog30,state.legendaryTrial,state.legendaryOverrides,state.laps);
function poolFor(state,car,tier,lap,context) {
  return Object.values(catalog(state))
    .filter(c=>c.tier===tier&&!car.owned.includes(c.id)&&eligible(c.id,car,lap,context))
    .map(c=>c.id);
}

// Actual eligibility for later picks, not predictions of the offer or its RNG.
// Internal only: do not add these pools or a future schedule to preview output.
export function futureTrialCandidatePools(state,carId,candidateId) {
  const car=state.cars[carId],offer=car?.offer;
  if(!offer?.candidates.includes(candidateId))return null;
  const after={...car,owned:[...car.owned,candidateId]};
  const context={...offer.context,preStart:false};
  return lapsOf(state).slice(car.history.length+1).map((lap,i)=>
    poolFor(state,after,state.tierOrder[car.history.length+1+i],lap,context));
}

function makeOffer(state,car,lap,tier,revision,context,candidates,discarded=[],recovery=null) {
  return Object.freeze({id:JSON.stringify([state.raceId,car.id,lap,revision]),lap,tier,revision,context,recovery,
    candidates:Object.freeze(candidates),discarded:Object.freeze(discarded)});
}

function prepareOffer(state,req) {
  const bad=scopeError(state,req);
  if(bad) return {bad};
  const car=state.cars[req.carId];
  if(car.offer) return {bad:'offer-already-open'};
  const index=car.history.length;
  if(index===lapsOf(state).length) return {bad:'selection-complete'};
  if(req.lap!==lapsOf(state)[index]) return {bad:'unexpected-lap'};
  const context=contextData(req.context,state,req.lap);
  if(!context) return {bad:'invalid-context'};
  const tier=state.tierOrder[index];
  return {car,context,tier,pool:poolFor(state,car,tier,req.lap,context)};
}

function takeCards(rng,pool,count) {
  const cards=[];
  for(let n=0;n<count;n++) cards.push(pool.splice(drawIndex(rng,pool.length),1)[0]);
  return cards;
}

export function openTrialOffer(state,req) {
  const {bad,car,context,tier,pool}=prepareOffer(state,req);
  if(bad) return reject(state,bad);
  if(pool.length<3) return reject(state,'initial-pool-shortage',{tier,available:pool.length,required:3,releaseGate:'failed'});
  const rng=createRng(car.rngState);
  const offer=makeOffer(state,car,req.lap,tier,0,context,takeCards(rng,pool,3));
  return success(state,{...car,offer,rngState:rng.state},{offer});
}

// A separate prospective progress-recovery call, never an automatic retry.
// The tier fallback ordering is an explicit trial policy, not a gameplay default.
export function restoreTrialOffer(state,req) {
  const {bad,car,context,tier,pool}=prepareOffer(state,req);
  if(bad) return reject(state,bad);
  if(req.policy!==TRIAL_RECOVERY_POLICIES.poolOtherTiers) return reject(state,'recovery-policy-required');
  if(pool.length>=3) return reject(state,'recovery-not-needed');
  const other=TIERS.filter(t=>t!==tier).flatMap(t=>poolFor(state,car,t,req.lap,context));
  const recovery=Object.freeze({policy:req.policy,scheduledAvailable:pool.length,totalEligible:pool.length+other.length,
    required:3,releaseGate:'failed'});
  if(recovery.totalEligible===0) return reject(state,'recovery-pool-empty',{tier,recovery});
  const rng=createRng(car.rngState);
  const native=takeCards(rng,pool,pool.length);
  const candidates=[...native,...takeCards(rng,other,Math.min(3-native.length,other.length))];
  const offer=makeOffer(state,car,req.lap,tier,0,context,candidates,[],recovery);
  return success(state,{...car,offer,rngState:rng.state},{offer});
}

function replacementPool(state,car,offer,index) {
  const tier=catalog(state)[offer.candidates[index]].tier;
  // The approved canonical context is immutable; rerolls use the saved offer context.
  return poolFor(state,car,tier,offer.lap,offer.context)
    .filter(id=>!offer.candidates.includes(id)&&!offer.discarded.includes(id));
}

export function rerollTrialOffer(state,req) {
  const {bad,car,offer}=getOffer(state,req);
  if(bad) return reject(state,bad);
  if(!Number.isInteger(req.index)||req.index<0||req.index>=offer.candidates.length||typeof req.expectedCardId!=='string') {
    return reject(state,'invalid-request');
  }
  if(offer.candidates[req.index]!==req.expectedCardId) return reject(state,'stale-candidate');
  if(!car.remainingRerolls) return reject(state,'reroll-budget-exhausted');
  const pool=replacementPool(state,car,offer,req.index);
  if(!pool.length) return reject(state,'reroll-pool-exhausted',{available:0});
  const rng=createRng(car.rngState), candidates=[...offer.candidates];
  const old=candidates[req.index], choice=pool[drawIndex(rng,pool.length)];
  candidates[req.index]=choice;
  const next=makeOffer(state,car,offer.lap,offer.tier,offer.revision+1,offer.context,
    candidates,[...offer.discarded,old],offer.recovery);
  return success(state,{...car,offer:next,remainingRerolls:car.remainingRerolls-1,rngState:rng.state},
    {offer:next,replaced:Object.freeze({index:req.index,from:old,to:choice})});
}

// Stage a service debit, not a replacement: keep the offer (including discarded
// slots, revision, tier and candidate RNG) identical. Callers publish this state
// only when the corresponding physical repair committed in the same JS turn.
export function reserveServiceReroll(state,req,service) {
  const {bad,car,offer}=getOffer(state,req);
  if(bad)return reject(state,bad);
  if(offer.lap===1)return reject(state,'repair-lap');
  const laps=car.emergencyLaps??[];
  if(laps.includes(offer.lap))return reject(state,'repair-stage-used');
  if(laps.length>=2)return reject(state,'repair-limit');
  if(!car.remainingRerolls)return reject(state,'reroll-budget-exhausted');
  if(!object(service)||!Number.isSafeInteger(service.tick)||service.tick<0||
     typeof service.part!=='string'||!Number.isFinite(service.before)||!Number.isFinite(service.after)||
     service.before>100||service.before<=service.after||service.after<0)return reject(state,'invalid-service');
  const receipt=Object.freeze({kind:'emergency',raceId:state.raceId,carId:car.id,lap:offer.lap,
    offerId:offer.id,tick:service.tick,part:service.part,before:service.before,after:service.after,
    remainingRerollsBefore:car.remainingRerolls,remainingRerollsAfter:car.remainingRerolls-1});
  return success(state,{...car,emergencyLaps:Object.freeze([...laps,offer.lap]),
    serviceReceipts:Object.freeze([...(car.serviceReceipts??[]),receipt]),
    remainingRerolls:receipt.remainingRerollsAfter},{offer,receipt});
}

// The selected ID and optional grid plan are an immutable prospective receipt.
// Only this isolated selection record changes, never physical cars or race state.
export function confirmTrialOffer(state,req) {
  const {bad,car,offer}=getOffer(state,req);
  if(bad) return reject(state,bad);
  if(typeof req.cardId!=='string') return reject(state,'invalid-request');
  if(!offer.candidates.includes(req.cardId)||car.owned.includes(req.cardId)) return reject(state,'unavailable-card');
  if (['C02','L03','L05'].includes(req.cardId)&&req.context===undefined) return reject(state,'fresh-context-required');
  const context=req.context===undefined?offer.context:contextData(req.context,state,offer.lap);
  if(!context) return reject(state,'invalid-context');
  if(state.catalog30&&context.track!==offer.context.track)return reject(state,'course-changed');
  if(!eligible(req.cardId,car,offer.lap,context)) return reject(state,'card-no-longer-eligible');
  if(req.cardId==='L03'&&context.initialOrder.some((id,i)=>id!==offer.context.initialOrder?.[i])) {
    return reject(state,'initial-grid-changed');
  }
  if(req.cardId==='L05'&&context.cornerZones!==offer.context.cornerZones) return reject(state,'power-zones-changed');
  const plan=req.cardId==='L03'?gridPlan(car,offer.lap,context,catalog(state).L03):null;
  const remainingRerolls=plan?plan.remainingRerolls:car.remainingRerolls;
  const receipt=Object.freeze({
    raceId:state.raceId,carId:car.id,lap:offer.lap,tier:catalog(state)[req.cardId].tier,scheduledTier:offer.tier,
    offerId:offer.id,cardId:req.cardId,recovery:offer.recovery,
    spentRerolls:car.remainingRerolls-remainingRerolls,remainingRerolls,gridPlan:plan,
    cornerZones:req.cardId==='L05'?context.cornerZones:null,
  });
  return success(state,{...car,remainingRerolls,offer:null,owned:Object.freeze([...car.owned,req.cardId]),
    history:Object.freeze([...car.history,receipt])},{receipt});
}

// No clock/driver/UI here. The current own presentation is safe to reuse without consuming a draw.
export function trialSelectionView(state,carId) {
  if(!object(state)||state.schema!==SCHEMA||!Object.hasOwn(state.cars,carId)) return null;
  const car=state.cars[carId],o=car.offer;
  return Object.freeze({raceId:state.raceId,carId,tierOrder:state.tierOrder,...(state.legendaryTrial?{legendaryTrial:state.legendaryTrial}:{}),...(state.legendaryOverrides?{legendaryOverrides:state.legendaryOverrides}:{}),...(state.catalog30?{catalog30:true}:{}),
    nextLap:lapsOf(state)[car.history.length]??null,owned:car.owned,remainingRerolls:car.remainingRerolls,
    offer:o?Object.freeze({id:o.id,tier:o.tier,lap:o.lap,revision:o.revision,candidates:o.candidates,recovery:o.recovery,
      rerollLocks:Object.freeze(o.candidates.map((_,i)=>!car.remainingRerolls?'reroll-budget-exhausted':
        replacementPool(state,car,o,i).length?null:'reroll-pool-exhausted'))}):null});
}
