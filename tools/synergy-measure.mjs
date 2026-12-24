// 시너지 측정 전용(게임에 포함되지 않음). 수치·규칙을 바꾸지 않고 실제 경기 계산을 반복한다.
//   node tools/synergy-measure.mjs effect [rules=1|2] [ids=engine,…|all] [courses=…|all] [seeds=1,2,3] [kinds=solo,race] [stage=2|3] [whole=1] >> 결과.jsonl
//   node tools/synergy-measure.mjs rate [seeds=1000] [courses=harbor-ring,salt-run]   카드 선택만 되풀이한 완성률(노릴 때/아닐 때, 규칙 1·2)
//   node tools/synergy-measure.mjs season rules=1|2 [courses=all] [seeds=1,2] [diffs=easy,normal,hard] >> 결과.jsonl   시즌과 같은 설정의 8대 경기
//   node tools/synergy-measure.mjs report-season 전.jsonl 후.jsonl
//   node tools/synergy-measure.mjs report 전.jsonl 후.jsonl
// effect: 같은 카드를 처음부터 장착하고 '시너지만' 켜고 꺼서 비교한다. 내 차도 공식 AI 가 몬다.
//   solo = 다른 차 없이 10랩, race = AI 7대(카드 없음, 보통)와 10랩. whole=1 이면 그 카드로 함께 켜지는 다른 시너지도 남긴다.
//   rules=1 은 v0.2.81까지의 규칙(synergy-runtime-v1.js), 2 는 지금 규칙. L03 은 시너지가 아니라 카드 있음/없음 비교다.
//   PACE=0.95 로 race 의 내 차 계수를 바꾼다. JOBS=4 로 동시에 돌릴 수를 바꾼다.
import {readFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {courseTrack} from './find-synergy-seeds.mjs';
import {createRace,stepRace,setDriver,PLAYER_ID as P,goTickOf} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createStartReaction} from '../js/sim/start-reaction.js';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {ag07LegendaryOverrides,AG07_LEGACY_LEGENDARY as legacyOverrides} from '../js/ui/ag07-race-options.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,grantTrialGridContract} from '../js/sim/augment.js';
import {planGridContract,trialCard,trialCatalog} from '../js/sim/augment-catalog.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {enableSynergiesV1} from '../js/sim/synergy-runtime-v1.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {installBlueFlags} from '../js/sim/blue-flags.js';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createTrialSelection,openTrialOffer,rerollTrialOffer,confirmTrialOffer,TRIAL_SELECTION_LAPS} from '../js/sim/augment-selection.js';
import {synergyRaceView,IMPLEMENTED_SYNERGIES} from '../js/sim/synergy-runtime.js';
import {SYNERGY_RECIPES,familyTierView,createSynergyState,recordSynergyReceipt,synergyView} from '../js/sim/augment-synergy.js';

const MAX_TICKS=90000;
// 재료 카드. 앞 두 장이 1단계, 세 장이 완성이다. 코스가 정해진 L05 조합은 하버 링에서만 잰다.
export const DECKS=Object.freeze({
  engine:['C01','R04','L08'],acceleration:['C07','C09','L04'],cornering:['C03','C05','C16'],overtaking:['R01','R07','L02'],
  defense:['C03','R06','R08'],gambling:['L01','L06','L09'],growth:['R03','R21','R19'],
  redzone:['L04','R05'],overcharge:['C04','L05'],'perfect-machine':['R03','L07'],comeback:['R02','R04'],
  'corner-master':['L05','C03','C04'],'hunting-season':['L02','R01','R07'],'final-sprint':['L06','R04','L04'],
});
const FAMILIES=['engine','acceleration','cornering','overtaking','defense','gambling','growth'];
const HARBOR=new Set(['overcharge','corner-master']);
const LAPS=[1,3,5,7];

