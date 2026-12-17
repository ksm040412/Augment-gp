import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildTrack } from '../js/sim/track.js';
import { createRace, PLAYER_ID, RIVAL_IDS } from '../js/sim/race.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRng, nextFloat, streamSeed } from '../js/sim/rng.js';
import { createSeasonGrid, DEFAULT_SEASON_SEED } from '../js/sim/season-grid.js';
import { teamOf } from '../js/sim/teams.js';
import { parseRaceSetup, raceGridSettings, racePaces, raceStyles } from '../js/ui/race-setup.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const all = [['car-1','car-2'], ['car-3','car-4','car-5'], ['car-6','car-7']];
const toKey = order => order.map(id => id.slice(4)).join('');
const parse = query => raceGridSettings(new URLSearchParams(query));
function legal(order) {
  assert.equal(new Set(order).size,7);
  for (const id of all[0]) assert.ok(order.indexOf(id) >= 0 && order.indexOf(id) < 4, id);
  for (const id of all[1]) assert.ok(order.includes(id), id);
  for (const id of all[2]) assert.ok(order.indexOf(id) >= 3, id);
}

test('시즌 시드는 모든 합법적인 648가지 배치를 만들되 범위를 벗어나지 않는다', () => {
  // 독립 계산: 상위권이 4번 점유 여부에 따라 27가지 팀 등급 배치, 각 등급 내부 ID 치환 24개.
  const count = (3 * 3 + 3 * 6) * (2 * 6 * 2);
  const seen = new Set();
  for (let seed = 0; seed < 24000; seed++) {
    const order = createSeasonGrid(seed);
    legal(order);
    seen.add(toKey(order));
  }
  assert.equal(seen.size, count);
  assert.ok(Object.isFrozen(createSeasonGrid(0)));
});

test('고정 기본 시드·경기 번호·난이도·유효하지 않은 주소', () => {
  assert.equal(DEFAULT_SEASON_SEED, 1);
  const expected = new Map([[1,'2156374'],[42,'5321476'],[20261217,'4125673'],[4294967295,'4215763']]);
  for (const [seed,key] of expected) {
    assert.equal(toKey(createSeasonGrid(seed)),key);
    for (const round of [1,2,3,10]) for (const diff of ['easy','normal','hard']) {
      const settings = parse(`round=${round}&diff=${diff}&seasonSeed=${seed}`);
      assert.equal(settings.seasonSeed, seed);
      assert.equal(toKey(settings.order), key);
      assert.ok(Object.isFrozen(settings));
    }
  }
  assert.equal(parse('seasonSeed=0').seasonSeed,0);
  for (const bad of ['','-1','1.5','Infinity','0xff','4294967296',' 1 ','42\n','42\r','42\u2028','bad']) {
    const settings = parse(new URLSearchParams({seasonSeed:bad}).toString());
    assert.equal(settings.seasonSeed,DEFAULT_SEASON_SEED);
    assert.equal(toKey(settings.order),expected.get(DEFAULT_SEASON_SEED));
  }
  for (const bad of [-1,4294967296,1.5,NaN,'1',undefined]) assert.throws(() => createSeasonGrid(bad),RangeError);
  assert.equal(raceGridSettings(null).seasonSeed,DEFAULT_SEASON_SEED);
});

test('시즌 그리드 소비와 경기 AI·증강용 갈래가 서로 영향을 주지 않는다', () => {
  const fixed = createRace(track,{seed:77});
  const shuffled = createRace(track,{seed:77,order:createSeasonGrid(42)});
  assert.deepEqual(fixed.cars.map(car=>car.id),[...RIVAL_IDS,PLAYER_ID]);
  assert.equal(shuffled.seed,fixed.seed);
  const cardsA = createRng(streamSeed(fixed.seed,'card'));
  const cardsB = createRng(streamSeed(shuffled.seed,'card'));
  for (let i=0;i<64;i++) {
    createSeasonGrid(i);
    assert.equal(nextFloat(shuffled.aiRng),nextFloat(fixed.aiRng));
    assert.equal(nextFloat(cardsA),nextFloat(cardsB));
  }
});

test('8번 칸과 사람은 그대로, AI 차량 ID의 팀과 속도는 바뀐 칸과 분리한다', () => {
  const query = new URLSearchParams('seasonSeed=42&round=3&diff=hard');
  const paces = racePaces(parseRaceSetup(query));
  const styles = raceStyles();
  const { order } = raceGridSettings(query);
  const loop = createRaceLoop(track,{order,paces,styles});
  assert.deepEqual(loop.race.cars.map(car=>car.id),[...order,PLAYER_ID]);
  assert.equal(loop.race.byId[PLAYER_ID].slot,8);
  assert.equal(loop.race.byId[PLAYER_ID].driver.type,'human');
  for (const [i,id] of order.entries()) {
    const car = loop.race.byId[id];
    assert.equal(car.slot,i+1);
    assert.equal(car.driver.carId,id);
    assert.equal(car.driver.type,'ai');
    assert.equal(car.driver.pace,paces[id]);
    assert.equal(styles[id],teamOf(id).style);
  }
});
