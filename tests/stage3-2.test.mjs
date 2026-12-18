import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, powerZonesForTrack } from '../js/sim/track.js';
import { createRace } from '../js/sim/race.js';
import { createSeasonGrid } from '../js/sim/season-grid.js';
import { drawAugmentIndex, augmentationView } from '../js/sim/augment.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { auditTrialOffers } from '../tools/check-trial-offers.mjs';
import {
  TRIAL_SELECTION_LAPS, TRIAL_TIER_SEQUENCES, TRIAL_RECOVERY_POLICIES, TRIAL_REROLLS,
  trialTierOrder, createTrialSelection, openTrialOffer, restoreTrialOffer, rerollTrialOffer, confirmTrialOffer, trialSelectionView,
} from '../js/sim/augment-selection.js';

const codes={common:'C',rare:'R',legendary:'L'};
const code=tiers=>tiers.map(t=>codes[t]).join('');
const all=['car-1','car-2','car-3','car-4','car-5','car-6','car-7','car-0'];
const first='car-1';
const opened=(s,lap=1,carId=first,context)=>openTrialOffer(s,{raceId:s.raceId,carId,lap,context});
const request=(s,o,patch={})=>({raceId:s.raceId,carId:first,lap:o.lap,offerId:o.id,...patch});
const roll=(s,o,index=0,patch={})=>rerollTrialOffer(s,request(s,o,{index,expectedCardId:o.candidates[index],...patch}));
const pick=(s,o,cardId=o.candidates[0],patch={})=>confirmTrialOffer(s,request(s,o,{cardId,...patch}));
const init=(seed,patch={})=>createTrialSelection({raceId:'race-a',seed,...patch});
const requireOK=x=>{assert.equal(x.ok,true,x.error);return x;};
const fail=(s,x,error)=>{
  assert.equal(x.ok,false);assert.equal(x.error,error);assert.strictEqual(x.state,s);
};
function seek(check) {
  for(let seed=0;seed<20_000;seed++) if(check(seed)) return seed;
  assert.fail('fixture seed not found deterministically');
}
const seedFor=text=>seek(seed=>code(trialTierOrder(seed))===text);
function close(s,lap) {
  const x=requireOK(opened(s,lap));
  return requireOK(pick(x.state,x.offer)).state;
}

test('3-2 trial schedule exactly 78; full 20-card regime is not used; weighted proposal retained',()=>{
  assert.deepEqual(TRIAL_SELECTION_LAPS,[1,3,5,7]);
  const seq=TRIAL_TIER_SEQUENCES.map(code), unique=new Set(seq);
  assert.equal(unique.size,78);
  for(const v of ['CCCC','RRRR','LLLL']) assert.equal(unique.has(v),false);
  const map=[...Array(5)].map((_,k)=>seq.filter(s=>[...s].filter(x=>x==='L').length===k).length);
  assert.deepEqual(map,[14,32,24,8,0]);
  assert.ok(Object.isFrozen(TRIAL_TIER_SEQUENCES)&&TRIAL_TIER_SEQUENCES.every(Object.isFrozen));
  const counts=[0,0,0,0], observed=new Set();
  for(let i=0;i<50_000;i++){
    const k=code(trialTierOrder(i));observed.add(k);
    counts[[...k].filter(x=>x==='L').length]++;
  }
  assert.equal(observed.size,78);
  // Conditional PRD proposal: K=0 loses CCC C / RRR R, K=4 is excluded.
  const n=.15*(1-.45**4-.55**4)+.45+.30+.08;
  for(const [i,p] of [.15*(1-.45**4-.55**4),.45,.30,.08].entries()){
    assert.ok(Math.abs(counts[i]/50_000-p/n)<.025,JSON.stringify(counts));
  }
  assert.notEqual(Math.round(counts[1]/50_000*100),Math.round(32/78*100));
  assert.deepEqual(trialTierOrder(0),trialTierOrder(0));
  assert.throws(()=>trialTierOrder(-1),RangeError);
});

