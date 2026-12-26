// Local O0 only. No browser storage or single-player career/season imports.
// 8대 경기(grid)는 싱글플레이와 같은 js/sim 규칙으로 증강·진화·시너지를 실제로 장착한다(M2-1).
// 1대1은 선택·리롤·복구만 맞추는 시험판 그대로다(효과 없음, v0.2.81 규칙).
import { randomBytes, randomUUID } from 'node:crypto';
import tracks from '../../data/tracks.json' with { type: 'json' }; // Node와 Cloudflare 묶음이 같은 파일을 쓴다
import courses from '../../data/ag07-courses.json' with { type: 'json' };
import { buildTrack } from '../../js/sim/track.js';
import { createRace, stepRace, setDriver, raceStandings, lightsAt } from '../../js/sim/race.js';
import { DEFAULT_CAR, DT } from '../../js/sim/params.js';
import { speedOf } from '../../js/sim/car.js';
import { createOvertakeState } from '../../js/sim/overtake.js';
import { createContactState } from '../../js/sim/contact.js';
import { createHumanDriver } from '../../js/sim/drivers.js';
import { createAiDriver } from '../../js/sim/ai.js';
import { createStartReaction } from '../../js/sim/start-reaction.js';
import { ag07LaunchPlan } from '../../js/ui/ag07-launch.js';
import { racePaces, raceStyles, raceCardSeed } from '../../js/ui/race-setup.js';
import { AG07_LEGACY_LEGENDARY, INTEGRATED_FACTORS } from '../../js/ui/ag07-race-options.js'; // 1대1 시험판만 v0.2.81 규칙에 고정
import { formatOf } from '../../js/sim/race-format.js';
import { createTrialSelection, openTrialOffer, confirmTrialOffer, rerollTrialOffer, trialSelectionView, futureTrialCandidatePools } from '../../js/sim/augment-selection.js';
import { augmentationView, enableCatalog30, enableEvolution, grantSharedGridContracts, grantTrialAugment } from '../../js/sim/augment.js';
import { augmentFeedbackView, enableSharedAugmentFeedback } from '../../js/sim/augment-feedback.js';
import { enableSynergies, synergyRaceView } from '../../js/sim/synergy-runtime.js';
import { installOpponentAugments, settleSharedOpponentStage } from '../../js/sim/opponent-augments.js';
import { openSharedStage } from '../../js/sim/shared-stage.js';
import { enableDamage, damageTrialOptions, damagedParams } from '../../js/sim/damage.js';
import { enableDamageRecovery } from '../../js/sim/damage-recovery.js';
import { emergencySelectionView, transactEmergency } from '../../js/sim/repair-trade.js';
import { registerRepairBudget } from '../../js/sim/repair-budget.js';
import { O1ContactWire } from './o1-contact-wire.mjs';
import { createHumanLaps } from './human-laps.mjs';
import { retireLate, startFinishClock } from '../../js/sim/retire.js';
import { getRaceResult } from '../../js/sim/race-results.js';
import { createRng, nextFloat, streamSeed } from '../../js/sim/rng.js';
import { WIRE_VERSION } from '../../js/online/o1-wire.js';
import { diff } from '../../js/online/o1-patch.js';
import { DEFAULT_SETTINGS, leastMs, neededMs, settingsFault } from '../../js/online/o1-settings.js';
import { DEFAULT_PERSON } from '../../js/online/o1-people.js';
import { drivePlan } from './drive-plan.mjs';

// 서킷은 처음 고를 때 한 번만 만든다. 증강·진화 자격이 서킷 객체에 붙으므로 다른 모양으로 바꾸지 않는다.
const built = new Map();
export function circuitOf(id){
  if(!built.has(id))built.set(id,buildTrack({...tracks.tracks,...courses.tracks}[id]));
  return built.get(id);
}
const stageName = lap=>lap===1?'START_PICK':'LAP_'+lap+'_PICK';
// 1대1 시험판은 예전 그대로 하버 링 10랩이다. 방장이 고르는 것은 8대 경기뿐이다.
const DUEL_SETTINGS = Object.freeze({trackId:'harbor-ring',laps:10});
const zero = Object.freeze({steer:0,throttle:0,brake:0});
const MAX_QUEUED_INPUTS=3;
// M1 8대 경기: 팀이 있는 car-2~car-7은 AI고 앞에서 출발한다. 두 사람은 싱글의 플레이어처럼 마지막 줄에 나란히 선다 (제안).
// 마지막 칸은 늘 car-0이다(race.js 규칙).
const GRID_RIVALS=Object.freeze(['car-2','car-3','car-4','car-5','car-6','car-7','car-1']),GRID_SEATS=Object.freeze(['car-0','car-1']);
// 끊긴 사람을 기다리는 시간. 대기실은 방 코드를 다른 앱으로 보내고 올 수 있게 길다 (제안).
export const RACE_GRACE_MS=15_000, LOBBY_GRACE_MS=120_000;
// 혼자 친구를 기다리는 방을 지켜 두는 시간. 방장이 링크를 보내러 나가 연결이 끊겨도 같다 (제안).
export const LOBBY_WAIT_MS=10*60_000;
// 8대 경기에서 출발하지 않거나 멈춘 채 조작이 없는 사람 (모두 제안). 출발 신호 뒤 주행 계산 수로 센다.
// 새 조작이 오거나 무엇이든 누르고 있으면 0부터 다시 센다. 다른 차에 밀려 움직이는 동안은 멈춰 둔다(지우지 않는다).
export const IDLE=Object.freeze({ticks:60*60,warnTicks:10*60,speed:1});
// 가속을 누르고 있는데 앞으로도 뒤로도 못 가는 사람. 가속을 누른 계산만 세고, 기준 자리에서 코스를 따라 앞뒤로 meters 넘게 벗어나면 0부터 다시 센다 (제안).
// 60초에 60m는 시속 3.6km라서 느리게라도 달리는 사람은 걸리지 않는다. 벽에 박고 복구되고 다시 박는 되풀이는 이 안에서 맴돈다(재 보니 최대 49m).
export const BLOCKED=Object.freeze({ticks:60*60,warnTicks:10*60,meters:60});
const STATUS_TICKS=12; // 보유 카드 상태를 보내는 간격(계산 수). 발동·종료·진화·시너지는 그 안에라도 바로 보낸다 (제안)
const integer = v=>Number.isSafeInteger(v)&&v>=0;
const fraction = (v,min)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=1;
const rounded = value=>Math.round(value*1000)/1000;

