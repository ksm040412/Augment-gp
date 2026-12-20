// Verify shipped entry points with Chromium / software WebGL, not device FPS.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const ctx=await browser.newContext({viewport:{width:800,height:450}});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const open=async(query,{art='ag07',evolution,catalog,damage=!!catalog}={})=>{
    await page.goto(base+query,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>{
      const s=window.__agp3d?.snapshot();
      return s?.status==='failed'||s?.status==='running'&&s.firstFrameMs!==null;
    },null,{timeout:60000});
    const s=await page.evaluate(()=>window.__agp3d.snapshot());
    assert.equal(s.status,'running',JSON.stringify(s));assert.equal(s.art,art);
    assert.equal(s.version,'0.2.71');assert.equal(s.ag07?.evolution,evolution);
    assert.equal(s.ag07?.catalogSize,catalog);assert.equal(!!s.ag07?.damage,damage);
    if(damage){
      assert.equal(Object.keys(s.ag07.damage).length,8);
      assert.ok(Object.values(s.ag07.damage).every(c=>!c.damaged&&Object.values(c.parts).every(x=>x===0)));
      assert.equal(s.ag07.recoveryMode,'both');
      assert.equal(await page.locator('.ag07-damage').isVisible(),false);
    }else assert.equal(s.ag07?.recoveryMode,undefined);
    assert.equal(s.ag07?.sportingTrial,undefined);
    assert.equal(await page.locator('.evo-choice').count(),evolution?3:0);
    return s;
  };
  const common='?view=3d&race=1&dpr=1&seasonSeed=6&launchSeed=59';
  const normal=await open(common,{evolution:true,catalog:30});
  const dmgOff=await open(common+'&damage=0',{evolution:true,catalog:30,damage:false});
  assert.deepEqual(dmgOff.raceSelection.offer.candidates,normal.raceSelection.offer.candidates);
  assert.deepEqual(dmgOff.opponentAugments.receipts,normal.opponentAugments.receipts);
  const back=page.locator('a[href="./ag07.html?damage=0"]'); assert.equal(await back.count(),1);
  await page.goto(new URL(await back.getAttribute('href'),base).href);
  await page.locator('#ag07-course-grid a.course').last().waitFor();
  assert.ok(await page.locator('#ag07-course-grid a.course').evaluateAll(as=>as.length===10&&as.every(a=>new URL(a.href).searchParams.get('damage')==='0')));
  await open(common+'&track=aero-field&damagetest=severe',{evolution:true,catalog:29});
  const rollback=await open(common+'&evolution=0',{evolution:false,catalog:30});
  assert.deepEqual(rollback.raceSelection.offer.candidates,normal.raceSelection.offer.candidates);
  assert.deepEqual(rollback.opponentAugments.receipts,normal.opponentAugments.receipts);
  assert.equal(await page.locator('a[href="./ag07.html?evolution=0"]').count(),1);
  await page.goto(base+'ag07.html?evolution=0');
  await page.locator('#ag07-course-grid a.course').last().waitFor({timeout:30000});
  const links=await page.locator('#ag07-course-grid a.course').evaluateAll(nodes=>nodes.map(n=>new URL(n.href).searchParams.get('evolution')));
  assert.deepEqual(links,Array(10).fill('0'));
  await open(common+'&catalog=20&evolution=1');
  const practice=await open(common+'&track=aero-field&catalog=20&evolution=1');
  assert.equal(practice.raceSelection,null);
  await open('?view=3d&drive=1&art=ag07&evolution=1',{art:'classic'});
  const installFail='**/js/render/3d/ag07-pack.js';
  await page.route(installFail,r=>r.abort());
  await open(common+'&evolution=1',{art:'ag06'});
  const alternateFallback=await open(common+'&track=aero-field&evolution=1',{art:'classic'});
  assert.equal(alternateFallback.raceSelection,null);
  await page.unroute(installFail);
  await page.goto(base+'?evolution=1');
  await page.waitForFunction(()=>document.body.dataset.mode==='drive');
  assert.equal(await page.evaluate(()=>window.__agp3d),undefined);
  assert.deepEqual(errors,[]);
  console.log('default Harbor 30 and Aero 29; seed-identical OFF; 10 chooser links preserve OFF; catalog=20, solo, boot fallbacks and 2D unchanged');
}finally{await browser.close();server.close();}
