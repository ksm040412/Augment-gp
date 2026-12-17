import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { AI_BASIC, AI_PASS, AI_STYLES, BASE_PLAN, planPass } from '../js/sim/ai.js';
import { DEFAULT_CAR } from '../js/sim/params.js';

const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring'];
const track = buildTrack(def);
const mirror = buildTrack({ ...def, controlPoints: def.controlPoints.map(([x,y,w]) => [x,-y,w]) });
const state = (course, s, forward, lateral = 0) => ({ ...poseAt(course, s), s, forward, lateral, yaw: 0 });
const car = (id, ds, lateral, speed) => ({
  id, ds, space: Math.sign(ds) * Math.max(0, Math.abs(ds) - AI_PASS.bodyLength),
  lateral, speed, aligned: true, rel: 0, rate: speed,
});
const pick = (course, v, traffic, style, lead = null, plan = BASE_PLAN, tick = 1) =>
  planPass(course, DEFAULT_CAR, v, traffic, lead, plan, tick, 1, AI_BASIC, AI_PASS, AI_STYLES[style]);
function repeated(course, v, traffic, style, lead, count, plan = BASE_PLAN, firstTick = 1) {
  return Array.from({ length: count }, (_, i) =>
    plan = pick(course, v, traffic, style, lead, plan, firstTick + i));
}

test('2-3b-4 실제 코너 진입 전 접근이 이어질 때만 한 번 안쪽으로 방어한다', () => {
  for (const [course, side] of [[track,1],[mirror,-1]]) {
    const v = state(course, 734, 68);
    const rear = car('rear', -14, 0, 69.2);
    const attack = repeated(course, v, [rear], 'attack', null, 15);
    const balanced = repeated(course, v, [rear], 'balanced', null, 17);
    assert.equal(attack.findIndex(p => p.tactic?.early), 5);
    assert.equal(balanced.findIndex(p => p.tactic?.early), 5);
    assert.ok(attack.slice(5).every(p => p.tactic.lane === side * 1.5));
    assert.ok(repeated(course, v, [rear], 'reserved', null, 20).every(p => p.mode !== 'defend'));
    assert.ok(repeated(course, v, [rear], undefined, null, 20).every(p => !p.tactic?.early));
    // 열린 줄이 닫히면 멈추고, 바로 다시 막지 않는다.
    let p = pick(course, v, [rear, car('side', 2, side * 3, 68)], 'attack', null, attack.at(-1), 16);
    assert.equal(p.tactic, null);
    assert.ok(repeated(course, v, [rear], 'attack', null, 35, p, 17).every(q => q.mode !== 'defend'));
  }
});

test('2-3b-4 앞차 중첩, 나란한 차, 늦게 접근하는 차·제동 중에는 방어를 시작하지 않는다', () => {
  const v = state(track, 734, 68), rear = car('rear', -14, 0, 69.2);
  const front = car('front', 12, 0, 66), brakingLead = car('front', 34, 0, 57);
  for (const [self, traffic, lead] of [
    [v,[rear,front],front], [v,[rear,brakingLead],brakingLead], [v,[car('rear',-5.5,0,69.2)]],
    [v,[car('rear',-14,0,68)]], [v,[car('rear',-14,0,81)]],
    [v,[rear,car('side',-18,3.5,80)]],
    [state(track,815,76),[rear]], [state(track,920,42),[rear]],
  ]) assert.ok(repeated(track,self,traffic,'attack',lead,20).every(p => p.mode !== 'defend'));
  const readiness = repeated(track,v,[rear],'attack',null,5).at(-1);
  const closed = pick(track,v,[rear,front],'attack',front,readiness,6);
  assert.equal(closed.mode, 'line');
  assert.equal(closed.tactic, null);
  const lost = pick(track,v,[],'attack',null,closed,7);
  assert.equal(lost.defenseReady, undefined);
  assert.ok(repeated(track,v,[rear],'attack',null,5,lost,8).every(p => !p.tactic?.early));
});

test('2-3b-4 앞차 가속을 가정해도 이득이 남은 교차 추월만, 연속해서 열린 공간에서 선택한다', () => {
  const v = state(track, 1024, 32.5, -0.4);
  const covered = car('front', 12, 1.5, 28.5);
  const legacy = repeated(track, v, [covered], undefined, covered, 20);
  assert.ok(legacy.every(p => p.mode !== 'pass'));
  const tries = repeated(track, v, [covered], 'attack', covered, 5);
  assert.ok(tries.slice(0,4).every(p => p.mode !== 'pass'));
  assert.equal(tries.at(-1).exit?.kind, 'cutback');
  assert.ok(tries.at(-1).exit.lane < covered.lateral);
  for (const other of [car('side',1,-3,29),car('rear',-17,-3,47)]) {
    assert.ok(repeated(track,v,[covered,other],'attack',covered,15).every(p => p.mode !== 'pass'));
  }
  const same = car('front',12,1.5,v.forward);
  assert.ok(repeated(track,v,[same],'attack',same,20).every(p => p.mode !== 'pass'));
});
