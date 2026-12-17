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

// 같은 8대 경기에서 두 집계를 동시에 기록한다. 플레이어 대역을 빼도 실제 교통은 바뀌지 않는다.
function monitor(race, cars) {
  const history = cars.map(() => ({ ticks: 0, front: null, pass: null, moving: false }));
  // 계획한 추월의 성공과 별개로, 누적 진행 거리 기준 앞뒤가 7m 이상 완전히 바뀐 쌍을 센다.
  const order = new Map();
  let swaps = 0;
  let train = 0, longest = 0, parallel = 0, attempts = 0, passed = 0, grass = 0, stops = 0;
  let cornerAttempts = 0, cornerPassed = 0;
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
      const ahead = other => deltaS(track, s.s, other.session.s);
      if (h.pass) {
        const other = race.byId[h.pass];
        if (!other.finished && ahead(other) < -7) { passed++; if (h.corner) cornerPassed++; h.pass = null; }
        else if (plan.target !== h.pass || plan.mode !== 'pass') h.pass = null;
      }
      if (!h.pass && included.has(plan.target) && plan.mode === 'pass' && !plan.dodge && !plan.crawl && ahead(race.byId[plan.target]) > 0) {
        attempts++;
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
      h.front = front;
      return front;
    });
    if (fronts.some(i => i >= 0 && fronts[i] >= 0)) train++;
    if (together) parallel++;
  }
  function report() {
    const sum = fn => cars.reduce((n,c) => n + fn(c), 0);
    const laps = cars.flatMap(c => c.session.lapTimes.slice(1));
    return { n: cars.length, train: seconds(train), longest: seconds(longest), attempts, passed, cornerAttempts, cornerPassed,
      swaps, parallel: seconds(parallel), contacts: race.contact.log.filter(e => e.type === 'start' && included.has(e.a) && included.has(e.b)).length, spins: sum(c => c.spin.count),
      stops, grass, recoveries: sum(c => c.session.recoveries), finished: cars.filter(c => c.finished).length,
      lap: +(laps.reduce((a,b) => a + b, 0) / laps.length).toFixed(3) };
  }
  return { observe, report };
}

const cases = [[1, 'normal'], [3, 'hard']];
if (process.argv.includes('--reverse')) cases.push([1, 'normal', [...'7654321'].map(i => 'car-' + i)], [3, 'hard', [...'7654321'].map(i => 'car-' + i)]);
if (process.argv.includes('--mixed')) cases.push([1, 'normal', [...'5472163'].map(i => 'car-' + i)]);
for (const [round, diff, order] of cases) {
  const race = createRace(track, { seed: 1, order });
  const cars = race.cars;
  for (const c of cars) {
    const team = teamOf(c.id);
    setDriver(race, c.id, createAiDriver(c.id, track, { pace: team ? aiPace(team.tier, round, diff) : 1, style: process.argv.includes('--no-styles') ? null : team?.style }));
  }
  const all = monitor(race, cars);
  const rivals = monitor(race, cars.filter(c => !c.isPlayer));
  while (race.finishOrder.length < 8 && race.tick < 36000) {
    stepRace(race);
    if (race.tick <= goTickOf()) continue;
    all.observe();
    rivals.observe();
  }
  console.log({ round, diff, order, all: all.report(), rivals: rivals.report() });
}
