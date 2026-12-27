// Experimental evolution: a receipt-local record; never changes identity, offer RNG,
// confirmed pass detection, checkpoint credit, or base catalog definitions.
import { speedOf, forwardSpeed } from './car.js';
import { deltaS, isCatalog30Track } from './track.js';
import { acquisitionLap } from './shared-stage.js';
import { evolutionCorners, observeCornerPassage, precisionCorners } from './evolution-corners.js';
import { formatOf, isSelectionLap, scaledRequirement } from './race-format.js';
import { isRules3 } from './augment-catalog.js';
const specs={
 C06:['재점화',[3,3,2,2],'랩','장착 뒤 정상 랩 완료','랩당 첫 2회 실제 재가속 시 5초간 가속 +25%'],
 R03:['완벽한 궤적',[3,3,2,2],'랩','연속 무이탈·무접촉 랩','최고속도 +8% · 그립 +10%'],
 C01:['레드라인',[12,10,8,5],'초','280km/h 이상 전진 주행 누적','최고속도 +8% · 250km/h 이상 가속 +10%'],
 C07:['모노코크 혁신',[3,3,2,2],'회','정상 추월 · 상대별 랩당 1회','가속 +15% · 그립 감소 제거'],
 R01:['포식자',[4,3,3,2],'대','서로 다른 상대 정상 추월','다음 정상 추월부터 5초간 가속 +35% · 최고속도 +8%'],
 C03:['액티브 에어로',null,'회','지정 코너 무이탈','지정 코너 검증 전'],
 C04:['탄소 세라믹',null,'회','지정 구간 정밀 제동','제동 구간 검증 전'],
 C05:['랠리 DNA',null,'회','지정 연석 정상 활용','연석 구간 검증 전'],
 R02:['반란의 주역',null,'','장착 순위 대비 상승 또는 선두 근접 수비','선두 수비 구간 검증 전'],
 R06:['철벽',null,'회','지정 코너 근접 수비','수비 구간 검증 전'],
};
// 카드 수치 규칙 3(제안): 완벽한 궤적만 낮춘다. 규칙 표시가 없는 저장은 위 값 그대로다.
const R03_RULES3=Object.freeze({reward:'최고속도 +5% · 그립 +6%',vmax:500,grip:600});
const NIGHT_RANK=[3,3,2,1], NIGHT_GUARD=[5,4,3,2], NIGHT_CORNERS=[12,10,8,5];
export function evolutionPreview(id,acquiredLap,context=null){
 const entry=Object.hasOwn(specs,id)?specs[id]:null;
 if(!entry||!isSelectionLap(context?.laps,acquiredLap))return null;
 const {laps,selectionLaps}=formatOf(context?.laps),k=selectionLaps.indexOf(acquiredLap);
 const need=values=>scaledRequirement(values,k,laps),after=laps-acquiredLap,lastPick=k===selectionLaps.length-1;
 const [name,requirements,unit,description,first]=entry,reward=id==='R03'&&isRules3(context?.overrides)?R03_RULES3.reward:first;
 if(context?.extended&&isCatalog30Track(context.track)){
   const rank=context.rank,n=evolutionCorners(context.track).length,hasGates=n>0;
   let data;
   if(id==='R02'&&Number.isInteger(rank)&&rank>=1&&rank<=8){
     if(rank>1){
       const goal=Math.max(1,rank-need(NIGHT_RANK));
       data={required:rank-goal,unit:'계단',grantRank:rank,goalRank:goal,description:'장착 '+rank+'위 → '+goal+'위 이내로 정상 랩 완료'};
     }else if(hasGates)data={required:need(NIGHT_GUARD),unit:'회',grantRank:1,description:'선두 장착 · 지정 코너 근접 수비'};
     if(data)data.reward='기존 순위별 최고속도 유지 · 가속 +15%';
   }
   if(id==='R06'&&hasGates)data={required:need(NIGHT_GUARD),unit:'회',description:'지정 코너 12m 이내 근접 수비',reward:'기존 10m 조건에서 제동력 +20% · 그립 +15% · 가속 +10%'};
   if(id==='C05'&&hasGates){
     const required=lastPick?Math.min(need([8,7,5,4]),n*after):need([8,7,5,4]);
     if(required<=n*(after+1))data={required,unit:'회',description:'지정 코너에서 실제 타이어로 연석 사용 후 무이탈 탈출',
       reward:'이탈 추가 감속 −75% · 연석 통과 후 2초 가속 +10%'};
   }
   if(id==='C04'&&precisionCorners(context.track).length){
     const zones=precisionCorners(context.track).length,required=lastPick?Math.min(need([10,8,6,4]),zones*after):need([10,8,6,4]);
     data={required,unit:'회',description:'지정 구간에서 실제 100km/h 감속 후 무이탈 탈출',
       reward:'제동력 +20% · 정밀 제동 코너 탈출 후 2초 가속 +10%'};
   }
   if(id==='C03'&&hasGates){
     // AUGMENTS.md's explicit late-acquisition proposal counts opportunities
     // through the lap before the last. Never advertise an impossible target on a one-gate course.
     const required=lastPick?Math.min(need(NIGHT_CORNERS),n*after):need(NIGHT_CORNERS);
     if(required<=n*(after+1))data={required,unit:'회',description:'지정 코너 정방향 무이탈 통과',reward:'그립 +12% · 최고속도 감소 제거'};
     else return {id,name,acquiredLap,available:false,required:null,unit:'회',description,reward:'남은 지정 코너가 진화 요구량보다 적음'};
   }
   if(data)return {id,name,acquiredLap,available:true,...data};
 }
 return {id,name,acquiredLap,available:!!requirements,required:requirements?need(requirements):null,unit,description,reward};
}
export function createEvolution(id,car,race,context=null){
 const p=evolutionPreview(id,acquisitionLap(race,car.session),{...context,laps:race.laps,overrides:race.legendaryOverrides});
 if(!p)return null;
 const s=car.session;
 return {...p,...(id==='R03'&&isRules3(race.legendaryOverrides)?{rules3:true}:{}),raw:0,evolvedTick:null,lastTick:race.tick,grantTick:race.tick,covered:!s.started||s.time-s.lapStart<=1/60+1e-8,
   ...(p.available&&['C03','C04','C05','R06','R02'].includes(id)?{cornerState:{}}:{}),
   dirty:s.surface==='grass',seen:p.id==='C07'||p.id==='R01'?new Set():null};
}
export function evolutionView(e){
 if(!e)return null;
 const {id,name,acquiredLap,available,required,unit,description,reward,evolvedTick}=e;
 return {id,name,acquiredLap,available,required,unit,description,reward,evolvedTick,evolved:evolvedTick!==null,
   current:id==='C01'?e.raw/60:e.raw};
}
export const needsEvolutionMotion=e=>e?.available&&(['C04','C05'].includes(e.id)||e.evolvedTick===null&&['C06','R03','C01','C03','R02','R06'].includes(e.id));
export function settleEvolution(e,car,race,tick,row,passes,standingsFn){
 if(!e?.available||(e.evolvedTick!==null&&!['C04','C05'].includes(e.id))||tick<=e.lastTick)return;
 e.lastTick=tick;
 const s=car.session,m=row.motion;
 const crossed=row.started&&s.lap===row.lap+1&&s.lapTimes.length===s.lap&&s.nextCp===1&&s.lastCp===0;
 const dirty=row.surface==='grass'||m?.surface==='grass'||s.surface==='grass'||m?.wall||s.wallContact===0
    ||m?.touched||row.contacts!==car.contact.count||car.contact.active.length>0||row.hadContact
    ||s.recoveries!==row.recoveries||(!m?.moved&&e.id==='R03'&&row.started);
 if(e.id==='R03'||e.id==='C06'){
   const strict=e.id==='R03';
   if(strict&&dirty&&row.started){e.dirty=true;e.raw=0;}
   if(crossed){
     if(e.covered&&(!strict||!e.dirty))e.raw++;
     e.covered=true;e.dirty=false;
   } else if(!row.started&&s.started){e.covered=true;e.dirty=false;}
 }else if(e.id==='C01'){
   if(row.started&&s.started&&m?.moved&&!m.touched&&!m.wall&&!row.ghost&&!car.ghost&&s.recoveries===row.recoveries&&
      forwardSpeed(s.car)>0&&deltaS(race.track,row.s,m.s)>0&&speedOf(s.car)>=280/3.6)e.raw++;
 }else if(e.id==='R02'&&e.goalRank){
   if(crossed && e.covered && !row.ghost&&!car.ghost && !row.spinning&&!car.spin.active &&
      s.recoveries===row.recoveries&&m?.moved&&!m.touched&&!m.wall&&deltaS(race.track,row.s,m.s)>0){
     const rank=standingsFn().find(r=>r.id===car.id)?.position;
     if(rank)e.raw=Math.max(0,Math.min(e.required,e.grantRank-rank));
   }
   if(crossed||(!row.started&&s.started))e.covered=true;
 }else if(e.id==='C04'||e.id==='C05'){
   const passage=observeCornerPassage(e.cornerState,car,race,row,standingsFn,{defence:false,precision:e.id==='C04',curb:e.id==='C05'});
   if(passage?.precise||passage?.curb){
     if(e.evolvedTick===null)e.raw++;
     if(e.raw>=e.required){e.pulseFrom=tick+1;e.pulseUntil=tick+121;}
   }
 }else if(e.cornerState){
   const pass=observeCornerPassage(e.cornerState,car,race,row,standingsFn,{defence:e.id!=='C03',allowIncidental:e.id==='C03'});
   if(pass&&(e.id==='C03'||pass.defended))e.raw++;
 }else if(e.id==='C07'||e.id==='R01'){
   if(e.id==='C07'&&crossed)e.seen.clear();
   for(const p of passes??[]){
     // Both the initial physical pass and its 0.5s confirmation must follow acquisition.
     if(p.passTick<=e.grantTick||p.passerId!==car.id||p.tick!==tick||e.seen.has(p.passedId))continue;
     e.seen.add(p.passedId);e.raw++;
   }
 }
 const target=e.required*(e.id==='C01'?60:1);
 if(e.evolvedTick===null&&e.raw>=target){e.raw=target;e.evolvedTick=tick;}
}

