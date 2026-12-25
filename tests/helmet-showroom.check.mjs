// Shared canvas, actual AG07 renderer, independent locked previews and persistent
// equips, bounded resource lifecycle. Local server has no fixture or unlock flags.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const dir=process.env.AGP_HELMET_SHOTS;if(dir)await mkdir(dir,{recursive:true});
const server=await startServer(0),root='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,deviceScaleFactor:1});
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(45000);
const click=s=>p.locator(s).evaluate(b=>b.click());
const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const snap=async()=>{await settle();return p.evaluate(()=>window.garageMetrics?.());};
const show=async mode=>{await click('#garage-'+mode+'-tab');await p.waitForFunction(v=>window.garageMetrics?.()?.mode===v,mode);await settle();};
const paint=async id=>{await click('[data-helmet-id="'+id+'"]');await p.waitForFunction(v=>window.garageMetrics?.()?.helmet===v,id);await settle();};
const pose=async id=>{await click('[data-preset="'+id+'"]');await p.waitForFunction(v=>window.garageMetrics?.()?.camera.preset===v,id);await settle();};
const equip=async id=>{await click('#garage-equip');await p.waitForFunction(v=>document.querySelector('#garage').dataset.equipped===v,id);};
const evidence={engine:'software Chromium',layouts:[],modes:[]};
try{
 await p.goto(root+'garage.html?mode=helmet');await p.waitForFunction(()=>window.garageMetrics?.()?.mode==='helmet'&&window.garageMetrics().frames>0);
 const canvas=await p.locator('#garage-canvas').elementHandle();
 if(await p.locator('#garage-panel-toggle').getAttribute('aria-expanded')==='false')await click('#garage-panel-toggle');
 await p.waitForFunction(()=>document.querySelector('#garage').dataset.collection==='open');
 await paint('crown');assert.equal(await p.locator('#garage-equip').isDisabled(),true);assert.match(await p.locator('#garage-tier').innerText(),/골드 미러 바이저/);
 assert.equal((await snap()).seatedHelmet,'helmet-original');await paint('polar');await equip('polar');
 await show('car');assert.equal((await snap()).seatedHelmet,'polar');
 await click('[data-livery-id="arctic-white"]');await equip('arctic-white');
 await show('helmet');await paint('ascension');await pose('right-side');
 const helmetPose=(await snap()).camera;await show('car');await pose('driver');const driverView=await snap();
 assert.ok(driverView.camera.distance<2&&driverView.seatedHelmet==='polar'&&driverView.livery==='arctic-white','actual equipped pair in seated close-up');
 if(dir)await p.screenshot({path:join(dir,'helmet-driver-closeup-844.png'),animations:'disabled'});
 await pose('rear-quarter');const carPose=(await snap()).camera;
 await show('helmet');assert.deepEqual((await snap()).camera,helmetPose);
 assert.equal((await snap()).helmet,'ascension');assert.equal((await snap()).seatedHelmet,'polar');
 await show('car');assert.deepEqual((await snap()).camera,carPose);assert.equal((await snap()).livery,'arctic-white');
 await show('helmet');for(const angle of ['front','left-side','right-side','rear','top','rear-quarter','front-quarter'])await pose(angle);
 await click('#garage-zoom-in');assert.ok((await snap()).camera.zoom<1);
 await click('#garage-reset');await click('#garage-auto');
 const start=(await snap()).camera.yaw;await p.waitForFunction(y=>Math.abs(window.garageMetrics().camera.yaw-y)>.005,start);
 await click('#garage-auto');await click('#garage-reset');
 await click('#garage-toggle-ui');assert.equal(await p.locator('#garage-show-ui').isVisible(),true);await click('#garage-show-ui');
 // Warm both LODs, store counters for each mode after at least one drawn frame.
 const take=m=>({textures:m.textures,geometries:m.geometries,triangles:m.triangles,drawCalls:m.drawCalls,
   scenes:m.resources.scenes,observers:m.resources.observers,listeners:m.resources.listeners});
 for(let i=0;i<4;i++){
   await show('car');const car=await snap();await show('helmet');const helmet=await snap();
   const pair=[take(car),take(helmet)];
   if(i===0)evidence.modes=pair;else assert.deepEqual(pair,evidence.modes,'GPU or scheduler counts drifted on repeated mode switches');
 }
 assert.equal(await canvas.evaluate(c=>c===document.querySelector('#garage-canvas')),true);
 // Validate fit at each target width; screenshots contain actual mesh rendered on the shared canvas.
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
   await p.setViewportSize({width,height});await settle();
   const fit=await p.evaluate(()=>{const e=document.querySelector('#garage-canvas').getBoundingClientRect(),rect=b=>({x:b.x,y:b.y,width:b.width,height:b.height});
     return {inner:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,canvas:rect(e),head:rect(document.querySelector('.garage-head').getBoundingClientRect()),count:document.querySelectorAll('[data-helmet-id]').length};});
   assert.ok(!fit.overflow&&fit.canvas.width>230&&fit.canvas.height>120);assert.equal(fit.count,20);
   evidence.layouts.push({width,height,...fit});if(dir){await p.screenshot({path:join(dir,'helmet-selection-'+width+'.png'),animations:'disabled'});}
 }
 const before=await snap();
 await p.evaluate(()=>{window.helmetCtxTest=document.querySelector('#garage-canvas').getContext('webgl2').getExtension('WEBGL_lose_context');helmetCtxTest.loseContext();});
 await p.waitForFunction(()=>window.garageMetrics().contextLost);
 await p.evaluate(()=>helmetCtxTest.restoreContext());await p.waitForFunction(()=>!window.garageMetrics().contextLost&&document.documentElement.dataset.scene==='ready');
 const after=await snap();assert.equal(after.helmet,before.helmet);assert.deepEqual(after.camera,before.camera);
 await p.reload();await p.waitForFunction(()=>window.garageMetrics?.()?.mode==='helmet'&&window.garageMetrics().frames>0);
 const fresh=await snap();assert.equal(fresh.seatedHelmet,'polar');assert.equal(fresh.helmet,'polar');assert.equal(fresh.livery,'arctic-white');
 await p.evaluate(async()=>{const {garageSceneResources}=await import('./js/render/3d/ag07-garage-scene.js?v=driver1');window.addEventListener('pagehide',()=>sessionStorage.setItem('helmet-test-disposal',JSON.stringify(garageSceneResources())),{once:true});});
 await p.goto(root+'season.html');assert.deepEqual(await p.evaluate(()=>JSON.parse(sessionStorage.getItem('helmet-test-disposal'))),{scenes:0,listeners:0,loops:0,observers:0});
 assert.deepEqual(errors,[]);console.log(JSON.stringify(evidence));
 if(dir)await writeFile(join(dir,'helmet-showroom-metrics.json'),JSON.stringify(evidence,null,2));
 console.log('PASS shared renderer, independent preview/equip, 6+1 poses, four sizes, bounded resources, context restore/disposal');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
