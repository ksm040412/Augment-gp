// Optional independent browser API smoke. Pages are isolated Chromium contexts;
// the actual localhost probe page runs browser-native WS via Playwright. No actual WAN or WSS tested.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import { startO0Server } from './server.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');
const server=await startO0Server({seed:19});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox']});
  const probeTab=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
  await probeTab.goto(server.url.replace('ws:','http:')+'/probe');
  await probeTab.getByRole('button',{name:'연결 확인'}).click();
  await probeTab.waitForFunction(()=>document.querySelector('#results').textContent.includes('응답 12/12'),{},{timeout:15000});
  console.log((await probeTab.locator('#results').innerText()).split('\n').slice(-2).join(' / '));
  await probeTab.close();
  const pages=[];
  for(let i=0;i<2;i++){
    const ctx=await browser.newContext(i?{viewport:{width:1194,height:834},hasTouch:true}:{viewport:{width:1366,height:768}});
    const p=await ctx.newPage();pages.push(p);
    await p.goto(server.url.replace('ws:','http:')+'/probe');
    await p.evaluate(async url=>{
      const ws=new WebSocket(url),rows=[];window.probe={ws,rows};
      ws.addEventListener('message',e=>rows.push(JSON.parse(e.data)));
      await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=()=>reject(Error('browser WS open'));});
    }, server.url);
  }
  const send=(i,msg)=>pages[i].evaluate(m=>probe.ws.send(JSON.stringify(m)),msg);
  const take=async(i,type)=>{
    const handle=await pages[i].waitForFunction(t=>probe.rows.find(r=>r.type===t),type,{timeout:5000});
    return handle.jsonValue();
  };
  await send(0,{type:'create',aiCount:6});const a=await take(0,'welcome');
  await send(1,{type:'join',code:a.code});const b=await take(1,'welcome');
  assert.notEqual(a.carId,b.carId);
  await Promise.all([0,1].map(i=>send(i,{type:'ready'})));
  const st=await Promise.all([0,1].map(i=>take(i,'stage')));
  assert.ok(st.every(s=>s.stage==='START_PICK'&&s.offers.length===3));
  assert.equal(st[0].deadline,st[1].deadline);
  await Promise.all([0,1].map(i=>send(i,{type:'pick',seq:st[i].seq,slot:i})));
  const snaps=await Promise.all(pages.map(p=>p.waitForFunction(()=>probe.rows.find(r=>r.type==='snapshot'&&r.tick>3)) .then(h=>h.jsonValue())));
  assert.ok(snaps.every(s=>s.cars.length===8));
  console.log('PASS: two isolated local Chromium contexts (desktop + tablet-sized), distinct seats; simultaneous common stage; 8-car snapshots after picks. No rendering/FPS or external WSS claim.');
}finally{if(browser)await browser.close();await server.close();}
