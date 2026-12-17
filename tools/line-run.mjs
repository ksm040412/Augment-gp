// 저장소 루트에서 node tools/line-run.mjs [비교할 소스 루트] > run.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = resolve(process.argv[2] || '.');
const sim = name => import(pathToFileURL(resolve(root, 'js/sim', name + '.js')));
const { buildTrack } = await sim('track');
const { createSession, stepSession, sessionView } = await sim('session');
const { createRace, stepRace, gridSlotStart, setDriver, PLAYER_ID, goTickOf } = await sim('race');
const { createAiDriver } = await sim('ai');
const { aiPace, teamOf } = await sim('teams');
const track = buildTrack(JSON.parse(readFileSync(resolve(root, 'data/tracks.json'))).tracks['harbor-ring']);
const runs = [];
for (const [round, diff] of [[1,'easy'],[1,'normal'],[1,'hard'],[3,'normal'],[3,'hard']]) {
  for (const tier of ['top','mid','low']) {
    const pace = aiPace(tier, round, diff);
    const s = createSession(track, { start: gridSlotStart(track, 1) });
    const driver = createAiDriver(PLAYER_ID, track, { pace });
    const trace = [];
    let grass = 0, wall = 0, flips = 0, sign = 0;
    for (let tick = 1; s.lap < 6 && tick <= 36000; tick++) {
      const state = sessionView(s);
      const f = driver.next({ state, tick });
      if (s.lap === 5) {
        const { s: m, x, y, speed, lateral } = state;
        trace.push([m,x,y,speed*3.6,lateral,f.steer,f.brake,f.throttle].map(n => +n.toFixed(4)));
        if (Math.abs(f.steer) > 0.05) {
          if (sign*f.steer < 0) flips++;
          sign = Math.sign(f.steer);
        }
      }
      stepSession(s, f);
      if (s.surface === 'grass') grass++;
      if (s.wallContact === 0) wall++;
    }
    if (s.lap !== 6) throw Error('DNF');
    runs.push({ round,diff,tier,pace,avg:s.lapTimes.slice(1).reduce((a,b)=>a+b)/5,
      grass,wall,recoveries:s.recoveries,flips,trace });
  }
}
const races = [];
const go = goTickOf();
for (let i=0; i<4; i++) {
  const r = createRace(track);
  for (const c of r.cars) setDriver(r,c.id,createAiDriver(c.id,track,
    { pace: teamOf(c.id) ? aiPace(teamOf(c.id).tier,1,'normal') : 1 }));
  let grass=0, wall=0;
  const start = performance.now();
  while (r.finishOrder.length < 8 && r.tick < 36000) {
    stepRace(r);
    for (const c of r.cars) {
      if (c.session.surface === 'grass') grass++;
      if (r.tick > go && c.session.wallContact === 0) wall++;
    }
  }
  if (r.finishOrder.length !== 8) throw Error('8대 경기 미완주');
  const us = (performance.now()-start)*1000/r.tick;
  const sum = fn => r.cars.reduce((a,c)=>a+fn(c),0);
  races.push({us, ticks:r.tick, order:r.finishOrder, times:r.cars.map(c=>c.finishTime),
    contacts:sum(c=>c.contact.count)/2, spins:sum(c=>c.spin.count), grass, wall, recoveries:sum(c=>c.session.recoveries)});
}
console.log(JSON.stringify({runs,races}));
