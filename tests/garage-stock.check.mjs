// Actual locally rendered PLAYER car, controlled camera/lights/pose, before/after.
// Fetches nothing remotely. Requires the official #134 merge commit in the checkout.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const commit='5dd62c46a7c1bd5a22b9ea847728b0a491d8d183',source='js/render/3d/ag04-vehicles.js';
const old=execFileSync('git',['show',commit+':'+source],{maxBuffer:1<<22}).toString();
for(const f of ['art/ag04/car-model.json','art/ag04/car-geometry.bin','art/ag07/ag07-cockpit.json','art/ag07/ag07-cockpit.bin']){
  assert.ok(execFileSync('git',['show',commit+':'+f],{maxBuffer:8<<20}).equals(await readFile(new URL('../'+f,import.meta.url))),f+' has changed');
}
const dir=process.env.AGP_GARAGE_SHOTS;
if(dir)await mkdir(dir,{recursive:true});
const srv=await startServer(),root='http://127.0.0.1:'+srv.address().port+BASE;
let b;
try{
  b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const page=await b.newPage({viewport:{width:840,height:460}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(root+'qa-stock.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset=utf-8></head><body style="margin:0"><canvas></canvas></body></html>'}));
  await page.route('**/js/render/3d/ag04-vehicles-official.js',r=>r.fulfill({contentType:'text/javascript',body:old}));
  await page.goto(root+'qa-stock.html');
  const result=await page.evaluate(async()=>{
    const T=await import('./vendor/three/three.module.js');
    const {createAG04MaterialMaps,applyAG04MaterialProfile}=await import('./js/render/3d/ag04-lighting.js');
    const old=await import('./js/render/3d/ag04-vehicles-official.js'),current=await import('./js/render/3d/ag04-vehicles.js');
    const cv=document.querySelector('canvas'),r=new T.WebGLRenderer({canvas:cv,preserveDrawingBuffer:true,antialias:true,alpha:false});r.setSize(840,460);
    const gl=r.getContext(),cam=new T.PerspectiveCamera(34,840/460,.02,80);
    cam.position.set(4.87,2.0,5.2);cam.lookAt(0,.45,0);const maps=createAG04MaterialMaps(r);
    const loaded=await current.loadAG04Vehicles();
    async function render(mod,id){
      const world=new T.Scene(),body=new T.Group();world.add(body);
      world.background=new T.Color(0x20303a);world.add(new T.HemisphereLight(0xebf4ff,0xb1aca0,1.09));
      const sun=new T.DirectionalLight(0xfff3e0,2.44);sun.position.set(.35,.82,.45);world.add(sun);
      const ground=new T.Mesh(new T.PlaneGeometry(36,36),new T.MeshStandardMaterial({color:0x374953,roughness:1}));ground.rotation.x=-Math.PI/2;world.add(ground);
      const roots=[{id:'car-0',own:true,root:body}];
      const cars=mod.mountAG04Vehicles(loaded,{scene:world,roots,materialProfile:(m,role)=>applyAG04MaterialProfile(m,role,maps)});
      if(mod===current){
        // The same painter used in the race, never a redraw or replacement vehicle.
        await applyCurrent(cars,body,id);
      }
      cars.update({wheelOwners:[{id:'car-0',lastSteer:0}],cockpitOwn:false,camera:cam});r.render(world,cam);gl.finish();
      const rgba=new Uint8Array(840*460*4);gl.readPixels(0,0,840,460,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      const counts={drawCalls:r.info.render.calls,triangles:r.info.render.triangles,model:cars.stats()},image=cv.toDataURL('image/png').split(',')[1];
      return {counts,image,rgba};
    }
    async function applyCurrent(cars,body,id){
      if(!cars.setLivery)throw Error('Missing current race livery hook');
      cars.setLivery(id);
    }
    const before=await render(old,'original'),after=await render(current,'original'),custom=await render(current,'crimson-edge');
    let diff=0,paint=0;
    for(let i=0;i<before.rgba.length;i+=4){
      if(before.rgba[i]!==after.rgba[i]||before.rgba[i+1]!==after.rgba[i+1]||before.rgba[i+2]!==after.rgba[i+2])diff++;
      if(Math.max(...[0,1,2].map(j=>Math.abs(before.rgba[i+j]-custom.rgba[i+j])))>12)paint++;
    }
    const evidence={before:before.image,after:after.image,crimson:custom.image};
    return {diff,paint,width:840,height:460,before:before.counts,after:after.counts,crimson:custom.counts,evidence};
  });
  const {evidence,...summary}=result;if(dir)for(const [key,data] of Object.entries(evidence))await writeFile(join(dir,'stock-rig-'+key+'.png'),Buffer.from(data,'base64'));
  console.log(JSON.stringify(summary,null,2));assert.deepEqual(errors,[]);
  assert.equal(summary.diff,0,'official vs ORIGINAL pixels differ');assert.ok(summary.paint>1200,'custom paint was not visible');
  assert.equal(summary.before.drawCalls,summary.after.drawCalls);assert.equal(summary.before.triangles,summary.after.triangles);
  if(dir)await writeFile(join(dir,'stock-rig-report.json'),JSON.stringify(summary,null,2));
}finally{await b?.close();await new Promise(r=>srv.close(r));}
