// Stage 3-4: trusted, race-local AI selection without a screen or a pause.
// Each vehicle uses the existing 3-2 offer transaction. Only the tie draw
// has a new stream; grid, driver RNG and the human's offers are untouched.
import { augmentationView, grantTrialAugment, isCatalog30Race, isStage4Race } from './augment.js';
import * as selectorApi from './augment-selection.js';
export const legendarySelectorReady=selectorApi.legendaryOfferVersion===1;
export const legendaryRetestSelectorReady=selectorApi.legendaryRetestOfferVersion===1;
import { trialCatalog } from './augment-catalog.js';
import { createTrialSelection, openTrialOffer, rerollTrialOffer, confirmTrialOffer } from './augment-selection.js';
import { createRng, nextFloat, streamSeed } from './rng.js';
import { formatOf, lapsField } from './race-format.js';
import { TEAMS } from './teams.js';
import { goTickOf } from './race.js';
import {emergencySelectionView,transactEmergency,shouldEmergency} from './repair-trade.js';
import {registerRepairBudget} from './repair-budget.js';
import { sharedStageLap } from './shared-stage.js';
const D_AT_GO=new Set(['L08','L09']);
const FIRST_EFFECT_UNKNOWN=new Set(['C06','C09','C12','C16','R07','R08','R19','R21','R22','L12','L13']);

const sessions = new WeakMap();
let lifecycle = 0;
// PRD's per-team preference is a proposal. No evolution, synergy, or
// numeric card balancing is implied by these trial preferences.
export const TRIAL_AI_TEAM_TAGS = Object.freeze({
  'team-a': '엔진', 'team-b': '추월', 'team-c': '제동', 'team-d': '가속',
  'team-e': '코너', 'team-f': '도박', 'team-g': '방어',
});

function matchScore(catalog,id, preferred, heldTags) {
  const tags = catalog[id].tags;
  return (tags.includes(preferred) ? 2 : 0) + (tags.some(tag => heldTags.has(tag)) ? 1 : 0);
}

function tie(rng, length) {
  if (length===1) return 0;
  const space = 2 ** 32, max = space - space % length;
  let word;
  do { word=nextFloat(rng)*space; } while (word>=max);
  return word % length;
}

function acquire(runtime, race, vehicle, lap, rank) {
  const { carId, preferred, choose, history } = vehicle;
  const context = {
    track: race.track,
    preStart: lap===1 && race.tick===0 && !!race.lights,
    initialOrder: runtime.initialOrder,
    order: race.cars.map(c=>c.id),
  };
  const request = { raceId: runtime.state.raceId, carId, lap, context };
  const {catalog}=runtime;
  const heldTags = new Set(runtime.state.cars[carId].owned.flatMap(id=>catalog[id].tags));
  const score = id=>matchScore(catalog,id,preferred,heldTags);
  // Never fill an official shortage with fake or mixed-tier candidates.
  const rejected = result=>{
    vehicle.failed=true;
    runtime.errors.push(Object.freeze({carId,lap,tick:race.tick,
      error:result.error,available:result.available??null,tier:result.tier??null}));
  };
  let selected=openTrialOffer(runtime.state,request);
  if(!selected.ok){rejected(selected);return;}
  let {state,offer}=selected;
  const initial = offer.candidates;
  let emergency=null;
  const v=emergencySelectionView(race,state,carId);
  if(shouldEmergency(v,{lap,totalLaps:race.laps,bestScore:Math.max(...initial.map(score))})){
    const transaction=transactEmergency(race,state,{...request,offerId:offer.id});
    if(transaction.ok){
      // Service is a complete transaction, independent of subsequent card
      // confirmation. A later rejected card grant cannot undo only its debit.
      runtime.state=state=transaction.state;
      emergency=transaction.receipt;
    }
  }
  let reroll=null;
  if(!initial.some(id=>score(id)>0)){
    // All three are equally least-preferred. Their random offer order is
    // already independent, so slot zero needs no extra policy draw here.
    const replacement = rerollTrialOffer(state,{...request,offerId:offer.id,index:0,expectedCardId:initial[0]});
    if(replacement.ok){state=replacement.state;offer=replacement.offer;reroll=replacement.replaced;}
  }
  const best = Math.max(...offer.candidates.map(score));
  const tied = offer.candidates.filter(id=>score(id)===best);
  const random = createRng(choose.state);
  const cardId = tied[tie(random,tied.length)];
  selected=confirmTrialOffer(state,{...request,offerId:offer.id,cardId});
  if(!selected.ok){rejected(selected);return;}
  // L03 only admits the original slot 8 owner (the player). All legal
  // opponent candidates grant through the same effect runtime as the human.
  if(!grantTrialAugment(race,carId,cardId)){rejected({error:'grant-rejected'});return;}
  runtime.state=selected.state;
  race.synergyTrial?.receipt(selected.receipt);
  choose.state=random.state;
  const effectTick=cardId==='R05'||cardId==='L04'
    ? augmentationView(race,carId).cards.find(c=>c.id===cardId).progress[0].startsAt
        : FIRST_EFFECT_UNKNOWN.has(cardId)?null
      : D_AT_GO.has(cardId)&&race.tick===0 ? goTickOf(race.lights)+1 : race.tick+1;
  const receipt=Object.freeze({...selected.receipt, tick:race.tick, effectTick,
    rank, preferred, initialCandidates:initial, candidates:offer.candidates, reroll,
    ...(emergency?{emergencyRepair:emergency,spentServiceRerolls:1}:{}),
    spentRerolls:selected.receipt.spentRerolls+(reroll?1:0)+(emergency?1:0)});
  history.push(receipt);
  runtime.receipts.push(receipt);
}

