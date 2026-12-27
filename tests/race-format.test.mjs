// 경기 길이 10·7·4랩: 기준표, 카드·진화 조정, 시즌·커리어·랩 저장, 이전 10랩 저장본 호환
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RACE_FORMATS, DEFAULT_LAPS, raceFormat, savedFormat, formatOf, lapsField, lapsFromParam, lastSelectionLap, isSelectionLap,
  scaledRequirement, cardsForLaps, estimatedMinutes, formatSummary } from '../js/sim/race-format.js';
import { trialCatalog } from '../js/sim/augment-catalog.js';
import { evolutionPreview } from '../js/sim/evolution.js';
import { RACE_LAPS } from '../js/sim/race.js';
import { RACE_POINTS } from '../js/sim/race-results.js';
import { CHAMPIONSHIP_SCHEDULE, createChampionship, championshipLaps, validateChampionship, restoreChampionship, recordChampionshipResult,
  upcomingChampionshipRace, championshipStandings } from '../js/sim/championship.js';
import { careerEvent, careerRewardFor, careerView, careerRoundView, careerBestLapLoadout, CAREER_RECORD_VERSION } from '../js/sim/career.js';
import { achievementProgress } from '../js/sim/career-achievements.js';
import { createChampionshipMemoryStorage, saveChampionship, readChampionship, exportChampionshipCode, importChampionshipCode, CHAMPIONSHIP_KEY } from '../js/ui/championship-storage.js';
import { admitChampionshipRace, championshipRaceHref } from '../js/ui/championship-race.js';
import { openChampionshipCheckpoint, readChampionshipCheckpoint } from '../js/ui/championship-checkpoint.js';
import { readCareer, exportCareerCode, previewCareerImport, commitCareerImport, CAREER_KEY } from '../js/ui/career-storage.js';
import { validLapCheckpoint, LAP_CHECKPOINT_RULES } from '../js/sim/lap-checkpoint.js';

const legacy = JSON.parse(readFileSync(new URL('./helpers/race-format-legacy.json', import.meta.url)));
const POOL = ['C01', 'C03', 'R01', 'R02'];
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const result = (cards, sec = 400) => ({ pointsTotal: 39, entries: Array.from({ length: 8 }, (_, i) => ({ carId: 'car-' + i, rank: i + 1, points: RACE_POINTS[i],
  finishTime: sec + i + 4, elapsedTime: sec + i, bestLap: 38 + i, augments: POOL.slice(0, cards) })) });
const add = (s, cards = savedFormat(s.laps).cards) => recordChampionshipResult(s, { round: s.results.length + 1, trackId: CHAMPIONSHIP_SCHEDULE[s.results.length], result: result(cards) });
const event = (round, laps, over = {}) => ({ runId: 'run-' + laps, round, trackId: CHAMPIONSHIP_SCHEDULE[round - 1], difficulty: 'normal', rank: 1, points: RACE_POINTS[0],
  elapsedMs: laps * 40000, bestLapMs: 39000, fastestLap: null, augments: POOL.slice(0, raceFormat(laps).cards), overtakes: 1, recordVersion: CAREER_RECORD_VERSION,
  final: round === 10 ? { rank: 1, points: RACE_POINTS[0] * 10, wins: 10, podiums: 10, rounds: CHAMPIONSHIP_SCHEDULE.map((trackId) => ({ trackId, rank: 1 })) } : null, ...lapsField(laps), ...over });
const season = (laps) => Array.from({ length: 10 }, (_, i) => event(i + 1, laps));

test('기준표: 사용자 결정 세 길이와 한 곳 정의', () => {
  assert.deepEqual(RACE_FORMATS.map((f) => [f.name, f.laps, [...f.selectionLaps], f.cards, f.rerolls, f.xpPercent]),
    [['풀 레이스', 10, [1, 3, 5, 7], 4, 4, 100], ['스탠다드', 7, [1, 3, 5], 3, 3, 70], ['스프린트', 4, [1, 3], 2, 2, 40]]);
  assert.equal(DEFAULT_LAPS, 10); assert.equal(RACE_LAPS, 10);
  assert.equal(savedFormat(undefined).laps, 10);
  for (const bad of [null, '7', 5, 0, NaN, 7.5]) { assert.equal(raceFormat(bad), null); assert.equal(savedFormat(bad), null); }
  assert.equal(lapsFromParam(null), 10); assert.equal(lapsFromParam('7'), 7);
  for (const bad of ['', '07', '5', '7.0', '-4']) assert.equal(lapsFromParam(bad), null);
  assert.deepEqual(RACE_FORMATS.map((f) => lastSelectionLap(f.laps)), [7, 5, 3]);
  assert.ok(isSelectionLap(3, 7)); // 검사용 짧은 경기는 이전 규칙 그대로
});

