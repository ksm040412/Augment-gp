// 7강 파손과 수리: 공식 파손·응급 수리·자동 수리 규칙을 그대로 쓴다.
import {cleanFail,kmh,sec} from './academy-rules.js';
import {damageOf,DAMAGE_PARTS,DAMAGE_PART_LABELS} from '../sim/damage.js';
import {readRepair} from '../sim/damage-recovery.js';

export const DAMAGE_START=74; // 제안: 공식 '심각' 단계. 14 는 그립 2.5% 차이라 느끼기 어렵다
export const LAST_CORNER=Object.freeze({from:1840,entry:2082,exit:2284,end:2292});
const cornerRun=(key,more)=>({
  control:'steer',
  marks:{brake:[1985,2095],run:[[1850,2290,6.5]],patches:[['apex',2150,2215]],boards:[[1985,-1,'brake']]},
  build:x=>({car:{s:LAST_CORNER.from,mps:36},damage:x.memo.damage}),
  enter(x){x.data={min:Infinity,ticks:0};},
  step(x){
    const fail=cleanFail(x);if(fail)return {fail};
    x.data.ticks++;
    if(x.s>=LAST_CORNER.entry&&x.s<=LAST_CORNER.exit)x.data.min=Math.min(x.data.min,x.speed);
    if(x.s<LAST_CORNER.end&&x.s>LAST_CORNER.from-20)return false;
    if(x.s<=LAST_CORNER.from-20&&x.moved<100)return {fail:'반대쪽으로 갔어요. 파란 화살표를 따라 달려 보세요.'};
    x.memo[key]={ticks:x.data.ticks,min:x.data.min,limit:limitOf(x),loss:loss(x)};
    return true;
  },
  info:x=>x.s<LAST_CORNER.entry?'코너까지 '+Math.ceil(LAST_CORNER.entry-x.s)+'m':'코너 통과 중',
  progress:x=>(x.s-LAST_CORNER.from)/(LAST_CORNER.end-LAST_CORNER.from),
  ...more,
});
// 이 코너에서 버틸 수 있는 속도: 공식 차 수치(파손 반영)와 코너 최소 반지름 42m 로 계산한 참고값
const LAST_RADIUS=42;
const limitOf=x=>{
  const p=x.session.params,v=damageOf(x.race,x.id)?.performance??{},f=k=>1+(v[k]??0)/100;
  return Math.sqrt(p.grip*f('grip')*p.yawGripMargin*f('yawGripMargin')*LAST_RADIUS);
};
const compare=(x,key)=>sec(x.memo[key].ticks)+' · 코너 최저 '+kmh(x.memo[key].min)+'km/h · 코너 한계 약 '+kmh(x.memo[key].limit)+'km/h';
const loss=(x)=>{const v=damageOf(x.race,x.id)?.performance.grip;return v?'코너링 그립 '+String(v).replace('-','−')+'%':'성능 손실 없음';};
export const LESSON_7={stages:[
  cornerRun('fresh',{mode:'배우기',name:'정상 차로 달리기',goal:'오른쪽 코너 통과',hint:'코너 전에 가속을 놓거나 브레이크로 줄이고, 도로 안쪽으로 부드럽게 도세요.',
    brief:['먼저 멀쩡한 차로 코너를 돌아요.','이 느낌을 기억해 두세요.'],enterMemo:x=>{x.memo.damage=null;},
    result:x=>'정상 차 '+sec(x.memo.fresh.ticks)+' · 한계 약 '+kmh(x.memo.fresh.limit)+'km/h'}),
  {mode:'배우기',name:'파손 확인',goal:'어디가 파손됐나요?',hint:'화면 왼쪽 위의 차 그림에서 빨간 부위를 보세요.',frozen:true,
    build(x){x.memo.damage={frontWing:DAMAGE_START};return {car:{s:LAST_CORNER.from,mps:0},damage:x.memo.damage};},
    brief:['차가 부서졌어요. 왼쪽 위 차 그림에서 빨간 부위를 고르세요.'],
    choices:DAMAGE_PARTS.map(id=>({id,label:DAMAGE_PART_LABELS[id]})),
    choose:(x,id)=>id==='frontWing'||{note:'거기는 멀쩡해요. 차 그림의 맨 앞을 보세요.'},
    result:x=>'프론트 윙 심각 손상 · '+loss(x)},
  cornerRun('hurt',{mode:'연습',name:'파손된 차로 달리기',goal:'파손된 채 같은 코너',hint:'앞날개가 망가지면 차가 덜 돌아요. 아까보다 더 일찍, 더 많이 줄이세요.',
    brief:['같은 코너를 다시 돌아요.','차가 덜 돌아서 더 일찍 줄여야 해요.'],
    result:x=>'파손 차 '+sec(x.memo.hurt.ticks)+' · 한계 '+kmh(x.memo.fresh.limit)+' → '+kmh(x.memo.hurt.limit)+'km/h'}),
  {mode:'배우기',name:'응급 수리',goal:'결승선을 넘어 긴급 정비',hint:'증강 선택 화면의 “긴급 정비”를 누르고 리롤 1회로 정비하세요.',control:'throttle',
    build:x=>({offer:{seed:28,picks:['C01']},car:{s:x.track.length-26,mps:30,lap:1},damage:x.memo.damage}),
    brief:['3·5·7랩 증강 선택 때 리롤 1회로 고칠 수 있어요. 결승선을 넘어 “긴급 정비”를 누르세요.'],
    // 교육에서는 정비를 해 본 뒤 끝낸다. 카드 장착은 5강에서 다룬다.
    guard:(name)=>name==='confirm'?{ok:false,error:'academy',message:'이번에는 카드 대신 “긴급 정비”를 먼저 눌러 보세요.'}:
      name==='reroll'?{ok:false,error:'academy',message:'리롤은 긴급 정비에 쓸 거예요. “긴급 정비”를 눌러 보세요.'}:null,
    step(x){
      const used=readRepair(x.race,x.id);
      if(!x.drive.selection.held&&!used?.emergencyUses){const fail=cleanFail(x);if(fail)return {fail};}
      if(!used?.emergencyUses)return false;
      const e=used.history.find(h=>h.type==='emergency');
      x.memo.damage={frontWing:e.after};x.memo.emergency=e;
      return true;
    },
    pickerNote:'“긴급 정비”를 누르고 → 리롤 1회로 정비',
    info:x=>x.drive.selection.held?'긴급 정비를 누르세요':'결승선까지 '+Math.max(0,Math.ceil(x.track.length-x.s))+'m',
    result:x=>'응급 수리 · 파손 '+x.memo.emergency.before+' → '+x.memo.emergency.after+' (리롤 1회)'},
  {mode:'연습',name:'달리며 자동 수리',goal:'깨끗하게 반 바퀴',hint:'깨끗하게 달린 거리만 쌓여요. 다른 차를 뒤에서 세게 들이받으면 쌓은 거리가 0이 됩니다.',control:'steer',
    build:x=>({car:{s:4,mps:20,lap:3},damage:x.memo.damage}),
    marks:{brake:[770,900],run:[[10,1165,7]],patches:[['apex',980,1035]],boards:[[770,-1,'brake'],[40,1,'repair']]},
    brief:['깨끗하게 반 바퀴마다 조금씩 고쳐져요. 가벼운 접촉은 괜찮지만 앞차를 세게 들이받으면 거리가 0이 돼요.'],
    step(x){
      const fail=cleanFail(x);if(fail)return {fail};
      const e=readRepair(x.race,x.id)?.history.find(h=>h.type==='auto');
      if(!e)return false;
      x.memo.damage={frontWing:e.after};x.memo.auto=e;
      return true;
    },
    info:x=>'깨끗한 거리 '+Math.ceil(readRepair(x.race,x.id)?.remainingMeters??0)+'m 남음',
    progress:x=>readRepair(x.race,x.id)?.fraction??0,
    result:x=>'자동 수리 · 파손 '+x.memo.auto.before+' → '+x.memo.auto.after},
  cornerRun('fixed',{mode:'도전',name:'수리한 차로 달리기',goal:'안내 없이 같은 코너',hint:'처음 달렸던 느낌과 비교해 보세요.',quiet:true,marks:null,
    brief:['수리한 차로 같은 코너를 돌아요.','이번에는 도로 안내가 없어요.']}),
],
summary:x=>['정상 '+compare(x,'fresh'),'파손 '+compare(x,'hurt'),'수리 뒤 '+compare(x,'fixed'),
  '파손 '+DAMAGE_START+' → 응급 '+x.memo.emergency.after+' → 자동 '+x.memo.auto.after+' · 지금 '+x.memo.fixed.loss]};
