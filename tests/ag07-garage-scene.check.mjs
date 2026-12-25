// Real Three/WebGL2 under the same subpath as the game. Scene-only resource and input
// checks: this page never creates a season, unlock, award, or gameplay simulation.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),url='http://127.0.0.1:'+server.address().port+BASE;
const captures=process.env.AGP_GARAGE_SCENE_SHOTS;
if(captures)await mkdir(captures,{recursive:true});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const p=await browser.newPage({viewport:{width:1000,height:560}}),errors=[];
  p.setDefaultTimeout(25000);p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'||m.text().includes('CONTEXT'))console.log(m.type()+': '+m.text());});
  await p.route('**/scene-harness.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>'}));
  await p.goto(url+'scene-harness.html');
  await p.evaluate(async()=>{
    window.api=await import('./js/render/3d/ag07-garage-scene.js');
    window.boot=async()=>{window.statuses=[];window.sc=await api.createGarageScene({canvas:document.querySelector('canvas'),onStatus:s=>statuses.push(s)});};
    await boot();
  });
  const get=()=>p.evaluate(()=>sc.metrics()),paint=async(fn)=>{
    const n=(await get()).frames;await fn();await p.waitForFunction(n=>sc.metrics().frames>n,n);
  };
  await p.waitForFunction(()=>sc.metrics().triangles>0);
  const first=await get();assert.equal(first.camera.preset,'front-quarter');
  assert.equal(first.model.highWheels,4);assert.equal(first.model.mounted,1);
  assert.equal(first.resources.scenes,1);assert.equal(first.resources.observers,1);
  console.log('scene/original '+JSON.stringify(first));
  if(captures)await p.screenshot({path:join(captures,'scene-front-quarter.png')});
  // The three sign-off paints, using the real chassis. The car camera stays still;
  // only one active film uploads. Switch all twelve to catch repeated allocations.
  const liveryIds=['original','crimson-edge','world-champion','arctic-white','carbon-black','electric-blue','solar-flare','jade-racing','nebula','ghost','apex-hunter','augment-legend','bubblegum','retro-sunset','citrus','checkered','tidal','sakura-night','prism','dragon'];
  let filmTextures=0;
  for(const id of liveryIds){
    await paint(()=>p.evaluate(id=>sc.setLivery(id),id));const m=await get();
    assert.equal(m.livery,id);assert.deepEqual(m.camera,first.camera);assert.equal(m.drawCalls,first.drawCalls);
    assert.equal(m.triangles,first.triangles);assert.equal(m.geometries,first.geometries);
    if(id!=='original'){if(!filmTextures)filmTextures=m.textures;assert.equal(m.textures,filmTextures);}
    if(captures&&['crimson-edge','world-champion'].includes(id))await p.screenshot({path:join(captures,id+'.png')});
  }
  await paint(()=>p.evaluate(()=>sc.setLivery('original')));assert.equal((await get()).textures,first.textures);
  console.log('livery texture counts original='+first.textures+' equipped='+filmTextures+' 20 real paints + return to original');
  for(const id of ['rear-quarter','front','side','rear','top']){
    await paint(()=>p.evaluate(id=>sc.setPreset(id),id));
    assert.equal((await get()).camera.preset,id);
    if(captures)await p.screenshot({path:join(captures,'scene-'+id+'.png')});
  }
  await paint(()=>p.evaluate(()=>sc.reset()));assert.deepEqual((await get()).camera,first.camera);
  console.log('preset views complete');
  await p.mouse.move(200,230);await p.mouse.down();await p.mouse.move(250,245,{steps:3});await p.mouse.up();
  const orbit=(await get()).camera;assert.notEqual(orbit.yaw,first.camera.yaw);assert.notEqual(orbit.pitch,first.camera.pitch);
  await p.mouse.wheel(0,-125);await p.waitForFunction(()=>sc.metrics().camera.zoom<1);
  const zoom=(await get()).camera;await paint(()=>p.evaluate(()=>sc.setLivery('original')));
  assert.deepEqual((await get()).camera,zoom);
  await p.evaluate(()=>sc.setAutoRotate(true));await p.waitForFunction(yaw=>sc.metrics().camera.yaw!==yaw,zoom.yaw);
  await p.evaluate(()=>sc.setAutoRotate(false));
  console.log('mouse controls complete');
  // Real Chromium touch events, including interrupted pinch. No post-cancel drift.
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await p.evaluate(()=>sc.reset());
  await touch('touchStart',[{x:250,y:170,id:1},{x:340,y:170,id:2}]);
  await touch('touchMove',[{x:215,y:170,id:1},{x:375,y:170,id:2}]);
  await p.waitForFunction(()=>sc.metrics().camera.zoom<.95);await touch('touchCancel',[]);
  const before=(await get()).camera.yaw;
  await touch('touchStart',[{x:220,y:180,id:4}]);await touch('touchMove',[{x:290,y:180,id:4}]);await touch('touchEnd',[]);
  await p.waitForFunction(old=>sc.metrics().camera.yaw!==old,before);
  await paint(()=>p.evaluate(()=>sc.setLivery('world-champion')));const beforeLoss=(await get()).camera;
  console.log('pinch, touchCancel and drag complete');
  // Exercise actual WebGL lose/restore events and Three resource re-upload.
  await p.evaluate(()=>{window.ext=document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context');if(!ext)throw Error('missing context extension');ext.loseContext();});
  await p.waitForFunction(()=>sc.metrics().contextLost&&statuses.includes('lost'));
  console.log('context lost');await p.evaluate(()=>ext.restoreContext());await p.waitForFunction(()=>!sc.metrics().contextLost&&statuses.includes('restored'));
  console.log('context restored');assert.equal((await get()).livery,'world-champion');assert.deepEqual((await get()).camera,beforeLoss);
  await paint(()=>p.evaluate(()=>sc.reset()));assert.deepEqual((await get()).camera,first.camera);
  for(let i=0;i<3;i++){
    const clean=await p.evaluate(()=>{sc.dispose();sc.dispose();return api.garageSceneResources();});
    assert.deepEqual(clean,{scenes:0,listeners:0,observers:0,loops:0});
    if(i===2)break;
    // A new garage route has its own fresh canvas; never reuse a forcibly lost canvas.
    await p.evaluate(async()=>{document.querySelector('canvas').replaceWith(document.createElement('canvas'));await boot();});
    await p.waitForFunction(()=>sc.metrics().triangles>0);
    const m=await get();assert.equal(m.triangles,first.triangles);assert.equal(m.drawCalls,first.drawCalls);
    assert.equal(m.geometries,first.geometries);assert.equal(m.textures,first.textures);
  }
  assert.deepEqual(errors,[]);console.log('Real AG07 body + four HD wheels; six poses, drag/dolly, static repaint, context restore, repeat cleanup x3: PASS.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
