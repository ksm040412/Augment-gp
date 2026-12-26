import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { Miniflare, Log, LogLevel } from 'miniflare';
import { createFrameReader } from '../../online-o0/o1-frames.mjs';
import { WIRE_VERSION } from '../../../js/online/o1-wire.js';
export const wire=WIRE_VERSION;
export const here=dirname(fileURLToPath(import.meta.url));
export const KEY='local-check-only-not-a-real-key';
export const ORIGIN='https://online.test';
export const COMPAT={compatibilityDate:'2026-07-30',compatibilityFlags:['nodejs_compat']};
export async function bundle({entry,contents,alias={}}){
  const r=await build({...(entry?{entryPoints:[resolve(here,entry)]}:{stdin:{contents,resolveDir:here,loader:'js'}}),bundle:true,write:false,format:'esm',
    platform:'neutral',target:'es2024',conditions:['workerd','worker','browser'],external:['node:*','cloudflare:*'],define:{'import.meta.url':'"file:///repo/tools/online-o0/check.mjs"'},
    plugins:[{name:'swap',setup(b){b.onResolve({filter:/.*/},a=>{const hit=alias[a.path];return hit&&!a.importer.includes('/shim-')?{path:resolve(here,hit)}:undefined;});}}]});
  return r.outputFiles[0].text;
}
export async function startOnline({entry='../src/worker.mjs',bindings={ONLINE_ACCESS_KEY:KEY},persist,objects={},https=false,assets,inspectorPort,cf,port=0}={}){
  const script=typeof entry==='string'?await bundle({entry}):entry.script;
  const mf=new Miniflare({modules:true,script,...COMPAT,bindings,durableObjects:{ROOMS:{className:'OnlineRoom',useSQLite:true},LOBBY:{className:'OnlineLobby',useSQLite:true},...objects},
    ...(persist?{durableObjectsPersist:persist}:{}),...(https?{https:true}:{}),...(assets?{assets:{directory:assets,binding:'ASSETS',routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none',not_found_handling:'none'}}}:{}),
    ...(inspectorPort!==undefined?{inspectorPort}:{}),...(cf?{cf}:{cf:false}),log:new Log(LogLevel.ERROR),...(https?{handleRuntimeStdio:quietTls}:{}),host:'127.0.0.1',port,telemetry:{enabled:false}});
  await mf.ready;return mf;
}
// 검사마다 다른 인터넷 주소에서 온 것으로 한다. 반복 제한은 ip를 정해 놓고 따로 본다(doors.test.mjs).
let visitor=0;export const someone=()=>'10.'+(++visitor>>16)+'.'+(visitor>>8&255)+'.'+(visitor&255);
export const enter=(mf,body,{origin=ORIGIN,raw,ip=someone()}={})=>mf.dispatchFetch(ORIGIN+'/online/enter',{method:'POST',body:raw??JSON.stringify(body),
  headers:{'CF-Connecting-IP':ip,...(origin?{Origin:origin}:{})}});
// 키는 연결 시험과 비상 스위치에만 필요하다. 경기 입장은 키 없이 보낸다.
export async function door(mf,body,opt){const r=await enter(mf,{wire,...(['probe','switch'].includes(body.action)?{access:KEY}:{}),...body},opt);return {status:r.status,...await r.json()};}
export async function dial(mf,path,{origin=ORIGIN,key=null,ip=someone()}={}){
  const res=await mf.dispatchFetch(ORIGIN+path,{headers:{Upgrade:'websocket','CF-Connecting-IP':ip,...(origin?{Origin:origin}:{})}});
  if(res.status!==101)return {status:res.status};
  const ws=res.webSocket,messages=[],waits=new Set(),read=createFrameReader();let closed=null;try{ws.binaryType='arraybuffer';}catch{}
  ws.addEventListener('message',e=>{messages.push(read(e.data));for(const f of [...waits])f();});
  ws.addEventListener('close',e=>{closed={code:e.code,reason:e.reason};for(const f of [...waits])f();});
  ws.accept();
  const until=(get,ms=8000,what='')=>new Promise((ok,no)=>{
    const look=()=>{const v=get();if(v){clearTimeout(timer);waits.delete(look);ok(v);}};
    const timer=setTimeout(()=>{waits.delete(look);no(Error('기다림 초과 '+what+': '+messages.slice(-5).map(m=>m.type+(m.reason?':'+m.reason:'')).join(',')+' closed='+JSON.stringify(closed)));},ms);
    waits.add(look);look();
  });
  const peer={status:101,messages,ws,closed:()=>closed,send:m=>ws.send(typeof m==='string'?m:JSON.stringify(m)),
    wait:(f,ms)=>until(()=>messages.find(f),ms,String(f)),ended:ms=>until(()=>closed,ms,'닫힘'),close:()=>{try{ws.close(1000);}catch{}}};
  if(key!==null){peer.send({type:'authorize',token:key});await peer.wait(m=>m.type==='authorized'||m.type==='error');}
  return peer;
}
export async function pair(mf,{aiCount=0}={}){
  const a=await door(mf,{action:'create'});if(a.reason)throw Error(a.reason);
  const host=await dial(mf,a.path);host.send({type:'create',mode:'o1',wire,aiCount});const w1=await host.wait(m=>m.type==='welcome');
  const b=await door(mf,{action:'join',code:a.code}),guest=await dial(mf,b.path);
  guest.send({type:'join',mode:'o1',wire,code:a.code});const w2=await guest.wait(m=>m.type==='welcome');
  return {code:a.code,path:a.path,host,guest,w1,w2};
}
// 살아 있는 화면이 보내는 1.5초 신호를 흉내 낸다.
export function keepAlive(...peers){let id=1e6;const t=setInterval(()=>{for(const p of peers)if(!p.closed())try{p.send({type:'ping',id:++id});}catch{}},1500);return ()=>clearInterval(t);}
// 자체서명 인증서를 브라우저가 한 번씩 거절하며 남기는 줄만 뺀다. 다른 오류는 그대로 보여 준다.
function quietTls(out,err){
  out.pipe(process.stdout,{end:false});let skip=false,rest='';
  err.setEncoding('utf8').on('data',d=>{const lines=(rest+d).split('\n');rest=lines.pop();for(const l of lines){
    if(l.includes('SSLV3_ALERT_CERTIFICATE_UNKNOWN')){skip=true;continue;}
    if(skip&&l.startsWith('stack:')){skip=false;continue;}
    skip=false;if(l)process.stderr.write(l+'\n');}});
}
