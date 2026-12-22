// Real committed service worker; a new Chromium process reopens the game with our test
// HTTP server closed. No asset routing, synthetic response or online cache warm-up for the garage.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const profile=await mkdtemp(join(tmpdir(),'agp-driver-offline-'));
const server=await startServer(),url='http://127.0.0.1:'+server.address().port+BASE;
const open=()=>chromium.launchPersistentContext(profile,{executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'],viewport:{width:844,height:390},hasTouch:true});
let ctx;
try{
 ctx=await open();let p=ctx.pages()[0];await p.goto(url+'app.html');await p.click('#save');
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('오프라인 준비 완료'),null,{timeout:120000});
 await ctx.close();ctx=null;server.closeAllConnections();await new Promise(r=>server.close(r));
 ctx=await open();await ctx.setOffline(true);p=ctx.pages()[0];const errs=[];
 p.on('pageerror',e=>errs.push(e.message));const sw=new Set();p.on('response',r=>{if(r.fromServiceWorker())sw.add(new URL(r.url()).pathname);});
 await p.goto(url+'garage.html');
 await p.waitForFunction(()=>window.garageMetrics?.()?.driver?.detail==='garage'&&window.garageMetrics().frames>0,null,{timeout:60000});
 await p.locator('[data-preset="driver"]').evaluate(n=>n.click());await p.waitForFunction(()=>window.garageMetrics().camera.preset==='driver');
 const m=await p.evaluate(()=>window.garageMetrics());
 for(const path of ['garage.html','art/ag07/garage-driver.glb','js/render/3d/ag07-garage-driver.js'])assert.ok(sw.has(BASE+path),path+' must be served by the offline worker');
 assert.deepEqual(errs,[]);console.log('PASS offline after browser restart + HTTP server shutdown, actual driver mesh/helmet on',m.seatedHelmet,'tris',m.triangles,'driver',JSON.stringify(m.driver));
}finally{await ctx?.close();server.closeAllConnections();if(server.listening)await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true});}
