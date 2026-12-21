// Developer-only: use the production Three meshes to bake lightweight alpha thumbnails.
// Proof sheets: AGP_HELMET_PROOF=/tmp/helmet-proof ... Run in the checkout (no runtime build).
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer,BASE} from './serve.mjs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const srv=await startServer(),root='http://127.0.0.1:'+srv.address().port+BASE;
const assets=fileURLToPath(new URL('../art/ag07/helmets',import.meta.url)),out=process.env.AGP_HELMET_PROOF;
await mkdir(assets,{recursive:true});if(out)await mkdir(out,{recursive:true});
let b;
try{
 b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const page=await b.newPage({viewport:{width:512,height:448}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route(root+'helmet-photography.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><canvas></canvas>'}));
 await page.goto(root+'helmet-photography.html');
 const ids=await page.evaluate(async()=>{
   const T=await import('./vendor/three/three.module.js'),{createAG07Helmet}=await import('./js/render/3d/ag07-helmet.js'),{HELMET_FINISH}=await import('./js/render/3d/ag07-helmet-ink.js');
   const cv=document.querySelector('canvas'),r=new T.WebGLRenderer({canvas:cv,preserveDrawingBuffer:true,antialias:true,alpha:true});
   const scene=new T.Scene(),cam=new T.PerspectiveCamera(29,1,.005,5);r.setClearColor(0,0);r.setPixelRatio(1);
   scene.add(new T.HemisphereLight(0xf5f9ff,0xabbac5,1.85));
   for(const [x,y,z,power,tint] of [[-.65,1.4,1,2.4,0xfff7ec],[.7,.8,-.8,2.2,0xdce8ff],[.86,.36,.65,.55,0xe0f3ff]]){
     const l=new T.DirectionalLight(tint,power);l.position.set(x,y,z);scene.add(l);
   }
   const shell=createAG07Helmet();scene.add(shell.object);const cameraAngles={'front-quarter':36,'rear-quarter':143,'side':87};
   window.draw=(id,view,w,h,thumb)=>{
     shell.setDesign(id);r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();const a=cameraAngles[view]*Math.PI/180,pitch=(view==='side'?7:13.5)*Math.PI/180,dist=.749;
     cam.position.set(Math.sin(a)*dist*Math.cos(pitch),.153+dist*Math.sin(pitch),Math.cos(a)*dist*Math.cos(pitch));cam.lookAt(0,.154,-.003);
     r.render(scene,cam);r.getContext().finish();return cv.toDataURL(thumb?'image/webp':'image/png',.94).split(',')[1];
   };
   window.prismValue=()=>{const gl=r.getContext();for(const shader of r.info.programs){const loc=gl.getUniformLocation(shader.program,'agHelmetPrism');if(loc)return gl.getUniform(shader.program,loc);}throw Error('visor program missing');};
   window.meas=()=>{
     const ss=shell.stats(),race=createAG07Helmet({detail:'race'}),rr=race.stats();race.dispose();return [ss,rr];
   };
   return Object.keys(HELMET_FINISH);
 });
 const coldPolar=await page.evaluate(()=>window.draw('polar','front-quarter',176,160,true));
 for(const id of ['helmet-original','crown','ascension',...ids.filter(i=>!['helmet-original','crown','ascension'].includes(i))]){
   const pic=await page.evaluate(id=>window.draw(id,'front-quarter',176,160,true),id);await writeFile(join(assets,id+'.webp'),Buffer.from(pic,'base64'));
   if(out)for(const view of ['front-quarter','rear-quarter','side']){
     const data=await page.evaluate(([id,view])=>window.draw(id,view,420,350,false),[id,view]);await writeFile(join(out,view+'-'+id+'.png'),Buffer.from(data,'base64'));
   }
 }
 const changedBack=await page.evaluate(cold=>{
   const capture=()=>window.draw('polar','front-quarter',176,160,true);
   const baseline=capture();window.draw('ascension','front-quarter',176,160,true);
   const prism=window.prismValue(),afterPrism=capture(),neutral=window.prismValue();window.draw('supernova','front-quarter',176,160,true);
   const aurora=window.prismValue();
   return cold===baseline&&baseline===afterPrism&&baseline===capture()&&Math.abs(prism-1)<.001&&Math.abs(aurora-.56)<.001&&neutral===0;
 },coldPolar);
 assert.ok(changedBack,'neutral visor must match itself after both iridescent designs');
 console.log('PASS neutral visor is byte-identical before and after prism selections');
 console.log('Produced from production geometry:',ids.length,'alpha thumbnails; stats:',JSON.stringify(await page.evaluate(()=>window.meas())));
 assert.deepEqual(errors,[]);
}finally{await b?.close();srv.closeAllConnections();await new Promise(ok=>srv.close(ok));}