test('3-2 immutable offers, per-car order and exact ordinary confirm; failed calls have no second draw',()=>{
  const race=init(seedFor('CRLC'));
  const x=requireOK(opened(race)), again=requireOK(opened(race));
  assert.deepEqual(x,again);
  assert.equal(new Set(x.offer.candidates).size,3);
  assert.ok(x.offer.candidates.every(id=>TRIAL_AUGMENTS[id].tier==='common'));
  assert.ok(!x.offer.candidates.includes('C02'));
  assert.equal(race.cars[first].remainingRerolls,TRIAL_REROLLS);
  assert.strictEqual(race.cars['car-2'],x.state.cars['car-2']);
  assert.ok(Object.isFrozen(x.offer)&&Object.isFrozen(x.offer.candidates)&&Object.isFrozen(x.state.cars[first]));
  assert.throws(()=>x.offer.candidates.push('C02'),TypeError);
  assert.deepEqual(JSON.parse(JSON.stringify(x.state)),x.state);
  assert.strictEqual(trialSelectionView(x.state,first).offer.candidates,x.offer.candidates);
  assert.strictEqual(trialSelectionView(x.state,'car-2').tierOrder,x.state.tierOrder);
  assert.equal(trialSelectionView(x.state,'car-99'),null);
  fail(x.state,opened(x.state),'offer-already-open');
  fail(x.state,pick(x.state,x.offer,'L07'),'unavailable-card');
  const y=requireOK(pick(x.state,x.offer));
  assert.equal(y.receipt.gridPlan,null);
  assert.equal(y.receipt.spentRerolls,0);
  assert.deepEqual(y.state.cars[first].owned,[x.offer.candidates[0]]);
  assert.equal(trialSelectionView(y.state,first).nextLap,3);
  assert.equal(y.state.cars[first].rngState,x.state.cars[first].rngState);
  assert.ok(Object.isFrozen(y.receipt)&&Object.isFrozen(y.state.cars[first].history));
  fail(y.state,pick(y.state,x.offer),'stale-offer');
  fail(y.state,opened(y.state,1),'unexpected-lap');
  fail(y.state,opened(y.state,5),'unexpected-lap');
});

test('3-2 8 cars share tiers but draw by ID independently of grants, ordering, AI, and grid',()=>{
  const seed=seedFor('CCRL');
  const gridBefore=createSeasonGrid(seed);
  const left=init(seed), right=init(seed,{carIds:[...all].reverse()});
  let a=requireOK(opened(left,1,'car-1')).state;
  for(let i=0;i<2;i++)a=requireOK(roll(a,a.cars[first].offer)).state;
  let b=requireOK(opened(right,1,'car-2')).state;
  a=requireOK(opened(a,1,'car-2')).state;
  assert.deepEqual(a.cars['car-2'],b.cars['car-2']);
  assert.strictEqual(a.tierOrder,left.tierOrder);
  const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
  const r=createRace(track,{seed}),control=createRace(track,{seed});
  for(let i=0;i<8;i++) drawAugmentIndex(r,'car-1',10);
  assert.deepEqual(r.aiRng,control.aiRng);
  assert.deepEqual(augmentationView(r,first).cards,[]);
  assert.deepEqual(createSeasonGrid(seed),gridBefore);
  const latest=requireOK(opened(init(seed,{raceId:'race-b'}),1,'car-2'));
  assert.deepEqual(latest.offer.candidates,a.cars['car-2'].offer.candidates);
  assert.notEqual(latest.offer.id,a.cars['car-2'].offer.id);
  fail(latest.state,confirmTrialOffer(latest.state,{raceId:'race-a',carId:'car-2',lap:1,
    offerId:a.cars['car-2'].offer.id,cardId:a.cars['car-2'].offer.candidates[0]}),'wrong-race');
});

