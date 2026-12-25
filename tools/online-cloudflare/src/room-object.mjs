// 방 하나 = Durable Object 하나. 경기 규칙과 메시지 처리는 Node 서버와 같은 파일(room-host.mjs, room.mjs)이다.
// 여기서는 소켓 연결, 시간 반복, 재시작 감지, 정리만 맡는다. 경기 상태는 저장하지 않는다.
import { randomInt } from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import { createRoomHost } from '../../online-o0/room-host.mjs';
import { createProbeHost } from '../../online-o0/probe-host.mjs';
import { bindSocket } from './link.mjs';
import { keyCheck } from './access.mjs';
import { LIMITS, FREE } from './limits.mjs';

// Cloudflare 서버 소켓에는 네이티브 ping과 대기열 크기가 없다. 화면이 1.5초마다 보내는 신호가 10초 끊기면 닫는다.
const SETTINGS=Object.freeze({driveOnly:true,maxRooms:1,maxCatchupTicks:6,silenceMs:10_000,joinMs:20_000,lobbyMs:5*60_000,purgeEmpty:true,wireOnly:true});
const MAX_PEERS=4; // 두 사람 + 재접속이 겹치는 순간
async function whereAmI(){
  // 방 객체가 직접 나가는 요청으로 자기 위치를 확인한다. 실패하면 '확인 안 됨'으로 둔다.
  const res=await fetch('https://www.cloudflare.com/cdn-cgi/trace',{signal:AbortSignal.timeout(2000)});
  return /^colo=([A-Z]{3})$/m.exec(await res.text())?.[1]??null;
}
export class OnlineRoom extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.host=null;this.marker=null;this.links=new Set();this.timer=null;this.waking=false;
    ctx.blockConcurrencyWhile(async()=>{this.marker=await ctx.storage.get('room')??null;});
  }
  // 방마다 카드와 AI의 난수 시드가 다르다. ONLINE_SEED는 검사에서 같은 경기를 되풀이할 때만 쓴다.
  settings(){return {...SETTINGS,seed:this.env.ONLINE_SEED===undefined?randomInt(1,0xffffffff):Number(this.env.ONLINE_SEED)};}
  where(){return whereAmI();}
  now(){return Date.now();}
  lobby(){return this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby'),{locationHint:'apac-ne'});}
  // 입장 절차에서 방 목록이 코드를 내준 뒤 한 번만 부른다.
  async open({code,kind,origin}){
    if(this.marker||this.host)return false;
    this.marker={code,kind};await this.ctx.storage.put('room',this.marker);
    const now=()=>this.now();
    this.reason='finished';
    const closed=(c,reason)=>{this.reason=reason;};
    this.host=kind==='probe'?createProbeHost({now,verifyAccess:keyCheck(this.env,origin)??(()=>false),authRequired:true,maxProbes:1,where:()=>this.where(),onClosed:c=>closed(c,'finished')})
      :createRoomHost({...this.settings(),now,onRoom:r=>this.onRoom(r),onRoomClosed:closed});
    this.started=this.beatAt=now();this.sentRequests=this.connects=this.wakes=0;
    this.host.reserve(code);this.pump();return true;
  }
  onRoom(){}
  idle(){return this.marker.kind==='probe'?this.host.size()===0:!this.host.rooms.size&&!this.host.has(this.marker.code);}
  pump(){
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.tick(),this.marker.kind==='probe'?1000:this.host.nextDelay());
  }
  async tick(){
    if(!this.host)return;
    this.host.poll();
    if(this.idle())return this.finish();
    if(this.now()-this.beatAt>=LIMITS.beatMs)this.ctx.waitUntil(this.lobby().beat(this.marker.code,this.spent()).catch(()=>{}));
    // 방장이 링크를 보내러 나가 아무도 연결되어 있지 않다. 알람이 있어야 기다리는 방이 메모리에 남는다.
    if(!this.links.size&&!this.waking){this.waking=true;this.wakes++;this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now()+LIMITS.wakeMs).catch(()=>{this.waking=false;}));}
    this.pump();
  }
  async alarm(){
    this.waking=false;
    if(!this.host&&this.marker)await this.lost(); // 그래도 내려갔다. 방을 바로 정리해 자리를 비운다
  }
  async lost(){
    const {code}=this.marker;this.marker=null;
    await this.ctx.storage.deleteAlarm();await this.ctx.storage.deleteAll();await this.lobby().close(code,'restarted').catch(()=>{});
  }
  // 지난 보고 뒤에 쓴 시간과 요청(받은 메시지 20개 = 1건)
  spent(){
    const t=this.now(),requests=this.connects+this.wakes+this.host.health.messages/FREE.messagesPerRequest;
    const out={seconds:(t-this.beatAt)/1000,requests:requests-this.sentRequests};
    this.beatAt=t;this.sentRequests=requests;return out;
  }
  // 반복과 연결을 모두 끊고 표시를 지운다. 이 뒤에는 요금이 붙는 일이 남지 않는다.
  async finish(){
    clearTimeout(this.timer);const {code}=this.marker,spent=this.spent();
    for(const l of [...this.links])l.close(1000,'room closed');
    this.host=null;this.marker=null;
    await this.ctx.storage.deleteAlarm();await this.ctx.storage.deleteAll();
    await this.lobby().close(code,'finished',spent).catch(()=>{});
  }
  async fetch(request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:426});
    if(!this.marker)return new Response(null,{status:404});
    if(this.host&&this.links.size>=MAX_PEERS)return new Response(null,{status:503});
    const [client,server]=Object.values(new WebSocketPair());server.accept();
    if(!this.host){
      // 표시는 남았는데 메모리의 경기가 없다 = 서버가 다시 시작됐다.
      server.send(JSON.stringify({type:'error',reason:'server-restarted'}));server.close(1012,'server restarted');
      await this.lost();
    }else this.attach(server);
    return new Response(null,{status:101,webSocket:client});
  }
  attach(ws){
    const link=bindSocket(ws,l=>this.host.connect(l,this.marker.kind==='probe'?this.marker.code:{bound:this.marker.code}),{
      onOver:()=>this.links.delete(link),
      onMessage:()=>{if(this.host&&this.marker.kind!=='probe')this.pump();}}); // 준비·선택으로 단계가 바뀌었으면 반복 간격을 바로 고친다
    this.links.add(link);this.connects++;
  }
}
