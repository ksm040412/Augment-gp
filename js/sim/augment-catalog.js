import { STAGE4_C06 } from './stage4-restart.js';
// PRD v1.9 §6 / docs/AUGMENTS.md, Stage 3 trial only: 6 common, 5 rare, 6 legendary.
// Values are the documented trial design, not retuned or selected automatically.
const frozen = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) frozen(child);
    Object.freeze(value);
  }
  return value;
};
const stat = (stat, bp) => ({kind:'stat',stat,bp});
const trial = (mechanic, options) => ({kind:'trial',mechanic,...options});
const desc = {
  C01:'최고속도 +4%', C02:'GO 뒤 첫 랩에서 최대 6초 동안 가속 +40%', C03:'그립 +6%, 최고속도 −1%',
  C04:'제동력 +15%', C05:'이탈 추가 감속 −50%, 정상 복귀 뒤 2초 가속 +8%', C07:'가속 +7%, 그립 −2%',
  R01:'정상 추월 확정 뒤 3초 가속 +25%', R02:'선두에서 한 계단 낮을 때마다 최고속도 +1%, 최대 +7%',
  R03:'장착 뒤 이탈 없는 완주 랩당 최고속도 +2%, 최대 +4%', R04:'8·9·10랩 최고속도 +3/6/9%, 가속 +5/10/15%',
  R06:'같은 랩의 바로 뒤 차가 10m 이내면 제동력 +12%, 그립 +8%',
  L01:'최고속도 +15%, 그립 −5%', L02:'같은 랩 바로 앞차 20m 이내에서 가속 +15%, 최고속도 +10%',
  L03:'출발 전 최초 8위만 3위로 이동하며 남은 리롤을 모두 소모',
  L05:'지정 코너 제동 120km/h 충전 후 지정 출구에서 4초간 가속 +35%, 최고속도 +15%. 평상시 페널티 없음',
  L06:'1·3·5·7랩 장착 시 8랩까지 가속 −5/−7/−10/−15%. 9·10랩 가속 +35%, 최고속도 +20%, 그립 +15%',
  L07:'최고속도·그립·제동력 +10%, 가속 +12%. 벽 또는 이탈 시 그 랩만 가속 −10%로 교체',
};
const card = (id, name, tier, tags, effects) => ({ id, name, tier, tags, desc:desc[id], effects, stage:3 });
export const TRIAL_AUGMENTS = frozen(Object.fromEntries([
  card('C01','고회전 엔진','common',['엔진'],[stat('vmax',400)]),
  card('C02','런치 컨트롤','common',['가속'],[trial('launch',{durationTicks:6*60, engineAccel:4000})]),
  card('C03','다운포스 윙','common',['코너','방어'],[stat('grip',600),stat('vmax',-100)]),
  card('C04','카본 브레이크','common',['제동'],[stat('brakeDecel',1500)]),
  card('C05','잔디 주행 키트','common',['코너'],[trial('grass-kit',{offTrackDragScale:.5,durationTicks:2*60,engineAccel:800})]),
  card('C07','경량 섀시','common',['가속'],[stat('engineAccel',700),stat('grip',-200)]),
  card('R01','추월 본능','rare',['추월'],[{kind:'timed',trigger:'overtake',stat:'engineAccel',bp:2500,durationTicks:3*60}]),
  card('R02','언더독','rare',['추월'],[trial('underdog',{perPlace:100,maxBp:700})]),
  card('R03','클린 랩','rare',['성장'],[trial('clean-lap',{perLap:200,maxSteps:2})]),
  card('R04','마지막 스퍼트','rare',['엔진'],[trial('lap-table',{table:{
    8:{vmax:300,engineAccel:500},9:{vmax:600,engineAccel:1000},10:{vmax:900,engineAccel:1500},
  }})]),
  card('R06','압박 수비','rare',['제동','방어'],[trial('rear-pressure',{range:10,brakeDecel:1200,grip:800})]),
  card('L01','트윈 터보','legendary',['엔진','도박'],[stat('vmax',1500),stat('grip',-500)]),
  card('L02','그림자 추격자','legendary',['추월'],[trial('chase',{range:20,engineAccel:1500,vmax:1000})]),
  card('L03','그리드 계약','legendary',['도박','특수'],[trial('grid-contract',{initialSlot:8,destinationSlot:3})]),
  card('L05','파워 뱅크','legendary',['제동','성장'],[trial('power-bank',{
    chargeMps:120/3.6,durationTicks:4*60,engineAccel:3500,vmax:1500,
  })]),
  card('L06','올인','legendary',['도박'],[trial('all-in',{
    penalties:{1:-500,3:-700,5:-1000,7:-1500},throughLap:8,
    rewards:{9:{engineAccel:3500,vmax:2000,grip:1500},10:{engineAccel:3500,vmax:2000,grip:1500}},
  })]),
  card('L07','완벽주의자','legendary',['코너'],[trial('perfectionist',{
    active:{vmax:1000,grip:1000,brakeDecel:1000,engineAccel:1200},failed:{engineAccel:-1000},
  })]),
].map(c => [c.id,c])));
// Authoritative opt-in Harbor trial. Normal games still use the original 17.
export const STAGE4_AUGMENTS = frozen(Object.fromEntries([
  ...Object.values(TRIAL_AUGMENTS),
  {...STAGE4_C06,name:'리스타트',tier:'common',stage:4,tags:['가속'],
   desc:'매 랩 처음 실제 제동으로 100km/h 미만 감속 후 재가속하면 4초간 가속 +20%. 정지 출발 제외.'},
  {id:'R05',name:'집중 주행',tier:'rare',stage:4,tags:['코너'],
   desc:'장착한 랩부터 매 랩 첫 15초간 그립 +15%.',
   effects:[trial('lap-window',{durationTicks:900,stats:{grip:1500}})]},
  {id:'L04',name:'한계 돌파',tier:'legendary',stage:4,tags:['가속','도박'],
   desc:'장착한 랩부터 매 랩 첫 10초간 가속 +35%, 그립 −8%.',
   effects:[trial('lap-window',{durationTicks:600,stats:{engineAccel:3500,grip:-800}})]},
].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(c=>[c.id,c])));


export const trialCard = id => typeof id==='string'&&Object.hasOwn(STAGE4_AUGMENTS,id)?STAGE4_AUGMENTS[id]:null;
export const trialCatalog = stage4 => stage4===true?STAGE4_AUGMENTS:TRIAL_AUGMENTS;

// L03 explicitly has no ordinary grant path: a future caller must commit both
// returned outputs in the same selection transaction, or commit neither.
export function planGridContract({initialOrder, order, carId, preStart, lap, remainingRerolls} = {}) {
  const {initialSlot,destinationSlot} = TRIAL_AUGMENTS.L03.effects[0];
  if (preStart !== true || lap !== 1 || !Array.isArray(initialOrder) || !Array.isArray(order)
      || initialOrder.length !== 8 || order.length !== 8
      || Array.from(initialOrder).some(id => typeof id !== 'string' || !id)
      || new Set(initialOrder).size !== 8 || Array.from(order).some((id,i) => id !== initialOrder[i])
      || initialOrder[initialSlot-1] !== carId
      || !Number.isSafeInteger(remainingRerolls) || remainingRerolls < 0) return null;
  const next = [...order];
  next.splice(destinationSlot-1,0,next.splice(initialSlot-1,1)[0]);
  return frozen({ order:next, remainingRerolls:0, spentRerolls:remainingRerolls });
}
