// Actual full rear-updated frames. These are counts, not device FPS.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {within} from '../js/gpu-test/metrics.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs),out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});
const c=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage(),rows=process.env.AGP_GPU_RESUME==='1'?JSON.parse(await readFile(resolve(out,'calibration.json'),'utf8')):[];
try{
  await p.goto(site.url+'gpu-test-frame.html?view=3d&race=1&track=harbor-ring&cam=tcam&rear=1&sound=0&launchSeed=59&seasonSeed=9&scan=1',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
  // Lower actual baseline demonstrates the dial without removing any scenery.
  const base=await p.evaluate(()=>__gpuBenchFrame.scanAt(1/3,'tcam'));console.log('calibration base',base.tris,base.calls,base.tick);
  let triangleCalls=rows.find(x=>x.kind==='tri')?.actualCalls??null;
  for(const [kind,tri,calls] of [['tri',350000,0],['tri',500000,0],['tri',700000,0],['tri',1000000,0],['tri',1500000,0],['draw',430000,150],['draw',430000,250],['draw',430000,400]]){
    const previous=rows.findIndex(x=>x.kind===kind&&x.targetTris===tri&&x.targetCalls===calls);
    const capture=kind==='tri'&&tri===700000;
    if(previous>=0)continue;
    const r=await p.evaluate(async ([k,t,c,shot])=>__gpuBenchFrame.sampleLoad(k,t,c,shot),[kind,tri,calls,capture]);
    if(previous>=0)rows.splice(previous,1);
    rows.push({kind,targetTris:tri,targetCalls:calls,actualTris:r.tris,actualCalls:r.calls,extra:r.extra,base:r.base,mirror:r.rear,model:r.model,resolution:r.resolution});
    console.log(JSON.stringify(rows.at(-1)));await writeFile(resolve(out,'calibration.json'),JSON.stringify(rows,null,2));
    assert.ok(r.rear&&r.mounted===8&&r.model==='race-car');assert.ok(within(r.tris,tri),JSON.stringify(rows.at(-1)));
    if(kind==='draw')assert.ok(within(r.calls,calls),JSON.stringify(rows.at(-1)));
    else {assert.equal(r.extra.calls,8);assert.equal(r.calls-r.base.calls,8);triangleCalls??=r.calls;assert.ok(within(r.calls,triangleCalls),JSON.stringify(rows.at(-1)));}
    if(capture&&r.shot)await writeFile(resolve(out,'visible-rocks.jpg'),Buffer.from(r.shot.split(',')[1],'base64'));
  }
  await p.evaluate(()=>__gpuBenchFrame.dispose());
  assert.equal(await p.evaluate(()=>__gpuBenchFrame.stopped),true);
  await p.waitForFunction(()=>__gpuBenchFrame.contextReleased);
}finally{await c.close();await browser.close();site.close();}
