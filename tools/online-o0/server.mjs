// Operator-side ONLY: no package or socket dependency reaches the existing browser game.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { WebSocket,WebSocketServer } from 'ws';
import { serveDriveAsset } from './o1-static.mjs';
import { createRoomHost, MAX_MESSAGE_BYTES } from './room-host.mjs';
import { createProbeHost } from './probe-host.mjs';
import { codeOfPath, ENTRY_MAX_BYTES, ENTRY_PATH, entryStatus, readEntry, roomPath } from './entry.mjs';
import { createO0TransportConfig, O0_PROTOCOL, readO0Env } from './config.mjs';

const MAX_ROOMS=4, MAX_CLIENTS=12;

export async function startO0Server({port=0,bindHost,publicOrigin,allowedOrigins,accessToken,seed=1,
  aiCount=0,driveEnabled,pickMs=20000,resumeMs=3000,manual=false,now=()=>performance.now()}={}){
  const config=createO0TransportConfig({port,bindHost,publicOrigin,allowedOrigins,accessToken});
  const external=config.mode==='external';
  if(driveEnabled!==undefined&&typeof driveEnabled!=='boolean')throw Error('invalid driveEnabled');
  const serveDrive=driveEnabled??!external; // external operator explicitly opts in after review
  const host=createRoomHost({now,seed,aiCount,pickMs,resumeMs,verifyAccess:config.verifyAccess,authRequired:external,
    serveDrive,wireOnly:external,maxRooms:MAX_ROOMS,singleActive:external});
  const rooms=host.rooms;
  let boundPort=0;
  const http=createServer(async(req,res)=>{
    if(config.acceptsHost(req.headers.host,boundPort)&&req.url===ENTRY_PATH&&req.method==='POST')return enter(req,res).catch(()=>res.destroy());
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
    if(req.url==='/probe'||req.url==='/pair-probe.js'){
      const script=req.url==='/pair-probe.js';
      try{const body=await readFile(new URL(script?'./pair-probe.js':'./probe.html',import.meta.url));
        res.writeHead(200,{'content-type':(script?'application/javascript':'text/html')+'; charset=utf-8'});return res.end(body);
      }catch{res.writeHead(404);return res.end('probe not installed');}
    }
    if(serveDrive&&await serveDriveAsset(req.url,res))return;
    res.writeHead(404);res.end();
  });
  async function enter(req,res){
    const origin=req.headers.origin,ok=config.acceptsOrigin(origin,boundPort);
    const reply=(body)=>{
      res.writeHead(body.reason?entryStatus(body.reason):200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',
        vary:'Origin',...(ok&&origin?{'access-control-allow-origin':origin}:{})});
      res.end(JSON.stringify(body));
    };
    if(!ok||!config.acceptsTlsIngress(req.socket.encrypted,req.headers['x-forwarded-proto']))return reply({reason:'forbidden-origin'});
    let size=0;const parts=[];
    for await(const part of req){size+=part.length;if(size>ENTRY_MAX_BYTES){reply({reason:'invalid-message'});return req.destroy();}parts.push(part);}
    const want=readEntry(Buffer.concat(parts).toString('utf8'));
    if(want.reason)return reply(want);
    if(!config.verifyAccess(want.access))return reply({reason:'invalid-access'});
    if(want.action==='probe'){
      const code=probes.reserve();return reply(code?{code,path:roomPath(code)}:{reason:'room-limit'});
    }
    if(!serveDrive)return reply({reason:'drive-disabled'});
    const code=want.action==='create'?host.reserve():host.has(want.code)?want.code:null;
    if(!code)return reply({reason:want.action==='create'?'room-limit':'invalid-room'});
    reply({code,path:roomPath(code)});
  }
  const ws=new WebSocketServer({noServer:true,maxPayload:MAX_MESSAGE_BYTES,perMessageDeflate:false});
  const probes=createProbeHost({now,verifyAccess:config.verifyAccess,authRequired:external});
  http.on('upgrade',(req,socket,head)=>{
    const bound=codeOfPath(req.url),probe=bound!==null&&probes.has(bound);
    if((req.url!=='/'&&bound===null)||!config.acceptsHost(req.headers.host,boundPort)||!config.acceptsOrigin(req.headers.origin,boundPort)||
      !config.acceptsTlsIngress(req.socket.encrypted,req.headers['x-forwarded-proto'])){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    if(bound!==null&&!probe&&!host.has(bound)){
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    if(ws.clients.size>=MAX_CLIENTS){
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;
    }
    ws.handleUpgrade(req,socket,head,client=>ws.emit('connection',client,{bound,probe}));
  });
  ws.on('connection',(socket,{bound,probe})=>{
    const link={isOpen:()=>socket.readyState===WebSocket.OPEN,buffered:()=>socket.bufferedAmount,
      send:text=>socket.send(text),close:(code,reason)=>socket.close(code,reason),
      terminate:()=>socket.terminate(),ping:()=>socket.ping()};
    const peer=probe?probes.connect(link,bound):host.connect(link,{bound});
    socket.on('pong',()=>peer.pong?.());
    socket.on('message',(data,binary)=>peer.message(data,binary));
    socket.on('error',()=>peer.error());
    socket.on('close',code=>peer.closed(code));
  });
  const poll=()=>{host.poll();probes.poll();};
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
