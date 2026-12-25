// 앞으로 몇 계산 동안 이 차에 쓰일 실제 수치(증강·진화·시너지·파손)를 미리 읽는다. 경기 상태는 바꾸지 않는다.
// 순위·상대 거리·추월처럼 앞으로 일어날 일은 모르므로 지금 상태가 이어진다고 본다.
import {prepareAugmentStep} from '../../js/sim/augment.js';
import {raceStandings,lockedAt} from '../../js/sim/race.js';
import {damagedParams} from '../../js/sim/damage.js';
import {DEFAULT_CAR} from '../../js/sim/params.js';
// 카드·시너지가 속도로 켜지고 꺼지는 경계(km/h). 규칙 자료와 맞는지는 o1m2-plan.test.mjs 가 1km/h 간격으로 비교한다.
export const SPEED_EDGES=Object.freeze([120,140,150,180,250]);
export const HORIZON=24; // js/online/o1-motion.js MAX_REPLAY 와 같다
const KEYS=Object.keys(DEFAULT_CAR);
// 이 차의 tick 번째 계산에 쓰일 증강 수치(파손 전). mps 를 주면 그 속도였을 때의 값.
function rawParams(race,carId,tick,mps,standings){
  const car=race.byId[carId],s=car.session;let probe=car;
  if(mps!==null){
    const v=Math.hypot(s.car.vx,s.car.vy),h=s.car.heading,k=v>1e-6?mps/v:0;
    probe={...car,session:{...s,car:{...s.car,vx:k?s.car.vx*k:mps*Math.cos(h),vy:k?s.car.vy*k:mps*Math.sin(h)}}};
  }
  return prepareAugmentStep(race,tick,standings,lockedAt(race,tick),[probe])?.rows[0]?.params??s.params;
}
export const paramsAt=(race,carId,tick,mps=null,standings=raceStandings)=>damagedParams(race,carId,rawParams(race,carId,tick,mps,standings));
const MIDDLE=[0,...SPEED_EDGES].map((lo,i)=>((lo+(SPEED_EDGES[i]??lo+60))/2)/3.6);
export function drivePlan(race,carId){
  const rows=raceStandings(race),standings=()=>rows,seen=new Map(),known=new Map();
  const slim=raw=>{
    let out=seen.get(raw);if(out)return out;
    const p=damagedParams(race,carId,raw);out={};
    for(const k of KEYS)if(p[k]!==DEFAULT_CAR[k])out[k]=p[k];
    const key=JSON.stringify(out);if(known.has(key))out=known.get(key);else known.set(key,out);
    seen.set(raw,out);return out;
  };
  const column=n=>MIDDLE.map(v=>slim(rawParams(race,carId,race.tick+n,v,standings)));
  const same=(a,b)=>a.every((p,i)=>p===b[i]);
  const segments=[];let last=null;
  const add=(n,col)=>{
    if(last&&same(last,col))return;
    last=col;const bins=[];
    col.forEach((p,i)=>{const hi=SPEED_EDGES[i]??0;if(bins.length&&bins.at(-1)[1]===p)bins.at(-1)[0]=hi;else bins.push([hi,p]);});
    segments.push([n===1?0:race.tick+n,bins]);
  };
  // 효과 창은 모두 2초보다 길어서, 처음과 끝이 같으면 그 사이에도 바뀌지 않는다.
  const first=column(1),end=column(HORIZON);add(1,first);
  if(!same(first,end)){for(let n=2;n<HORIZON;n++)add(n,column(n));add(HORIZON,end);}
  return segments;
}
