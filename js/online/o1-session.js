// Opt-in O1 browser transport. No persistent credentials and no game or career imports.
const local=name=>['localhost','127.0.0.1','[::1]'].includes(name);
export function validatedSocketURL(value,page){
  const source=new URL(page), u=new URL(value);
  const localPage=source.protocol==='http:'&&local(source.hostname);
  if(!(u.protocol==='wss:'||(localPage&&u.protocol==='ws:'&&local(u.hostname)))||
    u.pathname!=='/'||u.username||u.password||u.search||u.hash)throw Error('endpoint');
  return u.href;
}
export function suggestedSocketURL(page){
  const u=new URL(page);
  if(u.protocol!=='https:'&&!(u.protocol==='http:'&&local(u.hostname)))return '';
  u.protocol=u.protocol==='https:'?'wss:':'ws:';u.pathname='/';u.search='';u.hash='';return u.href;
}
export function createO1Session({onMessage=()=>{},onConnection=()=>{},onClock=()=>{},socketFactory=url=>new WebSocket(url),
  page=location.href,now=()=>performance.now()}={}){
  let ws=null,seat=null,key='',url='',role=null,run=null,phase='OFFLINE',stageSeq=null,lastSeq=0;
  let timer,deadline,pings=new Map(),id=0,samples=[],drops=0,ready=false,connected=false;
  let inBytes=0,outBytes=0,telemetry=null,clock=[];
  const enc=new TextEncoder();
  function notify(status,reason){onConnection({status,reason,canResume:!!seat,role,connected})}
  function send(msg){
    if(!ws||ws.readyState!==1)return false;
    if(ws.bufferedAmount>32768){disconnect('backpressure');return false}
    const body=JSON.stringify(msg);try{ws.send(body);if(msg.type!=='authorize'&&msg.type!=='resume')outBytes+=enc.encode(body).length;return true}
    catch{disconnect('send-failed');return false}
  }
  function cleanup(){
    const old=ws;ws=null;clearTimeout(deadline);clearInterval(timer);pings.clear();connected=false;ready=false;
    if(old&&old.readyState<2)try{old.close(1000,'client suspended')}catch{}
  }
  function forget(){cleanup();clock=[];seat=null;role=null;run=null;phase='OFFLINE';stageSeq=null;lastSeq=0;key='';url=''}
  function disconnect(reason='disconnected'){
    if(!ws)return;const activeSeat=!!seat&&connected;
    cleanup();phase='OFFLINE';stageSeq=null;if(activeSeat)drops++;
    if(!seat){key='';url=''}notify('offline',reason);
  }
  function ping(){
    if(!connected)return;
    if(pings.size&&now()-pings.values().next().value>=9000){disconnect('heartbeat');return;}
    pings.set(++id,now());send({type:'ping',id});
  }
  function dial(mode,code){
    if(ws)throw Error('busy');
    clock=[];
    const link=socketFactory(url);ws=link;
    const participate=()=>send(mode==='resume'?{type:'resume',mode:'o1',code:seat.code,token:seat.token}:
      mode==='create'?{type:'create',mode:'o1',aiCount:0}:{type:'join',mode:'o1',code});
    deadline=setTimeout(()=>{if(ws===link)disconnect('timeout')},90000);
    link.onopen=()=>{if(ws===link){if(key)send({type:'authorize',token:key});else participate()}};
    link.onerror=()=>{if(ws===link)notify('connecting','socket-error')};
    link.onclose=()=>{if(ws===link)disconnect('closed')};
    link.onmessage=ev=>{
      if(ws!==link||typeof ev.data!=='string'||ev.data.length>131072)return;
      let m;try{m=JSON.parse(ev.data)}catch{return}if(!m||typeof m.type!=='string')return;
      if(m.type!=='welcome')inBytes+=enc.encode(ev.data).length;
      if(m.type==='authorized'){participate();return}
      if(m.type==='error'){
        if(!connected){const why=m.reason;cleanup();if(!seat){key='';url=''}notify('offline',why)}
        else onMessage(m,now());
        return;
      }
      if(m.type==='welcome'){
        if(m.mode!=='o1'||m.aiCount!==0||!/^car-[0-7]$/.test(m.carId)||
            (mode==='resume'&&(seat.runId!==m.runId||seat.carId!==m.carId))){
          forget();notify('offline','not-o1');return
        }
        clearTimeout(deadline);connected=true;seat={code:m.code,token:m.token,runId:m.runId,carId:m.carId};
        run=m.runId;lastSeq=Math.max(lastSeq,m.inputSeq??-1);phase=m.phase;
        // Never give the credential to a renderer, exported diagnostics, URL or durable storage.
        const {token,participantId,...publicWelcome}=m;
        notify('connected',mode);onMessage({...publicWelcome,resumed:mode==='resume'},now());
        ping();clearInterval(timer);timer=setInterval(ping,1500);return;
      }
      if(!connected)return;
      if(m.type==='pong'){
        if(!pings.has(m.id))return;
        const sent=pings.get(m.id),received=now();pings.delete(m.id);
        const rtt=received-sent;if(!Number.isFinite(m.serverNow)||rtt<0||rtt>9000)return;
        samples.push(rtt);if(samples.length>60)samples.shift();
        clock.push({rtt,offset:m.serverNow-(sent+received)/2});if(clock.length>16)clock.shift();
        onClock(sent,received,m.serverNow);return;
      }
      if(m.type==='telemetry')telemetry=m;
      if(['stage','snapshot','applied','selectionState'].includes(m.type)&&Number.isInteger(m.seq))stageSeq=m.seq;
      if(m.type==='stage')phase='PICK';
      if(m.type==='go')phase='RACING';
      if(['snapshot','applied','selectionState'].includes(m.type))phase=m.phase;
      if(m.type==='result')phase='FINISHED';
      if(m.type==='abandoned'||m.type==='expired'){
        const msg={...m};forget();notify('ended',msg.type);onMessage(msg,now());return
      }
      onMessage(m,now());
    };
    notify('connecting',mode);
  }
  return {
    open({mode,endpoint,access='',code=''}){
      if(ws||seat||!['create','join'].includes(mode))throw Error('busy');
      const clean=validatedSocketURL(endpoint,page);if(access&&new URL(clean).protocol!=='wss:')throw Error('insecure-key');
      if(mode==='join'&&!/^[0-9A-F]{8}$/.test(code))throw Error('invalid-room');
      url=clean;key=access;role=mode==='create'?'host':'guest';stageSeq=null;lastSeq=0;samples=[];inBytes=outBytes=drops=0;telemetry=null;
      try{dial(mode,code)}catch(e){forget();throw e}
    },
    resume(){if(!ws&&seat)dial('resume')},
    ready(){if(!connected||phase!=='LOBBY'||ready)return false;ready=send({type:'ready'});return ready},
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
    disconnect,forget(){forget();notify('ended','left')},
    state(){return {connected,role,phase,runId:run,carId:seat?.carId??null,canResume:!!seat,ready,lastSeq}},
    metrics(){const sorted=samples.slice().sort((a,b)=>a-b);
      return {drops,inBytes,outBytes,samples:samples.length,rtt:samples.at(-1)??null,
        mean:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:null,p95:sorted[Math.ceil(sorted.length*.95)-1]??null,telemetry};},
  };
}