export function measure({kind,course,seed,id,rules,stage,on,whole,pace=.95}){
  const solo=kind==='solo',track=courseTrack(course);
  const q=new URLSearchParams({view:'3d',race:'1',track:course,round:'1',diff:'normal',seasonSeed:String(seed),launchSeed:String(seed*7+59)});
  const grid=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null),styles=raceStyles(),paces=racePaces(setup);
  const overrides=rules===1?legacyOverrides:ag07LegendaryOverrides(new URLSearchParams(),'candidate','integrated');
  const race=createRace(track,{seed,order:grid.order,lights:launch.lights});
  enableCatalog30(race,'candidate',overrides);enableEvolution(race,true);(rules===1?enableSynergiesV1:enableSynergies)(race);
  enableDamage(race,damageTrialOptions('guard'));
  enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
  if(!solo)installBlueFlags(race);
  for(const c of race.cars)setDriver(race,c.id,createAiDriver(c.id,track,{pace:c.id===P?(solo?1:pace):paces[c.id],style:styles[c.id]??null}),{log:false});
  const me=race.byId[P],s=me.session,rt=race.synergyTrial;
  if(id==='L03'){
    const order=race.cars.map(c=>c.id),plan=planGridContract({initialOrder:order,order,carId:P,preStart:true,lap:1,remainingRerolls:4,card:trialCard('L03','candidate',overrides)});
    if(on&&!grantTrialGridContract(race,P,order,4,plan))throw Error('L03 장착 실패');
  }else{
    if(on)rt.register(P,'measure');
    for(const [i,card] of DECKS[id].slice(0,stage).entries()){
      if(!grantTrialAugment(race,P,card))throw Error('장착 실패 '+card);
      // 카드는 모두 1랩 장착. 재료 장부만 선택 순서(1·3·5·7랩)를 요구하므로 영수증을 적는 동안만 랩을 맞춘다.
      if(on){s.lap=LAPS[i]-1;rt.receipt({raceId:'measure',carId:P,lap:LAPS[i],cardId:card,offerId:'measure-'+i});s.lap=0;}
    }
    const st=rt.cars.get(P);
    if(on&&!st.entries.has(id))throw Error('시너지 미완성 '+id);
    if(on&&!whole)isolate(st,id);
  }
  if(solo)for(let i=race.cars.length-1;i>=0;i--)if(race.cars[i]!==me)race.cars.splice(i,1);
  race.launchReaction=createStartReaction(race.cars,goTickOf(race.lights),launch.seed,setup.difficulty,styles);
  let last=null;
  while(!me.finished&&race.tick<MAX_TICKS){stepRace(race);if(!me.finished)last=rt.cars.get(P)?.entries.get(id)??last;}
  const time=me.finished?s.lapTimes.reduce((a,b)=>a+b,0):null;
  return {kind,course,seed,id,rules,stage,on,whole:!!whole,time:time&&+time.toFixed(3),rank:solo?1:race.finishOrder.indexOf(P)+1,
    active:on&&last&&time?+(last.activeTicks/60/time*100).toFixed(1):null};
}
const FLAGS={engine:1,acceleration:2,cornering:4,overtaking:8,defense:16,growth:32,redzone:64,overcharge:128,'perfect-machine':256,comeback:512,'hunting-season':1024,'final-sprint':2048,'corner-master':4096,gambling:8192};
function isolate(st,id){for(const k of [...st.entries.keys()])if(k!==id){st.entries.delete(k);st.mask&=~FLAGS[k];}st.cached=null;}