test('예상 시간은 서킷마다 다르고 10곳 모두 있다', () => {
  for (const id of CHAMPIONSHIP_SCHEDULE) for (const f of RACE_FORMATS) assert.ok(estimatedMinutes(f.laps, id) >= 1, id);
  assert.ok(estimatedMinutes(10, 'glass-gate') > estimatedMinutes(10, 'crescent-bay'));
  assert.equal(formatSummary(10), '10랩 · 증강 4장 · 약 9분');
  assert.equal(formatSummary(4, 'harbor-ring'), '4랩 · 증강 2장 · 약 3분');
  assert.equal(estimatedMinutes(10, '없는 곳'), null);
});

test('카드: 10랩은 같은 객체, 짧은 경기는 랩 번호만 바뀌고 수치·ID·등급·순서는 같다', () => {
  const deck = trialCatalog(false, true, 'candidate', { l04: 'c', l08: '17', l03: '2' });
  assert.equal(cardsForLaps(deck, 10), deck);
  for (const laps of [7, 4]) {
    const d = cardsForLaps(deck, laps), f = raceFormat(laps), e = (id) => d[id].effects[0], from = (id) => deck[id].effects[0];
    assert.equal(cardsForLaps(deck, laps), d); assert.ok(Object.isFrozen(e('L06').rewards));
    assert.deepEqual(Object.values(d).map((c) => [c.id, c.tier]), Object.values(deck).map((c) => [c.id, c.tier]));
    assert.deepEqual(Object.keys(d).filter((id) => d[id] !== deck[id]).sort(), ['L06', 'R04', 'R21', 'R22']);
    assert.equal(e('R22').gateLap, laps - 1); assert.deepEqual(e('R22').stats, from('R22').stats);
    assert.deepEqual(e('R04').table[laps], from('R04').table[10]);
    assert.deepEqual(e('L06').penalties, from('L06').penalties); assert.deepEqual(e('L06').rewards[laps], from('L06').rewards[10]);
    assert.deepEqual(e('R21'), from('R21'));
    for (const id of ['L06', 'R04', 'R21', 'R22']) for (const n of d[id].desc.match(/\d+(?=랩|·)/g) ?? []) assert.ok(Number(n) <= laps, id + d[id].desc);
    assert.equal(f.selectionLaps.every((lap) => d.R21.desc.includes(String(lap))), true);
  }
  assert.deepEqual(cardsForLaps(deck, 7).R04.effects[0].table, { 6: deck.R04.effects[0].table[9], 7: deck.R04.effects[0].table[10] });
  assert.equal(cardsForLaps(deck, 7).L06.effects[0].throughLap, 5); assert.equal(cardsForLaps(deck, 4).L06.effects[0].throughLap, 3);
  assert.equal(cardsForLaps(deck, 7).L06.desc, '1·3·5랩 장착 시 5랩까지 가속 −5/−7/−10%. 6·7랩 가속 +40%, 최고속도 +20%, 그립 +15%.');
  assert.equal(cardsForLaps(deck, 7).R21.desc, '장착 후 완료한 랩당 가속 +3/3/4%p (1·3·5랩 장착 순), 최대 +15%.');
  assert.equal(cardsForLaps(deck, 4).R21.desc, '장착 후 완료한 랩당 가속 +3/3%p (1·3랩 장착 순), 최대 +9%.'); // 상한 +15%에는 닿지 않는다
  assert.equal(cardsForLaps(deck, 4).R04.desc, '4랩 최고속도 +9%, 가속 +15%');
});

test('진화 요구량: 10랩은 이전 값, 짧은 경기는 남은 랩 안에 끝낼 수 있다', () => {
  for (const [slot, lap] of [1, 3, 5, 7].entries()) {
    assert.equal(evolutionPreview('C06', lap).required, [3, 3, 2, 2][slot]);
    assert.equal(evolutionPreview('C01', lap).required, [12, 10, 8, 5][slot]);
  }
  for (const laps of [7, 4]) for (const lap of raceFormat(laps).selectionLaps) for (const id of ['C06', 'R03']) {
    const n = evolutionPreview(id, lap, { laps }).required;
    assert.ok(n >= 1 && n <= laps - lap, `${laps}랩 ${lap}랩 ${id} ${n}`); // 마지막 랩에는 진화한 효과를 쓸 수 있다
  }
  assert.equal(evolutionPreview('C06', 7, { laps: 7 }), null); assert.equal(evolutionPreview('C06', 5, { laps: 4 }), null);
  assert.deepEqual([0, 1, 2].map((k) => scaledRequirement([4, 3, 3, 2], k, 7)), [3, 2, 2]);
});

