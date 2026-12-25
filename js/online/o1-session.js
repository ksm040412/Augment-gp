// Opt-in O1 browser transport. No persistent credentials and no game or career imports.
import {timing} from './o1-diagnostics.js';
import {isRoomCode} from './o1-code.js';
import {WIRE_VERSION,createSnapshotDecoder} from './o1-wire.js';
const PROBE_MS=1500,SILENCE_MS=9000,SCHEDULER_GAP_MS=4500;
const local=name=>['localhost','127.0.0.1','[::1]'].includes(name);
export function validatedSocketURL(value,page){
  const source=new URL(page), u=new URL(value);
  const localPage=source.protocol==='http:'&&local(source.hostname);
  if(!(u.protocol==='wss:'||(localPage&&u.protocol==='ws:'&&local(u.hostname)))||
    u.pathname!=='/'||u.username||u.password||u.search||u.hash)throw Error('endpoint');
  return u.href;
}
export const openSocket=url=>new WebSocket(url);
export function createO1Session({onMessage=()=>{},onConnection=()=>{},onClock=()=>{},socketFactory=openSocket,
  entry=null,page=location.href,now=()=>performance.now()}={}){
  let ws=null,seat=null,person=null,key='',url='',role=null,cars=2,decode=null,run=null,phase='OFFLINE',stageSeq=null,lastSeq=0;
  let timer,deadline,pings=new Map(),id=0,samples=[],drops=0,ready=false,connected=false;
  let inBytes=0,outBytes=0,telemetry=null,clock=[],peakQueuedSendBytes=0,rev=0; // rev = 서버가 알려 준 방 설정 번호
  let entering=null,lostAt=null,lastProbeAt=null,watchFrom=null,schedulerGaps=0,lastDisconnect=null,lobbyLost=false,back=null;
  const enc=new TextEncoder();
  function notify(status,reason){onConnection({status,reason,canResume:!!seat,role,connected})}
  function send(msg){
    if(!ws||ws.readyState!==1)return false;
    peakQueuedSendBytes=Math.max(peakQueuedSendBytes,ws.bufferedAmount||0);
    if(ws.bufferedAmount>32768){disconnect('backpressure');return false}
    const body=JSON.stringify(msg);try{ws.send(body);if(msg.type!=='authorize'&&msg.type!=='resume')outBytes+=enc.encode(body).length;return true}
    catch{disconnect('send-failed');return false}
  }
  function cleanup(){
    const old=ws;ws=null;entering=null;clearTimeout(deadline);clearInterval(timer);timer=null;pings.clear();connected=false;ready=false;
    lastProbeAt=watchFrom=null;
    if(old&&old.readyState<2)try{old.close(1000,'client suspended')}catch{}
  }
  // 방장은 서버가 정한다. 방장이 나가면 남은 사람에게 넘어온다.
  function room(m){if(Number.isInteger(m.rev))rev=m.rev;if(m.host!==undefined)role=m.host===seat.carId?'host':'guest';}
  function forget(){cleanup();clock=[];seat=null;role=null;run=null;phase='OFFLINE';stageSeq=null;lastSeq=0;key='';url='';lostAt=null}
  // 끊긴 채로 대기실을 나간다. 잠깐 돌아가 나간다고 알려야 기다리던 방이 10분 남지 않고 바로 닫힌다. 실패하면 서버가 시간이 지나 닫는다.
  function farewell(){
    const at=url,{code,token}=seat;
    const say=target=>{
      const link=socketFactory(target),stop=setTimeout(()=>{try{link.close();}catch{}},8000);
      link.onopen=()=>link.send(JSON.stringify({type:'resume',mode:'o1',wire:WIRE_VERSION,code,token}));
      link.onclose=()=>clearTimeout(stop);
      link.onmessage=ev=>{if(typeof ev.data!=='string')return;const m=JSON.parse(ev.data);
        if(m.type==='welcome')link.send(JSON.stringify({type:'leave'}));else if(m.type==='error')link.close();};
    };
    if(entry&&!key)entry({endpoint:at,action:'resume',code}).then(r=>{if(r?.path==='/online/room/'+code)say(new URL(r.path,at).href);}).catch(()=>{});
  }
  function disconnect(reason='disconnected'){
    if(!ws&&!entering)return;const activeSeat=!!seat&&connected;
    const was=phase;cleanup();phase='OFFLINE';stageSeq=null;if(activeSeat){drops++;lobbyLost=was==='LOBBY';lastDisconnect=reason;lostAt=now();}
    if(!seat){key='';url=''}notify('offline',reason);
  }
  function ping(){
    if(!connected)return;
    const at=now();
    if(lastProbeAt!==null&&at-lastProbeAt>SCHEDULER_GAP_MS){
      // A WebGL/main-thread pause can queue both timer and socket callbacks.
      // Restart the app-level probe; this is not evidence the wire went dead.
      schedulerGaps++;pings.clear();watchFrom=at;
    }else if(watchFrom!==null&&at-watchFrom>=SILENCE_MS){
      disconnect('heartbeat');return;
    }
    lastProbeAt=at;
    for(const [id,sent] of pings)if(at-sent>=SILENCE_MS)pings.delete(id);
    if(pings.size>=6)pings.delete(pings.keys().next().value);
    pings.set(++id,at);send({type:'ping',id});
  }
  // 방이 서버에서 사라졌다. 이어서 달릴 수 없으므로 자리를 버리고 알린다(경기 중간 복구 없음).
  function gone(reason){forget();notify('ended',reason);}
  function refused(mode,reason){
    cleanup();phase='OFFLINE';
    if(mode==='resume'&&['server-restarted','room-ended','invalid-room','forfeited','wire-version'].includes(reason)){
      // 끊긴 지 1분 안에 방 자체가 없어졌으면 서버가 다시 시작된 것이다(정상 종료한 방은 1분 동안 남는다).
      return gone(reason==='invalid-room'?(lostAt!==null&&now()-lostAt<60000?'server-restarted':'room-ended'):reason);
    }
    if(!seat){key='';url=''}notify('offline',reason);
  }
  // entry가 있으면 HTTPS로 방 주소를 먼저 받고 그 방에 바로 연결한다. 키는 본문으로만 보낸다.
  function dial(mode,code){
    if(ws||entering)throw Error('busy');
    if(!entry){attach(url,mode,code);return;}
    const mark=entering={};notify('connecting',mode);
    Promise.resolve().then(()=>entry({endpoint:url,action:mode,code:mode==='resume'?seat.code:code||null,access:key})).then(r=>{
      if(entering!==mark)return;entering=null;
      if(!isRoomCode(r?.code)||r.path!=='/online/room/'+r.code)return refused(mode,'no-server');
      try{attach(new URL(r.path,url).href,mode,r.code);}catch{refused(mode,'blocked');}
    },e=>{if(entering===mark){entering=null;refused(mode,e?.reason??'blocked');}});
  }
  function attach(target,mode,code){
    clock=[];
    const link=socketFactory(target);ws=link;
    decode=null;link.binaryType='arraybuffer';
    const participate=()=>send(mode==='resume'?{type:'resume',mode:'o1',wire:WIRE_VERSION,code:seat.code,token:seat.token}:
      mode==='create'?{type:'create',mode:'o1',wire:WIRE_VERSION,aiCount:cars-2,...(person?{profile:person}:{})}:{type:'join',mode:'o1',wire:WIRE_VERSION,code,...(back?{seat:back}:{}),...(person?{profile:person}:{})});
    deadline=setTimeout(()=>{if(ws===link)disconnect('timeout')},90000);
    link.onopen=()=>{if(ws===link){if(key)send({type:'authorize',token:key});else participate()}};
    link.onerror=()=>{if(ws===link)notify('connecting','socket-error')};
    link.onclose=e=>{if(ws===link)disconnect(e.code===1013?'server-backpressure':'closed')};
    link.onmessage=ev=>{
      if(ws!==link)return;
      let m;
      if(ev.data instanceof ArrayBuffer){
        // 스냅샷만 이진 형식이다. 읽을 수 없으면 엉뚱한 자리를 그리지 않고 이유를 알린다.
        m=decode?.(ev.data);inBytes+=ev.data.byteLength;
        if(!m){forget();notify('offline','wire-version');return}
      }else{
        if(typeof ev.data!=='string'||ev.data.length>131072)return;
        try{m=JSON.parse(ev.data)}catch{return}if(!m||typeof m.type!=='string')return;
        if(m.type!=='welcome')inBytes+=enc.encode(ev.data).length;
      }
      if(m.type==='authorized'){participate();return}
      if(m.type==='error'){
        if(!connected&&entry){refused(mode,m.reason);return}
        if(!connected){const why=m.reason;cleanup();if(!seat){key='';url=''}notify('offline',why)}
        else{if(phase==='LOBBY')ready=false;onMessage(m,now());} // 거절된 준비는 다시 누를 수 있어야 한다
        return;
      }
      if(m.type==='welcome'){
        const newRace=seat!==null&&Number.isInteger(m.race)&&m.race>(seat.race??0); // 같은 방의 다시 경기
        if(m.mode!=='o1'||![0,6].includes(m.aiCount)||!/^car-[0-7]$/.test(m.carId)||
            (mode==='resume'&&((seat.runId!==m.runId&&!newRace)||seat.carId!==m.carId))){
          forget();notify('offline','not-o1');return
        }
        if(m.wire!==WIRE_VERSION){forget();notify('offline','wire-version');return}
        decode=createSnapshotDecoder();
        clearTimeout(deadline);connected=true;lostAt=null;watchFrom=now();seat={code:m.code,token:m.token,runId:m.runId,carId:m.carId,race:m.race??0};stageSeq=null;ready=false;room(m);
        run=m.runId;lastSeq=Math.max(lastSeq,m.inputSeq??-1);phase=m.phase;
        // Never give the credential to a renderer, exported diagnostics, URL or durable storage.
        const {token,participantId,...publicWelcome}=m;
        notify('connected',mode);onMessage({...publicWelcome,resumed:mode==='resume'&&!newRace},now());
        if(newRace&&timer)return;
        ping();clearInterval(timer);timer=setInterval(ping,PROBE_MS);return;
      }
      if(!connected)return;
      watchFrom=now(); // valid inbound state/telemetry also proves liveness
      if(m.type==='pong'){
        if(!pings.has(m.id))return;
        const sent=pings.get(m.id),received=now();pings.delete(m.id);
        const rtt=received-sent;if(!Number.isFinite(m.serverNow)||rtt<0||rtt>SILENCE_MS||received-lastProbeAt>SCHEDULER_GAP_MS)return;
        samples.push(rtt);if(samples.length>60)samples.shift();
        clock.push({rtt,offset:m.serverNow-(sent+received)/2});if(clock.length>16)clock.shift();
        onClock(sent,received,m.serverNow);return;
      }
      if(m.type==='telemetry')telemetry=m;
      if(m.type==='settings'){if(m.rev!==rev)ready=false;room(m);} // 설정이 바뀌면 서버가 준비를 풀었다
      if(['stage','snapshot','applied','selectionState'].includes(m.type)&&Number.isInteger(m.seq))stageSeq=m.seq;
      if(m.type==='stage')phase='PICK';
      if(m.type==='go')phase='RACING';
      if(['snapshot','applied','selectionState'].includes(m.type))phase=m.phase;
      if(m.type==='result')phase='FINISHED';
      if(m.type==='abandoned'||m.type==='expired'){
        const msg={...m};forget();notify('ended',m.type==='expired'&&typeof m.reason==='string'?m.reason:m.type);onMessage(msg,now());return
      }
      onMessage(m,now());
    };
    notify('connecting',mode);
  }
  return {
    // profile: 상대에게 보일 닉네임·스킨·헬멧 세 칸뿐이다. 서버가 다시 검사한다.
    open({mode,endpoint,access='',code='',size=2,profile=null,was=null}){
      if(ws||entering||seat||!['create','join'].includes(mode))throw Error('busy');
      const clean=validatedSocketURL(endpoint,page);if(access&&new URL(clean).protocol!=='wss:')throw Error('insecure-key');
      if(mode==='join'&&!isRoomCode(code))throw Error('invalid-room');
      url=clean;key=access;person=profile&&{nickname:profile.nickname,livery:profile.livery,helmet:profile.helmet};cars=size;back=was;role=mode==='create'?'host':'guest';stageSeq=null;lastSeq=0;samples=[];inBytes=outBytes=drops=schedulerGaps=peakQueuedSendBytes=0;lastDisconnect=null;telemetry=null;
      try{dial(mode,code)}catch(e){forget();throw e}
    },
    resume(){if(!ws&&!entering&&seat)dial('resume')},
    ready(){if(!connected||phase!=='LOBBY'||ready)return false;ready=send({type:'ready',rev});return ready},
    // 지금 설정의 서킷을 다 불러왔다 / 방장의 설정 변경 (받아들일지는 서버가 정한다)
    loaded(){return connected&&phase==='LOBBY'&&send({type:'loaded',rev})},
    change({trackId,laps}){return connected&&phase==='LOBBY'&&role==='host'&&send({type:'settings',trackId,laps})},
    again(){return connected&&phase==='FINISHED'&&send({type:'again'})},
    pick(m){return connected&&phase==='PICK'&&send(m)},
    input(value){if(!connected||stageSeq===null||!['RACING','RESUME'].includes(phase))return null;
      const seq=lastSeq+1;if(!send({type:'input',seq,stageSeq,steer:value.steer,throttle:value.throttle,brake:value.brake}))return null;
      lastSeq=seq;return seq;
    },
    // Convert the server's monotonic deadline using the least-delayed recent ping.
    // Before the first reply show the stated remaining interval; the server always closes the stage.
    localDeadline(stamp,serverNow,at=now()){
      const ref=clock.reduce((best,v)=>!best||v.rtt<best.rtt?v:best,null);
      return ref?stamp-ref.offset:at+Math.max(0,stamp-serverNow);
    },
    // 끊긴 뒤 지난 시간(ms). 연결 중이면 null.
    lostFor:()=>lostAt===null?null:now()-lostAt,
    disconnect,forget(){if(connected)send({type:'leave'});else if(seat&&lobbyLost)farewell();forget();notify('ended','left')},
    state(){return {connected,role,phase,runId:run,carId:seat?.carId??null,canResume:!!seat,ready,lastSeq}},
    metrics(){const rttSummary=timing(samples);
      return {drops,schedulerGaps,lastDisconnect,inBytes,outBytes,peakQueuedSendBytes,samples:samples.length,rtt:samples.at(-1)??null,
        mean:rttSummary.mean,p95:rttSummary.p95,rttSummary,telemetry};},
  };
}
