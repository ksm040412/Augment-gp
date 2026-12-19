// 파손 → 실제 차 성능 연동 검사 (증강 합산·상하한 뒤 별도 계수). 수치는 제안.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack } from '../js/sim/track.js';
import { createRace, stepRace, setDriver, raceStandings } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { enableDamage, applyDamage, DAMAGE_PARTS, damagedParams } from '../js/sim/damage.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);

test('파손 계수가 실제 이동 계산에 들어감: 사이드포드 심각 → 직선 최고속도 −15% 안쪽', () => {
  const tops = [];
  for (const dmg of [false, true]) {
    const r = createRace(track, { startLights: false, contacts: true });
    for (const c of r.cars) setDriver(r, c.id, createHumanDriver(c.id), { log: false });
    enableDamage(r);
    if (dmg) applyDamage(r, 'car-0', 'sidepod', 100);
    const p = damagedParams(r, 'car-0', DEFAULT_CAR);
    assert.equal(dmg ? p.vmax : p, dmg ? DEFAULT_CAR.vmax * 0.85 : DEFAULT_CAR);
    tops.push(p.vmax);
  }
  assert.ok(tops[1] < tops[0]);
});

test('심각한 파손(전 부위 100)에서도 AI 차가 정상 완주 (8대 AI 2랩, 파손 없는 같은 경기와 비교)', () => {
  const times = [];
  for (const dmg of [false, true]) {
    const r = createRace(track, { startLights: false, laps: 2 });
    for (const c of r.cars) setDriver(r, c.id, createAiDriver(c.id, track, {}), { log: false });
    enableDamage(r);
    if (dmg) for (const p of DAMAGE_PARTS) applyDamage(r, 'car-0', p, 100);
    let n = 0;
    while (!r.cars.every((c) => c.finished) && n < 60 * 400) { stepRace(r); n += 1; }
    assert.ok(r.cars.every((c) => c.finished), '8대 모두 완주');
    assert.equal(raceStandings(r).length, 8);
    times.push(r.byId['car-0'].finishTime);
  }
  assert.ok(times[1] > times[0], `파손 차가 더 느림 ${times}`);
  assert.ok(times[1] < times[0] * 1.15, `과도한 손실 아님 ${times}`);
});

test('부위마다 실제 랩 시간이 늘어남 (리어 윙 포함, 효과 0 부위 없음), 다른 차는 측정용 고스트', () => {
  const lap = (parts) => {
    const r = createRace(track, { startLights: false, laps: 2 });
    setDriver(r, 'car-0', createAiDriver('car-0', track, {}), { log: false });
    for (const c of r.cars.filter((x) => x.id !== 'car-0')) { setDriver(r, c.id, createHumanDriver(c.id), { log: false }); c.ghost = { since: 0, until: 1e12, max: 1e12 }; }
    enableDamage(r);
    for (const [p, v] of Object.entries(parts)) applyDamage(r, 'car-0', p, v);
    const me = r.byId['car-0'];
    let first = null, n = 0;
    while (!me.finished && n < 60 * 200) { stepRace(r); n += 1; if (first === null && me.session.lap >= 1) first = me.session.lapStart; }
    assert.ok(me.finished);
    return me.finishTime - first;
  };
  const base = lap({});
  for (const p of DAMAGE_PARTS) assert.ok(lap({ [p]: 100 }) > base + 0.3, p);
});
