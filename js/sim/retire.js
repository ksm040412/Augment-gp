// 30초 리타이어 (2026-12-25 사용자 결정). 기준이 되는 사람이 완주한 뒤 경기 계산 1800번 안에 못 들어온 차는 리타이어다. 순수 계산.
// 싱글은 플레이어, 멀티는 사람 중 먼저 직접 몰아 완주한 사람이 기준이다. 누구를 기준으로 삼을지는 부르는 쪽이 정한다.
// 계산 순번만 센다. 증강 선택·일시정지로 멈춘 시간은 순번이 늘지 않으므로 저절로 빠진다.
// 모두 30초 안에 들어오면 이 파일은 경기에 아무것도 하지 않는다(물리·AI·난수·순위 그대로).
import { raceStandings } from './race.js';
import { retireAugments } from './augment.js';
import { endOpponentAugments } from './opponent-augments.js';
import { endRaceDamage } from './damage.js';
import { endRaceRepair } from './damage-recovery.js';

export const RETIRE_TICKS = 30 * 60;

// 완주한 사람을 기준으로 시계를 켠다. 먼저 켜진 시계는 바뀌지 않는다.
export function startFinishClock(race, carId, ticks = RETIRE_TICKS) {
  if (race.finishClock) return race.finishClock;
  const car = race.byId[carId];
  if (!car?.finished) throw new Error(`완주하지 않은 차는 기준이 될 수 없습니다: ${carId}`);
  if (!Number.isSafeInteger(ticks) || ticks < 1) throw new Error('결과 계산 한도 오류');
  return race.finishClock = Object.freeze({ carId, from: car.finishTick, until: car.finishTick + ticks });
}

// until 번째 계산까지 끝났는데도 못 들어온 차를 그때의 진행 순서대로 리타이어로 정한다. 정한 뒤에는 바꾸지 않는다.
// 완주 기록이 먼저다: until 번째 계산에서 선을 넘은 차는 완주다.
export function retireLate(race) {
  const clock = race.finishClock;
  if (race.retired) return true;
  if (!clock || race.tick < clock.until || race.finishOrder.length === race.cars.length) return false;
  race.retired = Object.freeze(raceStandings(race).filter((r) => !r.finished).map((r) => r.id));
  retireAugments(race, race.retired);
  endOpponentAugments(race);
  endRaceRepair(race);
  endRaceDamage(race);
  return true;
}
