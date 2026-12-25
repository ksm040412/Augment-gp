// Local O0 only. No browser storage or single-player career/season imports.
// Canonical selection receipts are synchronized; online effect installation is O2,
// not simulated by altering the recipient's lap or bypassing an acquisition guard.
import { randomBytes, randomUUID } from 'node:crypto';
import tracks from '../../data/tracks.json' with { type: 'json' }; // Node와 Cloudflare 묶음이 같은 파일을 쓴다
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
import { AG07_LEGACY_LEGENDARY } from '../../js/ui/ag07-race-options.js'; // 시험판은 v0.2.81 규칙에 고정
import { createTrialSelection, openTrialOffer, confirmTrialOffer, rerollTrialOffer } from '../../js/sim/augment-selection.js';
import { enableDamage, damageTrialOptions, damagedParams } from '../../js/sim/damage.js';
import { enableDamageRecovery } from '../../js/sim/damage-recovery.js';
import { emergencySelectionView, transactEmergency } from '../../js/sim/repair-trade.js';
import { registerRepairBudget } from '../../js/sim/repair-budget.js';
import { O1ContactWire } from './o1-contact-wire.mjs';
import { getRaceResult } from '../../js/sim/race-results.js';
import { streamSeed } from '../../js/sim/rng.js';
import { WIRE_VERSION } from '../../js/online/o1-wire.js';

const circuit = buildTrack(tracks.tracks['harbor-ring']);
const stages = ['START_PICK','LAP_3_PICK','LAP_5_PICK','LAP_7_PICK'];
const laps = [1,3,5,7], zero = Object.freeze({steer:0,throttle:0,brake:0});
const MAX_QUEUED_INPUTS=3;
// M1 8대 경기: 팀이 있는 car-2~car-7은 AI고 앞에서 출발한다. 두 사람은 싱글의 플레이어처럼 마지막 줄에 나란히 선다 (제안).
// 마지막 칸은 늘 car-0이다(race.js 규칙).
const GRID_RIVALS=Object.freeze(['car-2','car-3','car-4','car-5','car-6','car-7','car-1']),GRID_SEATS=Object.freeze(['car-0','car-1']);
// 끊긴 사람을 기다리는 시간. 대기실은 방 코드를 다른 앱으로 보내고 올 수 있게 길다 (제안).
export const RACE_GRACE_MS=15_000, LOBBY_GRACE_MS=120_000;
// 8대 경기에서 출발하지 않거나 멈춘 채 조작이 없는 사람 (모두 제안). 출발 신호 뒤 주행 계산 수로 센다.
// 새 조작이 오거나 무엇이든 누르고 있으면 0부터 다시 센다. 다른 차에 밀려 움직이는 동안은 멈춰 둔다(지우지 않는다).
export const IDLE=Object.freeze({ticks:60*60,warnTicks:10*60,speed:1});
const integer = v=>Number.isSafeInteger(v)&&v>=0;
const fraction = (v,min)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=1;
const rounded = value=>Math.round(value*1000)/1000;

