// Developer-only, pure structural assessment from PRD v1.9. It never registers
// an augment, draws a game RNG, grants a card, or changes any selector/route.
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TRIAL_AUGMENTS, planGridContract } from '../js/sim/augment-catalog.js';
import { TRIAL_REROLLS, TRIAL_SELECTION_LAPS, TRIAL_TIER_SEQUENCES } from '../js/sim/augment-selection.js';
import { buildTrack, powerZonesForTrack } from '../js/sim/track.js';

const TIERS = Object.freeze({ C:'common', R:'rare', L:'legendary' });
const ABBR = Object.fromEntries(Object.entries(TIERS).map(([short, long]) => [long, short]));
const LEGEND_PCT = [15, 45, 30, 8, 2]; // PRD §5; original full 20-card distribution.
const POSITION_COUNTS = [1, 4, 6, 4, 1];
const CARD_SLOTS = 3;
const INITIAL_ORDER = Object.freeze(['car-1','car-2','car-3','car-4','car-5','car-6','car-7','car-0']);
const ROLES = Object.freeze([
  Object.freeze({ id:'car-0', label:'player-original-slot8', count:1 }),
  Object.freeze({ id:'car-1', label:'rival-original-slots1-7', count:7 }),
]);
export const FULL_TIER_WEIGHT_DENOMINATOR = 12 * 100 * 20 ** 4;
const CURRENT_CARD_LIST = Object.freeze(Object.values(TRIAL_AUGMENTS).map(({ id, tier }) => Object.freeze({ id, tier })));
const LIVE_ORDERS = Object.freeze(TRIAL_TIER_SEQUENCES.map(order => order.map(tier => ABBR[tier]).join('')));
export const STAGE4_CATALOG_PROPOSALS = Object.freeze([
  Object.freeze({ id:'C06', tier:'common' }),
  Object.freeze({ id:'R05', tier:'rare' }),
  Object.freeze({ id:'L04', tier:'legendary' }),
]); // No effects, grant function, or real candidate list.

const readJSON = name => JSON.parse(readFileSync(new URL('../data/'+name+'.json', import.meta.url), 'utf8'));
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const ratio = (numerator, denominator) => ({ numerator, denominator, percent:100*numerator/denominator });
const short = ({ id, tier }) => id+':'+tier;
const sorted = rows => [...rows].sort(byId);
const sameSet = (a, b) => a.length===b.length && a.every(id=>b.includes(id));

export function fullGradeWeights() {
  const rows=[];
  for (const a of Object.keys(TIERS)) for (const b of Object.keys(TIERS))
    for (const c of Object.keys(TIERS)) for (const d of Object.keys(TIERS)) {
      const code=a+b+c+d;
      const legends=[...code].filter(char=>char==='L').length;
      const common=[...code].filter(char=>char==='C').length;
      rows.push(Object.freeze({ code, legends, weight:LEGEND_PCT[legends]*(12/POSITION_COUNTS[legends])
        * 20**legends * 9**common * 11**(4-legends-common) }));
    }
  return Object.freeze(rows);
}

export function projectedCatalog(additions=[]) {
  if (!Array.isArray(additions) || new Set(additions).size!==additions.length ||
      additions.some(id=>!STAGE4_CATALOG_PROPOSALS.some(card=>card.id===id))) {
    throw new RangeError('Unknown or duplicate offline Stage 4 proposal');
  }
  if (additions.some(id=>Object.hasOwn(TRIAL_AUGMENTS,id))) {
    throw new Error('Stage 4 proposal is already live; update readiness rules explicitly');
  }
  return Object.freeze(sorted(CURRENT_CARD_LIST.concat(STAGE4_CATALOG_PROPOSALS.filter(card=>additions.includes(card.id)))));
}

