// 드라이빙 아카데미 전용 경기 준비대. 공식 물리·AI·증강·파손·수리 모듈을 그대로 쓰고, 수치는 바꾸지 않는다.
// 단계를 시작하거나 다시 할 때마다 교육용 경기를 새로 만든다 → 차 위치·속도·파손·카드·타이머가 이전 시도에서 남지 않는다.
// 저장·시즌·커리어·업적과 연결하지 않는다. DOM 없음 (Node 에서 그대로 검사한다).
import {createRaceLoop} from '../sim/race-loop.js?v=checkpoint-1';
import {createStationaryDriver} from '../sim/drivers.js';
import {setDriver} from '../sim/race.js';
import {gridPose} from '../sim/session.js';
import {project} from '../sim/track.js';
import {enableCatalog30,enableEvolution,grantTrialAugment} from '../sim/augment.js';
import {enableAugmentFeedback} from '../sim/augment-feedback.js';
import {enableSynergies} from '../sim/synergy-runtime.js';
import {applyDamage,enableDamage,damageTrialOptions} from '../sim/damage.js';
import {enableDamageRecovery} from '../sim/damage-recovery.js';
import {installBlueFlags} from '../sim/blue-flags.js';

export const PLAYER='car-0';
const CARD_LESSONS=new Set([5,6,7,8]);

// 실제 아스팔트 좌표에 차를 놓는다. 체크포인트 기준점도 함께 맞춘다. 구르는 출발은 '처음 상태'일 뿐, 통과로 세지 않는다.
export function placeCar(race,id,{s,offset=0,mps=0,lap=0}){
  const a=race.byId[id].session,track=race.track,at=((s%track.length)+track.length)%track.length;
  const pose=gridPose(track,at,offset);
  Object.assign(a.car,pose,{vx:mps*Math.cos(pose.heading),vy:mps*Math.sin(pose.heading),steer:0,yaw:0,reverseHold:0});
  const p=project(track,pose.x,pose.y);
  const cp=track.checkpoints.reduce((last,v,i)=>v<=p.s?i:last,0);
  Object.assign(a,{index:p.index,s:p.s,lateral:p.lateral,halfWidth:p.halfWidth,surface:'asphalt',dist:p.s,
    started:true,lap,lapTimes:Array(lap).fill(0),lastCp:cp,nextCp:(cp+1)%track.checkpoints.length,anchorS:track.checkpoints[cp],
    anchorDist:track.checkpoints[cp],anchorBehind:0,pushAhead:0,locked:false,wallContact:Infinity});
}
// 이번 단계에 필요 없는 차: 플레이어가 지나온 쪽에 세워 둔다 (달리는 구간에 다른 차가 없게)
function parkRivals(race,from,except){
  let i=0;
  for(const c of race.cars)if(!c.isPlayer&&!except.has(c.id)){
    placeCar(race,c.id,{s:from-420-14*i++});
    setDriver(race,c.id,createStationaryDriver(c.id),{log:false});
  }
}

// 출발 연습: 공식 출발 칸 가운데 맨 앞 칸과 자리를 바꾼다. 8번 칸은 코너 끝이라 직진 출발 연습에 맞지 않는다.
function takePole(race){
  const front=race.cars.reduce((a,c)=>c.slot<a.slot?c:a).session,me=race.byId[PLAYER].session;
  for(const k of ['index','s','lateral','halfWidth','anchorS'])[front[k],me[k]]=[me[k],front[k]];
  for(const k of ['x','y','heading'])[front.car[k],me.car[k]]=[me.car[k],front.car[k]];
}