export class O0Room {
  constructor(code,{seed=1,aiCount=0,diagnostic=false,mode=null,pickMs=20000,resumeMs=3000,now=()=>performance.now()}={}){
    if (![0,6].includes(aiCount)) throw new RangeError('ai-count');
    if(mode!==null&&(mode!=='o1'||diagnostic))throw new RangeError('invalid-drive-mode');
    this.o1=mode==='o1';this.grid=this.o1&&aiCount===6; // grid = M1: 2명 + AI 6대, 증강 선택 없음
    this.diagnostic=diagnostic===true; this.code=code; this.now=now; this.created=now();
    this.pickMs=pickMs; this.resumeMs=resumeMs; this.seed=seed; this.aiCount=aiCount; this.round=0;
    this.seats=[]; this.build();
  }
  // 경기 하나를 새로 만든다. 같은 방의 다시 경기도 이 함수로 시작한다. 좌석과 토큰은 그대로다.
  build(){
    const {aiCount}=this,seed=this.round===0?this.seed:streamSeed(this.seed,'online-rematch:'+this.round);
    this.runId=randomUUID(); this.phase='LOBBY'; this.seq=0;
    this.contactWire=this.o1?new O1ContactWire():null;
    this.deadline=null; this.result=null; this.returnedAt=0; this.finalSnapshot=null; this.terminalAt=null;
    this.decisions=new Map(); this.receipts=[]; this.counters={snapshots:0,steps:0,results:0};
    const launch=ag07LaunchPlan(new URLSearchParams({launchSeed:String(seed)}),null);
    const race=this.race=createRace(circuit,{seed,lights:launch.lights,...(this.grid?{order:GRID_RIVALS}:{})});
    this.goTick=launch.goTick;
    // The official factory builds an 8-car grid. O0 pares it to exactly two
    // occupied front grid poses BEFORE any tick and rebuilds indexed pair state.
    if(aiCount===0){
      race.cars=race.cars.slice(0,2);
      race.byId=Object.fromEntries(race.cars.map(c=>[c.id,c]));
      race.overtakes=createOvertakeState(2);race.contact=createContactState(race);
    }
    this.order=race.cars.map(c=>c.id);
    const styles=raceStyles(),paces=racePaces({round:1,difficulty:'normal'});
    if(this.grid)paces['car-0']=paces['car-1']; // 끊긴 두 사람을 대신하는 AI의 속도를 같게 한다
    this.ais=new Map();
    for(const c of race.cars){
      const ai=createAiDriver(c.id,circuit,{pace:paces[c.id]??1,style:styles[c.id]??null});
      this.ais.set(c.id,ai); setDriver(race,c.id,ai,{log:false});
    }
    race.launchReaction=createStartReaction(race.cars,launch.goTick,seed,'normal',styles);
    enableDamage(race,damageTrialOptions('guard'));
    enableDamageRecovery(race,{mode:'both',trackLength:circuit.length,balance:{autoAmount:5}});
    this.deck=createTrialSelection({raceId:this.runId,seed:raceCardSeed(seed,1,seed),
      carIds:this.order,catalog30:true,legendaryTrial:'candidate',
      legendaryOverrides:AG07_LEGACY_LEGENDARY});
    if(this.o1)for(const id of this.order)registerRepairBudget(race,id,()=>this.deck.cars[id]);
  }
  add(send){
    if(this.phase!=='LOBBY'||this.seats.length===2)return null;
    const carId=(this.grid?GRID_SEATS:this.order.slice(0,2)).find(id=>!this.seats.some(s=>s.carId===id)), human=createHumanDriver(carId);
    // The disposable probe has no steering UI. Its two participants own choices,
    // not driving input; use the same stock driver before and after reconnect.
    if(!this.diagnostic)setDriver(this.race,carId,human,{log:false});
    const seat={id:randomUUID(),token:randomBytes(32).toString('base64url'),carId,human,
      send,ready:false,inputSeq:-1,appliedSeq:-1,nextSeq:null,steer:0,queue:[],op:-1,away:null,out:false,forfeit:false,idle:0,auto:false,pressing:false,sawResult:false,again:false};
    this.seats.push(seat);return seat;
  }
  synchronize(seat){
    seat.send({type:'welcome',code:this.code,token:seat.token,participantId:seat.id,carId:seat.carId,
      ...(this.o1?{mode:'o1',trackId:'harbor-ring',wire:WIRE_VERSION,race:this.round}:{}),
      ...(this.diagnostic?{diagnostic:true,host:seat===this.seats[0]}:{}),
      runId:this.runId,inputSeq:seat.inputSeq,phase:this.phase,aiCount:this.order.length-2});
    seat.send(this.snapshot());
    if(this.o1)seat.send(this.contactWire.privateHistory(this.race,seat.carId));
    if(this.phase==='PICK')this.sendOffer(seat);
    else this.sendSelectionState(seat);
    for(const s of this.seats)if(this.idleState(s)!=='off')seat.send(this.idleMessage(s));
    if(this.result){
      if(!seat.sawResult){seat.sawResult=true;this.returnedAt=this.now();} // 늦게 본 사람에게도 결과를 볼 시간을 준다
      seat.send(this.result);this.againState();
    }
  }
  finished(seat){return this.race.byId[seat.carId].finished;}
  // 조작이 없는 사람 안내. 스냅샷 형식은 그대로 두고 상태가 바뀔 때만 따로 보낸다.
  idleState(s){return s.auto?'ai':s.idle>=IDLE.ticks-IDLE.warnTicks?'warn':'off';}
  idleMessage(s){const state=this.idleState(s);
    return {type:'idle',carId:s.carId,state,...(state==='warn'?{leftMs:Math.round((IDLE.ticks-s.idle)*DT*1000)}:{})};}
  setIdle(s,idle,auto=s.auto){
    const before=this.idleState(s);s.idle=idle;s.auto=auto;
    if(this.idleState(s)!==before)this.broadcast(this.idleMessage(s));
  }
  // 1분 동안 멈춰 있고 조작도 없으면 AI가 대신 몬다. 좌석과 기록은 그대로고 기권이 아니다.
  watchIdle(){
    if(!this.grid||this.race.tick<=this.goTick)return;
    for(const s of this.seats){
      if(!s.send||s.auto||this.finished(s)||s.pressing||speedOf(this.race.byId[s.carId].session.car)>=IDLE.speed)continue;
      const auto=s.idle+1>=IDLE.ticks;
      if(auto){this.race.launchReaction.clear(s.carId);setDriver(this.race,s.carId,this.ais.get(s.carId),{log:false});}
      this.setIdle(s,s.idle+1,auto);
    }
  }
  detach(seat){
    seat.nextSeq=null;seat.queue.length=0;seat.steer=0;seat.send=null;seat.away=this.now();seat.ready=seat.again=seat.pressing=false;this.setIdle(seat,0,false);
    if(!this.diagnostic)this.race.launchReaction.clear(seat.carId);
    setDriver(this.race,seat.carId,this.ais.get(seat.carId),{log:false});
    this.againState();
  }
  graceMs(){return this.o1&&this.phase==='LOBBY'?LOBBY_GRACE_MS:RACE_GRACE_MS;}
  // 방에서 나가기. 대기실에서는 자리를 비우고, 8대 경기 중에는 바로 기권이다(이미 완주했으면 기권이 아니다). 1대1 경기 중에는 끊김과 같다.
  leave(seat,now=this.now()){
    if(this.phase==='LOBBY'){
      this.drop(seat,now);this.lobbyPresence();
    }else if(this.grid||this.phase==='FINISHED'){
      seat.forfeit=this.phase!=='FINISHED'&&!this.finished(seat);
      this.detach(seat);seat.out=true;this.againState();
      if(this.phase!=='FINISHED'&&this.seats.every(s=>s.out))this.abandon('all-left',now);
    }
  }
  drop(seat,now){
    seat.send=null;setDriver(this.race,seat.carId,this.ais.get(seat.carId),{log:false});
    this.seats=this.seats.filter(s=>s!==seat);
    if(!this.seats.length)this.abandon('all-left',now);
  }
  // 결과 화면에서 두 사람이 모두 누르면 같은 방에서 새 경기를 만든다.
  againState(){
    if(this.o1&&this.phase==='FINISHED')this.broadcast({type:'again',
      seats:this.seats.map(s=>({carId:s.carId,connected:!!s.send,again:s.again,out:s.out}))});
  }
  again(seat,now){
    seat.again=true;
    if(this.seats.length<2||!this.seats.every(s=>s.again&&s.send))return this.againState();
    this.round++;this.build();
    for(const s of this.seats){
      s.human=createHumanDriver(s.carId);setDriver(this.race,s.carId,s.human,{log:false});
      Object.assign(s,{ready:true,again:false,appliedSeq:-1,nextSeq:null,steer:0,queue:[],op:-1,forfeit:false,idle:0,auto:false,pressing:false,sawResult:false});
    }
    for(const s of this.seats)this.synchronize(s);
    this.start(now);
  }
  start(now){
    if(!this.grid)return this.open(now);
    this.phase='RACING';this.seq=1; // 증강 선택 없이 바로 출발 신호로 간다
    this.broadcast(this.snapshot());
  }
  reconnect(token,send){
    this.timers(this.now());
    const seat=this.seats.find(s=>s.token===token&&!s.send);
    if(!seat||seat.out||this.phase==='ABANDONED'||(this.phase!=='FINISHED'&&!(this.grid&&this.finished(seat))&&this.now()-seat.away>=this.graceMs()))return null;
    seat.away=null;seat.send=send;seat.human.setInput(zero);
    if(!this.diagnostic)setDriver(this.race,seat.carId,seat.human,{log:false});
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
    if(!s.send||this.grid)return;
    const car=this.deck.cars[s.carId],active=this.phase==='PICK'&&car.offer;
    s.send({type:'selectionState',runId:this.runId,carId:s.carId,phase:this.phase,seq:this.seq,
      receiptOnly:true,owned:[...car.owned],rolls:car.remainingRerolls,
      committed:car.history.map(r=>{const i=laps.indexOf(r.lap);
        return {seq:i+1,stage:stages[i],lap:r.lap,card:r.cardId};}),
      active:active?{seq:this.seq,stage:stages[this.seq-1],revision:active.revision,
        lockedCard:this.decisions.get(s.carId)??null}:null});
  }
  sendOffer(s){
    const car=this.deck.cars[s.carId],o=car.offer;
    this.sendSelectionState(s);
    const v=this.o1&&!this.decisions.has(s.carId)?emergencySelectionView(this.race,this.deck,s.carId):null;
    s.send?.({type:'stage',stage:stages[this.seq-1],seq:this.seq,deadline:this.deadline,
      serverNow:this.now(),offers:[...o.candidates],tier:o.tier,rolls:car.remainingRerolls,
      ...(this.o1?{service:v?{part:v.part,before:v.before,after:v.after,cost:v.cost,canUse:v.canUse,reason:v.reason}:null}:{}),
      revision:o.revision,locked:this.decisions.has(s.carId),lockedCard:this.decisions.get(s.carId)??null,op:s.op});
  }
  context(){
    const ctx={track:circuit,preStart:this.seq===1&&this.race.tick===0};
    // L03 is eligible only with the canonical full-grid transaction.
    if(this.order.length===8){ctx.initialOrder=this.order;ctx.order=this.order;}
    return ctx;
  }
  open(now){
    this.phase='PICK';this.seq++;this.decisions.clear();this.deadline=now+this.pickMs;
    for(const s of this.seats){
      s.op=-1;s.nextSeq=null;s.queue.length=0;s.steer=0;
      s.human.setInput(zero);
    }
    let next=this.deck;
    for(const carId of this.order){
      const x=openTrialOffer(next,{raceId:this.runId,carId,lap:laps[this.seq-1],context:this.context()});
      if(!x.ok)throw Error('offer: '+x.error);
      next=x.state;
    }
    this.deck=next;
    if(this.o1)this.broadcast(this.snapshot()); // exact last advancing tick, even when not divisible by three
    for(const s of this.seats)this.sendOffer(s);
  }
  commit(now){
    // Stage receipts publish as one batch only AFTER every row validates.
    let next=this.deck;
    const batch=[];
    for(const carId of this.order){
      const offer=next.cars[carId].offer;
      const x=confirmTrialOffer(next,{raceId:this.runId,carId,lap:laps[this.seq-1],offerId:offer.id,
        cardId:this.decisions.get(carId)??offer.candidates[0],context:this.context()});
      if(!x.ok)throw Error('receipt: '+x.error);
      next=x.state;batch.push(x.receipt);
    }
    this.deck=next;this.receipts.push(...batch);
    this.phase=this.seq===1?'RACING':'RESUME';this.deadline=this.seq===1?null:now+this.resumeMs;
    this.broadcast({type:'applied',seq:this.seq,stage:stages[this.seq-1],tick:this.race.tick,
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
    const late=this.seats.filter(s=>s.away!==null&&!s.out&&now-s.away>=this.graceMs()&&
      !(this.grid&&this.finished(s))); // 8대 경기에서 완주한 사람은 언제 돌아와도 결과를 볼 수 있다
    if(late.length){
      if(this.o1&&this.phase==='LOBBY'){for(const s of late)this.drop(s,now);this.lobbyPresence();return;}
      if(!this.grid){this.abandon('disconnect-timeout',now);return;}
      for(const s of late)s.out=s.forfeit=true; // 기권. 차는 AI가 끝까지 달린다
      if(this.seats.every(s=>s.out)){this.abandon('all-left',now);return;}
    }
    if(this.phase==='RESUME'&&now>=this.deadline){this.phase='RACING';this.deadline=null;
      this.broadcast({type:'go',tick:this.race.tick});}
  }
  handle(s,m){
    const now=this.now();this.timers(now);
    if(m.type==='ready'&&this.phase==='LOBBY'){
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
      s.pressing=m.steer!==0||m.throttle!==0||m.brake!==0;
      if(s.auto&&!s.pressing){s.nextSeq=m.seq;return;} // 손을 뗀 신호로는 AI에게서 돌려받지 않는다
      if(s.auto)setDriver(this.race,s.carId,s.human,{log:false});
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
      const x=rerollTrialOffer(this.deck,{raceId:this.runId,carId:s.carId,lap:laps[this.seq-1],
        offerId:o.id,index:m.slot,expectedCardId:o.candidates[m.slot]});
      if(!x.ok)return x.error;
      this.deck=x.state;s.op=m.op;this.sendOffer(s);return;
    }
    this.decisions.set(s.carId,o.candidates[m.slot]);
    this.broadcast({type:'selected',seq:this.seq,participantId:s.id});
    if(this.seats.every(p=>this.decisions.has(p.carId)))this.commit(now);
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
      ...(this.o1?{seats:this.seats.map(s=>({carId:s.carId,connected:!!s.send,ready:s.ready,...(this.grid?{out:s.forfeit}:{})}))}:{}),
      cars:rows.map(r=>{const e=this.race.byId[r.id],c=e.session.car;
        return {id:r.id,x:rounded(c.x),y:rounded(c.y),heading:rounded(c.heading),speed:rounded(speedOf(c)),
          lap:r.lap,rank:r.position,done:r.finished,...(this.o1?this.motionRow(e):{})};})};
  }
  motionRow(e){
    const s=e.session,c=s.car,seat=this.seats.find(p=>p.carId===e.id);
    const launch=this.race.launchReaction.view(e.id);
    // Receipts do not install card effects yet. Include only actual differences
    // from the shared vehicle params, including the official damage factors.
    const effective=damagedParams(this.race,e.id,s.params),params={};
    for(const k of Object.keys(DEFAULT_CAR))if(effective[k]!==DEFAULT_CAR[k])params[k]=effective[k];
    return {vx:rounded(c.vx),vy:rounded(c.vy),steer:rounded(c.steer),yaw:rounded(c.yaw),
      reverseHold:rounded(c.reverseHold),surface:s.surface,idx:s.index,ack:seat?.appliedSeq??-1,
      input:{steer:s.held.steer,throttle:s.held.throttle,brake:s.held.brake},
      launched:launch.tick!==null,awaitRelease:launch.awaitRelease,recoveries:s.recoveries,
      contacts:e.contact.count,spinning:e.spin.active,...this.contactWire.row(this.race,e.id),...(Object.keys(params).length?{params}:{})};
  }
  step(now=this.now()){
    const before=this.phase;this.timers(now);
    // Transitions on wall time never spend stopped wall time on physics.
    if(before!=='RACING'||this.phase!=='RACING')return;
    const prior=this.o1?[...this.race.contact.pairs.values()]:null;
    stepRace(this.race);this.counters.steps++;
    if(this.o1)this.contactWire.afterStep(this.race,prior);
    this.watchIdle();
    // Acknowledgment is advanced only after the authority has actually stepped
    // under this seat's control. Input submission cannot imply simulated time.
    if(this.o1)for(const s of this.seats)if(s.send&&s.nextSeq!==null){
      s.appliedSeq=s.nextSeq;s.nextSeq=null;
      if(s.queue.length)this.applyInput(s,s.queue.shift());
    }
    if(!this.grid&&this.seq<4&&this.seats.some(s=>this.race.byId[s.carId].session.lap>=laps[this.seq]-1))this.open(now);
    if(this.race.finishOrder.length===this.order.length&&this.race.cars.every(c=>c.finished)){
      this.phase='FINISHED';this.terminalAt=now;
      const full=getRaceResult(this.race);
      const entries=full?.entries??raceStandings(this.race).map(r=>({carId:r.id,rank:r.position,finishTime:r.finishTime,
        ...(this.o1?{elapsedTime:Math.max(0,r.finishTime-this.goTick*DT),bestLap:this.race.byId[r.id].session.bestLap}:{})}));
      this.result={type:'result',resultId:this.runId+':1',entries,pointsTotal:full?.pointsTotal??null,tick:this.race.tick,
        ...(this.grid?{forfeits:this.seats.filter(s=>s.forfeit).map(s=>s.carId)}:{})};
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
