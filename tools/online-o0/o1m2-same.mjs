// 온라인 8대 방의 카드·진화·시너지가 싱글플레이와 같은 조건·효과인지 비교하는 도구.
// 기준 경기는 싱글이 실제로 쓰는 createRaceLoop 로 만들고, car-0 은 싱글처럼 자기 차의 랩 경계에서 카드를 받는다.
// 온라인 방은 실제 선택 절차(PICK → 확정 → 재개)를 거친다. 두 경기의 8대 상태·카드 상태·시너지를 매 계산 비교한다.
import assert from 'node:assert/strict';
import {rig} from './o1m-rig.mjs';
import {formatOf} from '../../js/sim/race-format.js';
import {createRaceLoop} from '../../js/sim/race-loop.js';
import {setDriver,stepRace} from '../../js/sim/race.js';
import {AI_BASIC,aiDecide,createAiDriver} from '../../js/sim/ai.js';
import {makeInputFrame} from '../../js/sim/input-frame.js';
import {poseAt} from '../../js/sim/track.js';
import {DEFAULT_CAR} from '../../js/sim/params.js';
import {createStartReaction} from '../../js/sim/start-reaction.js';
import {enableSynergies,synergyRaceView} from '../../js/sim/synergy-runtime.js';
import {augmentationView,grantTrialAugment,grantTrialGridContract} from '../../js/sim/augment.js';
import {trialCatalog} from '../../js/sim/augment-catalog.js';
import {endOpponentAugments} from '../../js/sim/opponent-augments.js';
import {openSharedStage} from '../../js/sim/shared-stage.js';
import {enableDamage,damageTrialOptions} from '../../js/sim/damage.js';
import {enableDamageRecovery} from '../../js/sim/damage-recovery.js';
import {INTEGRATED_FACTORS} from '../../js/ui/ag07-race-options.js';
import {ag07LaunchPlan} from '../../js/ui/ag07-launch.js';
import {racePaces,raceStyles,raceCardSeed} from '../../js/ui/race-setup.js';
export const CARDS=trialCatalog(true,true,'candidate',INTEGRATED_FACTORS);
const view=(race,id)=>JSON.stringify([augmentationView(race,id),synergyRaceView(race,id)]);
const pose=race=>race.cars.flatMap(c=>{const s=c.session,k=s.car;return [c.id,k.x,k.y,k.heading,k.vx,k.vy,k.steer,s.lap,s.dist];});
// 방의 후보 첫 칸을 원하는 카드로 바꾼다. 확정·자격 검사는 그대로 거친다.
export function offerCard(room,carId,cardId){
  const car=room.deck.cars[carId],offer={...car.offer,candidates:[cardId,...car.offer.candidates.filter(x=>x!==cardId)].slice(0,3)};
  room.deck={...room.deck,cars:{...room.deck.cars,[carId]:{...car,offer}}};
}
// 기본 AI가 잘 하지 않는 운전으로 진화 조건을 채우는 입력기. 페달과 조향만 만든다.
// curb: 연석을 밟는 안쪽 길(tools/nightly-evolution-races.mjs 와 같은 값). chase: car-0 을 앞세우고 추월 없이 바로 뒤에 붙는다. guard: 그 차가 따라올 만큼만 달린다.
function qaDriver(id,kind,track,race){
  let seq=0;return {carId:id,type:'ai',commit(){seq++;},peek(v){
    const x=v.state,P=v.effectiveParams??DEFAULT_CAR,curb=kind==='curb',gap=race.byId['car-0'].session.dist-race.byId['car-1'].session.dist,away=x.s>1150&&x.s<1500;
    const lane=curb?poseAt(track,x.s+AI_BASIC.lookBase+AI_BASIC.lookPerSpeed*x.forward).halfWidth-1.30:gap>6?0:kind==='guard'?-3:3;
    const input=aiDecide(track,P,x,AI_BASIC,curb?.85:kind==='guard'?(gap>9&&!away?.7:.95):gap<6?.6:away?.6:1.2,!curb&&gap<6?null:v.lead,lane,curb?46:Infinity,curb?0:1);
    return makeInputFrame({carId:id,tick:v.tick,seq:seq+1,...input});
  }};
}
export function compareBuild({build,seed=73,mine=1.12,rival=.8,settings={trackId:'harbor-ring',laps:10},laps=settings.laps}){
  // 온라인
  const LAPS=formatOf(settings.laps).selectionLaps,g=rig(seed,{settings});g.auto=false;const a=g.join();a.pick=()=>0;const b=g.join();b.pick=()=>0;
  const online=g.room.race;
  const [track,aiPaces,styles,launch]=[g.room.race.track,racePaces({round:1,difficulty:'normal'}),raceStyles(),ag07LaunchPlan(new URLSearchParams({launchSeed:String(seed)}),null)];
  // 기준: 싱글 경기 고리
  const loop=createRaceLoop(track,{seed,laps:settings.laps,order:g.room.order.filter(id=>id!=='car-0'),paces:aiPaces,styles,lights:launch.lights,selectAugments:true,selectOpponentAugments:true,
    selectionSeed:raceCardSeed(seed,1,seed),catalog30:true,legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS,evolution:true,extendedEvolution:true,enableSynergy:enableSynergies}),single=loop.race;
  single.launchReaction=createStartReaction(single.cars,launch.goTick,seed,'normal',styles);
  enableDamage(single,damageTrialOptions('guard'));enableDamageRecovery(single,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
  assert.deepEqual(single.cars.map(c=>c.id),online.cars.map(c=>c.id));
  const second=augmentationView(single,'car-1').cards[0].id; // 싱글의 car-1 은 AI라 이미 받은 카드. 온라인의 두 번째 사람도 같은 카드를 고른다
  // AI 의 뒤 카드는 지급 시점이 다르므로(개인 랩 / 함께) 두 경기 모두 첫 카드만 두고 비교한다
  endOpponentAugments(single);endOpponentAugments(online);
  const seconds=[second,...['C04','R06','C16','C09','R05','C12','C05'].filter(id=>id!==second&&!build.includes(id)).slice(0,3)];
  let at=0;
  const pickOnline=()=>{offerCard(g.room,'car-0',build[at]);offerCard(g.room,'car-1',seconds[at]);g.stage();assert.equal(g.room.phase,'RACING');};
  const drivers=race=>{for(const [id,pace] of [['car-0',mine],['car-1',rival]])setDriver(race,id,typeof pace==='string'?qaDriver(id,pace,track,race):createAiDriver(id,track,{pace,style:null}),{log:false});};
  // 영수증 내용은 방이 확정한 것을 쓴다(후보·등급은 비교 대상이 아니다). 장착·시너지 판정은 각 경기가 따로 한다.
  const receipt=id=>single.synergyTrial.receipt({...g.room.receipts.findLast(r=>r.carId===id),raceId:loop.selection.raceId});
  g.ready=()=>{};for(const p of [a,b]){p.pick=null;g.prepare(p);}a.pick=b.pick=()=>0;
  pickOnline();
  if(build[0]==='L03'){const r=g.room.receipts.find(x=>x.cardId==='L03');assert.ok(grantTrialGridContract(single,'car-0',single.cars.map(c=>c.id),r.remainingRerolls+r.spentRerolls,r.gridPlan));}
  else assert.ok(grantTrialAugment(single,'car-0',build[0]));
  receipt('car-0');
  drivers(single);drivers(online);
  const active=new Set(),stats=new Set(),evolved=new Set(),combos=new Set();let ticks=0;
  const same=()=>{
    const x=pose(online),y=pose(single);for(let i=0;i<x.length;i++)if(!Object.is(x[i],y[i]))assert.fail(`${build}: ${ticks}번째 계산에서 ${online.cars[Math.floor(i/9)].id} 값이 다르다 ${x[i]} ≠ ${y[i]}`);
    assert.equal(view(online,'car-0'),view(single,'car-0'),build+' '+ticks);
  };
  same();
  while(!online.byId['car-0'].finished&&online.byId['car-0'].session.lap<laps){
    g.step();stepRace(single);ticks++;
    if(g.room.phase==='PICK'){
      at++;const lap=LAPS[at];assert.equal(single.byId['car-0'].session.lap+1,lap,'앞선 사람이 들어간 랩');
      assert.ok(grantTrialAugment(single,'car-0',build[at]),build[at]);
      openSharedStage(single,lap);assert.ok(grantTrialAugment(single,'car-1',seconds[at]));
      pickOnline();receipt('car-0');receipt('car-1');
    }
    same();
    if(ticks%15===0){const v=augmentationView(online,'car-0'),s=synergyRaceView(online,'car-0');
      for(const c of v.cards){if(c.progress.some(p=>p.active!==false))active.add(c.id);if(c.evolution?.evolved)evolved.add(c.id);}
      for(const m of s?.completed??[])combos.add(m.id+(m.stage?':'+m.stage:''));}
  }
  return {ticks,build,active:[...active],evolved:[...evolved],combos:[...combos]};
}
// 카드 32종과 작동하는 시너지를 모두 지나가는 조합. 순서는 1·3·5·7랩에 받는 순서다.
export const BUILDS=Object.freeze([
  ['L03','R02','R04','C01'],['C02','L04','R05','C06'],['C04','L05','C03','C12'],['R03','L07','C05','C16'],
  ['L06','R04','L04','C09'],['L02','R01','R07','L12'],['R06','R08','R19','C03'],['C07','R21','L09','L01'],
  ['C01','L08','L13','R22'],['R21','L13','R19','R03'],['C06','C07','C09','R04'],['L03','L01','L09','L06'],
  ['R02','L01','C16','C04'],['C16','C09','C12','R06'],['L01','C16','L04','C05'],['R01','C01','R06','C04'],
]);
// 기본 운전으로는 진화하지 않는 카드의 운전
export const DRIVES=Object.freeze({13:{mine:'guard',rival:'chase'},14:{mine:'curb',rival:.51}});
// 이 조합에서 실제로 진화하는 카드 (열 종을 모두 지난다)
export const EVOLVES=Object.freeze({0:'C01',1:'C06',2:'C03',3:'R03',7:'C07',12:'C04 R02',13:'R06',14:'C05',15:'C01 R01'});
export function checkBuilds(shard,shards,test){
  for(const [i,build] of BUILDS.entries())if(i%shards===shard)test('싱글과 비트 단위로 같음 · '+build.join(' '),t=>{
    const r=compareBuild({build,...DRIVES[i]});
    for(const id of (EVOLVES[i]??'').split(' ').filter(Boolean))assert.ok(r.evolved.includes(id),id+' 진화');
    for(const id of COMBOS[i]??[])assert.ok(r.combos.some(x=>x.split(':')[0]===id),id+' 시너지');
    t.diagnostic(JSON.stringify(r));
  });
}
export const COMBOS=Object.freeze({0:['comeback'],1:['redzone','acceleration'],2:['overcharge','corner-master'],3:['perfect-machine','cornering'],4:['final-sprint'],
  5:['hunting-season','overtaking'],6:['defense'],8:['engine'],9:['growth'],11:['gambling']});
if(process.argv?.[1]&&process.argv[1]===(await import('node:url')).fileURLToPath(import.meta.url)){
  const pick=(process.argv[2]??'').split(',').filter(Boolean).map(Number);
  for(const i of pick.length?pick:BUILDS.keys()){const t=performance.now(),r=compareBuild({build:BUILDS[i],...DRIVES[i]});console.log(i,'같음',r.ticks,r.build.join(','),'| 작동',r.active.join(' '),'| 진화',r.evolved.join(' ')||'-','| 시너지',r.combos.join(' ')||'-',Math.round(performance.now()-t)+'ms');}
}
