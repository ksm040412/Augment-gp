import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createRace, RIVAL_IDS, setDriver, stepRace } from '../js/sim/race.js';
import { aiPace, teamOf } from '../js/sim/teams.js';
import { racePaces, raceStyles } from '../js/ui/race-setup.js';
import { createRaceLoop } from '../js/sim/race-loop.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const v = (s, forward, lateral = 0) => ({ ...poseAt(track, s), s, forward, lateral, yaw: 0 });
const neighbor = (id, ds, lateral, speed) => ({
  id, ds, space: Math.sign(ds) * Math.max(0, Math.abs(ds) - 4.9), lateral, speed, aligned: true, rate: speed, rel: 0,
});
const planFor = (style, frames) => {
  const d = createAiDriver('car-2', track, { style });
  return frames.map((frame, i) => {
    const input = { tick: i + 1, ...frame };
    const a = d.peek(input), b = d.peek(input);
    assert.deepEqual(a, b);
    d.commit();
    return { input: a, plan: d.plan };
  });
};
const seq = (n, frame) => Array(n).fill(frame);
const firstPass = results => results.findIndex(({ plan }) => plan.mode === 'pass') + 1;
const pick = (leave, lead, ...other) => ({ state: leave, lead, traffic: [lead, ...other] });

test('2-3b-2d 직선에서 같은 추월 기회를 공격형은 빠르게 보고, 균형형은 기존과 비트까지 같다', () => {
  const frames = seq(55, pick(v(100, 38), neighbor('car-4', 24, 0, 31)));
  const base = planFor(null, frames);
  assert.deepEqual(planFor('balanced', frames), base);
  assert.deepEqual(planFor('constructor', frames), base);
  const attack = planFor('attack', frames);
  assert.equal(firstPass(attack), 8);
  assert.equal(firstPass(base), 30);
  assert.deepEqual(attack.slice(0, 7), base.slice(0, 7));
  assert.deepEqual(planFor('reserved', frames), base);
});

test('2-3b-2d 빠른 판단에도 동속 대열·제동 구간·양쪽 점유·뒤 고속차면 일찍 들어가지 않는다', () => {
  const lead = neighbor('car-4', 24, 0, 32);
  const center = v(100, 38);
  const left = neighbor('car-1', -18, -3, 53), right = neighbor('car-3', -19, 3, 53);
  assert.equal(firstPass(planFor('attack', seq(25, pick(center, lead, left, right)))), 0);
  assert.equal(firstPass(planFor('attack', seq(45, pick(v(990, 38), lead)))), 0);
  const same = pick(center, neighbor('car-4', 24, 0, 38));
  assert.equal(firstPass(planFor('attack', seq(45, same))), 0);
});

test('2-3b-2d 신중형은 같은 안전한 출구가 연속 11틱 열린 뒤만 교차 추월, 끊기면 다시 관찰', () => {
  const self = v(1045, 32, -0.4), lead = neighbor('car-4', 15, 1.6, 27);
  const clear = pick(self, lead);
  const covered = pick(self, lead, neighbor('car-1', 1, -3, 30));
  const attack = planFor('attack', [clear]);
  assert.equal(attack[0].plan.exit.kind, 'cutback');
  assert.equal(firstPass(planFor('reserved', seq(11, clear))), 11);
  const r = planFor('reserved', [...seq(10, clear), covered, ...seq(11, clear)]);
  assert.equal(firstPass(r), 22);
  assert.equal(r[21].plan.exit.kind, 'cutback');
  assert.equal(r[21].plan.target, lead.id);
  assert.equal(firstPass(planFor('attack', seq(30, covered))), 0);
});

test('2-3b-2d 성향은 속도 계수·난이도와 별개이고 사람에게 붙지 않는다', () => {
  const expected = ['balanced','attack','reserved','attack','balanced','attack','reserved'];
  assert.deepEqual(Object.values(raceStyles()), expected);
  const paces = racePaces({ round: 3, difficulty: 'hard' });
  const loop = createRaceLoop(track, { paces, styles: raceStyles() });
  for (const id of RIVAL_IDS) {
    assert.equal(teamOf(id).style, raceStyles()[id]);
    assert.equal(loop.race.byId[id].driver.pace, paces[id]);
  }
  assert.equal(loop.race.byId['car-0'].driver.type, 'human');
  assert.equal(raceStyles()['car-0'], undefined);
});

test('2-3b-2d 1전 보통 실제 10랩: 팀 속도 그대로, 성향만 바꿔 AI끼리 추월 기회가 생긴다', () => {
  const race = createRace(track, { seed: 1 });
  for (const c of race.cars) {
    const team = teamOf(c.id);
    setDriver(race, c.id, createAiDriver(c.id, track, { pace: team ? aiPace(team.tier, 1, 'normal') : 1, style: team?.style }));
  }
  const attempts = new Set();
  while (race.tick < 36000 && race.finishOrder.length < 8) {
    stepRace(race);
    for (const c of race.cars) {
      const p = c.driver.plan;
      if (!c.isPlayer && p.mode === 'pass' && p.target !== 'car-0' && !p.crawl && !p.dodge) {
        attempts.add(c.id + ':' + p.modeTick);
      }
    }
  }
  assert.ok(attempts.size > 0);
  assert.equal(race.finishOrder.length, 8);
  assert.ok(race.cars.every(c => c.contact.count === 0 && c.spin.count === 0 && c.session.recoveries === 0));
});