test('3-2 malformed actions, invalid stage and stale tokens preserve all original state',()=>{
  const s=init(seedFor('CRRC'));
  fail(s,openTrialOffer(s,null),'invalid-request');
  fail(s,opened(s,2),'invalid-request');
  fail(s,opened(s,1,'missing'),'unknown-car');
  fail(s,opened(s,3),'unexpected-lap');
  fail(s,opened(s,1,first,{preStart:1}),'invalid-context');
  fail(s,opened(s,1,first,{cornerZones:[{id:'missing-length',brakeStart:1,brakeEnd:2,exitS:3}]}),'invalid-context');
  fail(s,opened(s,1,first,{initialOrder:all}),'invalid-context');
  const x=requireOK(opened(s));
  fail(x.state,roll(x.state,x.offer,-1),'invalid-request');
  fail(x.state,roll(x.state,x.offer,3),'invalid-request');
  fail(x.state,roll(x.state,x.offer,0,{expectedCardId:'R01'}),'stale-candidate');
  fail(x.state,roll(x.state,x.offer,0,{offerId:'wrong'}),'stale-offer');
  assert.throws(()=>createTrialSelection({raceId:'ok',seed:0,carIds:[first,first]}),TypeError);
});

test('3-2 locks discarded ID across the current offer; failure only locks reroll and not confirm',()=>{
  const seed=seedFor('CCRR'), s=close(init(seed),1);
  const x=requireOK(opened(s,3)); // 5 post-start commons − owned1 =4; offer3 leaves exactly one.
  assert.deepEqual(trialSelectionView(x.state,first).offer.rerollLocks,[null,null,null]);
  const y=requireOK(roll(x.state,x.offer));
  assert.equal(y.state.cars[first].remainingRerolls,3);
  assert.equal(y.state.cars[first].rngState,x.state.cars[first].rngState); // sole replacement needs no RNG
  assert.deepEqual(y.offer.candidates.slice(1),x.offer.candidates.slice(1));
  assert.deepEqual(y.replaced,{index:0,from:x.offer.candidates[0],to:y.offer.candidates[0]});
  assert.deepEqual(y.offer.discarded,[y.replaced.from]);
  assert.notEqual(y.offer.id,x.offer.id);
  fail(y.state,roll(y.state,x.offer),'stale-offer');
  fail(y.state,pick(y.state,x.offer),'stale-offer');
  const locked=Array(3).fill('reroll-pool-exhausted');
  assert.deepEqual(trialSelectionView(y.state,first).offer.rerollLocks,locked);
  for(let i=0;i<3;i++) fail(y.state,roll(y.state,y.offer,i),'reroll-pool-exhausted');
  const z=requireOK(pick(y.state,y.offer,y.offer.candidates[1]));
  assert.equal(z.receipt.cardId,x.offer.candidates[1]);
  assert.equal(z.state.cars[first].remainingRerolls,3);
});

test('3-2 spends up to four actual legal replacements across choices, and never borrows another car budget',()=>{
  let x=requireOK(opened(init(seedFor('CRRR')),1,first,{preStart:true}));
  for(let i=1;i<=3;i++){
    const prev=x;
    x=requireOK(roll(x.state,x.offer,1));
    assert.equal(x.offer.candidates[0],prev.offer.candidates[0]);
    assert.equal(x.offer.candidates[2],prev.offer.candidates[2]);
    assert.equal(x.state.cars[first].remainingRerolls,4-i);
    assert.equal(x.offer.discarded.length,i);
    assert.ok(x.offer.discarded.every(id=>!x.offer.candidates.includes(id)));
  }
  fail(x.state,roll(x.state,x.offer,1),'reroll-pool-exhausted');
  const firstCard=x.offer.candidates.find(id=>id!=='C02');
  const z=requireOK(pick(x.state,x.offer,firstCard));
  const newOffer=requireOK(opened(z.state,3));
  const last=requireOK(roll(newOffer.state,newOffer.offer,1));
  assert.equal(last.state.cars[first].remainingRerolls,0);
  assert.equal(last.state.cars['car-2'].remainingRerolls,4);
  fail(last.state,roll(last.state,last.offer,1),'reroll-budget-exhausted');
  assert.deepEqual(trialSelectionView(last.state,first).offer.rerollLocks,Array(3).fill('reroll-budget-exhausted'));
});

