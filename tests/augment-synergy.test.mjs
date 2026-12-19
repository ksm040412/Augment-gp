import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createTrialSelection,openTrialOffer,confirmTrialOffer,TRIAL_SELECTION_LAPS} from '../js/sim/augment-selection.js';
import {TRIAL_AUGMENTS} from '../js/sim/augment-catalog.js';
import {SYNERGY_RECIPES,createSynergyState,recordSynergyReceipt,endSynergyRace,synergyView,previewSynergyChoice} from '../js/sim/augment-synergy.js';

const raceId='synergy-fixture', player='car-0', rival='car-1';
const start = cardIds => createSynergyState({raceId,carIds:[player,rival],cardIds});
const receipt = (cardId,lap,carId=player,extra={}) => ({raceId,carId,lap,cardId,offerId:carId+'/'+lap,...extra});
function equip(cards,state=start(),carId=player) {
  for(const [i,id] of cards.entries()){
    const out=recordSynergyReceipt(state,receipt(id,TRIAL_SELECTION_LAPS[i],carId));
    assert.equal(out.ok,true, out.error);
    state=out.state;
  }
  return state;
}

test('the 33 recipe IDs and nested alternatives match canonical documents in tie-break order',()=>{
  const md=readFileSync(new URL('../docs/SYNERGIES.md',import.meta.url),'utf8');
  const catalogs=[['계열','family',10],['특수','special',15],['궁극','ultimate',8]];
  const ids=value=>value.match(/(?<![A-Za-z0-9])[CRL]\d\d(?![A-Za-z0-9])/g);
  for(const [kr,type,n] of catalogs){
    const rows=[...md.split('## '+kr+' '+n+'종\n')[1].split('\n## ')[0].matchAll(/^\*\*(.+?)\*\* (.+?) — /gm)];
    assert.equal(rows.length,n);
    const recipes=SYNERGY_RECIPES.filter(x=>x.type===type);
    assert.equal(recipes.length,n);
    assert.deepEqual(recipes.map(x=>x.label),rows.map(r=>r[1]));
    assert.deepEqual(recipes.map(x=>x.members??x.slots),
      rows.map(r=>type==='family'?ids(r[2]):r[2].split(' + ').map(ids)));
  }
  assert.equal(new Set(SYNERGY_RECIPES.map(x=>x.id)).size,33);
});

test('vehicle-scoped committed receipts, no look-ahead, idempotent accepted replay',()=>{
  const original=start();
  const partial=equip(['L02','R01'],original);
  const state=equip(['L04','R05'],partial,rival);
  assert.deepEqual(synergyView(original,player).matches,[]);
  assert.deepEqual(synergyView(state,player).specialCandidates,['chain-pass']);
  assert.deepEqual(synergyView(state,rival).specialCandidates,['redzone']);
  assert.equal(synergyView(state,'car-2'),null);
  for(const bad of [
    receipt('R07',5,player,{raceId:'prior-race'}),
    receipt('R07',5,'car-2'),
    receipt('R07',5,player,{source:'borrowed'}),
    receipt('R07',5,player,{source:'copy'}),
    receipt('R07',5,player,{source:'carry-over'}),
    receipt('R07',5,player,{active:false}),
    receipt('R07',7),
    receipt('R07',3),
    receipt('R01',5),
    receipt('L05',5),
    receipt('R07',5,player,{offerId:''}),
  ]) {
    const out=recordSynergyReceipt(state,bad);
    assert.equal(out.ok,false,JSON.stringify(bad)); assert.equal(out.state,state);
  }
  assert.deepEqual(recordSynergyReceipt(state,receipt('R01',3)),{ok:true,state});
  assert.throws(()=>state.cars[player].push(receipt('R07',5)),TypeError);
  assert.throws(()=>synergyView(state,player).matches[0].ingredients.pop(),TypeError);
});

