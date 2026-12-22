// DOM/layout fixture only: actual O1 HTML, CSS and HUD renderer, no simulated drive,
// no WebGL or seat. This is not a two-device or physical Safari performance test.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startO0Server({manual:true});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM});
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.url.replace('ws:','http:')+'/online-o1.html');
  await page.locator('#o1-service-button').waitFor({state:'attached'});
  await page.evaluate(async()=>{
    const {mountO1Condition}=await import('./js/online/o1-condition.js');
    document.getElementById('o1-lobby').hidden=true;
    document.getElementById('o1-stage').dataset.rendered='layout-fixture';
    const hud=mountO1Condition(document.getElementById('o1-condition'));
    hud({damage:[72.2,0,1,0],spinning:true,repair:{remainingMeters:659.9,autoCount:3,emergencyUses:1,
      last:{type:'emergency',part:'frontWing',before:100,after:70}}});
  });
  for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
    await page.setViewportSize({width,height});
    const summary=page.locator('#o1-condition summary');
    await summary.click();
    const overlaps=await page.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect(),d=box('.condition-details');
      const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
      return {
        inside:d.left>=0&&d.right<=innerWidth&&d.top>=0&&d.bottom<=innerHeight&&d.width>0&&d.height>0,
        blocked:['#o1-map','#o1-rear','.speed-unit','.pedals','.steering'].filter(s=>overlap(d,box(s))),
        text:document.querySelector('#o1-damage-summary').textContent,
        remaining:document.querySelector('#o1-repair-summary').textContent
      };
    });
    assert.equal(overlaps.inside,true,'outside '+width+'x'+height);assert.deepEqual(overlaps.blocked,[]);
    assert.equal(overlaps.text,'스핀 · 프론트 윙 심각 72.2');assert.equal(overlaps.remaining,'클린 수리까지 660 m');
    await summary.click();
    console.log(width+'×'+height+' · condition/repair readable; expanded HUD inside viewport, no instrument/pedal intersection');
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close();}
