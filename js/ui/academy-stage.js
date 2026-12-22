// 수업 단계 진행기: [안내(정지) → 주행 → 통과/실패] 를 단계표(academy-script.js)대로 돌린다.
// 통과·실패는 물리가 실제로 진행된 뒤에만 판단한다. 저장은 하지 않는다 (수료 저장은 academy-coach.js).
import {forwardSpeed} from '../sim/car.js';
import {lightsAt} from '../sim/race.js';
import {createStagedDrive,PLAYER} from './academy-rig.js';
import {SCRIPTS} from './academy-script.js';
import {HANDS_ON_TICKS} from './academy-rules.js';

const copy=o=>structuredClone(o);
export function createScriptDrive(track,base,lesson){
  const first=SCRIPTS[lesson].stages[0],memo={};
  first.enterMemo?.({memo,track});
  const drive=createStagedDrive(track,base,lesson,first.build({memo,track,tries:0}));
  drive.memo=memo;
  return drive;
}

export function createScriptSession(lesson,drive){
  const {stages,summary}=SCRIPTS[lesson],track=drive.race.track;
  let phase=0,held=false,failed=null,done=false,note='',details=null,last=null,dirty=true;
  let lastTick=0,total=0,entry=null,saved=null;
  const x={drive,track,id:PLAYER,memo:drive.memo,tries:0,page:null,lights:()=>lightsAt(drive.race)};
  const stage=()=>stages[phase];
  // 물리 상태를 읽어 단계 판정용 값으로 정리한다 (읽기만)
  function read(ticks){
    const race=drive.race,s=drive.session,me=race.byId[PLAYER],f=drive.lastFrame??{};
    Object.assign(x,{race,session:s,s:s.s,speed:forwardSpeed(s.car),frame:f,moved:s.dist-entry.dist,
      contacts:me.contact.count-entry.contacts,recovered:s.recoveries!==entry.recoveries});
    if(!ticks)return;
    x.ticks+=ticks;
    if(s.wallContact<=(ticks-.5)/60)x.walls++;
    x.offTicks=s.surface==='grass'?x.offTicks+ticks:0;
    if((drive.manualGas&&f.throttle>0)||f.brake>0||Math.abs(f.steer??0)>.02)x.handsOn+=ticks;
  }
  function enter(){
    const race=drive.race,s=drive.session,me=race.byId[PLAYER];
    entry={dist:s.dist,contacts:me.contact.count,recoveries:s.recoveries,s:s.s,offset:s.lateral,mps:Math.max(0,forwardSpeed(s.car)),lap:s.lap};
    lastTick=race.tick;
    Object.assign(x,{data:{},ticks:0,walls:0,offTicks:0,handsOn:0});
    held=!!stage().brief&&!stage().frozen;
    drive.guardSelection(stage().guard?(name,action)=>stage().guard(name,action,x):null);
    saved=copy(x.memo);
    read(0);stage().enter?.(x);dirty=true;
  }
  // 새로 만든 경기로 단계를 연다. 앞 단계에서 이어 달리는 단계를 다시 할 때는 그 단계에 들어온 위치·속도에서 시작한다.
  function open(resume=null){
    let i=phase;while(!stages[i].build)i--;
    stage().enterMemo?.(x);
    const spec=stages[i].build(x);
    drive.restage(resume?{...spec,car:resume}:spec);
    enter();
  }
  function pass(){
    note=stage().result?.(x)??'';
    if(phase===stages.length-1){done=true;details=summary?.(x)??[];dirty=true;return;}
    phase++;x.tries=0;
    if(stage().build)open();else {stage().enterMemo?.(x);enter();}
  }
  function begin(){
    if(!held||done||failed)return false;
    held=false;note='';drive.show();dirty=true;return true;
  }
  function retry(){
    if(!failed||done)return false;
    const from=stage().build?null:{s:entry.s,offset:entry.offset,mps:entry.mps,lap:entry.lap};
    for(const k of Object.keys(x.memo))delete x.memo[k];
    Object.assign(x.memo,copy(saved));
    failed=null;note='';x.tries++;open(from);
    return true;
  }
  function choose(id){
    if(done||failed||!stage().choices)return false;
    const r=stage().choose(x,id);
    if(r===true){pass();return true;}
    note=r.note;dirty=true;return false;
  }
  function update(){
    const tick=drive.race.tick,ticks=tick-lastTick;
    if(!done&&!failed&&!held&&(!stage().frozen||stage().always)){
      if(ticks>0){total+=ticks;dirty=true;}
      const live=drive.selection?.held||stage().always||!!stage().guard;
      if(ticks>0||live){
        read(Math.max(0,ticks));lastTick=tick;
        const r=stage().step(x);
        if(r===true){
          if(stage().hands!==false&&!stage().guard&&x.handsOn<HANDS_ON_TICKS)
            failed='직접 조작하지 않은 통과는 인정되지 않아요. 가속·조향·브레이크를 써서 다시 해 보세요.';
          else pass();
          dirty=true;
        }else if(r?.fail){failed=r.fail;dirty=true;}
        if(live)dirty=true;
      }
    }
    if(!dirty&&last)return last;
    dirty=false;
    const d=stage(),info=done?'':d.info?.(x)??'';
    return last={phase:done?stages.length:phase,stageCount:stages.length,stageNo:Math.min(phase+1,stages.length),
      mode:d.mode,name:d.name,goal:failed||(done?'교육 목표 달성':d.goal),hint:done?'다음 과정으로 이동할 수 있어요.':d.hint,
      control:done||failed||d.quiet?null:d.control??null,done,failed:!!failed,detail:details??[],tick:total,
      lesson,holding:!done&&!failed&&(held||!!d.frozen),canBegin:held&&!done&&!failed,pedalBegin:!d.clearOnBegin&&(lesson===4?'throttle':'any'),brief:!done&&!failed&&(held||d.frozen)?d.brief:null,
      choices:!done&&!failed&&d.frozen?d.choices??null:null,note,info,pickerNote:d.pickerNote??null,quiet:!!d.quiet,
      progress:done?1:Math.max(0,Math.min(.99,d.progress?.(x)||0)),marks:done||d.quiet?null:d.marks??null};
  }
  enter();
  return {update,snapshot:()=>last,begin,retry,choose,clearOnBegin:()=>!!stage().clearOnBegin,
    // 화면이 지금 열려 있는 일시정지 메뉴 쪽 이름을 알려 준다 (닫혀 있으면 null)
    showPage(page){x.page=page;},
    get holding(){return !done&&!failed&&(held||!!stage().frozen);},
    get stopped(){return done||!!failed;}};
}
