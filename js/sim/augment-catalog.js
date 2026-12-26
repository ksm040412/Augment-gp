import { cardsForLaps } from './race-format.js';
import { STAGE4_C06, restartBelow } from './stage4-restart.js';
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
// Official Harbor Stage 4 baseline (20); the older Stage 3 catalog remains separate.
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

// D experiment. No course-specific effect or new cross-tier fallback.
const d = (id,name,tier,tags,stage,desc,mechanic,options) => ({
  id,name,tier,tags,stage,desc,effects:[{kind:'catalog30',mechanic,...options}],
});
export const CATALOG30_AUGMENTS = frozen(Object.fromEntries([
  ...Object.values(STAGE4_AUGMENTS),
  d('C09','숏 기어','common',['가속'],6,'120km/h 미만에서 가속 +13%.','speed',{
    belowKmh:120,stats:{engineAccel:1300},
  }),
  d('C12','정밀 페달','common',['제동'],6,'180km/h 이상에서 제동력 +25%.','speed',{
    atLeastKmh:180,stats:{brakeDecel:2500},
  }),
  d('C16','저중심','common',['코너'],7,'140km/h 미만에서 그립 +9%.','speed',{
    belowKmh:140,stats:{grip:900},
  }),
  d('R07','슬립 탈출','rare',['추월'],6,'바로 앞차 15m 이내에서 2초 추격 후 정상 추월하면 5초간 최고속도 +10%, 가속 +15%.','slip-pass',{
    range:15,chaseTicks:120,durationTicks:300,stats:{vmax:1000,engineAccel:1500},
  }),
  d('R08','맞불','rare',['방어'],6,'정상 추월을 당하면 4초간 가속 +22%. 같은 상대에게는 랩당 한 번.','counter-pass',{
    durationTicks:240,stats:{engineAccel:2200},
  }),
  d('R19','정상 정복','rare',['방어','성장'],8,'2·3위에서 그립 +5%. 장착 후 결승 랩을 제외한 한 랩을 선두로 마치면 그립 +12%로 교체.','lead-lap',{
    chasingGrip:500,leadGrip:1200,
  }),
  d('R21','후반 성장','rare',['가속','성장'],8,'장착 후 완료한 랩당 가속 +3/3/4/5%p (1·3·5·7랩 장착 순), 최대 +15%.','late-growth',{
    perLap:{1:300,3:300,5:400,7:500},maxBp:1500,
  }),
  d('R22','체크메이트','rare',['추월'],8,'9랩 종료 시 바로 앞차와 결승선 통과 시각이 1초 이내면 10랩 동안 최고속도 +10%, 가속 +12%.','checkmate',{
    gateLap:9,seconds:1,stats:{vmax:1000,engineAccel:1200},
  }),
  d('L08','등가교환','legendary',['엔진','제동'],7,'최고속도 +15%, 가속 +18%, 제동력 −20%.','exchange',{
    stats:{vmax:1500,engineAccel:1800,brakeDecel:-2000},
  }),
  d('L09','시간 대출','legendary',['가속','도박'],7,'주행 30초간 최고속도 +18%, 가속 +30%, 다음 15초간 둘 다 −15%. 이 주기를 반복.','time-loan',{
    boostTicks:1800,penaltyTicks:900,boost:{vmax:1800,engineAccel:3000},penalty:{vmax:-1500,engineAccel:-1500},
  }),
].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(c=>[c.id,c])));

