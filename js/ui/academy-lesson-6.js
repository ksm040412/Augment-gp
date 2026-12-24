// 6강 진화와 시너지: 엔진 카드 두 장을 가진 7랩에서 마지막 카드를 직접 장착한다. 진화·시너지 판정은 공식 그대로.
import {cleanFail,kmh,sec} from './academy-rules.js';
import {augmentationView} from '../sim/augment.js';
import {synergyRaceView,SYNERGY_TUNING} from '../sim/synergy-runtime.js';

const CARD='C01',HAVE=['R04','L01','C04'];
export const OFFER_SEED=1003; // 공식 추첨에서 1·3·5랩에 R04·L01·C04, 7랩에 고회전 엔진이 나오는 시드
export const DECK=Object.freeze([...HAVE.map((card,i)=>({card,lap:i*2+1})),{card:CARD,lap:7}]);
const evo=x=>augmentationView(x.race,x.id).cards.find(c=>c.id===CARD)?.evolution;
const engine=x=>synergyRaceView(x.race,x.id)?.completed.find(c=>c.id==='engine'&&c.stage===2);
const ON=SYNERGY_TUNING.engine.fromKmh; // 엔진 시너지가 켜지는 속도(km/h)
const RUN={s:20,mps:40},FROM=250/3.6,TO=300/3.6;
// 같은 직선에서 250 → 300km/h 까지 걸린 시간
function sprint(x,key){
  const fail=cleanFail(x);if(fail)return {fail};
  if(x.speed>=FROM&&x.data.from===undefined)x.data.from=x.ticks;
  if(x.s>840)return {fail:'직선이 끝났어요. 처음부터 가속을 계속 눌러 보세요.'};
  if(x.speed<TO)return false;
  x.memo[key]=x.ticks-(x.data.from??0);return true;
}
export const LESSON_6={stages:[
  {mode:'배우기',name:'진화 조건',goal:'고회전 엔진은 언제 진화할까요?',hint:'카드 상세에 진화 조건이 적혀 있어요. 7랩에 받은 고회전 엔진은 280km/h 이상 5초예요.',frozen:true,
    build:()=>({car:{s:20,mps:0}}),
    brief:['고회전 엔진: 280km/h 이상으로 5초 달리면 진화. 엔진 카드 2장: 시너지 1단계, 3장: 완성.'],
    choices:[{id:'speed',label:'280km/h로 5초'},{id:'rank',label:'1위 하기'}],
    choose:(x,id)=>id==='speed'||{note:'순위와는 상관없어요. 속도를 떠올려 보세요.'}},
  {mode:'연습',name:'마지막 카드 장착',goal:'결승선을 넘어 고회전 엔진 장착',hint:'이미 엔진 카드 두 장으로 1단계예요. 고회전 엔진을 고르면 세 장으로 완성돼요.',control:'throttle',
    build:x=>({offer:{seed:OFFER_SEED,picks:HAVE},car:{s:x.track.length-26,mps:40,lap:5}}),
    brief:['엔진 카드 2장을 이미 갖고 있어요. 결승선을 넘어 “고회전 엔진”을 장착해 3장을 채우세요.'],
    pickerNote:'고회전 엔진을 고르고 → 장착 확정',
    guard:(name,a)=>name==='confirm'&&a.cardId!==CARD?{ok:false,error:'academy',message:'엔진 카드 3장을 채워야 해요. “고회전 엔진”을 골라 보세요.'}:
      name!=='confirm'?{ok:false,error:'academy',message:'이번에는 리롤 없이 고회전 엔진을 장착해 보세요.'}:null,
    step(x){
      if(x.drive.selection.snapshot().owned.includes(CARD))return true;
      const fail=!x.drive.selection.held&&cleanFail(x);return fail?{fail}:false;
    },
    info:x=>x.drive.selection.held?'고회전 엔진을 고르세요':'결승선까지 '+Math.max(0,Math.ceil(x.track.length-x.s))+'m',
    result:()=>'엔진 카드 3장 완성'},
  {mode:'연습',name:'시너지 발동',goal:'시속 300km까지 가속',hint:ON+'km/h를 넘으면 엔진 시너지가 켜져 더 힘차게 가속해요.',control:'throttle',
    build:()=>({car:{...RUN,lap:6},cards:DECK}),marks:{run:[[30,700,8]],boards:[[60,-1,'augment']]},
    brief:['엔진 시너지는 '+ON+'km/h 이상에서 켜져요. 가속을 계속 눌러 300km/h까지 올려 보세요.'],
    step(x){if(engine(x)?.activeTicks>0)x.data.on=true;const r=sprint(x,'before');return r===true?!!x.data.on:r;},
    info:x=>(engine(x)?.activeTicks>0?'엔진 시너지 발동! ':ON+'km/h에서 발동 · ')+kmh(x.speed)+'km/h',progress:x=>x.speed/TO,
    result:x=>'시너지 발동 · 250→300km/h '+sec(x.memo.before)},
  {mode:'연습',name:'진화시키기',goal:'280km/h 이상 모두 5초',hint:'코너에서는 줄여도 괜찮아요. 280km/h 이상으로 달린 시간은 사라지지 않고 더해져요.',control:'throttle',
    build:()=>({car:{s:1650,mps:60,lap:6},cards:DECK}),
    marks:{run:[[1660,2296,7],[6,700,8]],brake:[1960,2150],patches:[['apex',2190,2240]],boards:[[1960,-1,'brake'],[120,-1,'evolve']]},
    brief:['코너를 하나 지나며 280km/h 이상을 모두 5초 채우세요. 코너에서는 줄여도 시간이 남아 있어요.'],
    step(x){const fail=cleanFail(x);if(fail)return {fail};
      if(evo(x)?.evolved)return true;
      return x.s>850&&x.s<1500?{fail:'5초를 다 채우지 못했어요. 직선에서는 가속을 끝까지 눌러 280km/h를 넘겨 보세요.'}:false;},
    info(x){const e=evo(x);return '280km/h 이상 '+(e?.current??0).toFixed(1)+' / '+(e?.required??5)+'초';},
    progress(x){const e=evo(x);return (e?.current??0)/(e?.required??5);},
    result:()=>'고회전 엔진 → 레드라인으로 진화!'},
  {mode:'도전',name:'진화 전후 비교',goal:'다시 시속 300km까지',hint:'아까와 같은 직선이에요. 진화한 엔진의 가속을 느껴 보세요.',control:'throttle',quiet:true,marks:null,
    build:()=>({car:{...RUN,lap:6},cards:DECK,evolved:{s:20,mps:84}}),
    brief:['진화한 엔진으로 같은 직선을 다시 달려요. 얼마나 빨라졌을까요?'],
    step:x=>sprint(x,'after'),info:x=>kmh(x.speed)+' / 300km/h',progress:x=>x.speed/TO},
],
summary:x=>['엔진 시너지 · '+ON+'km/h 이상에서 발동','진화 · 고회전 엔진 → 레드라인',
  '250→300km/h · 진화 전 '+(x.memo.before/60).toFixed(2)+'초 → 진화 후 '+(x.memo.after/60).toFixed(2)+'초']};
