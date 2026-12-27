// 다른 경기를 먼저 달리지 않은 새 프로세스에서, 코스 자료부터 같은 수학 함수로 만들어 Node와 workerd가 비트까지 같은지 본다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare } from 'miniflare';
import { bundle, COMPAT } from './helpers.mjs';
import { FRESH_CASES, compare, parityRun } from './parity-run.mjs';
const script=await bundle({contents:`import {parityRun} from './parity-run.mjs';export default {async fetch(r){return Response.json(parityRun(await r.json()));}};`});
const mf=new Miniflare({modules:true,script,...COMPAT,telemetry:{enabled:false},cf:false});after(()=>mf.dispose());
for(const c of FRESH_CASES)test('Node와 workerd 비트 비교 '+JSON.stringify(c),async t=>{
  const a=JSON.parse(JSON.stringify(parityRun(c))),b=await (await mf.dispatchFetch('http://check/',{method:'POST',body:JSON.stringify(c)})).json(),d=compare(a,b);
  t.diagnostic(JSON.stringify({node:a.tick,workerd:b.tick,samples:d.samples,worstDifference:d.worst,firstDifferentTick:d.first}));
  assert.equal(a.phase,'FINISHED');assert.equal(a.tick,b.tick);assert.equal(a.trace.length,b.trace.length);
  assert.equal(d.worst,0,'비트까지 같아야 한다');assert.deepEqual(a.result,b.result);assert.deepEqual(a.receipts,b.receipts,'카드');
});