// Review-only catalogs, never global switches. The immutable official data is
// reused by identity for every unchanged card. Balance has the same pool and
// order as official; reference vs candidate uses the same two added IDs.
const revise=(id,desc,effects)=>({...CATALOG30_AUGMENTS[id],desc,effects});
const e0=id=>CATALOG30_AUGMENTS[id].effects[0];
const revised=frozen({...CATALOG30_AUGMENTS,
  L01:revise('L01','최고속도 +18%, 그립 −5%',[stat('vmax',1800),stat('grip',-500)]),
  L04:revise('L04','장착한 랩부터 매 랩 첫 12초간 가속 +35%, 그립 −8%.',[{...e0('L04'),durationTicks:720}]),
  L05:revise('L05','지정 코너 제동 120km/h 충전 후 지정 출구에서 4.5초간 가속 +35%, 최고속도 +15%. 평상시 페널티 없음.',
    [{...e0('L05'),durationTicks:270}]),
  L06:revise('L06','1·3·5·7랩 장착 시 8랩까지 가속 −5/−7/−10/−15%. 9·10랩 가속 +40%, 최고속도 +20%, 그립 +15%.',
    [{...e0('L06'),rewards:{9:{...e0('L06').rewards[9],engineAccel:4000},10:{...e0('L06').rewards[10],engineAccel:4000}}}]),
  L08:revise('L08','최고속도 +15%, 가속 +18%, 제동력 −15%.',[{...e0('L08'),stats:{...e0('L08').stats,brakeDecel:-1500}}]),
  L09:revise('L09','주행 32초간 최고속도 +18%, 가속 +30%, 다음 13초간 둘 다 −15%. 이 주기를 반복.',
    [{...e0('L09'),boostTicks:1920,penaltyTicks:780}]),
});
const expanded=(base,accelPerRank,maxStacks)=>frozen({...base,
  L12:d('L12','불사조','legendary',['추월'],8,
    `선두보다 한 순위 낮을 때마다 최고속도 +2%, 가속 +${accelPerRank/100}%. 8위 최대 +14% / +${accelPerRank*7/100}%.`,
    'phoenix',{vmaxPerRank:200,accelPerRank}),
  L13:d('L13','무한 동력','legendary',['엔진','성장'],8,
    `180km/h 이상 누적 1초마다 최고속도 +3%, 최대 ${maxStacks}중첩(+${maxStacks*3}%). 150~180km/h 미만은 유지, 150km/h 미만 또는 실제 제동 시 초기화.`,
    'turbine',{gainMps:180/3.6,resetMps:150/3.6,ticksPerStack:60,perStack:300,maxStacks}),
});
const experiments=frozen({balance:revised,candidate:expanded(revised,400,7),reference:expanded(CATALOG30_AUGMENTS,500,6)});
export const isLegendaryTrial=mode=>typeof mode==='string'&&Object.hasOwn(experiments,mode);
// Retest shares #121's candidate IDs, order, and all other definitions. A
// single arm changes only the requested card, never the seed or offer pool.
const {candidate}=experiments;
const fast={...candidate.L04.effects[0],durationTicks:600,stats:{...candidate.L04.effects[0].stats,engineAccel:4000}};
const retestL04=frozen({a:CATALOG30_AUGMENTS.L04,b:candidate.L04,
  c:revise('L04','장착한 랩부터 매 랩 첫 10초간 가속 +40%, 그립 −8%.',[fast])});
const retestL08=frozen({'20':CATALOG30_AUGMENTS.L08,'15':candidate.L08,
  '17':revise('L08','최고속도 +15%, 가속 +18%, 제동력 −17%.',
    [{...candidate.L08.effects[0],stats:{...candidate.L08.effects[0].stats,brakeDecel:-1700}}])});
// 그리드 계약 규칙 2(제안): 리롤은 최대 2개만 쓰고, 3위 이내를 지키는 동안 능력치를 준다.
// 고르지 않으면(l03 없음) v0.2.81까지의 카드 그대로다. 예전 랩 저장은 그 카드로 이어 간다.
const retestL03=frozen({'1':candidate.L03,
  '2':revise('L03','출발 전 8위에서 3위로 이동하고 리롤을 최대 2개 소모. 3위 이내인 동안 최고속도 +6%, 가속 +6%, 그립 +3%.',
    [trial('grid-hold',{initialSlot:8,destinationSlot:3,maxSpend:2,holdPlace:3,stats:{vmax:600,engineAccel:600,grip:300}})])});
// 카드 수치 규칙 3(제안, v0.2.95): 정식 카드 다섯 장만 바꾼다. 카드 ID·등급·순서는 같아 추첨이 달라지지 않는다.
// 규칙 표시(rules:'3')가 없는 저장은 위의 카드 그대로 이어 간다. R03 진화와 4랩 시너지도 같은 표시를 본다(isRules3).
const rules3=frozen({
  C06:revise('C06','매 랩 처음 실제 제동으로 140km/h 미만 감속 후 재가속하면 4초간 가속 +20%. 정지 출발 제외.',[restartBelow(140)]),
  C09:revise('C09','180km/h 미만에서 가속 +13%.',[{...e0('C09'),belowKmh:180}]),
  L03:revise('L03','출발 전 8위에서 3위로 이동하고 리롤을 최대 2개 소모. 3위 이내인 동안 최고속도 +3%, 가속 +3%.',
    [{...retestL03['2'].effects[0],stats:{vmax:300,engineAccel:300}}]),
  L07:revise('L07','최고속도·그립·제동력 +7%, 가속 +8%. 벽 또는 이탈 시 그 랩만 가속 −10%로 교체',
    [{...e0('L07'),active:{vmax:700,grip:700,brakeDecel:700,engineAccel:800}}]),
  L08:revise('L08','최고속도 +10%, 가속 +12%, 제동력 −17%.',
    [{...retestL08['17'].effects[0],stats:{vmax:1000,engineAccel:1200,brakeDecel:-1700}}]),
});
const officialRules3=frozen({...candidate,L04:retestL04.c,...rules3});
export const isRules3=overrides=>overrides?.rules==='3';
const retestDecks=frozen(Object.fromEntries(Object.entries(retestL03).flatMap(([c,L03])=>Object.entries(retestL04).flatMap(([a,L04])=>
  Object.entries(retestL08).map(([b,L08])=>[c+a+b,c==='1'&&a==='b'&&b==='15'?candidate:{...candidate,L03,L04,L08}])))));
