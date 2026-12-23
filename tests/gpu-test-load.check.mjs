import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {within} from '../js/gpu-test/metrics.js';
import {deadline,disposeScene} from './helpers/gpu-deadline.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});const results=[];
try{
 const p=await browser.newPage({viewport:process.env.AGP_GPU_SMALL==='1'?{width:667,height:320}:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'});
 p.on('pageerror',e=>console.log('pageerror',e.message));p.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 await p.goto(site.url+'gpu-test-frame.html?view=3d&race=1&track=harbor-ring&cam=tcam&rear=1&sound=0&launchSeed=59&seasonSeed=9&scan=1');
 await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
 const base=await deadline(p.evaluate(()=>__gpuBenchFrame.scanAt(1/3,'tcam')),90000,'Load rear refresh');console.log('BASE',base.tris,base.calls);
 const tasks=process.env.AGP_GPU_CASE?JSON.parse(process.env.AGP_GPU_CASE):[...([1000000,2000000,3000000,4500000,6000000,8000000].map(t=>['tri',t,0])),...([400,600,900,1300].map(c=>['draw',1000000,c])),['combined',5600000,910]];
 let triExtraCalls=null;
 for(const [kind,tri,calls] of tasks){
   const r=await deadline(p.evaluate(async ([k,t,c,cap])=>__gpuBenchFrame.sampleLoad(k,t,c,cap),[kind,tri,calls,kind==='tri'&&tri===1000000]),300000,'Load calibration '+kind+' '+tri+' '+calls);
   console.log(JSON.stringify({kind,tri,calls,actualTris:r.tris,actualCalls:r.calls,extra:r.extra,base:r.base,mirror:r.rear}));
   assert.ok(r.rear&&r.model==='race-car'&&r.mounted===8);assert.ok(within(r.tris,tri));
   if(calls)assert.ok(within(r.calls,calls));
   assert.ok(Object.keys(r.extra.mix).length===8&&r.extra.unique>0&&r.extra.repeated>0);
   if(kind==='tri'){triExtraCalls??=r.extra.calls;assert.equal(r.extra.calls,triExtraCalls);}
   const {shot,...data}=r;results.push({kind,targetTris:tri,targetCalls:calls,...data});await writeFile(resolve(out,'calibration-v2.json'),JSON.stringify(results,null,2));
   if(shot)await writeFile(resolve(out,'mixed-scenery.jpg'),Buffer.from(shot.split(',')[1],'base64'));
   // Separate actual software GPU completion from teardown. Renderer.info
   // updates at submission, and queued SwiftShader work must not silently
   // consume the cleanup deadline. This is a test-only synchronization.
   await deadline(p.evaluate(()=>{const gl=document.getElementById('view3d-canvas').getContext('webgl2');gl.finish();if(gl.isContextLost())throw Error('context lost while draining draw');}),180000,'Confirm GPU completion '+kind+' '+calls);
   console.log('GPU completed',kind,tri,calls);
 }
 await disposeScene(p,'Load');
}finally{await browser.close();site.close();}