test('3-2 RLLL late real initial candidate shortage; no mixing, advances, or RNG expenditure',()=>{
  let s=init(seedFor('RLLL'));
  s=close(close(close(s,1),3),5);
  const x=opened(s,7);
  fail(s,x,'initial-pool-shortage');
  assert.deepEqual([x.tier,x.available,x.required,x.releaseGate],['legendary',2,3,'failed']);
  assert.equal(trialSelectionView(s,first).nextLap,7);
  assert.equal(trialSelectionView(s,first).offer,null);
  assert.equal(s.cars[first].history.length,3);
  assert.deepEqual(opened(s,7),x);
});

test('3-2 CRRR late three valid cards but no replacement; no charge or RNG and can still confirm',()=>{
  let s=init(seedFor('CRRR'));
  s=close(close(close(s,1),3),5);
  const x=requireOK(opened(s,7));
  assert.equal(x.offer.candidates.length,3);
  assert.equal(new Set([...s.cars[first].owned.slice(1),...x.offer.candidates]).size,5);
  fail(x.state,roll(x.state,x.offer),'reroll-pool-exhausted');
  assert.equal(x.state.cars[first].remainingRerolls,4);
  assert.equal(x.state.cars[first].history.length,3);
  const done=requireOK(pick(x.state,x.offer));
  assert.equal(done.state.cars[first].history.length,4);
  assert.equal(new Set(done.state.cars[first].owned).size,4);
  assert.equal(trialSelectionView(done.state,first).nextLap,null);
  fail(done.state,opened(done.state,7),'selection-complete');
});

test('3-2 unselected prior-offer cards may reappear without duplicating owned cards between choices',()=>{
  const seed=seek(v=>{
    if(code(trialTierOrder(v))!=='CCRR') return false;
    const a=opened(init(v)), x=roll(a.state,a.offer);
    if(!x.ok) return false;
    const b=pick(x.state,x.offer), c=opened(b.state,3);
    return c.offer?.candidates.includes(x.replaced.from);
  });
  const a=requireOK(opened(init(seed))),x=requireOK(roll(a.state,a.offer));
  const b=requireOK(pick(x.state,x.offer)), c=requireOK(opened(b.state,3));
  assert.ok(!c.offer.candidates.includes(b.receipt.cardId));
  assert.ok(c.offer.candidates.includes(x.replaced.from));
  assert.deepEqual(c.offer.discarded,[]);
});

test('3-2 L03 eligible only on original pre-start eighth: atomic projected grid & exact remaining spend',()=>{
  const context={preStart:true,initialOrder:[...all],order:[...all]};
  const seed=seek(seed=>trialTierOrder(seed)[0]==='legendary'&&opened(init(seed),1,'car-0',context).offer?.candidates.includes('L03'));
  const s=init(seed);
  assert.ok(!requireOK(opened(s,1,first,context)).offer.candidates.includes('L03'));
  assert.ok(!requireOK(opened(s,1,'car-0',{...context,preStart:false})).offer.candidates.includes('L03'));
  const a=requireOK(opened(s,1,'car-0',context));
  const i=a.offer.candidates.findIndex(id=>id!=='L03'), r={carId:'car-0'};
  const b=requireOK(roll(a.state,a.offer,i,r));
  assert.ok(b.offer.candidates.includes('L03'));
  fail(b.state,pick(b.state,b.offer,'L03',r),'fresh-context-required');
  fail(b.state,pick(b.state,b.offer,'L03',{...r,context:{...context,preStart:false}}),'card-no-longer-eligible');
  const changed=[...all];[changed[1],changed[2]]=[changed[2],changed[1]];
  fail(b.state,pick(b.state,b.offer,'L03',{...r,context:{...context,order:changed}}),'card-no-longer-eligible');
  fail(b.state,pick(b.state,b.offer,'L03',{...r,context:{...context,initialOrder:changed,order:changed}}),'initial-grid-changed');
  const y=requireOK(pick(b.state,b.offer,'L03',{...r,context}));
  assert.equal(y.receipt.spentRerolls,3);
  assert.equal(y.state.cars['car-0'].remainingRerolls,0);
  assert.deepEqual(y.state.cars['car-0'].owned,['L03']);
  assert.deepEqual(y.receipt.gridPlan,{order:['car-1','car-2','car-0','car-3','car-4','car-5','car-6','car-7'],
    remainingRerolls:0,spentRerolls:3});
  assert.deepEqual(context.order,all);
  assert.strictEqual(s.cars[first],y.state.cars[first]);
  fail(y.state,pick(y.state,b.offer,'L03',{...r,context}),'stale-offer');
  // The locked 17-card first offer has at most 3 fresh replacements, so an
  // already-zero budget here is a defensive fixture, not a reachable first offer.
  const zero=forceCar(a.state,'car-0',{remainingRerolls:0});
  const noBudget=requireOK(pick(zero,a.offer,'L03',{...r,context}));
  assert.equal(noBudget.receipt.spentRerolls,0);
  assert.deepEqual(noBudget.receipt.gridPlan.order,y.receipt.gridPlan.order);
});