export function installOpponentAugments(race,{seed=race.seed,raceId='ai-race-'+(++lifecycle),preferences=TRIAL_AI_TEAM_TAGS,humans=null}={}) {
  if(sessions.has(race))return;
  if(race.tick!==0||!race.lights||race.cars.length!==8||race.cars.filter(c=>c.isPlayer).length!==1){
    throw new RangeError('Opponent augments require the initial 8-car lit grid');
  }
  // humans(온라인): 사람이 모는 차. 이때 AI 는 자기 랩이 아니라 함께 멈춘 단계에서 받는다(settleSharedOpponentStage).
  const person=c=>humans?humans.includes(c.id):c.isPlayer;
  const ids = race.cars.map(c=>c.id);
  const catalog30=isCatalog30Race(race), stage4=isStage4Race(race);
  const state = createTrialSelection({seed,raceId,...lapsField(race.laps),carIds:ids,legendaryTrial:race.legendaryTrial,legendaryOverrides:race.legendaryOverrides,...(catalog30?{catalog30:true}:{stage4})});
  const vehicles = [...race.cars].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(c=>!person(c)).map(c=>{
    const team=TEAMS.find(t=>t.carId===c.id);
    return {carId:c.id,preferred:team ? preferences[team.id]??null : null,
      choose:createRng(streamSeed(seed,'ai-augment-policy-v1:'+c.id)), history:[], failed:false,
      beforeLap:0,beforeTimes:0,beforeRecoveries:0};
  });
  const runtime={state,catalog:trialCatalog(stage4,catalog30,race.legendaryTrial,race.legendaryOverrides,race.laps),tierOrder:state.tierOrder,vehicles,initialOrder:Object.freeze(ids),receipts:[],errors:[],ended:false,shared:!!humans};
  sessions.set(race,runtime);
  for(const v of vehicles)race.synergyTrial?.register(v.carId,state.raceId);
  for(const v of vehicles)registerRepairBudget(race,v.carId,()=>runtime.state?.cars[v.carId]);
  for(const v of runtime.vehicles)acquire(runtime,race,v,1,race.byId[v.carId].slot);
}

// Record just the eligibility inputs of the committed active step. No offer
// changes are made here. Reused rows avoid copy/allocation on every tick.
export function captureOpponentAugmentStep(race) {
  const runtime = sessions.get(race);
  if(!runtime||runtime.ended)return null;
  for(const v of runtime.vehicles){
    const s=race.byId[v.carId].session;
    v.beforeLap=s.lap;v.beforeTimes=s.lapTimes.length;v.beforeRecoveries=s.recoveries;
  }
  return runtime;
}

// Called after official laps, overtakes, finishes and existing effects are
// settled; also runs inside the very same tick used by finish batching.
export function settleOpponentAugments(race, runtime, standings) {
  if(!runtime)return;
  if(race.finishOrder.length===race.cars.length){endOpponentAugments(race);return;}
  if(runtime.shared)return;
  const slots=formatOf(race.laps).selectionLaps;
  let ranks;
  for(const v of runtime.vehicles){
    if(v.failed||v.history.length===slots.length)continue;
    const entry=race.byId[v.carId],s=entry.session,lap=s.lap+1;
    if(entry.finished||!s.started||lap!==slots[v.history.length]||
       s.lap!==v.beforeLap+1||s.lapTimes.length!==v.beforeTimes+1||
       s.lapTimes.length!==s.lap||s.recoveries!==v.beforeRecoveries)continue;
    ranks??=Object.fromEntries(standings(race).map(x=>[x.id,x.position]));
    acquire(runtime,race,v,lap,ranks[v.carId]);
  }
}

// 함께 멈춘 단계에서 아직 달리는 AI 전부에게 같은 정책으로 한 장씩. 한 단계에 한 번만 지급된다.
export function settleSharedOpponentStage(race,standings){
  const runtime=sessions.get(race),lap=sharedStageLap(race);
  if(!runtime?.shared||runtime.ended||lap===null)return;
  const ranks=Object.fromEntries(standings(race).map(x=>[x.id,x.position]));
  for(const v of runtime.vehicles)
    if(!v.failed&&!race.byId[v.carId].finished&&formatOf(race.laps).selectionLaps[v.history.length]===lap)acquire(runtime,race,v,lap,ranks[v.carId]);
}

export function endOpponentAugments(race){
  const runtime=sessions.get(race);
  if(!runtime||runtime.ended)return;
  runtime.ended=true;
  runtime.state=null; // leave detached receipt audit, never live effects or offers
  for(const v of runtime.vehicles)v.choose=null;
}

export function opponentAugmentReport(race) {
  const rt=sessions.get(race);
  if(!rt)return null;
  return Object.freeze({tierOrder:rt.tierOrder,ended:rt.ended,
    receipts:Object.freeze([...rt.receipts]),errors:Object.freeze([...rt.errors]),
    cars:Object.freeze(Object.fromEntries(rt.vehicles.map(v=>[v.carId,Object.freeze({
      preference:v.preferred, history:Object.freeze([...v.history]),
      remainingRerolls:rt.state?.cars[v.carId].remainingRerolls??null,
    })]))),
  });
}
