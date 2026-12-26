// 30초 리타이어(js/sim/retire.js): 경계 시각, 순서와 점수, 멈춘 시간, 시즌·커리어·저장·화면 문구
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createRace, setDriver, stepRace, PLAYER_ID } from '../js/sim/race.js';
import { createHumanDriver, createStationaryDriver } from '../js/sim/drivers.js';
import { createRaceFinish, RACE_POINTS } from '../js/sim/race-results.js';
import { RETIRE_TICKS, startFinishClock } from '../js/sim/retire.js';
import { enableDamage, damageTrialOptions, applyDamage, archivedDamage } from '../js/sim/damage.js';
import { enableDamageRecovery, archivedRepair } from '../js/sim/damage-recovery.js';
import { createChampionship, recordChampionshipResult, championshipStandings, validateChampionship, restoreChampionship } from '../js/sim/championship.js';
import { createChampionshipMemoryStorage, saveChampionship, readChampionship, exportChampionshipCode, importChampionshipCode } from '../js/ui/championship-storage.js';
import { admitChampionshipRace, championshipRaceHref } from '../js/ui/championship-race.js';
import { makeResultPresentation, makeResultStandings } from '../js/ui/race-results-presentation.js';
import { raceResultAugmentRows } from '../js/ui/race-result-augments.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
// 결승선 d m 앞, 마지막 랩
function place(session, d, speed, lap = 9) {
  const p = poseAt(track, track.length - d), q = project(track, p.x, p.y, p.index), last = track.checkpoints.length - 1, cp = track.checkpoints[last];
  Object.assign(session.car, { x: p.x, y: p.y, heading: p.heading, vx: Math.cos(p.heading) * speed, vy: Math.sin(p.heading) * speed });
  Object.assign(session, { ...q, lap, started: true, lastCp: last, nextCp: 0, anchorS: cp, anchorDist: track.length * lap + cp, dist: track.length * lap + q.s, surface: 'asphalt' });
}
// 플레이어만 들어온 경기. 나머지는 결승선 앞에 서 있다. late = 멈춰 있을 차
function finished(late = ['car-7'], damage = false) {
  const r = createRace(track, { seed: 9, startLights: false, contacts: damage });
  if (damage) { assert.ok(enableDamage(r, damageTrialOptions('guard'))); assert.ok(enableDamageRecovery(r, { mode: 'both', trackLength: track.length, balance: { autoAmount: 5 } })); }
  for (const c of r.cars) {
    if (c.isPlayer) { setDriver(r, c.id, createHumanDriver(c.id)); place(c.session, .3, 35); }
    else { setDriver(r, c.id, createStationaryDriver(c.id)); late.includes(c.id) ? place(c.session, 20 + 10 * c.slot, 0) : place(c.session, damage ? .3 + .01 * c.slot : .3, 35 - c.slot); }
    c.session.lapTimes = Array(9).fill(40 + c.slot); c.session.bestLap = 40 + c.slot;
  }
  stepRace(r);
  assert.equal(r.finishOrder.length, 8 - late.length); return r;
}
// until 번째 계산에서 딱 결승선을 넘게 한다
function crossAt(offset) {
  const r = finished(), m = createRaceFinish(r), at = r.byId[PLAYER_ID].finishTick + RETIRE_TICKS + offset;
  while (r.tick + 1 < at && m.snapshot().phase === 'settling') m.advance(1);
  if (m.snapshot().phase === 'settling') { place(r.byId['car-7'].session, .3, 35); m.advance(1); }
  while (m.snapshot().phase === 'settling') m.advance();
  return { r, m, e: m.snapshot().result.entries.at(-1) };
}
test('29.9초와 정확히 30초에 들어온 차는 완주, 30.1초는 리타이어', () => {
  assert.equal(RETIRE_TICKS, 1800);
  for (const offset of [-6, 0]) {
    const { r, e, m } = crossAt(offset), from = r.byId[PLAYER_ID].finishTick;
    assert.equal(r.byId['car-7'].finishTick, from + 1800 + offset); assert.equal(e.carId, 'car-7');
    assert.deepEqual([e.points, 'retired' in e, 'laps' in e, Number.isFinite(e.elapsedTime), m.snapshot().result.pointsTotal], [1, false, false, true, 39]);
    assert.equal(r.retired, undefined);
  }
  for (const offset of [1, 6]) {
    const { r, e, m } = crossAt(offset); assert.equal(r.tick, r.byId[PLAYER_ID].finishTick + 1800, '정확히 1800번 뒤에 끝난다');
    assert.deepEqual([e.carId, e.points, e.finishTime, e.elapsedTime, e.bestLap, e.retired, e.laps, m.snapshot().result.pointsTotal], ['car-7', 0, null, null, 47, true, 9, 38]);
  }
});
test('여러 대 리타이어: 진행 거리 순, 0점, 최고 랩과 파손 기록을 남기고 정리한다', () => {
  const late = ['car-2', 'car-4', 'car-6'], r = finished(late, true), m = createRaceFinish(r);
  place(r.byId['car-2'].session, 50, 0, 7); place(r.byId['car-6'].session, 5, 0); r.byId['car-4'].session.lapTimes = []; r.byId['car-4'].session.bestLap = null; place(r.byId['car-4'].session, 5, 0, 0);
  assert.ok(applyDamage(r, 'car-2', 'frontWing', 30));
  assert.equal(m.secondsLeft(), 30); while (m.snapshot().phase === 'settling') { m.advance(); }
  const { result, finished: n } = m.snapshot(); assert.equal(n, 5); assert.equal(m.secondsLeft(), null);
  assert.deepEqual(result.entries.slice(5).map((e) => [e.carId, e.rank, e.points, e.laps, e.bestLap]), [['car-6', 6, 0, 9, 46], ['car-2', 7, 0, 7, 42], ['car-4', 8, 0, 0, null]]);
  assert.deepEqual(result.entries.slice(0, 5).map((e) => e.points), RACE_POINTS.slice(0, 5)); assert.equal(result.pointsTotal, 33);
  assert.ok(archivedDamage(r)); assert.ok(archivedRepair(r)); assert.equal(m.advance(), 0, '확정한 뒤에는 더 계산하지 않는다');
  assert.ok(Object.isFrozen(result.entries.at(-1)));
});
test('멈춘 시간은 세지 않는다. 시계는 한 번만 켜지고 완주한 차만 기준이 된다', () => {
  const r = finished(), m = createRaceFinish(r), from = r.tick;
  for (let i = 0; i < 4000; i++) assert.equal(m.advance(48, () => false), 0);
  assert.equal(r.tick, from); assert.equal(m.secondsLeft(), 30); m.advance(30); assert.equal(m.secondsLeft(), 30); m.advance(30); assert.equal(m.secondsLeft(), 29);
  const clock = r.finishClock; assert.strictEqual(startFinishClock(r, 'car-1'), clock); assert.equal(clock.carId, PLAYER_ID);
  assert.throws(() => startFinishClock(createRace(track, {}), 'car-1'));
});
test('모두 30초 안에 들어오면 규칙이 없던 때와 결과가 글자까지 같다', () => {
  const a = finished(), b = finished(), m = createRaceFinish(a);
  for (const r of [a, b]) place(r.byId['car-7'].session, 30, 35);
  while (m.snapshot().phase === 'settling') m.advance();
  while (b.finishOrder.length < 8) stepRace(b);
  const read = (r) => JSON.stringify([r.tick, r.finishOrder, r.cars.map((c) => [c.session.car, c.session.lapTimes, c.finishTime])]);
  assert.equal(read(a), read(b)); assert.equal(JSON.stringify(m.snapshot().result), JSON.stringify(createRaceFinish(b).snapshot().result)); assert.ok(!JSON.stringify(m.snapshot().result).includes('retired'));
});

