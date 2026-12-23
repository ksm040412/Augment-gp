// Actual timed stage and fixed-start witness (software FPS is not a device budget).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import {ROOT} from '../tools/app-files.mjs';
import {PLAN} from '../js/gpu-test/plan.js';
const {chromium}=createRequire(import.meta.url)('playwright'),site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const out=resolve(process.env.AGP_GPU_OUT||'/tmp/agp-gpu-evidence');await mkdir(out,{recursive:true});const rows=[];
try{
  for(const stage of [{kind:'base',id:'base-first'},{kind:'tri',id:'tri-500000',tris:500000}]){
    const c=await browser.newContext({viewport:process.env.AGP_GPU_SMALL==='1'?{width:667,height:320}:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'}),p=await c.newPage();
    try{
      const q=new URLSearchParams({view:'3d',race:'1',track:PLAN.course,cam:'tcam',rear:'1',sound:'0',launchSeed:'59',seasonSeed:'9',tick:String(PLAN.tick),stage:stage.id,kind:stage.kind,...(stage.tris?{tris:String(stage.tris)}:{})});
      await p.goto(site.url+'gpu-test-frame.html?'+q,{waitUntil:'domcontentloaded'});
      p.on('pageerror',e=>console.log('page error',e.message));
      await p.waitForFunction(()=>window.__gpuBenchFrame?.ready,{},{timeout:180000});
      console.log('prepared',stage.id);
      const wait=p.waitForFunction(()=>window.__gpuBenchFrame?.result,{},{timeout:180000});
      const timer=setInterval(async()=>{try{console.log('stage progress',await p.evaluate(()=>{const b=__gpuBenchFrame,s=__agp3d.snapshot();return {phase:b.phase,timing:b.timing,frames:s.frames,tick:s.drive?.tick,status:s.status,hidden:document.hidden};}));}catch{}},15000);
      try{await wait;}finally{clearInterval(timer);}
      const r=await p.evaluate(()=>__gpuBenchFrame.result);rows.push(r);console.log(JSON.stringify({id:r.id,status:r.status,seconds:r.seconds,frames:r.frames,fps:r.fps,start:r.start?.tick,end:r.end.tick,tris:r.tris,calls:r.calls,reason:r.reason}));
      assert.equal(r.model,'race-car');assert.equal(r.mounted,8);assert.equal(r.view,'tcam');assert.equal(r.rear,true);assert.equal(r.start.tick,PLAN.tick);
      assert.ok(['cut','invalid','complete'].includes(r.status));assert.ok(r.end.tick>=r.start.tick);
      assert.equal(await p.evaluate(()=>__gpuBenchFrame.stopped),true);
      await p.waitForFunction(()=>__gpuBenchFrame.contextReleased);
      await writeFile(resolve(out,'live-stages.json'),JSON.stringify(rows,null,2));
    }finally{await c.close();}
  }
  assert.deepEqual(rows[0].start,rows[1].start,'all 8 actual pose/velocity states identical before the measured drive');
  console.log('PASS deterministic initial state and actual measured stage lifecycle');
}finally{await browser.close();site.close();}