export function pool(file,jobs,onRow,size=+(process.env.JOBS??4)){
  return new Promise((resolve,reject)=>{
    let next=0,left=jobs.length;if(!left)return resolve();
    for(let i=0;i<Math.min(size,jobs.length);i++){
      const w=new Worker(file),give=()=>next<jobs.length?w.postMessage(jobs[next++]):w.terminate();
      w.on('message',r=>{onRow(r);if(!--left)resolve();give();});w.on('error',reject);give();
    }
  });
}
const newOverrides=()=>ag07LegendaryOverrides(new URLSearchParams(),'candidate','integrated');
// 노릴 때의 점수: 완성에 가까운 재료일수록 높다. 사람이 '재료가 겹치는 카드'를 고르는 정도의 단순한 방법이다.
const USABLE=SYNERGY_RECIPES.filter(d=>Object.hasOwn(IMPLEMENTED_SYNERGIES,d.id));
function want(owned,id){
  let best=0;
  for(const d of USABLE){
    if(d.type==='family'){if(d.members.includes(id))best=Math.max(best,1+3*owned.filter(x=>d.members.includes(x)).length);}
    else{
      const fill=held=>d.slots.filter(slot=>slot.some(x=>held.includes(x))).length;
      const a=fill(owned),b=fill([...owned,id]);if(b>a)best=Math.max(best,b===d.slots.length?9:1+2*a);
    }
  }
  return best;
}
function choose(view,policy,reroll){
  if(policy!=='seek')return view().candidates.find(id=>id!=='L03')??view().candidates[0];
  for(;;){
    const {owned,candidates,left,locks}=view(),score=candidates.map(id=>id==='L03'?-1:want(owned,id)),top=Math.max(...score);
    // 첫 선택은 그냥 고르고, 그 뒤에는 보유 카드와 이어지는 카드가 나올 때까지 가장 쓸모없는 칸부터 바꾼다
    const i=score.indexOf(Math.min(...score));
    if(!owned.length||top>=4||!left||locks[i]||!reroll(i,candidates[i]))return candidates[score.indexOf(top)];
  }
}
function rate({course,from,to,policy}){
  const track=courseTrack(course),order=['car-1','car-2','car-3','car-4','car-5','car-6','car-7',P],out={n:0,one:0,family:0,special:0,ultimate:0,old:0,rerolls:0};
  for(let seed=from;seed<to;seed++){
    let state=createTrialSelection({raceId:'rate',seed,catalog30:true,legendaryTrial:'candidate',legendaryOverrides:newOverrides()});
    let ledger=createSynergyState({raceId:'rate',carIds:[P],cardIds:Object.keys(CATALOG)});
    for(const lap of TRIAL_SELECTION_LAPS){
      const req={raceId:'rate',carId:P,lap,context:{track,preStart:lap===1,initialOrder:order,order}};
      let x=openTrialOffer(state,req);if(!x.ok)throw Error(x.error);state=x.state;let offer=x.offer;
      const card=choose(()=>({owned:state.cars[P].owned,candidates:offer.candidates,left:state.cars[P].remainingRerolls,locks:[]}),policy,(index,expectedCardId)=>{
        const y=rerollTrialOffer(state,{...req,offerId:offer.id,index,expectedCardId});if(!y.ok)return false;state=y.state;offer=state.cars[P].offer;return true;});
      x=confirmTrialOffer(state,{...req,offerId:offer.id,cardId:card});if(!x.ok)throw Error(x.error);state=x.state;
      ledger=recordSynergyReceipt(ledger,x.receipt).state;
    }
    const v=synergyView(ledger,P),f=familyTierView(ledger.cars[P],id=>Object.hasOwn(IMPLEMENTED_SYNERGIES,id)),real=t=>v.matches.some(m=>m.type===t&&Object.hasOwn(IMPLEMENTED_SYNERGIES,m.id));
    out.n++;if(f)out.one++;if(f?.stage===2)out.family++;if(real('special'))out.special++;if(real('ultimate'))out.ultimate++;
    if(Object.hasOwn(IMPLEMENTED_SYNERGIES,v.familyCandidate??''))out.old++;out.rerolls+=4-state.cars[P].remainingRerolls;
  }
  return {kind:'rate',course,policy,...out};
}
const CATALOG=trialCatalog(false,true,'candidate',newOverrides());
function season({course,seed,diff,rules,policy,pace=.93}){
  const track=courseTrack(course),round=CHAMPIONSHIP_SCHEDULE.indexOf(course)+1;
  const q=new URLSearchParams({view:'3d',race:'1',track:course,round:String(round),diff,seasonSeed:String(seed),launchSeed:String(seed*7+59)});
  const grid=raceGridSettings(q),setup=parseRaceSetup(q),launch=ag07LaunchPlan(q,null);
  const drive=createRaceLoop(track,{carId:P,seed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),lights:launch.lights,selectAugments:true,selectOpponentAugments:true,catalog30:true,
    selectionSeed:raceCardSeed(seed,round,launch.seed),legendaryTrial:'candidate',legendaryOverrides:rules===1?legacyOverrides:newOverrides(),evolution:true,extendedEvolution:true,
    enableSynergy:rules===1?enableSynergiesV1:enableSynergies,startReaction:{seed:launch.seed,difficulty:diff}}),race=drive.race;
  enableDamage(race,damageTrialOptions('guard'));enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});installBlueFlags(race);
  setDriver(race,P,createAiDriver(P,track,{pace}),{log:false});
  let frame=0,guard=0;
  while(race.finishOrder.length<8&&race.tick<MAX_TICKS&&guard++<MAX_TICKS*2){
    if(drive.selection.held){
      const card=choose(()=>{const v=drive.selection.snapshot();return {owned:v.owned,candidates:v.offer.candidates,left:v.remainingRerolls,locks:v.offer.rerollLocks};},policy,(index,expectedCardId)=>drive.selection.reroll({offerId:drive.selection.snapshot().offer.id,index,expectedCardId}).ok);
      const v=drive.selection.snapshot();if(!drive.confirmSelection({offerId:v.offer.id,cardId:card,actionToken:v.actionToken}).ok)throw Error('카드 확정 실패');
    }
    if(race.byId[P].finished)stepRace(race);else drive.frame(++frame*1000/60,true,true);
  }
  const done=id=>(synergyRaceView(race,id)?.completed??[]).map(x=>[x.id,x.type,x.stage??2]);
  return {kind:'season',course,seed,diff,rules,policy,finished:race.finishOrder.length,me:race.finishOrder.indexOf(P)+1,order:race.finishOrder,
    grid:grid.order,laps:race.cars.filter(c=>c.id!==P).map(c=>c.session.lapTimes.reduce((a,b)=>a+b,0)/c.session.lapTimes.length),
    myLap:mean(race.byId[P].session.lapTimes),mine:done(P),ai:race.cars.filter(c=>c.id!==P).map(c=>done(c.id))};
}
const RUN={rate,season};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const se=a=>a.length<2?0:Math.sqrt(a.reduce((s,x)=>s+(x-mean(a))**2,0)/(a.length-1)/a.length);
const f=(x,d=2)=>(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(d);
export function summary(rows){
  const key=r=>[r.kind,r.course,r.seed,r.id,r.rules,r.stage,r.whole].join('|'),off=new Map(rows.filter(r=>!r.on).map(r=>[key(r),r])),out=new Map();
  for(const r of rows.filter(r=>r.on&&r.time)){
    const b=off.get(key(r));if(!b?.time)continue;
    const k=[r.id,r.stage,r.kind,r.whole].join('|'),g=out.get(k)??{dt:[],dr:[],base:[],act:[],courses:{}};out.set(k,g);
    const d=(r.time/b.time-1)*100;g.dt.push(d);g.dr.push(b.rank-r.rank);g.base.push(b.rank);if(r.active!==null)g.act.push(r.active);(g.courses[r.course]??=[]).push(d);
  }
  return out;
}
if(!isMainThread&&process.argv[1]?.endsWith('synergy-measure.mjs'))parentPort.on('message',job=>parentPort.postMessage((RUN[job.kind]??measure)(job)));
else if(process.argv[1]?.endsWith('synergy-measure.mjs')){
  const [mode,...args]=process.argv.slice(2);
  if(mode==='effect'){
    const o=Object.fromEntries(args.map(a=>a.split('='))),all=[...Object.keys(DECKS),'L03'];
    const rules=+(o.rules??2),ids=!o.ids||o.ids==='all'?all:o.ids.split(','),courses=!o.courses||o.courses==='all'?CHAMPIONSHIP_SCHEDULE:o.courses.split(','),jobs=[];
    for(const id of ids)for(const kind of (o.kinds??'solo,race').split(','))for(const course of courses)for(const seed of (o.seeds??'1,2,3').split(',').map(Number)){
      if(HARBOR.has(id)&&course!=='harbor-ring'||id==='L03'&&kind==='solo')continue;
      if(kind==='solo'&&seed!==+(o.seeds??'1').split(',')[0])continue; // 혼자 달리면 시드 차이가 거의 없다
      const stage=id==='L03'?0:+(o.stage??DECKS[id].length);
      if(stage===2&&FAMILIES.includes(id)&&rules===1)continue; // 옛 규칙에는 1단계가 없다
      for(const on of [false,true])jobs.push({kind,course,seed,id,rules,stage,on,whole:o.whole==='1',pace:+(process.env.PACE??.95)});
    }
    await pool(new URL(import.meta.url),jobs,r=>console.log(JSON.stringify(r)));
  }else if(mode==='rate'){
    const o=Object.fromEntries(args.map(a=>a.split('='))),n=+(o.seeds??1000),jobs=[],sum={};
    for(const course of (o.courses??'harbor-ring,salt-run').split(','))for(const policy of ['first','seek'])for(let from=1;from<=n;from+=250)jobs.push({kind:'rate',course,policy,from,to:Math.min(n+1,from+250)});
    await pool(new URL(import.meta.url),jobs,r=>{const k=r.course+'|'+r.policy,g=sum[k]??={};for(const x in r)if(typeof r[x]==='number')g[x]=(g[x]??0)+r[x];});
    console.log('| 코스 | 고르는 방법 | 표본 | 계열 1단계 이상 | 계열 완성(3장) | 옛 규칙 계열 완성 | 특수 | 궁극 | 쓴 리롤 |\n|---|---|---|---|---|---|---|---|---|');
    for(const [k,g] of Object.entries(sum).sort()){const [c,q]=k.split('|'),p=x=>(g[x]/g.n*100).toFixed(1)+'%';
      console.log(`| ${c} | ${q==='seek'?'노림':'안 노림'} | ${g.n} | ${p('one')} | ${p('family')} | ${p('old')} | ${p('special')} | ${p('ultimate')} | ${(g.rerolls/g.n).toFixed(1)} |`);}
  }else if(mode==='season'){
    const o=Object.fromEntries(args.map(a=>a.split('='))),jobs=[];
    for(const course of !o.courses||o.courses==='all'?CHAMPIONSHIP_SCHEDULE:o.courses.split(','))for(const seed of (o.seeds??'1,2').split(',').map(Number))for(const diff of (o.diffs??'easy,normal,hard').split(','))
      for(const policy of (o.policies??'first,seek').split(','))jobs.push({kind:'season',course,seed,diff,rules:+(o.rules??2),policy,pace:+(process.env.PACE??.93)});
    await pool(new URL(import.meta.url),jobs,r=>console.log(JSON.stringify(r)));
  }else if(mode==='report-season'){
    const all=args.map(a=>readFileSync(a,'utf8').trim().split('\n').map(x=>JSON.parse(x))),label=['전','후'];
    console.log('| 난이도 | 카드 고르기 | 시점 | 경기 | AI 평균 랩(초) | 내 차 평균 랩 | 내 차 평균 순위 | 1~3위 | 4~6위 | 7~8위 | 내 계열 1단계/완성 | AI 계열 1단계/완성 | AI 순위 흔들림 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for(const d of ['easy','normal','hard'])for(const policy of ['first','seek'])for(const [i,rows] of all.entries()){
      const g=rows.filter(r=>r.diff===d&&r.policy===policy);if(!g.length)continue;
      const part=(a,b)=>Math.round(g.filter(r=>r.me>=a&&r.me<=b).length/g.length*100)+'%',tier=(list,s)=>Math.round(list.filter(x=>x.some(y=>y[1]==='family'&&y[2]===s)).length/list.length*100)+'%';
      const mine=g.map(r=>r.mine),ai=g.flatMap(r=>r.ai),move=g.flatMap(r=>{const o=r.order.filter(x=>x!==P),q=r.grid.filter(x=>x!==P);return o.map((x,k)=>Math.abs(k-q.indexOf(x)));});
      console.log(`| ${{easy:'쉬움',normal:'보통',hard:'어려움'}[d]} | ${policy==='seek'?'노림':'안 노림'} | ${label[i]} | ${g.length} | ${mean(g.flatMap(r=>r.laps)).toFixed(2)} | ${mean(g.map(r=>r.myLap)).toFixed(2)} | ${mean(g.map(r=>r.me)).toFixed(2)} | ${part(1,3)} | ${part(4,6)} | ${part(7,8)} | ${tier(mine,1)} / ${tier(mine,2)} | ${tier(ai,1)} / ${tier(ai,2)} | ${mean(move).toFixed(2)}칸 |`);
    }
  }else if(mode==='report'){
    const sets=args.map(a=>summary(readFileSync(a,'utf8').trim().split('\n').map(x=>JSON.parse(x)))),keys=[...new Set(sets.flatMap(s=>[...s.keys()]))];
    console.log('| 대상 | 단계(장) | 방식 |'+args.map((_,i)=>` ${args.length>1?(i?'후':'전')+' ':''}시간 | 순위 | 작동 |`).join('')+'\n|---|---|---|'+args.map(()=>'---|---|---|').join(''));
    for(const k of keys){
      const [id,stage,kind,whole]=k.split('|');
      console.log(`| ${id}${whole==='true'?' (함께 켜지는 것 포함)':''} | ${stage} | ${kind==='solo'?'혼자':'경기'} |`+sets.map(s=>{const g=s.get(k);return g?` ${f(mean(g.dt))}% ±${se(g.dt).toFixed(2)} (${g.dt.length}) | ${kind==='solo'?'—':f(mean(g.dr))+' (기준 '+mean(g.base).toFixed(1)+'위)'} | ${g.act.length?mean(g.act).toFixed(0)+'%':'—'} |`:' — | — | — |';}).join(''));
    }
    console.log('\n코스별 시간 변화(%)\n\n| 대상 | 단계 | 방식 | 시점 | '+CHAMPIONSHIP_SCHEDULE.join(' | ')+' |\n|---|---|---|---|'+CHAMPIONSHIP_SCHEDULE.map(()=>'---|').join(''));
    for(const k of keys)for(const [i,s] of sets.entries()){const g=s.get(k);if(!g)continue;const [id,stage,kind,whole]=k.split('|');
      console.log(`| ${id}${whole==='true'?'+' :''} | ${stage} | ${kind==='solo'?'혼자':'경기'} | ${args.length>1?(i?'후':'전'):'—'} | ${CHAMPIONSHIP_SCHEDULE.map(c=>g.courses[c]?f(mean(g.courses[c])):'—').join(' | ')} |`);}
  }
}
