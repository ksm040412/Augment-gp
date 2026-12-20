import test from 'node:test';
import assert from 'node:assert/strict';
import {trialCard} from '../js/sim/augment-catalog.js';
import {selectionEffectLines} from '../js/ui/race-augment-selection.js';
import {ag07AugmentStatus,NO_AUGMENT_STATUS} from '../js/ui/ag07-augment-status.js';
import {createAugmentNoticeState} from '../js/ui/ag07-augment-feedback.js';
import {raceResultAugmentRows} from '../js/ui/race-result-augments.js';
import {makeAG06OwnedIcon} from '../js/ui/ag06-augments.js';
import {choiceNotes} from '../js/ui/ag07-synergy-view.js';

test('normal/adjusted concise offer text reads the right immutable card and stays isolated',()=>{
  const spec={L01:['+15%','+18%'],L04:['10초','12초'],L05:['4초','4.5초'],
    L06:['+35%','+40%'],L08:['−20%','−15%'],L09:['30초 강화 · 15초','32초 강화 · 13초']};
  for(const [id,[oldValue,newValue]] of Object.entries(spec)){
    for(const mode of [null,'reference','candidate','balance']){
      const card=trialCard(id,mode);
      assert.ok(selectionEffectLines(card,mode).join(' ').includes(mode==='candidate'||mode==='balance'?newValue:oldValue),id+' '+mode);
    }
  }
  for(const [id,left,right] of [['L12','+5%','+4%'],['L13','+18%','+21%']]){
    assert.equal(trialCard(id),null);
    assert.ok(selectionEffectLines(trialCard(id,'reference'),'reference').join(' ').includes(left));
    assert.ok(selectionEffectLines(trialCard(id,'candidate'),'candidate').join(' ').includes(right));
  }
});

test('phoenix displays accepted rank and post-cap marginal contributions only',()=>{
  const card=trialCard('L12','candidate');
  const projection=rank=>({progress:[{rank,actualBp:{vmax:200,engineAccel:300},nominalBp:{vmax:1400,engineAccel:2800}}]});
  assert.equal(ag07AugmentStatus(card,projection(null)),NO_AUGMENT_STATUS);
  assert.equal(ag07AugmentStatus(card,projection(8)).stateText,'현재 8위 · 최고속도 +2% · 가속 +3% · 상한 적용');
  const lead=ag07AugmentStatus(card,{progress:[{rank:1,actualBp:{vmax:0,engineAccel:0}}]});
  assert.equal(lead.active,false);
  assert.match(lead.stateText,/1위 · 최고속도 \+0% · 가속 \+0%/);
  assert.equal(ag07AugmentStatus(card,projection(8),{finished:true}),NO_AUGMENT_STATUS);
});

test('turbine renders committed stacks plus intra-stack fraction and emits only its full-stack cue',()=>{
  const card=trialCard('L13','candidate');
  const p={actualBp:{vmax:600,engineAccel:0},nominalBp:{vmax:900,engineAccel:0},stacks:3,maxStacks:7,ticksPerStack:60,chargeTicks:29};
  const status=ag07AugmentStatus(card,{progress:[p]});
  assert.equal(status.stackLabel,'3/7');assert.equal(status.progressValue,48);
  assert.match(status.stateText,/3\/7중첩 · 최고속도 \+6% · 상한 적용 · 다음 중첩 48%/);
  assert.equal(ag07AugmentStatus(card,{progress:[{...p,stacks:7}]}).progressValue,100);
  assert.equal(ag07AugmentStatus(card,{progress:[{...p,chargeTicks:61}]}),NO_AUGMENT_STATUS);
  const queue=createAugmentNoticeState('candidate');
  for(let i=1;i<=7;i++){
    const tick=60*i,kind=i===7?'charge':'effect';
    const cues=queue.take({tick,cursor:i,states:[{id:'L13',benefit:true,ready:i===7}],events:[{id:'L13',kind,tick,sequence:i}]},{live:true});
    assert.equal(cues.length,i===7?1:0);
    if(i===7)assert.match(cues[0].detail,/최대 중첩/);
  }
});

test('settled human and AI archive rows show trial-only card names and local icons, hidden from official',()=>{
  const result={entries:[{carId:'car-0',rank:2,augments:['L12']},{carId:'car-1',rank:1,augments:['L13']}]};
  const rows=raceResultAugmentRows(result,'car-0',false,true,null,'candidate');
  assert.deepEqual(rows.map(x=>[x.player,x.cards[0].name]),[[true,'불사조'],[false,'무한 동력']]);
  for(const {cards:[card]} of rows){
    const icon=makeAG06OwnedIcon({createElement:()=>({})},card);
    assert.match(icon.src,new RegExp('/art/ag07/legendary-trial-icons/augment-'+card.id.toLowerCase()+'\\.svg$'));
  }
  assert.equal(raceResultAugmentRows(result,'car-0',false,true).length,0);
  const detail=choiceNotes({progress:[{id:'growth',type:'family',label:'대기만성',have:1,need:2,missing:['L13/L05']}]});
  assert.match(detail.rows[0].materials,/무한 동력 또는 파워 뱅크/);
});
