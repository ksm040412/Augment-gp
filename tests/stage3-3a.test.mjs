import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {TRIAL_AUGMENTS} from '../js/sim/augment-catalog.js';
import {art} from '../trial-ui/art.js';
import {SCENARIOS,makeSelectionTrial,selectionTrialView,previewTrialCard,rerollTrialCard,confirmTrialCard,continueTrial} from '../trial-ui/flow.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const make=key=>makeSelectionTrial(track,key);
const view=selectionTrialView;
const use=(s,n=0)=>confirmTrialCard(previewTrialCard(s,n));
const reject=(r,s,e)=>{assert.equal(r.ok,false);assert.strictEqual(r.flow,s);assert.equal(r.error,e);};
test('3-3a covers real 1/3/5/7 laps, official three tiers, 0/1/2/3 held and both open lock examples',()=>{
  const endpoints={start:[1,'legendary',0,4],launch:[1,'common',0,4],rare:[3,'rare',1,4],common:[5,'common',2,4],
    legendary:[7,'legendary',3,4],pool:[7,'rare',3,4],budget:[3,'rare',1,0]};
  for(const s of SCENARIOS){
    const x=make(s.key),v=view(x);
    assert.deepEqual([v.offer.lap,v.offer.tier,v.owned.length,v.remainingRerolls],endpoints[s.key]);
    assert.equal(new Set(v.offer.candidates).size,3);
    assert.ok(v.offer.candidates.every(c=>TRIAL_AUGMENTS[c].tier===v.offer.tier&&!v.owned.includes(c)));
    assert.deepEqual(x,make(s.key));
  }
  assert.ok(view(make('launch')).offer.candidates.includes('C02'));
  assert.ok(view(make('start')).offer.candidates.includes('L03'));
  assert.ok(view(make('legendary')).offer.candidates.includes('L05'));
  assert.ok(Object.keys(TRIAL_AUGMENTS).every(id=>art[id]?.startsWith('data:image/')));
});
test('3-3a all 17 real cards reachable through legal shown/reroll/next actions',()=>{
  const visible=new Set(),keys=new Set();
  const traverse=(s,depth=0)=>{
    const v=view(s);if(!v.offer||depth>8)return;
    const sig=JSON.stringify(v);if(keys.has(sig))return;keys.add(sig);
    v.offer.candidates.forEach(x=>visible.add(x));
    if(visible.size===17)return;
    for(let i=0;i<3;i++){
      const roll=rerollTrialCard(s,i);if(roll.ok)traverse(roll.flow,depth+1);
      const picked=use(s,i);if(picked.ok)traverse(continueTrial(picked.flow),depth+1);
      if(visible.size===17)break;
    }
  };
  for(const s of SCENARIOS)traverse(make(s.key));
  assert.deepEqual([...visible].sort(),Object.keys(TRIAL_AUGMENTS).sort());
});
test('3-3a preview alone never changes ownership; both selected and other-slot reroll semantics',()=>{
  const original=make('rare'),s=previewTrialCard(original,1),start=view(s);
  assert.strictEqual(original.ledger,s.ledger);
  assert.deepEqual(start.owned,['L02']);
  assert.strictEqual(previewTrialCard(s,7),s);
  const other=rerollTrialCard(s,0);assert.ok(other.ok);
  const a=view(other.flow);
  assert.equal(a.selected,1);assert.equal(a.offer.candidates[1],start.offer.candidates[1]);
  assert.equal(a.offer.candidates[2],start.offer.candidates[2]);assert.notEqual(a.offer.candidates[0],start.offer.candidates[0]);
  const selected=rerollTrialCard(other.flow,1);assert.ok(selected.ok);
  const b=view(selected.flow);
  assert.equal(b.selected,1);assert.notEqual(b.offer.candidates[1],a.offer.candidates[1]);
  assert.equal(b.offer.candidates[0],a.offer.candidates[0]);assert.equal(b.offer.candidates[2],a.offer.candidates[2]);
  assert.equal(b.remainingRerolls,2);
  assert.deepEqual(b.owned,start.owned);
  const done=confirmTrialCard(selected.flow);assert.ok(done.ok);assert.equal(done.receipt.cardId,b.offer.candidates[1]);
});
test('3-3a both exhaustion modes leave actions unchanged yet normal confirm works',()=>{
  for(const [key,why] of [['pool','reroll-pool-exhausted'],['budget','reroll-budget-exhausted']]){
    const s=make(key);
    assert.deepEqual(view(s).offer.rerollLocks,Array(3).fill(why));
    for(let i=0;i<3;i++)reject(rerollTrialCard(s,i),s,why);
    assert.ok(use(s).ok);
  }
});
test('3-3a non-preview and duplicate confirmations rejected; all four slots complete once',()=>{
  let s=make('start');
  for(const lap of [1,3,5,7]){
    reject(confirmTrialCard(s),s,'no-preview');
    assert.equal(view(s).offer.lap,lap);assert.strictEqual(continueTrial(s),s);
    const o=view(s).offer;
    const i=o.candidates.findIndex(c=>c!=='L03');
    const result=use(s,i);assert.ok(result.ok);
    const closed=result.flow;
    assert.equal(view(closed).phase,'confirmed');assert.equal(view(closed).offer,null);
    reject(confirmTrialCard(closed),closed,'no-preview');reject(rerollTrialCard(closed,0),closed,'not-choosing');
    s=continueTrial(closed);
  }
  assert.equal(view(s).phase,'complete');assert.equal(view(s).nextLap,null);
  assert.equal(new Set(view(s).owned).size,4);assert.strictEqual(continueTrial(s),s);
});
test('3-3a actual L03 receipt charges only at confirmation, without executing a race-grid change',()=>{
  const s=make('start'),o=view(s).offer,i=o.candidates.indexOf('L03');
  assert.ok(i>=0);
  const preview=previewTrialCard(s,i);assert.equal(view(preview).remainingRerolls,4);
  const x=confirmTrialCard(preview);assert.ok(x.ok);
  assert.equal(x.receipt.spentRerolls,4);assert.equal(x.receipt.gridPlan.order[2],'car-0');
  assert.equal(view(x.flow).remainingRerolls,0);
  assert.equal(view(make('start')).remainingRerolls,4);
});
