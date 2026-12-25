// Loopback lab only. Adds delay to application messages, never reorders the
// stream or labels the induced head-of-line stall as real TCP packet loss.
import {createFrameReader} from './o1-frames.mjs';
import {createServer,request} from 'node:http';
import {once} from 'node:events';
import {codeOfPath} from './entry.mjs';
import WebSocket,{WebSocketServer} from 'ws';

export async function startO1OrderRelay(upstream,{rtt=0,jitter=0,stall=0}={}) {
  const upstreamURL=new URL(upstream);
  if(upstreamURL.protocol!=='ws:'||upstreamURL.hostname!=='127.0.0.1')throw Error('loopback only');
  const targetHost=upstreamURL.host;
  const server=createServer((req,res)=>{
    const pass=request({host:'127.0.0.1',port:upstreamURL.port,path:req.url,method:req.method,headers:{...req.headers,host:targetHost,...(req.headers.origin?{origin:'http://'+targetHost}:{})}});
    pass.on('response',r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
    pass.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});
    res.on('close',()=>pass.destroy());req.pipe(pass);
  });
  const hub=new WebSocketServer({noServer:true,maxPayload:262144,perMessageDeflate:false});
  const sessions=new Set();
  const bytes={clientToServer:0,serverToClient:0};
  function peer(browser,path){
    const backend=new WebSocket(new URL(path,upstreamURL),{origin:'http://'+targetHost,maxPayload:262144,perMessageDeflate:false});
    function pipe(target,key){
      const fifo=[],read=createFrameReader(); let timer,seq=0,stalled=false;
      const tick=()=>{
        clearTimeout(timer);timer=null;
        if(target.readyState!==WebSocket.OPEN||!fifo.length)return;
        const now=performance.now();
        while(fifo.length&&fifo[0].at<=now){
          const {data,binary}=fifo.shift();bytes[key]+=data.length;target.send(data,{binary});
        }
        if(fifo.length)timer=setTimeout(tick,Math.max(1,fifo[0].at-performance.now()));
      };
      function put(data,binary){
        if(fifo.length>=4096){browser.close(1013,'test relay queue full');return;}
        let m=null;if(key==='serverToClient')try{m=read(data);}catch{}
        const canStall=m?.type==='snapshot'&&m.go===true;
        const hold=canStall&&stall>0&&!stalled?(stalled=true,stall):0;
        const perturb=jitter*((seq++%7)-3)/3;
        const at=performance.now()+Math.max(0,rtt/2+perturb)+hold;
        fifo.push({at:Math.max(at,fifo.at(-1)?.at??0),data,binary});tick();
      }
      target.on('open',tick);
      return {put,clear(){clearTimeout(timer);fifo.length=0;}};
    }
    const down=pipe(browser,'serverToClient'),up=pipe(backend,'clientToServer');
    function close(){
      sessions.delete(close);up.clear();down.clear();
      if(browser.readyState<WebSocket.CLOSING)browser.close();
      if(backend.readyState<WebSocket.CLOSING)backend.close();
    }
    sessions.add(close);
    for(const s of [browser,backend]){s.on('close',close);s.on('error',close);}
    browser.on('message',up.put);backend.on('message',down.put);
  }
  server.on('upgrade',(req,socket,head)=>{
    // 예전 기본 주소와 입장 뒤의 방 주소만 넘긴다.
    if(req.url!=='/'&&codeOfPath(req.url)===null){socket.destroy();return;}
    hub.handleUpgrade(req,socket,head,browser=>peer(browser,req.url));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  return {url:'http://127.0.0.1:'+server.address().port, bytes,
    async close(){for(const finish of sessions)finish();await new Promise(resolve=>hub.close(resolve));server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}};
}
