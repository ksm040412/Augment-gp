// Uses real localhost HTTP, native Chromium WebSockets, two ephemeral clients and server physics.
// No render/FPS, site deployment, real WAN, proxy policy, or Apple/Safari claim.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
let server=await startO0Server({seed:19}),browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:667,height:320},hasTouch:true});
  const ws=[],errors=[],hits=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/healthz'))hits.push(r.url())});
  page.on('websocket',s=>ws.push(s));
  await page.goto(server.url.replace('ws:','http:')+'/probe');
  const see=(id,part)=>page.waitForFunction(([id,s])=>document.getElementById(id).textContent.includes(s),[id,part],{timeout:20000});
  const status=(s)=>see('state',s),click=id=>page.locator('#'+id).click();
  assert.equal(await page.locator('#endpoint').inputValue(),server.url+'/');
  assert.equal(ws.length,0);assert.equal(hits.length,0);assert.equal(server.rooms.size,0);
  await page.locator('#endpoint').fill('ws://example.invalid/');
  await click('start');await status('루프백');assert.equal(ws.length,0);assert.equal(hits.length,0);
  await page.locator('#endpoint').fill(server.url+'/');
  await page.locator('#access').fill('local-must-not-send');await click('start');await status('암호화된');assert.equal(ws.length,0);
  await page.locator('#access').fill('');
  await click('start');await status('왕복 측정 완료');await see('health','정상');await see('results','응답 12/12');
  const stats=await page.locator('#results').innerText();
  for(const term of ['평균','중앙값','p95','최대','연속 RTT 차이 평균'])assert.ok(stats.includes(term));
  assert.equal(ws.length,1);assert.equal(server.rooms.size,0);
  const before=ws.length;
  await click('room-test');await status('임시 시험실 주행 중');
  const r=[...server.rooms.values()][0];assert.equal(r.order.length,8);await status('시험실 측정 완료');await see('room','서버 물리');
  const roomMeter=await page.locator('#room').innerText();
  assert.match(roomMeter,/물리 [0-9.]+ Hz/);assert.match(roomMeter,/스냅샷 [0-9.]+ Hz/);
  assert.match(roomMeter,/서버 수신 [1-9]\d* B/);assert.match(roomMeter,/송신 [1-9]\d* B/);
  assert.equal(server.rooms.size,0); // explicit normal diagnostic end
  assert.equal(r.receipts.length,8);assert.ok(r.counters.steps>0);assert.equal(ws.length-before,2); // same browser, no real second human
  await click('retest');await status('임시 시험실 주행 중');
  assert.notEqual([...server.rooms.values()][0].runId,r.runId);await click('stop');await status('사용자가');
  assert.equal(server.rooms.size,0);
  await page.route('**/healthz',route=>route.fulfill({status:503,body:'offline'}));
  await click('start');await see('health','503');await status('왕복 측정 완료');await see('results','응답 12/12');
  await page.unroute('**/healthz');
  await click('start');await status('연결 성공');await click('stop');await status('사용자가');assert.equal(await page.locator('#stop').isDisabled(),true);
  // Real server shutdown and restart on same port; only a user click reconnects.
  const port=Number(new URL(server.url).port);
  await click('start');await status('연결 성공');const count=ws.length;
  await server.close();server=null;await status('연결 끊김');assert.equal(ws.length,count);
  server=await startO0Server({port});
  await click('start');await status('왕복 측정 완료');await see('history','수동 재연결');
  assert.ok(await page.locator('#history li').count()<=12);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log('PASS: native localhost HTTP/WS probe; no load-time requests, invalid WS/key rejected, 12 RTT replies, independent health failure, AI6 + two in-page peers with real room rates/bytes, manual cancel, disconnect and reconnect. 667×320 Chromium layout; not two physical devices/WAN.');
  console.log(stats);console.log(roomMeter);
}finally{await browser?.close();await server?.close()}
