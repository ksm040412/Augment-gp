// Repeated set changes in the production renderer; no game save or unlock fixture.
// The GPU counters are exact, while collected JS heap is diagnostic, not a device FPS claim.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const cycles=Number(process.env.AGP_GARAGE_CYCLES||12),audit=process.env.AGP_GARAGE_HEAP_AUDIT==='1';
assert.ok(Number.isInteger(cycles)&&cycles>=12&&cycles%4===0,'at least 12 cycles, in groups of four');
const server=await startServer(0),root='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const context=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1});
 const p=await context.newPage(),cdp=await context.newCDPSession(p),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/qa-garage-sets.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body></html>'}));
 await p.goto(root+'qa-garage-sets.html');
 await p.evaluate(async()=>{
   const {createGarageScene,garageSceneResources}=await import('./js/render/3d/ag07-garage-scene.js');
   const {sets}=await import('./js/sim/garage-sets.js');
   window.rig=await createGarageScene({canvas:document.querySelector('canvas')});
   window.ids=sets.map(s=>s[0]);window.resources=garageSceneResources;window.qaThree=await import('./vendor/three/three.module.js');rig.setAutoRotate(false);
   window.drawSet=async(id,helmetId='helmet-'+id)=>{
     const settle=async(fn,expect)=>{
       const start=rig.metrics().frames;fn();
       return await new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>reject(Error('rendered frame timeout')),30000);
         const frame=()=>{const m=rig.metrics();if(m.frames>start&&expect(m)){clearTimeout(timer);resolve(m);}else requestAnimationFrame(frame);};requestAnimationFrame(frame);
       });
     };
     await settle(()=>{rig.setMode('car');rig.setLivery(id);rig.setSeat(helmetId);},m=>m.mode==='car'&&m.livery===id&&m.seatedHelmet===helmetId&&m.drawCalls>0);
     const helmet=await settle(()=>{rig.setMode('helmet');rig.setHelmet(helmetId);},m=>m.mode==='helmet'&&m.helmet===helmetId&&m.drawCalls>0);
     const car=await settle(()=>rig.setMode('car'),m=>m.mode==='car'&&m.livery===id&&m.drawCalls>0);
     const select=({drawCalls,triangles,textures,geometries})=>({drawCalls,triangles,textures,geometries});
     return {car:select(car),helmet:select(helmet)};
   };
 });
 // Count actual reachable objects of representative classes after GC. Release
 // every DevTools handle so the test itself cannot retain inspected objects.
 const inspect=async()=>{
   const counts={};
   for(const type of ['CanvasTexture','Texture','Material','MeshStandardMaterial','BufferGeometry','HTMLCanvasElement','WebGLTexture','WebGLProgram']){
     const expression=['HTMLCanvasElement','WebGLTexture','WebGLProgram'].includes(type)?type+'.prototype':'qaThree.'+type+'.prototype';
     const proto=await cdp.send('Runtime.evaluate',{expression,objectGroup:'garage-audit'});
     assert.ok(proto.result.objectId,type);
     const {objects}=await cdp.send('Runtime.queryObjects',{prototypeObjectId:proto.result.objectId,objectGroup:'garage-audit'});
     const {result}=await cdp.send('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:'function(){return this.length}',returnByValue:true});
     counts[type]=result.value;
     await cdp.send('Runtime.releaseObjectGroup',{objectGroup:'garage-audit'});
   }
   return counts;
 };
 const measure=async(cycle)=>{
   await cdp.send('HeapProfiler.collectGarbage');
   const heap=await cdp.send('Runtime.getHeapUsage'),dom=await cdp.send('Memory.getDOMCounters');
   const m=await p.evaluate(()=>rig.metrics());
   const row={cycle,heapBytes:heap.usedSize,domNodes:dom.nodes,...(audit?{live:await inspect()}:{}),drawCalls:m.drawCalls,triangles:m.triangles,textures:m.textures,geometries:m.geometries,resources:m.resources};
   console.log(JSON.stringify(row));return row;
 };
 // Warm every new shader/texture program before measuring post-GC baseline.
 await p.evaluate(async()=>{for(const id of ids)await drawSet(id);await drawSet(ids[0]);});
 // Compare each new design with an existing custom car/helmet at the same
 // camera and with both lazy models already initialized.
 const costs=await p.evaluate(async()=>{
   const prior=await drawSet('arctic-white','polar'),current={};
   for(const id of ids)current[id]=await drawSet(id);
   await drawSet(ids[0]);return {prior,current};
 });
 console.log('design costs '+JSON.stringify(costs));
 for(const [id,cost] of Object.entries(costs.current))assert.deepEqual(cost,costs.prior,'render cost changed '+id);
 const baseline=await measure(0);
 for(let cycle=1;cycle<=cycles;cycle++){
   await p.evaluate(async()=>{for(const id of ids)await drawSet(id);await drawSet(ids[0]);});
   if(cycle%4===0){
     const next=await measure(cycle);
     for(const k of ['drawCalls','triangles','textures','geometries'])assert.equal(next[k],baseline[k],'resource drift '+k);
     assert.deepEqual(next.resources,baseline.resources);
     if(audit)assert.deepEqual(next.live,baseline.live,'reachable graphics object drift');
   }
 }
 const disposed=await p.evaluate(()=>{rig.dispose();return resources();});
 for(const k of ['scenes','listeners','loops','observers'])assert.equal(disposed[k],0,'retained '+k);
 assert.deepEqual(errors,[]);
 if(audit){await p.evaluate(()=>{delete window.rig;});await cdp.send('HeapProfiler.collectGarbage');console.log('disposed live '+JSON.stringify(await inspect()));}
 console.log('PASS '+cycles+' cycles × 8 sets + return-to-baseline; disposable renderer');
}finally{await browser.close();server.close();}
