import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { buildTrack, powerZonesForTrack } from '../js/sim/track.js';
import { createRace } from '../js/sim/race.js';
import { grantTrialAugment } from '../js/sim/augment.js';
import { createTrialSelection, trialTierOrder, openTrialOffer, confirmTrialOffer,
  TRIAL_SELECTION_LAPS } from '../js/sim/augment-selection.js';
import { auditTrialOffers } from '../tools/check-trial-offers.mjs';
import { auditProjectedOffers, authorizedSpends, fullGradeWeights, FULL_TIER_WEIGHT_DENOMINATOR,
  projectedCatalog, readCanonicalCourses, runReadinessAudit, STAGE4_CATALOG_PROPOSALS } from '../tools/check-stage4-readiness.mjs';

const proposals=STAGE4_CATALOG_PROPOSALS.map(card=>card.id);
const loaded=readCanonicalCourses();
const harbor=loaded.find(course=>course.id==='harbor-ring').track;
const aero=loaded.find(course=>course.id==='aero-field').track;
const reference=fullGradeWeights();
const gradeAttrs=report=>report.gradeDistribution.groups.map(group=>[group.legendCount,group.orderCount,group.probability.percent]);
const scenario=(audit,code)=>audit.outcomes.find(row=>row.code===code);

test('81 weighted tier orders match exact original K law, not uniform and not current Stage 3',()=>{
  assert.equal(new Set(reference.map(row=>row.code)).size,81);
  assert.ok(reference.every(row=>Number.isSafeInteger(row.weight)&&row.weight>0));
  assert.equal(reference.reduce((sum,row)=>sum+row.weight,0),FULL_TIER_WEIGHT_DENOMINATOR);
  const counts=Array(5).fill(0);
  const sums=Array(5).fill(0);
  for(const {legends,weight} of reference){counts[legends]++;sums[legends]+=weight;}
  assert.deepEqual(counts,[16,32,24,8,1]);
  assert.deepEqual(sums.map(weight=>100*weight/FULL_TIER_WEIGHT_DENOMINATOR),[15,45,30,8,2]);
  const w=code=>reference.find(r=>r.code===code).weight;
  assert.equal(w('CLRL'),w('LRCL'));
  assert.ok(w('CCCC')<w('RRRR'));
  assert.notEqual(w('CLCL'),w('CRCR'));
  assert.equal(100*w('LLLL')/FULL_TIER_WEIGHT_DENOMINATOR,2);
});

test('projected subsets remain data-only and cannot enter real cards or grants',()=>{
  const catalog=projectedCatalog(proposals);
  assert.equal(catalog.length,20);
  assert.ok(Object.isFrozen(catalog) && catalog.every(Object.isFrozen));
  const count=tier=>catalog.filter(c=>c.tier===tier).length;
  assert.deepEqual(['common','rare','legendary'].map(count),[7,6,7]);
  assert.equal(Object.keys(TRIAL_AUGMENTS).length,17);
  assert.ok(proposals.every(id=>!Object.hasOwn(TRIAL_AUGMENTS,id)));
  const race=createRace(harbor);
  for (const id of proposals) assert.throws(()=>grantTrialAugment(race,'car-0',id),/Unknown trial card ID/);
  assert.throws(()=>projectedCatalog(['R05','R05']),/duplicate/);
  assert.throws(()=>projectedCatalog(['C99']),/Unknown/);
  assert.throws(()=>auditProjectedOffers(harbor,{additions:['R05'],gradeSet:'live-78'}),/draft/);
});

test('abstract spending/pick reachability matches literal 3-slot rerolls at every tiny input',()=>{
  for(let budget=0;budget<=4;budget++)for(let n=0;n<=7;n++){
    const ids=Array.from({length:n},(_,i)=>i);
    const start=[];
    for(let a=0;a<n;a++)for(let b=a+1;b<n;b++)for(let c=b+1;c<n;c++)start.push({offer:[a,b,c],discarded:[]});
    let frontier=start;
    const seenBySpend=[];
    for(let spent=0;spent<=budget && frontier.length;spent++){
      const reachableChosen=new Set(frontier.flatMap(state=>state.offer));
      seenBySpend.push([...reachableChosen].sort());
      const next=new Map();
      for(const {offer,discarded} of frontier) for (let slot=0;slot<3;slot++) for(const id of ids) {
        if (offer.includes(id)||discarded.includes(id)) continue;
        const replacement=offer.map((prior,index)=>index===slot?id:prior);
        const newDiscards=[...discarded,offer[slot]].sort();
        const key=replacement.join('')+'|'+newDiscards.join('');
        next.set(key,{offer:replacement,discarded:newDiscards});
      }
      frontier=[...next.values()];
    }
    assert.deepEqual(authorizedSpends(n,budget),seenBySpend.map((_,i)=>i),`pool=${n}, budget=${budget}`);
    for(const reachable of seenBySpend) assert.deepEqual(reachable,ids);
  }
  assert.deepEqual(authorizedSpends(2,4),[]);
  assert.deepEqual(authorizedSpends(3,4),[0]); // legal offer, only reroll is locked
  assert.deepEqual(authorizedSpends(7,4),[0,1,2,3,4]);
  assert.throws(()=>authorizedSpends(7,5));
  assert.throws(()=>authorizedSpends(2.5,4));
});

