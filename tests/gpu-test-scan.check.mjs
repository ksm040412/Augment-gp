// PC geometry/call inventory. No software FPS is used as a budget.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});
const rows=process.env.AGP_GPU_RESUME==='1'?JSON.parse(await readFile(resolve(out,'scan.json'),'utf8')):[];
const fractions=process.env.AGP_GPU_FAST==='1'?[0,.333333,.666667]:[0,.166667,.333333,.5,.666667,.833333];
try{
  for(const course of AG07_COURSES.filter(x=>!process.argv[2]||x.id===process.argv[2])){
    if(fractions.every(f=>['tcam','cockpit'].every(v=>rows.some(r=>r.course===course.id&&r.fraction===f&&r.view===v))))continue;
    const c=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage(),errors=[];
    p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')console.log('browser',m.text());});
    try{
      await p.goto(site.url+'gpu-test-frame.html?view=3d&race=1&track='+course.id+'&cam=tcam&rear=1&sound=0&launchSeed=59&seasonSeed=9&scan=1',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
      for(const fraction of fractions){
        for(const view of ['tcam','cockpit']){
          if(rows.some(r=>r.course===course.id&&r.fraction===fraction&&r.view===view))continue;
          const s=await p.evaluate(async ([f,v])=>__gpuBenchFrame.scanAt(f,v),[fraction,view]);
          assert.equal(s.mounted,8);assert.equal(s.model,'race-car');assert.equal(s.art,'ag07');assert.equal(s.rear,true);assert.equal(s.mirrorFps,20);
          assert.ok(s.tris>0&&s.calls>0);assert.deepEqual(errors,[]);rows.push({course:course.id,fraction,view,s:s.s,tick:s.tick,triangles:s.tris,calls:s.calls,resolution:s.resolution,speed:s.speed});
          console.log(course.id,fraction,view,s.tick,s.tris,s.calls);
          await writeFile(resolve(out,'scan.json'),JSON.stringify(rows,null,2));
        }
      }
      await p.evaluate(()=>__gpuBenchFrame.dispose());
    }finally{await c.close();}
  }
}finally{await browser.close();site.close();}
