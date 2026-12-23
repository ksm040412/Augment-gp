// Browser scheduler and storage fixtures. No fixture FPS is a device reading.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const key='augment-gp.gpu-test.v1';
try{
 for(const scenario of ['all','mid','none','unreachable','crash','reload','legacy']){
  const size=scenario==='all'?{width:805,height:368}:{width:932,height:320};
  const c=await browser.newContext({viewport:size,deviceScaleFactor:3,hasTouch:true,serviceWorkers:'block',userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),p=await c.newPage(),visited=[];
  try{
   await c.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text;}}});});
   await p.route('**/gpu-test-frame.html?*',route=>{
    const q=new URL(route.request().url()).searchParams,id=q.get('stage'),kind=q.get('kind');visited.push(id);
    if(kind==='combined')assert.equal(q.get('rest'),'10');
    if(kind==='base')assert.equal(q.get('short'),'1');
    const tris=Number(q.get('tris'))||396000,calls=Number(q.get('calls'))||265,dpr=Number(q.get('scale'))||1.5;
    const bad=kind==='combined'&&(scenario==='none'||scenario==='mid'&&['combined-1.5-C','combined-2-B'].includes(id));
    if(scenario==='reload'&&id==='combined-1.5-C')return route.fulfill({contentType:'text/html',body:'<html>in flight</html>'});
    const error=scenario==='crash'&&id==='combined-1.5-C';
    const unreachable=scenario==='unreachable'&&id==='combined-1.5-A';
    const row={id,status:unreachable?'unreachable':'complete',reason:unreachable?'기본 장면이 목표보다 무거움':'',fps:bad?55:60,low1:bad?44:59,over20:bad?10:2,over34:0,computeMs:2,computeTop1Ms:5,tris,calls,mirrorFrames:400,actualDpr:dpr,resolution:[Math.round(size.width*dpr),Math.round(size.height*dpr)],software:false,gpu:'UI TEST ONLY',minutes:kind==='heat'?Array.from({length:10},(_,i)=>({minute:i+1,seconds:60,fps:60,low1:59,over20:2,mirrorFrames:100,tris,calls})):[]};
    const packet=error?{gpuTest:true,type:'error',id,reason:'synthetic context loss',graphicsLimit:true}:{gpuTest:true,type:'done',id,row};
    return route.fulfill({contentType:'text/html',body:'<!doctype html><script>setTimeout(()=>parent.postMessage('+JSON.stringify(packet)+',location.origin),35)</script>'});
   });
   await p.goto(site.url+'gpu-test.html');await p.evaluate(()=>localStorage.setItem('game-protection-sentinel','untouched'));
   if(scenario==='legacy'){
    await p.evaluate(key=>{const old={id:'combined-3-0.7',kind:'combined',label:'이전 비율',dpr:3,tris:4000000,calls:650,actualDpr:3,resolution:[2500,1000],status:'complete',fps:60,over20:0,mirrorFrames:400,gpu:'legacy',software:false};localStorage.setItem(key,JSON.stringify({schema:2,appVersion:document.title.includes('Augment')?'VERSION_PLACEHOLDER':'',rows:[old],nextGroup:6}));},key);
    // Fill the real app version without guessing it.
    const {VERSION}=await import('../js/version.js');await p.evaluate(({key,VERSION})=>{const z=JSON.parse(localStorage.getItem(key));z.appVersion=VERSION;localStorage.setItem(key,JSON.stringify(z));},{key,VERSION});
    await p.reload();await p.locator('#results').waitFor();assert.equal(await p.locator('#heat-result').isEnabled(),false);
    await p.locator('#again').click();
   }
   await p.locator('#map-start').click();
   if(scenario==='reload'){
    await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.current?.id==='combined-1.5-C',key);await p.reload();
    await p.locator('#results').waitFor();assert.match(await p.locator('#result-note').innerText(),/원인 미확정/);
    const n=visited.length;await p.waitForTimeout(180);assert.equal(visited.length,n,'no automatic restart');
    assert.equal(await p.locator('#heat-result').isEnabled(),true);await p.locator('#resume').click();
   }else if(scenario==='crash'){
    await p.locator('#results').waitFor();assert.match(await p.locator('#result-note').innerText(),/synthetic context loss/);
    assert.equal(await p.locator('#heat-result').isEnabled(),true);assert.equal(await p.locator('#heat-condition').inputValue(),'combined-1.5-B');
    // Heat before continuation must not erase cursor or earlier passes.
    await p.locator('#heat-result').click();await p.locator('#results').waitFor();assert.equal(await p.locator('tbody tr').count(),10);assert.equal(await p.locator('#resume').isVisible(),true);
    await p.locator('#resume').click();
   }
   await p.locator('#results').waitFor();
   assert.ok(visited.includes('base-first')&&visited.includes('base-last'));assert.ok(!visited.some(id=>/^(tri|draw|resolution)-/.test(id)));
   if(['reload','crash'].includes(scenario)){assert.equal(visited.filter(x=>x==='combined-1.5-C').length,1);assert.ok(!visited.includes('combined-1.5-D'));assert.ok(visited.includes('combined-2-A'));}
   if(scenario==='mid'){assert.ok(visited.includes('combined-1.5-C')&&!visited.includes('combined-1.5-D')&&visited.includes('combined-2-B')&&!visited.includes('combined-2-C'));}
   if(scenario==='none'){assert.equal(visited.filter(x=>x.startsWith('combined-')).length,2);assert.equal(await p.locator('#heat-result').isEnabled(),false);assert.match(await p.locator('#heat-reason').innerText(),/통과한 종합 단계가 없어/);}
   else{
    assert.equal(await p.locator('#heat-result').isEnabled(),true);
    if(scenario==='unreachable')assert.ok(visited.includes('combined-1.5-B'));
    assert.equal(await p.locator('#heat-condition').inputValue(),'combined-1.5-B');
    if(scenario==='all'){
      const options=await p.locator('#heat-condition option').count();assert.equal(options,10);
      await p.locator('#heat-result').click();await p.locator('#results').waitFor();assert.equal(await p.locator('tbody tr').count(),10);
      await p.locator('#heat-condition').selectOption('combined-2-E');await p.locator('#heat-result').click();await p.locator('#results').waitFor();
      await p.reload();await p.locator('#results').waitFor();
      await p.locator('#raw').click();const raw=JSON.parse(await p.evaluate(()=>__copied));
      assert.equal(raw.heatHistory.length,2);assert.deepEqual(raw.heatHistory.map(h=>h.conditionId).sort(),['combined-1.5-B','combined-2-E']);
      assert.ok(raw.heatHistory.every(h=>h.minutes.length===10));assert.ok(raw.recommendation.validated);
      await p.locator('#copy').click();const summary=await p.evaluate(()=>__copied);assert.ok(summary.split('\n').length<=30);assert.match(summary,/발열 B ×1.5 통과/);assert.match(summary,/발열 E ×2 통과/);for(const d of ['1.5','2'])for(const l of ['A','B','C','D','E'])assert.ok(summary.includes('종합 '+l+' ×'+d));
    }
   }
   assert.equal(await p.evaluate(()=>localStorage.getItem('game-protection-sentinel')),'untouched');
   const bounds=await p.locator('#copy').boundingBox();assert.ok(bounds&&bounds.y+bounds.height<=size.height+1,JSON.stringify(bounds));
   console.log('PASS',scenario,visited.join(','));
  }finally{await c.close();}
 }
}finally{await browser.close();site.close();}
