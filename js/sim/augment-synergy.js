// PRD §5 / SYNERGIES.md: offline ingredient tracking only. Do not feed this into stats,
// RNG, offers or trigger processing. Recipes (not their effects) are proposal data.
import { savedFormat, formatOf, lapsField } from './race-format.js';
const lapsOf=state=>formatOf(state.laps).selectionLaps;
import { CATALOG30_AUGMENTS } from './augment-catalog.js';

const list = text => Object.freeze(text.split(' '));
const family = (id, label, members, blockedBy = null) =>
  Object.freeze({type:'family', id, label, members:list(members), blockedBy});
const recipe = (type, id, label, slots, blockedBy = null) =>
  Object.freeze({type, id, label, slots:Object.freeze(slots.split(' + ').map(list)), blockedBy});
const pair = (...args) => recipe('special', ...args);
const trio = (...args) => recipe('ultimate', ...args);

export const SYNERGY_RECIPES = Object.freeze([
  family('engine','엔진 · 고속 영역','C01 C08 R04 L01 L08 L13 L14'),
  family('acceleration','가속 · 로켓스타트','C02 C06 C07 C09 R21 L04 L09 L14'),
  family('braking','제동 · 에너지회수','C04 C12 C20 R06 R14 L05 L08 L18'),
  family('cornering','코너 · 레이싱라인','C03 C05 C16 C17 C19 R05 R13 R15 L07'),
  family('overtaking','추월 · 포식본능','C14 C15 R01 R02 R07 R15 R22 L02 L12'),
  family('defense','방어 · 난공불락','C03 C13 C17 C20 R06 R08 R18 R19'),
  family('tires','타이어 · 타이어마스터','C10 C11 R09 R10 R11 R12 L10 L11','tire-dependent'),
  family('gambling','도박 · 하이리스크','C18 R17 L01 L03 L04 L06 L09 L17'),
  family('growth','성장 · 대기만성','R03 R10 R13 R19 R20 R21 L05 L13 R23'),
  family('special-family','특수 · 예측불가','C18 R12 R17 R20 L03 L15 L16 L17'),
  pair('overcharge','과충전','C04 + L05'),
  pair('chain-pass','연쇄추월','L02 + R01'),
  pair('redzone','레드존','L04 + R05'),
  pair('unyielding','불굴','L12 + R02'),
  pair('pit-miracle','피트의기적','L11 + C11','retired-pit'),
  pair('perfect-machine','완벽한머신','R03 + L07'),
  pair('ultralight','극한경량화','C07 + L14'),
  pair('infernal-straight','지옥의직선','L01 + C08'),
  pair('overclock','오버클럭','C01 + L13'),
  pair('counterattack','반격','R08 + R01'),
  pair('craftsmanship','장인정신','R14 + R13'),
  pair('long-haul','장거리원정','C10 + R10','tire-dependent'),
  pair('beast-heart','야수의심장','L10 + R11','tire-dependent'),
  pair('final-contract','마지막계약','L06 + R17'),
  pair('comeback','역전의서막','R02 + R04'),
  trio('lightspeed','빛의속도','L01 + L13 + C01 C08'),
  trio('hunting-season','사냥의시간','L02 + R01 + R02 R07 R15'),
  trio('final-sprint','최후의질주','L06 + R04 + L04'),
  trio('corner-master','코너의지배자','L05 + C03 C16 C17 + C04 C12'),
  trio('iron-curtain','철의장막','R06 + C03 + L07','tire-dependent'),
  trio('fireworks','불꽃놀이','L10 + L11 + C11 C10','retired-pit'),
  trio('all-or-nothing','인생은한방','L15 + L06 + L09'),
  trio('reincarnation','윤회','L16 + L15 + R21'),
]);

const ID = id => typeof id==='string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(id);
const CARD = id => typeof id==='string' && /^[CRL]\d{2}$/.test(id);
const empty = Object.freeze([]);
const blankCars = carIds => Object.freeze(Object.fromEntries(carIds.map(id=>[id,empty])));

// Caller supplies IDs from the course-eligible catalog, not drawn offers. The default
// is conservative (29, no unapproved L05). This is not a replacement for offer validation.
export function createSynergyState({raceId, carIds, cardIds=Object.keys(CATALOG30_AUGMENTS).filter(id=>id!=='L05'), laps} = {}) {
  if (!savedFormat(laps) || !ID(raceId) || !Array.isArray(carIds) || !carIds.length || carIds.length>8
      || [...carIds].some(id=>!ID(id)) || new Set(carIds).size!==carIds.length
      || !Array.isArray(cardIds) || [...cardIds].some(id=>!CARD(id)) || new Set(cardIds).size!==cardIds.length) {
    throw new TypeError('Invalid synergy roster or catalog');
  }
  return Object.freeze({raceId, cardIds:Object.freeze([...cardIds]), cars:blankCars(carIds), ended:false, ...lapsField(savedFormat(laps).laps)});
}

const rejected = (state,error) => Object.freeze({state,ok:false,error});
const accepted = state => Object.freeze({state,ok:true});

