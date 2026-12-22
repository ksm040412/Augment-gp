// 3강 코너 공략: 감속 → 정점 → 탈출. 차가 실제로 지난 위치와 속도만 본다. 구간 좌표는 하버 링 중심선 거리(m), 제안.
import {cleanFail,kmh} from './academy-rules.js';

// entry = 코너가 가장 급해지기 시작하는 곳. 공식 AI 가 최저 속도에 닿는 위치(955·2247m)를 재서 정했다
const HAIRPIN={from:560,mps:46,brake:[730,950],entry:950,apex:[980,1035],exit:[1050,1170],end:1172};
const LAST={from:1800,mps:44,brake:[1960,2150],entry:2190,apex:[2190,2240],exit:[2245,2296],end:2297};
const corner=(key,c,more)=>({
  build:()=>({car:{s:c.from,mps:c.mps}}),
  marks:{brake:c.brake,run:[[c.from+10,c.end-4,6]],patches:[['brake',...c.brake],['apex',...c.apex],['exit',...c.exit]],
    boards:[[c.brake[0]-50,-1,'50'],[c.brake[0],-1,'brake'],[c.apex[0],1,'apex'],[c.exit[0],-1,'exit']]},
  enter(x){x.data={part:0,peak:0,min:Infinity,prev:x.speed};},
  step(x){
    const d=x.data,f=x.frame,v=x.speed,p=d.prev;d.prev=v;
    const fail=cleanFail(x);if(fail)return {fail};
    if(x.s<c.from-30)return {fail:'반대쪽으로 갔어요. 화살표가 가리키는 쪽으로 달려 보세요.'};
    if(x.s<c.entry)d.peak=Math.max(d.peak,v);
    if(f.brake>0&&d.brakeAt===undefined){d.brakeAt=x.s;d.brakeV=p;}
    if(d.entry===undefined&&x.s>=c.entry)d.entry=v;
    if(x.s>=c.entry&&x.s<=c.exit[0])d.min=Math.min(d.min,v);
    // 순서대로만 채운다: 직선 제동 → 오른쪽으로 돌며 안쪽 통과 → 탈출 재가속
    if(d.part===0&&f.brake>0&&x.s>=c.brake[0]-120&&x.s<=c.brake[1]&&d.brakeV-v>=2)d.part=1;
    else if(d.part===1&&x.s>=c.apex[0]&&x.s<=c.apex[1]&&f.steer>.03&&v>1)d.part=2;
    else if(d.part===2&&x.s>=c.exit[0]&&x.s<=c.exit[1]&&f.throttle>0&&v>p&&v>1)d.part=3;
    if(x.s<c.end)return false;
    if(d.part<3)return {fail:['코너 전에 브레이크를 쓰지 않았어요. 직선에서 먼저 속도를 줄여 보세요.','코너 안쪽을 지나지 못했어요. 감속한 뒤 오른쪽으로 부드럽게 도세요.','나오면서 다시 가속하지 않았어요. 코너가 끝나면 가속을 눌러 보세요.'][d.part]};
    x.memo[key]={entry:d.entry,min:d.min,exit:v,brakeAt:d.brakeAt};
    return true;
  },
  info(x){
    const p=x.data.part??0;
    return p===0?(x.s<c.brake[0]?'제동 구역까지 '+Math.ceil(c.brake[0]-x.s)+'m':'지금 브레이크!'):p===1?'안쪽으로 돌기 · '+kmh(x.speed)+'km/h':p===2?'나오면서 가속':'좋아요! 끝까지';
  },
  progress:x=>(x.s-c.from)/(c.end-c.from),
  result:x=>'진입 '+kmh(x.memo[key].entry)+' · 탈출 '+kmh(x.memo[key].exit)+'km/h',
  ...more,
});
// 한 줄 조언. 기준은 제안: 진입과 코너 최저 속도 차이가 크면 코너 안에서 더 줄인 것 = 브레이크가 늦음
export function cornerAdvice(first,last){
  const inside=(last.entry-last.min)*3.6;
  if(inside>35)return '브레이크가 늦었어요. 코너에 들어가기 전에 감속을 끝내 보세요.';
  if(last.min*3.6<55)return '너무 많이 줄였어요. 조금 덜 줄여도 돌 수 있어요.';
  if((last.exit-last.min)*3.6<25)return '탈출 가속이 늦었어요. 조향을 풀면서 가속을 더 일찍 눌러 보세요.';
  if(last.exit>first.exit+.3)return '처음보다 빠르게 빠져나왔어요. 아주 좋아요!';
  return '감속과 탈출이 안정적이에요. 이 느낌을 기억하세요.';
}
export const LESSON_3={stages:[
  corner('first',HAIRPIN,{mode:'배우기',name:'헤어핀 배우기',goal:'줄이고 → 안쪽 → 다시 가속',hint:'직선에서 먼저 브레이크, 안쪽을 지나면서 조향을 풀고 가속하세요.',control:'brake',
    brief:['크게 도는 헤어핀이에요. 주황 구역에서 브레이크, 안쪽을 지나 나오면서 가속하세요.']}),
  corner('other',LAST,{mode:'연습',name:'다른 코너',goal:'마지막 오른쪽 코너 통과',hint:'헤어핀보다 짧은 코너예요. 줄인 뒤 결승선 쪽으로 가속하세요.',control:'steer',
    brief:['헤어핀보다 짧게 꺾이는 코너예요. 순서는 똑같아요. 감속 → 안쪽 → 가속.']}),
  corner('last',HAIRPIN,{mode:'도전',name:'헤어핀 혼자서',goal:'안내 없이 헤어핀 통과',hint:'처음과 같은 헤어핀이에요. 감속 → 안쪽 → 가속.',quiet:true,marks:null,info:()=>'배운 대로 혼자 돌아 보세요',
    brief:['처음 그 헤어핀이에요. 이번에는 도로 안내가 없어요.']}),
],
summary:x=>{const {first:a,last:b}=x.memo;return [
  '진입 속도 · 처음 '+kmh(a.entry)+' → 지금 '+kmh(b.entry)+'km/h','탈출 속도 · 처음 '+kmh(a.exit)+' → 지금 '+kmh(b.exit)+'km/h',cornerAdvice(a,b)];}};
