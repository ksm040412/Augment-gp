// Compare the actual #135 official showroom with this branch, without shipping
// either repository in a browser. Requires local QA-only Chromium and Playwright.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
import {startServer,BASE} from './serve.mjs';
const baseline=process.env.AGP_STAGE3_ROOT;
if(!baseline)throw Error('set AGP_STAGE3_ROOT to a checkout of the approved career 3 baseline');
const old=await import(pathToFileURL(resolve(baseline,'tools/serve.mjs')).href);
const bs=await old.startServer(0),ns=await startServer(0);
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const sizes=[1000,560],rows=[];try{
 for(const round of [[['#135 CAR',bs,''],['STAGE4 CAR',ns,''],['HELMET',ns,'?mode=helmet']],[['HELMET',ns,'?mode=helmet'],['STAGE4 CAR',ns,''],['#135 CAR',bs,'']]]){
  for(const [stage,srv,query] of round){
   const p=await browser.newPage({viewport:{width:sizes[0],height:sizes[1]},deviceScaleFactor:1});
   await p.goto('http://127.0.0.1:'+srv.address().port+BASE+'garage.html'+query);
   await p.waitForFunction(()=>window.garageMetrics?.()?.frames>0,null,{timeout:90000});
   const result=await p.evaluate(()=>{const m=window.garageMetrics();return {navigationToObservedFrameMs:Math.round(performance.now()),setupMs:Math.round(m.loadMs),width:m.width,height:m.height,drawCalls:m.drawCalls,triangles:m.triangles,textures:m.textures,geometry:m.geometries};});
   rows.push({stage,...result});console.log(JSON.stringify(rows.at(-1)));await p.close();
  }
 }
}finally{await browser.close();for(const s of [ns,bs]){s.closeAllConnections();await new Promise(r=>s.close(r));}}
