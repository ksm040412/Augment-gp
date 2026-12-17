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

test('P3 직선 방어도 상대별 관찰과 성향 기준을 기다린다', () => {
  for (const [course, side] of [[track,1],[mirror,-1]]) {
    const v = state(course,650,65), rear = car('rear',-18,0,68);
    for (const [style, entry] of [['attack',6],['balanced',6],[undefined,6],['reserved',11]]) {
      const plans = repeated(course,v,[rear],style,null,entry);
      assert.ok(plans.slice(0,-1).every(p => p.mode === 'line' && p.lane === 0));
      const p = plans.at(-1);
      assert.equal(p.mode, 'defend');
      assert.deepEqual(p.tactic, { id: 'rear', lane: side * 1.5 });
      assert.equal(p.modeTick, entry);
      assert.equal(p.defendRetry, entry + 480);
      assert.equal(p.defenseReady, undefined);
    }
    const marginal = car('rear',-18,0,66.2);
    assert.equal(repeated(course,v,[marginal],'attack',null,6).at(-1).mode, 'defend');
    assert.ok(repeated(course,v,[marginal],'reserved',null,20).every(p => p.mode !== 'defend'));
  }
});

test('P3 직선과 조기 방어에 같은 144틱 실행 한도와 480틱 재시도 제한이 적용된다', () => {
  const straight = state(track,650,65), approach = state(track,734,68);
  const straightRear = car('rear',-18,0,68), approachRear = car('rear',-14,0,69.2);
  for (const [v,rear,other,otherRear,early] of [
    [straight,straightRear,approach,approachRear,false],[approach,approachRear,straight,straightRear,true],
  ]) {
    const active = repeated(track,v,[rear],'attack',null,6).at(-1);
    assert.equal(active.mode, 'defend');
    assert.equal(!!active.tactic.early, early);
    const last = pick(track,v,[rear],'attack',null,active,149);
    assert.equal(last.mode, 'defend');
    assert.equal(last.tactic, active.tactic);
    const expired = pick(track,v,[rear],'attack',null,last,150);
    assert.equal(expired.mode, 'back');
    assert.equal(expired.tactic, null);
    assert.equal(expired.defendRetry, 486);
    const returned = { ...BASE_PLAN, defendRetry: expired.defendRetry };
    const cooling = repeated(track,other,[otherRear],'attack',null,21,returned,465).at(-1);
    assert.equal(cooling.mode, 'line');
    assert.equal(cooling.defenseReady, undefined);
    const reopen = repeated(track,other,[otherRear],'attack',null,6,cooling,486);
    assert.ok(reopen.slice(0,-1).every(p => p.mode === 'line'));
    assert.equal(!!reopen.at(-1).tactic?.early, !early);
    assert.equal(reopen.at(-1).defendRetry, 491 + 480);
  }
});

test('P3 뒤차 교체·소실·옆차·막힌 줄에서는 남은 관찰을 넘기거나 새로 방어하지 않는다', () => {
  const v = state(track,650,65), rear = car('rear',-18,0,68);
  const nearly = repeated(track,v,[rear],'reserved',null,10).at(-1);
  assert.deepEqual(nearly.defenseReady, { id:'rear', ticks:10 });
  const replaced = pick(track,v,[{ ...rear, id:'other' }],'reserved',null,nearly,11);
  assert.equal(replaced.mode, 'line');
  assert.deepEqual(replaced.defenseReady, { id:'other', ticks:1 });
  for (const traffic of [[], [car('rear',-4,0,69)], [{ ...rear, aligned:false }]]) {
    const lost = pick(track,v,traffic,'reserved',null,nearly,11);
    assert.equal(lost.defenseReady, undefined);
    const reobserved = pick(track,v,[rear],'reserved',null,lost,12);
    assert.notEqual(reobserved.mode, 'defend');
    if (reobserved.mode === 'line') assert.deepEqual(reobserved.defenseReady, { id:'rear', ticks:1 });
    else assert.equal(reobserved.defenseReady, undefined); // 옆차 양보에서 복귀를 마친 뒤에만 관찰한다.
  }
  const reset = pick(track,v,[rear],'reserved',null,BASE_PLAN,1);
  assert.equal(reset.defenseReady.ticks, 1);
  const side = car('side',1,3,65);
  const lead = car('front',35,0,50);
  for (const [traffic,front] of [[[rear,side],null],[[rear,lead],lead],[[car('rear',-18,3,68)],null]]) {
    assert.ok(repeated(track,v,traffic,'reserved',front,20).every(p => p.mode !== 'defend'));
  }
  const active = repeated(track,v,[rear],'attack',null,6).at(-1);
  for (const danger of [[rear,side],[car('rear',-AI_PASS.sideLen,0,68)],[]]) {
    const aborted = pick(track,v,danger,'attack',null,active,7);
    assert.equal(aborted.tactic, null);
    assert.equal(aborted.defendRetry, active.defendRetry);
  }
});
