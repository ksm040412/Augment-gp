// Opt-in ruleset. The ordinary AG07 route does not import this module.
// Every matching receipt goes through the existing ingredient ledger, never a draw,
// temporary card, evolved name, replayed input or mutable UI model.
import {SYNERGY_RECIPES,createSynergyState,recordSynergyReceipt,synergyView,previewSynergyChoice} from './augment-synergy.js';
import {trialCatalog} from './augment-catalog.js';
import {isCatalog30Race,augmentationView,AUGMENT_STAT_CAPS,AUGMENT_STAT_FLOOR} from './augment.js';
import {isStage4Harbor,deltaS} from './track.js';
import {speedOf} from './car.js';
import {evolutionCorners,observeCornerPassage} from './evolution-corners.js';

export const IMPLEMENTED_SYNERGIES=Object.freeze({
 engine:'250km/h 이상에서 가속 +15%',
 acceleration:'150km/h 미만에서 가속 +20%',
 cornering:'그립 +8%',
 overtaking:'정상 추월 뒤 5초간 최고속도 +8%',
 defense:'같은 랩 바로 뒤차가 15m 이내면 그립·제동력 +10%',
 gambling:'증강의 음수 능력치만 30% 완화 · 해당 랩에 완화할 수 있는 페널티가 없는 조합은 가속 +5%',
 growth:'완성 뒤 공식 랩 완료당 가속 +3% · 최대 +15%',
 redzone:'동시 활성 중 한계 돌파의 그립 손실 절반',
 overcharge:'파워 뱅크 충전 요구량 120 → 96km/h',
 'perfect-machine':'완성 뒤 첫 실수의 완벽주의자 페널티 1회 면제',
 comeback:'마지막 랩 언더독 최고속도 보너스 최소 +4%',
 'corner-master':'정상 지정 코너 탈출 시 다음 파워 뱅크 충전 +30km/h · 방출 중에는 적립하지 않음',
 'hunting-season':'정상 추월 뒤 5초간 그립 +15%',
 'final-sprint':'10랩 한계 돌파를 교체 · 첫 정상 추월 또는 근접 수비 성공 뒤 6초간 그립·제동력 +10%',
});
const FLAGS=Object.freeze({engine:1,acceleration:2,cornering:4,overtaking:8,defense:16,growth:32,redzone:64,
 overcharge:128,'perfect-machine':256,comeback:512,'hunting-season':1024,'final-sprint':2048,'corner-master':4096,gambling:8192});
const ids=Object.keys(IMPLEMENTED_SYNERGIES), stats=Object.keys(AUGMENT_STAT_CAPS), caps=stats.map(x=>AUGMENT_STAT_CAPS[x]);
const available=(rt,id)=>Object.hasOwn(FLAGS,id)&&(id!=='final-sprint'||rt.cornerCourse);
const lookup=(race,carId)=>race.synergyTrial?.cars.get(carId);
const eligible=m=>m.type==='special'||m.type==='family'||m.type==='ultimate';
const chosen=(rt,view)=>view.matches.filter(m=>eligible(m)&&available(rt,m.id)&&
 (m.type==='family'?m.id===view.familyCandidate:m.type==='ultimate'?m.id===view.ultimateCandidate:!m.blockedBy));