test('이전 10랩 시즌 저장본·코드는 글자까지 그대로 이어진다', () => {
  const s = importChampionshipCode(legacy.four);
  assert.equal(championshipLaps(s), 10); assert.ok(!Object.hasOwn(s, 'laps'));
  assert.equal(exportChampionshipCode(s), legacy.four);
  assert.equal(exportChampionshipCode(importChampionshipCode(legacy.ten)), legacy.ten);
  const storage = createChampionshipMemoryStorage(); storage.setItem(CHAMPIONSHIP_KEY, legacy.fourRaw);
  const read = readChampionship(storage);
  assert.deepEqual(read.state, s); assert.equal(storage.getItem(CHAMPIONSHIP_KEY), legacy.fourRaw);
  assert.equal(new URLSearchParams(championshipRaceHref(s).slice(3)).has('laps'), false);
  const next = add(s); assert.ok(saveChampionship(next, { storage, expectedState: s }).ok);
  assert.equal(readChampionship(storage).state.results.length, 5);
  assert.throws(() => recordChampionshipResult(s, { round: 5, trackId: CHAMPIONSHIP_SCHEDULE[4], result: result(3) }), /4장/);
});

test('이전 커리어 저장본·코드와 화면 값이 그대로다', async () => {
  const storage = memory({ [CAREER_KEY]: legacy.careerRaw }), c = readCareer(storage);
  assert.ok(c.ok); assert.equal(exportCareerCode(storage), legacy.careerCode);
  assert.equal(storage.getItem(CAREER_KEY), legacy.careerRaw);
  assert.deepEqual(c.data.events, JSON.parse(legacy.careerRaw).events);
  const now = JSON.parse(JSON.stringify(careerView(c.data.events)));
  // 10랩 기록에는 새 칸이 생기지 않는다 → 이전 결과와 완전히 같다
  // 카드 규칙 3부터는 옛 기록이 '이전 카드 규칙' 칸(versions)에 그대로 남고, 맨 위의 지금 규칙 기록만 비어 있다
  for (const t of now.tracks) {
    assert.deepEqual([t.bestLap, t.bestFinish], [null, null]); const [old] = t.versions; assert.equal(old.recordVersion, 'ag07-season-21cf414-v1');
    t.bestLap = old.bestLap; t.bestFinish = old.bestFinish;
  }
  assert.deepEqual(now, legacy.careerView);
  const empty = memory(), p = previewCareerImport(legacy.careerCode, { storage: empty });
  assert.ok((await commitCareerImport(p.token, { storage: empty, confirmed: true })).ok);
  assert.equal(readCareer(empty).data.events.length, 10);
});

for (const { laps, cards, xpPercent } of RACE_FORMATS) test(`${laps}랩 시즌: 저장 → 다시 읽기 → 주소 → 코드 → 결산`, () => {
  const storage = createChampionshipMemoryStorage();
  let s = createChampionship({ seed: 9, id: 'len-' + laps, laps });
  assert.ok(saveChampionship(s, { storage, expectedState: null }).ok);
  for (let i = 0; i < 10; i++) {
    s = readChampionship(storage).state;
    assert.equal(championshipLaps(s), laps); assert.equal(upcomingChampionshipRace(s).laps, laps);
    const q = new URLSearchParams(championshipRaceHref(s).slice(3));
    assert.equal(q.get('laps'), laps === 10 ? null : String(laps));
    assert.equal(admitChampionshipRace(q, { storage }).kind, 'race');
    const other = new URLSearchParams(q); other.set('laps', laps === 7 ? '4' : '7');
    assert.equal(admitChampionshipRace(other, { storage }).kind, 'rejected'); // 주소로 길이를 바꿀 수 없다
    if (laps !== 10) { other.delete('laps'); assert.equal(admitChampionshipRace(other, { storage }).kind, 'rejected'); }
    assert.throws(() => add(s, cards === 4 ? 3 : cards + 1));
    assert.ok(saveChampionship(add(s), { storage, expectedState: s }).ok);
  }
  s = readChampionship(storage).state;
  assert.deepEqual(importChampionshipCode(exportChampionshipCode(s)), s);
  assert.equal(championshipStandings(s).reduce((n, r) => n + r.points, 0), 390); // 순위 점수는 길이와 무관
  assert.ok(!validateChampionship({ ...s, laps: laps === 4 ? 7 : 4 })); // 길이만 바꾼 저장본은 거부
  const base = careerRewardFor(event(10, 10), true), mine = careerRewardFor(event(10, laps), true);
  assert.equal(mine.total, Math.floor((base.base * 115 * xpPercent + 5000) / 10000) + 800 * xpPercent / 100);
});

