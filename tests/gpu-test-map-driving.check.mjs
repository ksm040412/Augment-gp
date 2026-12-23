// Full warm -> armed -> measure, real 60Hz race and renderer counts.
// Synthetic RAF timestamps (32ms) intentionally do not measure device FPS.
// Optional counter-only mode skips rasterization in fixture only; Three's
// actual scene traversal/culling/draw counter and physics still execute.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {PLAN} from '../js/gpu-test/plan.js';
import {within,mapStage} from '../js/gpu-test/metrics.js';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-map-evidence');await mkdir(out,{recursive:true});const rows=[];
const sizes=[{width:932,height:320},{width:805,height:368},{width:1194,height:702}],cases=['A','B','C'];const dpr=Number(process.env.AGP_GPU_MAP_DPR||1.5);
const counterOnly=process.env.AGP_GPU_COUNTER_ONLY==='1',discard=process.env.AGP_GPU_DISCARD==='1';let firstStart=null;
assert.ok(!(counterOnly&&discard),'choose one diagnostic mode');
try{
 for(const size of sizes)for(const level of cases){
  const stage=mapStage(level,dpr),{kind,tris,calls}=stage;
  if(process.env.AGP_GPU_FILTER&&!process.env.AGP_GPU_FILTER.split(',').includes(size.width+'-'+level))continue;
  const c=await browser.newContext({viewport:size,deviceScaleFactor:dpr,serviceWorkers:'block'}),p=await c.newPage();
  try{
   await p.addInitScript(({counterOnly,discard})=>{
    let now=0,lastNative=-1;const raf=window.requestAnimationFrame.bind(window);
    if(counterOnly||discard){
      // Dispatch one timestamp to all callbacks in the same virtual frame.
      // Otherwise the HUD's separate RAF doubles the apparent frame time.
      let id=0,pending=false;const queue=new Map();
      const flush=()=>{pending=false;const callbacks=[...queue.values()];queue.clear();now+=window.__gpuBenchFrame?.phase==='rest'?1000:window.__gpuBenchFrame?.phase==='warm'?100:32;for(const cb of callbacks)cb(now);};
      window.requestAnimationFrame=cb=>{const key=++id;queue.set(key,cb);if(!pending){pending=true;setTimeout(flush,0);}return key;};
      window.cancelAnimationFrame=key=>queue.delete(key);
    }else window.requestAnimationFrame=cb=>raf(t=>{if(t!==lastNative){lastNative=t;now+=32;}cb(now);});
    if(counterOnly){
      // Test harness only: avoid software GPU raster cost. Actual Three
      // render calls still occur and renderer.info counts the submitted
      // geometry; no renderer counters, drive state, or benchmark results
      // are overwritten. Label this structural, not raster/FPS evidence.
      for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const original=WebGL2RenderingContext.prototype[name];
        if(original)WebGL2RenderingContext.prototype[name]=function(){};
      }
    }
    if(discard){
      // Submit the actual WebGL draws and full geometry, while suppressing
      // fragments for this explicit count-only software diagnostic.
      for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
        const original=WebGL2RenderingContext.prototype[name];
        if(original)WebGL2RenderingContext.prototype[name]=function(...args){if(!this.isEnabled(this.RASTERIZER_DISCARD))this.enable(this.RASTERIZER_DISCARD);return original.apply(this,args);};
      }
    }
   },{counterOnly,discard});
   const q=new URLSearchParams({view:'3d',race:'1',track:PLAN.course,cam:'tcam',rear:'1',sound:'0',launchSeed:'59',seasonSeed:'9',tick:String(PLAN.tick),stage:stage.id,kind,tris:String(tris),calls:String(calls),scale:String(dpr),rest:'10'});
   p.on('pageerror',e=>console.warn('PAGE',e.message));
   await p.goto(site.url+'gpu-test-frame.html?'+q,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
   console.log('prepared',size.width,size.height,kind,calls,counterOnly?'counter-only':discard?'GL discard':'raster');
   const timer=setInterval(async()=>{try{console.log('progress',size.width,calls,await p.evaluate(()=>({phase:__gpuBenchFrame.phase,timing:__gpuBenchFrame.timing})));}catch{}},15000);
   try{await p.waitForFunction(()=>window.__gpuBenchFrame?.result,{},{timeout:600000});}finally{clearInterval(timer);}
   const r=await p.evaluate(()=>__gpuBenchFrame.result);
   const row={size,level,dpr,kind,tris,calls,counterOnly,discard,restSeconds:r.restSeconds,actualResolution:r.resolution,status:r.status,seconds:r.seconds,frames:r.frames,mirrorFrames:r.mirrorFrames,actualTris:r.tris,actualCalls:r.calls,startTick:r.start?.tick,endTick:r.end?.tick,startS:r.start?.s,endS:r.end?.s,model:r.model,mounted:r.mounted,rear:r.rear,virtualClockMs:32};
   rows.push(row);console.log(JSON.stringify(row));await writeFile(resolve(out,'driving-'+(counterOnly?'counters':discard?'discard':'raster')+'.json'),JSON.stringify(rows,null,2));
   assert.equal(r.status,'complete');assert.ok(r.restSeconds>=10&&r.restSeconds<11);assert.ok(r.seconds>=20&&r.seconds<20.1);assert.ok(r.mirrorFrames>200);assert.equal(r.start.tick,PLAN.tick);firstStart??=r.start;assert.deepEqual(r.start,firstStart,'same complete eight-car starting witness');assert.ok(r.end.tick-r.start.tick>=1195&&r.end.tick-r.start.tick<=1210);assert.ok(r.end.s-r.start.s>900);assert.equal(r.mounted,8);assert.ok(r.rear&&r.model==='race-car');assert.ok(within(r.tris,tris),JSON.stringify(row));assert.ok(within(r.calls,calls),JSON.stringify(row));assert.ok(r.targetMet);
   await p.waitForFunction(()=>__gpuBenchFrame.contextReleased,{},{timeout:30000});
  }finally{await c.close();}
 }
 assert.ok(rows.length>0);
}finally{await browser.close();site.close();}
