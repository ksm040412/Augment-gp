// Experimental evolution: a receipt-local record; never changes identity, offer RNG,
// confirmed pass detection, checkpoint credit, or base catalog definitions.
import { speedOf, forwardSpeed } from './car.js';
import { deltaS } from './track.js';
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
export function evolutionPreview(id,acquiredLap){
 const entry=Object.hasOwn(specs,id)?specs[id]:null;
 if(!entry||![1,3,5,7].includes(acquiredLap))return null;
 const [name,requirements,unit,description,reward]=entry;
 return {id,name,acquiredLap,available:!!requirements,required:requirements?.[(acquiredLap-1)/2]??null,unit,description,reward};
}
export function createEvolution(id,car,race){
 const p=evolutionPreview(id,car.session.lap+1);
 if(!p)return null;
 const s=car.session;
 return {...p,raw:0,evolvedTick:null,lastTick:race.tick,grantTick:race.tick,covered:!s.started||s.time-s.lapStart<=1/60+1e-8,
   dirty:s.surface==='grass',seen:p.id==='C07'||p.id==='R01'?new Set():null};
}
export function evolutionView(e){
 if(!e)return null;
 const {id,name,acquiredLap,available,required,unit,description,reward,evolvedTick}=e;
 return {id,name,acquiredLap,available,required,unit,description,reward,evolvedTick,evolved:evolvedTick!==null,
   current:id==='C01'?e.raw/60:e.raw};
}
export const needsEvolutionMotion=e=>e?.available&&e.evolvedTick===null&&['C06','R03','C01'].includes(e.id);
export function settleEvolution(e,car,race,tick,row,passes){
 if(!e?.available||e.evolvedTick!==null||tick<=e.lastTick)return;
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
 }else if(e.id==='C07'||e.id==='R01'){
   if(e.id==='C07'&&crossed)e.seen.clear();
   for(const p of passes??[]){
     // Both the initial physical pass and its 0.5s confirmation must follow acquisition.
     if(p.passTick<=e.grantTick||p.passerId!==car.id||p.tick!==tick||e.seen.has(p.passedId))continue;
     e.seen.add(p.passedId);e.raw++;
   }
 }
 const target=e.required*(e.id==='C01'?60:1);
 if(e.raw>=target){e.raw=target;e.evolvedTick=tick;}
}

// Replacement contributions use the ordinary per-stat accumulator and its caps.
// Return null when the original implementation still owns the contribution.
const stat={kind:'stat'},conditional={kind:'conditional'},pass={kind:'timed',durationTicks:300};
export function evolvedProjection(id,car,tick,at){
 switch(id){
   case 'R03':return [['vmax',800,stat],['grip',1000,stat]];
   case 'C07':return [['engineAccel',1500,stat]];
   case 'C01':return speedOf(car.session.car)>=250/3.6
     ? [['vmax',800,stat],['engineAccel',1000,conditional]] : [['vmax',800,stat]];
   case 'R01':return at.evolvedPass
     ? (tick>=at.from&&tick<at.until?[['vmax',800,pass],['engineAccel',3500,pass]]:[])
     : null; // qualifying pass which unlocked evolution finishes its original +25%/3s window
   default:return null;
 }
}
