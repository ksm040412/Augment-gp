// 측정 전용(게임에 포함되지 않음). 화면 없이 실제 경기 계산을 반복한다. 수치·규칙은 바꾸지 않는다.
//   node tools/balance-measure.mjs cards <코스,…> <시드,…> <카드,…|all> >> 결과.jsonl
//   node tools/balance-measure.mjs ai <코스,…> <시드,…> <easy,normal,hard> >> 결과.jsonl
//   node tools/balance-measure.mjs report-cards <결과.jsonl …>  /  report-ai <결과.jsonl …>
//   PARKED=1 을 앞에 붙이면 ai 에서 내 차가 출발 칸에 끝까지 서 있다
//
// cards: 같은 시드·코스에서 내 차에 카드 한 장(첫 선택, 출발 전)이 있을 때와 없을 때만 바꿔 비교한다.
//   solo = 다른 차 없이 10랩(순수 속도), race = AI 7대와 10랩(순위). AI 는 카드 없음, 난이도 보통 1전 계수.
//   내 차도 공식 AI 가 몬다. race 의 내 차 계수 RACE_PACE 는 카드 없는 순위가 중간쯤 오도록 맞춘 값이다.
// ai: 시즌과 같은 설정(코스별 경기 번호, 증강 4장, 진화·시너지, 파손·회복, 블루 플래그)으로 달린다.
import {readFileSync} from 'node:fs';
import {courseTrack} from './find-synergy-seeds.mjs';
import {createRace,stepRace,setDriver,PLAYER_ID as P,goTickOf} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createStartReaction} from '../js/sim/start-reaction.js';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {ag07LegendaryOverrides} from '../js/ui/ag07-race-options.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,grantTrialGridContract} from '../js/sim/augment.js';
import {trialCatalog,planGridContract} from '../js/sim/augment-catalog.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {installBlueFlags} from '../js/sim/blue-flags.js';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';

