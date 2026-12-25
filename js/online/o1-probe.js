// 연결 시험 계산. 화면을 모른다. 1초에 4번 신호를 보내 왕복 시간을 잰다.
import {isRoomCode} from './o1-code.js';
import {serverFor} from './o1-server.js';
export const PROBE=Object.freeze({seconds:30,everyMs:250,lostMs:3000,openMs:10000,retryMs:500});
const PLACES={ICN:'서울(인천)',NRT:'도쿄',HND:'도쿄',KIX:'오사카',FUK:'후쿠오카',OKA:'오키나와',TPE:'타이베이',HKG:'홍콩',SIN:'싱가포르',KUL:'쿠알라룸푸르',
  LAX:'로스앤젤레스',SJC:'새너제이',SEA:'시애틀'};
export const placeName=code=>/^[A-Z]{3}$/.test(code??'')?(PLACES[code]?PLACES[code]+' · '+code:code):null;
export function summarize(samples){
  if(!samples.length)return {mean:null,slow:null,max:null,count:0};
  const s=[...samples].sort((a,b)=>a-b);
  return {mean:s.reduce((a,b)=>a+b,0)/s.length,slow:s[Math.max(0,Math.ceil(s.length*.95)-1)],max:s.at(-1),count:s.length};
}
export async function runProbe({entry,openSocket,page,access='',seconds=PROBE.seconds,onProgress=()=>{},stop=null,
  now=()=>performance.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
  const endpoint=serverFor(page);
  if(!endpoint)return {ok:false,reason:'no-address'};
  let door;
  try{door=await entry({endpoint,action:'probe',access});}catch(e){return {ok:false,reason:e?.reason??'blocked',step:'https'};}
  if(!isRoomCode(door?.code)||door.path!=='/online/room/'+door.code)return {ok:false,reason:'no-server'};
  const target=new URL(door.path,endpoint).href,samples=[],pings=new Map();
  let ws=null,ready=false,id=0,lost=0,drops=0,refused=null,room=null,connects=0;
  function connect(){
    let link;try{link=openSocket(target);}catch{return;}
    ws=link;ready=false;
    link.onopen=()=>link.send(JSON.stringify({type:'authorize',token:access}));
    link.onmessage=ev=>{
      if(ws!==link)return;let m;try{m=JSON.parse(ev.data);}catch{return;}
      if(m.type==='authorized'){ready=true;connects++;link.send(JSON.stringify({type:'where'}));}
      else if(m.type==='pong'&&pings.has(m.id)){samples.push(now()-pings.get(m.id));pings.delete(m.id);}
      else if(m.type==='where')room=placeName(m.place);
      else if(m.type==='error')refused=m.reason;
    };
    link.onclose=()=>{if(ws!==link)return;ws=null;if(ready)drops++;ready=false;lost+=pings.size;pings.clear();};
    link.onerror=()=>{};
  }
  const openedBy=now()+PROBE.openMs;connect();
  while(!ready&&!refused&&ws&&now()<openedBy&&!stop?.aborted)await sleep(50);
  if(!ready){const old=ws;ws=null;try{old?.close();}catch{}
    return {ok:false,reason:stop?.aborted?'stopped':refused??'blocked',step:'live'};}
  const from=now(),until=from+seconds*1000;let nextRetry=0;
  while(now()<until&&!stop?.aborted){
    const t=now();
    for(const [k,at] of pings)if(t-at>=PROBE.lostMs){pings.delete(k);lost++;}
    if(ready&&ws?.readyState===1){pings.set(++id,t);try{ws.send(JSON.stringify({type:'ping',id}));}catch{}}
    else if(!ws&&t>=nextRetry){nextRetry=t+PROBE.retryMs*4;connect();}
    onProgress({elapsed:(t-from)/1000,...summarize(samples),drops});
    await sleep(PROBE.everyMs);
  }
  const grace=now()+500;while(pings.size&&ready&&now()<grace)await sleep(50);
  lost+=pings.size;
  const old=ws;ws=null;if(old){old.onclose=null;try{old.send(JSON.stringify({type:'done'}));old.close(1000);}catch{}}
  if(stop?.aborted)return {ok:false,reason:'stopped'};
  return {ok:samples.length>0,...(samples.length?{}:{reason:'blocked',step:'live'}),...summarize(samples),lost,drops,connects,seconds,room,entrance:placeName(door.entrance)};
}
