// AI 7대의 시즌 출발 순서. 위치만 정하며 차량 ID·운전자·속도는 바꾸지 않는다.
import { createRng, nextFloat, streamSeed } from './rng.js';
import { TEAMS } from './teams.js';

export const DEFAULT_SEASON_SEED = 1; // 시즌 저장이 생기기 전 실제 경기에서 쓸 고정 대역
const STREAM = 'season-grid-v1';
const U32 = 0x100000000;
let validOrders;

function eligible(tier, slot) {
  return tier === 'top' ? slot <= 4 : tier === 'low' ? slot >= 4 : tier === 'mid';
}

function orders() {
  if (validOrders) return validOrders;
  const all = [], current = [];
  // 차량 ID는 슬롯과 분리한다. 모든 합법적인 차량 ID 순서를 정확히 한 번만 만든다.
  function add(slot, used) {
    if (slot > TEAMS.length) { all.push(Object.freeze(current.slice())); return; }
    for (const [i, team] of TEAMS.entries()) {
      const bit = 1 << i;
      if ((used & bit) || !eligible(team.tier, slot)) continue;
      current.push(team.carId);
      add(slot + 1, used | bit);
      current.pop();
    }
  }
  add(1, 0);
  validOrders = Object.freeze(all);
  return validOrders;
}

// 1–7번 칸 순서만 반환한다. 8번 플레이어 칸은 기존 race.js가 붙인다.
// 카드·AI RNG는 접근하지 않는다. 시즌을 저장할 때 이 시드 또는 만든 순서를 한 번 보관하면 된다.
export function createSeasonGrid(seasonSeed) {
  if (!Number.isInteger(seasonSeed) || seasonSeed < 0 || seasonSeed >= U32) throw new RangeError('시즌 그리드 시드 범위는 0~4294967295입니다');
  const allowed = orders();
  const rng = createRng(streamSeed(seasonSeed, STREAM));
  // 2^32를 순서 개수로 나눈 나머지 구간을 버린다. 나머지 연산 때문에 일부 순서가 더 자주 나오지 않는다.
  const limit = Math.floor(U32 / allowed.length) * allowed.length;
  let word;
  do { word = nextFloat(rng) * U32; } while (word >= limit);
  return allowed[word % allowed.length];
}