const cards = ['C01', 'C03', 'R01', 'R02'];
// order 순서로 들어오고 뒤의 out 대는 리타이어
const sheet = (out = 0, order = [0, 1, 2, 3, 4, 5, 6, 7]) => {
  const entries = order.map((n, i) => i < 8 - out ? { carId: 'car-' + n, rank: i + 1, points: RACE_POINTS[i], finishTime: 400 + i, elapsedTime: 395 + i, bestLap: 35, augments: cards }
    : { carId: 'car-' + n, rank: i + 1, points: 0, finishTime: null, elapsedTime: null, bestLap: i === 7 ? null : 36, retired: true, laps: i === 7 ? 0 : 8, augments: cards.slice(0, i === 7 ? 1 : 4) });
  return { entries, pointsTotal: entries.reduce((n, e) => n + e.points, 0) };
};
const add = (s, result) => recordChampionshipResult(s, { round: s.results.length + 1, trackId: s.schedule[s.results.length], result });
test('시즌: 리타이어 0점을 저장·새로 고침·코드로 옮겨도 그대로, 우승·포디움·순위 횟수에는 넣지 않는다', () => {
  const storage = createChampionshipMemoryStorage(); let s = createChampionship({ seed: 4, id: 'retire' });
  assert.ok(saveChampionship(s, { storage, expectedState: null }).ok);
  for (const result of [sheet(6), sheet(0, [1, 0, 2, 3, 4, 5, 6, 7])]) {
    const query = new URLSearchParams(championshipRaceHref(s).slice(3)), next = add(s, result);
    assert.ok(saveChampionship(next, { storage, expectedState: s }).ok); s = readChampionship(storage).state;
    assert.equal(admitChampionshipRace(query, { storage }).kind, 'archived', '새로 고쳐도 같은 경기를 다시 하지 않는다');
  }
  assert.deepEqual(importChampionshipCode(exportChampionshipCode(s)), s); assert.deepEqual(restoreChampionship(JSON.parse(JSON.stringify(s))), s);
  const by = Object.fromEntries(championshipStandings(s).map((r) => [r.carId, r]));
  assert.deepEqual([by['car-0'].points, by['car-1'].points, by['car-2'].points, by['car-7'].points], [18, 18, 6, 1]);
  assert.deepEqual([by['car-2'].podiums, by['car-2'].averageRank, by['car-2'].finishes[2]], [1, 3, 1], '1전 3위는 리타이어라 포디움이 아니다');
  assert.equal(by['car-7'].averageRank, 8); assert.equal(championshipStandings(s).reduce((n, r) => n + r.points, 0), 18 + 39);
});
test('시즌: 앞뒤가 맞지 않는 리타이어 기록은 받지 않는다', () => {
  const s = createChampionship({ seed: 4, id: 'bad' }), bad = (edit, out = 2) => { const r = sheet(out); edit(r.entries, r); return () => add(s, r); };
  assert.ok(add(s, sheet(2)));
  for (const edit of [(e) => { e[7].points = 1; }, (e, r) => { r.pointsTotal = 39; }, (e) => { e[6].finishTime = 500; }, (e) => { e[6].elapsedTime = 480; }, (e) => { e[6].laps = 10; }, (e) => { delete e[6].laps; },
    (e) => { e[7].bestLap = 30; }, (e) => { e[6].retired = 'yes'; }, (e) => { e[6].augments = [...cards, 'R03']; }, (e) => { e[6].augments = ['C01', 'C01']; }, (e) => { e[5].retired = true; },
    (e) => { e[0].carId = 'car-7'; e[7].carId = 'car-0'; }]) assert.throws(bad(edit));
  assert.throws(() => add(s, sheet(8)), '한 대도 완주하지 않은 결과');
  const old = add(s, sheet(0)); assert.ok(validateChampionship(old)); assert.ok(!JSON.stringify(old).includes('retired'), '이전 저장본과 같은 모양');
});