const freeze=Object.freeze;
const desc=m=>freeze({...m,effect:IMPLEMENTED_SYNERGIES[m.id]});
const cmp=(n,i)=>Math.max(AUGMENT_STAT_FLOOR,Math.min(caps[i],n));
const on=(at,tick)=>at?.from>0&&at.from<=tick&&tick<at.until;
const initial=()=>({entries:new Map(),mask:0,lastTick:-1,finished:false});
export function enableSynergies(race){
 if(!isCatalog30Race(race)||race.tick!==0||race.synergyTrial||race.cars.some(c=>augmentationView(race,c.id).cards.length))return false;
 const cardIds=Object.keys(trialCatalog(false,true,race.legendaryTrial,race.legendaryOverrides)).filter(id=>id!=='L05'||isStage4Harbor(race.track));
 const rt={cars:new Map(race.cars.map(c=>[c.id,initial()])),archive:new Map(),cardIds,
  cornerCourse:evolutionCorners(race.track).length>0,register(carId,raceId){
    const st=this.cars.get(carId);if(!st||st.ledger)return;
    st.ledger=createSynergyState({raceId,carIds:[carId],cardIds});
  },
  receipt(receipt){
    if(!receipt)return;
    const st=this.cars.get(receipt.carId);if(!st?.ledger)return;
    // Reject a prospective/fabricated receipt whose declared installation did not
    // actually happen for this vehicle at this committed selection boundary.
    const installed=augmentationView(race,receipt.carId).cards.at(-1);
    if(installed?.id!==receipt.cardId||installed.acquiredTick!==race.tick||
       race.byId[receipt.carId].session.lap+1!==receipt.lap)return;
    const next=recordSynergyReceipt(st.ledger,receipt);
    if(!next.ok||next.state===st.ledger)return;
    st.ledger=next.state;st.cached=null;
    for(const m of chosen(this,synergyView(next.state,receipt.carId))){
      if(st.entries.has(m.id))continue;
      st.entries.set(m.id,{...desc(m),completedTick:race.tick,active:false,activeTicks:0,activations:0,
        ...(m.id==='final-sprint'?{suppressedTicks:0,rewardActiveTicks:0,rewardTick:null,rewardReason:null}:{}),
        ...(m.id==='corner-master'?{bankCredits:0,bankCreditKmh:0}:{}),
        ...(m.id==='overcharge'?{rule:'charge-threshold',requiredKmh:96}:{})});
      st.mask|=FLAGS[m.id];
      if(m.id==='perfect-machine')st.perfect={spent:false,episode:false,hazard:race.byId[receipt.carId].session.surface==='grass'};
      if(m.id==='final-sprint')st.finalCorner={};
      if(m.id==='corner-master')st.bankCorner={};
    }
  }, preview:(carId,candidateId,pools)=>previewRaceSynergy(race,carId,candidateId,pools),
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
export function synergyRaceView(race,carId){
 const st=lookup(race,carId);
 return st?(st.cached??=viewOf(st,false)):race.synergyTrial?.archive.get(carId)??null;
}
function ownedCount(slots,held,i=0,used=[]){
 if(i===slots.length)return used.length;
 let best=ownedCount(slots,held,i+1,used);
 for(const id of slots[i])if(held.includes(id)&&!used.includes(id)){
   best=Math.max(best,ownedCount(slots,held,i+1,[...used,id]));
 }
 return best;
}
// Only advertise future materials that take part in a full assignment.
// Each card ID and each later pick may be used at most once. Keep canonical
// recipe order, not selection order, so this doesn't expose future slots.
function reachableMissing(slots,held,futurePools,need){
 const usable=slots.map(()=>new Set());
 function match(i,usedIds,usedPicks,future){
   if(i===slots.length){
     if(future.length===need)for(const [slot,id] of future)usable[slot].add(id);
     return;
   }
   for(const id of slots[i]){
     if(usedIds.includes(id))continue;
     if(held.includes(id)){
       match(i+1,[...usedIds,id],usedPicks,future);
     }else if(future.length<need)for(let j=0;j<futurePools.length;j++){
       if(!(usedPicks&(1<<j))&&futurePools[j].includes(id)){
         match(i+1,[...usedIds,id],usedPicks|(1<<j),[...future,[i,id]]);
       }
     }
   }
 }
 match(0,[],0,[]);
 return slots.map((ids,i)=>ids.filter(id=>usable[i].has(id))).filter(ids=>ids.length);
}

export function previewRaceSynergy(race,carId,candidateId,futurePools=[]){
 const rt=race.synergyTrial,st=lookup(race,carId);if(!st?.ledger)return null;
 const v=previewSynergyChoice(st.ledger,carId,candidateId);if(!v)return null;
 const pools=futurePools.map(pool=>pool.filter(id=>rt.cardIds.includes(id)&&!['C02','L03'].includes(id)));
 const completes=chosen(rt,v).filter(x=>!st.entries.has(x.id)).map(desc), progress=[];
 for(const def of SYNERGY_RECIPES){
   if(!available(rt,def.id)||def.blockedBy||st.entries.has(def.id)||completes.some(x=>x.id===def.id))continue;
   if(def.type==='family'&&v.familyCandidate||def.type==='ultimate'&&v.ultimateCandidate)continue;
   const slots=def.type==='family'?[def.members,def.members,def.members]:def.slots;
   const need=slots.length,have=ownedCount(slots,v.owned);
   if(have>=need||need-have>pools.length||have<=ownedCount(slots,v.owned.slice(0,-1)))continue;
   const reachable=reachableMissing(slots,v.owned,pools,need-have);
   if(!reachable.length)continue;
   const missing=def.type==='family'?[def.members.filter(id=>reachable.some(ids=>ids.includes(id))).join('/')]:
     reachable.map(ids=>ids.join('/'));
   progress.push(freeze({id:def.id,type:def.type,label:def.label,effect:IMPLEMENTED_SYNERGIES[def.id],have,need,missing:freeze(missing)}));
 }
 return freeze({completes:freeze(completes),progress:freeze(progress)});
}
// Fixed at lap start (or acquisition). A temporarily inactive downside is still
// available later in that lap; never award the +5% alternative between windows.
// All penalty-bearing canonical catalog30 cards are covered in the specification test.
function hasLapDownside(cards,lap,mask){
 return cards.some(({data,evolution})=>{
   switch(data.id){
     case 'C03':case 'C07':return evolution?.evolvedTick==null;
     case 'L04':return lap!==10||!(mask&FLAGS['final-sprint']);
     case 'L06':return lap<=data.effects[0].throughLap;
     case 'L01':case 'L07':case 'L08':case 'L09':return true;
     default:return false;
   }
 });
}
function projectSynergies(st,race,car,tick,cards,totals,rankOf,negatives){
 const mask=st.mask;if(!mask)return null;
 const {session:s}=car,lap=s.lap+1,owned=id=>cards.find(x=>x.data.id===id);
 const l04=mask&(FLAGS['final-sprint']|FLAGS.redzone)?owned('L04'):null;
 const changes=[],add=(id,i,bp)=>{
   if(!bp)return;
   totals[i]+=bp;
   const bit=FLAGS[id],same=changes.find(row=>row[0]===bit&&row[1]===i);
   if(same)same[2]+=bp;else changes.push([bit,i,bp]);
 };
 let gamblingFallback=null,gamblingRelief=null;
 let active=0,suppressL04=false,relieveL04=false,redzoneGripRelief=0,sprintReward=false;
 const kph=speedOf(s.car)*3.6;
 if(mask&FLAGS.engine&&kph>=250)add('engine',1,1500);
 if(mask&FLAGS.acceleration&&kph<150)add('acceleration',1,2000);
 if(mask&FLAGS.cornering)add('cornering',2,800);
 if(mask&FLAGS.growth)add('growth',1,(st.growthSteps??0)*300);
 if(mask&FLAGS.overtaking&&tick<st.passUntil)add('overtaking',0,800);
 if(mask&FLAGS['hunting-season']&&tick<st.huntUntil)add('hunting-season',2,1500);
 if(mask&FLAGS.defense&&s.started&&!car.ghost){
   const rank=rankOf(car.id),next=race.byId[rank.rows[rank.index+1]?.id];
   if(next?.session.started&&!next.finished&&!next.ghost&&next.session.lap===s.lap){
     const gap=deltaS(race.track,next.session.s,s.s);
     if(gap>0&&gap<=15){add('defense',2,1000);add('defense',3,1000);}
   }
 }
 if(mask&FLAGS.comeback&&lap===10){const at=rankOf(car.id);add('comeback',0,Math.max(0,400-Math.min(700,at.index*100)));}
 if(mask&FLAGS['final-sprint']&&lap===10){
   if(on(l04?.progress[0],tick)){
     const effect=l04.data.effects[0];
     for(const [key,bp] of Object.entries(effect.stats))add('final-sprint',stats.indexOf(key),-bp);
     suppressL04=true;
   }
   if(tick<st.sprintUntil){add('final-sprint',2,1000);add('final-sprint',3,1000);
     sprintReward=[2,3].some(i=>cmp(totals[i],i)!==cmp(totals[i]-1000,i));}
 }
 if(mask&FLAGS.redzone&&!suppressL04&&on(l04?.progress[0],tick)&&on(owned('R05')?.progress[0],tick)){
   redzoneGripRelief=Math.round(Math.max(0,-l04.data.effects[0].stats.grip)*.5);
   add('redzone',2,redzoneGripRelief);relieveL04=redzoneGripRelief>0;
 }
 if(mask&FLAGS.gambling){
   gamblingFallback=st.gamblingLap===lap?st.gamblingFallback:!hasLapDownside(cards,lap,mask);
   if(gamblingFallback)add('gambling',1,500);
   else for(const [id,i,bp] of negatives??[]){
     // Never offset a removed L04 effect a second time. Against the same
     // penalty, Redzone's 50% mitigator wins outright over gambling's 30%.
     if(id==='L04'&&(suppressL04||relieveL04&&i===2))continue;
     const relief=Math.round(-bp*.30);add('gambling',i,relief);
     (gamblingRelief??=[]).push([id,i,relief]);
   }
 }
 if(mask&FLAGS.overcharge)active|=FLAGS.overcharge; // the real requirement is already reduced
 if(mask&FLAGS['perfect-machine']&&st.perfect.protected)active|=FLAGS['perfect-machine'];
 // Stat passives/windows are lit only for a nonzero post-cap applied change, not paper gains.
 for(const [bit,i,bp] of changes)if(cmp(totals[i],i)!==cmp(totals[i]-bp,i))active|=bit;
 return {st,active,gamblingLap:lap,gamblingFallback,gamblingRelief,suppressL04,sprintReward,relieveL04,redzoneGripRelief,overcharge:!!(mask&FLAGS.overcharge),
    observeBank:!!(mask&FLAGS['corner-master']),observeSprint:!!(mask&FLAGS['final-sprint'])&&lap===10&&!st.sprintUsed};
}
function settleSynergies(frame,car,race,row,passes,cards,rank){
 const {st}=frame;if(st.lastTick===race.tick)return;
 const tick=st.lastTick=race.tick,mask=st.mask,s=car.session;st.cached=null;
 if(frame.gamblingFallback!==null&&frame.gamblingFallback!==undefined){
   st.gamblingLap=frame.gamblingLap;st.gamblingFallback=frame.gamblingFallback;
   st.entries.get('gambling').mode=frame.gamblingFallback?'lap-acceleration':'penalty-relief';
 }
 // L05's own braking/exit settlement is already complete. Never let this bonus
 // charge the release that just occurred or bypass waiting for a later exit.
 if(frame.observeBank&&observeCornerPassage(st.bankCorner,car,race,row,()=>rank().rows,{defence:false})){
   const bank=cards.find(x=>x.data.id==='L05'),at=bank?.progress[0];
   if(at&&!on(at,tick)&&at.from!==tick+1&&!at.special.armed){
     const cap=bank.data.effects[0].chargeMps*(frame.overcharge?0.8:1);
     const before=at.special.chargeMps,after=Math.min(cap,before+30/3.6);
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
 const passAfter=id=>passes?.some(p=>p.passerId===car.id&&p.tick===tick&&p.passTick>st.entries.get(id).completedTick);
 if(mask&FLAGS.overtaking&&passAfter('overtaking'))st.passUntil=tick+301;
 if(mask&FLAGS['hunting-season']&&passAfter('hunting-season'))st.huntUntil=tick+301;
 if(mask&FLAGS.growth&&row.started&&s.lap===row.lap+1&&s.lapTimes.length===s.lap&&s.nextCp===1&&s.lastCp===0&&s.recoveries===row.recoveries){
   st.growthSteps=Math.min(5,(st.growthSteps??0)+1);
 }
 if(frame.observeSprint){
   const defended=observeCornerPassage(st.finalCorner,car,race,row,()=>rank().rows)?.defended;
   const passed=passes?.some(p=>p.passerId===car.id&&p.tick===tick&&p.lap===10&&p.passTick>st.entries.get('final-sprint').completedTick);
   if(defended||passed){st.sprintUsed=true;st.sprintUntil=tick+361;
     const e=st.entries.get('final-sprint');e.rewardTick=tick;e.rewardReason=passed?'pass':'defense';}
 }
}
