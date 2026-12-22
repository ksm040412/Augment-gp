// 측정 전용(게임에 포함되지 않음). 내 차가 트랙에 멈춰 있을 때 AI 7대가 빠져나가는지 화면 없이 잰다.
//   node tools/parked-measure.mjs run <상황> <코스,…|all> <시드,…> [난이도]   → 경기마다 JSON 한 줄
//   node tools/parked-measure.mjs report <결과 파일 …>                      → 합계
// 상황: grid   = 출발 칸에 그대로 (balance-measure PARKED=1 과 같은 경기)
//       skew   = 출발 칸에서 코스와 60° 틀어짐     across = 코스 중앙에 직각으로
//       wall   = 벽에 붙여 나란히                  edge   = 도로 끝에 30° 틀어짐
//       center = 코스 30% 지점 중앙                corner = 가장 굽은 코너 중앙
//       none   = 내 차도 AI 가 몰아 멈춘 차가 없음 (수정 전후 비교용)
// 멈춤 = 출발 3초 뒤부터 시속 10km 아래. 차·랩마다 1초 이상 멈춘 시간을 더해 '한 대가 멈춘 시간'으로 본다.
// hash 는 매 계산의 8대 위치·속도·방향·복구 횟수를 모두 넣은 값이다. 같으면 경기 전체가 완전히 같다.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {courseTrack} from './find-synergy-seeds.mjs';
import {PLAYER_ID as P,goTickOf,setDriver,stepRace} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver} from '../js/sim/ai.js';
import {poseAt,project} from '../js/sim/track.js';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {ag07LegendaryOverrides} from '../js/ui/ag07-race-options.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {installBlueFlags} from '../js/sim/blue-flags.js';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';