// spec: { lights?, pole?, reactionSeed?, offer?:{seed,prior}, car?:{s,offset,mps,lap}, cars?:{id:{…}}, cards?:[id], damage?:{부위:값}, blueFlags?, laps?, traffic? }
export function buildStage(track,base,lesson,spec){
  const withCards=CARD_LESSONS.has(lesson),picker=!!spec.offer;
  const loop=createRaceLoop(track,{...base,seed:1,selectionSeed:spec.offer?.seed??1,
    lights:spec.lights??base.lights,
    startReaction:spec.lights?{seed:spec.reactionSeed??1,difficulty:'easy'}:null,jumpStart:!!spec.lights,
    ...(picker?{}:{selectAugments:false,selectOpponentAugments:false,catalog30:false,stage4:false,
      extendedEvolution:false,evolution:false,enableSynergy:null,legendaryTrial:null,legendaryOverrides:null}),
    paces:{...base.paces,...spec.paces}});
  const race=loop.race;
  if(withCards&&!picker){
    enableCatalog30(race,base.legendaryTrial??null,base.legendaryOverrides??null);
    enableEvolution(race,true);enableSynergies(race);
  }
  // 공식 경기와 같은 파손·복구 설정 (view3d 의 정규 경기와 같은 값)
  enableDamage(race,damageTrialOptions('guard'));
  enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
  enableAugmentFeedback(race,PLAYER);
  if(spec.blueFlags)installBlueFlags(race);
  if(spec.laps)race.laps=spec.laps;
  if(spec.offer?.prior){ // 앞선 랩의 증강 선택은 공식 선택기로 미리 마친다
    const o=loop.selection.snapshot().offer;
    if(!loop.confirmSelection({offerId:o.id,cardId:o.candidates[0]}).ok)throw new Error('교육용 앞선 선택 준비 실패');
  }
  if(spec.pole)takePole(race);
  if(spec.car){
    race.lights=null;for(const c of race.cars)c.session.locked=false;
    const cars=spec.cars??{};
    if(!spec.traffic)parkRivals(race,spec.car.s,new Set(Object.keys(cars)));
    placeCar(race,PLAYER,spec.car);
    for(const [id,at] of Object.entries(cars))placeCar(race,id,at);
  }
  if(withCards&&!picker&&spec.cards){
    const id='academy-loan',s=loop.session,lap=s.lap;
    race.synergyTrial.register(PLAYER,id);
    for(const {card,lap:at} of spec.cards){
      s.lap=at-1;
      if(!grantTrialAugment(race,PLAYER,card))throw new Error('교육용 공식 증강 초기화 실패: '+card);
      race.synergyTrial.receipt({raceId:id,offerId:'academy:'+at,carId:PLAYER,lap:at,cardId:card});
    }
    s.lap=lap;
  }
  for(const [part,value] of Object.entries(spec.damage??{}))applyDamage(race,PLAYER,part,value,{source:'academy'});
  return loop;
}

const poseOf=c=>({x:c.x,y:c.y,heading:c.heading});
const still=(q,car)=>({...q,prev:poseOf(car),cur:poseOf(car),prevSteer:car.steer,curSteer:car.steer});
const NO_SELECTION=Object.freeze({offer:null,owned:Object.freeze([]),remainingRerolls:0,error:null,stopTick:null,emergencyRepair:null});

// 화면이 쓰는 주행 고리. 이름은 그대로 두고 안쪽 경기만 단계마다 바꾼다.
export function createStagedDrive(track,base,lesson,firstSpec){
  let loop=buildStage(track,base,lesson,firstSpec),generation=0,manualGas=false,guard=null;
  const listeners=new Set();
  const guarded=(name)=>action=>guard?.(name,action,loop)??loop.selection[name](action);
  const pickerApi={reroll:guarded('reroll'),emergencyRepair:guarded('emergencyRepair'),
    snapshot:()=>loop.selection?.snapshot()??NO_SELECTION,synergyPreview:id=>loop.selection?.synergyPreview(id)??null};
  const selection=!CARD_LESSONS.has(lesson)?null:new Proxy({},{get:(_,k)=>
    Object.hasOwn(pickerApi,k)?pickerApi[k]:loop.selection?loop.selection[k]:k==='held'?false:k==='trackName'?track.name:undefined});
  const own={
    staged:true,selection,
    get generation(){return generation;},
    get manualGas(){return manualGas;},
    restage(spec){loop=buildStage(track,base,lesson,spec);generation++;manualGas=false;for(const f of listeners)f();},
    onStage(f){listeners.add(f);},
    guardSelection(f){guard=f;},
    confirmSelection:action=>guard?.('confirm',action,loop)??loop.confirmSelection(action),
    setInput(input={}){
      manualGas=(input.manualThrottle??(!input.autoAccel&&input.throttle>0))===true;
      loop.setInput(input);
    },
    // 차를 옮겨 놓은 직후(0틱)에는 그리기용 자세도 실제 위치로 맞춘다. 이를 위해 물리를 한 칸 돌리지 않는다.
    poses:()=>loop.race.tick===0?still(loop.poses(),loop.session.car):loop.poses(),
    others:()=>loop.race.tick===0?loop.others().map(q=>still(q,loop.race.byId[q.id].session.car)):loop.others(),
  };
  return new Proxy(own,{get:(o,k)=>k in o?o[k]:loop[k]});
}
