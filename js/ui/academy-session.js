// Driving Academy owns a disposable Harbor race. No season/career/profile APIs or storage.
// Coordinates are Harbor centerline metres. Rolling starts below are *initial conditions*,
// not per-tick teleports, simulated passes, player steering aids, or credited official laps.
import {createRaceLoop} from '../sim/race-loop.js?v=checkpoint-1';
import {gridPose} from '../sim/session.js';
import {deltaS, project} from '../sim/track.js';
import {forwardSpeed} from '../sim/car.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,augmentationView} from '../sim/augment.js';
import {augmentFeedbackView} from '../sim/augment-feedback.js';
import {enableSynergies,synergyRaceView} from '../sim/synergy-runtime.js';
import {applyDamage} from '../sim/damage.js';
import {readRepair,creditRepairDistance} from '../sim/damage-recovery.js';
import {isStaged,createScriptDrive,createScriptSession} from './academy-stage.js';
import {CORNER_TARGETS,STOP_TARGET,insideStopTarget} from './academy-targets.js';

// Training car starts at an actual asphalt coordinate, with consistent checkpoint anchors.
// No fake lap times are inserted, and no record writer is instantiated on this route.
function position(race,id,s,offset=0,mps=0,lap=0){
  const entry=race.byId[id], a=entry.session, track=race.track;
  const pose=gridPose(track,s,offset);
  Object.assign(a.car,pose,{vx:mps*Math.cos(pose.heading),vy:mps*Math.sin(pose.heading),steer:0,yaw:0,reverseHold:0});
  const p=project(track,pose.x,pose.y);
  const cp=track.checkpoints.reduce((last,v,i)=>v<=p.s?i:last,0);
  Object.assign(a,{index:p.index,s:p.s,lateral:p.lateral,halfWidth:p.halfWidth,surface:'asphalt',dist:p.s,
    started:true,lap,lastCp:cp,nextCp:(cp+1)%track.checkpoints.length,anchorS:track.checkpoints[cp],
    anchorDist:track.checkpoints[cp],anchorBehind:0,pushAhead:0,locked:false,wallContact:Infinity});
}
const PLAYER='car-0', SLOW='car-1', LEADER='car-2';
// 제안 (4강 판정): 추월은 공식 확정 전에 직접 가속한 시간 0.5초, 양보는 2단계에서 실제로 조작한 시간 0.2초가 있어야 인정한다.
// 가속 1틱이나 무입력은 운전으로 보지 않는다. 조향·제동을 강요하지 않으므로 가속만 유지하거나 가속을 놓아도 된다.
const PASS_DRIVE_TICKS=30, YIELD_DRIVE_TICKS=12;
const SANDBOX_SEED=28; // actual common three-card offer, one-card reroll works in any slot
// Lesson 04 alone starts with staged rolling poses, but the common engine must
// not advance ANY car or timer until a real, held accelerator input is ready.
// Reject generated gas even if a caller forgets to suppress the auto setting.
function manualLesson4(drive){
  let started=false,manualHeld=false;
  const rawFrame=drive.frame.bind(drive),rawInput=drive.setInput.bind(drive);
  const rawPoses=drive.poses.bind(drive),rawOthers=drive.others.bind(drive);
  const rawTap=drive.queueThrottleTap.bind(drive),rawRecover=drive.requestRecover.bind(drive);
  const pose=c=>({x:c.x,y:c.y,heading:c.heading});
  // The rolling scenario positions the cars after createRaceLoop initializes
  // its interpolation cache. Render those actual physical positions at tick 0,
  // without taking a gratuitous physics tick just to refresh the cache.
  const initial=(q,car)=>({...q,prev:pose(car),cur:pose(car),prevSteer:car.steer,curSteer:car.steer});
  const own=initial(rawPoses(),drive.session.car);
  const others=rawOthers().map(q=>initial(q,drive.race.byId[q.id].session.car));
  Object.defineProperty(drive,'waitingForManual',{get:()=>!started});
  drive.poses=()=>drive.race.tick===0?own:rawPoses();
  drive.others=()=>drive.race.tick===0?others:rawOthers();
  drive.setInput=(input={})=>{
    const manual=(input.manualThrottle??(!input.autoAccel&&input.throttle>0))===true&&input.throttle>0;
    manualHeld=manual&&!(input.brake>0);
    rawInput({...input,throttle:manual?input.throttle:0,autoAccel:false,manualThrottle:manual});
  };
  // A released/cancelled tap before the first frame cannot launch the drill.
  // Once started, the normal one-tick touch latch is still a manual input.
  drive.queueThrottleTap=()=>started&&rawTap();
  drive.requestRecover=()=>started&&rawRecover();
  drive.frame=(now,active,stopAtFinish=false)=>{
    if(!started&&active&&manualHeld){
      started=true;drive.show(); // discard all waiting time, even a long frame gap
    }
    return rawFrame(now,active&&started,stopAtFinish);
  };
  return drive;
}
export function createAcademyDrive(track,base,lesson){
  if(!Number.isInteger(lesson)||lesson<1||lesson>8||track.name!=='하버 링')throw new Error('지원하지 않는 교육 세션');
  if(isStaged(lesson))return createScriptDrive(track,base,lesson);
  const picker=lesson===5||lesson===8, signals=lesson===2||lesson===8;
  const opts={...base,seed:1,selectionSeed:SANDBOX_SEED,
    startReaction:signals?{seed:59,difficulty:'easy'}:null,jumpStart:signals,
    ...(picker?{}:{selectAugments:false,selectOpponentAugments:false,catalog30:false,stage4:false,
      extendedEvolution:false,evolution:false,enableSynergy:null,legendaryTrial:null,legendaryOverrides:null}),
    ...(lesson===4?{paces:{...base.paces,[SLOW]:0.52,[LEADER]:0.88}}:{})};
  const drive=createRaceLoop(track,opts),race=drive.race;
  if(lesson===6){
    enableCatalog30(race,base.legendaryTrial,base.legendaryOverrides);
    enableEvolution(race,true);enableSynergies(race);
  }
  if(lesson===8)race.laps=1; // local graduation event only; use actual lap and finish detection
  if(!signals&&!picker){
    // After optional pre-start deck creation; no startup ceremony for rolling drills.
    race.lights=null;
    for(const c of race.cars)c.session.locked=false;
  }
  if(!signals&&!picker){
    for(const [i,c] of race.cars.filter(c=>!c.isPlayer).entries())
      position(race,c.id,1210+65*i,0,28);
    position(race,PLAYER,lesson===3?715:lesson===4?100:lesson===6?28:65,
      lesson===4?-3.6:0,lesson===3?44:lesson===4?34:lesson===6?79:0);
  }
  if(lesson===4){
    position(race,SLOW,122,3,8);
    // Starts out of range and one lap ahead. Blue flag must actually become active;
    // holding the accelerator and never allowing the other car through cannot complete it.
    position(race,LEADER,18,0,27,1);
  }
  if(lesson===6){
    const id='academy-engine-exercise';
    race.synergyTrial.register(PLAYER,id);
    // Training loans are recorded only on this instance, never to the first-pick ledger
    // or official career. Give the same canonical cards and receipt sequence as a build
    // assembled on laps 1/3/5; do not pre-credit a single high-speed evolution tick.
    for(const [lap,cardId] of [[1,'L01'],[3,'R04'],[5,'C01']]){
      drive.session.lap=lap-1;
      if(!grantTrialAugment(race,PLAYER,cardId))throw new Error('교육용 공식 증강 초기화 실패: '+cardId);
      race.synergyTrial.receipt({raceId:id,offerId:'academy:'+lap,carId:PLAYER,lap,cardId});
    }
  }
  return lesson===4?manualLesson4(drive):drive;
}

