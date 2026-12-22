// Real app entry, real AG07 assets. No replacement renderer/3D model or race
// fixture. All temporary career changes happen only on the ephemeral localhost
// origin using two unlocked default collection entries and the real equip API.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
import { waitUntil } from './helpers/wait-until.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const s=await startServer(),url='http://127.0.0.1:'+s.address().port+BASE;
const opts={executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']};
let browser;
try{
  browser=await chromium.launch(opts);
  const ctx=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors=[],webgl=()=>page.locator('#ag08-showroom canvas');
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(60000);
  await page.goto(url+'app.html',{waitUntil:'domcontentloaded'});
  async function ready(){
    await page.waitForFunction(()=>document.querySelector('#ag08-showroom')?.dataset.sceneStatus==='ready');
    assert.equal(await webgl().count(),1);
    return page.evaluate(async()=>{
      const {readAG08HomeSceneMetrics}=await import('./js/render/3d/ag08-home-scene.js');
      return readAG08HomeSceneMetrics(document.querySelector('#ag08-showroom'));
    });
  }
  const stock=await ready();
  assert.equal(stock.driver,'garage');assert.equal(stock.liveryId,'original');assert.equal(stock.helmetId,'helmet-original');
  assert.ok(stock.drawCalls>0&&stock.triangles>=9495&&stock.textures>0);assert.equal(stock.liveContexts,1);
  await page.evaluate(async()=>{for(let n=0;n<5;n++)await new Promise(requestAnimationFrame);});
  const idle=await ready();assert.equal(idle.frames,stock.frames);assert.equal(idle.scheduled,false);

  // A second document writes equipment via the normal garage compare-and-swap.
  // Cross-tab storage events redraw one existing canvas, not a replacement rig.
  const tab=await ctx.newPage();await tab.goto(url+'art/ag07/ui/championship-mark.svg');
  await page.bringToFront();
  async function equip(livery,helmet){
    await tab.evaluate(async({base,livery,helmet})=>{
      const {readGarage,equipGarageLivery,equipGarageHelmet}=await import(base+'js/ui/garage-storage.js?v=helmet4');
      const r=await equipGarageLivery(livery,{expectedRaw:readGarage().raw});if(!r.ok)throw Error('livery equip '+r.error);
      const h=await equipGarageHelmet(helmet,{expectedRaw:readGarage().raw});if(!h.ok)throw Error('helmet equip '+h.error);
    },{base:url,livery,helmet});
    await waitUntil(page, async({livery,helmet})=>{
      const m=(await import('./js/render/3d/ag08-home-scene.js')).readAG08HomeSceneMetrics(document.querySelector('#ag08-showroom'));
      return m?.status==='ready'&&m.liveryId===livery&&m.helmetId===helmet&&!m.scheduled;
    },{livery,helmet});
    return ready();
  }
  const custom=await equip('carbon-black','polar');let repeated;
  for(let i=0;i<2;i++){await equip('original','helmet-original');repeated=await equip('carbon-black','polar');}
  for(const k of ['textures','geometries','triangles','drawCalls','liveContexts','builds'])assert.equal(custom[k],repeated[k],k);
  const saved=await tab.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.includes('career'))));

  await page.evaluate(()=>{
    const ext=document.querySelector('#ag08-showroom canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    if(!ext)throw Error('WEBGL_lose_context unavailable');window.restoreScene=()=>ext.restoreContext();ext.loseContext();
  });
  await page.waitForFunction(()=>document.querySelector('#ag08-showroom').dataset.sceneStatus==='lost');
  await page.evaluate(()=>window.restoreScene());const restored=await ready();
  assert.equal(restored.liveryId,'carbon-black');assert.equal(restored.helmetId,'polar');
  assert.equal(restored.driver,'garage');assert.equal(restored.builds,custom.builds);
  // Explicit persisted PageTransitionEvent covers both handler paths even if
  // the automation browser has disabled the actual navigation cache.
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  assert.equal(await webgl().count(),0);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  const returned=await ready();assert.equal(returned.liveContexts,1);assert.equal(returned.closedContexts,1);
  assert.equal(returned.liveryId,'carbon-black');assert.equal(returned.driver,'garage');
  await page.locator('[data-hub-menu=garage]').click();await page.waitForURL('**/garage.html');
  await page.waitForFunction(()=>window.garageMetrics?.()?.frames>0);
  const garage=await page.evaluate(()=>window.garageMetrics());assert.equal(garage.livery,'carbon-black');assert.equal(garage.seatedHelmet,'polar');
  await page.goBack({waitUntil:'domcontentloaded'});const back=await ready();assert.equal(back.liveryId,'carbon-black');assert.equal(back.helmetId,'polar');
  assert.deepEqual(await tab.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.includes('career')))),saved);
  assert.deepEqual(errors,[]);console.log('PASS actual AG08 scene',JSON.stringify({stock,custom,restored,returned,back,garageDrawCalls:garage.drawCalls}));
  // A fresh low-data document does not instantiate a context or fetch car meshes.
  const low=await browser.newContext({viewport:{width:390,height:844}});
  await low.addInitScript(()=>Object.defineProperty(navigator,'connection',{value:{saveData:true}}));
  const staticPage=await low.newPage();let meshFetches=0;
  staticPage.on('request',r=>{if(r.url().includes('car-geometry.bin')||r.url().includes('garage-driver.glb'))meshFetches++;});
  await staticPage.goto(url+'app.html');await staticPage.waitForFunction(()=>document.querySelector('#ag08-showroom').dataset.sceneStatus==='fallback');
  assert.equal(await staticPage.locator('#ag08-showroom canvas').count(),0);assert.equal(meshFetches,0);
  assert.match(await staticPage.locator('#ag08-showroom').evaluate(e=>getComputedStyle(e).backgroundImage),/garage.*\.webp/);
  console.log('PASS data-saving fallback, no model fetch, no GL context');
}finally{await browser?.close();s.closeAllConnections();await new Promise(r=>s.close(r));}
