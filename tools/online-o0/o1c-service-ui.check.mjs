// Focused UI transaction, not a driving benchmark. Use the real local socket, seat,
// pick ledger and repair transaction. Stage/lap and one damaged panel are fixtures;
// only the 3D view is stubbed to keep this test independent of GPU setup speed.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {applyDamage,damageOf} from '../../js/sim/damage.js';
import {readRepair} from '../../js/sim/damage-recovery.js';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startO0Server({manual:true,seed:73});
let browser;
async function wait(fn){for(let i=0;i<200;i++){if(fn())return;await sleep(20);}throw Error('room did not reach expected state');}
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM});
  const page=await browser.newPage({viewport:{width:667,height:320}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/js/online/o1-view.js',r=>r.fulfill({contentType:'application/javascript',body:
    'export async function createO1View({trackId,onRenderSubmitted}){setTimeout(()=>onRenderSubmitted(performance.now()));return {trackId,setPhase(){},setRival(){},setSignal(){},setIdle(){},setFinishClock(){},clearInput(){},dispose(){},stats(){return {}}}}'}));
  await page.goto(server.url.replace('ws:','http:')+'/online-o1.html?lab=1&check=1');
  await page.locator('#o1-create').click();
  const code=page.locator('#o1-room-code');await code.waitFor({state:'visible'});
  const room=server.rooms.get((await code.textContent()).replace('-','')),seat=room.seats[0],peer=room.add(()=>{});
  assert.ok(peer);room.handle(peer,{type:'ready'});
  await page.locator('#o1-ready').click();
  await page.locator('#o1-select [data-slot="0"]').click();
  await wait(()=>room.decisions.has(seat.carId));room.handle(peer,{type:'pick',seq:1,slot:0});
  assert.equal(room.phase,'RACING');
  assert.ok(applyDamage(room.race,seat.carId,'frontWing',50));
  // An official full-lap run belongs to the physics suite. Open the actual second
  // offer under controlled clock/geometry for this focused UI transaction.
  room.open(performance.now());assert.equal(room.seq,2);
  const button=page.locator('#o1-service-button');await button.waitFor();
  const cards=await page.locator('[data-slot]').allTextContents();
  assert.equal(await page.locator('#o1-service-preview').innerText(),'프론트 윙 50 → 20');
  assert.equal(await button.innerText(),'긴급 수리 · 리롤 1회 사용');
  const budget=room.deck.cars[seat.carId].remainingRerolls;
  await button.click();await wait(()=>readRepair(room.race,seat.carId).emergencyUses===1);
  await page.waitForFunction(()=>document.getElementById('o1-service-button').disabled&&document.getElementById('o1-condition').dataset.worst==='20');
  assert.equal(await page.locator('#o1-rolls').innerText(),'리롤 '+(budget-1)+'회');
  assert.match(await button.innerText(),/이번 선택에서 사용함/);
  assert.deepEqual(await page.locator('[data-slot]').allTextContents(),cards);
  assert.equal(await page.locator('#o1-repair-history').textContent(),'긴급 수리 · 프론트 윙 50 → 20');
  const wsPeer=room.seats[0];assert.equal(wsPeer,seat);
  // Simulate actual tab-side transport cutoff while frozen on the same pick.
  await page.context().setOffline(true);await wait(()=>!wsPeer.send);
  await page.context().setOffline(false); // 버튼 없이 자동으로 돌아온다
  await page.waitForFunction(()=>window.__agpO1.snapshot().connected&&document.getElementById('o1-condition').dataset.worst==='20'&&document.getElementById('o1-service-button').disabled);
  assert.equal(room.seats[0],seat);
  assert.equal(await page.locator('#o1-rolls').innerText(),'리롤 '+(budget-1)+'회');
  assert.equal(damageOf(room.race,seat.carId).parts.frontWing,20);
  assert.equal(readRepair(room.race,seat.carId).history.filter(e=>e.type==='emergency').length,1);
  assert.deepEqual(await page.locator('[data-slot]').allTextContents(),cards);
  assert.deepEqual(errors,[]);
  console.log('Real local WebSocket + 667×320 Chromium pick UI (3D view stub, controlled LAP_3_PICK): displayed 50→20, 1 reroll debited, candidates unchanged; reconnect into same locked-out repair, exactly one receipt.');
}finally{await browser?.close();await server.close();}
