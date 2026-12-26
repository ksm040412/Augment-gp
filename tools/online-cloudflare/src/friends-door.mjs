// 친구 기능의 HTTPS 문. 주소는 하나이고 번호표와 코드는 본문으로만 받는다(주소·기록에 남지 않는다).
// 방 목록과 방을 부르지 않는다. 이 문이 고장 나거나 닫혀도 방 만들기와 경기는 그대로다.
import { readBackupCode, readFriendCode } from '../../../js/online/o1-friend-code.js';
import { acceptsOrigin, clientOf } from './access.mjs';
export const FRIENDS_PATH='/online/friends';
const TOKEN=/^[A-Za-z0-9_-]{43}$/;                   // 32바이트 난수
const WITH_CODE=['request','accept','reject','cancel','unfriend','block','unblock'];
const WITH_TOKEN=['state','backup','cutoff','delete',...WITH_CODE];
// 실패: {reason}. 성공: 쓰는 칸만 골라 담은 요청. 누구의 ID인지는 번호표로만 정하고, 다른 칸으로 받은 ID는 버린다.
export function readFriends(text){
  let m;try{m=JSON.parse(text);}catch{return {reason:'invalid-message'};}
  if(!m||typeof m!=='object'||Array.isArray(m))return {reason:'invalid-message'};
  const {action}=m,out={action};
  if(!['create','restore',...WITH_TOKEN].includes(action))return {reason:'invalid-message'};
  if(m.token!==undefined&&m.token!==null||WITH_TOKEN.includes(action)){
    if(typeof m.token!=='string'||!TOKEN.test(m.token))return {reason:'signed-out'};
    out.token=m.token;
  }
  if(WITH_CODE.includes(action)){out.code=readFriendCode(m.code);if(!out.code)return {reason:'bad-code'};}
  if(action==='restore'){out.code=readBackupCode(m.code);if(!out.code)return {reason:'bad-code'};out.confirm=m.confirm===true;}
  if(action==='delete'&&m.confirm!==true)return {reason:'confirm-delete'};
  if(['create','state'].includes(action)&&m.profile!==undefined)out.profile=m.profile;
  return out;
}
export const friendsStatus=reason=>({'signed-out':401,'forbidden-origin':403,'no-such-code':404,'not-found':404,'wrong-backup':404,
  'too-many-tries':429,'friends-daily':429,'friends-new-limit':429,'place-new-limit':429,'friends-off':503,'friends-busy':503,'invalid-message':400,'bad-code':400}[reason]??409);
let restDay=null; // 하루 상한에 닿은 날. 같은 서버 조각에서는 친구 객체를 더 부르지 않는다.
const today=()=>Math.floor(Date.now()/86400_000);
export async function friendsDoor(request,env,url,text){
  const origin=request.headers.get('Origin'),allowed=acceptsOrigin(origin,url.origin);
  const reply=body=>Response.json(body,{status:body.reason?friendsStatus(body.reason):200,
    headers:{'cache-control':'no-store','x-content-type-options':'nosniff',vary:'Origin',...(allowed?{'access-control-allow-origin':origin}:{})}});
  if(!allowed)return reply({reason:'forbidden-origin'});
  if(!env.FRIENDS||env.FRIENDS_ENABLED==='0')return reply({reason:'friends-off'});
  const want=readFriends(text);if(want.reason)return reply(want);
  if(restDay===today())return reply({reason:'friends-daily'});
  try{
    const answer=await env.FRIENDS.get(env.FRIENDS.idFromName('friends'),{locationHint:'apac-ne'}).act(want,clientOf(request));
    if(answer.reason==='friends-daily')restDay=today();
    return reply(answer);
  }catch{return reply({reason:'friends-busy'});} // 무료 한도나 고장. 내부 오류 내용은 내보내지 않는다.
}