test('preview respects required slots, starts at upcoming lap, and leaves state untouched',()=>{
  const state=equip(['R02','R07']);
  assert.equal(previewSynergyChoice(state,player,'R15'),null);
  assert.equal(previewSynergyChoice(state,player,'R02'),null);
  const overlap=previewSynergyChoice(state,player,'L02');
  assert.equal(overlap.familyCandidate,'overtaking');
  assert.equal(overlap.ultimateCandidate,null); // alternatives don't replace required R01
  const chosen=recordSynergyReceipt(state,receipt('L02',5)).state;
  const fourth=previewSynergyChoice(chosen,player,'R01');
  assert.equal(fourth.ultimateCandidate,'hunting-season');
  assert.equal(fourth.matches.find(x=>x.id==='hunting-season').completedLap,7);
  assert.equal(synergyView(chosen,player).ultimateCandidate,null);
  assert.equal(previewSynergyChoice(recordSynergyReceipt(chosen,receipt('R01',7)).state,player,'R22'),null);
});

test('earlier family wins; on the same acquisition document order wins',()=>{
  const ids=['C03','C05','C13','C17'];
  assert.equal(synergyView(equip(['C03','C17','C13','C05'],start(ids)),player).familyCandidate,'defense');
  const view=synergyView(equip(['C17','C13','C05','C03'],start(ids)),player);
  assert.equal(view.familyCandidate,'cornering');
  assert.deepEqual(view.matches.filter(r=>r.type==='family').map(r=>r.completedLap),[7,7]);
});

test('evolved card metadata does not replace or duplicate a base identity',()=>{
  const state=equip(['L02','R01']);
  const next=recordSynergyReceipt(state,receipt('R07',5,player,{evolved:true,effectVariant:'example'}));
  assert.equal(next.ok,true);
  assert.deepEqual(synergyView(next.state,player).owned,['L02','R01','R07']);
  assert.equal(synergyView(next.state,player).ultimateCandidate,'hunting-season');
  assert.equal(recordSynergyReceipt(next.state,receipt('R01',7,player,{evolved:true})).ok,false);
  assert.equal(recordSynergyReceipt(next.state,receipt('R01-evolved',7)).ok,false);
});

test('retired pit and tire-dependent matches are not surfaced as candidates',()=>{
  const state=equip(['L10','L11','C11','C10'],start(['L10','L11','C11','C10']));
  const view=synergyView(state,player);
  assert.deepEqual(view.matches.find(x=>x.id==='fireworks').ingredients,['L10','L11','C11']);
  assert.equal(view.matches.find(x=>x.id==='pit-miracle').blockedBy,'retired-pit');
  assert.equal(view.matches.find(x=>x.id==='tires').blockedBy,'tire-dependent');
  assert.equal(view.ultimateCandidate,null);
  assert.deepEqual(view.specialCandidates,[]);
  assert.equal(view.familyCandidate,null);
});

test('end race clears every vehicle; stale receipts cannot contaminate a new lifecycle',()=>{
  const race=equip(['R01'],equip(['C01']),rival);
  const ended=endSynergyRace(race);
  assert.deepEqual(synergyView(ended,player).owned,[]);
  assert.deepEqual(synergyView(ended,rival).owned,[]);
  assert.equal(endSynergyRace(ended),ended);
  assert.equal(previewSynergyChoice(ended,player,'C01'),null);
  assert.equal(recordSynergyReceipt(ended,receipt('C01',1)).ok,false);
  const reset=createSynergyState({raceId:'fresh-race',carIds:[player,rival]});
  assert.equal(recordSynergyReceipt(reset,receipt('C01',1)).ok,false);
});

test('reads a real trial selector receipt without copying its RNG or changing its output',()=>{
  const begin=createTrialSelection({raceId,seed:47,carIds:[player,rival]});
  const context={preStart:true};
  const offered=openTrialOffer(begin,{raceId,carId:player,lap:1,context});
  assert.equal(offered.ok,true);
  const cardId=offered.offer.candidates[0];
  const confirmed=confirmTrialOffer(offered.state,{raceId,carId:player,lap:1,offerId:offered.offer.id,cardId,context});
  assert.equal(confirmed.ok,true);
  const state=recordSynergyReceipt(start(Object.keys(TRIAL_AUGMENTS)),confirmed.receipt);
  assert.equal(state.ok,true);
  assert.deepEqual(synergyView(state.state,player).owned,confirmed.state.cars[player].owned);
  assert.deepEqual(synergyView(state.state,rival).owned,confirmed.state.cars[rival].owned);
  assert.deepEqual(begin.cars[player].owned,[]);
});