// Under one-slot replacement and retention of same-offer discards, neither
// successful picks nor closed UI can recycle an already shown ID.  The result
// is the set of feasible successful spends, NOT a recommended reroll strategy.
export function authorizedSpends(poolCount, budget) {
  if (!Number.isSafeInteger(poolCount) || poolCount<0 || !Number.isSafeInteger(budget) || budget<0 || budget>TRIAL_REROLLS) {
    throw new RangeError('Invalid candidate count or per-vehicle budget');
  }
  if (poolCount<CARD_SLOTS) return [];
  return Array.from({length:Math.min(budget,poolCount-CARD_SLOTS)+1},(_,spent)=>spent);
}

function eligibleCard(card, state, lap, role, hasZones) {
  if (state.owned.includes(card.id)) return false;
  if (card.id==='C02') return lap===1;
  if (card.id==='L05') return hasZones;
  if (card.id==='L03') return planGridContract({initialOrder:INITIAL_ORDER,order:INITIAL_ORDER,carId:role.id,lap,
    preStart:lap===1,remainingRerolls:state.budget})!==null;
  return true;
}

const stateKey = (owned,budget) => owned.join('/')+':'+budget;
const publicEdge = (state,lap,pool) => ({ lap, selected:[...state.path], available:pool.map(card=>card.id), budget:state.budget });

// Visit every reachable (owned set, budget) prefix. Permutations of earlier
// offers with the same resulting state are intentionally coalesced. In these
// static eligibility rules a selected ID can be retained in an initial offer
// for any feasible spend: start with it plus two others, then never replace it.
// Exhaustively tested against explicit 3-card/discard histories in small pools.
function simulateOrder(cards, code, role, hasZones) {
  let states=new Map([[stateKey([],TRIAL_REROLLS),{ owned:[], path:[], budget:TRIAL_REROLLS }]]);
  let firstShortage=null, firstRerollLock=null, firstBudgetEmpty=null, canFinish=false;
  const slots=[];
  for (const [index,lap] of TRIAL_SELECTION_LAPS.entries()) {
    const finalSlot=index===TRIAL_SELECTION_LAPS.length-1;
    const group=cards.filter(card=>card.tier===TIERS[code[index]]);
    const stats={ lap, tier:code[index], prefixes:states.size, shortage:0,
      existingOfferWithoutReplacement:0, existingOfferWithoutBudget:0, canRerollFour:0, minimumEligible:null };
    const next=new Map();
    for (const state of states.values()) {
      const pool=group.filter(card=>eligibleCard(card,state,lap,role,hasZones));
      const n=pool.length;
      stats.minimumEligible=stats.minimumEligible===null?n:Math.min(n,stats.minimumEligible);
      if (n<CARD_SLOTS) {
        stats.shortage++;
        firstShortage??=publicEdge(state,lap,pool);
        continue; // no recovery, mixed tiers, hidden padding, or presumed grants
      }
      if (state.budget===0) {
        stats.existingOfferWithoutBudget++;
        firstBudgetEmpty??=publicEdge(state,lap,pool);
      } else if (n===CARD_SLOTS) {
        stats.existingOfferWithoutReplacement++;
        firstRerollLock??=publicEdge(state,lap,pool);
      }
      const spends=authorizedSpends(n,state.budget);
      if (spends.includes(TRIAL_REROLLS)) stats.canRerollFour++;
      // Terminal owned sets cannot affect a subsequent offer; the structural
      // gate only needs a witnessed legal completion, not arbitrary permutations.
      if (finalSlot) { canFinish=true; continue; }
      for (const spend of spends) for (const card of pool) {
        const owned=[...state.owned,card.id].sort();
        const budget=card.id==='L03'?0:state.budget-spend;
        const key=stateKey(owned,budget);
        if (!next.has(key)) next.set(key,{owned,budget,path:[...state.path,{id:card.id,spent:spend,budget}]});
      }
    }
    slots.push(stats);
    states=next;
  }
  return { role:role.label, vehicles:role.count, entirelyBlocked:!canFinish, canFinish,
    firstShortage,firstRerollLock,firstBudgetEmpty,slots };
}

