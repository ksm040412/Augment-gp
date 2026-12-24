// workerd 안에서 기존 검사용 서버 모양을 만든다. 방 처리는 배포판과 같은 room-host.mjs, 소켓은 WebSocketPair다.
import { createRoomHost } from '../../online-o0/room-host.mjs';
import { createO0TransportConfig } from '../../online-o0/config.mjs';
import { bindSocket } from '../src/link.mjs';
const servers=new Map();let port=20000;
export async function startO0Server({seed=1,aiCount=0,driveEnabled=true,pickMs=20000,resumeMs=3000,manual=false,now=()=>Date.now(),...rest}={}){
  createO0TransportConfig(rest);
  const host=createRoomHost({seed,aiCount,pickMs,resumeMs,now,serveDrive:driveEnabled,maxCatchupTicks:6});
  const url='ws://127.0.0.1:'+(++port);let timer=null,ended=false;
  const loop=()=>{if(ended)return;host.poll();timer=setTimeout(loop,Math.min(8,host.nextDelay()));};
  servers.set(new URL(url).host,host);if(!manual)loop();
  return {url,rooms:host.rooms,mode:'local',publicOrigin:null,close:async()=>{ended=true;clearTimeout(timer);host.shutdown(1001,'server closed');servers.delete(new URL(url).host);}};
}
class TestSocket extends EventTarget{
  constructor(address){
    super();const host=servers.get(new URL(address).host);if(!host)throw Error('no server');
    const [client,server]=Object.values(new WebSocketPair());server.accept();client.accept();this.client=client;
    client.addEventListener('message',e=>this.dispatchEvent(Object.assign(new Event('message'),{data:e.data})));
    client.addEventListener('close',e=>{if(!this.over){this.over=true;try{client.close(1000);}catch{}this.dispatchEvent(Object.assign(new Event('close'),{code:e.code}));}});
    bindSocket(server,l=>host.connect(l));
    setTimeout(()=>this.dispatchEvent(new Event('open')),0);
  }
  send(v){this.client.send(v);}
  close(c,r){this.client.close(c,r);}
}
globalThis.WebSocket=TestSocket;
