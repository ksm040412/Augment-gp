// 방 연결 처리 한 벌. Node 서버(server.mjs)와 Cloudflare Durable Object가 같은 코드를 쓴다.
// 소켓 종류를 모른다. 바깥에서 link = {isOpen, buffered, send, close, terminate, ping?}만 넘긴다.
// 경기 규칙은 room.mjs와 js/sim에만 있다.
import { randomBytes } from 'node:crypto';
import { O0Room } from './room.mjs';
import { createRaceTelemetry } from './telemetry.mjs';
import { CODE_CHARS, CODE_LENGTH, isRoomCode } from '../../js/online/o1-code.js';
import { cleanPerson } from '../../js/online/o1-people.js';
import { WIRE_VERSION, createSnapshotEncoder } from '../../js/online/o1-wire.js';

export const DT=1000/60, MAX_MESSAGE_BYTES=2048, MAX_MESSAGES_PER_SECOND=200, MAX_BUFFERED_BYTES=65536;
const TRAFFIC_EXCLUDED=new Set(['telemetry','welcome','authorized','diagnosticStatus','diagnosticEnded']);
const ACTIVE_PHASES=new Set(['PICK','RESUME','RACING']);
const isActive=r=>r.terminalAt===null;
// 완주하고 끊긴 사람이 결과를 보러 돌아올 때까지 끝난 방을 남겨 두는 시간 (제안)
const RESULT_WAIT_MS=3*60_000;
const REMATCH_MS=10*60_000; // 방 사용 시간이 이보다 적게 남으면 1대1의 다시 경기를 받지 않는다. 8대는 서킷·길이로 따진다 (제안)
// 암호용 난수로 뽑는다. 240 이상은 버려서 30글자가 고르게 나온다.
export function roomCode(){
  let code='';while(code.length<CODE_LENGTH)for(const b of randomBytes(16))if(b<240&&code.length<CODE_LENGTH)code+=CODE_CHARS[b%CODE_CHARS.length];
  return code;
}

