// Operator-side ONLY: no package or socket dependency reaches the existing browser game.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { WebSocket,WebSocketServer } from 'ws';
import { O0Room } from './room.mjs';

const DT=1000/60, MAX_ROOMS=4, MAX_CLIENTS=12, TTL=30*60_000;
const loopHost=host=>host==='127.0.0.1'||host==='localhost';
const localOrigin=(origin,port)=>{
  if(origin===undefined)return true; // local operator's Node clients do not send Origin
  try{const u=new URL(origin);return u.protocol==='http:'&&loopHost(u.hostname)&&u.port===String(port);}catch{return false;}
};

export async function startO0Server({port=0,seed=1,aiCount=0,pickMs=20000,resumeMs=3000,
  manual=false,now=()=>performance.now()}={}){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![0,6].includes(aiCount)||
     !Number.isFinite(pickMs)||pickMs<=0||!Number.isFinite(resumeMs)||resumeMs<0)throw Error('invalid operator options');
  const rooms=new Map();let boundPort=0;
  const localHostHeader=host=>host==='127.0.0.1:'+boundPort||host==='localhost:'+boundPort;
  const http=createServer(async(req,res)=>{
    if(!localHostHeader(req.headers.host)||req.method!=='GET'){res.writeHead(403);return res.end();}
    res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');
    if(req.url==='/probe'){
      try{const body=await readFile(new URL('./probe.html',import.meta.url));
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(body);
      }catch{res.writeHead(404);return res.end('probe not installed');}
    }
    if(req.url==='/'){res.writeHead(200,{'content-type':'application/json'});return res.end('{"status":"local O0 only"}');}
    res.writeHead(404);res.end();
  });
  const ws=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
  http.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/'||!localHostHeader(req.headers.host)||!localOrigin(req.headers.origin,boundPort)||
      ws.clients.size>=MAX_CLIENTS){socket.destroy();return;}
    ws.handleUpgrade(req,socket,head,client=>ws.emit('connection',client));
  });
  ws.on('connection',socket=>{
    let room,seat,alive=true;let windowAt=now(),messages=0;
    const send=msg=>{
      if(socket.readyState!==WebSocket.OPEN)return;
      if(socket.bufferedAmount>65536){socket.close(1013,'slow client');return;}
      socket.send(JSON.stringify(msg));
    };
    const reject=reason=>send({type:'error',reason});
    socket.on('pong',()=>{alive=true;});
    const heartbeat=setInterval(()=>{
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
      if(m.type==='ping'){
        if(!(Number.isSafeInteger(m.id)||(typeof m.id==='string'&&m.id.length<=64)))return reject('invalid-id');
        return send({type:'pong',id:m.id,serverNow:t});
      }
      if(!seat){
        if(m.type==='create'){
          if(rooms.size>=MAX_ROOMS)return reject('room-limit');
          const count=m.aiCount??aiCount;
          if(![0,6].includes(count))return reject('ai-count');
          let code;do{code=randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code));
          room=new O0Room(code,{seed,aiCount:count,pickMs,resumeMs,now});
          rooms.set(code,room);seat=room.add(send);
        }else if(m.type==='join'||m.type==='resume'){
          if(typeof m.code!=='string'||m.code.length!==8)return reject('invalid-room');
          room=rooms.get(m.code);if(!room)return reject('invalid-room');
          if(m.type==='resume'&&typeof m.token!=='string')return reject('invalid-seat');
          seat=m.type==='join'?room.add(send):room.reconnect(m.token,send);
          if(!seat){room=null;return reject('invalid-seat');}
        }else return reject('not-joined');
        room.synchronize(seat);
      }else{
        const failure=room.handle(seat,m);if(failure)reject(failure);
      }
    };
    // A malformed internal transaction must not crash unrelated rooms or authorize points.
    socket.on('message',(data,binary)=>{
      try{onMessage(data,binary);}catch{room?.abandon();reject('room-unavailable');}
    });
    socket.on('error',()=>socket.terminate());
    socket.on('close',()=>{clearInterval(heartbeat);if(seat&&seat.send===send)room.detach(seat);});
  });
  const clocks=new WeakMap();
  const poll=()=>{
    const t=now();
    for(const [code,r] of rooms){
      if(t-r.created>=TTL||(r.terminalAt!==null&&t-r.terminalAt>60000)){
        for(const s of r.seats)s.send?.({type:'expired'});
        r.phase='ABANDONED';rooms.delete(code);continue;
      }
      const c=clocks.get(r)??{last:t,debt:0};clocks.set(r,c);
      try{if(r.phase==='RACING'){
        // Clamp overload: do not manufacture catch-up ticks across a long process stall.
        c.debt=Math.min(c.debt+Math.max(0,t-c.last),5*DT);
        while(c.debt+1e-8>=DT&&r.phase==='RACING'){c.debt-=DT;r.step(t);}
      }else{c.debt=0;r.timers(t);}}catch{r.abandon('internal-room-error',t);}
      c.last=t;
    }
  };
  await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(port,'127.0.0.1',resolve);});
  boundPort=http.address().port;
  const interval=manual?null:setInterval(poll,4);
  return {url:'ws://127.0.0.1:'+boundPort,rooms,
    close:async()=>{
      clearInterval(interval);
      for(const c of ws.clients)c.terminate();
      await new Promise(resolve=>ws.close(resolve));
      await new Promise(resolve=>http.close(resolve));
    }};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const s=await startO0Server({port:Number(process.env.O0_PORT??8787)});
  console.log('Local O0:',s.url,'(HTTP probe: '+s.url.replace('ws:','http:')+'/probe)');
  const shutdown=async()=>{await s.close();process.exit(0);};
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
}
