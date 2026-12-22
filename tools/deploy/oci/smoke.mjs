// Local-only smoke of the reviewed server config; never contacts DNS or OCI.
// Optional first argument: Node binary (or local ARM emulation wrapper).
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {get} from 'node:http';
import {createRequire} from 'node:module';
const {WebSocket}=createRequire(new URL('../../online-o0/package.json',import.meta.url))('ws');
const root=fileURLToPath(new URL('../../../',import.meta.url));
const host='oci-preview.invalid',origin='https://'+host,key=randomBytes(32).toString('hex');
const child=spawn(process.argv[2]||process.execPath,['--input-type=module','-e',
  "import {startO0Server} from './tools/online-o0/server.mjs';import {readO0Env} from './tools/online-o0/config.mjs';"+
  "const s=await startO0Server(readO0Env()); console.log(JSON.stringify({url:s.url,arch:process.arch}));"+
  "process.on('SIGTERM',()=>s.close().then(()=>process.exit(0)));"],
  {cwd:root,env:{...process.env,PORT:'0',O0_BIND_HOST:'127.0.0.1',O0_PUBLIC_ORIGIN:origin,O0_ALLOWED_ORIGINS:'',O0_ACCESS_TOKEN:key,O1_ENABLED:'1'},stdio:['ignore','pipe','inherit']});
const closed=once(child,'exit');
let socket;
async function deadline(p,ms,stage){let id;try{return await Promise.race([p,new Promise((_,no)=>{id=setTimeout(()=>no(Error('timeout: '+stage)),ms);})]);}finally{clearTimeout(id);}}
try{
  const lines=createInterface({input:child.stdout});const [ready]=await deadline(Promise.race([once(lines,'line'),closed.then(()=>{throw Error('server exited before ready');})]),12000,'server');
  const {url,arch}=JSON.parse(ready),base=url.replace(/^ws:/,'http:');
  for(const path of ['/healthz','/probe','/online-o1.html']){
    const [status,body]=await new Promise((resolve,reject)=>{
      get(base+path,{headers:{Host:host},signal:AbortSignal.timeout(5000)},r=>{let txt='';r.setEncoding('utf8');r.on('data',c=>txt+=c);r.on('end',()=>resolve([r.statusCode,txt]));}).on('error',reject);
    });assert.equal(status,200,path);assert.ok(!body.includes(key));if(path==='/healthz')assert.equal(JSON.parse(body).mode,'external');
  }
  // Loopback model of the TLS-terminating proxy's trusted headers, NOT a public WSS/TLS test.
  socket=new WebSocket(url,{origin,headers:{Host:host,'X-Forwarded-Proto':'https'}});
  await deadline(once(socket,'open'),5000,'upgrade');
  const msg=async(payload)=>{const pending=deadline(once(socket,'message'),5000,payload.type);socket.send(JSON.stringify(payload));return JSON.parse((await pending)[0]);};
  assert.equal((await msg({type:'authorize',token:key})).type,'authorized');
  assert.equal((await msg({type:'ping',id:1})).type,'pong');
  console.log('PASS',arch,'/healthz, /probe, /online-o1.html, loopback upgrade/auth/pong; no external traffic');
}finally{socket?.terminate();child.kill('SIGTERM');await Promise.race([closed,wait(3000,undefined,{ref:false}).then(()=>child.kill('SIGKILL'))]);}