test('길이를 모르는 이전 화면은 짧은 시즌을 10랩으로 읽지 못한다', () => {
  const s = createChampionship({ seed: 1, laps: 7 });
  assert.notEqual(s.rulesVersion, createChampionship({ seed: 1 }).rulesVersion);
  assert.throws(() => createChampionship({ seed: 1, laps: 5 }));
  const { laps, ...noLaps } = s; assert.ok(!validateChampionship(noLaps));
  assert.equal(laps, 7); assert.ok(!validateChampionship({ ...s, laps: '7' })); assert.deepEqual(restoreChampionship({ ...s, extra: 1 }), s);
});

test('진행 중 시즌의 길이는 바꿀 수 없고 다른 시즌 저장을 덮지 않는다', () => {
  const storage = createChampionshipMemoryStorage(), s = createChampionship({ seed: 3, id: 'same', laps: 10 });
  saveChampionship(s, { storage, expectedState: null });
  const swapped = add(createChampionship({ seed: 3, id: 'same', laps: 4 }));
  assert.equal(saveChampionship(swapped, { storage, expectedState: s }).code, 'conflict');
  assert.deepEqual(readChampionship(storage).state, s);
});

test('커리어: 총 시간은 같은 길이끼리, 최고 랩은 함께 비교', () => {
  const list = [event(1, 10), event(1, 7, { elapsedMs: 200000, bestLapMs: 38000 }), event(1, 4, { elapsedMs: 150000, bestLapMs: 38500 }), event(1, 7, { runId: 'again', elapsedMs: 190000, bestLapMs: 38200 })];
  const t = careerView(list).tracks[0];
  assert.deepEqual([t.bestFinish.ms, t.bestFinishes[7].ms, t.bestFinishes[4].ms], [400000, 190000, 150000]);
  assert.deepEqual([t.bestLap.ms, t.bestLap.laps], [38000, 7]);
  assert.equal(careerRoundView(list, 'run-7', 1).finishRecord.kind, 'first');
  assert.equal(careerRoundView(list, 'again', 1).finishRecord.kind, 'improved');
  assert.equal(careerRoundView(list, 'run-4', 1).lapRecord.kind, 'none');
  assert.equal(careerView(list).stats.laps, 28);
  assert.throws(() => careerView([event(1, 7), event(2, 4, { runId: 'run-7' })]), /경기 길이/);
  assert.throws(() => careerEvent(event(1, 7, { augments: POOL }))); assert.throws(() => careerEvent(event(1, 7, { laps: 5 })));
  assert.throws(() => careerEvent(event(1, 4, { bestLapRound: 5, bestLapAugments: POOL.slice(0, 2) })));
  assert.deepEqual(careerBestLapLoadout([40, 39, 38, 41], 38, POOL.slice(0, 2), 4), { bestLapRound: 3, bestLapAugments: POOL.slice(0, 2) });
  assert.deepEqual(careerBestLapLoadout([40, 39, 38, 41], 38, POOL.slice(0, 2)), {});
});

test('도전과제는 길이와 관계없이 같은 규칙으로 센다', () => {
  for (const { laps } of RACE_FORMATS) {
    const got = new Set(achievementProgress(season(laps)).filter((a) => a.achieved).map((a) => a.id));
    for (const id of ['a01', 'a02', 'a08', 'a19', 'a21', 'a22', 'a24']) assert.ok(got.has(id), laps + id);
  }
});

test('랩 저장: 길이가 없으면 10랩, 길이보다 뒤의 랩과 다른 길이는 거부', async () => {
  const p = { v: 1, rules: LAP_CHECKPOINT_RULES, setup: 1, tick: 0, lap: 7, witness: 1, rows: [] };
  assert.ok(validLapCheckpoint(p)); assert.ok(validLapCheckpoint({ ...p, laps: 7 }));
  assert.ok(!validLapCheckpoint({ ...p, laps: 4 })); assert.ok(!validLapCheckpoint({ ...p, laps: 5 }));
  const s = createChampionship({ seed: 5, laps: 4 }), snap = { ok: true, state: s, branchId: 'b1' };
  const access = { durable: memory(), temporary: memory() };
  assert.ok((await openChampionshipCheckpoint(snap, { access, locks: null }).save({ lap: 2 })).ok);
  assert.equal(readChampionshipCheckpoint(snap, access).kind, 'checkpoint');
  assert.equal(readChampionshipCheckpoint({ ...snap, state: createChampionship({ seed: 5 }) }, access).code, 'invalid');
});