test('current Stage 3 structural result independently matches the production selector release checker',()=>{
  const official=auditTrialOffers();
  const noZones=auditTrialOffers({disableZones:true});
  const model=auditProjectedOffers(harbor,{gradeSet:'live-78'});
  const modelNoZones=auditProjectedOffers(aero,{gradeSet:'live-78'});
  assert.equal(official.tested,2496);
  assert.equal(official.opened,2496);
  assert.equal(official.releaseGate,'passed');
  assert.equal(official.rerollExhausted,192);
  assert.deepEqual([model.nominalRaceSlots,model.passingOrders,model.orders,model.shortagePrefixes],[2496,78,78,0]);
  assert.ok(model.offerButNoReplacementPrefixes>0);
  assert.deepEqual([noZones.opened,noZones.shortage,noZones.blockedAfterShortage,noZones.releaseGate],[2416,64,16,'failed']);
  assert.equal(modelNoZones.passingOrders,70);
  assert.equal(modelNoZones.possibleShortage.length,8);
  assert.deepEqual(modelNoZones.possibleShortage,modelNoZones.guaranteedShortage);
});

test('projected four-of-one-tier witnesses distinguish shortage, exhaustion and L03 exact spend',()=>{
  const all=auditProjectedOffers(harbor,{additions:proposals});
  assert.deepEqual([all.passingOrders,all.orders,all.nominalRaceSlots,all.shortagePrefixes],[81,81,2592,0]);
  assert.deepEqual(all.ordersWithPoolExhaustion,['CCCC','RRRR','LLLL']);
  for(const code of all.ordersWithPoolExhaustion) {
    const row=scenario(all,code);
    assert.ok(row.roles.some(role=>role.firstRerollLock?.lap===7 && role.firstRerollLock.available.length===3));
    assert.ok(row.roles.every(role=>!role.firstShortage));
  }
  assert.equal(scenario(all,'CCCC').roles[0].slots[0].minimumEligible,7);
  assert.equal(scenario(all,'CCCC').roles[0].slots[1].minimumEligible,5);
  assert.equal(scenario(all,'LLLL').roles.find(role=>role.vehicles===7).slots[0].minimumEligible,6);
  assert.equal(scenario(all,'LLLL').roles.find(role=>role.vehicles===1).slots[0].minimumEligible,7);
  const l03=all.outcomes.filter(row=>row.code[0]==='L').flatMap(row=>row.roles)
    .map(role=>role.firstBudgetEmpty).find(row=>row?.selected?.[0]?.id==='L03');
  // A zero-spend grid-contract path still consumes all four available rerolls.
  assert.ok(l03, 'expected direct L03 budget witness');
  assert.deepEqual(l03.selected[0],{id:'L03',spent:0,budget:0});
  assert.equal(l03.budget,0);
});

test('all draft subsets expose the missing-tier requirement instead of allowing placeholders',()=>{
  const report=runReadinessAudit();
  assert.equal(report.releaseGate,'not-ready');
  assert.equal(report.reviewMode,'structural-only');
  assert.equal(report.stage4.variants.length,8);
  assert.deepEqual(gradeAttrs(report),[[0,16,15],[1,32,45],[2,24,30],[3,8,8],[4,1,2]]);
  for(const row of report.stage4.variants) {
    assert.deepEqual(row.harbor.possibleShortage,
      proposals.flatMap((id,i)=>row.additions.includes(id)?[]:['CRL'[i].repeat(4)]));
    assert.equal(row.harbor.passingOrders,78+row.additions.length);
  }
  assert.equal(report.courses.length,10);
  assert.ok(report.courses.filter(row=>row.mode==='practice-only').every(row=>row.approvedL05Zones===0&&row.modeledFullCardPopulation===80));
  assert.equal(report.courses.filter(row=>row.approvedL05Zones>0).length,1);
  assert.ok(report.candidateReadiness.every(row=>!row.live));
  assert.ok(report.blockers.some(row=>row.id==='l02-traffic-and-repasses'&&row.state==='unresolved'));
  assert.ok(report.blockers.some(row=>row.id==='actual-target-device-and-human-play'&&row.state==='not-verified'));
});

