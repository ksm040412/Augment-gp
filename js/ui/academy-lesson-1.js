// 1강 기본 조작: 가속·조향·감속·정지. 통과는 버튼이 아니라 차의 실제 속도와 위치로만 정한다.
// 모두 0~890m 출발 직선 안이다 (첫 코너는 892m). 거리·속도는 제안.
import {cleanFail,kmh} from './academy-rules.js';

const TARGET=100/3.6,SLOW=80/3.6;
export const GATE_HALF=2.4; // 표시 고깔 간격의 절반. 차 폭 1.95m 의 중심이 이 안을 지나야 한다
export const GATES=Object.freeze([150,250,350,450].map((s,i)=>Object.freeze({s,l:i%2?3.5:-3.5})));
export const LINK=Object.freeze({gates:Object.freeze([{s:190,l:-3.5},{s:290,l:3.5}]),stop:Object.freeze([430,500])});
export const SLOW_ZONE=Object.freeze([600,690]),STOP_ZONE=Object.freeze([560,620]);
const cones=list=>list.map(g=>({...g,w:GATE_HALF}));

// 앞바퀴가 아니라 차 중심이 표시 지점의 선을 넘는 순간의 실제 옆 위치를 본다
function gates(x,list){
  const g=list[x.data.gate??=0];
  if(!g||x.s<g.s)return null;
  if(Math.abs(x.session.lateral-g.l)>GATE_HALF)return {fail:'표시 '+(x.data.gate+1)+'번을 놓쳤어요. 속도를 조금 줄이고 고깔 사이를 보며 미리 움직여 보세요.'};
  x.data.gate++;return null;
}
const side=l=>l<0?'왼쪽':'오른쪽';
function stopAt(x,[from,to]){
  if(x.s>to)return {fail:'정지 구역을 지나쳤어요. 조금 더 일찍 브레이크를 눌러 보세요.'};
  return x.frame.brake>0&&Math.abs(x.speed)<.9&&x.s>=from&&x.session.surface==='asphalt';
}
const toStop=(x,[from])=>x.s>=from?'정지 구역 안':(x.speed<2?'조금 모자라요. 살짝 가속 · ':'정지 구역까지 ')+Math.ceil(from-x.s)+'m';
export const LESSON_1={stages:[
  {mode:'배우기',name:'가속하기',goal:'시속 100km까지 가속',hint:'가속을 계속 누르고 계기판의 속도를 보세요.',control:'throttle',
    brief:['가속을 꾹 눌러 시속 100km까지 올려 보세요.'],
    build:()=>({car:{s:20,mps:0}}),marks:{run:[[25,150,6.5]]},
    step(x){const f=cleanFail(x);return f?{fail:f}:x.frame.throttle>0&&x.speed>=TARGET;},
    info:x=>'지금 '+kmh(x.speed)+' / 100km/h',progress:x=>x.speed/TARGET,
    result:x=>Math.round(x.moved)+'m 만에 시속 100km'},
  {mode:'연습',name:'좌우로 움직이기',goal:'고깔 사이 4곳 통과',hint:'짧게 톡톡 눌러 조금씩 움직이세요. 다음 고깔을 미리 보면 쉬워요.',control:'steer',
    brief:['왼쪽·오른쪽 고깔 사이를 차례로 지나가세요. 속도는 그대로 두어도 괜찮아요.'],
    build:()=>({car:{s:70,mps:25}}),
    marks:{gates:cones(GATES),run:GATES.map((g,i)=>[g.s-48,g.s+4,8,g.l])},
    step(x){const f=cleanFail(x);if(f)return {fail:f};return gates(x,GATES)??x.data.gate>=GATES.length;},
    info(x){const g=GATES[x.data.gate??0];return g?side(g.l)+' 고깔까지 '+Math.max(0,Math.ceil(g.s-x.s))+'m':'';},
    progress:x=>(x.data.gate??0)/GATES.length,result:()=>'표시 지점 4곳 모두 통과'},
  {mode:'연습',name:'속도 줄이기',goal:'시속 80km 이하로 감속',hint:'가속을 놓고 브레이크를 누르세요. 주황 구역 안에서 80km/h 아래면 성공이에요.',control:'brake',
    brief:['주황 구역 안에서 시속 80km 이하로 줄여 보세요. 멈추지는 않아도 돼요.'],
    build:()=>({car:{s:400,mps:46}}),
    marks:{brake:[540,SLOW_ZONE[1]],patches:[['brake',...SLOW_ZONE]],run:[[410,690,6.5]],boards:[[500,-1,'100'],[550,-1,'50'],[600,-1,'0']]},
    step(x){
      const f=cleanFail(x);if(f)return {fail:f};
      if(x.frame.brake>0)x.data.braked=true;
      if(x.s>SLOW_ZONE[1])return {fail:'아직 빨라요. 구역에 들어가기 전부터 브레이크를 눌러 보세요.'};
      return !!x.data.braked&&x.s>=SLOW_ZONE[0]&&x.speed<=SLOW;
    },
    info:x=>x.s<SLOW_ZONE[0]?'구역까지 '+Math.ceil(SLOW_ZONE[0]-x.s)+'m · '+kmh(x.speed)+'km/h':'지금 '+kmh(x.speed)+' → 80km/h',
    progress:x=>(x.s-400)/(SLOW_ZONE[1]-400),result:x=>'시속 '+kmh(x.speed)+'km까지 감속'},
  {mode:'연습',name:'정확히 멈추기',goal:'정지 구역 안에 멈추기',hint:'구역에 들어가면서 브레이크를 눌러 완전히 멈추세요.',control:'brake',
    brief:['이번에는 빨간 정지 구역 안에서 완전히 멈춰 보세요.'],
    build:()=>({car:{s:440,mps:28}}),
    marks:{brake:STOP_ZONE,patches:[['stop',...STOP_ZONE]],run:[[450,620,6.5]],boards:[[STOP_ZONE[0],1,'target'],[STOP_ZONE[1],1,'end']],banners:[[STOP_ZONE[1]+7,-1],[STOP_ZONE[1]+7,1]]},
    step(x){const f=cleanFail(x);return f?{fail:f}:stopAt(x,STOP_ZONE);},
    info:x=>toStop(x,STOP_ZONE),
    progress:x=>(x.s-440)/(STOP_ZONE[0]-440),result:()=>'정지 성공'},
  {mode:'도전',name:'한 번에 이어서',goal:'가속 → 고깔 2곳 → 정지',hint:'시속 100km를 넘긴 뒤 고깔 두 곳을 지나 정지 구역에 멈추세요.',
    brief:['이번에는 화살표가 없어요. 100km/h까지 가속하고, 고깔 두 곳을 지나 구역 안에 멈추세요.'],
    build:()=>({car:{s:20,mps:0}}),
    marks:{gates:cones(LINK.gates),patches:[['stop',...LINK.stop]],boards:[[LINK.stop[0],1,'target'],[LINK.stop[1],1,'end']]},
    step(x){
      const f=cleanFail(x);if(f)return {fail:f};
      if(x.speed>=TARGET)x.data.fast=true;
      const g=gates(x,LINK.gates);if(g)return g;
      const stopped=stopAt(x,LINK.stop);
      if(stopped===true&&!x.data.fast)return {fail:'시속 100km까지 올리지 않았어요. 출발할 때 더 세게 가속해 보세요.'};
      return stopped;
    },
    info(x){
      const g=LINK.gates[x.data.gate??0];
      return !x.data.fast?'가속 '+kmh(x.speed)+' / 100km/h':g?side(g.l)+' 고깔까지 '+Math.max(0,Math.ceil(g.s-x.s))+'m':toStop(x,LINK.stop);
    },
    progress:x=>(x.s-20)/(LINK.stop[0]-20)},
],
summary:()=>['가속 · 시속 100km','조향 · 고깔 사이 통과','감속과 정지 · 구역 안에 멈춤']};
