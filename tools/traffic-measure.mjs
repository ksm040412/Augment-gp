// 검사용 정의는 PROGRESS.md 참고. 비교 버전의 저장소 루트에서 같은 스크립트를 실행한다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const sim = name => import(pathToFileURL(resolve('js/sim', name + '.js')));
const { buildTrack, deltaS } = await sim('track');
const { createRace, stepRace, setDriver, goTickOf, validProgress } = await sim('race');
const { createAiDriver } = await sim('ai');
const { teamOf, aiPace } = await sim('teams');
const track = buildTrack(JSON.parse(readFileSync('data/tracks.json')).tracks['harbor-ring']);
const seconds = ticks => +(ticks / 60).toFixed(2);
const pairKey = (a, b) => [a, b].sort().join(':');
const count = (map, key) => { map[key] = (map[key] || 0) + 1; };

// 같은 8대 경기에서 두 집계를 동시에 기록한다. 플레이어 대역을 빼도 실제 교통은 바뀌지 않는다.
function monitor(race, cars) {
  const history = cars.map(() => ({ ticks: 0, front: null, pass: null, moving: false, tactic: null }));
  // 계획한 추월의 성공과 별개로, 누적 진행 거리 기준 앞뒤가 7m 이상 완전히 바뀐 쌍을 센다.
  const order = new Map();
  let swaps = 0;
  let train = 0, longest = 0, parallel = 0, attempts = 0, passed = 0, grass = 0, stops = 0;
  let cornerAttempts = 0, cornerPassed = 0, pursuit = 0;
  const defenseEvents = [];
  const defensePairs = {}, attemptsByStyle = {}, defenseByStyle = {}, pursuitsByPair = {};
  const included = new Set(cars.map(c => c.id));
  function observe() {
    let together = false;
    const distance = cars.map(c => validProgress(race, c));
    const fronts = cars.map((c, i) => {
      if (c.finished) return -1;
      const h = history[i], s = c.session, plan = c.driver.plan;
      const speed = Math.hypot(s.car.vx, s.car.vy);
      if (speed > 5) h.moving = true;
      if (speed < 1 && h.moving) { stops++; h.moving = false; }
      if (s.surface === 'grass') grass++;
      const defense = plan.mode === 'defend' && included.has(plan.tactic?.id) ? plan.tactic.id : null;
      if (defense && defense !== h.tactic) {
        defenseEvents.push([c.id, defense, race.tick, +s.s.toFixed(2), !!plan.tactic.early]);
        count(defensePairs, pairKey(c.id, defense));
        count(defenseByStyle, teamOf(c.id)?.style ?? 'proxy');
      }
      h.tactic = defense;
      const ahead = other => deltaS(track, s.s, other.session.s);
      if (h.pass) {
        const other = race.byId[h.pass];
        if (!other.finished && ahead(other) < -7) { passed++; if (h.corner) cornerPassed++; h.pass = null; }
        else if (plan.target !== h.pass || plan.mode !== 'pass') h.pass = null;
      }
      if (!h.pass && included.has(plan.target) && plan.mode === 'pass' && !plan.dodge && !plan.crawl && ahead(race.byId[plan.target]) > 0) {
        attempts++;
        count(attemptsByStyle, teamOf(c.id)?.style ?? 'proxy');
        h.corner = !!plan.exit;
        if (h.corner) cornerAttempts++;
        h.pass = plan.target;
      }
      let front = -1, nearest = Math.min(40, speed);
      cars.forEach((other, j) => {
        if (i === j || other.finished) return;
        const ds = ahead(other), lat = Math.abs(s.lateral - other.session.lateral);
        if (i < j && Math.abs(distance[i] - distance[j]) >= 7) {
          const key = i * cars.length + j;
          const sign = Math.sign(distance[i] - distance[j]);
          if (order.get(key) === -sign) swaps++;
          order.set(key, sign);
        }
        if (Math.abs(ds) < 5 && lat >= 1.95 && speed >= 5) together = true;
        if (ds >= 5 && ds <= nearest && lat < 2.4) { nearest = ds; front = j; }
      });
      h.ticks = front < 0 ? 0 : h.front === front ? h.ticks + 1 : 1;
      longest = Math.max(longest, h.ticks);
      if (front >= 0) {
        pursuit++;
        const k = c.id + '>' + cars[front].id;
        const p = pursuitsByPair[k] ??= { ticks: 0, longest: 0 };
        p.ticks++;
        p.longest = Math.max(p.longest, h.ticks);
      }
      h.front = front;
      return front;
    });
    if (fronts.some(i => i >= 0 && fronts[i] >= 0)) train++;
    if (together) parallel++;
  }
  function report() {
    const sum = fn => cars.reduce((n,c) => n + fn(c), 0);
    const laps = cars.flatMap(c => c.session.lapTimes.slice(1));
    const confirmed = race.overtakes.log.filter(e => included.has(e.passerId) && included.has(e.passedId));
    const confirmedByPair = {}, confirmedByStyle = {}, previous = {};
    let rapidReversals = 0;
    for (const e of confirmed) {
      const k = pairKey(e.passerId, e.passedId), last = previous[k];
      count(confirmedByPair, k);
      count(confirmedByStyle, teamOf(e.passerId)?.style ?? 'proxy');
      if (last && e.passerId !== last.passerId && e.tick - last.tick <= 5 * 60) rapidReversals++;
      previous[k] = e;
    }
    const contacts = race.contact.log.filter(e => e.type === 'start' && included.has(e.a) && included.has(e.b));
    const topPursuit = Object.entries(pursuitsByPair).sort((a,b) => b[1].longest - a[1].longest).slice(0, 3)
      .map(([pair, p]) => ({ pair, total: seconds(p.ticks), longest: seconds(p.longest) }));
    return { n: cars.length, train: seconds(train), longest: seconds(longest), attempts, passed, cornerAttempts, cornerPassed,
      confirmed: confirmed.length, uniquePassingPairs: Object.keys(confirmedByPair).length,
      repeatPairPasses: confirmed.length - Object.keys(confirmedByPair).length, rapidReversals,
      defenses: Object.values(defensePairs).reduce((a,b) => a + b, 0),
      confirmedByPair, confirmedByStyle, defenseEvents, defensePairs, defenseByStyle, attemptsByStyle,
      confirmedEvents: confirmed.map(e => [e.passerId, e.passedId, e.lap, e.tick]),
      swaps, parallel: seconds(parallel), pursuit: seconds(pursuit), topPursuit,
      contacts: contacts.length, contactEvents: contacts.map(e => [e.a, e.b, e.tick, e.impulse]), spins: sum(c => c.spin.count),
      stops, grass, recoveries: sum(c => c.session.recoveries), finished: cars.filter(c => c.finished).length,
      lap: laps.length ? +(laps.reduce((a,b) => a + b, 0) / laps.length).toFixed(3) : null };
  }
  return { observe, report };
}