// Upgrade the base predicate rather than maintaining another proximity/rank test.
// Initial base projections are fresh ephemeral values from projectTrialEffect.
export function evolvedTrialEffect(id,current){
 if(id==='R02')return {stat:{...current.stat,engineAccel:1500}};
 if(id==='R06'&&current.stat)return {stat:{brakeDecel:2000,grip:1500,engineAccel:1000}};
 return current;
}

// Replacement contributions use the ordinary per-stat accumulator and its caps.
// Return null when the original implementation still owns the contribution.
const stat={kind:'stat'},conditional={kind:'conditional'},pass={kind:'timed',durationTicks:300};
const exitBonus={kind:'timed',durationTicks:120};
export function evolvedWindow(e,tick){
 if(e?.evolvedTick==null||!['C04','C05'].includes(e.id))return null;
 const from=e.pulseFrom??0,until=e.pulseUntil??0;
 return {kind:'timed',startsAt:from,durationTicks:120,remainingTicks:Math.max(0,until-Math.max(from,tick+1)),active:tick>=from&&tick<until,queued:from===tick+1};
}
export function evolvedProjection(id,car,tick,at,e){
 switch(id){
   case 'R03':return e?.rules3?[['vmax',R03_RULES3.vmax,stat],['grip',R03_RULES3.grip,stat]]:[['vmax',800,stat],['grip',1000,stat]];
   case 'C05':return tick>=e.pulseFrom&&tick<e.pulseUntil?[['engineAccel',1000,exitBonus]]:[];
  case 'C04':return tick>=e.pulseFrom&&tick<e.pulseUntil?
    [['brakeDecel',2000,stat],['engineAccel',1000,exitBonus]]:[['brakeDecel',2000,stat]];
  case 'C03':return [['grip',1200,stat]];
  case 'C07':return [['engineAccel',1500,stat]];
   case 'C01':return speedOf(car.session.car)>=250/3.6
     ? [['vmax',800,stat],['engineAccel',1000,conditional]] : [['vmax',800,stat]];
   case 'R01':return at.evolvedPass
     ? (tick>=at.from&&tick<at.until?[['vmax',800,pass],['engineAccel',3500,pass]]:[])
     : null; // qualifying pass which unlocked evolution finishes its original +25%/3s window
   default:return null;
 }
}
