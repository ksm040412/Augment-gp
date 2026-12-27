// 시너지 규칙 2·3 (제안). 규칙 3(v0.2.95)은 4랩 경기에서만 계열 2장을 완성으로 본다. 수치와 7·10랩은 규칙 2와 같다.
// 카드 수치 규칙 표시(rules:'3')가 있는 경기만 규칙 3이므로 카드와 시너지의 규칙이 어긋나지 않는다.
// 규칙 2 (2026-12-24): 규칙 1은 synergy-runtime-v1.js에 그대로 두고 예전 랩 저장을 이어 갈 때만 쓴다.
// Every matching receipt goes through the existing ingredient ledger, never a draw,
// temporary card, evolved name, replayed input or mutable UI model.
import {SYNERGY_RECIPES,createSynergyState,recordSynergyReceipt,synergyView,previewSynergyChoice,familyTierView} from './augment-synergy.js';
import {formatOf,lapWindows} from './race-format.js';
import {trialCatalog,isRules3} from './augment-catalog.js';
import {isCatalog30Race,augmentationView,AUGMENT_STAT_CAPS,AUGMENT_STAT_FLOOR} from './augment.js';
import {isStage4Harbor,deltaS} from './track.js';
import {speedOf} from './car.js';
import {acquisitionLap} from './shared-stage.js';
import {evolutionCorners,observeCornerPassage} from './evolution-corners.js';
import {ownedCount,reachableMissing} from './synergy-runtime-v1.js';