const validChoice=(map,key)=>typeof key==='string'&&Object.hasOwn(map,key);
export function normalizeLegendaryOverrides(mode,overrides){
  if(overrides==null)return null;
  if(mode!=='candidate'||typeof overrides!=='object'||Array.isArray(overrides)||
     ![null,Object.prototype].includes(Object.getPrototypeOf(overrides))||
     Object.keys(overrides).some(k=>!['l03','l04','l08','rules'].includes(k))||
     // 규칙 3은 정식 묶음 하나뿐이다. 예전 비교값과 섞지 않는다
     Object.hasOwn(overrides,'rules')&&!(isRules3(overrides)&&overrides.l03==='2'&&overrides.l04==='c'&&overrides.l08==='17')||
     Object.hasOwn(overrides,'l03')&&!validChoice(retestL03,overrides.l03)||
     Object.hasOwn(overrides,'l04')&&!validChoice(retestL04,overrides.l04)||
     Object.hasOwn(overrides,'l08')&&!validChoice(retestL08,overrides.l08)){
    throw new RangeError('Invalid legendary retest options');
  }
  const {l03,l04,l08}=overrides;
  return l03||l04||l08?Object.freeze({...(l04?{l04}:{}),...(l08?{l08}:{}),...(l03?{l03}:{}),...(isRules3(overrides)?{rules:'3'}:{})}):null;
}
export function trialCatalog(stage4,catalog30,mode,overrides,laps){
  return cardsForLaps(baseCatalog(stage4,catalog30,mode,overrides),laps);
}
function baseCatalog(stage4,catalog30,mode,overrides){
  if(catalog30!==true)return stage4===true?STAGE4_AUGMENTS:TRIAL_AUGMENTS;
  if(mode==='candidate'&&overrides){
    const arms=normalizeLegendaryOverrides(mode,overrides);
    if(isRules3(arms))return officialRules3;
    if(arms)return retestDecks[(arms.l03??'1')+(arms.l04??'b')+(arms.l08??'15')];
  }
  return isLegendaryTrial(mode)?experiments[mode]:CATALOG30_AUGMENTS;
}
export const trialCard=(id,mode,overrides,laps)=>{const deck=trialCatalog(false,true,mode,overrides,laps);return typeof id==='string'&&Object.hasOwn(deck,id)?deck[id]:null;};

// L03 explicitly has no ordinary grant path: a future caller must commit both
// returned outputs in the same selection transaction, or commit neither.
export function planGridContract({initialOrder, order, carId, preStart, lap, remainingRerolls, card = TRIAL_AUGMENTS.L03} = {}) {
  const {initialSlot,destinationSlot,maxSpend = Infinity} = card.effects[0];
  if (preStart !== true || lap !== 1 || !Array.isArray(initialOrder) || !Array.isArray(order)
      || initialOrder.length !== 8 || order.length !== 8
      || Array.from(initialOrder).some(id => typeof id !== 'string' || !id)
      || new Set(initialOrder).size !== 8 || Array.from(order).some((id,i) => id !== initialOrder[i])
      || initialOrder[initialSlot-1] !== carId
      || !Number.isSafeInteger(remainingRerolls) || remainingRerolls < 0) return null;
  const next = [...order];
  next.splice(destinationSlot-1,0,next.splice(initialSlot-1,1)[0]);
  const spentRerolls = Math.min(remainingRerolls,maxSpend);
  return frozen({ order:next, remainingRerolls:remainingRerolls-spentRerolls, spentRerolls });
}
