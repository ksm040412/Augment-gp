// 5강 증강: 카본 브레이크(C04, 제동력 +15%)를 장착하기 전과 뒤를 같은 구간(직선 → 제동 → 헤어핀)에서 비교한다.
// 고른 까닭: 공식 기본 카드이고, 제동 거리는 같은 조작에서 바로 눈과 숫자로 보인다. 거리·속도는 제안.
import {cleanFail,kmh} from './academy-rules.js';

const CARD='C04',HIGH=200/3.6,LOW=80/3.6;
export const OFFER_SEED=28; // 공식 추첨에서 고회전 엔진·C03·카본 브레이크가 나오는 시드
const EXIT=870,END=1172; // 제동은 헤어핀 앞에서 끝내고, 그대로 헤어핀을 돌아 나온다
const braking=(key,more)=>({control:'brake',
  build:x=>({car:{s:380,mps:30},...(key==='after'?{cards:[{card:CARD,lap:1}],car:{s:380,mps:30,lap:1}}:{})}),
  marks:{run:[[390,1165,7]],brake:[690,860],patches:[['apex',980,1035]],boards:[[720,-1,'brake']]},
  enter(x){x.data={prev:x.speed,dist:x.moved};},
  step(x){
    const d=x.data,v=x.speed,p=d.prev,from=d.dist;d.prev=v;d.dist=x.moved;
    const fail=cleanFail(x);if(fail)return {fail};
    if(d.done)return x.s>=END;
    if(x.s>EXIT)return {fail:'직선이 끝났어요. 시속 200km를 넘으면 바로 브레이크를 꾹 눌러 보세요.'};
    if(v>=HIGH)d.ready=true;
    if(!d.ready&&x.frame.brake>0&&v<HIGH-8)return {fail:'아직 시속 200km가 안 됐어요. 더 가속한 뒤 브레이크를 눌러야 거리를 잴 수 있어요.'};
    // 200 → 80km/h 를 지나는 순간의 위치를 두 계산 사이에서 보간해 잰다
    const at=line=>from+(x.moved-from)*(p-line)/(p-v);
    if(d.ready&&p>=HIGH&&v<HIGH){d.start=at(HIGH);d.off=0;}
    if(d.start!==undefined&&v<HIGH&&x.frame.brake<=0)d.off++;
    if(v>=HIGH)d.start=undefined;
    if(d.start===undefined||v>LOW)return false;
    if(d.off>6)return {fail:'중간에 브레이크를 놓으면 거리를 잴 수 없어요. 80km/h가 될 때까지 꾹 눌러 보세요.'};
    x.memo[key]=at(LOW)-d.start;d.done=true;return false;
  },
  info:x=>x.data.done?'제동 거리 '+metres(x.memo[key])+' · 헤어핀을 돌아 나가세요':x.data.start!==undefined?'재는 중 · '+kmh(x.speed)+' → 80km/h':x.data.ready?'지금 브레이크를 꾹!':'가속 '+kmh(x.speed)+' / 200km/h',
  progress:x=>(x.s-380)/(END-380),
  ...more,
});
const metres=v=>v.toFixed(1)+'m';
const no=message=>({ok:false,error:'academy',message});
const candidate=(x,id)=>x.drive.selection.snapshot().offer?.candidates[id];
export const LESSON_5={stages:[
  braking('before',{mode:'배우기',name:'장착 전 제동 거리',goal:'200 → 80km/h 제동 거리 재기',hint:'시속 200km를 넘기고 브레이크를 80km/h가 될 때까지 꾹 누르세요.',
    brief:['증강이 없는 차로 먼저 재요. 200km/h를 넘기면 80km/h까지 꾹 밟고, 헤어핀을 돌아 나가세요.'],
    result:x=>'장착 전 제동 거리 '+metres(x.memo.before)}),
  {mode:'배우기',name:'카드 읽기',goal:'가장 드문 등급은?',hint:'실버(일반) → 골드(희귀) → 전설 순서로 드물어요.',frozen:true,
    build:()=>({car:{s:200,mps:0}}),
    brief:['카드에는 등급·이름·효과가 있어요. 실버=일반, 골드=희귀, 그 위가 전설이에요.'],
    choices:[{id:'common',label:'실버'},{id:'rare',label:'골드'},{id:'legendary',label:'전설'}],
    choose:(x,id)=>id==='legendary'||{note:'한 단계 더 위가 있어요. 다시 골라 보세요.'}},
  {mode:'연습',name:'한 장만 리롤',goal:'마음에 안 드는 한 장만 리롤',hint:'카드 아래의 리롤을 누르면 그 카드만 같은 등급으로 바뀌어요.',control:'pick',
    build:()=>({offer:{seed:OFFER_SEED}}),
    pickerNote:'카본 브레이크는 두고, 다른 한 장만 리롤',
    guard:(name,a,x)=>name==='confirm'?no('먼저 카본 브레이크가 아닌 카드 한 장을 리롤해 보세요.'):
      name==='reroll'&&candidate(x,a.index)===CARD?no('카본 브레이크는 이번에 쓸 카드예요. 다른 카드를 리롤해 보세요.'):null,
    step:x=>x.drive.selection.snapshot().remainingRerolls<4,info:()=>'한 장만 리롤'},
  {mode:'연습',name:'장착하기',goal:'카본 브레이크 장착',hint:'카본 브레이크를 고르고 장착 확정을 누르세요.',control:'pick',
    pickerNote:'카본 브레이크를 고르고 → 장착 확정',
    guard:(name,a)=>name==='confirm'&&a.cardId!==CARD?no('이번에는 제동을 비교할 거예요. “카본 브레이크”를 골라 보세요.'):
      name==='reroll'?no('리롤은 한 번이면 충분해요. 이제 카본 브레이크를 장착해 보세요.'):null,
    step:x=>x.drive.selection.snapshot().owned.includes(CARD),info:()=>'카본 브레이크 장착',
    result:()=>'카본 브레이크 장착 · 제동력 +15%'},
  braking('after',{mode:'도전',name:'장착 후 제동 거리',goal:'같은 방법으로 다시 재기',hint:'200km/h를 넘기고 80km/h가 될 때까지 브레이크를 꾹 누르세요.',
    brief:['이제 카본 브레이크를 달았어요. 똑같이 달려서 제동 거리를 비교해 보세요.'],
    result:x=>'제동 거리 '+metres(x.memo.before)+' → '+metres(x.memo.after)}),
  {mode:'연습',name:'보유 증강 확인',goal:'일시정지 → 보유 증강 열기',hint:'위쪽의 일시정지(⏸)를 누르고 “보유 증강”을 열어 본 뒤 닫으세요.',frozen:true,always:true,hands:false,
    build:()=>({car:{s:200,mps:0,lap:1},cards:[{card:CARD,lap:1}]}),
    brief:['경기 중에도 내 카드를 볼 수 있어요. ⏸ → “보유 증강”을 연 뒤 닫아 보세요.'],
    step(x){if(x.page==='owned')x.data.seen=true;return !!x.data.seen&&x.page===null;}},
],
summary:x=>['장착 전 제동 거리 '+metres(x.memo.before),'장착 후 제동 거리 '+metres(x.memo.after),
  '차이 '+metres(x.memo.before-x.memo.after)+' · 카본 브레이크 제동력 +15%']};