export function createRoomHost({now,seed=1,aiCount=0,pickMs=20000,resumeMs=3000,verifyAccess=()=>true,
  authRequired=false,serveDrive=true,driveOnly=false,maxRooms=4,singleActive=false,ttlMs=30*60_000,
  keepFinishedMs=60_000,reserveMs=20_000,maxCatchupTicks=5,
  // 아래 네 값은 네이티브 ping이 없는 Cloudflare에서만 켠다. 0이면 끈다.
  silenceMs=0,lobbyMs=0,joinMs=0,purgeEmpty=false,
  wireOnly=false, // true면 이진 형식을 말하는 화면만 받는다. 로컬 검사 도구는 JSON 스냅샷을 그대로 쓴다

  onRoom=()=>{},onRoomClosed=()=>{}}){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![0,6].includes(aiCount)||
     !Number.isFinite(pickMs)||pickMs<=0||!Number.isFinite(resumeMs)||resumeMs<0)throw Error('invalid operator options');
  const rooms=new Map(),telemetry=new WeakMap(),links=new WeakMap(),clocks=new WeakMap(),reserved=new Map(),peers=new Set();
  const health={ticks:0,droppedMs:0,messages:0,maxBatch:0};
  function observe(room,at=now()){
    const t=telemetry.get(room);
    t?.observe(room.phase,room.counters.steps,room.counters.snapshots,at);
    return t;
  }
  const track=room=>telemetry.set(room,createRaceTelemetry({runId:room.runId,now,includeCloseReason:room.o1}));
  function expireReservations(t){for(const [code,until] of reserved)if(t>=until){reserved.delete(code);onRoomClosed(code,'not-used');}}
  function full(){return rooms.size+reserved.size>=maxRooms||(singleActive&&(reserved.size>0||[...rooms.values()].some(isActive)));}
  // 방 코드를 먼저 받고 그 방 주소로 바로 연결하는 입장 절차. 20초 안에 오지 않으면 비운다.
  function reserve(code=null){
    const t=now();expireReservations(t);
    if(full())return null;
    let c=code;if(c===null)do{c=roomCode();}while(rooms.has(c)||reserved.has(c));
    if(!isRoomCode(c)||rooms.has(c)||reserved.has(c))return null;
    reserved.set(c,t+reserveMs);return c;
  }
  const has=code=>rooms.has(code)||reserved.has(code);
  function remove(room,reason){
    if(rooms.get(room.code)!==room)return;
    rooms.delete(room.code);onRoomClosed(room.code,reason);
  }

  // bound: 이 연결이 들어온 방 코드. null이면 예전 방식(첫 메시지로 방을 고름)이다.
  function connect(link,{bound=null}={}){
    let room,seat,encode=null,wired=false,closeCause=null,alive=true,ended=false,authorized=!authRequired;
    let windowAt=now(),messages=0,lastIn=windowAt;const opened=windowAt;
    const authLimit=authRequired?setTimeout(()=>{if(!authorized)link.close(1008,'authorization required');},12_000):null;
    authLimit?.unref?.();
    const send=msg=>{
      if(!link.isOpen())return;
      if(link.buffered()>MAX_BUFFERED_BYTES){closeCause='backpressure';link.close(1013,'slow client');return;}
      // welcome 뒤의 첫 스냅샷은 늘 전체를 담는다(접속·재접속·다시 경기).
      if(msg.type==='welcome')encode=wired?createSnapshotEncoder(msg.carId):null;
      const body=encode&&msg.type==='snapshot'?encode(msg):JSON.stringify(msg);
      link.send(body);
      if(room&&seat&&!TRAFFIC_EXCLUDED.has(msg.type))telemetry.get(room)?.traffic('out',Buffer.byteLength(body));
    };
    links.set(send,link);
    const reject=reason=>send({type:'error',reason});
    const heartbeat=link.ping?setInterval(()=>{
      // No protocol traffic just to keep a free host awake in an idle lobby.
      if(!room||!seat||!ACTIVE_PHASES.has(room.phase)){alive=true;return;}
      if(!alive){closeCause='native-heartbeat';link.terminate();return;}
      alive=false;link.ping();
    },5000):null;
    heartbeat?.unref?.();
    const peer={
      check(t){
        if(ended)return;
        if(!seat){if(joinMs&&t-opened>=joinMs)link.close(1008,'join timeout');return;}
        if(silenceMs&&t-lastIn>=silenceMs){closeCause='silence';link.terminate();}
      },
      room:()=>seat?room:null,
      shut(code,reason){if(link.isOpen())link.close(code,reason);},
    };
    peers.add(peer);
    function onMessage(data,binary){
      if(binary)return link.close(1003,'JSON only');
      const bytes=typeof data==='string'?Buffer.byteLength(data):data.length;
      if(bytes>MAX_MESSAGE_BYTES)return link.close(1009,'message too large');
      const t=now();lastIn=t;health.messages++;if(t-windowAt>=1000){windowAt=t;messages=0;}
      if(++messages>MAX_MESSAGES_PER_SECOND)return link.close(1008,'rate limit');
      let m;try{m=JSON.parse(data);}catch{return reject('invalid-json');}
      if(!m||Array.isArray(m)||typeof m!=='object')return reject('invalid-message');
      if(m.type==='authorize'){
        if(!verifyAccess(m.token)){
          reject('invalid-access');return link.close(1008,'access denied');
        }
        authorized=true;clearTimeout(authLimit);return send({type:'authorized'});
      }
      if(!authorized){reject('authorization-required');return link.close(1008,'authorization required');}
      // A message already queued on an ended socket cannot touch a new run.
      if(seat&&rooms.get(room.code)!==room)return;
      if(room&&seat&&!['telemetry','endDiagnostic','diagnosticNetwork'].includes(m.type))telemetry.get(room)?.traffic('in',bytes);
      if(m.type==='telemetry'){
        if(!seat)return reject('not-joined');
        return send(observe(room,t).sample(t));
      }
      if(m.type==='ping'){
        if(!(Number.isSafeInteger(m.id)||(typeof m.id==='string'&&m.id.length<=64)))return reject('invalid-id');
        return send({type:'pong',id:m.id,serverNow:t});
      }
      if(m.type==='endDiagnostic'){
        if(!seat||!room.diagnostic||seat!==room.seats[0]||m.runId!==room.runId)return reject('cannot-end-diagnostic');
        // Revoke lookup BEFORE ack: a new create is accepted as soon as the host sees the ack.
        remove(room,'finished');
        room.phase='DIAGNOSTIC_ENDED';room.deadline=null;room.terminalAt=t;
        room.broadcast({type:'diagnosticEnded',runId:room.runId});
        for(const participant of room.seats){
          const peerLink=links.get(participant.send);
          participant.send=null; // orderly close is not an unexpected disconnect
          if(peerLink?.isOpen())peerLink.close(1000,'diagnostic complete');
        }
        telemetry.delete(room);
        return;
      }
      if(m.type==='diagnosticNetwork'){
        if(!seat||!room.diagnostic)return reject('not-diagnostic');
        // Device-reported RTT only; whitelist numeric fields and never route arbitrary client payloads.
        const n=m.network;
        const ms=v=>Number.isFinite(v)&&v>=0&&v<=600000;
        if(!n||!Number.isSafeInteger(n.samples)||n.samples<1||n.samples>1e7||
          !Number.isSafeInteger(n.disconnects)||n.disconnects<0||n.disconnects>1e7||
          !['mean','median','p95','max'].every(key=>ms(n[key]))||!(ms(n.jitter)||(n.samples===1&&n.jitter===null)))
          return reject('invalid-diagnostic-network');
        seat.network={samples:n.samples,mean:n.mean,median:n.median,p95:n.p95,max:n.max,jitter:n.jitter,disconnects:n.disconnects};
        // Coalesce replies into the periodic diagnosticStatus broadcast instead of echoing each ping.
        return;
      }
      if(!seat){
        if(m.mode==='o1'&&['create','join','resume'].includes(m.type)){
          if(m.wire===undefined?wireOnly:m.wire!==WIRE_VERSION)return reject('wire-version');
          wired=m.wire===WIRE_VERSION;
        }
        if(m.type==='create'){
          expireReservations(t);
          if(bound!==null&&!reserved.has(bound))return reject('invalid-room');
          if(bound===null&&full())return reject('room-limit');
          if(m.diagnostic!==undefined&&typeof m.diagnostic!=='boolean')return reject('invalid-diagnostic');
          const mode=m.mode??null;
          if(mode==='o1'&&!serveDrive)return reject('drive-disabled');
          if(mode!==null&&mode!=='o1')return reject('invalid-drive-mode');
          if(driveOnly&&mode!=='o1')return reject('invalid-drive-mode');
          if(mode==='o1'&&m.diagnostic===true)return reject('invalid-drive-mode');
          const count=m.aiCount??(mode==='o1'?0:aiCount);
          if(![0,6].includes(count))return reject('ai-count');
          let code=bound;if(code===null)do{code=roomCode();}while(has(code));
          room=new O0Room(code,{seed,mode,aiCount:count,diagnostic:m.diagnostic===true,pickMs,resumeMs,ttlMs,now});
          reserved.delete(code);
          track(room);
          observe(room,t);
          rooms.set(code,room);seat=room.add(send,cleanPerson(m.profile));onRoom(room);
        }else if(m.type==='join'||m.type==='resume'){
          if(!isRoomCode(m.code)||(bound!==null&&m.code!==bound))return reject('invalid-room');
          const target=rooms.get(m.code);if(!target)return reject('invalid-room');
          // A diagnostic UI must not consume the second seat of a real test race on a pasted wrong code.
          if(m.diagnostic===true&&!target.diagnostic)return reject('not-diagnostic');
          if((m.mode??null)!==(target.o1?'o1':null))return reject('wrong-room-mode');
          room=target;
          if(m.type==='resume'&&typeof m.token!=='string')return reject('invalid-seat');
          seat=m.type==='join'?room.add(send,cleanPerson(m.profile),typeof m.seat==='string'?m.seat:null):room.reconnect(m.token,send);
          if(!seat){const old=target.seats.find(s=>s.token===m.token);room=null;
            if(m.type==='join')return reject(['FINISHED','ABANDONED'].includes(target.phase)?'room-ended':'room-full');
            return reject(old?.forfeit?'forfeited':old?.out?'room-ended':'invalid-seat');}
        }else return reject('not-joined');
        room.synchronize(seat);room.diagnosticStatus();room.lobbyPresence(seat);
        send(observe(room,t).sample(t));
      }else{
        observe(room,t);
        if(m.type==='leave'&&room.o1){
          telemetry.get(room)?.disconnect(t,'peer-closed');room.leave(seat,t);return link.close(1000,'left');
        }
        if(m.type==='again'&&(room.grid?!room.canRematch():ttlMs-(t-room.created)<REMATCH_MS))return reject('time-short');
        const run=room.runId,failure=room.handle(seat,m);if(room.runId!==run)track(room);
        observe(room,t);if(failure)reject(failure);
        else if(['ready','pick','settings','loaded'].includes(m.type)){room.diagnosticStatus();room.lobbyPresence();}
      }
    }
    return {
      // A malformed internal transaction must not crash unrelated rooms or authorize points.
      message(data,binary=false){try{onMessage(data,binary);}catch{room?.abandon();reject('room-unavailable');}},
      pong(){alive=true;},
      error(){closeCause??='socket-error';link.terminate();},
      closed(code){
        if(ended)return;ended=true;peers.delete(peer);
        clearTimeout(authLimit);clearInterval(heartbeat);
        if(seat&&seat.send===send){telemetry.get(room)?.disconnect(now(),closeCause??(code===1006?'transport-lost':'peer-closed'));room.detach(seat);room.diagnosticStatus();room.lobbyPresence();}
      },
    };
  }

  function finish(room,reason,message){
    for(const s of room.seats)s.send?.(message);
    if(room.phase!=='FINISHED')room.phase='ABANDONED';
    room.terminalAt??=now();
    for(const p of [...peers])if(p.room()===room)p.shut(1000,'room closed');
    remove(room,reason);
  }
  function poll(){
    const t=now();expireReservations(t);
    for(const p of [...peers])p.check(t);
    for(const r of [...rooms.values()]){
      if(t-r.created>=ttlMs){finish(r,'time-limit',{type:'expired',reason:'time-limit'});continue;}
      if(lobbyMs&&r.lobbyIdle(t,lobbyMs)){finish(r,'lobby-idle',{type:'expired',reason:'lobby-idle'});continue;}
      if(r.terminalAt!==null){
        const empty=r.seats.every(s=>!s.send);
        const waiting=r.grid&&r.phase==='FINISHED'&&r.seats.some(s=>!s.send&&!s.out&&!s.sawResult);
        const keepUntil=Math.max(r.terminalAt,r.grid?r.returnedAt:0)+keepFinishedMs;
        if(t>(waiting?Math.max(keepUntil,r.terminalAt+RESULT_WAIT_MS):keepUntil)||(purgeEmpty&&r.phase==='ABANDONED'&&empty)){
          finish(r,r.phase==='FINISHED'?'finished':'abandoned',{type:'expired',reason:r.phase==='FINISHED'?'finished':'abandoned'});continue;
        }
      }
      const c=clocks.get(r)??{last:t,debt:0,lastTelemetry:t};clocks.set(r,c);
      try{if(r.phase==='RACING'){
        // Clamp overload: do not manufacture catch-up ticks across a long process stall.
        const due=c.debt+Math.max(0,t-c.last);
        c.debt=Math.min(due,maxCatchupTicks*DT);health.droppedMs+=due-c.debt;telemetry.get(r)?.drop(due-c.debt);
        let batch=0;
        while(c.debt+1e-8>=DT&&r.phase==='RACING'){c.debt-=DT;r.step(t);observe(r,t);batch++;}
        health.ticks+=batch;health.maxBatch=Math.max(health.maxBatch,batch);
      }else{c.debt=0;r.timers(t);}}catch{r.abandon('internal-room-error',t);}
      const metrics=observe(r,t);
      if(t-c.lastTelemetry>=1000){
        c.lastTelemetry=t;
        if(r.seats.some(s=>s.send)){r.broadcast(metrics.sample(t));r.diagnosticStatus();}
      }
      c.last=t;
    }
  }
  // 다음 poll까지 쉬어도 되는 시간. 주행 중이 아니면 드물게 깨어난다.
  function nextDelay(){
    let wait=1000;const t=now();
    for(const r of rooms.values()){
      if(r.phase==='RACING'){const c=clocks.get(r);wait=Math.min(wait,c?Math.max(1,DT-c.debt-(t-c.last)):1);}
      else if(r.deadline!==null)wait=Math.min(wait,Math.max(1,r.deadline-t));
    }
    return wait;
  }
  return {rooms,health,has,reserve,connect,poll,nextDelay,isIdle:()=>!rooms.size&&!reserved.size&&!peers.size,
    peers:()=>peers.size,shutdown(code,reason){for(const p of [...peers])p.shut(code,reason);}};
}
