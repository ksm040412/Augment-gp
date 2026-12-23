// Real entry and interruption plus explicitly simulated result fixtures.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});
const key='augment-gp.gpu-test.v1';
try{
  if(process.env.AGP_GPU_UI_ONLY!=='fixture'){
    const real=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,serviceWorkers:'block'}),p=await real.newPage(),access=[];
    await real.addInitScript(key=>{
      if(window===top)localStorage.setItem('game-protection-sentinel','untouched');
      for(const method of ['getItem','setItem','removeItem','clear']){
        const base=Storage.prototype[method];Storage.prototype[method]=function(k,...args){
          if(window!==top||k!==key){console.warn('GPU_STORAGE_ACCESS '+method+' '+k);throw Error('storage forbidden');}
          return base.call(this,k,...args);
        };
      }
    },key);
    p.on('console',m=>{if(m.text().startsWith('GPU_STORAGE_ACCESS'))access.push(m.text())});
    await p.goto(site.url+'gpu-test.html');await p.locator('#start').click();
    const first=await p.waitForSelector('#stage-host iframe',{state:'attached'}),frame=await first.contentFrame();
    await frame.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
    await frame.waitForFunction(()=>window.__agp3d?.snapshot()?.firstFrameMs!==null&&window.__agp3d?.snapshot()?.rearMirror?.ready,{},{timeout:120000});
    const s=await frame.evaluate(()=>__agp3d.snapshot());assert.equal(s.ag07.course,(await import('../js/gpu-test/plan.js')).PLAN.course);
    assert.equal(s.artDetail.vehicles.mounted,8);assert.equal(s.artDetail.vehicles.model,'race-car');assert.equal(s.rearMirror.fps,20);assert.equal(s.view,'tcam');assert.deepEqual(access,[]);
    await p.setViewportSize({width:390,height:844});await p.waitForFunction(()=>!document.querySelector('#stage-host iframe'));
    await p.setViewportSize({width:844,height:390});await p.locator('#stage-host iframe').waitFor({state:'attached'});
    await p.locator('#stop').click();await p.locator('#results').waitFor();assert.equal(await p.locator('#stage-host iframe').count(),0);
    assert.deepEqual(access,[]);console.log('PASS actual 8-car T-Cam + rear + only isolated storage key, rotate invalid/retry, stop removes frame');await real.close();
  }
  if(process.env.AGP_GPU_UI_ONLY!=='real')for(const size of [{width:844,height:390},{width:1194,height:834}]){
    const c=await browser.newContext({viewport:size,deviceScaleFactor:3,hasTouch:true,serviceWorkers:'block',userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),p=await c.newPage();
    await c.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text;}}});Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>{window.__wake=(window.__wake||0)+1;const e=new EventTarget();e.release=async()=>{window.__release=(window.__release||0)+1;e.dispatchEvent(new Event('release'));};return e;}}});});
    const visited=[];
    let failGraphics=false;
    await p.route('**/gpu-test-frame.html?*',route=>{
      const q=new URL(route.request().url()).searchParams,id=q.get('stage'),kind=q.get('kind');visited.push(id);
      const tris=Number(q.get('tris'))||396000,calls=Number(q.get('calls'))||265,dpr=Number(q.get('scale'))||1.5;
      // Deliberately fail at 6m triangles/900 calls, at DPR3, and fixed C combined.
      const bad=kind==='tri'&&tris>=5500000||kind==='draw'&&calls>=850||kind==='resolution'&&dpr===3||kind==='combined'&&id.endsWith('-C');
      const row={id,status:'complete',fps:bad?55:60,low1:bad?45:59,over20:bad?10:2,over34:0,computeMs:2,computeTop1Ms:5,tris,calls,mirrorFrames:400,actualDpr:dpr,resolution:[Math.round(size.width*dpr),Math.round(size.height*dpr)],software:false,gpu:'UI TEST ONLY',minutes:kind==='heat'?Array.from({length:10},(_,i)=>({minute:i+1,seconds:60,fps:60,low1:59,over20:2,mirrorFrames:100,tris,calls})):[]};
      const packet=failGraphics?{gpuTest:true,type:'error',id,reason:'synthetic context loss',graphicsLimit:true}:{gpuTest:true,type:'done',id,row};
      return route.fulfill({contentType:'text/html',body:'<!doctype html><script>setTimeout(()=>parent.postMessage('+JSON.stringify(packet)+',location.origin),40)</script>'});
    });
    await p.goto(site.url+'gpu-test.html');await p.screenshot({path:resolve(out,'v2-intro-'+size.width+'.png')});
    await p.locator('#start').click();await p.locator('#results').waitFor();
    for(const id of ['tri-6000000','tri-5250000','tri-5620000','draw-900','draw-750','draw-820','resolution-3','combined-1.5-A','combined-1.5-B','combined-1.5-C','combined-2-A','combined-2-B','combined-2-C','base-last'])assert.ok(visited.includes(id),id);
    assert.ok(!visited.includes('tri-8000000')&&!visited.includes('draw-1300'));
    assert.equal(await p.evaluate(()=>__wake),1);assert.equal(await p.evaluate(()=>__release),1);
    const layout=await p.evaluate(()=>({w:innerWidth,h:innerHeight,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight,button:document.getElementById('copy').getBoundingClientRect().bottom}));
    assert.ok(layout.scrollW<=layout.w+1&&layout.button<=layout.h+1,JSON.stringify(layout));
    await p.evaluate(()=>{document.getElementById('result-note').textContent='UI 검사 가상 수치 · 실제 성능 아님';});await p.screenshot({path:resolve(out,'v2-result-'+size.width+'.png')});
    await p.locator('#copy').click();const summary=await p.evaluate(()=>__copied);assert.ok(summary.split('\n').length<=30&&!summary.includes('cars'));
    await p.locator('#raw').click();const raw=JSON.parse(await p.evaluate(()=>__copied));assert.equal(raw.rows.length,visited.length);assert.equal(raw.recommendation.combined.dpr,1.5);assert.equal(raw.recommendation.combined.level,'B');assert.equal(raw.recommendation.validated,null);
    await p.locator('#heat-result').click();await p.locator('#results').waitFor();assert.equal(await p.locator('tbody tr').count(),10);
    await p.locator('#raw').click();assert.ok(JSON.parse(await p.evaluate(()=>__copied)).recommendation.validated);
    // Persisted test-only key survives reload; an in-flight marker becomes
    // an interrupted stage, not a measured GPU failure.
    await p.evaluate(key=>{const x=JSON.parse(localStorage.getItem(key));x.mode='standard';x.current={id:'tri-8000000',kind:'tri',label:'삼각형 800만',tris:8000000};localStorage.setItem(key,JSON.stringify(x));localStorage.setItem('game-protection-sentinel','untouched');},key);
    await p.reload();await p.locator('#results').waitFor();assert.match(await p.locator('#result-note').innerText(),/원인 미확정/);
    assert.equal(await p.evaluate(()=>localStorage.getItem('game-protection-sentinel')),'untouched');
    failGraphics=true;await p.locator('#again').click();await p.locator('#start').click();await p.locator('#results').waitFor();assert.match(await p.locator('#result-note').innerText(),/synthetic context loss/);assert.equal(await p.locator('#stage-host iframe').count(),0);
    console.log('PASS simulated scheduler, bisection, combined, heat, wake, recovery, context error, copy/layout',size.width,size.height,layout);await c.close();
  }
}finally{await browser.close();site.close();}