// 결과 화면의 글자만 보는 작은 문서
function doc() {
  const make = (tag) => { const n = { tag, className: '', dataset: {}, style: {}, children: [], attrs: {}, text: '', hidden: false, append(...v) { this.children.push(...v); }, prepend(...v) { this.children.unshift(...v); },
    replaceChildren(...v) { this.children = v; this.text = ''; }, setAttribute(k, v) { this.attrs[k] = v; }, get firstChild() { return this.children[0]; },
    set textContent(v) { this.text = v; this.children = []; }, get textContent() { return this.text + this.children.map((c) => c.textContent ?? c).join(' '); } }; return n; };
  return { createElement: make };
}
test('결과 화면: 완주 기록 자리에 리타이어, 끝낸 랩의 최고 랩과 0점', () => {
  const entries = sheet(2).entries, table = makeResultStandings(doc(), '하버 링'); table.render(entries, 'car-6', (id) => id);
  const cells = (i) => table.rows.children[i].children.map((c) => c.textContent.trim());
  assert.deepEqual(cells(6).slice(2), ['리타이어', '—', '0:36.000', '0']); assert.deepEqual(cells(7).slice(2), ['리타이어', '—', '—', '0']); assert.equal(cells(5)[2], '6:40.000');
  const view = makeResultPresentation(doc(), { nickname: '나', carLabel: '차', season: false, lapCount: 10 }), show = (id) => { view.render({ entries, playerId: id, slot: 8, lapTimes: [], augmentRows: [], nameFor: (x) => x }); return view.rail.textContent; };
  const mine = show('car-6'); for (const text of ['P7 // 7위', '리타이어', '+0점', '완료 8/10랩']) assert.ok(mine.includes(text), text + ' / ' + mine); assert.ok(!mine.includes('완주 순위'));
  assert.ok(show('car-3').includes('완주 순위')); assert.ok(!show('car-3').includes('리타이어'));
  assert.deepEqual(raceResultAugmentRows(sheet(2), 'car-0', true, true, null, 'candidate').map((r) => !!r.retired), [false, false, false, false, false, false, true, true]);
});
