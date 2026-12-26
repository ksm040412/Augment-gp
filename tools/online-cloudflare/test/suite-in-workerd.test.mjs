// 기존 온라인 서버 검사 파일을 고치지 않고 workerd 안에서 그대로 실행한다.
// Node의 http/https 서버, 파일 서버, 자식 프로세스가 대상인 검사는 여기서 뺀다. 같은 내용은 worker.test.mjs가 배포 묶음으로 검사한다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare } from 'miniflare';
import { bundle, COMPAT } from './helpers.mjs';
const NODE_ONLY=new Map([
  ['o1-authority','drive HTTP entry/asset allowlist and off switch leave O0 probe and health usable'],
]);
const files=['diagnostic','final-snapshot','o1-authority','o1-contact-authority','o1-motion','o1-session','reconnect','render-config','telemetry','wire','o1-input','o1-entry','o1-wire','o1-grid','o1-grid-race','o1-grid-idle','o1-retire','o1-human-laps','o1m2-plan','o1m2-select','o1m2-rules-1','o1m2-rules-2','o1m2-rules-3','o1m2-rules-4','o1m22-settings','o1m22-same','o1m22-circuits-10','o1m22-circuits-7','o1m22-circuits-4','o1-friends','o1-wait','o1-auto-quality'];
const running=[];after(()=>Promise.all(running.map(m=>m.dispose())));
for(const file of files)test('workerd · '+file,async t=>{
  const script=await bundle({contents:`import {runAll} from './shim-test.mjs';import '../../online-o0/${file}.test.mjs';
    export default {async fetch(){return Response.json(await runAll());}};`,
    alias:{'node:test':'shim-test.mjs','./server.mjs':'shim-server.mjs','node:fs':'shim-fs.mjs'}});
  const mf=new Miniflare({modules:true,script,...COMPAT,telemetry:{enabled:false},cf:false});running.push(mf);
  const rows=await (await mf.dispatchFetch('http://check/')).json();
  assert.ok(rows.length);
  for(const r of rows)await t.test(r.name,{skip:NODE_ONLY.get(file)===r.name?'Node HTTP 서버 전용':false},()=>assert.ok(r.ok,r.error));
});