test('3-2 C02 requires current pre-start context; L05 never assumes unratified corners',()=>{
  const cContext={preStart:true};
  const seed=seek(v=>trialTierOrder(v)[0]==='common'&&opened(init(v),1,first,cContext).offer?.candidates.includes('C02'));
  const c=requireOK(opened(init(seed),1,first,cContext));
  fail(c.state,pick(c.state,c.offer,'C02'),'fresh-context-required');
  fail(c.state,pick(c.state,c.offer,'C02',{context:{preStart:false}}),'card-no-longer-eligible');
  requireOK(pick(c.state,c.offer,'C02',{context:cContext}));
  const def=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring'];
  const track=buildTrack(def), noZones=buildTrack({...def,l05PowerZones:undefined});
  const lContext={track};
  const lSeed=seek(v=>trialTierOrder(v)[0]==='legendary'&&opened(init(v),1,first,lContext).offer?.candidates.includes('L05'));
  for(const context of [undefined,{track:noZones},{track:{...track}}])
    assert.ok(!requireOK(opened(init(lSeed),1,first,context)).offer.candidates.includes('L05'));
  const l=requireOK(opened(init(lSeed),1,first,lContext));
  fail(l.state,pick(l.state,l.offer,'L05'),'fresh-context-required');
  fail(l.state,pick(l.state,l.offer,'L05',{context:{track:noZones}}),'card-no-longer-eligible');
  fail(l.state,pick(l.state,l.offer,'L05',{context:{trackLength:track.length,cornerZones:def.l05PowerZones}}),'invalid-context');
  fail(l.state,pick(l.state,l.offer,'L05',{context:{track:buildTrack(def)}}),'power-zones-changed');
  const y=requireOK(pick(l.state,l.offer,'L05',{context:lContext}));
  assert.strictEqual(y.receipt.cornerZones,powerZonesForTrack(track));
  assert.ok(Object.isFrozen(y.receipt.cornerZones[0]));
});

test('3-2 full four decisions per car and common tier as cars arrive independently',()=>{
  const seed=seedFor('CRCL'), s=init(seed);
  let x=s;
  for(const carId of [...all].reverse()) for(const lap of TRIAL_SELECTION_LAPS){
    const o=requireOK(opened(x,lap,carId));
    x=requireOK(pick(o.state,o.offer,o.offer.candidates[0],{carId})).state;
  }
  for(const c of Object.values(x.cars)){
    assert.deepEqual(c.history.map(e=>e.tier),x.tierOrder);
    assert.equal(c.owned.length,4);
    assert.equal(new Set(c.owned).size,4);
  }
  assert.equal(Object.values(x.cars).flatMap(c=>c.history).length,32);
  assert.equal(Object.values(init(seed,{raceId:'race-next'}).cars).flatMap(c=>c.history).length,0);
});

const restorePolicy=TRIAL_RECOVERY_POLICIES.poolOtherTiers;
const restore=(state,lap=1,carId=first,context,policy=restorePolicy)=>
  restoreTrialOffer(state,{raceId:state.raceId,lap,carId,context,policy});