export const SYNERGY_RULES=3; // 지금 정식 경기의 규칙 번호. 한 경기의 번호는 race.synergyTrial.rules
export const familyNeed=(rules,laps)=>rules>=3&&formatOf(laps).cards<3?2:3; // 카드를 2장만 받는 경기에서는 2장이 완성
// 모든 수치는 제안. 단위 bp(100 = 1%). 계열은 [1단계, 완성] 순서이고 1단계는 완성의 약 40%다.
const V='vmax',A='engineAccel',G='grip',B='brakeDecel';
const deepFreeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;};
export const SYNERGY_TUNING=deepFreeze({
  engine:{fromKmh:150,stats:[{[A]:800,[V]:250},{[A]:2000,[V]:600}]},
  acceleration:{belowKmh:250,stats:[{[A]:1200},{[A]:3000}]},
  cornering:{stats:[{[G]:300},{[G]:800}]},
  overtaking:{seconds:8,chaseMeters:25,stats:[{[V]:500,[A]:600},{[V]:1200,[A]:1500}],chase:[{[V]:200,[A]:200},{[V]:500,[A]:500}],keepSeconds:3,
    trophyMax:5,trophy:[{[V]:60},{[V]:150}]},
  defense:{meters:40,keepSeconds:3,stats:[{[G]:500,[B]:500,[A]:600},{[G]:1200,[B]:1200,[A]:1500}],guardSeconds:5,guardMax:5,guard:[{[V]:60},{[V]:150}]},
  gambling:{relief:[.25,.6],stats:[{[A]:400},{[A]:1000}]},
  growth:{maxLaps:5,stats:[{[A]:120,[V]:50},{[A]:300,[V]:120}]},
  redzone:{stats:{[V]:800,[G]:500}},
  overcharge:{requiredKmh:96,stats:{[V]:1500,[G]:1500}},
  'perfect-machine':{stats:{[A]:600,[G]:200}},
  comeback:{floor:400,stats:{[A]:1500,[V]:300,[G]:400}},
  'corner-master':{bankKmh:30,seconds:4,stats:{[A]:2000,[V]:800}},
  'hunting-season':{seconds:8,chaseMeters:25,stats:{[G]:1500,[V]:800},chase:{[G]:600,[V]:300},keepSeconds:3},
  'final-sprint':{early:{[A]:1000,[V]:400},stats:{[G]:1000,[B]:1000},seconds:6,reward:{[G]:1000,[B]:1000}},
});
const T=SYNERGY_TUNING,NAMES={[V]:'최고속도',[A]:'가속',[G]:'그립',[B]:'제동력'};
const pct=bp=>(bp<0?'−':'+')+Math.abs(bp)/100+'%';
const say=stats=>Object.entries(stats).map(([k,bp])=>NAMES[k]+' '+pct(bp)).join(' · ');
const DESCRIBE={
  engine:i=>`${T.engine.fromKmh}km/h 이상에서 ${say(T.engine.stats[i])}`,
  acceleration:i=>`${T.acceleration.belowKmh}km/h 미만에서 ${say(T.acceleration.stats[i])}`,
  cornering:i=>say(T.cornering.stats[i]),
  overtaking:i=>`정상 추월 뒤 ${T.overtaking.seconds}초간 ${say(T.overtaking.stats[i])} · 앞차 ${T.overtaking.chaseMeters}m 안에서는 ${say(T.overtaking.chase[i])} · 서로 다른 차를 추월할 때마다 ${say(T.overtaking.trophy[i])}씩 경기 끝까지(최대 ${T.overtaking.trophyMax}대)`,
  defense:i=>`같은 랩 바로 뒤차가 ${T.defense.meters}m 이내면 ${say(T.defense.stats[i])} · 멀어져도 ${T.defense.keepSeconds}초 유지 · 막은 시간 ${T.defense.guardSeconds}초마다 ${say(T.defense.guard[i])}씩 경기 끝까지(최대 ${T.defense.guardMax}회)`,
  gambling:i=>`증강의 음수 능력치 ${Math.round(T.gambling.relief[i]*100)}% 완화 · 완화할 페널티가 없는 랩은 ${say(T.gambling.stats[i])}`,
  growth:i=>`랩을 마칠 때마다 ${say(T.growth.stats[i])} · 최대 ${T.growth.maxLaps}회`,
};
// 랩 번호가 들어가는 효과 문구. 랩 번호는 경기 길이(race-format.js)에서만 읽는다.
const LAP_DESCRIBE={
 comeback:w=>`${w.spurt.join('·')}랩 언더독 최고속도 보너스 최소 ${pct(T.comeback.floor)} · ${say(T.comeback.stats)}`,
 'final-sprint':w=>`${w.holdThrough}랩까지 올인의 가속 페널티 없이 ${say(T['final-sprint'].early)} · ${w.reward.join('·')}랩 ${say(T['final-sprint'].stats)} · ${w.last}랩은 한계 돌파 대신 첫 추월·근접 수비 뒤 ${T['final-sprint'].seconds}초간 ${say(T['final-sprint'].reward)} 추가`,
};
const effectOf=(id,stage,laps)=>DESCRIBE[id]?DESCRIBE[id](stage-1):LAP_DESCRIBE[id]?LAP_DESCRIBE[id](lapWindows(laps)):IMPLEMENTED_SYNERGIES[id];
export const IMPLEMENTED_SYNERGIES=Object.freeze({
 ...Object.fromEntries(Object.entries(DESCRIBE).map(([id,f])=>[id,f(1)])),
 redzone:`한계 돌파와 집중 주행이 겹치는 동안 그립 손실 없음 · ${say(T.redzone.stats)}`,
 overcharge:`파워 뱅크 충전 요구량 120 → ${T.overcharge.requiredKmh}km/h · 방출 중 ${say(T.overcharge.stats)}`,
 'perfect-machine':`완성 뒤 첫 실수의 완벽주의자 페널티 1회 면제 · 이번 랩에 실수가 없는 동안 ${say(T['perfect-machine'].stats)}`,
 comeback:LAP_DESCRIBE.comeback(lapWindows()),
 'corner-master':`지정 코너를 깨끗이 탈출하면 ${T['corner-master'].seconds}초간 ${say(T['corner-master'].stats)} · 다음 파워 뱅크 충전 +${T['corner-master'].bankKmh}km/h`,
 'hunting-season':`정상 추월 뒤 ${T['hunting-season'].seconds}초간 ${say(T['hunting-season'].stats)} · 앞차 ${T['hunting-season'].chaseMeters}m 안에서는 ${say(T['hunting-season'].chase)}`,
 'final-sprint':LAP_DESCRIBE['final-sprint'](lapWindows()),
});
// 카드·HUD 알림용 짧은 문구. 자세한 조건은 effect 에 있다.
const BRIEF={
  engine:i=>`${T.engine.fromKmh}km/h↑ 가속 ${pct(T.engine.stats[i][A])}`,
  acceleration:i=>`${T.acceleration.belowKmh}km/h↓ 가속 ${pct(T.acceleration.stats[i][A])}`,
  cornering:i=>`그립 ${pct(T.cornering.stats[i][G])}`,
  overtaking:i=>`추월 뒤 속도 ${pct(T.overtaking.stats[i][V])}`,
  defense:i=>`수비 중 그립 ${pct(T.defense.stats[i][G])}`,
  gambling:i=>`불이익 ${Math.round(T.gambling.relief[i]*100)}% 완화`,
  growth:i=>`랩마다 가속 ${pct(T.growth.stats[i][A])}`,
  redzone:()=>`그립 손실 없음 · 속도 ${pct(T.redzone.stats[V])}`,
  overcharge:()=>`충전 ${T.overcharge.requiredKmh}km/h · 속도 ${pct(T.overcharge.stats[V])}`,
  'perfect-machine':()=>`무실수 가속 ${pct(T['perfect-machine'].stats[A])}`,
  comeback:(_,w)=>`${w.spurt[0]}랩부터 가속 ${pct(T.comeback.stats[A])}`,
  'corner-master':()=>`코너 탈출 가속 ${pct(T['corner-master'].stats[A])}`,
  'hunting-season':()=>`추월 뒤 그립 ${pct(T['hunting-season'].stats[G])}`,
  'final-sprint':(_,w)=>`가속 ${pct(T['final-sprint'].early[A])} · ${w.reward[0]}랩부터 그립 ${pct(T['final-sprint'].stats[G])}`,
};
const FLAGS=Object.freeze({engine:1,acceleration:2,cornering:4,overtaking:8,defense:16,growth:32,redzone:64,
 overcharge:128,'perfect-machine':256,comeback:512,'hunting-season':1024,'final-sprint':2048,'corner-master':4096,gambling:8192});
