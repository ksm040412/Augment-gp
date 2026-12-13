// 1단계 주행 수치 측정 (개발용). 실행: node tools/measure.mjs
// PRD 3쪽 기준(0→100 약 3초, 250→100 약 2초, 최고 300km/h)과 하버 링 랩 시간(2쪽 목표 40~50초)을 출력한다.
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createCar, stepCar, forwardSpeed } from '../js/sim/car.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P, DT } from '../js/sim/params.js';
import { createTestDriver } from '../tests/helpers/driver.mjs';

const kmh = (v) => v * 3.6;
function timeUntil(from, input, cond, surface = 'asphalt') {
  const c = createCar({ x: 0, y: 0, heading: 0 });
  c.vx = from / 3.6;
  let t = 0;
  while (!cond(c) && t < 120) { stepCar(c, input, P, surface, DT); t += DT; }
  return { t, c };
}
const go = { steer: 0, throttle: 1, brake: 0 };
console.log('[차량]');
console.log(`  0→100km/h  ${timeUntil(0, go, (c) => kmh(forwardSpeed(c)) >= 100).t.toFixed(2)}초 (PRD 약 3초)`);
console.log(`  0→200km/h  ${timeUntil(0, go, (c) => kmh(forwardSpeed(c)) >= 200).t.toFixed(2)}초`);
console.log(`  최고속도   ${kmh(forwardSpeed(timeUntil(0, go, () => false).c)).toFixed(1)}km/h (PRD 300)`);
console.log(`  250→100km/h 제동 ${timeUntil(250, { steer: 0, throttle: 0, brake: 1 }, (c) => kmh(forwardSpeed(c)) <= 100).t.toFixed(2)}초 (PRD 약 2초)`);
const g1 = createCar({ x: 0, y: 0, heading: 0 }); g1.vx = 200 / 3.6;
for (let i = 0; i < 60; i++) stepCar(g1, go, P, 'grass', DT);
console.log(`  잔디: 200km/h에서 가속 유지 1초 뒤 ${kmh(forwardSpeed(g1)).toFixed(0)}km/h`);
const g2 = createCar({ x: 0, y: 0, heading: 0 });
for (let i = 0; i < 180; i++) stepCar(g2, go, P, 'grass', DT);
const g3 = createCar({ x: 0, y: 0, heading: 0 });
for (let i = 0; i < 180; i++) stepCar(g3, { steer: 0, throttle: 0, brake: 1 }, P, 'grass', DT);
console.log(`  잔디 정지에서 3초: 가속 ${g2.x.toFixed(1)}m 전진, 브레이크(후진) ${(-g3.x).toFixed(1)}m 후진, 가속 유지 최고 ${kmh(forwardSpeed(g2)).toFixed(0)}km/h`);

const def = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(def);
let minR = Infinity;
for (let i = 0; i < track.count; i++) minR = Math.min(minR, 1 / Math.abs(track.curvature[i] || 1e-9));
console.log('[하버 링 임시안]');
console.log(`  길이 ${track.length.toFixed(0)}m, 최소 반경 ${minR.toFixed(1)}m, 도로 폭 ${Math.min(...track.hw) * 2}~${Math.max(...track.hw) * 2}m, 잔디 ${track.grass}m`);
const s = createSession(track);
const drive = createTestDriver(track, P);
for (let t = 1; t <= 60 * 200 && s.lap < 3; t++) stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...drive(s) }));
console.log(`  검사용 자동 운전 3랩: ${s.lapTimes.map((x) => x.toFixed(2) + '초').join(', ')} (1랩은 정지 출발 포함), 복구 ${s.recoveries}회`);