const cardTier=id=>TRIAL_AUGMENTS[id].tier;

// Synthetic prior ownership / budget for otherwise unreachable 0–2 total
// candidates and mixed L03 paths; not arbitrary save parsing or a legal 4-pick trace.
function forceCar(state,id,patch) {
  return Object.freeze({...state,cars:Object.freeze({...state.cars,
    [id]:Object.freeze({...state.cars[id],...patch})})});
}

test('3-2 restore only with explicit policy and shortage, preserves schedule and mixed slot tiers',()=>{
  let s=init(seedFor('RLLL'));
  s=close(close(close(s,1),3),5);
  const normal=opened(s,7);
  fail(s,normal,'initial-pool-shortage');
  fail(s,restoreTrialOffer(s,{raceId:s.raceId,carId:first,lap:7}),'recovery-policy-required');
  fail(s,restore(s,7,first,undefined,'silently-mix'),'recovery-policy-required');
  const x=requireOK(restore(s,7)), xReplay=requireOK(restore(s,7));
  assert.deepEqual(x,xReplay);
  assert.strictEqual(x.state.tierOrder,s.tierOrder);
  assert.strictEqual(x.state.cars['car-2'],s.cars['car-2']);
  assert.deepEqual(x.offer.candidates.slice(0,2).map(cardTier),['legendary','legendary']);
  assert.notEqual(cardTier(x.offer.candidates[2]),'legendary');
  assert.ok(!x.offer.candidates.some(id=>s.cars[first].owned.includes(id)||['C02','L03','L05'].includes(id)));
  assert.deepEqual(x.offer.recovery,{policy:restorePolicy,scheduledAvailable:2,totalEligible:11,
    required:3,releaseGate:'failed'});
  assert.ok(Object.isFrozen(x.offer.recovery));
  assert.deepEqual(trialSelectionView(x.state,first).offer.rerollLocks,['reroll-pool-exhausted','reroll-pool-exhausted',null]);
  fail(x.state,roll(x.state,x.offer,0),'reroll-pool-exhausted');
  fail(x.state,restore(x.state,7),'offer-already-open');
  const y=requireOK(roll(x.state,x.offer,2));
  assert.equal(cardTier(y.replaced.from),cardTier(y.replaced.to));
  assert.deepEqual(x.offer.candidates.slice(0,2),y.offer.candidates.slice(0,2));
  assert.deepEqual(y.offer.discarded,[y.replaced.from]);
  assert.strictEqual(y.offer.recovery,x.offer.recovery);
  assert.equal(y.state.cars[first].remainingRerolls,3);
  fail(y.state,pick(y.state,x.offer,x.offer.candidates[0]),'stale-offer');
  const done=requireOK(pick(y.state,y.offer,y.offer.candidates[2]));
  assert.equal(done.receipt.tier,cardTier(y.offer.candidates[2]));
  assert.equal(done.receipt.scheduledTier,'legendary');
  assert.strictEqual(done.receipt.recovery,x.offer.recovery);
  assert.equal(done.state.cars[first].owned.length,4);
  fail(done.state,restore(done.state,7),'selection-complete');

  const healthy=init(seedFor('RLLL'));
  fail(healthy,restore(healthy),'recovery-not-needed');
  fail(healthy,restore(healthy,3),'unexpected-lap');
  fail(healthy,restore(healthy,1,first,{preStart:'yes'}),'invalid-context');
  fail(healthy,restoreTrialOffer(healthy,{raceId:'another-race',carId:first,lap:1,policy:restorePolicy}),'wrong-race');
});