test('without an explicit validated window, LLLL is guaranteed to fail for seven rivals at lap 7',()=>{
  const missing=auditProjectedOffers(aero,{additions:proposals});
  const row=scenario(missing,'LLLL');
  const player=row.roles.find(role=>role.vehicles===1), rivals=row.roles.find(role=>role.vehicles===7);
  assert.deepEqual(missing.possibleShortage,['LLLL']);
  assert.deepEqual(missing.guaranteedShortage,['LLLL']);
  assert.equal(missing.guaranteedShortageOrderMass.percent,2);
  assert.equal(rivals.firstShortage.lap,7);
  assert.equal(rivals.firstShortage.available.length,2);
  assert.ok(rivals.entirelyBlocked);
  assert.ok(!player.entirelyBlocked);
  assert.ok(player.firstShortage);
});

test('validated course fixture restores only structural capacity; fake, invalid and stock copy stay blocked',()=>{
  const raw=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url),'utf8')).tracks['aero-field'];
  const zone={id:'offline-geometry-fixture',brakeStart:700,brakeEnd:930,exitS:975}; // prior readiness test only
  const fixture=buildTrack({...raw,l05PowerZones:[zone]});
  const invalid=buildTrack({...raw,l05PowerZones:[{...zone,exitS:701}]});
  const forged={...aero,l05PowerZones:[zone]};
  const copied={...fixture};
  assert.equal(powerZonesForTrack(fixture)?.length,1);
  assert.equal(powerZonesForTrack(aero),null);
  for(const track of [invalid,forged,copied]) {
    assert.equal(powerZonesForTrack(track),null);
    assert.equal(auditProjectedOffers(track,{additions:proposals}).passingOrders,80);
  }
  assert.equal(auditProjectedOffers(fixture,{additions:proposals}).passingOrders,81);
  assert.equal(auditProjectedOffers(aero,{additions:proposals}).passingOrders,80);
  assert.equal(powerZonesForTrack(harbor).length,2);
});

test('the actual Stage 3 selector can only complete a natural RLLL actor through a validated track context',()=>{
  const raw=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url),'utf8')).tracks['aero-field'];
  const zone={id:'offline-only',brakeStart:700,brakeEnd:930,exitS:975};
  const fixture=buildTrack({...raw,l05PowerZones:[zone]});
  const initialOrder=['car-1','car-2','car-3','car-4','car-5','car-6','car-7','car-0'];
  let seed=0;
  const code=seed=>trialTierOrder(seed).map(tier=>tier[0].toUpperCase()).join('');
  while(seed<20_000 && code(seed)!=='RLLL') seed++;
  assert.ok(seed<20_000);
  for(const [track,expected] of [[aero,false],[{...fixture},false],[fixture,true]]) {
    let state=createTrialSelection({raceId:'stage4-test',seed});
    for(const lap of TRIAL_SELECTION_LAPS) {
      const context={preStart:lap===1,initialOrder,order:initialOrder,track};
      const scope={raceId:state.raceId,carId:'car-1',lap};
      const offer=openTrialOffer(state,{...scope,context});
      if(lap===7 && !expected) {
        assert.equal(offer.ok,false);
        assert.equal(offer.error,'initial-pool-shortage');
        assert.equal(offer.available,2);
        assert.strictEqual(offer.state,state);
        continue;
      }
      assert.equal(offer.ok,true);
      assert.equal(new Set(offer.offer.candidates).size,3);
      const action={...scope,offerId:offer.offer.id,cardId:offer.offer.candidates[0],context};
      const picked=confirmTrialOffer(offer.state,action);
      assert.equal(picked.ok,true);
      state=picked.state;
    }
    assert.equal(state.cars['car-1'].owned.length,expected?4:3);
  }
});

test('developer CLI reports the forecast but fails closed when asked for release readiness',()=>{
  const script=fileURLToPath(new URL('../tools/check-stage4-readiness.mjs',import.meta.url));
  const gate=spawnSync(process.execPath,[script,'--require-ready'],{encoding:'utf8'});
  assert.equal(gate.status,1,gate.stderr);
  assert.equal(JSON.parse(gate.stdout).releaseGate,'not-ready');
  const malformed=spawnSync(process.execPath,[script,'--unsafe-live'],{encoding:'utf8'});
  assert.equal(malformed.status,2);
  assert.match(malformed.stderr,/Usage/);
});
