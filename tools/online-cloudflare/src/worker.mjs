// Cloudflare 진입점. 화면 파일은 정적 자산으로 바로 나가고, 여기에는 입장·방 연결 요청만 온다.
import { ENTRY_MAX_BYTES, ENTRY_PATH, codeOfPath, entryStatus, readEntry, roomPath } from '../../online-o0/entry.mjs';
import { O0_PROTOCOL } from '../../online-o0/config.mjs';
import { acceptsOrigin, clientOf, keyCheck } from './access.mjs';
import { gate } from './gate.mjs';
import { FRIENDS_PATH, friendsDoor } from './friends-door.mjs';
export { OnlineRoom } from './room-object.mjs';
export { OnlineLobby } from './lobby-object.mjs';
export { OnlineFriends } from './friends-object.mjs';

const HINT={locationHint:'apac-ne'};
const lobbyOf=env=>env.LOBBY.get(env.LOBBY.idFromName('lobby'),HINT);
const roomOf=(env,code)=>env.ROOMS.get(env.ROOMS.idFromName(code),HINT);
const plain=status=>new Response(null,{status,headers:{'cache-control':'no-store'}});
async function bodyText(request){
  if(!request.body)return '';
  const parts=[];let size=0;
  for await(const part of request.body){size+=part.length;if(size>ENTRY_MAX_BYTES)return null;parts.push(part);}
  return Buffer.concat(parts).toString('utf8');
}
async function enter(request,env,url){
  // 공식 게임 주소와 이 서버의 화면에서 온 요청만 받는다. 어디서 왔는지 말하지 않는 요청도 거절한다.
  const origin=request.headers.get('Origin'),allowed=acceptsOrigin(origin,url.origin),who=clientOf(request);
  const reply=body=>Response.json(body,{status:body.reason?entryStatus(body.reason):200,
    headers:{'cache-control':'no-store','x-content-type-options':'nosniff',vary:'Origin',...(allowed?{'access-control-allow-origin':origin}:{})}});
  if(!allowed)return reply({reason:'forbidden-origin'});
  const want=readEntry(await bodyText(request)??'x'.repeat(ENTRY_MAX_BYTES+1));
  if(want.reason)return reply(want);
  const kind={probe:'key',switch:'key'}[want.action]??want.action;
  if(!gate.pass(who,kind))return reply({reason:kind==='create'?'too-many-rooms':'too-many-tries'});
  if(want.action==='probe'||want.action==='switch'){
    const verify=keyCheck(env,url.origin);if(!verify)return reply({reason:'not-configured'});
    const ok=verify(want.access);
    if(await lobbyOf(env).keyTried(who,ok))return reply({reason:'too-many-tries'});
    if(!ok)return reply({reason:'invalid-access'});
    if(want.action==='switch')return reply(await lobbyOf(env).switch(want.closed));
  }
  if(env.ONLINE_ENABLED==='0')return reply({reason:'drive-disabled'});
  const entrance=/^[A-Z]{3}$/.test(request.cf?.colo??'')?{entrance:request.cf.colo}:{};
  if(want.action==='join'||want.action==='resume'){
    const found=await lobbyOf(env).lookup(want.code,who,want.action);
    if(found.wait)gate.hold(who,kind,found.wait);
    return reply(found.kind==='race'?{code:want.code,path:roomPath(want.code),...entrance}:{reason:found.reason??'invalid-room'});
  }
  const purpose=want.action==='probe'?'probe':'race',made=await lobbyOf(env).reserve(purpose,who);
  if(made.reason)return reply(made);
  if(!await roomOf(env,made.code).open({code:made.code,kind:purpose,origin:url.origin})){await lobbyOf(env).close(made.code,'failed');return reply({reason:'server-busy'});}
  return reply({code:made.code,path:roomPath(made.code),...entrance});
}
export default {
  async fetch(request,env){
    const url=new URL(request.url),code=codeOfPath(url.pathname);
    if(url.protocol!=='https:')return plain(403);
    try{
      if(url.pathname===ENTRY_PATH)return request.method==='POST'?await enter(request,env,url):plain(405);
      if(url.pathname===FRIENDS_PATH)return request.method==='POST'?await friendsDoor(request,env,url,await bodyText(request)):plain(405);
      if(code){
        if(!acceptsOrigin(request.headers.get('Origin'),url.origin))return plain(403);
        if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return plain(426);
        const who=clientOf(request);if(!gate.pass(who,'socket'))return plain(429);
        const found=await lobbyOf(env).lookup(code,who,'socket');
        if(found.wait)gate.hold(who,'socket',found.wait);
        if(found.reason)return plain(entryStatus(found.reason));
        return await roomOf(env,code).fetch(request);
      }
      if(url.pathname==='/')return new Response(null,{status:302,headers:{location:'/online-test.html','cache-control':'no-store'}});
      if(url.pathname==='/healthz')return Response.json({status:'ok',protocol:O0_PROTOCOL,host:'cloudflare'},{headers:{'cache-control':'no-store'}});
    }catch{
      // 무료 한도를 넘으면 Durable Object 호출이 실패한다. 내부 오류 내용은 내보내지 않는다.
      return Response.json({reason:'server-busy'},{status:503,headers:{'cache-control':'no-store'}});
    }
    return plain(404);
  },
};