test('3-2 restore permits 1–2 only if the absolute eligible pool is exhausted; zero is typed & inert',()=>{
  const raw=init(seedFor('RLLL'));
  for(const left of [[],['C01'],['R01','C01']]){
    const s=forceCar(raw,first,{owned:Object.freeze(Object.keys(TRIAL_AUGMENTS).filter(id=>
      !left.includes(id)&&!['C02','L03','L05'].includes(id)))});
    fail(s,opened(s),'initial-pool-shortage'); // C02/L03/L05 are unavailable, not extra.
    const x=restore(s);
    if(!left.length){
      fail(s,x,'recovery-pool-empty');
      assert.equal(x.recovery.totalEligible,0);
      assert.equal(x.recovery.releaseGate,'failed');
      assert.deepEqual(restore(s),x);
      continue;
    }
    requireOK(x);
    assert.deepEqual(x.offer.candidates,left);
    assert.equal(x.offer.recovery.totalEligible,left.length);
    assert.equal(x.state.cars[first].rngState,s.cars[first].rngState);
    assert.equal(x.state.cars[first].remainingRerolls,4);
    fail(x.state,roll(x.state,x.offer,left.length),'invalid-request');
    for(let i=0;i<left.length;i++) fail(x.state,roll(x.state,x.offer,i),'reroll-pool-exhausted');
    const done=requireOK(pick(x.state,x.offer));
    assert.equal(done.receipt.cardId,left[0]);
  }
});

test('3-2 recovery mixed tier can propose L03 only within the same original slot-8 pre-start context',()=>{
  const eligible={'preStart':true,initialOrder:[...all],order:[...all]};
  const wanted=['L03','R01','R02'];
  const raw=init(seedFor('RLLL'));
  const owned=Object.freeze(Object.keys(TRIAL_AUGMENTS).filter(id=>!wanted.includes(id)));
  const s=forceCar(forceCar(raw,'car-0',{owned,remainingRerolls:2}),first,{owned});
  const x=requireOK(restore(s,1,'car-0',eligible));
  assert.deepEqual(x.offer.candidates.toSorted(),wanted.toSorted());
  assert.equal(x.offer.recovery.scheduledAvailable,2);
  const front=requireOK(restore(s,1,first,eligible));
  assert.ok(!front.offer.candidates.includes('L03'));
  const late=requireOK(restore(s,1,'car-0',{...eligible,preStart:false}));
  assert.ok(!late.offer.candidates.includes('L03'));
  const r={carId:'car-0'};
  fail(x.state,pick(x.state,x.offer,'L03',r),'fresh-context-required');
  fail(x.state,pick(x.state,x.offer,'L03',{...r,context:{...eligible,preStart:false}}),'card-no-longer-eligible');
  const changed=[...all]; [changed[0],changed[1]]=[changed[1],changed[0]];
  fail(x.state,pick(x.state,x.offer,'L03',{...r,context:{...eligible,initialOrder:changed,order:changed}}),'initial-grid-changed');
  const y=requireOK(pick(x.state,x.offer,'L03',{...r,context:eligible}));
  assert.deepEqual([y.receipt.tier,y.receipt.scheduledTier,y.receipt.spentRerolls,y.receipt.remainingRerolls],
    ['legendary','rare',2,0]);
  assert.ok(y.receipt.gridPlan.order[2]==='car-0' && eligible.order[7]==='car-0');
  assert.strictEqual(y.state.cars[first],x.state.cars[first]);
  fail(y.state,pick(y.state,x.offer,'L03',{...r,context:eligible}),'stale-offer');
});

test('3-2 strict all 78 × 8 × 4 decision matrix distinguishes shortage and reroll lock',()=>{
  assert.deepEqual(auditTrialOffers({disableZones:true}),{zoneSource:'disabled',tested:2496,opened:2416,shortage:64,
    blockedAfterShortage:16,rerollExhausted:384,shortagesByTier:{legendary:64},releaseGate:'failed'});
  assert.deepEqual(auditTrialOffers({testZones:true}),{zoneSource:'fixture',tested:2496,opened:2496,shortage:0,
    blockedAfterShortage:0,rerollExhausted:192,shortagesByTier:{},releaseGate:'fixture-only'});
  assert.deepEqual(auditTrialOffers(),{zoneSource:'official',tested:2496,opened:2496,shortage:0,
    blockedAfterShortage:0,rerollExhausted:192,shortagesByTier:{},releaseGate:'passed'});
});