const OVERRIDES=ag07LegendaryOverrides(new URLSearchParams(),'candidate','integrated'),MAX_TICKS=90000,SLOW=10/3.6;
const DEG=Math.PI/180;
export function placeCar(track,session,s,lateral,rel=0){
  const p=poseAt(track,s),h=p.heading,car=session.car;
  Object.assign(car,{x:p.x-Math.sin(h)*lateral,y:p.y+Math.cos(h)*lateral,heading:h+rel,vx:0,vy:0,steer:0,reverseHold:0,yaw:0});
  const q=project(track,car.x,car.y,p.index);
  Object.assign(session,{index:q.index,s:q.s,lateral:q.lateral,halfWidth:q.halfWidth,surface:Math.abs(q.lateral)<=q.halfWidth?'asphalt':'grass'});
}
function park(track,session,kind){
  const half=s=>poseAt(track,s).halfWidth;
  if(kind==='skew')placeCar(track,session,session.s,session.lateral,60*DEG);
  else if(kind==='across')placeCar(track,session,track.length*.3,0,90*DEG);
  else if(kind==='center')placeCar(track,session,track.length*.3,0);
  else if(kind==='wall')placeCar(track,session,track.length*.3,half(track.length*.3)+track.grass-1);
  else if(kind==='edge')placeCar(track,session,track.length*.3,-(half(track.length*.3)-1),30*DEG);
  else if(kind==='corner'){let at=0;track.curvature.forEach((k,i)=>{if(Math.abs(k)>Math.abs(track.curvature[at]))at=i;});placeCar(track,session,at*track.length/track.count,0);}
  else if(kind!=='grid')throw Error('상황 '+kind);
}
export function parkedRace(kind,course,seed,diff='normal',watch=null){
  const track=courseTrack(course),round=CHAMPIONSHIP_SCHEDULE.indexOf(course)+1;
  const q=new URLSearchParams({view:'3d',race:'1',track:course,round:String(round),diff,seasonSeed:String(seed),launchSeed:String(seed*7+59)});
  const grid=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null);
  const drive=createRaceLoop(track,{carId:P,seed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,selectAugments:true,selectOpponentAugments:true,
    catalog30:true,selectionSeed:raceCardSeed(seed,round,launch.seed),legendaryTrial:'candidate',legendaryOverrides:OVERRIDES,evolution:true,extendedEvolution:true,
    enableSynergy:enableSynergies,startReaction:{seed:launch.seed,difficulty:diff}}),race=drive.race;
  enableDamage(race,damageTrialOptions('guard'));enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});installBlueFlags(race);
  if(kind==='none')setDriver(race,P,createAiDriver(P,track,{pace:1}),{log:false});else park(track,race.byId[P].session,kind);
  const go=goTickOf(race.lights),need=kind==='none'?8:7,ai=race.cars.filter(c=>!c.isPlayer),slow=new Map(),stops=[],hash=createHash('sha256'),row=new Float64Array(6);
  let frame=0,guard=0;
  const close=(id,x)=>{const sec=(race.tick-x.from)/60;if(sec>=1)stops.push({car:id,lap:x.lap,at:x.at,lat:x.lat,sec:+sec.toFixed(1)});};
  while(race.finishOrder.length<need&&race.tick<MAX_TICKS&&guard++<MAX_TICKS*2){
    if(drive.selection.held){const s=drive.selection.snapshot(),i=s.offer.candidates.findIndex(id=>id!=='L03');
      if(!drive.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[i],actionToken:s.actionToken}).ok)throw Error('카드 확정 실패');}
    const before=race.tick;
    if(race.byId[P].finished)stepRace(race);else drive.frame(++frame*1000/60,true,true);
    if(race.tick===before)continue;
    for(const c of race.cars){const k=c.session.car;row.set([k.x,k.y,k.vx,k.vy,k.heading,c.session.recoveries]);hash.update(row);}
    watch?.(race);
    if(race.tick<go+180)continue;
    let frozen=true;
    for(const c of ai){
      if(c.finished){slow.delete(c.id);continue;}
      const v=Math.hypot(c.session.car.vx,c.session.car.vy),x=slow.get(c.id);
      if(v<SLOW){if(!x)slow.set(c.id,{from:race.tick,at:Math.round(c.session.s),lat:+c.session.lateral.toFixed(1),lap:c.session.lap+1});}
      else if(x){slow.delete(c.id);close(c.id,x);}
      if(!slow.has(c.id)||race.tick-slow.get(c.id).from<60*60)frozen=false;
    }
    if(frozen)break; // 남은 AI 가 모두 1분 넘게 서 있으면 못 움직이는 차로 보고 끝낸다
  }
  const stuck=[...slow].filter(([id])=>!race.byId[id].finished).map(([id])=>id),log=race.contact.log;
  return {kind,course,seed,diff,finished:ai.filter(c=>c.finished).length,stuck,stops,ticks:race.tick,
    recoveries:ai.map(c=>c.session.recoveries).reduce((a,b)=>a+b,0),recovered:log.filter(x=>x.type==='ghost'&&x.a!==P).map(x=>({car:x.a,tick:x.tick})),
    hits:log.filter(x=>x.type==='start'&&(x.a===P||x.b===P)).length,contacts:race.contact.starts??log.filter(x=>x.type==='start').length,hash:hash.digest('hex').slice(0,16)};
}
export function perCar(r){const m=new Map();for(const x of r.stops){const k=x.car+' '+x.lap+'랩';m.set(k,(m.get(k)??0)+x.sec);}return m;}
if(import.meta.url===`file://${process.argv[1]}`){
  const [mode,...a]=process.argv.slice(2);
  if(mode==='run'){
    const courses=a[1]==='all'?CHAMPIONSHIP_SCHEDULE:a[1].split(',');
    for(const kind of a[0].split(','))for(const course of courses)for(const seed of a[2].split(','))console.log(JSON.stringify(parkedRace(kind,course,+seed,a[3]??'normal')));
  }else if(mode==='report'){
    const rows=a.flatMap(f=>readFileSync(f,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)));
    console.log('| 상황 | 경기 | AI 완주 | 못 움직임 | 멈춘 차 | 한 대 최대 | 멈춘 시간 합 | 멈춘 차와 충돌 | 전체 충돌 | 복구 |\n|---|---|---|---|---|---|---|---|---|---|');
    for(const kind of [...new Set(rows.map(r=>r.kind))]){
      const g=rows.filter(r=>r.kind===kind),t=g.flatMap(r=>[...perCar(r).values()]),sum=f=>g.reduce((n,r)=>n+f(r),0);
      console.log(`| ${kind} | ${g.length} | ${sum(r=>r.finished)}/${7*g.length} | ${sum(r=>r.stuck.length)} | ${t.length} | ${Math.max(0,...t).toFixed(1)}초 | ${t.reduce((x,y)=>x+y,0).toFixed(0)}초 | ${sum(r=>r.hits)} | ${sum(r=>r.contacts)} | ${sum(r=>r.recoveries)} |`);
    }
    for(const r of rows){for(const [k,x] of perCar(r))if(x>10)console.log('10초 초과',r.kind,r.course,r.seed,k,x.toFixed(1)+'초');if(r.stuck.length)console.log('못 움직임',r.kind,r.course,r.seed,r.stuck.join());}
  }
}
