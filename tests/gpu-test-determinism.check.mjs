// Two independently initialized real AG07 race scenes, not replay fixtures.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {PLAN} from '../js/gpu-test/plan.js';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs),rows=[];
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});
try{
  for(let i=0;i<2;i++){
    const c=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage();
    try{
      await p.goto(site.url+'gpu-test-frame.html?view=3d&race=1&track='+PLAN.course+'&cam=tcam&rear=1&sound=0&launchSeed=59&seasonSeed=9&scan=1',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>__gpuBenchFrame?.ready,{},{timeout:120000});
      const x=await p.evaluate(()=>__gpuBenchFrame.scanAt(0,'tcam'));assert.equal(x.tick,PLAN.tick);assert.equal(x.mounted,8);assert.equal(x.model,'race-car');assert.ok(x.rear);
      rows.push({tick:x.tick,s:x.s,cars:x.cars,speed:x.speed});await p.evaluate(()=>__gpuBenchFrame.dispose());
      await p.waitForFunction(()=>__gpuBenchFrame.contextReleased,{},{timeout:30000});
      console.log('actual independent state',i+1,x.tick,x.tris,x.calls,'GPU context released');
    }finally{await c.close();}
  }
  assert.deepEqual(rows[0],rows[1]);await writeFile(resolve(out,'determinism.json'),JSON.stringify(rows,null,2));console.log('PASS identical seeded 8-car state and actual context release');
}finally{await browser.close();site.close();}
