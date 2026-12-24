// Actual AG07 race renderer, identical fixed presentation poses, 8 cars and full rear refresh.
// No changes to physics, cameras, game state or GPU test code. Counter mode
// skips WebGL draw submissions only in this test browser; not FPS evidence.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {ROOT} from '../app-files.mjs';
import {openSite,deployedVersion,browserArgs} from '../../tests/helpers/app-site.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),before=process.env.RIDGE_BEFORE==='1',dense=process.env.RIDGE_DENSE==='1';
let returnTiming=false;
const version=before?deployedVersion('12c24bccc5c332247c7f6abc0ca7b70f9de3b301'):{root:ROOT};
const dir=resolve(process.env.RIDGE_OUT||'/tmp/ridge-evidence',before?'before':'after');await mkdir(dir,{recursive:true});
const site=await openSite(version),browser=await chromium.launch(browserArgs);
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b)};
const fixture=`
window.__ridgeCompare={
 freeze:false, async sample(s,kind,stamp,photo){
  this.freeze=true;
  const {poseAt}=await import('../sim/track.js');const p=poseAt(track,s);
  this.own={x:p.x,y:p.y,heading:p.heading};
  const longitudinal=[19,45,79,120,-18,-41,-79],side=[-.13,.16,-.12,.15,-.11,.15,-.12];
  this.others=drive.others().map((o,i)=>{const q=poseAt(track,s+longitudinal[i]),u=q.halfWidth*side[i];return {id:o.id,x:q.x-Math.sin(q.heading)*u,y:q.y+Math.cos(q.heading)*u,heading:q.heading,steer:0,roll:0,ghost:false};});
  scene.setView(kind);scene.resetRearMirror();const slot={fps:20,now:stamp,box:{x:13,y:innerHeight-63,width:145,height:48}};
  const renderer=scene.renderer,original=renderer.render;
  if(photo&&!this.world){renderer.render=(world,camera)=>{if(world.isScene&&camera.isPerspectiveCamera&&camera.far>200)this.world=world;return original.call(renderer,world,camera);};}
  try{scene.frame(0,slot);if(photo)renderer.getContext().finish();scene.resetRearMirror();slot.now+=100;scene.frame(0,slot);}
  finally{renderer.render=original;}
  const st=scene.stats(),rear=st.rearMirror;const shot=photo?(scene.renderer.getContext().finish(),canvas.toDataURL('image/jpeg',.88)):null;
  return {s,kind,cars:st.artDetail.vehicles.mounted,model:st.artDetail.vehicles.model,rear:rear?.updated,calls:st.calls+rear.extraCalls,tris:st.triangles+rear.extraTriangles,first:window.__agp3d.snapshot().firstFrameMs,shot};
 },
 async lakePhoto(){
  // Supplement only: free camera above the actual scene, not a player view.
  const T=await import('../../vendor/three/three.module.js'),{VALLEY_LAKE}=await import('../render/3d/ag07-ridge-terrain.js'),{offsetPointAt}=await import('../render/3d/track-geometry.js');
  const p=offsetPointAt(track,VALLEY_LAKE.s,VALLEY_LAKE.lat),cam=new T.PerspectiveCamera(48,innerWidth/innerHeight,.25,2000),r=scene.renderer;
  cam.position.set(p.x+31,59,p.y+58);cam.lookAt(p.x,1,p.y);cam.updateMatrixWorld();
  r.setRenderTarget(null);r.setScissorTest(false);r.setViewport(0,0,innerWidth,innerHeight);r.render(this.world,cam);r.getContext().finish();return canvas.toDataURL('image/jpeg',.9);
 }
};`;
try{
 const c=await browser.newContext({viewport:{width:640,height:360},deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage();p.setDefaultTimeout(180000);
 if(dense)await p.addInitScript(()=>{for(const n of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])if(WebGL2RenderingContext.prototype[n])WebGL2RenderingContext.prototype[n]=function(){};});
 await p.route('**/js/ui/view3d.js*',async r=>{const res=await r.fetch();let s=await res.text();s=once(s,'  const resize = () => {',fixture+'\n  const resize = () => {');s=once(s,'const a = drive.poses().alpha;\n          //','if(window.__ridgeCompare?.others)return window.__ridgeCompare.others;\n          const a = drive.poses().alpha;\n          //');s=once(s,'const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);','if(window.__ridgeCompare?.own)return window.__ridgeCompare.own;\n          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);');s=once(s,'  function loop(now) {','  function loop(now) {\n    if(window.__ridgeCompare&&(window.__ridgeCompare.freeze||st.firstFrameMs!==null)){raf=0;return;}');await r.fulfill({response:res,body:s});});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(site.url+'?view=3d&race=1&art=ag07&track=ridge-park&cam=tcam&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!=null&&window.__ridgeCompare);
 const len=await p.evaluate(()=>__agp3d.snapshot().track.length),rows=[];
 if(process.env.RIDGE_TIMING==='1'){const ms=await p.evaluate(()=>__agp3d.snapshot().firstFrameMs);console.log('FIRST_FRAME_MS',ms);await writeFile(join(dir,'timing.json'),JSON.stringify({ms},null,2));returnTiming=true;}
 const photos=process.env.RIDGE_DETAIL?process.env.RIDGE_DETAIL.split(',').map(Number):[0,120,240,360,480,600,720,800,860,930,1000,1060,1140,1190,1240,1290,1340,1390,1450,1520,1660,1880,2210,2490];
 const samples=returnTiming?[]:dense?Array.from({length:Math.ceil(len/10)},(_,i)=>i*10).flatMap(s=>[[s,'tcam'],[s,'cockpit']]):[...photos.map(s=>[s,'tcam']),...(process.env.RIDGE_DETAIL?[]:[800,930,1190,1290,1390,2210]).map(s=>[s,'cockpit'])];
 for(const [i,[s,kind]] of samples.entries()){
  const {shot,...r}=await p.evaluate(([s,kind,stamp,photo])=>__ridgeCompare.sample(s,kind,stamp,photo),[s,kind,10000+i*300,!dense]);
  assert.equal(r.cars,8);assert.ok(r.rear&&r.calls>0&&r.tris>0);assert.deepEqual(errors,[]);rows.push(r);
  if(shot)await writeFile(join(dir,kind+'-'+s+'.jpg'),Buffer.from(shot.split(',')[1],'base64'));
  if(!dense||i%50===0)console.log(before?'before':'after',dense?'dense':'photo',i,s,kind,r.tris,r.calls,r.first);
 }
 if(!returnTiming){
  await writeFile(join(dir,dense?'dense.json':'photos.json'),JSON.stringify(rows,null,2)+'\n');
  if(!dense&&!before&&!process.env.RIDGE_DETAIL){const shot=await p.evaluate(()=>__ridgeCompare.lakePhoto());await writeFile(join(dir,'lake-overview.jpg'),Buffer.from(shot.split(',')[1],'base64'));}
 }
}finally{await browser.close();site.close();version.remove?.();}
