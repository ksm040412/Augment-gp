import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { AG06_RARITIES } from '../js/ui/ag06-augments.js';
import { raceResultAugmentRows } from '../js/ui/race-result-augments.js';

const entry = (carId, rank, augments) => Object.freeze({ carId, rank, augments: Object.freeze(augments) });
const result = (...entries) => Object.freeze({ entries: Object.freeze(entries), pointsTotal: 39 });

test('final AI combinations read only recorded IDs in official rank/acquisition order', () => {
  const final = result(entry('car-4', 1, ['R01', 'L05', 'C04']), entry('car-0', 2, ['L03']),
    entry('car-2', 3, ['C04', 'C04', 'L04', 'r01', 'constructor', null, '<img>']), entry('car-1',4,[]));
  const before = JSON.stringify(final);
  const rows = raceResultAugmentRows(final, 'car-0');
  assert.deepEqual(rows.map(({carId, rank, player, name, cards}) =>
    [carId, rank, player, name, cards.map(c => [c.id, c.name, c.tierLabel])]), [
    ['car-4', 1, false, '스톰페더', [['R01', '추월 본능', '희귀'], ['L05', '파워 뱅크', '전설'], ['C04', '카본 브레이크', '일반']]],
    ['car-0', 2, true, '내 차', [['L03', '그리드 계약', '전설']]],
    ['car-2', 3, false, '아이언헤론', [['C04', '카본 브레이크', '일반']]],
    ['car-1', 4, false, '크레스트윈드', []],
  ]);
  assert.equal(JSON.stringify(final), before);
  assert.ok(Object.isFrozen(rows) && rows.every(r => Object.isFrozen(r) && Object.isFrozen(r.cards) && r.cards.every(Object.isFrozen)));
});

test('incomplete, player-only, no ownership, and foreign invalid records cannot expose a rival panel', () => {
  assert.deepEqual(raceResultAugmentRows(null, 'car-0'), []);
  assert.deepEqual(raceResultAugmentRows(result(entry('car-0', 1, ['C07']), entry('car-1', 2, [])), 'car-0'), []);
  assert.deepEqual(raceResultAugmentRows(result(entry('car-1', 1, ['L04', 'constructor'])), 'car-0'), []);
  assert.deepEqual(raceResultAugmentRows(result({carId: 'car-1', rank:1, offer:['L02']}), 'car-0'), []);
});

test('all seventeen cards have a known written rarity and bundled AG06 icon', () => {
  for (const [id, card] of Object.entries(TRIAL_AUGMENTS)) {
    const rows = raceResultAugmentRows(result(entry('car-7', 1, [id])), 'car-0');
    assert.deepEqual(rows[0].cards[0], {id, name:card.name, tier:card.tier, tierLabel:AG06_RARITIES[card.tier].label});
    assert.ok(existsSync(new URL('../art/ag06/icons/augment-' + id.toLowerCase() + '.svg', import.meta.url)), id);
  }
  assert.equal(Object.keys(TRIAL_AUGMENTS).length, 17);
});

test('settled Stage 4 combinations recognize only recorded catalog IDs, including the three new cards', () => {
  const final = result(entry('car-1', 1, ['L04', 'C06', 'R05', 'C06', 'R23', 'constructor']));
  assert.deepEqual(raceResultAugmentRows(final, 'car-0'), []);
  const [row] = raceResultAugmentRows(final, 'car-0', true);
  assert.deepEqual(row.cards.map(({id, tier}) => [id, tier]), [['L04','legendary'], ['C06','common'], ['R05','rare']]);
});
