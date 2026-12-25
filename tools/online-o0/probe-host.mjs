// 연결 시험 전용 짧은 방. 경기 계산이 없고 왕복 시간만 돌려준다. 45초가 지나면 스스로 닫힌다.
import { roomCode, MAX_MESSAGE_BYTES } from './room-host.mjs';
export const PROBE_LIFE_MS=45_000;
const MAX_PER_SECOND=30;
export function createProbeHost({now,verifyAccess=()=>true,authRequired=false,maxProbes=4,where=async()=>null,onClosed=()=>{}}){
  const probes=new Map(),peers=new Set(),health={messages:0};
  function reserve(code=roomCode()){
    poll();if(probes.size>=maxProbes||probes.has(code))return null;
    probes.set(code,now()+PROBE_LIFE_MS);return code;
  }
  function connect(link,code){
    let ok=!authRequired,ended=false,windowAt=now(),count=0;const at=windowAt;
    const send=m=>{if(link.isOpen())link.send(JSON.stringify(m));};
    const peer={code,check(t){if(!ok&&t-at>=12_000)link.close(1008,'authorization required');},end(){if(link.isOpen())link.close(1000,'probe complete');}};
    peers.add(peer);
    return {
      message(data,binary=false){
        if(binary)return link.close(1003,'JSON only');
        const bytes=typeof data==='string'?Buffer.byteLength(data):data.length;
        if(bytes>MAX_MESSAGE_BYTES)return link.close(1009,'message too large');
        const t=now();health.messages++;if(t-windowAt>=1000){windowAt=t;count=0;}
        if(++count>MAX_PER_SECOND)return link.close(1008,'rate limit');
        let m;try{m=JSON.parse(data);}catch{return send({type:'error',reason:'invalid-json'});}
        if(m?.type==='authorize'){
          if(!verifyAccess(m.token)){send({type:'error',reason:'invalid-access'});return link.close(1008,'access denied');}
          ok=true;return send({type:'authorized'});
        }
        if(!ok){send({type:'error',reason:'authorization-required'});return link.close(1008,'authorization required');}
        if(m?.type==='ping'&&Number.isSafeInteger(m.id))return send({type:'pong',id:m.id});
        if(m?.type==='where')return void Promise.resolve().then(where).catch(()=>null).then(place=>send({type:'where',place:place??null}));
        if(m?.type==='done'){probes.delete(code);onClosed(code);return link.close(1000,'probe complete');}
        send({type:'error',reason:'unknown-command'});
      },
      error(){link.terminate();},
      closed(){if(!ended){ended=true;peers.delete(peer);}},
    };
  }
  function poll(){
    const t=now();for(const p of [...peers])p.check(t);
    for(const [code,until] of probes)if(t>=until){probes.delete(code);for(const p of [...peers])if(p.code===code)p.end();onClosed(code);}
  }
  return {has:code=>probes.has(code),reserve,connect,poll,health,size:()=>probes.size,peers:()=>peers.size};
}
