// 방 목록 객체를 부르기 전에 worker 기억만으로 거르는 문. 저장하지 않고, 막은 요청은 하루 사용량에도 더하지 않는다.
// 한계: 이 기억은 서버 조각마다 따로 있고 조각이 내려가면 사라진다. 그래서 전체를 완전히 막지는 못한다. 정확한 횟수는 방 목록 객체가 센다.
import { GATE } from './limits.mjs';
const DAY=86400_000;
export function createGate({limits=GATE,now=Date.now}={}){
  const rows=new Map(); // '종류|인터넷 주소' → 이번 10분과 오늘의 횟수, 막아 둔 시각
  function row(who,kind,t){
    const key=kind+'|'+who,day=Math.floor(t/DAY);let r=rows.get(key);
    if(!r){
      // 기억이 끝없이 커지지 않게 가장 오래된 줄부터 버린다.
      if(rows.size>=limits.places)rows.delete(rows.keys().next().value);
      rows.set(key,r={at:t,n:0,day,sum:0,until:0});
    }
    if(t-r.at>=limits.windowMs||t<r.at){r.at=t;r.n=0;}
    if(r.day!==day){r.day=day;r.sum=0;}
    return r;
  }
  return {
    // 지나가도 되면 true. 막은 요청은 세지 않으므로, 계속 두드려도 막힌 시간이 늘어나지 않는다.
    pass(who,kind){
      const t=now(),l=limits.kinds[kind],r=row(who,kind,t);
      if(t<r.until||r.n>=l.window||r.sum>=l.day)return false;
      r.n++;r.sum++;return true;
    },
    // 방 목록이 '잠시 막음'이라고 답했다. 풀릴 때까지 다시 묻지 않는다.
    hold(who,kind,ms){const t=now();row(who,kind,t).until=t+Math.min(Math.max(0,ms),limits.windowMs);},
    size:()=>rows.size,
  };
}
export const clock={now:()=>Date.now()}; // 검사에서만 앞으로 돌린다
export const gate=createGate({now:()=>clock.now()});
