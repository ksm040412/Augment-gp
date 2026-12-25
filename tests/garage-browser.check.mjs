// Renderer-backed garage check. No career fixtures or reward overrides; locked cars are previewed only.
// AGP_CHROMIUM=/path/to/chromium AGP_GARAGE_SHOTS=/tmp/agp-garage node tests/garage-browser.check.mjs
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const sizes=[[667,320],[844,390],[1194,834],[1366,768]].filter(([width])=>!process.env.AGP_GARAGE_SIZES||process.env.AGP_GARAGE_SIZES.split(',').includes(String(width)));
assert.ok(sizes.length,'no matching viewport');
const ids=['original','arctic-white','carbon-black','crimson-edge','electric-blue','solar-flare','jade-racing','nebula','ghost','apex-hunter','world-champion','augment-legend','bubblegum','retro-sunset','citrus','checkered','tidal','sakura-night','prism','dragon'];
const shots=process.env.AGP_GARAGE_SHOTS; if(shots)await mkdir(shots,{recursive:true});
const server=await startServer(),root='http://127.0.0.1:'+server.address().port+BASE;
let browser;const reports=[],proof={};
const shotsFile=(name)=>join(shots,name+'.png');
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  for(const [width,height] of sizes){
    const mobile=width<1300,ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));
    const shot=async(name)=>{if(shots)await p.screenshot({path:shotsFile(name),animations:'disabled'});};
    const $=s=>p.locator(s);
    const metrics=()=>p.evaluate(()=>window.garageMetrics());
    const drawn=async id=>{await p.waitForFunction(id=>{const m=window.garageMetrics?.();return m?.livery===id&&m.model?.liveryId===id&&m.frames>0&&m.drawCalls>0&&m.triangles>1000;},id);};
    const tap=async(s)=>{const b=$(s);await b.scrollIntoViewIfNeeded();if(mobile)await b.tap();else await b.click();};
    const select=async id=>{await tap('[data-livery-id="'+id+'"]');await drawn(id);};
    const preset=async id=>{await tap('[data-preset="'+id+'"]');await p.waitForFunction(id=>window.garageMetrics()?.camera.preset===id,id);};
    const fit=async()=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal page overflow');};
    const panel=async open=>{
      const b=$('#garage-panel-toggle');
      if(await b.isVisible() && (await b.getAttribute('aria-expanded'))!==String(open)) await tap('#garage-panel-toggle');
    };
    // Rendering is intentionally on demand: let already scheduled work settle; do not demand idle draws.
    const waitFrames=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    const load=async()=>{await p.goto(root+'garage.html');await $('html[data-scene=ready]').waitFor({state:'attached'});await p.waitForFunction(()=>window.garageMetrics()?.frames>0);};
    await load(); await fit();
    const initial=await metrics(),sceneReadyMs=await p.evaluate(()=>Math.round(performance.now()));
    console.log(width+'x'+height,'ready',sceneReadyMs,JSON.stringify(initial));assert.equal(initial.livery,'original');assert.ok(initial.triangles>1000);
    if(initial.autoRotate) await tap('#garage-auto');await waitFrames();
    await shot('garage-'+width);
    await panel(true);if(width===667)await shot('garage-667-library');assert.equal(await $('[data-livery-id]').count(),ids.length);
    assert.deepEqual((await $('[data-livery-id]').evaluateAll(ns=>ns.map(n=>n.dataset.liveryId))).sort(),[...ids].sort());
    if(width===844){
      await select('dragon');assert.ok(await $('#garage-list').evaluate(n=>n.scrollTop>0));
      assert.equal(await $('#garage-detail-status').innerText(),'잠금');
      assert.equal(await $('#garage-progress-text').innerText(),'0 / 3');
      assert.match(await $('#garage-livery-state').innerText(),/AG ORIGINAL/);
      await shot('garage-844-dragon');
    }
    await select('world-champion');assert.ok(await $('#garage-equip').isDisabled());assert.equal(await $('#garage').getAttribute('data-equipped'),'original');
    if(width===1366)await shot('locked-world-champion');
    await select('arctic-white');assert.ok(await $('#garage-equip').isEnabled());await tap('#garage-equip');
    await p.waitForFunction(()=>document.querySelector('#garage').dataset.equipped==='arctic-white');
    await select('augment-legend');assert.ok(await $('#garage-equip').isDisabled());
    await p.reload();await drawn('arctic-white');const equippedLoadMs=(await metrics()).loadMs;assert.equal(await $('#garage').getAttribute('data-equipped'),'arctic-white');
    if((await metrics()).autoRotate)await tap('#garage-auto');
    await panel(false);await fit();
    // Keyboard navigation on desktop, actual pointer wheel/orbit on desktop, CDP touch pinch on mobile.
    if(width===1366){
      const canvas=$('#garage-canvas'),b=await canvas.boundingBox(),x=b.x+b.width*.45,y=b.y+b.height*.50;
      const it=await metrics();await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+54,y+16,{steps:4});await p.mouse.up();
      await p.waitForFunction(v=>Math.abs(window.garageMetrics().camera.yaw-v)>.01,it.camera.yaw);
      await p.mouse.wheel(0,160);await p.waitForFunction(v=>Math.abs(window.garageMetrics().camera.distance-v)>.02,it.camera.distance);
      await panel(true);await waitFrames();const orbit=(await metrics()).camera;await select('crimson-edge');assert.deepEqual((await metrics()).camera,orbit);
      await $('#garage-reset').focus();await $('#garage-reset').press('Enter');await p.waitForFunction(()=>window.garageMetrics().camera.preset==='front-quarter');
      await tap('#garage-auto');const a=(await metrics()).camera.yaw;await p.waitForFunction(y=>Math.abs(window.garageMetrics().camera.yaw-y)>.002,a);await tap('#garage-auto');
      for(const id of ['front','side','rear','top','rear-quarter','front-quarter'])await preset(id);
    }else if(width===844){
      const b=await $('#garage-canvas').boundingBox(),x=Math.round(b.x+b.width*.46),y=Math.round(b.y+b.height*.47);
      const ss=await ctx.newCDPSession(p),start=(await metrics()).camera.distance;
      const pt=(id,dx)=>({id,x:x+dx,y,radiusX:3,radiusY:3,force:1});
      await ss.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt(0,-18)]});
      await ss.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt(0,-18),pt(1,18)]});
      for(const r of [23,32,40])await ss.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[pt(0,-r),pt(1,r)]});
      await ss.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await ss.detach();
      await p.waitForFunction(d=>Math.abs(window.garageMetrics().camera.distance-d)>.02,start);
    }
    await tap('#garage-toggle-ui');await p.waitForFunction(()=>document.querySelector('#garage').dataset.ui==='hidden');
    assert.ok(await $('#garage-show-ui').isVisible());await tap('#garage-show-ui');await p.waitForFunction(()=>document.querySelector('#garage').dataset.ui==='shown');
    if(width===1366){
      await panel(true);await preset('front-quarter');await select('original');await waitFrames();
      const baseline=await metrics();
      for(const view of ['front-quarter','rear-quarter']){
        await preset(view);
        let stable=null;
        for(const id of ids){
          await select(id);await waitFrames();
          const m=await metrics();assert.deepEqual(m.camera,stable??m.camera);stable=m.camera;
          (proof[view]??={})[id]={drawCalls:m.drawCalls,triangles:m.triangles,textures:m.textures,geometries:m.geometries};
          if(shots)await $('#garage-canvas').screenshot({path:shotsFile(view+'-'+id),animations:'disabled',style:'.scene-frame > :not(canvas){visibility:hidden!important}'});
        }
      }
      // A full tour twice must release previous allocations after switching back to stock.
      await preset('front-quarter');await select('original');await waitFrames();const after=await metrics();
      for(const k of ['triangles','drawCalls','geometries','textures'])assert.equal(after[k],baseline[k],'stock resource drift: '+k);
      assert.deepEqual(after.resources,baseline.resources);
      await select('electric-blue');await preset('side');await waitFrames();
      const beforeLoss=await metrics();
      await p.evaluate(()=>{const gl=document.querySelector('#garage-canvas').getContext('webgl2');window.qaLose=gl.getExtension('WEBGL_lose_context');if(!window.qaLose)throw Error('WebGL context loss unsupported');window.qaLose.loseContext();});
      await p.waitForFunction(()=>window.garageMetrics()?.contextLost===true);
      await p.evaluate(()=>window.qaLose.restoreContext());await p.waitForFunction(()=>{const m=window.garageMetrics?.();return m&&!m.contextLost&&m.drawCalls>0;});
      await waitFrames();const restored=await metrics();assert.equal(restored.livery,'electric-blue');assert.deepEqual(restored.camera,beforeLoss.camera);
      // Three's first pass after loss may rebuild its cube environment (12 temporary
      // triangles); compare the next steady-state production frame to the prior side view.
      await preset('side');await waitFrames();const steadyRestored=await metrics();
      assert.equal(steadyRestored.triangles,beforeLoss.triangles);assert.equal(steadyRestored.drawCalls,beforeLoss.drawCalls);
      console.log('restored frame triangles: before/first/steady',beforeLoss.triangles,restored.triangles,steadyRestored.triangles);
      // A real pagehide cleanup occurs during navigation; capture before the document disappears.
      for(let i=0;i<3;i++){
        await p.evaluate(async()=>{
          const {garageSceneResources}=await import('./js/render/3d/ag07-garage-scene.js?v=driver1');
          if(garageSceneResources().scenes!==1)throw Error('wrong live scene registry');
          window.addEventListener('pagehide',()=>sessionStorage.setItem('agp.qa.garage-disposed',JSON.stringify({view:window.garageMetrics(),resources:garageSceneResources()})),{once:true});
        });
        await p.goto(root+'season.html');const disposed=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('agp.qa.garage-disposed')));
        assert.ok(disposed&&disposed.view===null,'pagehide retained an active garage');
        for(const k of ['scenes','listeners','loops','observers'])assert.equal(disposed.resources[k],0,k+' retained');
        await load();await drawn('arctic-white');assert.equal((await metrics()).resources.scenes,1);
      }
    }
    assert.deepEqual(errors,[]);reports.push({width,height,mobile,sceneReadyMs,equippedLoadMs,initial});console.log(width+'x'+height,'PASS',{stockLoadMs:initial.loadMs,equippedLoadMs});
    await ctx.close();
  }
  if(shots){await writeFile(join(shots,'metrics.json'),JSON.stringify({renderer:'Chromium software SwiftShader',reports,proof},null,2));}
}finally{await browser?.close();await new Promise(r=>server.close(r));}
