// 4강 추월과 경기 매너: 공식 추월 기록과 공식 블루 플래그를 그대로 읽는다. 거리·속도는 제안.
import {cleanFail} from './academy-rules.js';
import {deltaS} from '../sim/track.js';
import {CAR_SIZE} from '../sim/params.js';

export const SLOW='car-1',LEADER='car-2';
// 기존 판정 그대로: 추월은 확정 전에 직접 가속한 0.5초, 양보는 직접 조작한 0.2초가 있어야 인정한다. 자동 가속은 세지 않는다.
export const PASS_DRIVE_TICKS=30,YIELD_DRIVE_TICKS=12;
export const FOLLOW=Object.freeze({min:10,max:30,ticks:240});
const PACES={[SLOW]:.52,[LEADER]:.88};
const gapTo=(x,id)=>deltaS(x.track,x.s,x.race.byId[id].session.s)-CAR_SIZE.length;
const gas=x=>x.drive.manualGas&&x.frame.throttle>0;

const pass=more=>({control:'throttle',
  enter(x){x.data={drive:0,ticks:x.ticks};},
  step(x){
    const fail=cleanFail(x);if(fail)return {fail};
    const dt=x.ticks-x.data.ticks;x.data.ticks=x.ticks;
    if(gas(x)&&x.speed>0)x.data.drive+=dt;
    if(x.race.overtakes.log.some(e=>e.passerId===x.id&&e.passedId===SLOW))
      return x.data.drive>=PASS_DRIVE_TICKS||{fail:'직접 가속하지 않은 추월은 인정되지 않아요. 가속을 눌러 앞질러 보세요.'};
    if(gapTo(x,SLOW)>150)return {fail:'앞차가 멀어졌어요. 가속을 유지하며 다시 해 보세요.'};
    return false;
  },
  info(x){const g=gapTo(x,SLOW);return g>0?'앞차까지 '+Math.ceil(g)+'m':g>-CAR_SIZE.length*2?'나란히! 그대로 유지':'앞섰어요. 0.5초 유지';},
  progress:x=>1-(gapTo(x,SLOW)+10)/110,
  result:()=>'접촉 없이 추월',
  ...more,
});
export const LESSON_4={stages:[
  {mode:'배우기',name:'안전거리',goal:'앞차와 10~30m로 4초',hint:'가까워지면 가속을 놓고, 멀어지면 다시 누르세요.',control:'throttle',
    brief:['앞차와 10~30m 거리를 4초 동안 지켜 보세요. 가까우면 가속을 놓으면 돼요.'],
    build:()=>({car:{s:20,mps:36},cars:{[SLOW]:{s:100,mps:30}},paces:PACES}),
    marks:{run:[[30,700,8]]},
    enter(x){x.data={keep:0,ticks:x.ticks};},
    step(x){
      const fail=cleanFail(x);if(fail)return {fail};
      const g=gapTo(x,SLOW),dt=x.ticks-x.data.ticks;x.data.ticks=x.ticks;
      if(g<0)return {fail:'앞차를 앞질렀어요. 이번에는 뒤에서 거리를 지켜 보세요.'};
      if(g>220)return {fail:'앞차가 너무 멀어졌어요. 가속해서 따라가 보세요.'};
      // 이어서 4초. 벗어나면 처음부터 다시 센다
      x.data.keep=g>=FOLLOW.min&&g<=FOLLOW.max?x.data.keep+dt:0;
      return x.data.keep>=FOLLOW.ticks;
    },
    info(x){const g=gapTo(x,SLOW);return Math.max(0,Math.round(g))+'m · '+(g>FOLLOW.max?'조금 더 가까이':g<FOLLOW.min?'너무 가까워요':'좋아요 '+(x.data.keep/60).toFixed(1)+' / 4초');},
    progress:x=>(x.data.keep??0)/FOLLOW.ticks,result:()=>'안전거리 4초 유지'},
  pass({mode:'연습',name:'옆 공간으로 추월',goal:'느린 차를 접촉 없이 추월',hint:'빈 왼쪽으로 먼저 옮긴 뒤 가속을 유지하세요. 옆에 있을 때는 상대 쪽으로 붙지 마세요.',
    brief:['앞차 왼쪽이 비어 있어요. 먼저 옆으로 옮기고, 가속해서 앞지르세요.'],
    build:()=>({car:{s:30,mps:33,offset:1},cars:{[SLOW]:{s:112,mps:28,offset:3}},paces:PACES}),
    marks:{run:[[45,520,8,-3.6]],boards:[[75,-1,'pass']]}}),
  pass({mode:'도전',name:'다른 곳에서 추월',goal:'코너 전 직선에서 추월',hint:'이번에는 오른쪽이 비어 있어요. 코너 전에 끝내지 못하면 뒤에서 기다려도 괜찮아요.',
    brief:['이번에는 어느 쪽이 비었는지 직접 보고, 다음 코너 전에 앞질러 보세요.'],
    build:()=>({car:{s:1650,mps:33,offset:-1},cars:{[SLOW]:{s:1722,mps:28,offset:-3}},paces:PACES}),marks:null}),
  {mode:'연습',name:'블루 플래그 양보',goal:'뒤차에 길 비켜 주기',hint:'파란 깃발은 한 바퀴 앞선 차가 뒤에 왔다는 뜻이에요. 한쪽에서 똑바로 달리며 가속을 놓으세요.',control:null,
    brief:['파란 깃발은 “한 바퀴 앞선 차가 온다”는 뜻이에요. 한쪽에서 가속을 놓고 보내 주세요.'],
    build:()=>({car:{s:110,mps:34,offset:-3.6},cars:{[LEADER]:{s:25,mps:44,lap:1}},paces:PACES,blueFlags:true}),
    marks:{run:[[120,700,8,-3.6]],boards:[[150,-1,'yield']]},
    enter(x){x.data={drive:0,seen:false,ticks:x.ticks,flagged:0};},
    step(x){
      const fail=cleanFail(x);if(fail)return {fail};
      const f=x.frame,dt=x.ticks-x.data.ticks,flag=x.race.blueFlags.get(x.id);x.data.ticks=x.ticks;
      if(x.speed>0&&(gas(x)||f.brake>0||Math.abs(f.steer)>.02))x.data.drive+=dt;
      if(flag?.id===LEADER){x.data.seen=true;x.data.flagged+=dt;}
      const gap=deltaS(x.track,x.s,x.race.byId[LEADER].session.s);
      if(!flag&&gap>7&&gap<120)return x.data.seen&&x.data.drive>=YIELD_DRIVE_TICKS||
        {fail:'조작 없이 지나간 양보는 인정되지 않아요. 직접 운전하며 보내 주세요.'};
      if(x.data.flagged>900)return {fail:'뒤차가 아직 못 지나갔어요. 한쪽에서 가속을 놓고 보내 주세요.'};
      return false;
    },
    hands:false, // 위의 0.2초 규칙을 쓴다 (기존 판정)
    info(x){const g=-gapTo(x,LEADER)-2*CAR_SIZE.length;return x.race.blueFlags?.get(x.id)?(g>0?'파란 깃발! 뒤차 '+Math.ceil(g)+'m':'지나가는 중 · 그대로'):'뒤차가 다가와요';},
    progress:x=>x.data.seen?.5:.1},
],
summary:()=>['안전거리 · 10~30m 4초 유지','추월 · 서로 다른 두 곳에서 접촉 없이','블루 플래그 · 안전하게 양보']};
