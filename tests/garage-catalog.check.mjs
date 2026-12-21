// On-demand photographic sheet of the production Three.js scene, without UI chrome.
// No developer unlock or game save is needed: all paints are legitimately previewable.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),out=process.env.AGP_GARAGE_SHOTS;
if(out)await mkdir(out,{recursive:true});
const srv=await startServer(),site='http://127.0.0.1:'+srv.address().port+BASE,b=await chromium.launch({
  executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
  const p=await b.newPage({viewport:{width:780,height:420},deviceScaleFactor:1}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/garage-catalog-camera.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body></html>'}));
  await p.goto(site+'garage-catalog-camera.html');
  const ids=await p.evaluate(async()=>{
    const {GARAGE_LIVERIES}=await import('./js/sim/garage-liveries.js');
    const {createGarageScene}=await import('./js/render/3d/ag07-garage-scene.js');
    window.rig=await createGarageScene({canvas:document.querySelector('canvas')});
    return GARAGE_LIVERIES.map(x=>x.id);
  });assert.equal(ids.length,12);
  const matrix={};
  for(const view of ['front-quarter','rear-quarter']){
    matrix[view]={};
    for(const id of ids){
      const x=await p.evaluate(({id,view})=>{
        const {frames}=rig.metrics();rig.setPreset(view);rig.setLivery(id);
        // Request after the production draw's own rAF; read the actual WebGL framebuffer
        // before browser compositing can invalidate it (preserveDrawingBuffer stays false).
        return new Promise((yes,no)=>requestAnimationFrame(()=>{
          const m=rig.metrics(),cv=document.querySelector('canvas');
          if(m.frames<=frames||m.livery!==id||m.model.liveryId!==id||m.camera.preset!==view||m.drawCalls<=0||m.triangles<=1000)return no(Error('stale frame '+id));
          yes({image:cv.toDataURL('image/png').split(',')[1],triangles:m.triangles,drawCalls:m.drawCalls,textures:m.textures,geometries:m.geometries});
        }));
      },{id,view});
      const {image,...stats}=x;matrix[view][id]=stats;assert.ok(image.length>30000,'blank framebuffer');
      if(out)await writeFile(join(out,view+'-'+id+'.png'),Buffer.from(image,'base64'));
      console.log(view,id,JSON.stringify(stats));
    }
  }assert.deepEqual(errors,[]);if(out)await writeFile(join(out,'catalog-metrics.json'),JSON.stringify(matrix,null,2));
}finally{await b.close();await new Promise(r=>srv.close(r));}
