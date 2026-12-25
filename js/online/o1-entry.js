import {WIRE_VERSION} from './o1-wire.js';
// 온라인 입장 요청(HTTPS). 접속 키는 연결 시험과 비상 스위치에만 쓰고 요청 본문으로만 보낸다. 주소·저장소·기록에 남기지 않는다.
// 막힌 접속을 우회하지 않는다. 실패하면 이유만 돌려준다.
const TIMEOUT_MS=20000;
const fail=(reason,detail)=>Object.assign(Error(reason),{reason,detail});
export async function requestEntry({endpoint,action,code=null,access='',closed,fetcher=(...a)=>fetch(...a),timeoutMs=TIMEOUT_MS}){
  const base=new URL(endpoint);base.protocol=base.protocol==='wss:'?'https:':'http:';
  const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),timeoutMs);
  let res,body=null;
  try{
    // 본문을 글자로 보내면 브라우저가 별도 사전 요청을 보내지 않는다.
    res=await fetcher(new URL('/online/enter',base).href,{method:'POST',body:JSON.stringify({action,wire:WIRE_VERSION,...(code?{code}:{}),...(access?{access}:{}),...(closed===undefined?{}:{closed})}),
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:stop.signal});
    body=await res.json().catch(()=>null);
  }catch{throw fail('blocked',stop.signal.aborted?'timeout':'network');}
  finally{clearTimeout(timer);}
  if(!body||typeof body!=='object')throw fail('no-server');
  if(!res.ok||body.reason)throw fail(typeof body.reason==='string'?body.reason:'no-server');
  return body;
}
