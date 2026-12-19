// Reproduce the known P3 merge blocker without modifying a card or the game.
// Test-only input: a pace-1 AI proxy replaces car-0's controller in both arms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAiDriver } from '../js/sim/ai.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { getRaceResult } from '../js/sim/race-results.js';
import { goTickOf, setDriver, stepRace } from '../js/sim/race.js';
import { buildTrack } from '../js/sim/track.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { raceCardSeed, raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const setup = { round: 3, difficulty: 'hard' };
const launchSeed = 59, raceSeed = 1;
const { lights } = ag07LaunchPlan(new URLSearchParams({ launchSeed: String(launchSeed) }));
assert.equal(goTickOf(lights), 360);

for (const gridSeed of [97, 8843]) for (const selectOpponentAugments of [false, true]) {
  const { order } = raceGridSettings(new URLSearchParams({ seasonSeed: String(gridSeed) }));
  const { race } = createRaceLoop(track, { seed: raceSeed, lights, order, paces: racePaces(setup), styles: raceStyles(),
    selectOpponentAugments, selectionSeed: raceCardSeed(gridSeed, setup.round, launchSeed) });
  setDriver(race, 'car-0', createAiDriver('car-0', track, { pace: 1 }));
  while (race.finishOrder.length < race.cars.length && race.tick < 36000) stepRace(race);
  const result = getRaceResult(race);
  assert.equal(result?.pointsTotal, 39);
  assert.ok(race.cars.every(car => car.finished && car.session.lapTimes.length === 10));
  const previous = new Map(), byPair = new Map();
  let reversals5s = 0;
  for (const pass of race.overtakes.log) {
    const key = [pass.passerId, pass.passedId].sort().join(':');
    const prior = previous.get(key);
    if (prior && prior.passerId !== pass.passerId && pass.tick - prior.tick <= 300) {
      reversals5s++;
      byPair.set(key, (byPair.get(key) ?? 0) + 1);
    }
    previous.set(key, pass);
  }
  console.log(JSON.stringify({ gridSeed, launchSeed, raceSeed, ...setup, selectOpponentAugments,
    finishers: result.entries.length, points: result.pointsTotal, overtakes: race.overtakes.log.length,
    reversals5s, leadingPairs: [...byPair].sort((a, b) => b[1] - a[1]) }));
}
