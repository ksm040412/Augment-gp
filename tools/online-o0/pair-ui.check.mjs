// Each independent Chromium process drives the same /probe controls as a real device.
// Local browser/network observations only, not a WAN, Safari or manual driving result.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startO0Server({seed:59}),url=server.url.replace('ws:','http:');
const browsers=[];
try{
  const pages=[],errors=[],sockets=[],evidence=[new Map(),new Map()];
  for(const [i,size] of [[667,320],[1194,834]].entries()){
    const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox']});browsers.push(browser);
    const ctx=await browser.newContext({viewport:{width:size[0],height:size[1]},hasTouch:i===0});
    const p=await ctx.newPage();pages.push(p);
    p.on('pageerror',err=>errors.push(err.message));
    p.on('websocket',ws=>{sockets.push(ws);ws.on('framereceived',frame=>{
      const m=JSON.parse(frame.payload);if(m.type==='snapshot'&&m.tick>0)evidence[i].set(m.tick,m);
    });});
    await p.goto(url+'/probe');assert.equal(await p.locator('#pair-ready').isDisabled(),true);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  assert.equal(sockets.length,0);
  const [a,b]=pages,click=(p,id)=>p.locator('#'+id).click(),
    see=(p,id,text)=>p.waitForFunction(([id,text])=>document.getElementById(id).textContent.includes(text),[id,text],{timeout:12000}),
    pick=(p,slot)=>p.locator('#pair-picks button').nth(slot).click();
  await a.locator('#pair-create').tap();await see(a,'pair-label','방장');const code=await a.locator('#pair-code').inputValue();
  assert.match(code,/^[2-9A-HJKMNP-TV-Z]{8}$/);
  await b.locator('#pair-code').fill(code);await click(b,'pair-join');await see(b,'pair-label','참가자');
  assert.equal(await b.locator('#pair-end').isDisabled(),true);
  await see(a,'pair-peers','상대 기기');await see(b,'pair-peers','상대 기기');assert.equal(sockets.length,2);
  await Promise.all(pages.map(p=>click(p,'pair-ready')));
  await Promise.all(pages.map(p=>see(p,'pair-count','START_PICK')));
  await see(b,'pair-owned','남은 리롤 4');
  await b.locator('#pair-picks button').filter({hasText:'리롤'}).first().click();await see(b,'pair-owned','남은 리롤 3');
  const chosen=(await b.locator('#pair-picks button').nth(1).innerText()).split(' ')[0];
  await pick(b,1);await see(b,'pair-count','선택 확정');await click(b,'pair-drop');
  await see(a,'pair-peers','상대 기기 '+server.rooms.get(code).seats[1].carId+' · 끊김');
  await pick(a,0);await see(a,'pair-owned','확정 1회');
  await click(b,'pair-resume');await see(b,'state','재접속 성공');
  await see(b,'pair-owned',chosen);await see(b,'pair-owned','남은 리롤 3');await see(b,'pair-owned','확정 1회');
  await Promise.all(pages.map(p=>see(p,'pair-race','RACING')));
  await Promise.all(pages.map(p=>see(p,'pair-peers','기기 보고')));
  await a.waitForFunction(()=>document.querySelector('#pair-peers').textContent.match(/기기 보고/g)?.length===2);
  await see(a,'room','서버 물리');await a.waitForFunction(()=>/물리 [0-9.]+ Hz/.test(document.querySelector('#room').textContent));
  const common=[...evidence[0].keys()].find(t=>evidence[1].has(t));assert.ok(common>0);
  assert.deepEqual(evidence[0].get(common),evidence[1].get(common));
  const room=server.rooms.get(code);assert.equal(room.receipts.length,8);
  await a.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:url});await click(a,'copy-report');await see(a,'copy-note','복사했습니다');
  const report=await a.evaluate(()=>navigator.clipboard.readText());for(const text of ['RTT 평균','p95','물리','수신','송신','상대 기기'])assert.ok(report.includes(text));
  assert.equal(report.includes(code),false);for(const seat of room.seats)assert.equal(report.includes(seat.token),false);
  const measured=await a.locator('#room').innerText();
  await click(a,'pair-end');await Promise.all(pages.map(p=>see(p,'state','정상 종료')));assert.equal(server.rooms.size,0);
  await click(a,'retest');await see(a,'pair-label','방장');const second=await a.locator('#pair-code').inputValue();
  assert.notEqual(server.rooms.get(second).runId,room.runId);await see(a,'room','참가자 연결 끊김 0회');
  await see(a,'pair-owned','확정 0회');await click(a,'pair-end');await see(a,'state','정상 종료');assert.equal(server.rooms.size,0);
  await click(b,'retest');assert.equal(await b.locator('#pair-code').inputValue(),'');assert.equal(await b.locator('#pair-create').isDisabled(),false);
  assert.equal(errors.length,0);console.log('PASS two independent Chromium processes (667×320 touch / 1194×834) on loopback: manual create/join/ready/pick, one reroll, disconnect during locked pick, resume after other device committed, one private receipt and remaining rerolls, both devices report RTT and identical 8-car snapshot at tick '+common+', copy without code/token, immediate independent new room.');console.log(measured);
}finally{await Promise.all(browsers.map(b=>b.close()));await server.close()}