export class O0Room {
  constructor(code,{seed=1,aiCount=0,diagnostic=false,mode=null,pickMs=20000,resumeMs=3000,ttlMs=Infinity,settings=null,rules=INTEGRATED_FACTORS,now=()=>performance.now()}={}){ // rules: 검사가 옛 규칙의 경기를 다시 달릴 때만 준다. 접속 메시지로는 바꿀 수 없다
    if (![0,6].includes(aiCount)) throw new RangeError('ai-count');
    if(mode!==null&&(mode!=='o1'||diagnostic))throw new RangeError('invalid-drive-mode');
    this.o1=mode==='o1';this.grid=this.o1&&aiCount===6; // grid = 2명 + AI 6대, 증강 실제 적용
    this.diagnostic=diagnostic===true; this.code=code; this.now=now; this.created=now();
    this.pickMs=pickMs; this.resumeMs=resumeMs; this.seed=seed; this.aiCount=aiCount; this.round=0;
    this.ttlMs=ttlMs; // 방을 쓸 수 있는 시간. 끝까지 달릴 수 없는 경기는 시작하지 않는다
    this.rules=rules;
    this.settings=settings??(this.grid?DEFAULT_SETTINGS:DUEL_SETTINGS); this.rev=0; this.host=null; this.lobbyAt=this.created;
    this.seats=[]; this.runId=randomUUID(); this.build();
  }
  // 경기 하나를 새로 만든다. 같은 방의 다시 경기와 대기실의 설정 변경도 이 함수를 쓴다. 좌석과 토큰은 그대로다.
  build(){
    const {aiCount}=this,seed=this.round===0?this.seed:streamSeed(this.seed,'online-rematch:'+this.round);
    const circuit=this.circuit=circuitOf(this.settings.trackId),raceLaps=this.settings.laps;
    this.laps=formatOf(raceLaps).selectionLaps; // 증강을 고르는 랩
    this.phase='LOBBY'; this.seq=0;
    this.contactWire=this.o1?new O1ContactWire():null;
    this.deadline=null; this.result=null; this.returnedAt=0; this.finalSnapshot=null; this.terminalAt=null;
    this.decisions=new Map(); this.receipts=[]; this.counters={snapshots:0,steps:0,results:0};
    const launch=ag07LaunchPlan(new URLSearchParams({launchSeed:String(seed)}),null);
    const race=this.race=createRace(circuit,{seed,lights:launch.lights,laps:raceLaps,...(this.grid?{order:GRID_RIVALS}:{})});
    this.goTick=launch.goTick;
    // The official factory builds an 8-car grid. O0 pares it to exactly two
    // occupied front grid poses BEFORE any tick and rebuilds indexed pair state.
    if(aiCount===0){
      race.cars=race.cars.slice(0,2);
      race.byId=Object.fromEntries(race.cars.map(c=>[c.id,c]));
      race.overtakes=createOvertakeState(2);race.contact=createContactState(race);
    }
    this.order=race.cars.map(c=>c.id);
    this.humanLaps=createHumanLaps(this.order.filter(id=>GRID_SEATS.includes(id)||!this.grid),this.goTick);
    if(this.grid){ // 싱글플레이(race-loop.js)와 같은 순서로 같은 규칙을 켠다
      enableCatalog30(race,'candidate',this.rules);enableEvolution(race,true);enableSynergies(race);
      enableSharedAugmentFeedback(race,GRID_SEATS);
    }
    const styles=raceStyles(),paces=racePaces({round:1,difficulty:'normal'});
    if(this.grid)paces['car-0']=paces['car-1']; // 끊긴 두 사람을 대신하는 AI의 속도를 같게 한다
    this.ais=new Map();
    for(const c of race.cars){
      const ai=createAiDriver(c.id,circuit,{pace:paces[c.id]??1,style:styles[c.id]??null});
      this.ais.set(c.id,ai); setDriver(race,c.id,ai,{log:false});
    }
    race.launchReaction=createStartReaction(race.cars,launch.goTick,seed,'normal',styles);
    const cardSeed=raceCardSeed(seed,1,seed);
    if(this.grid){
      for(const id of GRID_SEATS)race.synergyTrial.register(id,this.runId);
      installOpponentAugments(race,{seed:cardSeed,raceId:this.runId,humans:GRID_SEATS}); // AI 6대의 출발 전 카드
    }
    this.shownCards={}; // 재개 뒤에 공개한 두 사람의 장착 카드
    enableDamage(race,damageTrialOptions('guard'));
    enableDamageRecovery(race,{mode:'both',trackLength:circuit.length,balance:{autoAmount:5}});
    this.deck=createTrialSelection({raceId:this.runId,seed:cardSeed,laps:raceLaps,
      carIds:this.order,catalog30:true,legendaryTrial:'candidate',
      legendaryOverrides:this.grid?this.rules:AG07_LEGACY_LEGENDARY});
    if(this.o1)for(const id of this.grid?GRID_SEATS:this.order)registerRepairBudget(race,id,()=>this.deck.cars[id]);
  }
  // back: 새로 고친 화면이 알려 주는 원래 차 번호. 대기실에서 그 자리가 끊겨 있을 때만 그 자리를 이어받는다. 재접속 토큰은 새로 만든다.
  add(send,person=DEFAULT_PERSON,back=null){
    const mine=this.o1&&this.phase==='LOBBY'&&back!==null?this.seats.find(s=>s.carId===back&&!s.send):null;
    if(mine){
      Object.assign(mine,{id:randomUUID(),token:randomBytes(32).toString('base64url'),send,person});this.sit(mine);return mine;
    }
    if(this.phase!=='LOBBY'||this.seats.length===2)return null;
    const carId=(this.grid?GRID_SEATS:this.order.slice(0,2)).find(id=>!this.seats.some(s=>s.carId===id)), human=createHumanDriver(carId);
    // The disposable probe has no steering UI. Its two participants own choices,
    // not driving input; use the same stock driver before and after reconnect.
    if(!this.diagnostic)setDriver(this.race,carId,human,{log:false});
    const seat={id:randomUUID(),token:randomBytes(32).toString('base64url'),carId,human,
      send,person,ready:false,loaded:false,inputSeq:-1,appliedSeq:-1,nextSeq:null,steer:0,queue:[],op:-1,away:null,hold:false,out:false,forfeit:false,idle:0,blocked:0,blockedAt:null,auto:false,pressing:false,gas:false,sawResult:false,again:false,status:null,cue:0};
    // 방장이 링크를 보내러 나가 있는 동안 친구가 먼저 왔다. 그때부터 방장이 돌아올 시간을 새로 준다.
    for(const s of this.seats)if(s.hold)s.away=this.now();
    this.seats.push(seat);this.host??=seat;this.lobbyAt=this.now();return seat;
  }
  synchronize(seat){
    seat.send({type:'welcome',code:this.code,token:seat.token,participantId:seat.id,carId:seat.carId,
      ...(this.o1?{mode:'o1',wire:WIRE_VERSION,race:this.round,...this.settingsBody()}:{}),
      ...(this.diagnostic?{diagnostic:true,host:seat===this.seats[0]}:{}),
      runId:this.runId,inputSeq:seat.inputSeq,phase:this.phase,aiCount:this.order.length-2});
    seat.send(this.snapshot());this.sendPeople();
    if(this.o1)seat.send(this.contactWire.privateHistory(this.race,seat.carId));
    if(this.phase==='PICK'){this.sendOffer(seat);this.pickPresence();}
    else this.sendSelectionState(seat);
    if(this.grid){seat.status=null;this.sendStatus(seat);seat.send({type:'loadouts',cars:this.shownCards});}
    for(const s of this.seats)if(this.idleState(s)!=='off')seat.send(this.idleMessage(s));
    if(this.race.finishClock)seat.send(this.clockMessage());
    if(this.result){
      if(!seat.sawResult){seat.sawResult=true;this.returnedAt=this.now();} // 늦게 본 사람에게도 결과를 볼 시간을 준다
      seat.send(this.result);this.againState();
    }
  }
  // 두 사람이 서로 보는 정보. 닉네임·스킨·헬멧은 입장할 때 검사한 값이다(o1-people.js).
  people(){return Object.fromEntries(this.seats.map(s=>[s.carId,s.person]));}
  sendPeople(){if(this.o1)this.broadcast({type:'people',cars:this.people()});}
  // 방 설정과 방장. leftMs = 방을 쓸 수 있는 남은 시간(제한이 없으면 null)
  settingsBody(){const left=this.leftMs();
    return {...this.settings,rev:this.rev,host:this.host?.carId??null,leftMs:Number.isFinite(left)?Math.max(0,Math.round(left)):null};}
  sendSettings(){if(this.o1)this.broadcast({type:'settings',...this.settingsBody()});}
  leftMs(){return this.ttlMs-(this.now()-this.created);}
  fits(settings=this.settings){return this.leftMs()>=neededMs(settings,this);}
  canRematch(){return this.leftMs()>=leastMs(this);} // 가장 짧은 경기도 못 끝내면 다시 경기를 받지 않는다
  // 방장이 나가거나 기권하면 남은 사람이 방장이다 (제안). 잠깐 끊긴 동안에는 바꾸지 않는다.
  rehost(){
    if(this.host&&!this.host.out&&this.seats.includes(this.host))return;
    this.host=this.seats.find(s=>!s.out)??null;this.sendSettings();
  }
  // 방장이 대기실에서 서킷·길이를 바꾼다. 바뀌면 두 사람의 준비와 '다 불러옴'을 모두 푼다.
  change(seat,{trackId,laps}){
    if(this.phase!=='LOBBY')return 'race-started';
    if(seat!==this.host)return 'not-host';
    const next={trackId,laps},fault=settingsFault(next);
    if(fault)return fault;
    if(trackId===this.settings.trackId&&laps===this.settings.laps)return;
    if(!this.fits(next))return 'time-short';
    this.settings=Object.freeze(next);this.rev++;this.lobbyAt=this.now();
    this.build();this.seatAll();this.sendSettings();
  }
  // 새로 만든 경기에 좌석을 다시 앉힌다.
  seatAll(ready=false){
    for(const s of this.seats){
      s.human=createHumanDriver(s.carId);setDriver(this.race,s.carId,s.send?s.human:this.ais.get(s.carId),{log:false});
      Object.assign(s,{ready,loaded:false,again:false,appliedSeq:-1,nextSeq:null,steer:0,queue:[],op:-1,forfeit:false,idle:0,blocked:0,blockedAt:null,auto:false,pressing:false,gas:false,sawResult:false,status:null,cue:0});
    }
  }
  // 30초 리타이어. 두 사람 중 연결된 채 자기 차를 직접 몰아 먼저 완주한 사람부터 센다(2026-12-25 사용자 결정).
  // 끊기거나 조작이 없어 AI가 몰던 차, 기권한 사람의 차가 들어온 것으로는 시작하지 않는다.
  watchFinish(){
    if(!this.o1||this.race.finishClock)return;
    const first=this.race.finishOrder.find(id=>this.race.byId[id].finishTick===this.race.tick&&this.seats.some(s=>s.carId===id&&s.send&&!s.auto&&!s.out));
    if(!first)return;
    startFinishClock(this.race,first);this.broadcast(this.clockMessage());
  }
  clockMessage(){return {type:'finishClock',...this.race.finishClock,tick:this.race.tick};}
  // 이 사람이 직접 몬 랩과 경기(human-laps.mjs). 다시 경기를 만들면 새로 시작한다. 결과 메시지에는 넣지 않는다.
  humanRecord(seat){return this.humanLaps.view(this.race,seat.carId);}
  finished(seat){return this.race.byId[seat.carId].finished;}
  // 조작이 없는 사람 안내. 스냅샷 형식은 그대로 두고 상태가 바뀔 때만 따로 보낸다.
  isBlocked(s){return s.blocked>=BLOCKED.ticks-BLOCKED.warnTicks;}
  idleState(s){return s.auto?'ai':s.idle>=IDLE.ticks-IDLE.warnTicks||this.isBlocked(s)?'warn':'off';}
  idleMessage(s){const state=this.idleState(s),stuck=this.isBlocked(s);
    return {type:'idle',carId:s.carId,state,...(stuck&&!s.auto?{why:'blocked'}:{}),
      ...(state==='warn'?{leftMs:Math.round((stuck?BLOCKED.ticks-s.blocked:IDLE.ticks-s.idle)*DT*1000)}:{})};}
  setIdle(s,idle,auto=s.auto,blocked=s.blocked){
    const before=this.idleState(s);s.idle=idle;s.auto=auto;s.blocked=blocked;
    if(this.idleState(s)!==before)this.broadcast(this.idleMessage(s));
  }
  handToAi(s){this.race.launchReaction.clear(s.carId);setDriver(this.race,s.carId,this.ais.get(s.carId),{log:false});}
  // 1분 동안 멈춰 있고 조작도 없으면 AI가 대신 몬다. 좌석과 기록은 그대로고 기권이 아니다.
  watchIdle(){
    if(!this.grid||this.race.tick<=this.goTick)return;
    for(const s of this.seats){
      if(!s.send||s.auto||this.finished(s))continue;
      if(s.gas){
        const {dist}=this.race.byId[s.carId].session,moved=s.blockedAt===null||Math.abs(dist-s.blockedAt)>=BLOCKED.meters;
        if(moved)s.blockedAt=dist;
        const blocked=moved?0:s.blocked+1,auto=blocked>=BLOCKED.ticks;
        if(auto)this.handToAi(s);
        this.setIdle(s,s.idle,auto,blocked);
        if(auto)continue;
      }
      if(s.pressing||speedOf(this.race.byId[s.carId].session.car)>=IDLE.speed)continue;
      const auto=s.idle+1>=IDLE.ticks;
      if(auto)this.handToAi(s);
      this.setIdle(s,s.idle+1,auto);
    }
  }
  detach(seat){
    seat.nextSeq=null;seat.queue.length=0;seat.steer=0;seat.send=null;seat.away=this.now();seat.ready=seat.loaded=seat.again=seat.pressing=seat.gas=false;seat.blockedAt=null;this.setIdle(seat,0,false,0);
    if(this.alone()){seat.hold=true;this.lobbyAt=seat.away;}
    if(!this.diagnostic)this.race.launchReaction.clear(seat.carId);
    setDriver(this.race,seat.carId,this.ais.get(seat.carId),{log:false});
    this.againState();this.pickPresence();
  }
  // 친구를 기다리는 방인가 (hold = 혼자 기다리다 나간 사람의 자리)
  alone(){return this.o1&&this.phase==='LOBBY'&&this.seats.length===1;}
  graceMs(seat){return this.o1&&this.phase==='LOBBY'?(seat.hold?LOBBY_WAIT_MS:LOBBY_GRACE_MS):RACE_GRACE_MS;}
  // 대기실을 오래 비워 두었는가. 나간 방장을 친구가 기다리는 동안은 그 자리의 시간(graceMs)이 정한다.
  lobbyIdle(now,limitMs){
    if(this.phase!=='LOBBY'||!this.alone()&&this.seats.some(s=>s.hold))return false;
    return now-this.lobbyAt>=(this.alone()?Math.max(limitMs,LOBBY_WAIT_MS):limitMs);
  }
  // 끊겼던 사람을 자기 차에 다시 앉힌다.
  sit(seat){
    if(this.phase==='LOBBY'&&seat.hold)this.lobbyAt=this.now();
    seat.away=null;seat.hold=false;seat.human.setInput(zero);
    if(!this.diagnostic)setDriver(this.race,seat.carId,seat.human,{log:false});
  }
  // 방에서 나가기. 대기실에서는 자리를 비우고, 8대 경기 중에는 바로 기권이다(이미 완주했으면 기권이 아니다). 1대1 경기 중에는 끊김과 같다.
  leave(seat,now=this.now()){
    if(this.phase==='LOBBY'){
      this.drop(seat,now);this.lobbyPresence();
    }else if(this.grid||this.phase==='FINISHED'){
      seat.forfeit=this.phase!=='FINISHED'&&!this.finished(seat);
      this.detach(seat);seat.out=true;this.againState();this.rehost();
      if(this.phase!=='FINISHED'&&this.seats.every(s=>s.out))this.abandon('all-left',now);
      else if(this.phase==='PICK'&&this.decided())this.commit(now); // 남은 사람이 이미 골랐으면 더 기다리지 않는다
    }
  }
  drop(seat,now){
    seat.send=null;setDriver(this.race,seat.carId,this.ais.get(seat.carId),{log:false});
    this.seats=this.seats.filter(s=>s!==seat);
    if(!this.seats.length)return this.abandon('all-left',now);
    if(this.alone()){this.lobbyAt=now;if(!this.seats[0].send)this.seats[0].hold=true;} // 다시 혼자 기다린다
    this.sendPeople();this.rehost();
  }
  // 결과 화면에서 두 사람이 모두 누르면 같은 방에서 새 경기를 만든다. 8대는 설정을 그대로 둔 채 대기실로 돌아간다.
  // 멈춰 고르는 동안에는 스냅샷이 흐르지 않으므로 끊김·돌아옴을 따로 알린다.
  pickPresence(){if(this.grid&&this.phase==='PICK')this.broadcast(this.snapshot());}
  againState(){
    if(this.o1&&this.phase==='FINISHED')this.broadcast({type:'again',
      seats:this.seats.map(s=>({carId:s.carId,connected:!!s.send,again:s.again,out:s.out}))});
  }
  again(seat,now){
    seat.again=true;
    if(this.seats.length<2||!this.seats.every(s=>s.again&&s.send))return this.againState();
    this.round++;this.runId=randomUUID();this.rev++;this.lobbyAt=now;this.build();this.seatAll(!this.grid);
    for(const s of this.seats)this.synchronize(s);
    if(!this.grid)this.start(now);
  }
  start(now){
    this.open(now);
  }
  reconnect(token,send){
    this.timers(this.now());
    const seat=this.seats.find(s=>s.token===token&&!s.send);
    if(!seat||seat.out||this.phase==='ABANDONED'||(this.phase!=='FINISHED'&&!(this.grid&&this.finished(seat))&&this.now()-seat.away>=this.graceMs(seat)))return null;
    seat.send=send;this.sit(seat);
    return seat;
  }
  abandon(reason='internal-room-error',now=this.now()){
    if(this.phase==='ABANDONED'||this.phase==='FINISHED')return;
    this.phase='ABANDONED';this.terminalAt=now;this.deadline=null;
    this.broadcast({type:'abandoned',reason});
  }
  lobbyPresence(except=null){
    // Lobbies have no physics tick to trigger a snapshot.
    if(!this.o1||this.phase!=='LOBBY')return;
    const snap=this.snapshot();for(const p of this.seats)if(p!==except)p.send?.(snap);
  }
  diagnosticStatus(){
    if(!this.diagnostic)return;
    // Never include candidate IDs, private choices, recovery tokens or device identifiers.
    this.broadcast({type:'diagnosticStatus',runId:this.runId,phase:this.phase,tick:this.race.tick,seq:this.seq,
      seats:this.seats.map(s=>({carId:s.carId,connected:!!s.send,ready:s.ready,
        selected:this.phase==='PICK'&&this.decisions.has(s.carId),network:s.network??null}))});
  }
  broadcast(msg){for(const s of this.seats)s.send?.(msg);}
  // Private, authoritative replacement for the recipient's whole selection view.
  // Read only the committed deck: no replayed pick, RNG draws, public 'applied'
  // event or second grant. After the deadline car.offer is already null.
  sendSelectionState(s){
    if(!s.send)return;
    const car=this.deck.cars[s.carId],active=this.phase==='PICK'&&car.offer;
    s.send({type:'selectionState',runId:this.runId,carId:s.carId,phase:this.phase,seq:this.seq,
      receiptOnly:!this.grid,owned:[...car.owned],rolls:car.remainingRerolls,
      committed:car.history.map(r=>{const i=this.laps.indexOf(r.lap);
        return {seq:i+1,stage:stageName(r.lap),lap:r.lap,card:r.cardId};}),
      active:active?{seq:this.seq,stage:stageName(this.laps[this.seq-1]),revision:active.revision,
        lockedCard:this.decisions.get(s.carId)??null}:null});
  }
  sendOffer(s){
    const car=this.deck.cars[s.carId],o=car.offer;
    this.sendSelectionState(s);
    const v=this.o1&&!this.decisions.has(s.carId)?emergencySelectionView(this.race,this.deck,s.carId):null;
    s.send?.({type:'stage',stage:stageName(this.laps[this.seq-1]),seq:this.seq,deadline:this.deadline,
      serverNow:this.now(),offers:[...o.candidates],tier:o.tier,rolls:car.remainingRerolls,
      ...(this.o1?{service:v?{part:v.part,before:v.before,after:v.after,cost:v.cost,canUse:v.canUse,reason:v.reason}:null}:{}),
      revision:o.revision,locked:this.decisions.has(s.carId),lockedCard:this.decisions.get(s.carId)??null,op:s.op,
      ...(this.grid?{view:this.selectionView(s.carId),rivalLocked:this.seats.some(p=>p!==s&&(p.out||this.decisions.has(p.carId)))}:{})});
  }
  // 싱글 선택 화면(race-selection.js snapshot)이 쓰는 것과 같은 모양. 본인에게만 보낸다.
  selectionView(carId){
    const view=trialSelectionView(this.deck,carId),rows=raceStandings(this.race),i=rows.findIndex(r=>r.id===carId);
    return {owned:view.owned,remainingRerolls:view.remainingRerolls,offer:{id:view.offer.id,tier:view.offer.tier,lap:view.offer.lap,revision:view.offer.revision,
      candidates:view.offer.candidates,rerollLocks:view.offer.rerollLocks},emergencyRepair:emergencySelectionView(this.race,this.deck,carId),
      position:rows[i].position,totalLaps:this.race.laps,gapMetres:i?Math.max(0,rows[i-1].progress-rows[i].progress):null,
      synergies:Object.fromEntries(view.offer.candidates.map(id=>[id,this.race.synergyTrial.preview(carId,id,futureTrialCandidatePools(this.deck,carId,id))]))};
  }
  context(carId){
    const ctx={track:this.circuit,preStart:this.seq===1&&this.race.tick===0};
    // 두 사람은 마지막 줄에 나란히 선다. 싱글의 8번 칸 플레이어처럼 둘 다 그리드 계약을 받을 수 있게
    // 각자 자기 차를 8번 칸으로 놓은 순서로 자격을 본다. 실제 자리는 commitGrid 가 함께 정한다 (제안).
    if(this.grid){ctx.initialOrder=ctx.order=[...this.order.filter(id=>id!==carId),carId];return ctx;}
    // L03 is eligible only with the canonical full-grid transaction.
    if(this.order.length===8){ctx.initialOrder=this.order;ctx.order=this.order;}
    return ctx;
  }
  open(now){
    this.phase='PICK';this.seq++;this.decisions.clear();this.deadline=now+this.pickMs;
    for(const s of this.seats){
      s.op=-1;s.nextSeq=null;s.queue.length=0;s.steer=0;s.pressing=s.gas=false;
      s.human.setInput(zero);
    }
    if(this.grid)openSharedStage(this.race,this.laps[this.seq-1]);
    let next=this.deck;
    for(const carId of this.grid?this.takers():this.order){
      const x=openTrialOffer(next,{raceId:this.runId,carId,lap:this.laps[this.seq-1],context:this.context(carId)});
      if(!x.ok)throw Error('offer: '+x.error);
      next=x.state;
    }
    this.deck=next;
    if(this.o1)this.broadcast(this.snapshot()); // exact last advancing tick, even when not divisible by three
    for(const s of this.seats)this.sendOffer(s);
  }
  // 기다릴 사람이 모두 골랐는가. 기권한 사람은 기다리지 않는다. 끊긴 사람은 마감까지 기다린다.
  // 카드를 받을 차. AI가 대신 몰아 이미 완주한 차는 빼고, 끊기거나 기권한 사람의 차도 달리는 동안은 받는다.
  takers(){return GRID_SEATS.filter(id=>!this.race.byId[id].finished);}
  decided(){return this.seats.every(s=>(this.grid&&s.out)||this.decisions.has(s.carId));}
  // 8대: 영수증이 모두 맞은 뒤에 실제로 장착한다. 순서는 AI → 그리드 계약 → 차 번호순이라 늘 같다.
  commitGrid(now){
    const lap=this.laps[this.seq-1],receipts={},takers=this.takers();let next=this.deck;
    for(const carId of takers){
      const {offer}=next.cars[carId],x=confirmTrialOffer(next,{raceId:this.runId,carId,lap,offerId:offer.id,
        cardId:this.decisions.get(carId)??offer.candidates[0],context:this.context(carId)});
      if(!x.ok)throw Error('receipt: '+x.error);
      next=x.state;receipts[carId]=x.receipt;
    }
    if(lap>1)settleSharedOpponentStage(this.race,raceStandings);
    // 둘 다 그리드 계약이면 먼저 확정한 사람이 3번 칸, 나중 사람이 4번 칸이다(사용자 결정 2026-12-25).
    // decisions 는 서버가 확정을 받은 순서 그대로다. 시간이 끝나 자동으로 고른 사람은 확정한 사람 뒤에 선다.
    const locked=[...this.decisions.keys()],turn=id=>locked.includes(id)?locked.indexOf(id):locked.length;
    const contracts=takers.filter(id=>receipts[id].cardId==='L03').sort((a,b)=>turn(a)-turn(b));
    // 둘 다 확정하지 않았으면 먼저 고른 사람이 없으므로 경기 시드의 따로 둔 난수로 정한다 (제안).
    if(contracts.length===2&&!contracts.some(id=>this.decisions.has(id))&&nextFloat(createRng(streamSeed(this.race.seed,'online-grid-contract')))<.5)contracts.reverse();
    if(contracts.length&&!grantSharedGridContracts(this.race,contracts,this.order,receipts))throw Error('grant: L03');
    for(const id of takers)if(!contracts.includes(id)&&!grantTrialAugment(this.race,id,receipts[id].cardId))throw Error('grant: '+receipts[id].cardId);
    this.deck=next;
    for(const id of takers){this.race.synergyTrial.receipt(receipts[id]);this.receipts.push(receipts[id]);}
    this.phase=this.seq===1?'RACING':'RESUME';this.deadline=this.seq===1?null:now+this.resumeMs;
    // 상대가 무엇을 장착했는지는 재개한 뒤에 알린다(showCards).
    for(const s of this.seats){
      s.send?.({type:'applied',seq:this.seq,stage:stageName(this.laps[this.seq-1]),tick:this.race.tick,phase:this.phase,deadline:this.deadline,serverNow:now,
        cards:takers.includes(s.carId)?[{carId:s.carId,card:receipts[s.carId].cardId}]:[]});
      this.sendSelectionState(s);
    }
    this.broadcast(this.snapshot()); // 그리드 계약으로 바뀐 자리와 새 수치
    for(const s of this.seats)this.sendStatus(s);
    if(this.phase==='RACING')this.showCards();
  }
  showCards(){
    this.shownCards=Object.fromEntries(this.seats.map(s=>[s.carId,[...this.deck.cars[s.carId].owned]]));
    this.broadcast({type:'loadouts',cars:this.shownCards});
  }
  // 내 차의 보유 카드·발동·진화·시너지. 싱글 화면이 읽는 것과 같은 값이고 바뀐 칸만 보낸다.
  sendStatus(s,edgeOnly=false){
    if(!s.send)return;
    const id=s.carId,view=augmentationView(this.race,id),feedback=augmentFeedbackView(this.race,id),synergy=synergyRaceView(this.race,id);
    const edge=JSON.stringify([view.cards.map(c=>[c.id,c.evolution?.evolvedTick]),view.finishedIds.length,synergy?.completed.map(x=>[x.id,x.stage,x.active]),
      feedback.states.map(x=>[x.active,x.ready,x.delta]),feedback.cursor]);
    if(edgeOnly&&edge===s.edge)return;
    s.edge=edge;
    const now={cards:view.cards,finishedIds:view.finishedIds,finishedEvolutions:view.finishedEvolutions,states:feedback.states,cursor:feedback.cursor,synergy};
    const d=diff(s.status,now),events=feedback.events.filter(e=>e.sequence>s.cue);
    s.cue=feedback.cursor;s.status=now;
    if(d!==undefined)s.send({type:'augments',tick:this.race.tick,d,...(events.length?{events}:{})});
  }
  commit(now){
    if(this.grid)return this.commitGrid(now);
    // Stage receipts publish as one batch only AFTER every row validates.
    let next=this.deck;
    const batch=[];
    for(const carId of this.order){
      const offer=next.cars[carId].offer;
      const x=confirmTrialOffer(next,{raceId:this.runId,carId,lap:this.laps[this.seq-1],offerId:offer.id,
        cardId:this.decisions.get(carId)??offer.candidates[0],context:this.context(carId)});
      if(!x.ok)throw Error('receipt: '+x.error);
      next=x.state;batch.push(x.receipt);
    }
    this.deck=next;this.receipts.push(...batch);
    this.phase=this.seq===1?'RACING':'RESUME';this.deadline=this.seq===1?null:now+this.resumeMs;
    this.broadcast({type:'applied',seq:this.seq,stage:stageName(this.laps[this.seq-1]),tick:this.race.tick,
      phase:this.phase,deadline:this.deadline,serverNow:now,receiptOnly:true,
      cards:batch.map(r=>({carId:r.carId,card:r.cardId}))});
    for(const s of this.seats)this.sendSelectionState(s);
  }
  timers(now){
    if(this.phase==='FINISHED'||this.phase==='ABANDONED')return;
    // A disconnect may outlast the 15 s takeover window during a 20 s pick.
    // Finish that same selection at its original deadline before invalidating the race.
    if(this.phase==='PICK'){
      if(now<this.deadline)return;
      this.commit(now);
    }
    const late=this.seats.filter(s=>s.away!==null&&!s.out&&now-s.away>=this.graceMs(s)&&
      !(this.grid&&this.finished(s))); // 8대 경기에서 완주한 사람은 언제 돌아와도 결과를 볼 수 있다
    if(late.length){
      if(this.o1&&this.phase==='LOBBY'){for(const s of late)this.drop(s,now);this.lobbyPresence();return;}
      if(!this.grid){this.abandon('disconnect-timeout',now);return;}
      for(const s of late)s.out=s.forfeit=true; // 기권. 차는 AI가 끝까지 달린다
      this.rehost();
      if(this.seats.every(s=>s.out)){this.abandon('all-left',now);return;}
    }
    if(this.phase==='RESUME'&&now>=this.deadline){this.phase='RACING';this.deadline=null;
      this.broadcast({type:'go',tick:this.race.tick});if(this.grid)this.showCards();}
  }
  handle(s,m){
    const now=this.now();this.timers(now);
    if(this.grid&&m.type==='settings')return this.change(s,m);
    // 화면이 지금 설정의 서킷을 다 불러왔다는 알림. 옛 설정의 알림은 버린다(잘못이 아니라 늦은 소식이다).
    if(this.grid&&m.type==='loaded'){
      if(this.phase==='LOBBY'&&m.rev===this.rev)s.loaded=true;
      return;
    }
    if(m.type==='ready'&&this.phase==='LOBBY'){
      if(this.grid){
        if(m.rev!==this.rev)return 'stale-settings';
        if(!s.loaded)return 'not-loaded';
        if(!this.fits())return 'time-short';
      }
      s.ready=true;
      if(this.seats.length===2&&this.seats.every(p=>p.ready&&p.send))this.start(now);
      return;
    }
    if(m.type==='again'&&this.o1){
      if(this.phase!=='FINISHED')return 'not-finished';
      return this.again(s,now);
    }
    if(m.type==='input'){
      if(this.diagnostic)return 'diagnostic-autodrive';
      if(this.o1&&m.stageSeq!==this.seq)return 'stale-stage';
      if(!['RACING','RESUME'].includes(this.phase)||!integer(m.seq)||m.seq<=s.inputSeq||
        !fraction(m.steer,-1)||!fraction(m.throttle,0)||!fraction(m.brake,0))return 'invalid-input';
      s.inputSeq=m.seq;
      s.gas=m.throttle>0;s.pressing=m.steer!==0||m.throttle!==0||m.brake!==0;
      if(s.auto&&!s.pressing){s.nextSeq=m.seq;return;} // 손을 뗀 신호로는 AI에게서 돌려받지 않는다
      if(s.auto){setDriver(this.race,s.carId,s.human,{log:false});s.blocked=0;s.blockedAt=null;}
      this.setIdle(s,0,false);
      const next={seq:m.seq,steer:m.steer,throttle:m.throttle,brake:m.brake};
      // 짧은 조향 탭의 누름과 뗌이 같은 계산 전에 함께 도착하면, 누름을 한 번 계산한 뒤 뗌을 쓴다.
      // 페달만 바뀌었거나 이미 계산한 조향이면 예전처럼 최신 값 하나만 남긴다.
      if(this.o1&&this.phase==='RACING'&&s.nextSeq!==null){
        const last=s.queue.at(-1);
        if(last?last.steer!==next.steer:s.steer!==0&&s.steer!==next.steer){
          if(s.queue.length<MAX_QUEUED_INPUTS)s.queue.push(next);else s.queue[s.queue.length-1]=next;
          return;
        }
        if(last){s.queue[s.queue.length-1]=next;return;}
      }
      this.applyInput(s,next);
      return;
    }
    const service=this.o1&&m.type==='service';
    if(!service&&!['pick','reroll'].includes(m.type))return 'unknown-command';
    if(this.phase!=='PICK'||this.seq!==m.seq)return 'stale-stage';
    if(!service&&(!Number.isInteger(m.slot)||m.slot<0||m.slot>2))return 'invalid-slot';
    if(this.decisions.has(s.carId))return 'choice-locked';
    const car=this.deck.cars[s.carId],o=car.offer;
    if((m.revision??0)!==o.revision)return 'stale-offer';
    if(service){
      if(m.revision!==o.revision)return 'stale-offer';
      if(!integer(m.op)||m.op<=s.op)return 'stale-operation';
      const x=transactEmergency(this.race,this.deck,{raceId:this.runId,carId:s.carId,lap:o.lap,offerId:o.id});
      if(!x.ok)return x.error;
      this.deck=x.state;s.op=m.op;this.sendOffer(s);this.broadcast(this.snapshot());return;
    }
    if(m.type==='reroll'){
      if(!integer(m.op)||m.op<=s.op)return 'stale-operation';
      const x=rerollTrialOffer(this.deck,{raceId:this.runId,carId:s.carId,lap:this.laps[this.seq-1],
        offerId:o.id,index:m.slot,expectedCardId:o.candidates[m.slot]});
      if(!x.ok)return x.error;
      this.deck=x.state;s.op=m.op;this.sendOffer(s);return;
    }
    this.decisions.set(s.carId,o.candidates[m.slot]);
    this.broadcast({type:'selected',seq:this.seq,participantId:s.id,...(this.grid?{carId:s.carId}:{})});
    if(this.grid&&!s.auto)this.setIdle(s,0);
    if(this.decided())this.commit(now);
    else this.sendSelectionState(s);
  }
  applyInput(s,v){
    if(this.o1){s.nextSeq=v.seq;s.steer=v.steer;}
    s.human.setInput({steer:v.steer,throttle:v.throttle,brake:v.brake});
    if(this.race.launchReaction.active)this.race.launchReaction.input(s.carId,this.race.tick+1,v.throttle,v.brake);
  }
  snapshot(){
    if(this.finalSnapshot)return this.finalSnapshot;
    const rows=raceStandings(this.race);
    return {type:'snapshot',tick:this.race.tick,phase:this.phase,seq:this.seq,lights:lightsAt(this.race).lit,
      go:lightsAt(this.race).phase==='go',serverNow:rounded(this.now()),deadline:this.deadline,
      ...(this.o1?{seats:this.seats.map(s=>({carId:s.carId,connected:!!s.send,ready:s.ready,...(this.grid?{out:s.forfeit,loaded:s.loaded}:{})}))}:{}),
      cars:rows.map(r=>{const e=this.race.byId[r.id],c=e.session.car;
        return {id:r.id,x:rounded(c.x),y:rounded(c.y),heading:rounded(c.heading),speed:rounded(speedOf(c)),
          lap:r.lap,rank:r.position,done:r.finished,...(this.o1?this.motionRow(e):{})};})};
  }
  motionRow(e){
    const s=e.session,c=s.car,seat=this.seats.find(p=>p.carId===e.id);
    const launch=this.race.launchReaction.view(e.id);
    // 1대1: 파손으로 달라진 수치만. 8대: 증강·진화·시너지·파손을 모두 넣은 앞으로 0.4초의 수치표(예측용, 본인 차만).
    const params={};let plan=null;
    if(this.grid){if(seat&&!e.finished&&this.race.tick>=this.goTick)plan=drivePlan(this.race,e.id);}
    else{const effective=damagedParams(this.race,e.id,s.params);for(const k of Object.keys(DEFAULT_CAR))if(effective[k]!==DEFAULT_CAR[k])params[k]=effective[k];}
    return {vx:rounded(c.vx),vy:rounded(c.vy),steer:rounded(c.steer),yaw:rounded(c.yaw),
      reverseHold:rounded(c.reverseHold),surface:s.surface,idx:s.index,ack:seat?.appliedSeq??-1,
      input:{steer:s.held.steer,throttle:s.held.throttle,brake:s.held.brake},
      launched:launch.tick!==null,awaitRelease:launch.awaitRelease,recoveries:s.recoveries,
      contacts:e.contact.count,spinning:e.spin.active,...this.contactWire.row(this.race,e.id),...(Object.keys(params).length?{params}:{}),...(plan?{plan}:{})};
  }
  step(now=this.now()){
    const before=this.phase;this.timers(now);
    // Transitions on wall time never spend stopped wall time on physics.
    if(before!=='RACING'||this.phase!=='RACING')return;
    const prior=this.o1?[...this.race.contact.pairs.values()]:null;
    this.humanLaps.before(this.race,new Map(this.seats.map(s=>[s.carId,s.human])));
    stepRace(this.race);this.counters.steps++;
    this.humanLaps.after(this.race);
    if(this.o1)this.contactWire.afterStep(this.race,prior);
    this.watchFinish();
    this.watchIdle();
    // Acknowledgment is advanced only after the authority has actually stepped
    // under this seat's control. Input submission cannot imply simulated time.
    if(this.o1)for(const s of this.seats)if(s.send&&s.nextSeq!==null){
      s.appliedSeq=s.nextSeq;s.nextSeq=null;
      if(s.queue.length)this.applyInput(s,s.queue.shift());
    }
    // 두 사람 중 앞선 사람이 다음 선택 랩에 들어가면 모두 멈춘다. 8대에서 기권한 사람의 차는 기준이 아니다.
    if(this.seq<this.laps.length&&this.seats.some(s=>!(this.grid&&s.out)&&this.race.byId[s.carId].session.lap>=this.laps[this.seq]-1)){this.open(now);if(this.grid)return;}
    if(this.grid&&this.race.tick%3===0)for(const s of this.seats)this.sendStatus(s,this.race.tick%STATUS_TICKS!==0);
    if(this.race.finishOrder.length===this.order.length&&this.race.cars.every(c=>c.finished)||retireLate(this.race)){
      this.phase='FINISHED';this.terminalAt=now;
      const full=getRaceResult(this.race);
      const entries=full?.entries??raceStandings(this.race).map(r=>({carId:r.id,rank:r.position,finishTime:r.finishTime,
        ...(this.o1?{elapsedTime:r.finished?Math.max(0,r.finishTime-this.goTick*DT):null,bestLap:this.race.byId[r.id].session.bestLap,...(r.finished?{}:{retired:true,laps:r.lap})}:{})}));
      this.result={type:'result',resultId:this.runId+':1',entries,pointsTotal:full?.pointsTotal??null,tick:this.race.tick,
        // 결과 화면이 싱글과 같은 표를 그리는 데 쓰는 두 사람의 랩 기록과 출발 칸
        ...(this.o1?{people:this.people(),lapTimes:Object.fromEntries(this.seats.map(s=>[s.carId,[...this.race.byId[s.carId].session.lapTimes]])),
          slots:Object.fromEntries(this.seats.map(s=>[s.carId,this.race.byId[s.carId].slot]))}:{}),
        ...(this.grid?{forfeits:this.seats.filter(s=>s.forfeit).map(s=>s.carId),builds:Object.fromEntries(this.order.map(id=>[id,
          {evolutions:augmentationView(this.race,id).finishedEvolutions,combos:synergyRaceView(this.race,id)?.completed??[]}]))}:{})};
      // The finish can fall between scheduled 20 Hz frames. Freeze the exact
      // final frame for reconnects and send it before the result, even on a
      // scheduled tick. Return so the periodic path cannot send it twice.
      this.finalSnapshot=this.snapshot();
      this.counters.snapshots++;
      this.broadcast(this.finalSnapshot);
      this.counters.results++;for(const s of this.seats)s.sawResult=!!s.send;this.broadcast(this.result);this.againState();
      return;
    }
    if(this.race.tick%3===0){this.counters.snapshots++;this.broadcast(this.snapshot());}
  }
}
