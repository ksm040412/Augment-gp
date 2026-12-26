// 친구 서버에 묻는 일만 한다. 화면을 모른다. 번호표와 코드는 요청 본문으로만 보낸다.
// 실패해도 예외를 던지지 않고 {reason}을 돌려준다. 이 서버가 멈춰도 방 만들기와 경기는 다른 길로 그대로 된다.
const TIMEOUT_MS=15000;
export function createFriendsApi({endpoint,store,profile,online=()=>navigator.onLine!==false,locks=globalThis.navigator?.locks,fetcher=(...a)=>fetch(...a),timeoutMs=TIMEOUT_MS}){
  async function send(action,more,token){
    if(!endpoint)return {reason:'no-address'};
    if(!online())return {reason:'offline'};
    const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),timeoutMs);
    try{
      const base=new URL(endpoint);base.protocol=base.protocol==='wss:'?'https:':'http:';
      const res=await fetcher(new URL('/online/friends',base).href,{method:'POST',body:JSON.stringify({action,...(token?{token}:{}),...(['create','state'].includes(action)?{profile:profile()}:{}),...more}),
        cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:stop.signal});
      const body=await res.json().catch(()=>null);
      if(!body||typeof body!=='object'||!res.ok&&typeof body.reason!=='string')return {reason:'blocked'};
      return body;
    }catch{return {reason:'blocked'};}
    finally{clearTimeout(timer);}
  }
  async function ask(action,more={}){
    const token=store.read();
    if(!token&&!['create','restore'].includes(action))return {reason:'signed-out'};
    if(!token&&!store.works())return {reason:'no-storage'};
    const {token:fresh,...answer}=await send(action,more,token);
    if(answer.reason==='signed-out')store.drop(token);else if(answer.deleted)store.clear(token);
    if(fresh&&!store.save(fresh))return {reason:'no-storage'};
    return answer;
  }
  // 두 탭에서 동시에 만들어도 ID가 둘 생기지 않게 한 번에 하나씩 한다. 뒤의 탭은 앞 탭이 받은 번호표를 쓴다.
  return {has:()=>store.read()!==null,lost:store.lost,
    ask:(action,more)=>['create','restore'].includes(action)&&locks?.request?locks.request('augment-gp.online-id',()=>ask(action,more)):ask(action,more)};
}
