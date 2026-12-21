// Operator-side ONLY: no package or socket dependency reaches the existing browser game.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { WebSocket,WebSocketServer } from 'ws';
import { O0Room } from './room.mjs';
import { createO0TransportConfig, O0_PROTOCOL, readO0Env } from './config.mjs';
import { createRaceTelemetry } from './telemetry.mjs';

const DT=1000/60, MAX_ROOMS=4, MAX_CLIENTS=12, TTL=30*60_000;
const TRAFFIC_EXCLUDED=new Set(['telemetry','welcome','authorized']);
const ACTIVE_PHASES=new Set(['PICK','RESUME','RACING']);
const isActive=r=>r.terminalAt===null;

export async function startO0Server({port=0,bindHost,publicOrigin,allowedOrigins,accessToken,seed=1,
  aiCount=0,pickMs=20000,resumeMs=3000,manual=false,now=()=>performance.now()}={}){
  const config=createO0TransportConfig({port,bindHost,publicOrigin,allowedOrigins,accessToken});
  const external=config.mode==='external';
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![0,6].includes(aiCount)||
     !Number.isFinite(pickMs)||pickMs<=0||!Number.isFinite(resumeMs)||resumeMs<0)throw Error('invalid operator options');
  const rooms=new Map(),telemetry=new WeakMap();
  let boundPort=0;
  function observe(room,at=now()){
    const t=telemetry.get(room);
    t?.observe(room.phase,room.counters.steps,room.counters.snapshots,at);
    return t;
  }
  const http=createServer(async(req,res)=>{
    if(!config.acceptsHost(req.headers.host,boundPort)||req.method!=='GET'){res.writeHead(403);return res.end();}
    res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');
    res.setHeader('referrer-policy','no-referrer');
    if(req.url==='/healthz'||req.url==='/'){
      res.setHeader('vary','Origin');
      const origin=req.headers.origin;
      if(origin!==undefined&&config.acceptsOrigin(origin,boundPort))res.setHeader('access-control-allow-origin',origin);
      res.writeHead(200,{'content-type':'application/json; charset=utf-8'});
      return res.end(JSON.stringify({status:'ok',mode:config.mode,protocol:O0_PROTOCOL}));
    }
    if(req.url==='/probe'){
      try{const body=await readFile(new URL('./probe.html',import.meta.url));
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(body);
      }catch{res.writeHead(404);return res.end('probe not installed');}
    }
    res.writeHead(404);res.end();
  });
  const ws=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
  http.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/'||!config.acceptsHost(req.headers.host,boundPort)||!config.acceptsOrigin(req.headers.origin,boundPort)||
      !config.acceptsTlsIngress(req.socket.encrypted,req.headers['x-forwarded-proto'])){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    if(ws.clients.size>=MAX_CLIENTS){
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    ws.handleUpgrade(req,socket,head,client=>ws.emit('connection',client));
  });
  ws.on('connection',socket=>{
    let room,seat,alive=true,authorized=!external;let windowAt=now(),messages=0;
    const authLimit=external?setTimeout(()=>{if(!authorized)socket.close(1008,'authorization required');},12_000):null;
    authLimit?.unref();
    const send=msg=>{
      if(socket.readyState!==WebSocket.OPEN)return;
      if(socket.bufferedAmount>65536){socket.close(1013,'slow client');return;}
      const json=JSON.stringify(msg);
      socket.send(json);
      if(room&&seat&&!TRAFFIC_EXCLUDED.has(msg.type))telemetry.get(room)?.traffic('out',Buffer.byteLength(json));
    };
    const reject=reason=>send({type:'error',reason});
    socket.on('pong',()=>{alive=true;});
    const heartbeat=setInterval(()=>{
      // No protocol traffic just to keep a free host awake in an idle lobby.
      if(!room||!seat||!ACTIVE_PHASES.has(room.phase)){alive=true;return;}
      if(!alive){socket.terminate();return;}
      alive=false;socket.ping();
    },5000);
    heartbeat.unref();
    const onMessage=(data,binary)=>{
      if(binary)return socket.close(1003,'JSON only');
      const t=now();if(t-windowAt>=1000){windowAt=t;messages=0;}
      if(++messages>200)return socket.close(1008,'rate limit');
      let m;try{m=JSON.parse(data);}catch{return reject('invalid-json');}
      if(!m||Array.isArray(m)||typeof m!=='object')return reject('invalid-message');
      if(m.type==='authorize'){
        if(!config.verifyAccess(m.token)){
          reject('invalid-access');return socket.close(1008,'access denied');
        }
        authorized=true;clearTimeout(authLimit);return send({type:'authorized'});
      }
      if(!authorized){reject('authorization-required');return socket.close(1008,'authorization required');}
      if(room&&seat&&m.type!=='telemetry')telemetry.get(room)?.traffic('in',data.length);
      if(m.type==='telemetry'){
        if(!seat)return reject('not-joined');
        return send(observe(room,t).sample(t));
      }
      if(m.type==='ping'){
        if(!(Number.isSafeInteger(m.id)||(typeof m.id==='string'&&m.id.length<=64)))return reject('invalid-id');
        return send({type:'pong',id:m.id,serverNow:t});
      }
      if(!seat){
        if(m.type==='create'){
          if(rooms.size>=MAX_ROOMS||(external&&[...rooms.values()].some(isActive)))return reject('room-limit');
          const count=m.aiCount??aiCount;
          if(![0,6].includes(count))return reject('ai-count');
          let code;do{code=randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code));
          room=new O0Room(code,{seed,aiCount:count,pickMs,resumeMs,now});
          telemetry.set(room,createRaceTelemetry({runId:room.runId,now}));
          observe(room,t);
          rooms.set(code,room);seat=room.add(send);
        }else if(m.type==='join'||m.type==='resume'){
          if(typeof m.code!=='string'||m.code.length!==8)return reject('invalid-room');
          room=rooms.get(m.code);if(!room)return reject('invalid-room');
          if(m.type==='resume'&&typeof m.token!=='string')return reject('invalid-seat');
          seat=m.type==='join'?room.add(send):room.reconnect(m.token,send);
          if(!seat){room=null;return reject('invalid-seat');}
        }else return reject('not-joined');
        room.synchronize(seat);
        send(observe(room,t).sample(t));
      }else{
        observe(room,t);
        const failure=room.handle(seat,m);observe(room,t);if(failure)reject(failure);
      }
    };
    // A malformed internal transaction must not crash unrelated rooms or authorize points.
    socket.on('message',(data,binary)=>{
      try{onMessage(data,binary);}catch{room?.abandon();reject('room-unavailable');}
    });
    socket.on('error',()=>socket.terminate());
    socket.on('close',()=>{
      clearTimeout(authLimit);clearInterval(heartbeat);
      if(seat&&seat.send===send){telemetry.get(room)?.disconnect(now());room.detach(seat);}
    });
  });
  const clocks=new WeakMap();
  const poll=()=>{
    const t=now();
    for(const [code,r] of rooms){
      if(t-r.created>=TTL||(r.terminalAt!==null&&t-r.terminalAt>60000)){
        for(const s of r.seats)s.send?.({type:'expired'});
        r.phase='ABANDONED';rooms.delete(code);continue;
      }
      const c=clocks.get(r)??{last:t,debt:0,lastTelemetry:t};clocks.set(r,c);
      try{if(r.phase==='RACING'){
        // Clamp overload: do not manufacture catch-up ticks across a long process stall.
        c.debt=Math.min(c.debt+Math.max(0,t-c.last),5*DT);
        while(c.debt+1e-8>=DT&&r.phase==='RACING'){c.debt-=DT;r.step(t);observe(r,t);}
      }else{c.debt=0;r.timers(t);}}catch{r.abandon('internal-room-error',t);}
      const metrics=observe(r,t);
      if(t-c.lastTelemetry>=1000){
        c.lastTelemetry=t;
        if(r.seats.some(s=>s.send))r.broadcast(metrics.sample(t));
      }
      c.last=t;
    }
  };
  await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(config.port,config.bindHost,resolve);});
  boundPort=http.address().port;
  const interval=manual?null:setInterval(poll,4);
  return {url:'ws://127.0.0.1:'+boundPort,rooms,
    mode:config.mode,publicOrigin:config.publicOrigin,
    close:async()=>{
      clearInterval(interval);
      for(const c of ws.clients)c.terminate();
      await new Promise(resolve=>ws.close(resolve));
      await new Promise(resolve=>http.close(resolve));
    }};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const s=await startO0Server(readO0Env());
  const base=s.publicOrigin??s.url.replace('ws:','http:');
  console.log('O0 '+s.mode+': '+base+'/probe');
  const shutdown=async()=>{await s.close();process.exit(0);};
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
}
