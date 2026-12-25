// 내 차 예측에 쓸 수치표. 서버가 만들고 화면은 읽기만 한다. 효과 규칙은 js/sim 에만 있고 여기서 다시 계산하지 않는다.
// plan = [[시작 계산 번호, [[이 km/h 미만, 기본과 다른 수치], … [0 = 끝까지, 수치]]], …]
import {DEFAULT_CAR} from '../sim/params.js';
const full=new WeakMap();
const merged=p=>{let v=full.get(p);if(!v)full.set(p,v={...DEFAULT_CAR,...p});return v;};
export function planParams(plan,tick,speed){
  let at=plan[0];for(const s of plan)if(s[0]<=tick)at=s;
  const kmh=speed*3.6;
  return merged((at[1].find(([below])=>below===0||kmh<below)??at[1].at(-1))[1]);
}
