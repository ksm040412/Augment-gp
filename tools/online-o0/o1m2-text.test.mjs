// 그리드 계약 문구: 온라인은 실제 출발 순위, 싱글 문구와 다른 카드는 그대로
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onlineCardText} from '../../js/online/o1-augments.js';
import {selectionEffectLines} from '../../js/ui/race-augment-selection.js';
import {CARDS} from './o1m2-same.mjs';
test('그리드 계약은 내 출발 순위로 보이고 나머지 문구는 바뀌지 않는다',()=>{
  const line=selectionEffectLines(CARDS.L03,'candidate')[0];
  assert.match(line,/^출발 전 8위 → 3위/);assert.match(CARDS.L03.desc,/^출발 전 8위에서 3위로/,'싱글 문구 그대로');
  assert.match(onlineCardText('L03',line,{position:7}),/^출발 전 7위 → 3위/);assert.match(onlineCardText('L03',CARDS.L03.desc,{position:7}),/^출발 전 7위에서 3위로.*먼저 확정한 사람이 3위, 나중에 확정한 사람이 4위로 가요\.$/);assert.doesNotMatch(onlineCardText('L03',line,{position:7}),/먼저 확정/);
  assert.equal(onlineCardText('L03',line,{position:8}),line);
  for(const c of Object.values(CARDS))if(c.id!=='L03')for(const text of [c.desc,...selectionEffectLines(c,'candidate')])assert.equal(onlineCardText(c.id,text,{position:7}),text);
});
