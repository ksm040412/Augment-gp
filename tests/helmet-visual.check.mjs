// Development-only photographic rig. Production showroom, production camera poses, no save writes.
// AGP_HELMET_SHOTS=/tmp/helmet AGP_CHROMIUM=... [AGP_HELMET_BASELINE=/path/to/checkout-of-135] node tests/helmet-visual.check.mjs
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),out=process.env.AGP_HELMET_SHOTS;
if(out)await mkdir(out,{recursive:true});
const servers=[],rigs=[];
const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const error=[];
async function open(start,legacy=false){
 const server=await start();servers.push(server);const p=await b.newPage({viewport:{width:780,height:420},deviceScaleFactor:1});
 p.on('pageerror',e=>error.push(e.message));
 p.on('console',m=>{if(m.type()==='error')error.push(m.text());});
 await p.route('**/helmet-visual-rig.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><head><link rel="icon" href="data:,"></head><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body></html>'}));
 await p.goto('http://127.0.0.1:'+server.address().port+BASE+'helmet-visual-rig.html',{waitUntil:'load'});
 const stats=await p.evaluate(async()=>{
  const {createGarageScene}=await import('./js/render/3d/ag07-garage-scene.js');
  window.rig=await createGarageScene({canvas:document.querySelector('canvas')});
  return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(rig.metrics()))));
 });
 console.log(legacy?'#135 stock':'candidate stock',JSON.stringify(stats));rigs.push(p);return {p,stats};
}
async function snap(p,{mode,view,helmet,livery},name){
 const result=await p.evaluate(({mode,view,helmet,livery})=>{
  const before=rig.metrics().frames;if(!rig.setMode(mode)||!rig.setPreset(view))throw Error('bad display state');
  if(mode==='helmet')rig.setHelmet(helmet);else{rig.setSeat(helmet);rig.setLivery(livery);}
  // Read the actual completed frame during its rAF, before the non-preserved draw buffer can be discarded.
  return new Promise((yes,no)=>requestAnimationFrame(()=>{
   try{
    const m=rig.metrics(),canvas=document.querySelector('canvas');
    if(m.mode!==mode||m.camera.preset!==view||m.frames<=before||!m.triangles||
      (mode==='helmet'?m.helmet!==helmet:m.seatedHelmet!==helmet||m.livery!==livery))throw Error('stale capture '+JSON.stringify(m));
    yes({image:canvas.toDataURL('image/png').split(',')[1],drawCalls:m.drawCalls,triangles:m.triangles,textures:m.textures,geometries:m.geometries,camera:m.camera});
   }catch(e){no(e);}
  }));
 },{mode,view,helmet,livery});
 const {image,...stats}=result;assert.ok(image.length>30000,name+' empty frame');
 if(out)await writeFile(join(out,name+'.png'),Buffer.from(image,'base64'));
 return stats;
}
try{
 const report={standard:{width:780,height:420,dpr:1,renderer:'Chromium software WebGL2 / SwiftShader',coldRuns:1},car:{},helmets:{}};
 if(process.env.AGP_HELMET_BASELINE){
  const prev=await import(pathToFileURL(resolve(process.env.AGP_HELMET_BASELINE,'tools/serve.mjs')));
  const {p,stats}=await open(prev.startServer,true);report.baseline=stats;
  await p.evaluate(()=>rig.dispose());await p.close();
 }
 const {p,stats}=await open(startServer);report.initial=stats;
 const ids=await p.evaluate(async()=>(await import('./js/sim/garage-helmets.js')).GARAGE_HELMETS.map(h=>h.id));
 assert.equal(new Set(ids).size,12);
 for(const [livery,helmet] of [['original','helmet-original'],['world-champion','crown'],['augment-legend','ascension']]){
  const name='car-'+livery+'--'+helmet;
  report.car[name]=await snap(p,{mode:'car',view:'front-quarter',livery,helmet},name);console.log(name,JSON.stringify(report.car[name]));
 }
 for(const view of ['front-quarter','rear-quarter','left-side']){
  const table={};
  for(const id of ids){table[id]=await snap(p,{mode:'helmet',view,helmet:id},'helmet-'+view+'-'+id);console.log(view,id,JSON.stringify(table[id]));}
  report.helmets[view]=table;
  for(const id of ids.slice(1)){assert.equal(table[id].triangles,table[ids[0]].triangles);assert.equal(table[id].drawCalls,table[ids[0]].drawCalls);assert.equal(table[id].textures,table[ids[0]].textures);}
 }
 assert.deepEqual(error,[]);
 if(out)await writeFile(join(out,'helmet-visual-metrics.json'),JSON.stringify(report,null,2));
}finally{await b.close();await Promise.all(servers.map(s=>new Promise(ok=>{s.closeAllConnections();s.close(ok);}))); }