export function recordSynergyReceipt(state, receipt) {
  if (state.ended) return rejected(state,'ended-race');
  if (!receipt || receipt.raceId!==state.raceId) return rejected(state,'wrong-race');
  const {carId, cardId, lap, offerId, source='direct'} = receipt;
  if (!Object.hasOwn(state.cars,carId)) return rejected(state,'unknown-car');
  if (source!=='direct' || receipt.active===false) return rejected(state,'not-direct-active');
  if (!state.cardIds.includes(cardId) || typeof offerId!=='string' || !offerId) return rejected(state,'invalid-card-or-offer');
  const prior=state.cars[carId], existing=prior.find(record=>record.offerId===offerId);
  if (existing) return existing.lap===lap && existing.cardId===cardId ? accepted(state) : rejected(state,'changed-receipt');
  if (prior.length>=lapsOf(state).length || lap!==lapsOf(state)[prior.length]
      || prior.some(record=>record.cardId===cardId)) return rejected(state,'invalid-acquisition-order');
  // Future evolution data attaches to the original ID, never a replacement card.
  const next=Object.freeze([...prior,Object.freeze({cardId,lap,offerId})]);
  return accepted(Object.freeze({...state,cars:Object.freeze({...state.cars,[carId]:next})}));
}

export function endSynergyRace(state) {
  return state.ended ? state : Object.freeze({...state,ended:true,cars:blankCars(Object.keys(state.cars))});
}

function ingredients(def, owned) {
  if (def.type==='family') {
    const members=owned.filter(id=>def.members.includes(id)).slice(0,3);
    return members.length===3 ? members : null;
  }
  const match = (slot, chosen) => {
    if (slot===def.slots.length) return chosen;
    for (const id of owned) if (def.slots[slot].includes(id) && !chosen.includes(id)) {
      const next=match(slot+1,[...chosen,id]);
      if (next) return next;
    }
    return null;
  };
  return match(0,[]);
}

function viewOf(state, carId, records) {
  // Iterating prefixes in acquisition order preserves an earlier family against a
  // later match. Simultaneous family completion uses the declared document order.
  const seen=new Set(), matches=[];
  const held=records.map(record=>record.cardId);
  for (let i=0;i<held.length;i++) for (const def of SYNERGY_RECIPES) {
    if (seen.has(def.id)) continue;
    const found=ingredients(def,held.slice(0,i+1));
    if (!found) continue;
    seen.add(def.id);
    matches.push(Object.freeze({id:def.id,type:def.type,label:def.label,completedLap:records[i].lap,
      ingredients:Object.freeze(found),blockedBy:def.blockedBy}));
  }
  const eligible = type => matches.filter(m=>m.type===type && !m.blockedBy);
  return Object.freeze({raceId:state.raceId,carId,mode:'ingredients-only',owned:Object.freeze(held),matches:Object.freeze(matches),
    familyCandidate:eligible('family')[0]?.id??null,
    specialCandidates:Object.freeze(eligible('special').map(m=>m.id)),ultimateCandidate:eligible('ultimate')[0]?.id??null});
}

// 시너지 규칙 2(제안): 계열은 2장이면 1단계, 3장이면 완성(2단계). 한 차에 하나만 고른다.
// 장수가 많은 계열이 먼저, 같으면 그 장수에 먼저 도달한 계열, 같은 카드로 동시에 도달하면 문서 순서.
// usable: 이 경기에서 실제 효과가 있는 계열만 후보로 둔다(제동·타이어처럼 효과가 없는 계열이 자리를 막지 않게).
// full: 완성에 필요한 장수. 규칙 3의 4랩 경기(카드 2장)만 2이고 나머지는 3이다.
export function familyTierView(records,usable=()=>true,full=3) {
  let best=null;
  for (const def of SYNERGY_RECIPES) {
    if (def.type!=='family'||def.blockedBy||!usable(def.id)) continue;
    const held=records.filter(r=>def.members.includes(r.cardId)),count=held.length;
    if (count<2) continue;
    const reached=records.indexOf(held[count-1]);
    if (best&&(best.count>count||best.count===count&&best.reached<=reached)) continue;
    best={def,held,count,reached};
  }
  if (!best) return null;
  const stage=best.count>=full?2:1,used=best.held.slice(0,stage===2?full:2);
  return Object.freeze({id:best.def.id,type:'family',label:best.def.label,stage,completedLap:used.at(-1).lap,
    ingredients:Object.freeze(used.map(r=>r.cardId)),blockedBy:null});
}

export function synergyView(state,carId) {
  return Object.hasOwn(state.cars,carId) ? viewOf(state,carId,state.cars[carId]) : null;
}

// Candidate MUST originate from the selector, which enforces lap/tier/course eligibility.
// Projection never records, consumes a draw/reroll, activates or grants anything.
export function previewSynergyChoice(state,carId,cardId) {
  if (state.ended || !Object.hasOwn(state.cars,carId) || !state.cardIds.includes(cardId)) return null;
  const prior=state.cars[carId], lap=lapsOf(state)[prior.length];
  if (lap===undefined || prior.some(record=>record.cardId===cardId)) return null;
  return viewOf(state,carId,[...prior,{cardId,lap}]);
}
