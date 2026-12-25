// 여러 사람이 함께 멈추고 고르는 증강 단계 (온라인 8대 경기, 제안).
// 싱글플레이는 이 표시를 만들지 않으므로 항상 자기 차의 랩 경계 규칙을 그대로 쓴다.
// 앞선 사람이 3·5·7랩에 들어간 순간 8대가 같은 단계의 카드를 받는다. 그때 다른 차는 랩 중간에 있을 수 있어서
// '몇 랩에 받은 카드인가'를 각자의 랩이 아니라 이 단계의 랩으로 센다.
import { DT } from './params.js';
const stages=new WeakMap();
export function openSharedStage(race,lap){stages.set(race,{lap,tick:race.tick});}
export function sharedStageLap(race){const s=stages.get(race);return s?.tick===race.tick?s.lap:null;}
export const acquisitionLap=(race,session)=>sharedStageLap(race)??session.lap+1;
// '매 랩 첫 N초' 카드의 첫 창. 랩 중간에 받은 차가 창을 공짜로 하나 더 얻지 않게 그 차의 랩 시작부터 센다.
// 방금 결승선을 지난 차는 race.tick 과 같다(싱글과 같은 값).
export const lapWindowTick=(race,session)=>sharedStageLap(race)===null||race.tick===0?race.tick:
  Math.min(race.tick,Math.ceil(session.lapStart/DT-1e-6));
