// Only adjacent versions are simulated: serve one actual #112 module at a time.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const files=['js/sim/augment.js','js/sim/race-loop.js','js/sim/stage4-restart.js'];
try{
  for(const file of files){
    const previous=execFileSync('git',['show','d0f8513:'+file],{encoding:'utf8'});
    const p=await browser.newPage({viewport:{width:800,height:450}}),errors=[];
    p.on('pageerror',error=>errors.push(error.message));
    await p.route('**/'+file,route=>route.fulfill({contentType:'text/javascript; charset=utf-8',body:previous}));
    await p.goto(base+'?view=3d&race=1&dpr=1&seasonSeed=6&launchSeed=59');
    await p.waitForFunction(()=>{
      const s=window.__agp3d?.snapshot();
      return document.body.dataset.bootError||s?.status==='failed'||s?.status==='running'&&s.firstFrameMs!==null;
    },null,{timeout:60000});
    const s=await p.evaluate(()=>window.__agp3d?.snapshot());
    assert.equal(s?.status,'running',JSON.stringify({file,s,errors}));
    assert.equal(s.art,'ag07');assert.equal(s.ag07.catalogSize,30);assert.equal(s.ag07.evolution,false);
    assert.equal(s.raceSelection.offer.candidates.length,3);assert.equal(await p.locator('.evo-choice').count(),0);
    const first=p.locator('#race-augment-overlay .card[data-card-id=C06]');
    await first.click();await p.locator('#race-augment-overlay #confirm').click();
    await p.waitForFunction(()=>window.__agp3d.snapshot().drive.tick>3);
    assert.deepEqual(errors,[]);
    console.log(file+' from #112: 30-card AG07 race opens and runs with no evolutionary UI');
    await p.close();
  }
}finally{await browser.close();server.close();}
