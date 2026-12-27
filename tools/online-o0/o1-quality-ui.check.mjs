// Actual page, two real loopback WS seats. No WebGL: substitute only the view for a deterministic
// 30Hz submit callback; this checks wiring / reset / export, not device performance.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startO0Server({seed:73});
let browser,peer;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM});
  const page=await browser.newPage({viewport:{width:667,height:320}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/js/online/o1-view.js',r=>r.fulfill({contentType:'application/javascript',body:
    'export async function createO1View({trackId,onRenderSubmitted,readFrame}){const i=setInterval(()=>{const t=performance.now();readFrame(t);onRenderSubmitted(t);},33);return {trackId,setPhase(){},setRival(){},clearInput(){},setIdle(){},setFinishClock(){},dispose(){clearInterval(i);},stats(){return {frames:0}}}}'}));
  await page.goto(server.url.replace('ws:','http:')+'/online-o1.html?lab=1&check=1');
  await page.getByText('주행 진단 결과',{exact:true}).click();await page.locator('#o1-quality-panel [data-close]').click();
  await page.locator('#o1-create').click();await page.waitForFunction(()=>window.__agpO1?.snapshot().connected);
  const room=[...server.rooms.values()][0];peer=await connectProbe(server.url);peer.send({type:'join',mode:'o1',code:room.code});
  await peer.wait(m=>m.type==='welcome');peer.send({type:'ready'});
  await page.locator('#o1-ready').click();const pick=await peer.wait(m=>m.type==='stage');
  peer.send({type:'pick',slot:0,seq:1,revision:pick.revision});await page.locator('#o1-select [data-slot="1"]').click();
  await page.waitForFunction(()=>window.__agpO1.snapshot().quality.view.arrivalIntervalsMs.n>=10);
  await sleep(1250);await page.locator('#o1-quality').click();
  const sel='#o1-quality-panel';
  const txt=await page.locator(sel+' [data-values]').textContent();
  assert.match(txt,/화면 제출 [0-9]/);assert.match(txt,/서버 물리 [0-9]/);
  const q=await page.evaluate(()=>window.__agpO1.snapshot().quality);
  assert.ok(q.view.submissionFps<45&&q.view.submissionFps>10);assert.ok(q.rttMs.n>0);
  assert.ok(q.server.physicsHz>0&&q.server.snapshotHz>0&&q.view.snapshots>0);
  assert.equal(JSON.stringify(q).includes(room.code),false);assert.equal(JSON.stringify(q).includes(room.seats[0].token),false);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('unavailable')}}}));
  await page.locator(sel+' [data-copy]').click();
  assert.equal(JSON.parse(await page.locator(sel+' textarea').inputValue()).format,'agp-online-diagnostic-1');
  await page.locator(sel+' [data-close]').click();assert.equal(await page.locator(sel).isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS 667x320 diagnostic page / loopback: lobby and drive triggers, server + RTT + submitted intervals, credential-free fallback export. Mock draw loop, not GPU FPS.');
}finally{if(peer)await peer.close();await browser?.close();await server.close();}
