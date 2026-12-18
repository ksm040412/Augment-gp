import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRace } from '../js/sim/race.js';
import { createSeasonGrid } from '../js/sim/season-grid.js';
import { drawAugmentIndex, augmentationView } from '../js/sim/augment.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import {
  TRIAL_SELECTION_LAPS, TRIAL_TIER_SEQUENCES, TRIAL_DISCARD_POLICIES, TRIAL_REROLLS,
  trialTierOrder, createTrialSelection, openTrialOffer, rerollTrialOffer, confirmTrialOffer, trialSelectionView,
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
  const seed=seedFor('CCRL'), discardPolicy=TRIAL_DISCARD_POLICIES.allow;
  const gridBefore=createSeasonGrid(seed);
  const left=init(seed,{discardPolicy}), right=init(seed,{carIds:[...all].reverse(),discardPolicy});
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
  assert.throws(()=>createTrialSelection({raceId:'ok',seed:0,discardPolicy:'invented'}),TypeError);
});

test('3-2 reroll changes one slot and cost, cannot replay, and protects ABA when same card can reappear',()=>{
  const seed=seedFor('CCRR'), s=close(init(seed,{discardPolicy:TRIAL_DISCARD_POLICIES.allow}),1);
  const x=requireOK(opened(s,3)); // 5 post-start commons − owned1 =4; offer3 leaves exactly one.
  const y=requireOK(roll(x.state,x.offer));
  assert.equal(y.state.cars[first].remainingRerolls,3);
  assert.equal(y.state.cars[first].rngState,x.state.cars[first].rngState); // one legal result needs no randomness
  assert.deepEqual(y.offer.candidates.slice(1),x.offer.candidates.slice(1));
  assert.deepEqual(y.replaced,{index:0,from:x.offer.candidates[0],to:y.offer.candidates[0]});
  assert.notEqual(y.offer.candidates[0],x.offer.candidates[0]);
  fail(y.state,roll(y.state,x.offer),'stale-offer');
  fail(y.state,pick(y.state,x.offer),'stale-offer');
  const z=requireOK(roll(y.state,y.offer));
  assert.deepEqual(z.offer.candidates,x.offer.candidates);
  assert.notEqual(z.offer.id,x.offer.id);
  fail(z.state,roll(z.state,x.offer),'stale-offer');
  assert.equal(z.state.cars[first].remainingRerolls,2);
});

test('3-2 no hidden discard rule: ambiguous needs explicit policy, exclude may exhaust before budget',()=>{
  const seed=seedFor('CCRR');
  const a=requireOK(opened(close(init(seed),1),3)), b=requireOK(roll(a.state,a.offer));
  fail(b.state,roll(b.state,b.offer),'discard-policy-required');
  const strict=requireOK(opened(close(init(seed,{discardPolicy:TRIAL_DISCARD_POLICIES.exclude}),1),3));
  const c=requireOK(roll(strict.state,strict.offer));
  fail(c.state,roll(c.state,c.offer),'reroll-pool-exhausted');
  assert.equal(c.state.cars[first].remainingRerolls,3);
});

test('3-2 four consecutive rerolls are possible under explicit allow policy when legal, fifth rejected',()=>{
  let x=requireOK(opened(init(seedFor('CRRR'),{discardPolicy:TRIAL_DISCARD_POLICIES.allow})));
  for(let i=1;i<=4;i++){
    const prev=x;
    x=requireOK(roll(x.state,x.offer,1));
    assert.equal(x.offer.candidates[0],prev.offer.candidates[0]);
    assert.equal(x.offer.candidates[2],prev.offer.candidates[2]);
    assert.equal(x.state.cars[first].remainingRerolls,4-i);
  }
  fail(x.state,roll(x.state,x.offer,1),'reroll-budget-exhausted');
  const z=requireOK(pick(x.state,x.offer));
  assert.equal(z.state.cars[first].remainingRerolls,0);
  assert.equal(z.state.cars['car-2'].remainingRerolls,4);
});

test('3-2 RLLL late real initial candidate shortage; no mixing, advances, or RNG expenditure',()=>{
  let s=init(seedFor('RLLL'),{discardPolicy:TRIAL_DISCARD_POLICIES.exclude});
  s=close(close(close(s,1),3),5);
  const x=opened(s,7);
  fail(s,x,'initial-pool-shortage');
  assert.deepEqual([x.tier,x.available,x.required],['legendary',2,3]);
  assert.equal(trialSelectionView(s,first).nextLap,7);
  assert.equal(trialSelectionView(s,first).offer,null);
  assert.equal(s.cars[first].history.length,3);
  assert.deepEqual(opened(s,7),x);
});

test('3-2 CRRR late three valid cards but no replacement; no charge or RNG and can still confirm',()=>{
  let s=init(seedFor('CRRR'),{discardPolicy:TRIAL_DISCARD_POLICIES.exclude});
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
  const s=init(seedFor('CCRR'),{discardPolicy:TRIAL_DISCARD_POLICIES.exclude});
  const a=requireOK(opened(s)), b=requireOK(pick(a.state,a.offer));
  const c=requireOK(opened(b.state,3));
  assert.ok(!c.offer.candidates.includes(b.receipt.cardId));
  assert.ok(c.offer.candidates.some(id=>a.offer.candidates.includes(id)));
  assert.deepEqual(c.offer.discarded,[]);
});

test('3-2 L03 eligible only on original pre-start eighth: atomic projected grid & exact remaining spend',()=>{
  const context={preStart:true,initialOrder:[...all],order:[...all]};
  const seed=seek(seed=>trialTierOrder(seed)[0]==='legendary'&&opened(init(seed),1,'car-0',context).offer?.candidates.includes('L03'));
  const s=init(seed,{discardPolicy:TRIAL_DISCARD_POLICIES.allow});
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
  let zero=a;
  for(let j=0;j<4;j++)zero=requireOK(roll(zero.state,zero.offer,i,r));
  const noBudget=requireOK(pick(zero.state,zero.offer,'L03',{...r,context}));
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
  const zones=[{id:'explicit-fixture',brakeStart:740,brakeEnd:900,exitS:1080}];
  const lContext={trackLength:2302,cornerZones:zones};
  const lSeed=seek(v=>trialTierOrder(v)[0]==='legendary'&&opened(init(v),1,first,lContext).offer?.candidates.includes('L05'));
  assert.ok(!requireOK(opened(init(lSeed))).offer.candidates.includes('L05'));
  const l=requireOK(opened(init(lSeed),1,first,lContext));
  fail(l.state,pick(l.state,l.offer,'L05'),'fresh-context-required');
  fail(l.state,pick(l.state,l.offer,'L05',{context:{trackLength:2302}}),'card-no-longer-eligible');
  fail(l.state,pick(l.state,l.offer,'L05',{context:{trackLength:500,cornerZones:zones}}),'invalid-context');
  const y=requireOK(pick(l.state,l.offer,'L05',{context:lContext}));
  zones[0].exitS=1230;
  assert.equal(y.receipt.cornerZones[0].exitS,1080);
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
