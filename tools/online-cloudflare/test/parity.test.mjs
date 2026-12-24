import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare } from 'miniflare';
import { bundle, COMPAT } from './helpers.mjs';
import { CASES, compare, parityRun } from './parity-run.mjs';
const script=await bundle({contents:`import {parityRun} from './parity-run.mjs';export default {async fetch(r){return Response.json(parityRun(await r.json()));}};`});
const mf=new Miniflare({modules:true,script,...COMPAT,telemetry:{enabled:false},cf:false});after(()=>mf.dispose());
// V8 판이 달라 Math.atan2·Math.sin의 마지막 자리가 다를 수 있다(CLAUDE.md 2-2a). 틱·순위·카드·포인트는 완전히 같아야 하고
// 위치는 1mm, 완주 시각은 1ms 안이어야 한다. 완전히 같은 비트라고 주장하지 않는다.
function sameResult(a,b){
  if(!a||!b)return assert.deepEqual(a,b);
  assert.equal(a.pointsTotal,b.pointsTotal);assert.equal(a.entries.length,b.entries.length);
  a.entries.forEach((e,i)=>{for(const k of new Set([...Object.keys(e),...Object.keys(b.entries[i])])){
    if(typeof e[k]==='number'&&!Number.isInteger(e[k]))assert.ok(Math.abs(e[k]-b.entries[i][k])<1e-3,k);else assert.deepEqual(e[k],b.entries[i][k],k);}});
}
for(const c of CASES)test('Node와 workerd 비교 '+JSON.stringify(c),async t=>{
  const a=JSON.parse(JSON.stringify(parityRun(c))),b=await (await mf.dispatchFetch('http://check/',{method:'POST',body:JSON.stringify(c)})).json(),d=compare(a,b);
  t.diagnostic(JSON.stringify({node:a.tick,workerd:b.tick,phase:a.phase,samples:d.samples,worstDifference:d.worst,firstDifferentTick:d.first}));
  assert.equal(a.tick,b.tick,'끝난 틱');sameResult(a.result,b.result);assert.deepEqual(a.receipts,b.receipts,'카드');
  assert.ok(d.worst<1e-3,'위치·속도 차이 '+d.worst+' (처음 '+d.first+'틱)');
  if(!c.scripted)assert.equal(a.phase,'FINISHED');
});
