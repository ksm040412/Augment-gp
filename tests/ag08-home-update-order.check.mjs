// Reorder one genuine service-worker callback, not the actual installation.
// A delayed IPC progress message must not undo an authoritative waiting state.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeVersion, openSite, browserArgs, status } from './helpers/app-site.mjs';
import { waitUntil } from './helpers/wait-until.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const older=makeVersion(),newer=makeVersion({'js/version.js':s=>s+'\n// update ordering test\n'});
const site=await openSite(older), browser=await chromium.launch({...browserArgs,args:[...browserArgs.args,'--disable-webgl']});
try {
  const ctx=await browser.newContext({reducedMotion:'reduce'}), a=await ctx.newPage();
  await a.goto(site.url+'app.html');await a.click('#save');await status(a,/오프라인 준비 완료/);await a.reload();await status(a,/오프라인 준비 완료/);
  const b=await ctx.newPage();
  await b.addInitScript(()=>{
    const container=navigator.serviceWorker,listen=container.addEventListener.bind(container);
    container.addEventListener=function(type,callback,options){
      if(type!=='message')return listen(type,callback,options);
      return listen(type,function(e){
        if(e.data?.agp&&e.data.type==='progress'&&e.data.done===e.data.total){
          window.__lateProgress={source:e.source,data:e.data,deliver:()=>callback.call(this,e)};return;
        }
        callback.call(this,e);
      },options);
    };
  });
  await b.goto(site.url+'app.html');await status(b,/오프라인 준비 완료/);
  await a.click('#save');await a.waitForSelector('#storage[open]');site.version=newer;await a.click('#check');
  await status(a,/새 버전이 준비/);
  await waitUntil(b, async()=>window.__lateProgress && (await navigator.serviceWorker.getRegistration())?.waiting?.state==='installed');
  const evidence=await b.evaluate(async()=>{
    const {source,data,deliver}=window.__lateProgress, reg=await navigator.serviceWorker.getRegistration();
    const values=()=>({status:document.querySelector('#status').textContent,label:document.querySelector('#save span').textContent,barHidden:document.querySelector('#progress').hidden});
    const before=values();deliver();
    return {before,after:values(),source:source.state,waiting:reg.waiting.state,installing:reg.installing?.state??null,done:data.done,total:data.total};
  });
  console.log('Actual delayed final progress:',JSON.stringify(evidence));
  assert.equal(evidence.done,evidence.total);assert.equal(evidence.installing,null);assert.match(evidence.after.status,/새 버전이 준비/);
  assert.equal(evidence.after.label,'업데이트 적용');assert.equal(evidence.after.barHidden,true);
  console.log('PASS real final progress cannot revert a ready update in the other window.');
} finally {await browser.close();site.close();older.remove();newer.remove();}
