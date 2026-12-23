// Browser scheduler fixture only. Real GPU burden is checked separately by
// gpu-test-driving.check.mjs; no fixture FPS is a device measurement.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const key='augment-gp.gpu-test.v1';
try{
 for(const scenario of ['reload','graphics','outside']){
  const size=process.env.AGP_GPU_RESUME_SIZE==='small'?{width:932,height:320}:{width:844,height:390};
  const c=await browser.newContext({viewport:size,deviceScaleFactor:3,hasTouch:true,serviceWorkers:'block',userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}),p=await c.newPage(),visited=[];
  try{
   await c.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text;}}});});
   await p.route('**/gpu-test-frame.html?*',route=>{
    const q=new URL(route.request().url()).searchParams,id=q.get('stage'),kind=q.get('kind');visited.push(id);
    const tris=Number(q.get('tris'))||396000,calls=Number(q.get('calls'))||265,dpr=Number(q.get('scale'))||1.5;
    if(scenario==='reload'&&id==='tri-8000000')return route.fulfill({contentType:'text/html',body:'<html>in flight</html>'});
    const outside=scenario==='outside'&&(id==='draw-400'||kind==='combined'&&id.endsWith('-0.7'));
    const row={id,status:'complete',fps:60,low1:59,over20:2,over34:0,computeMs:2,computeTop1Ms:5,tris:outside?tris*1.15:tris,calls,mirrorFrames:400,actualDpr:dpr,resolution:[Math.round(size.width*dpr),Math.round(size.height*dpr)],software:false,gpu:'UI TEST ONLY',minutes:kind==='heat'?Array.from({length:10},(_,i)=>({minute:i+1,seconds:60,fps:60,low1:59,over20:2,mirrorFrames:100,tris,calls})):[]};
    const error=scenario==='graphics'&&['tri-8000000','draw-600'].includes(id);
    const packet=error?{gpuTest:true,type:'error',id,reason:'synthetic context loss',graphicsLimit:true}:{gpuTest:true,type:'done',id,row};
    return route.fulfill({contentType:'text/html',body:'<!doctype html><script>setTimeout(()=>parent.postMessage('+JSON.stringify(packet)+',location.origin),30)</script>'});
   });
   await p.goto(site.url+'gpu-test.html');await p.evaluate(()=>localStorage.setItem('game-protection-sentinel','untouched'));await p.locator('#start').click();
   if(scenario==='reload'){
    await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.current?.id==='tri-8000000',key);await p.reload();await p.locator('#results').waitFor();
    assert.match(await p.locator('#result-note').innerText(),/원인 미확정/);
    const b=await p.locator('#resume').boundingBox();assert.ok(b&&b.y+b.height<=size.height+1,'resume button visible without scrolling');
    const count=visited.length;await p.waitForTimeout(200);assert.equal(visited.length,count,'must not auto restart');
    await p.locator('#resume').click();await p.locator('#results').waitFor();
    assert.equal(visited.filter(id=>id==='tri-8000000').length,1);
    assert.ok(visited.includes('draw-400'));
   }else if(scenario==='graphics'){
    await p.locator('#results').waitFor();assert.match(await p.locator('#result-note').innerText(),/synthetic context loss/);
    await p.locator('#resume').click();await p.locator('#results').waitFor();assert.ok(visited.includes('draw-600'));assert.ok(!visited.includes('draw-900'));
    // Second interruption must move to resolution, not repeat either group.
    await p.locator('#resume').click();await p.locator('#results').waitFor();
    assert.equal(visited.filter(id=>id==='tri-8000000').length,1);assert.equal(visited.filter(id=>id==='draw-600').length,1);
    assert.ok(visited.includes('resolution-1.5'));
   }else{
    await p.locator('#results').waitFor();assert.ok(visited.includes('draw-600')&&visited.includes('draw-1300'));
    assert.ok(visited.includes('combined-1.5-0.6')&&visited.includes('combined-3-0.6'));
   }
   assert.ok(visited.some(id=>id.startsWith('combined-')));assert.ok(visited.includes('base-last'));assert.equal(await p.locator('#resume').isVisible(),false);
   assert.equal(await p.locator('#heat-result').isEnabled(),true,scenario);
   await p.locator('#heat-result').click();await p.locator('#results').waitFor();assert.equal(await p.locator('tbody tr').count(),10);
   await p.locator('#raw').click();const raw=JSON.parse(await p.evaluate(()=>__copied));assert.ok(raw.recommendation.validated,scenario);
   if(scenario==='outside'){assert.equal(raw.rows.find(r=>r.id==='draw-400').targetMet,false);assert.equal(raw.recommendation.draw,1300);}
   if(scenario==='graphics'){assert.equal(raw.recommendation.triangle,6000000);assert.equal(raw.recommendation.draw,400);}
   if(scenario==='reload'){assert.equal(raw.recommendation.triangle,6000000);assert.equal(raw.rows.find(r=>r.id==='tri-8000000').status,'interrupted');}
   await p.locator('#copy').click();const summary=await p.evaluate(()=>__copied);
   assert.ok(summary.split('\n').length<=30);if(scenario!=='outside'){assert.match(summary,/중단 단계:.*800만/);assert.match(summary,/삼각형 600만 \(임시\)/);assert.match(await p.locator('#summary').innerText(),/600만 \(임시\)/);}
   assert.equal(await p.evaluate(()=>localStorage.getItem('game-protection-sentinel')),'untouched');assert.equal(await p.locator('#stage-host iframe').count(),0);
   console.log('PASS',scenario, 'manual continuation, no repeat, combined and heat, persistent interruption',visited.join(','));
  }finally{await c.close();}
 }
}finally{await browser.close();site.close();}