const stats=Object.keys(AUGMENT_STAT_CAPS), caps=stats.map(x=>AUGMENT_STAT_CAPS[x]);
const available=(rt,id)=>Object.hasOwn(FLAGS,id)&&(id!=='final-sprint'||rt.cornerCourse);
const lookup=(race,carId)=>race.synergyTrial?.cars.get(carId);
const freeze=Object.freeze;
const ticks=seconds=>seconds*60;
// 지금 재료로 작동하는 시너지: 계열 하나(1단계 또는 완성) + 특수 전부 + 궁극 하나
function chosen(rt,view,records){
 const family=familyTierView(records,id=>available(rt,id),rt.familyNeed);
 return [...(family?[family]:[]),...view.matches.filter(m=>available(rt,m.id)&&
  (m.type==='ultimate'?m.id===view.ultimateCandidate:m.type==='special'&&!m.blockedBy))];
}
const desc=(m,laps)=>freeze({...m,effect:effectOf(m.id,m.stage??2,laps),brief:BRIEF[m.id]((m.stage??2)-1,lapWindows(laps))});
const cmp=(n,i)=>Math.max(AUGMENT_STAT_FLOOR,Math.min(caps[i],n));
const on=(at,tick)=>at?.from>0&&at.from<=tick&&tick<at.until;
const initial=()=>({entries:new Map(),mask:0,lastTick:-1,finished:false,since:{},keep:{},trophies:new Set()});
export function enableSynergies(race){
 if(!isCatalog30Race(race)||race.tick!==0||race.synergyTrial||race.cars.some(c=>augmentationView(race,c.id).cards.length))return false;
 const cardIds=Object.keys(trialCatalog(false,true,race.legendaryTrial,race.legendaryOverrides)).filter(id=>id!=='L05'||isStage4Harbor(race.track));
 const rules=isRules3(race.legendaryOverrides)?3:2;
 const rt={rules,familyNeed:familyNeed(rules,race.laps),cars:new Map(race.cars.map(c=>[c.id,initial()])),archive:new Map(),cardIds,
  cornerCourse:evolutionCorners(race.track).length>0,register(carId,raceId){
    const st=this.cars.get(carId);if(!st||st.ledger)return;
    st.ledger=createSynergyState({raceId,carIds:[carId],cardIds,laps:formatOf(race.laps).laps});
  },
  receipt(receipt){
    if(!receipt)return;
    const st=this.cars.get(receipt.carId);if(!st?.ledger)return;
    // Reject a prospective/fabricated receipt whose declared installation did not
    // actually happen for this vehicle at this committed selection boundary.
    const installed=augmentationView(race,receipt.carId).cards.at(-1);
    if(installed?.id!==receipt.cardId||installed.acquiredTick!==race.tick||
       acquisitionLap(race,race.byId[receipt.carId].session)!==receipt.lap)return;
    const next=recordSynergyReceipt(st.ledger,receipt);
    if(!next.ok||next.state===st.ledger)return;
    st.ledger=next.state;st.cached=null;
    const now=chosen(this,synergyView(next.state,receipt.carId),next.state.cars[receipt.carId]);
    // 계열은 승급하거나 더 많이 모은 계열로 바뀔 수 있다. 특수·궁극은 카드가 줄지 않으므로 한 번 켜지면 유지된다.
    for(const [id,e] of st.entries)if(e.type==='family'&&!now.some(m=>m.id===id)){st.entries.delete(id);st.mask&=~FLAGS[id];}
    for(const m of now){
      const old=st.entries.get(m.id);
      if(old&&old.stage===m.stage)continue;
      st.entries.set(m.id,{...desc(m,race.laps),completedTick:race.tick,active:old?.active??false,activeTicks:old?.activeTicks??0,activations:old?.activations??0,
        ...(m.id==='final-sprint'?{suppressedTicks:0,rewardActiveTicks:0,rewardTick:null,rewardReason:null}:{}),
        ...(m.id==='corner-master'?{bankCredits:0,bankCreditKmh:0}:{}),
        ...(m.id==='overcharge'?{rule:'charge-threshold',requiredKmh:T.overcharge.requiredKmh}:{})});
      st.mask|=FLAGS[m.id];
      if(old)continue;
      st.since[m.id]=race.tick;
      if(m.id==='perfect-machine')st.perfect={spent:false,episode:false,hazard:race.byId[receipt.carId].session.surface==='grass'};
      if(m.id==='final-sprint')st.finalCorner={};
      if(m.id==='corner-master')st.bankCorner={};
      if(m.id==='growth')st.growthSteps=0;
      if(m.id==='defense')st.guardTicks=0;
      if(m.id==='overtaking'){st.passUntil=0;st.trophies=new Set();}
    }
  }, preview:(carId,candidateId,pools)=>preview(race,carId,candidateId,pools),
  project:projectSynergies, settle:settleSynergies,
  finish(carId){
    const st=this.cars.get(carId);if(!st)return;
    this.archive.set(carId,viewOf(st,true));this.cars.delete(carId);
  },
  end(){this.cars.clear();}
 };
 Object.defineProperty(race,'synergyTrial',{value:rt});
 return true;
}
export const legendaryRetestSynergyVersion=1;
Object.defineProperty(enableSynergies,'legendaryRetestVersion',{value:legendaryRetestSynergyVersion});
function viewOf(st,finished) {
 return freeze({finished,completed:freeze([...st.entries.values()].map(x=>freeze({...x,active:!finished&&x.active})))});
}
// 규칙 1 경기도 같은 모양의 장부를 쓰므로 읽기는 한 함수로 한다.
export function synergyRaceView(race,carId){
 const st=lookup(race,carId);
 return st?(st.cached??=viewOf(st,false)):race.synergyTrial?.archive.get(carId)??null;
}
export const previewRaceSynergy=(race,carId,candidateId,futurePools=[])=>race.synergyTrial?.preview(carId,candidateId,futurePools)??null;
function preview(race,carId,candidateId,futurePools=[]){
 const rt=race.synergyTrial,st=lookup(race,carId);if(!st?.ledger)return null;
 const v=previewSynergyChoice(st.ledger,carId,candidateId);if(!v)return null;
 const pools=futurePools.map(pool=>pool.filter(id=>rt.cardIds.includes(id)&&!['C02','L03'].includes(id)));
 const prior=st.ledger.cars[carId],now=chosen(rt,v,[...prior,{cardId:candidateId,lap:formatOf(race.laps).selectionLaps[prior.length]}]);
 const family=now.find(m=>m.type==='family'),old=[...st.entries.values()].find(e=>e.type==='family');
 const completes=now.filter(m=>{const e=st.entries.get(m.id);return !e||e.stage!==m.stage;})
  .map(m=>m.type==='family'&&old&&old.id!==m.id?freeze({...desc(m,race.laps),replaces:old.label}):desc(m,race.laps)), progress=[];
 for(const def of SYNERGY_RECIPES){
   if(!available(rt,def.id)||def.blockedBy||st.entries.has(def.id)&&def.type!=='family'||completes.some(x=>x.id===def.id&&x.stage!==1))continue;
   if(def.type==='family'&&family?.stage===2||def.type==='ultimate'&&v.ultimateCandidate)continue;
   const slots=def.type==='family'?Array(rt.familyNeed).fill(def.members):def.slots;
   const need=slots.length,have=ownedCount(slots,v.owned);
   if(have>=need||need-have>pools.length||have<=ownedCount(slots,v.owned.slice(0,-1)))continue;
   const reachable=reachableMissing(slots,v.owned,pools,need-have);
   if(!reachable.length)continue;
   const missing=def.type==='family'?[def.members.filter(id=>reachable.some(ids=>ids.includes(id))).join('/')]:
     reachable.map(ids=>ids.join('/'));
   progress.push(freeze({id:def.id,type:def.type,label:def.label,effect:effectOf(def.id,2,race.laps),have,need,missing:freeze(missing)}));
 }
 return freeze({completes:freeze(completes),progress:freeze(progress)});
}
// 페널티가 있는 랩인지는 랩 시작(또는 획득) 때 정한다. 규칙 1의 같은 함수에 경기 길이만 더했다.
function hasLapDownside(cards,lap,mask,laps){
 return cards.some(({data,evolution})=>{
   switch(data.id){
     case 'C03':case 'C07':return evolution?.evolvedTick==null;
     case 'L04':return lap!==laps||!(mask&FLAGS['final-sprint']);
     case 'L06':return lap<=data.effects[0].throughLap;
     case 'L01':case 'L07':case 'L08':case 'L09':return true;
     default:return false;
   }
 });
}
// direction 1 = 바로 뒤차, −1 = 바로 앞차. 같은 랩에서 실제로 달리는 차만 본다.
function neighbour(race,car,rankOf,direction,meters){
 if(!car.session.started||car.ghost)return false;
 const rank=rankOf(car.id),other=race.byId[rank.rows[rank.index+direction]?.id],s=other?.session;
 if(!s?.started||other.finished||other.ghost||s.lap!==car.session.lap)return false;
 const gap=direction>0?deltaS(race.track,s.s,car.session.s):deltaS(race.track,car.session.s,s.s);
 return gap>0&&gap<=meters;
}
const guardSteps=st=>Math.min(T.defense.guardMax,Math.floor(st.guardTicks/ticks(T.defense.guardSeconds)));
function projectSynergies(st,race,car,tick,cards,totals,rankOf,negatives){
 const mask=st.mask;if(!mask)return null;
 const {session:s}=car,lap=s.lap+1,windows=lapWindows(race.laps),owned=id=>cards.find(x=>x.data.id===id);
 const l04=mask&(FLAGS['final-sprint']|FLAGS.redzone)?owned('L04'):null;
 const changes=[],add=(id,i,bp)=>{
   if(!bp)return;
   totals[i]+=bp;
   const bit=FLAGS[id],same=changes.find(row=>row[0]===bit&&row[1]===i);
   if(same)same[2]+=bp;else changes.push([bit,i,bp]);
 };
 const give=(id,values,scale=1)=>{for(const key in values)add(id,stats.indexOf(key),values[key]*scale);};
 const has=id=>mask&FLAGS[id],tier=id=>st.entries.get(id).stage-1;
 // 가까운 상대가 잠깐 멀어져도 keepSeconds 동안 유지한다. 실제 시각은 확정된 계산에서만 적는다(settle).
 const near=[],hold=(id,direction,meters)=>{
   if(neighbour(race,car,rankOf,direction,meters)){near.push(id);return true;}
   return tick<st.keep[id];
 };
 let gamblingFallback=null,gamblingRelief=null;
 let active=0,suppressL04=false,relieveL04=false,redzoneGripRelief=0,sprintReward=false,relieveL06=false;
 const kph=speedOf(s.car)*3.6;
 if(has('engine')&&kph>=T.engine.fromKmh)give('engine',T.engine.stats[tier('engine')]);
 if(has('acceleration')&&kph<T.acceleration.belowKmh)give('acceleration',T.acceleration.stats[tier('acceleration')]);
 if(has('cornering'))give('cornering',T.cornering.stats[tier('cornering')]);
 if(has('growth'))give('growth',T.growth.stats[tier('growth')],st.growthSteps);
 if(has('overtaking')){
   const t=T.overtaking,k=tier('overtaking');
   if(tick<st.passUntil)give('overtaking',t.stats[k]);
   else if(hold('overtaking',-1,t.chaseMeters))give('overtaking',t.chase[k]);
   give('overtaking',t.trophy[k],st.trophies.size);
 }
 if(has('hunting-season')){
   const t=T['hunting-season'];
   if(tick<st.huntUntil)give('hunting-season',t.stats);
   else if(hold('hunting-season',-1,t.chaseMeters))give('hunting-season',t.chase);
 }
 if(has('defense')&&hold('defense',1,T.defense.meters))give('defense',T.defense.stats[tier('defense')]);
 if(has('defense'))give('defense',T.defense.guard[tier('defense')],guardSteps(st));
 if(has('comeback')&&lap>=windows.spurt[0]){
   const at=rankOf(car.id);add('comeback',0,Math.max(0,T.comeback.floor-Math.min(700,at.index*100)));give('comeback',T.comeback.stats);
 }
 if(has('final-sprint')){
   const t=T['final-sprint'];
   if(lap<=windows.holdThrough){const loss=owned('L06')?.progress[0].special.penalty??0;if(loss<0){add('final-sprint',1,-loss);relieveL06=true;}give('final-sprint',t.early);}
   else give('final-sprint',t.stats);
   if(lap===windows.last){
     if(on(l04?.progress[0],tick)){
       for(const [key,bp] of Object.entries(l04.data.effects[0].stats))add('final-sprint',stats.indexOf(key),-bp);
       suppressL04=true;
     }
     if(tick<st.sprintUntil){give('final-sprint',t.reward);
       sprintReward=Object.entries(t.reward).some(([key,bp])=>{const i=stats.indexOf(key);return cmp(totals[i],i)!==cmp(totals[i]-bp,i);});}
   }
 }
 if(has('redzone')&&!suppressL04&&on(l04?.progress[0],tick)&&on(owned('R05')?.progress[0],tick)){
   redzoneGripRelief=Math.max(0,-l04.data.effects[0].stats.grip);
   add('redzone',2,redzoneGripRelief);relieveL04=redzoneGripRelief>0;give('redzone',T.redzone.stats);
 }
 if(has('overcharge')){
   if(on(owned('L05')?.progress[0],tick))give('overcharge',T.overcharge.stats);
   active|=FLAGS.overcharge; // the real requirement is already reduced
 }
 if(has('corner-master')&&tick<st.exitUntil)give('corner-master',T['corner-master'].stats);
 if(has('perfect-machine')){
   if(owned('L07')?.progress[0].special.dirty===false)give('perfect-machine',T['perfect-machine'].stats);
   if(st.perfect.protected)active|=FLAGS['perfect-machine'];
 }
 if(has('gambling')){
   const k=tier('gambling');
   gamblingFallback=st.gamblingLap===lap?st.gamblingFallback:!hasLapDownside(cards,lap,mask,windows.last);
   if(gamblingFallback)give('gambling',T.gambling.stats[k]);
   else for(const [id,i,bp] of negatives??[]){
     // 이미 없앤 페널티(레드존·최후의 질주)를 두 번 줄이지 않는다.
     if(id==='L04'&&(suppressL04||relieveL04&&i===2)||id==='L06'&&relieveL06)continue;
     const relief=Math.round(-bp*T.gambling.relief[k]);add('gambling',i,relief);
     (gamblingRelief??=[]).push([id,i,relief]);
   }
 }
 // Stat passives/windows are lit only for a nonzero post-cap applied change, not paper gains.
 for(const [bit,i,bp] of changes)if(cmp(totals[i],i)!==cmp(totals[i]-bp,i))active|=bit;
 return {st,active,near,gamblingLap:lap,gamblingFallback,gamblingRelief,suppressL04,sprintReward,relieveL04,redzoneGripRelief,overcharge:!!has('overcharge'),
    observeBank:!!has('corner-master'),observeSprint:!!has('final-sprint')&&lap===windows.last&&!st.sprintUsed};
}
function settleSynergies(frame,car,race,row,passes,cards,rank){
 const {st}=frame;if(st.lastTick===race.tick)return;
 const tick=st.lastTick=race.tick,mask=st.mask,s=car.session;st.cached=null;
 if(frame.gamblingFallback!==null){
   st.gamblingLap=frame.gamblingLap;st.gamblingFallback=frame.gamblingFallback;
   st.entries.get('gambling').mode=frame.gamblingFallback?'lap-acceleration':'penalty-relief';
 }
 // L05's own braking/exit settlement is already complete. Never let this bonus
 // charge the release that just occurred or bypass waiting for a later exit.
 if(frame.observeBank&&observeCornerPassage(st.bankCorner,car,race,row,()=>rank().rows,{defence:false})){
   st.exitUntil=tick+1+ticks(T['corner-master'].seconds);
   const bank=cards.find(x=>x.data.id==='L05'),at=bank?.progress[0];
   if(at&&!on(at,tick)&&at.from!==tick+1&&!at.special.armed){
     const cap=bank.data.effects[0].chargeMps*(frame.overcharge?0.8:1);
     const before=at.special.chargeMps,after=Math.min(cap,before+T['corner-master'].bankKmh/3.6);
     if(after>before){
       at.special.chargeMps=after;if(after>=cap-1e-9)at.special.armed=true;
       const e=st.entries.get('corner-master');e.bankCredits++;e.bankCreditKmh+=(after-before)*3.6;
       frame.active|=FLAGS['corner-master'];
     }
   }
 }
 for(const entry of st.entries.values()){
   const now=!!(frame.active&FLAGS[entry.id]);
   if(now){entry.activeTicks++;if(!entry.active)entry.activations++;}
   entry.active=now;
   if(entry.id==='final-sprint'){if(frame.suppressL04)entry.suppressedTicks++;if(frame.sprintReward)entry.rewardActiveTicks++;}
 }
 const passAfter=id=>passes?.some(p=>p.passerId===car.id&&p.tick===tick&&p.passTick>st.since[id]);
 if(frame.near.includes('defense'))st.guardTicks++;
 for(const id of frame.near)st.keep[id]=tick+1+ticks(T[id].keepSeconds);
 if(mask&FLAGS.overtaking&&passAfter('overtaking')){
   st.passUntil=tick+1+ticks(T.overtaking.seconds);
   // 같은 차를 되풀이해 추월해도 한 번만 센다
   for(const p of passes)if(p.passerId===car.id&&st.trophies.size<T.overtaking.trophyMax)st.trophies.add(p.passedId);
 }
 if(mask&FLAGS['hunting-season']&&passAfter('hunting-season'))st.huntUntil=tick+1+ticks(T['hunting-season'].seconds);
 if(mask&FLAGS.growth&&row.started&&s.lap===row.lap+1&&s.lapTimes.length===s.lap&&s.nextCp===1&&s.lastCp===0&&s.recoveries===row.recoveries){
   st.growthSteps=Math.min(T.growth.maxLaps,st.growthSteps+1);
 }
 if(frame.observeSprint){
   const defended=observeCornerPassage(st.finalCorner,car,race,row,()=>rank().rows)?.defended;
   const passed=passes?.some(p=>p.passerId===car.id&&p.tick===tick&&p.lap===lapWindows(race.laps).last&&p.passTick>st.since['final-sprint']);
   if(defended||passed){st.sprintUsed=true;st.sprintUntil=tick+1+ticks(T['final-sprint'].seconds);
     const e=st.entries.get('final-sprint');e.rewardTick=tick;e.rewardReason=passed?'pass':'defense';}
 }
}
