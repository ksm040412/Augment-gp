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
  ['explicit classic T-Cam','?view=3d&race=1&art=classic&dpr=1','classic'],
  ['explicit stock cockpit','?view=3d&race=1&art=stock&cam=cockpit&dpr=1','classic'],
  ['solo ignores art','?view=3d&drive=1&art=ag06&dpr=1','classic'],
  ['2D ignores art','?art=ag06',null],
  ['explicit AG03','?view=3d&race=1&art=ag03&dpr=1','ag03'],
  ['explicit AG04','?view=3d&race=1&art=ag04&dpr=1','ag04'],
  ['AG05 comparison','?view=3d&race=1&art=ag05&cam=cockpit&dpr=1','ag05'],
  ['explicit AG06 real race','?view=3d&race=1&art=ag06','ag06'],
  ['explicit AG06 real cockpit','?view=3d&race=1&art=ag06&cam=cockpit','ag06'],
  ['explicit AG06','?view=3d&race=1&art=ag06&dpr=1','ag06'],
  ['default missing AG06 entry → stock','?view=3d&race=1&dpr=1','classic','/js/ui/ag06-entry.js'],
  ['default missing AG06 CSS → stock','?view=3d&race=1&dpr=1','classic','/css/ag06-menu.css'],
  ['default missing AG05 renderer → stock','?view=3d&race=1&dpr=1','classic','/js/render/3d/ag05-pack.js'],
  ['default missing both driver BINs → stock cockpit','?view=3d&race=1&cam=cockpit&dpr=1','classic',['/art/ag07/race-cockpit.bin','/art/ag07/ag07-cockpit.bin','/art/ag05/ag05-cockpit.bin']],
  ['optional AG06 hands missing → original AG06 cockpit','?view=3d&race=1&art=ag06&cam=cockpit&dpr=1','ag06','/art/ag06/ag06-gloves.bin'],
  ['explicit AG06 retains AG05 fallback','?view=3d&race=1&art=ag06&dpr=1','ag05','/css/ag06-menu.css'],
];
const gloveCheck=new Set(['explicit stock cockpit','AG05 comparison','explicit AG06 real cockpit',
  'default missing both driver BINs → stock cockpit','optional AG06 hands missing → original AG06 cockpit']);
const opt=/\/(?:art\/ag0[3-6]\/|(?:js\/.*\/|css\/)ag0[3-6]-)/;
const stock=new Map();
const profile=s=>({
  fov:s.car.fov, near:s.car.near, triangles:s.car.triangles, opacity:s.car.pillar.opacity,
  models:s.geometry.layers, detail:s.artDetail??null,
});
let oldPads;
try {
  for (const [label,query,want,block] of cases) {
    if(process.env.AGP_GLOVES_ONLY==='1'&&!gloveCheck.has(label))continue;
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
      if(block)for(const name of [block].flat())await page.route('**'+name,q=>{blocked++;return q.abort();});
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
        if(want==='classic'){
          assert.equal(boot.ag06,undefined);
          assert.equal(await page.locator('#ag06-pause-menu').count(),0);
          if(!block){
            assert.equal(requests.length,0);
            if(query.includes('race=1'))stock.set(boot.view,profile(boot));
          }else{
            assert.equal(boot.artRequested,'ag07');
            assert.deepEqual(profile(boot),stock.get(boot.view));
            assert.ok(!requests.some(url=>/(?:ag04|ag03)-pack\.js$/.test(url)),JSON.stringify(requests));
          }
        }
        if(want==='ag05'&&!block)assert.ok(!requests.some(url=>url.includes('ag06')));
        const missingGloves=block==='/art/ag06/ag06-gloves.bin';
        if(query.includes('cam=cockpit')&&['ag05','ag06'].includes(want)){
          assert.equal(boot.artDetail.cockpit.triangles,want==='ag06'&&!missingGloves?13060:16572);
          assert.equal(requests.some(url=>url.endsWith('/ag06-gloves.bin')),want==='ag06');
        }
        if(block){
          assert.ok(blocked>0);
          if(missingGloves)assert.ok(!boot.artFallback);
          else assert.ok(boot.artFallback);
        }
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
        if(want==='classic')assert.ok(await page.locator('#view3d-dash').isVisible());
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
          if(label==='explicit AG06 real race'){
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
      }
      assert.deepEqual(external,[],label);
      assert.deepEqual(errors,[],label);
      console.log(label,'PASS',want??'2D');
    }finally {await ctx.close();}
  }
}finally {await browser.close();server.close();}
