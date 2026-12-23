// First scenario exercises real independent AG07 entry and interruption.
// Second uses isolated intercepted frame results only to verify table,
// scheduler, copy and thermal UI (not measured FPS or actual heat).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});
try{
  if(process.env.AGP_GPU_UI_ONLY!=='fixture'){
  const real=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,serviceWorkers:'block'}),p=await real.newPage(),access=[];
  await real.addInitScript(()=>{
    for(const key of ['localStorage','sessionStorage'])Object.defineProperty(window,key,{get(){console.warn('GPU_STORAGE_ACCESS '+key);throw Error('storage forbidden')},configurable:true});
  });
  p.on('console',m=>{if(m.text().startsWith('GPU_STORAGE_ACCESS'))access.push(m.text())});
  await p.goto(site.url+'gpu-test.html');await p.locator('#start').click();
  const first=await p.waitForSelector('#stage-host iframe',{state:'attached'}),frame=await first.contentFrame();
  await frame.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
  await frame.waitForFunction(()=>window.__agp3d?.snapshot()?.firstFrameMs!==null&&window.__agp3d?.snapshot()?.rearMirror?.ready,{},{timeout:120000});
  const s=await frame.evaluate(()=>__agp3d.snapshot());assert.equal(s.ag07.course,(await import('../js/gpu-test/plan.js')).PLAN.course);
  assert.equal(s.artDetail.vehicles.mounted,8);assert.equal(s.artDetail.vehicles.model,'race-car');assert.equal(s.rearMirror.fps,20);assert.equal(s.view,'tcam');assert.deepEqual(access,[]);
  // Rotation invalidates the active isolated frame, then landscape restores
  // a fresh document. Stop the retried stage and make sure no iframe remains.
  await p.setViewportSize({width:390,height:844});await p.waitForFunction(()=>!document.querySelector('#stage-host iframe'));
  await p.setViewportSize({width:844,height:390});await p.locator('#stage-host iframe').waitFor({state:'attached'});
  await p.locator('#stop').click();await p.locator('#results').waitFor();assert.equal(await p.locator('#stage-host iframe').count(),0);
  assert.deepEqual(access,[]);console.log('PASS actual 8-car T-Cam + rear + storage trap, rotate invalid/retry, stop removes renderer frame');
  await real.close();
  }

  if(process.env.AGP_GPU_UI_ONLY!=='real')for(const size of [{width:844,height:390},{width:1194,height:834}]){
    const c=await browser.newContext({viewport:size,hasTouch:true,serviceWorkers:'block',userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),page=await c.newPage();
    await c.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text;}}});});
    // Test harness only: simulate timing data to verify UI independent of GPU.
    let loads=0;
    await page.route('**/gpu-test-frame.html?*',route=>{
      loads++;
      const query=new URL(route.request().url()).searchParams,id=query.get('stage'),kind=query.get('kind');
      const tris=Number(query.get('tris'))||396000,calls=Number(query.get('calls'))||265;
      const row={id,status:'complete',targetMet:true,fps:60,low1:58.5,over20:2,over34:0,tris,calls,mirrorFrames:400,resolution:[1266,585],software:false,gpu:'UI TEST ONLY',minutes:kind==='heat'?Array.from({length:10},(_,i)=>({minute:i+1,fps:60-i/10,low1:59-i/10})):[]};
      return route.fulfill({contentType:'text/html',body:'<!doctype html><script>setTimeout(()=>parent.postMessage('+JSON.stringify({gpuTest:true,type:'done',id,row})+',location.origin),50)</script>'});
    });
    await page.goto(site.url+'gpu-test.html');await page.screenshot({path:resolve(out,'intro-'+size.width+'.png')});
    await page.locator('#start').click();await page.locator('#results').waitFor();
    assert.equal(loads,10);assert.equal(await page.locator('tbody tr').count(),10);
    const layout=await page.evaluate(()=>({w:innerWidth,h:innerHeight,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight,button:document.getElementById('copy').getBoundingClientRect().bottom}));
    assert.ok(layout.scrollW<=layout.w+1&&layout.scrollH<=layout.h+1&&layout.button<=layout.h,JSON.stringify(layout));
    await page.evaluate(()=>{document.getElementById('result-note').textContent='UI 배치 검사용 가상 데이터 · 실제 성능 아님';});
    await page.screenshot({path:resolve(out,'ui-fixture-results-'+size.width+'.png')});
    await page.locator('#copy').click();const copy=JSON.parse(await page.evaluate(()=>__copied));assert.equal(copy.rows.length,10);
    assert.equal(copy.recommendation.triBudget,1050000);assert.equal(await page.locator('#heat-result').isEnabled(),true);
    await page.locator('#heat-result').click();await page.locator('#results').waitFor();assert.equal(await page.locator('tbody tr').count(),10);assert.equal(loads,11);
    console.log('PASS UI-only table/copy/thermal',size.width,size.height,layout);await c.close();
  }
}finally{await browser.close();site.close();}
