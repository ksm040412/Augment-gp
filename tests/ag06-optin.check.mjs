// Targeted real entry-point check. Run after AG06's unit tests. No FPS
// measurement (software renderer); no test-only flags in production URLs.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const exe=process.env.AGP_CHROMIUM;
const browser=await chromium.launch({
  ...(exe&&{executablePath:exe}),
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
});
const server=await startServer(0), base='http://127.0.0.1:'+server.address().port+BASE;
const cases=[
  ['stock race','?view=3d&race=1&dpr=1','classic'],
  ['solo ignores art','?view=3d&drive=1&art=ag06&dpr=1','classic'],
  ['2D ignores art','?art=ag06',null],
  ['AG05 comparison','?view=3d&race=1&art=ag05&cam=cockpit&dpr=1','ag05'],
  ['AG06 real cockpit','?view=3d&race=1&art=ag06&cam=cockpit&dpr=1','ag06'],
  ['AG06 missing entry','?view=3d&race=1&art=ag06&dpr=1','ag05','/js/ui/ag06-entry.js'],
  ['AG06 missing CSS','?view=3d&race=1&art=ag06&dpr=1','ag05','/css/ag06-menu.css'],
];
const opt=/\/(?:art\/ag0[3-6]\/|(?:js\/.*\/|css\/)ag0[3-6]-)/;
let oldPads;
try {
  for (const [label,query,want,block] of cases) {
    const ctx=await browser.newContext({viewport:{width:667,height:320},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    try{
      const page=await ctx.newPage(), requests=[], external=[], errors=[];
      let blocked=0;
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',q=>{
        if(opt.test(q.url()))requests.push(q.url().slice(base.length));
        if(!q.url().startsWith(base)&&!q.url().startsWith('data:'))external.push(q.url());
      });
      const cdp=await ctx.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
      if(block)await page.route('**'+block,q=>{blocked++;return q.abort();});
      await page.goto(base+query);
      const state=()=>page.evaluate(()=>window.__agp3d?.snapshot());
      const root=page.locator('#view3d');
      if(want){
        await page.waitForFunction(()=>window.__agp3d?.snapshot()?.status==='running',null,{timeout:30000});
        const boot=await state();
        assert.equal(boot.art,want,JSON.stringify({label,requested:boot.artRequested,fallback:boot.artFallback}));
        assert.equal(await root.evaluate(e=>e.classList.contains('ag06')),want==='ag06');
        assert.equal(await page.locator('head link[href*=ag06]').count(),want==='ag06'?3:0);
        if(query.includes('race=1'))assert.equal(boot.drive.race.cars.length,8);
        if(want==='classic')assert.equal(requests.length,0);
        if(want==='ag05'&&!block)assert.ok(!requests.some(url=>url.includes('ag06')));
        if(block)assert.ok(blocked>0&&boot.artFallback);
      }else{
        const mode=await page.locator('body').evaluate(b=>b.dataset.mode??'2D');
        assert.notEqual(mode,'view3d');
        assert.equal(await state(),undefined);
        assert.equal(requests.length,0);
      }
      if(want==='ag06'||want==='ag05'&&!block||block){
        const offer=page.locator('#race-augment-overlay');
        await offer.waitFor({state:'visible',timeout:15000});
        await offer.locator('.card:not([data-card-id=L03])').first().tap();
        await offer.locator('#confirm').tap();
        await page.waitForFunction(()=>window.__agp3d.snapshot().drive.tick>0);
      }
      if(want==='ag06'||want==='ag05'&&!block){
        const pads=await page.locator('#pads button').evaluateAll(n=>n.map(el=>{
          const r=el.getBoundingClientRect();return [el.dataset.control,r.x,r.y,r.width,r.height];
        }));
        if(want==='ag05')oldPads=pads;
        else {
          assert.deepEqual(pads,oldPads);
          assert.equal((await state()).ag06.owned.length,1);
          assert.equal((await state()).ag06.settings.rearView,false);
          await page.locator('#view3d-pause').tap();
          const paused=await state();
          assert.ok(paused.ag06.menuOpen&&paused.drive.paused);
          await page.locator('#ag06-pause-menu [data-ag06-action=owned]').tap();
          await page.locator('#ag06-pause-menu [data-ag06-page=owned]').waitFor({state:'visible'});
          assert.equal((await state()).drive.tick,paused.drive.tick);
          await page.keyboard.press('Escape');
          await page.keyboard.down('ArrowLeft');
          await page.locator('#ag06-pause-menu [data-ag06-action=resume]').tap();
          await page.keyboard.down('ArrowLeft');
          assert.equal((await state()).drive.input.steer,0);
          await page.keyboard.up('ArrowLeft');
          await page.keyboard.down('ArrowLeft');
          assert.equal((await state()).drive.input.steer,-1);
          await page.keyboard.up('ArrowLeft');
        }
      }
      assert.deepEqual(external,[],label);
      assert.deepEqual(errors,[],label);
      console.log(label,'PASS',want??'2D');
    }finally {await ctx.close();}
  }
}finally {await browser.close();server.close();}