export function auditProjectedOffers(track,{ additions=[], gradeSet='projected-81' }={}) {
  if (!['live-78','projected-81'].includes(gradeSet)) throw new RangeError('Unknown grade set');
  if (gradeSet==='live-78' && additions.length) throw new Error('No draft cards in the live-78 control');
  const hasZones=powerZonesForTrack(track)!==null;
  const cards=projectedCatalog(additions);
  const weights=fullGradeWeights().filter(row=>gradeSet==='projected-81'||LIVE_ORDERS.includes(row.code));
  const outcomes=weights.map(row=>{
    const roles=ROLES.map(role=>simulateOrder(cards,row.code,role,hasZones));
    const failure=roles.some(role=>role.firstShortage);
    const guaranteed=roles.some(role=>role.entirelyBlocked);
    return {...row, failure, guaranteed, roles};
  });
  const mass=weights.reduce((total,{weight})=>total+weight,0);
  const possible=outcomes.filter(row=>row.failure);
  const guaranteed=outcomes.filter(row=>row.guaranteed);
  const pooled=outcomes.flatMap(row=>row.roles.flatMap(role=>role.slots.map(slot=>({slot,vehicles:role.vehicles}))));
  const subtotal=name=>pooled.reduce((sum,{slot,vehicles})=>sum+slot[name]*vehicles,0);
  return {
    gradeSet, additions:[...additions].sort(), hasPowerZones:hasZones,
    catalog:cards.map(short),
    nominalRaceSlots:weights.length*INITIAL_ORDER.length*TRIAL_SELECTION_LAPS.length,
    passingOrders:weights.length-possible.length, orders:weights.length,
    possibleShortage:possible.map(row=>row.code), guaranteedShortage:guaranteed.map(row=>row.code),
    possibleShortageOrderMass:ratio(possible.reduce((sum,row)=>sum+row.weight,0),mass),
    guaranteedShortageOrderMass:ratio(guaranteed.reduce((sum,row)=>sum+row.weight,0),mass),
    vehicleWeightedPrefixes:subtotal('prefixes'), shortagePrefixes:subtotal('shortage'),
    offerButNoReplacementPrefixes:subtotal('existingOfferWithoutReplacement'),
    offerButNoBudgetPrefixes:subtotal('existingOfferWithoutBudget'),
    canSpendAllFourPrefixes:subtotal('canRerollFour'),
    ordersWithPoolExhaustion:outcomes.filter(row=>row.roles.some(role=>role.firstRerollLock)).map(row=>row.code),
    witnesses:outcomes.filter(row=>row.failure||row.roles.some(role=>role.firstRerollLock))
      .map(row=>({code:row.code,roles:row.roles
        .filter(role=>role.firstShortage||role.firstRerollLock)
        .map(({role,vehicles,entirelyBlocked,firstShortage,firstRerollLock})=>
          ({role,vehicles,entirelyBlocked,firstShortage,firstRerollLock}))})),
    outcomes,
  };
}

export function readCanonicalCourses() {
  const own=readJSON('tracks'), practice=readJSON('ag07-courses');
  const entries=Object.entries(own.tracks).concat(Object.entries(practice.tracks));
  if (new Set(entries.map(([id])=>id)).size!==entries.length) throw new Error('Duplicate course ID');
  return entries.map(([id,definition])=>({id,track:buildTrack(definition),mode:id==='harbor-ring'?'augmented-race':'practice-only'}));
}

function condensed(result) {
  const { outcomes:_, witnesses:__, ...summary }=result;
  return summary;
}
function allSubsets(ids) {
  return Array.from({length:2**ids.length},(_,mask)=>ids.filter((_,i)=>mask&(1<<i)));
}

