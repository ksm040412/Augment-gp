import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CANONICAL_IDS, MATRIX_SCENARIOS, chooseReplayCard, createReplay,
  inspectInventory, pickerQuery, replayParams,
} from '../tools/verify-ag07-races.mjs';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { powerZonesForTrack } from '../js/sim/track.js';

test('AG07 ten-course regression fixture maps distinct published courses and the approved Harbor scope',()=>{
  const rows=inspectInventory();
  assert.deepEqual(rows.map(x=>x.id),CANONICAL_IDS);
  assert.deepEqual(rows.filter(x=>x.isPractice).map(x=>x.id),CANONICAL_IDS.slice(1));
  assert.equal(rows[0].file,'tracks.json');
  for(const row of rows.slice(1)){
    assert.equal(row.file,'ag07-courses.json');
    assert.equal(row.sceneryFile,'art/ag07/courses/'+row.id+'.glb');
    assert.equal(row.definition.l05PowerZones,undefined);
  }
});

test('AG07 picker contract and replay parameters keep seed controls out of normal links',()=>{
  const standard=pickerQuery('aero-field');
  assert.equal(standard.toString(),'view=3d&race=1&art=ag07&track=aero-field');
  const harder=pickerQuery('lumen-city',{camera:'cockpit',difficulty:'hard'});
  assert.equal(harder.toString(),'view=3d&race=1&art=ag07&track=lumen-city&cam=cockpit&diff=hard');
  assert.throws(()=>pickerQuery('harbor-ring-copy'));
  assert.equal(MATRIX_SCENARIOS.length,3);
  assert.deepEqual(new Set(MATRIX_SCENARIOS.map(s=>s.difficulty)),new Set(['easy','normal','hard']));
  for(const s of MATRIX_SCENARIOS){
    const q=replayParams('harbor-ring',s);
    assert.equal(q.get('seasonSeed'),String(s.gridSeed));
    assert.equal(q.get('launchSeed'),String(s.launchSeed));
    assert.equal(q.get('round'),null);
  }
});

test('AG07 model starts official Harbor with seven AI receipts and nine practice models without selection',()=>{
  const scenario=MATRIX_SCENARIOS[0];
  for(const c of inspectInventory()){
    const {drive,launch}=createReplay(c,scenario);
    assert.equal(launch.goTick,360);
    assert.equal(drive.race.tick,0);
    if(c.isPractice){
      assert.equal(drive.selection,null);
      assert.equal(opponentAugmentReport(drive.race),null);
      assert.equal(powerZonesForTrack(drive.race.track),null);
    } else {
      const start=drive.selection.snapshot();
      assert.equal(start.offer.lap,1);
      assert.equal(chooseReplayCard(start.offer),'L05');
      assert.equal(opponentAugmentReport(drive.race).receipts.length,7);
      assert.equal(powerZonesForTrack(drive.race.track).length,2);
    }
  }
});

test('AG07 regression picker never fabricates a card, recovers a short deck or mixes tiers',()=>{
  const natural={recovery:null,tier:'legendary',candidates:['L03','L02','L07']};
  assert.equal(chooseReplayCard(natural),'L02');
  assert.equal(chooseReplayCard({...natural,candidates:['L07','L03','L05']}),'L05');
  assert.throws(()=>chooseReplayCard({...natural,candidates:['L03','L02']}));
  assert.throws(()=>chooseReplayCard({...natural,candidates:['C01','L07','L05']}));
  assert.throws(()=>chooseReplayCard({...natural,candidates:['L05','L05','L06']}));
  assert.throws(()=>chooseReplayCard({...natural,recovery:{policy:'blocked'}}));
});
