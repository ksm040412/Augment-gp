// Trusted Playwright Linux WebKit taps, not native iOS or true multitouch.
// Set AGP_INPUT_TARGET to test this exact harness against another checkout.
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { startServer, BASE }=await import(process.env.AGP_INPUT_TARGET
  ?pathToFileURL(resolve(process.env.AGP_INPUT_TARGET,'tools/serve.mjs')).href:'../tools/serve.mjs');
const {webkit}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const base=`http://127.0.0.1:${server.address().port}${BASE}`;
const browser=await webkit.launch();
const failures=[];
try{
 console.log('Linux WebKit',browser.version());
 for(const [query,key,pause] of [['?race=1','__agp','#pause'],['?view=3d&race=1&art=classic&dpr=1','__agp3d','#view3d-pause']]){
   const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
   if(query.includes('race=1'))await installStage2TrackOnly(page);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   try{
     await page.goto(base+query);
     await page.waitForFunction(k=>{
       const s=window[k]?.snapshot();
       return k==='__agp3d'?s?.status==='running'||s?.status==='failed':s?.loaded;
     },key,{timeout:25000});
     const state=()=>page.evaluate(k=>k==='__agp3d'?window[k].snapshot().drive:window[k].snapshot(),key);
     assert.ok(await state(),key+' app did not start');
     const first=await page.evaluate(()=>visualViewport.scale);
     for(const [name,steer] of [['left',-1],['right',1]]){
       const arrow=page.locator(`[data-control="${name}"]`),r=await arrow.boundingBox();
       await arrow.evaluate((n,k)=>{
         window.__taps=[];
         n.addEventListener('pointerdown',e=>{
           const snapshot=window[k].snapshot(),d=k==='__agp3d'?snapshot.drive:snapshot;
           window.__taps.push([e.isTrusted,e.pointerType,d.input.steer]);
         });
       },key);
       for(const at of [.5,.23,.77])for(let i=0;i<2;i++)await page.touchscreen.tap(r.x+r.width*at,r.y+r.height/2);
       assert.deepEqual(await page.evaluate(()=>window.__taps),Array.from({length:6},()=>[true,'touch',steer]));
     }
     assert.deepEqual(await page.evaluate(()=>[getSelection()?.toString()||'',visualViewport.scale]),['',first]);
     assert.deepEqual((await state()).input,{steer:0,throttle:0,brake:0});
     console.log(key,'trusted centre/edge double taps 12/12, no DOM selection or page zoom');
     const btn=page.locator(pause);
     await btn.evaluate((n,k)=>{
       const child=document.createElement('span');child.textContent=n.textContent;n.replaceChildren(child);
       const paused=()=>{const s=window[k].snapshot();return (k==='__agp3d'?s.drive:s).paused;};
       window.__pauseEvents=[];
       for(const type of ['pointerdown','pointerup','click'])n.addEventListener(type,e=>{
         window.__pauseEvents.push([type,e.pointerType??null,e.isTrusted,paused()]);
       });
     },key);
     const tap=async selector=>{const r=await page.locator(selector).boundingBox();await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);};
     const readEvents=()=>page.evaluate(()=>window.__pauseEvents);
     await tap(pause+' span'); // must hit a nested target on the first tap
     await page.waitForFunction(()=>window.__pauseEvents.some(x=>x[0]==='click'),null,{timeout:3000});
     const trace=await readEvents();
     console.log(key,'first nested real tap',JSON.stringify(trace));
     if(!(await state()).paused){
       failures.push(key+' toggled pause back off on compatibility click');
       if(key==='__agp3d'){
         await tap('#view3d-view');await tap('#view3d-rear-toggle');
         console.log(key,'shared controls after one trusted tap',
           await page.evaluate(()=>window.__agp3d.snapshot().view),
           await page.locator('#view3d-rear-toggle').getAttribute('aria-pressed'));
       }
       continue;
     }
     assert.deepEqual(trace.map(x=>[x[0],x[3]]),[['pointerdown',false],['pointerup',true],['click',true]]);
     // Real mouse immediately after a touch, followed by two quick distinct touch taps.
     await btn.click();
     assert.equal((await state()).paused,false);
     assert.ok((await readEvents()).some(x=>x[0]==='pointerdown'&&x[1]==='mouse'&&x[2]));
     await tap(pause);assert.equal((await state()).paused,true);
     await tap(pause);assert.equal((await state()).paused,false);
     const legacy=await btn.evaluate((n,k)=>{
       const snap=()=>{const s=window[k].snapshot();return k==='__agp3d'?s.drive:s;};
       const child=document.createElement('span');child.textContent=n.textContent;n.replaceChildren(child);
       const gas=document.querySelector('[data-control="throttle"]');
       const emit=(target,type,id)=>{
         const r=target.getBoundingClientRect();
         target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:'touch',clientX:r.x+r.width/2,clientY:r.y+r.height/2}));
       };
       emit(gas,'pointerdown',37);
       const throttle=snap().input.throttle;
       emit(child,'pointerdown',38);emit(child,'pointerup',38);
       const afterUp=snap().paused;
       child.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,cancelable:true}));
       const afterLegacyClick=snap().paused;
       emit(gas,'pointerup',37);
       return {throttle,afterUp,afterLegacyClick,released:snap().input.throttle};
     },key);
     assert.deepEqual(legacy,{throttle:1,afterUp:true,afterLegacyClick:true,released:0});
     await btn.focus();await page.keyboard.press('Enter');
     assert.equal((await state()).paused,false);
     if(key==='__agp3d'){
       // Both shared consumers used actual touch before the compatibility click.
       await tap('#view3d-view');assert.equal(await page.evaluate(()=>window.__agp3d.snapshot().view),'cockpit');
       await tap('#view3d-rear-toggle');assert.equal(await page.locator('#view3d-rear-toggle').getAttribute('aria-pressed'),'true');
     }
     assert.deepEqual(errors,[]);
     console.log(key,'native nested pause / actual immediate mouse / two rapid taps / synthetic nested multitouch / keyboard PASS');
   }finally{await page.close();}
 }
 assert.deepEqual(failures,[]);
}finally{await browser.close();server.close();}