const RACE_PACE=+(process.env.RACE_PACE??0.95),MAX_TICKS=90000;
const none=new URLSearchParams(),OVERRIDES=ag07LegendaryOverrides(none,'candidate','integrated');
export const CATALOG=trialCatalog(false,true,'candidate',OVERRIDES);
const [mode,...args]=process.argv.slice(2),list=x=>x.split(',');
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sd=a=>a.length<2?0:Math.sqrt(a.reduce((s,x)=>s+(x-mean(a))**2,0)/(a.length-1));
const params=(course,seed,round,diff)=>new URLSearchParams({view:'3d',race:'1',track:course,round:String(round),diff,seasonSeed:String(seed),launchSeed:String(seed*7+59)});
function rules(race,track){
  enableDamage(race,damageTrialOptions('guard'));
  enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
}
function cardRace(course,seed,card,solo){
  const track=courseTrack(course),q=params(course,seed,1,'normal'),grid=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null);
  const race=createRace(track,{seed,order:grid.order,lights:launch.lights}),paces=racePaces(setup),styles=raceStyles();
  enableCatalog30(race,'candidate',OVERRIDES);enableEvolution(race,true);enableSynergies(race);rules(race,track);if(!solo)installBlueFlags(race);
  for(const c of race.cars)setDriver(race,c.id,createAiDriver(c.id,track,{pace:c.id===P?(solo?1:RACE_PACE):paces[c.id],style:styles[c.id]??null}),{log:false});
  if(card==='L03'){
    const order=race.cars.map(c=>c.id);
    if(!grantTrialGridContract(race,P,order,4,planGridContract({initialOrder:order,order,carId:P,preStart:true,lap:1,remainingRerolls:4,card:CATALOG.L03})))throw Error('L03');
  }else if(card&&!grantTrialAugment(race,P,card))throw Error('장착 실패 '+card);
  const me=race.byId[P];
  if(solo)for(let i=race.cars.length-1;i>=0;i--)if(race.cars[i]!==me)race.cars.splice(i,1);
  race.launchReaction=createStartReaction(race.cars,goTickOf(race.lights),launch.seed,setup.difficulty,styles);
  while(!me.finished&&race.tick<MAX_TICKS)stepRace(race);
  const go=goTickOf(race.lights)/60;
  return {kind:solo?'solo':'race',course,seed,card:card??'-',finished:me.finished,time:me.finished?+(me.session.lapTimes.reduce((a,b)=>a+b,0)).toFixed(3):null,
    laps:me.session.lapTimes.map(x=>+x.toFixed(3)),rank:solo?1:race.finishOrder.indexOf(P)+1,go,recoveries:me.session.recoveries};
}
function aiRace(course,seed,diff){
  const track=courseTrack(course),round=CHAMPIONSHIP_SCHEDULE.indexOf(course)+1,q=params(course,seed,round,diff);
  const grid=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null);
  const drive=createRaceLoop(track,{carId:P,seed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,selectAugments:true,selectOpponentAugments:true,
    catalog30:true,selectionSeed:raceCardSeed(seed,round,launch.seed),legendaryTrial:'candidate',legendaryOverrides:OVERRIDES,evolution:true,extendedEvolution:true,
    enableSynergy:enableSynergies,startReaction:{seed:launch.seed,difficulty:diff}}),race=drive.race;
  rules(race,track);installBlueFlags(race);
  // PARKED=1: 내 차가 출발 칸(8번)에 끝까지 서 있다. AI 7대가 매 랩 피해 가야 한다
  const parked=process.env.PARKED==='1';
  if(!parked)setDriver(race,P,createAiDriver(P,track,{pace:1}),{log:false});
  const go=goTickOf(race.lights),slow=new Map(),stops=[],lastWall=new Map();let walls=0;let frame=0,guard=0;
  while(race.finishOrder.length<(parked?7:8)&&race.tick<MAX_TICKS&&guard++<MAX_TICKS*2){
    if(drive.selection.held){const s=drive.selection.snapshot(),i=s.offer.candidates.findIndex(id=>id!=='L03');
      if(!drive.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[i],actionToken:s.actionToken}).ok)throw Error('카드 확정 실패');}
    const before=race.tick;
    if(race.byId[P].finished)stepRace(race);else drive.frame(++frame*1000/60,true,true);
    if(race.tick===before||race.tick<go+180)continue;
    for(const c of race.cars){
      if(c.isPlayer||c.finished)continue;
      if(c.session.wallHit&&c.session.wallHit.tick===c.session.tick){if(race.tick-(lastWall.get(c.id)??-999)>60)walls++;lastWall.set(c.id,race.tick);}
      const v=Math.hypot(c.session.car.vx,c.session.car.vy);
      if(v<10/3.6){const x=slow.get(c.id)??{from:race.tick,s:c.session.s,lat:c.session.lateral,lap:c.session.lap+1};slow.set(c.id,x);}
      else if(slow.has(c.id)){const x=slow.get(c.id);slow.delete(c.id);const sec=(race.tick-x.from)/60;if(sec>=1)stops.push({car:c.id,lap:x.lap,at:Math.round(x.s),pct:+(x.s/track.length*100).toFixed(1),lat:+x.lat.toFixed(1),sec:+sec.toFixed(1)});}
    }
  }
  const ai=race.cars.filter(c=>!c.isPlayer),started=race.contact.log.filter(x=>x.type==='start');
  return {kind:parked?'ai-parked':'ai',course,round,seed,diff,length:Math.round(track.length),finished:ai.filter(c=>c.finished).length,
    laps:ai.map(c=>c.session.lapTimes.map(x=>+x.toFixed(3))),recoveries:ai.reduce((n,c)=>n+c.session.recoveries,0),
    contacts:race.contact.starts??started.length,soft:started.filter(x=>x.soft).length,aiContacts:started.filter(x=>x.a!==P&&x.b!==P).length,
    walls,spins:ai.reduce((n,c)=>n+c.spin.count,0),stops,stuck:[...slow.keys()].filter(id=>!race.byId[id].finished)};
}
const rows=files=>files.flatMap(f=>readFileSync(f,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)));
if(mode==='cards'){
  const cards=args[2]==='all'?[null,...Object.keys(CATALOG)]:list(args[2]).map(x=>x==='-'?null:x);
  for(const course of list(args[0]))for(const seed of list(args[1]))for(const card of cards){
    if(card==='L05'&&course!=='harbor-ring')continue;
    for(const solo of [true,false]){if(solo&&(card==='L03'||seed!==list(args[1])[0]&&process.env.SOLO!=='all'))continue;console.log(JSON.stringify(cardRace(course,+seed,card,solo)));}
  }
}else if(mode==='ai'){
  for(const course of list(args[0]))for(const seed of list(args[1]))for(const diff of list(args[2]))console.log(JSON.stringify(aiRace(course,+seed,diff)));
}
else if(mode==='report-cards'){
  const all=rows(args),key=(r,card=r.card)=>[r.kind,r.course,r.seed,card].join('|'),by=new Map(all.map(r=>[key(r),r]));
  const unfinished=all.filter(r=>!r.finished);
  const out=[];
  for(const [id,def] of Object.entries(CATALOG)){
    const pair=kind=>all.filter(r=>r.kind===kind&&r.card===id&&r.finished).map(r=>[r,by.get(key(r,'-'))]).filter(([,b])=>b?.finished);
    const solo=pair('solo').map(([r,b])=>(r.time/b.time-1)*100),race=pair('race'),dt=race.map(([r,b])=>(r.time/b.time-1)*100),dr=race.map(([r,b])=>b.rank-r.rank);
    const lap=race.map(([r,b])=>(r.time-b.time)/10),se=a=>sd(a)/Math.sqrt(a.length);
    out.push({id,name:def.name,tier:def.tier,nSolo:solo.length,solo:solo.length?mean(solo):null,soloSe:se(solo),n:race.length,time:mean(dt),timeSe:se(dt),lap:mean(lap),lapSe:se(lap),rank:mean(dr),rankSe:se(dr)});
  }
  const dtZero=id=>all.filter(r=>r.card===id&&r.finished).every(r=>r.time===by.get(key(r,'-'))?.time);
  const base=all.filter(r=>r.kind==='race'&&r.card==='-');
  const f=(x,d=2)=>x===null?'—':(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(d);
  console.log(`카드 없는 내 차: ${base.length}경기, 평균 순위 ${mean(base.map(r=>r.rank)).toFixed(2)}위 (1위 ${base.filter(r=>r.rank===1).length}번, 8위 ${base.filter(r=>r.rank===8).length}번). 완주 못 함 ${unfinished.length}건\n`);
  for(const [tier,label] of [['common','일반'],['rare','희귀'],['legendary','전설']]){
    const g=out.filter(x=>x.tier===tier).sort((a,b)=>a.time-b.time),m=mean(g.map(x=>x.time)),s=sd(g.map(x=>x.time));
    console.log(`\n### ${label} (${g.length}종) · 경기 시간 변화 평균 ${f(m)}%, 카드 사이 표준편차 ${s.toFixed(2)}%p, 순위 변화 평균 ${f(mean(g.map(x=>x.rank)))}\n`);
    console.log('| 카드 | 혼자 달릴 때 시간 | 경기 시간 | 경기 랩당(초) | 순위 상승 | 표본 | 표시 |\n|---|---|---|---|---|---|---|');
    for(const x of g){
      const flag=dtZero(x.id)?'이 측정에서 발동 안 함':Math.abs(x.time)<2*x.timeSe||Math.abs(x.time)<.1?'효과가 오차 안':x.time<m-1.3*s?'등급 안에서 강함':x.time>0?'오히려 느려짐':'';
      console.log(`| ${x.id} ${x.name} | ${f(x.solo)}% | ${f(x.time)}% ±${x.timeSe.toFixed(2)} | ${f(x.lap)} ±${x.lapSe.toFixed(2)} | ${f(x.rank)} ±${x.rankSe.toFixed(2)} | ${x.n} | ${flag} |`);
    }
  }
}else if(mode==='report-ai'){
  const all=rows(args);
  const clock=x=>`${Math.floor(x/60)}:${(x%60).toFixed(2).padStart(5,'0')}`;
  console.log('| 코스 | 난이도 | 평균 랩 | 가장 빠른 랩 | 보통 대비 | 완주 | 경기당 충돌 | 스핀 | 벽 | 복구 | 1초 이상 멈춤 |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for(const course of CHAMPIONSHIP_SCHEDULE){
    const avg=d=>mean(all.filter(r=>r.course===course&&r.diff===d).flatMap(r=>r.laps.flat()));
    for(const [d,label] of [['easy','쉬움'],['normal','보통'],['hard','어려움']]){
      const g=all.filter(r=>r.course===course&&r.diff===d);if(!g.length)continue;
      const per=k=>mean(g.map(r=>r[k])).toFixed(1),race=g.map(r=>mean(r.laps.flat())),stops=g.flatMap(r=>r.stops);
      console.log(`| ${course} | ${label} | ${clock(avg(d))} ±${(sd(race)/Math.sqrt(race.length)).toFixed(2)} | ${clock(Math.min(...g.flatMap(r=>r.laps.flat())))} | ${d==='normal'?'—':((avg(d)/avg('normal')-1)*100).toFixed(1)+'%'} | ${g.reduce((n,r)=>n+r.finished,0)}/${g.length*7} | ${per('contacts')} | ${per('spins')} | ${per('walls')} | ${per('recoveries')} | ${stops.length} |`);
    }
  }
  console.log('\n멈추거나 낀 곳\n\n| 코스 | 난이도 | 시드 | 차 | 랩 | 위치(m, %) | 옆 거리 | 멈춘 시간 |\n|---|---|---|---|---|---|---|---|');
  for(const r of all)for(const x of r.stops)console.log(`| ${r.course} | ${r.diff} | ${r.seed} | ${x.car} | ${x.lap} | ${x.at} (${x.pct}%) | ${x.lat} | ${x.sec}초 |`);
  for(const r of all.filter(r=>r.stuck.length))console.log('끝까지 못 움직임',r.course,r.diff,r.seed,r.stuck);
}
