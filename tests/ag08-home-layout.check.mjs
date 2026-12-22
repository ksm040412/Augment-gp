// Runs the shipped home under the Pages subpath, with the real 3D stage and browser input.
// No GPU claims: Chromium SwiftShader and emulated pointer types are not iOS Safari.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from '../tools/app-files.mjs';
import { openSite, browserArgs } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out=process.env.AGP_AG08_SHOTS, site=await openSite({root:ROOT});
const browser=await chromium.launch(browserArgs);
const rows=[];
try{
 if(out)await mkdir(out,{recursive:true});
 const capture=async(p,w,h)=>{
  await p.setViewportSize({width:w,height:h});
  await p.waitForFunction(async()=>{
   const box=document.getElementById('ag08-showroom');
   if(box.dataset.sceneStatus!=='ready')return false;
   const m=(await import('./js/render/3d/ag08-home-scene.js')).readAG08HomeSceneMetrics(box);
   return m?.width===box.clientWidth && m?.height===box.clientHeight;
  },null,{timeout:120000});
  const result=await p.evaluate(()=>{
    const nav=[...document.querySelectorAll('.menu-route')],focusable=[...document.querySelectorAll('.system-actions a,.system-actions button,.cta,.menu-route,.menu-inspect')].filter(e=>e.offsetHeight>0);
    const box=document.querySelector('.hub-board').getBoundingClientRect(),detail=document.querySelector('.hub-detail').getBoundingClientRect();
    const bad=focusable.map(e=>[e.getAttribute('data-hub-menu')||e.id||e.className,e.getBoundingClientRect()]).filter(([,r])=>r.left<-.5||r.right>innerWidth+.5||r.width<43.99||r.height<43.99).map(([k])=>k);
    return {w:innerWidth,h:innerHeight,links:nav.length,spill:document.documentElement.scrollWidth-innerWidth,bad,
       detailInBody:detail.top>=box.top-1&&detail.bottom<=box.bottom+1,
       size:document.querySelector('#hub-offline-size').textContent,frame:document.getElementById('ag08-showroom').dataset.sceneStatus};
  });
  assert.deepEqual([result.links,result.spill,result.bad,result.detailInBody],[6,0,[],true],JSON.stringify(result));
  rows.push(result);if(out)await p.screenshot({path:join(out,`home-${w}x${h}.jpg`),type:'jpeg',quality:86}); console.log(JSON.stringify(result));
 };
 for(const [mobile,sizes] of [[false,[[1536,709],[1280,720],[1366,768],[1920,1080]]],[true,[[1194,834],[844,390],[667,320],[390,844]]]]){
  const ctx=await browser.newContext({hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',deviceScaleFactor:1,viewport:{width:sizes[0][0],height:sizes[0][1]}});
  const p=await ctx.newPage();p.setDefaultTimeout(90000);await p.goto(site.url+'app.html');await p.waitForSelector('[data-scene-status=ready]',{state:'attached'});
  await p.waitForFunction(()=>document.querySelector('#hub-version').textContent.startsWith('v'));
  assert.equal(await p.locator('#intro').isVisible(),false);
  for(const [w,h] of sizes)await capture(p,w,h);
  if(mobile){
   await p.setViewportSize({width:667,height:320});
   await p.locator('[data-hub-preview=settings]').tap();
   assert.equal(await p.locator('#hub-title').textContent(),'DRIVER SETUP');assert.ok(p.url().endsWith('/app.html'));
   await p.locator('[data-hub-menu=settings]').tap();await p.waitForURL('**/season.html#settings');
  }else{
   await p.locator('[data-hub-menu=garage]').focus();assert.equal(await p.locator('#hub-title').textContent(),'FACTORY GARAGE');
   await p.keyboard.press('Enter');await p.waitForURL('**/garage.html');
  }
  await ctx.close();
 }
 if(out)await writeFile(join(out,'layout.json'),JSON.stringify(rows,null,2));
 console.log('OK · eight compositions, seven requested sizes, rotation, touch preview, one-tap link, keyboard, reduced motion');
}finally{await browser.close();site.close();}
