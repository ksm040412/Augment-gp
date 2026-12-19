// 파손 단계별 실제 성능 측정 (제안 수치 비교용). 화면 없이 Node 로 실행: node tools/damage-measure.mjs
// 하버 링, AI 1대(car-0)의 2랩째(플라잉 랩) 시간과 최고속도를 파손 없음과 비교한다.
// 다른 7대는 멈춘 고스트로 두어 충돌·주변 차 요약에서 뺀다(교통 영향 없음, car-0 만 측정).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const sim = (name) => import(pathToFileURL(resolve('js/sim', name + '.js')));
const { buildTrack } = await sim('track');
const { createRace, stepRace, setDriver } = await sim('race');
const { createAiDriver } = await sim('ai');
const { createHumanDriver } = await sim('drivers');
const { enableDamage, applyDamage, performanceOf, DAMAGE_TRIAL, damageTrialOptions, DAMAGE_PARTS, DAMAGE_PART_LABELS, stageOf } = await sim('damage');
const track = buildTrack(JSON.parse(readFileSync('data/tracks.json')).tracks['harbor-ring']);

const config = { ...DAMAGE_TRIAL, ...damageTrialOptions(process.argv.includes('--10') ? 'soft' : 'control') };
function run(parts) {
  const r = createRace(track, { startLights: false, laps: 2 });
  for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, {}), { log: false });
  enableDamage(r, config);
  for (const [p, v] of Object.entries(parts)) applyDamage(r, 'car-0', p, v);
  // car-0 만 달린다: 나머지 7대는 경기 시작 즉시 완주 처리 대신 한참 뒤에 두고 멈춤 운전자로 둔다
  for (const c of r.cars.filter((x) => x.id !== 'car-0')) { setDriver(r, c.id, createHumanDriver(c.id), { log: false }); c.ghost = { since: 0, until: 1e12, max: 1e12 }; } // 고스트는 충돌·주변 차 요약에서 빠진다(측정 전용)
  const me = r.byId['car-0'];
  let lap1 = null, top = 0, n = 0;
  while (!me.finished && n < 60 * 300) {
    stepRace(r); n += 1;
    const s = me.session;
    if (lap1 === null && s.lap >= 1) lap1 = s.lapStart;
    if (lap1 !== null) top = Math.max(top, Math.hypot(s.car.vx, s.car.vy));
  }
  return { lap: me.finished ? me.finishTime - lap1 : NaN, top: top * 3.6 };
}

const base = run({});
const rows = [['조건', '단계', '성능 변화', '2랩 시간(초)', '차이', '최고속도(km/h)']];
rows.push(['파손 없음', '-', '-', base.lap.toFixed(2), '0.00', base.top.toFixed(1)]);
const cases = [];
for (const p of DAMAGE_PARTS) for (const v of [20, 50, 85, 100]) cases.push({ [p]: v });
cases.push({ frontWing: 100, rearWing: 100, sidepod: 100, suspension: 100 });
for (const parts of cases) {
  const m = run(parts);
  const name = Object.entries(parts).map(([p, v]) => `${DAMAGE_PART_LABELS[p]} ${v}`).join(' + ');
  const stage = [...new Set(Object.values(parts).map((v) => stageOf(v).label))].join('/');
  const perf = Object.entries(performanceOf(parts, config)).map(([k, v]) => `${k} ${v}%`).join(', ');
  rows.push([name, stage, perf, m.lap.toFixed(2), '+' + (m.lap - base.lap).toFixed(2), m.top.toFixed(1)]);
}
console.log(rows.map((r) => '| ' + r.join(' | ') + ' |').join('\n'));
