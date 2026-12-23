// Actual drawing buffer, not just requested CSS/device scale. Do not
// interpret software-rendered time as a mobile performance reading.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {deadline} from './helpers/gpu-deadline.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
try{
 const native=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:3,serviceWorkers:'block'}),p=await native.newPage();
 await p.goto(site.url+'gpu-test-frame.html?view=3d&race=1&track=harbor-ring&cam=tcam&rear=1&sound=0&launchSeed=59&seasonSeed=9&scan=1&kind=resolution&scale=3');
 await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
 const r=await deadline(p.evaluate(()=>__gpuBenchFrame.scanAt(0,'tcam')),90000,'DPR rear refresh');console.log('Actual scale and buffer',r.actualDpr,r.resolution,r.rearResolution);assert.equal(r.actualDpr,3);assert.deepEqual(r.resolution,[2532,1170]);assert.ok(r.rear);
 await deadline(p.evaluate(()=>__gpuBenchFrame.dispose()),60000,'DPR scene dispose');await p.waitForFunction(()=>__gpuBenchFrame.contextReleased,{},{timeout:30000});await native.close();
}finally{await browser.close();site.close();}