export function runReadinessAudit({ detail=false }={}) {
  const courses=readCanonicalCourses();
  const harbor=courses.find(course=>course.id==='harbor-ring');
  const representativeNoZones=courses.find(course=>course.mode==='practice-only'&&powerZonesForTrack(course.track)===null);
  if (!harbor||!representativeNoZones||!powerZonesForTrack(harbor.track)) throw new Error('Official reference course context changed');
  if (CURRENT_CARD_LIST.length!==17 || LIVE_ORDERS.length!==78 || new Set(LIVE_ORDERS).size!==78) {
    throw new Error('Current selector scope changed: explicitly update this readiness forecast.');
  }
  const proposalIDs=STAGE4_CATALOG_PROPOSALS.map(card=>card.id);
  const unapproved=proposalIDs.filter(id=>!Object.hasOwn(TRIAL_AUGMENTS,id));
  if (!sameSet(proposalIDs,unapproved)) throw new Error('Catalog changed: update the readiness forecast and release evidence before use');
  const current=auditProjectedOffers(harbor.track,{gradeSet:'live-78'});
  const currentNoZones=auditProjectedOffers(representativeNoZones.track,{gradeSet:'live-78'});
  const projected=auditProjectedOffers(harbor.track,{additions:proposalIDs});
  const projectedNoZones=auditProjectedOffers(representativeNoZones.track,{additions:proposalIDs});
  const rows=allSubsets(proposalIDs).map(additions=>({
    additions,
    harbor:condensed(additions.length===proposalIDs.length?projected:auditProjectedOffers(harbor.track,{additions})),
    noApprovedZones:condensed(additions.length===proposalIDs.length?projectedNoZones:
      auditProjectedOffers(representativeNoZones.track,{additions})),
  }));
  const fullWeights=fullGradeWeights();
  const group=k=>fullWeights.filter(row=>row.legends===k);
  return {
    schema:'agp-stage4-readiness-v1', reviewMode:'structural-only', releaseGate:'not-ready',
    pathCoverage:{activeSelection:'read-only analysis; no runtime Stage 4 entrance'},
    stage3: { harbor:condensed(current), noApprovedZones:condensed(currentNoZones) },
    stage4: { harbor:condensed(projected), noApprovedZones:condensed(projectedNoZones), variants:rows },
    courses:courses.map(({id,mode,track})=>({id,mode,approvedL05Zones:powerZonesForTrack(track)?.length??0,
      modeledFullCardPopulation:(powerZonesForTrack(track)?projected:projectedNoZones).passingOrders,
      modeledOrders:projected.orders})),
    gradeDistribution:{denominator:FULL_TIER_WEIGHT_DENOMINATOR,orders:fullWeights.length,
      groups:LEGEND_PCT.map((_,legendCount)=>({legendCount,orderCount:group(legendCount).length,
        probability:ratio(group(legendCount).reduce((sum,row)=>sum+row.weight,0),FULL_TIER_WEIGHT_DENOMINATOR)})),
      allSame:fullWeights.filter(row=>new Set(row.code).size===1)
        .map(row=>({code:row.code,...ratio(row.weight,FULL_TIER_WEIGHT_DENOMINATOR)}))},
    candidateReadiness:unapproved.map(id=>({id,live:false,
      hasExistingHUDIcon:existsSync(new URL('../art/ag06/icons/augment-'+id.toLowerCase()+'.svg',import.meta.url))})),
    blockers:[
      {id:'live-20-card-integration',scope:'Harbor',state:'not-implemented-or-approved'},
      {id:'legal-81-order-end-to-end-selector',scope:'Harbor',state:'projection-only'},
      {id:'lap-trigger-and-evolution-runtime',scope:'Harbor',state:'experiments-only'},
      {id:'l02-traffic-and-repasses',scope:'Harbor-balance',state:'unresolved'},
      {id:'course-qualified-l05',scope:'future-practice-promotion',state:'not-approved'},
      {id:'actual-target-device-and-human-play',scope:'release',state:'not-verified'},
    ],
    ...(detail?{detailed:{current, currentNoZones, projected, projectedNoZones}}:{}),
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const args=process.argv.slice(2);
  if (args.length>1 || (args.length===1 && !['--detail','--require-ready'].includes(args[0]))) {
    console.error('Usage: node tools/check-stage4-readiness.mjs [--detail|--require-ready]');
    process.exitCode=2;
  } else {
    const report=runReadinessAudit({detail:args.includes('--detail')});
    console.log(JSON.stringify(report,null,2));
    if (args.includes('--require-ready') && report.releaseGate!=='ready') process.exitCode=1;
  }
}