const STEPS={
  1:[['가속해 30m 통과','자동 가속은 메뉴에서 켤 수 있어요. 이번에는 직접 가속해 보세요.','throttle'],
    ['왼쪽으로 살짝 조향','직선을 달리면서 왼쪽 조작을 짧게 누르세요.','left'],
    ['오른쪽으로 조향해 차를 바로잡으세요','짧게 오른쪽으로 움직여 보세요.','right'],
    ['브레이크로 안전하게 정지','표시된 정지 구역 안에서 가속을 놓고 브레이크로 안전하게 멈추세요.','brake']],
  2:[['다섯 개의 빨간불이 꺼지면 가속','미리 가속하면 출발이 1초 늦어집니다. 소등 전에는 가속을 놓으세요.','throttle']],
  3:[['헤어핀 전 직선에서 감속','약 740~900m의 제동 구간입니다. 먼저 속도를 줄이세요.','brake'],
    ['오른쪽으로 돌며 코너 정점 통과','노면 안쪽을 향해 부드럽게 조향하세요.','right'],
    ['조향을 풀며 출구에서 재가속','도로 안에서 속도가 다시 오르면 성공입니다.','throttle']],
  4:[['느린 교습차를 접촉 없이 추월','준비되면 직접 가속해 상대 옆 공간으로 앞지르세요. 이 수업에서는 자동 가속을 사용하지 않습니다.','throttle'],
    ['뒤에서 오는 랩 우위 차량에 양보','파란 깃발을 확인하세요. 직선에서 안전한 쪽을 유지하고 필요하면 가속을 놓으세요.','steer']],
  5:[['후보 한 장만 리롤','세 카드 중 한 장의 교체 버튼을 누르세요. 실버·골드·전설 등급이 있으며 정규 경기는 1·3·5·7랩에 선택합니다.','pick'],
    ['원하는 카드 선택 후 장착 확정','바뀐 후보를 확인하고 한 장을 장착하세요.','pick'],
    ['장착한 증강의 효과를 받으며 주행','보유 카드는 HUD와 일시정지 상세에서 확인합니다.','throttle']],
  6:[['가속을 유지해 280km/h 이상 8초 주행','교습용 세 카드의 엔진 시너지: 250km/h 이상 가속 강화. 280km/h 이상 전진해 고회전 엔진을 진화시키세요.','throttle']],
  7:[['남은 100m를 깨끗이 달려 자동 수리','충돌·벽 접촉은 파손을 일으킵니다. 앞날개가 손상된 차로 직진하세요. 자동 수리는 반 바퀴 깨끗하게 주행 시 적용됩니다.','throttle']],
  8:[['하버 링 1랩 미니 레이스 완주','카드를 고르고 정상 출발하세요. 노면 안에서 코너 하나를 안전하게 통과하세요. 순위는 상관없어요.','throttle']]
};
export function createAcademySession(lesson,drive){
  if(isStaged(lesson))return createScriptSession(lesson,drive);
  const {race,session:s,carId:id}=drive, me=race.byId[id];
  let phase=0,lastTick=-1,prevSpeed=forwardSpeed(s.car),prevS=s.s,brakedFrom=null;
  let startDist=s.dist,contactBase=me.contact.count,recoveryBase=s.recoveries,routeOK=true;
  let seenFlag=false,leaderFlagged=false,passDrive=0,yieldDrive=0,cardApplied=false,cornerClean=false,cornerVisited=false;
  let failed=null,extra='',detail='',last=null;
  if(lesson===7){
    if(!readRepair(race,id))throw new Error('공식 자동 수리 모듈이 필요합니다.');
    applyDamage(race,id,'frontWing',14,{source:'academy'});
    // Seed an in-progress clean-distance meter; player drives the unpaid remainder.
    creditRepairDistance(race,id,Math.max(0,race.track.length/2-100));
  }
  const snapshot=()=>last;
  function update(){
    const once=race.tick!==lastTick;
    if(!once&&last&&lesson!==5&&lesson!==8&&last.waitingForManual===!!drive.waitingForManual)return last;
    const f=drive.lastFrame??{}, speed=forwardSpeed(s.car);
    const clean=s.surface==='asphalt'&&me.contact.count===contactBase&&s.recoveries===recoveryBase&&s.wallContact!==0;
    const effect=()=>augmentFeedbackView(race,id)?.states.some(x=>x.active||x.passive);
    const gate=()=>{phase++;extra='';};
    if(phase<STEPS[lesson].length&&!failed){
      if(lesson===1&&once){
        if(s.dist>STOP_TARGET.endDist)failed='정지 구역을 지났어요. 다시 도전해 표시된 구역 안에서 멈추세요.';
        else if(phase===0&&f.throttle>0&&speed>3&&s.dist-startDist>=30)gate();
        else if(phase===1&&f.steer<0&&s.car.steer<-.03&&speed>1)gate();
        else if(phase===2&&f.steer>0&&s.car.steer>.03&&speed>1){
          gate();
        }else if(phase===3){
          if(f.brake>0&&Math.hypot(s.car.vx,s.car.vy)<0.9&&insideStopTarget(STOP_TARGET,s.dist,s.surface,s.s))gate();
          else extra=Math.abs(speed)<0.9&&!insideStopTarget(STOP_TARGET,s.dist,s.surface,s.s)?'아직 목표 구역 밖입니다. 천천히 구역 안으로 이동하세요.':'';
        }
      }else if(lesson===2&&once){
        const launch=race.launchReaction?.view(id);
        if(launch?.tick!=null){
          if(race.launchReaction.jumpStatus?.(id,race.tick)?.penalized)failed='부정 출발을 경험했습니다. 이 단계를 다시 시작해 소등 후 출발하세요.';
          else if(speed>0&&f.throttle>0){detail='소등 후 '+(launch.delayTicks/60).toFixed(3)+'초에 출발했습니다.';gate();}
        }
      }else if(lesson===3&&once){
        if(!clean)routeOK=false;
        if(phase===0&&s.s>=CORNER_TARGETS.braking.start&&s.s<CORNER_TARGETS.braking.end&&f.brake>0){
          if(brakedFrom===null)brakedFrom=prevSpeed;
          if(brakedFrom-speed>=2)gate();
        }else if(phase===1&&routeOK&&s.s>=CORNER_TARGETS.apex.start&&s.s<=CORNER_TARGETS.apex.end&&f.steer>0.03&&speed>1)gate();
        else if(phase===2&&routeOK&&s.s>=CORNER_TARGETS.exit.start&&s.s<=CORNER_TARGETS.exit.end&&f.throttle>0&&speed>prevSpeed&&speed>1)gate();
        if(phase<3&&(!routeOK||s.s>1170))failed='코너 연습 구간을 벗어났어요. 이 단계만 재시작할 수 있습니다.';
      }else if(lesson===4&&once){
        const flag=race.blueFlags?.get(id),lead=race.byId[LEADER],ticks=lastTick<0?0:race.tick-lastTick;
        if(phase===0&&f.throttle>0&&speed>0)passDrive+=ticks;
        if(phase===1&&speed>0&&(f.throttle>0||f.brake>0||Math.abs(f.steer)>.02))yieldDrive+=ticks;
        if(flag?.id===LEADER){leaderFlagged=true;if(phase===1)seenFlag=true;}
        const gap=deltaS(race.track,s.s,lead.session.s),leaderGone=leaderFlagged&&!flag&&gap>7&&gap<120;
        const passed=phase===0&&race.overtakes.log.some(e=>e.passerId===id&&e.passedId===SLOW);
        if(phase===1)extra=seenFlag&&yieldDrive<YIELD_DRIVE_TICKS?'가속을 가볍게 써서 차를 직접 안정시키며 보내 주세요':'';
        if(!clean)failed='안전거리를 다시 확보해 보세요. 이 단계만 재시작하세요.';
        else if(passed){
          // 시작 속도만으로 앞선 추월은 나중에 가속해도 소급 인정하지 않는다.
          if(passDrive>=PASS_DRIVE_TICKS)gate();
          else failed='직접 가속하지 않은 추월은 인정되지 않아요. 다시 시작해 바로 가속하며 앞지르세요.';
        }else if(leaderGone){
          if(phase===0)failed='추월하기 전에 랩 우위 차량이 지나갔어요. 다시 시작해 바로 가속하세요.';
          else if(seenFlag&&yieldDrive>=YIELD_DRIVE_TICKS)gate();
          else failed='조작 없이 지나간 양보는 인정되지 않아요. 다시 시작해 직접 운전하며 보내 주세요.';
        }
      }else if(lesson===5){
        if(phase===0&&drive.selection.snapshot().remainingRerolls<4)gate();
        else if(phase===1&&!drive.selection.held&&drive.selection.snapshot().owned.length===1)gate();
        else if(phase===2&&once&&f.throttle&&speed>2&&effect())gate();
      }else if(lesson===6&&once){
        const evo=augmentationView(race,id).cards.find(x=>x.id==='C01')?.evolution;
        const engine=synergyRaceView(race,id)?.completed.find(x=>x.id==='engine');
        extra='고속 전진 '+(evo?.current??0).toFixed(1)+' / '+(evo?.required??8)+'초';
        if(engine?.activeTicks>0&&evo?.evolved){detail='고회전 엔진 → 레드라인 진화 · 엔진 시너지 실제 발동';gate();}
      }else if(lesson===7&&once){
        const repair=readRepair(race,id);
        extra='남은 청정 거리 '+Math.ceil(repair?.remainingMeters??0)+'m';
        const restored=repair?.history.find(x=>x.type==='auto'&&x.after<x.before);
        if(restored&&s.dist>startDist){detail='자동 수리 1회 · 손상 '+restored.before+' → '+restored.after;gate();}
      }else if(lesson===8&&once){
        if(effect())cardApplied=true;
        if(prevS<900&&s.s>=900&&s.s<950){cornerVisited=true;contactBase=me.contact.count;recoveryBase=s.recoveries;routeOK=s.surface==='asphalt'&&!me.contact.active.length;}
        else if(cornerVisited&&!clean)routeOK=false;
        if(cornerVisited&&s.s>=1080&&s.s<1150){cornerClean=routeOK;cornerVisited=false;}
        if(me.finished){
          const launched=race.launchReaction?.view(id)?.tick!=null&&!race.launchReaction?.jumpStatus?.(id,race.tick)?.penalized;
          if(launched&&cardApplied&&cornerClean&&s.lapTimes.length===1){detail='하버 링 1랩 완주 · '+s.lapTimes[0].toFixed(3)+'초';gate();}
          else failed='완주! 졸업 조건: 정상 출발 · 첫 헤어핀 무접촉 통과 · 증강 효과. 다시 도전하거나 메뉴로 돌아갈 수 있어요.';
        }
      }
    }
    lastTick=race.tick;prevSpeed=speed;prevS=s.s;
    const done=phase>=STEPS[lesson].length;
    const [goal,hint,control]=STEPS[lesson][phase]??['교육 목표 달성','다음 과정으로 이동할 수 있어요.',null];
    const stageCount=STEPS[lesson].length;
    const target=lesson===1?STOP_TARGET:lesson===3&&phase<3?[CORNER_TARGETS.braking,CORNER_TARGETS.apex,CORNER_TARGETS.exit][phase]:null;
    const targetDistanceM=target?Math.max(0,Math.ceil(target.start-s.s)):null;
    const targetInside=lesson===1&&target?insideStopTarget(target,s.dist,s.surface,s.s):!!target&&s.s>=target.start&&s.s<=target.end&&s.surface==='asphalt';
    let progress=phase/stageCount;
    if(!done){
      if(lesson===1&&phase===0)progress=Math.max(0,Math.min(1,(s.dist-startDist)/30))/stageCount;
      if(lesson===6){const evo=augmentationView(race,id).cards.find(x=>x.id==='C01')?.evolution;progress=(evo?.current??0)/(evo?.required??8);}
      if(lesson===7)progress=1-(readRepair(race,id)?.remainingMeters??100)/100;
      if(lesson===8)progress=Math.max(0,s.dist)/race.track.length;
      // The remaining gate requires the real physical condition, not merely a full bar.
      progress=Math.max(0,Math.min(.99,progress));
    }
    return last={phase,goal:failed||goal,hint:extra?hint+' · '+extra:hint,control:done||failed?null:control,done,detail,tick:race.tick,failed:!!failed,
      stageCount,progress:done?1:progress,target,targetDistanceM,targetInside,waitingForManual:!!drive.waitingForManual};
  }
  return {update,snapshot,get stopped(){return phase>=STEPS[lesson].length||!!failed;}};
}