const cli = new Set(process.argv.slice(2));
const toOrder = order => [...order].map(i => 'car-' + i);
const difficulties = ['easy', 'normal', 'hard'];
// These are test orders only. The eighth slot remains the pace-1 player proxy.
const orders = ['1234567', '7654321', '1324657', '3142657', '2416357', '5472163'];
const selected = process.argv.find(a => a.startsWith('--cases='));
const seasonArg = process.argv.find(a => a.startsWith('--season-seeds='));
const standard = [1,2,3].flatMap(r => difficulties.map(d => [r,d,orders[0]]));
let cases;
if (seasonArg) {
  if (selected || ['--matrix','--all-grids','--reverse','--mixed'].some(flag => cli.has(flag))) {
    throw new Error('--season-seeds already runs the same nine round/difficulty combinations for each grid');
  }
  const seeds = seasonArg.slice('--season-seeds='.length).split(',');
  if (seeds.some(s => !s.length || s.length > 10 || /[^0-9]/.test(s) || +s > 0xffffffff) || new Set(seeds.map(Number)).size !== seeds.length)
    throw new Error('Provide distinct numeric 32-bit season seeds');
  const { createSeasonGrid } = await sim('season-grid');
  cases = [[null, orders[0]], ...seeds.map(s => [+s, createSeasonGrid(+s).map(id => id.slice(4)).join('')])]
    .flatMap(([seed, key]) => standard.map(([round, diff]) => [round, diff, key, seed]));
} else if (selected) {
  cases = selected.slice(8).split(',').map(value => {
    const [round, diff, key = orders[0]] = value.split(':');
    if (!['1','2','3'].includes(round) || !difficulties.includes(diff) ||
        !/^[1-7]{7}$/.test(key) || new Set(key).size !== 7) throw new Error('Invalid case: ' + value);
    return [Number(round), diff, key];
  });
} else if (cli.has('--matrix')) {
  cases = [...standard];
  cases.push(...orders.slice(1).flatMap(order => [[1,'normal',order],[3,'hard',order]]));
  // Optional stress run covers every round and difficulty, not just diagnostic slices.
  if (cli.has('--all-grids')) cases = orders.flatMap(order => [1,2,3].flatMap(r => difficulties.map(d => [r,d,order])));
} else {
  cases = [[1,'normal',orders[0]],[3,'hard',orders[0]]];
  if (cli.has('--reverse')) cases.push([1,'normal',orders[1]],[3,'hard',orders[1]]);
  if (cli.has('--mixed')) cases.push([1,'normal',orders.at(-1)]);
}
for (const [round, diff, key, seasonSeed] of cases) {
  const race = createRace(track, { seed: 1, order: toOrder(key) });
  const cars = race.cars;
  for (const c of cars) {
    const team = teamOf(c.id);
    setDriver(race, c.id, createAiDriver(c.id, track, { pace: team ? aiPace(team.tier, round, diff) : 1, style: cli.has('--no-styles') ? null : team?.style }));
  }
  const all = monitor(race, cars);
  const rivals = monitor(race, cars.filter(c => !c.isPlayer));
  // Give slow/stuck cars time to complete; never infer a finish when the cap is reached.
  while (race.finishOrder.length < 8 && race.tick < 36000) {
    stepRace(race);
    if (race.tick <= goTickOf()) continue;
    all.observe();
    rivals.observe();
  }
  const result = { round, diff, order: key, ...(seasonArg ? { seasonSeed, grid: seasonSeed === null ? 'fixed' : 'seeded' } : {}), all: all.report(), rivals: rivals.report() };
  console.log(cli.has('--json') ? JSON.stringify(result) : result);
}
