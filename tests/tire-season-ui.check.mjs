// Software Chromium, two real season ledgers on one origin; no patched storage or simulation.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(90000);
  // One real 3D frame per navigation is sufficient for the persistence test.
  // Keep production simulation and input, avoid SwiftShader blocking fresh taps.
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),source=await response.text(),draw='    scene.frame(dt, rearViewFrame(now));';
    assert.equal(source.split(draw).length,2);
    await route.fulfill({response,body:source.replace(draw,'    if(!window.__qaSeasonDrew){window.__qaSeasonDrew=true;scene.frame(dt,rearViewFrame(now));}')});
  });
  const tap=async target=>{await target.waitFor({state:'visible'});assert.equal(await target.isEnabled(),true);await target.tap({force:true});};
  const button=(text,exact=true)=>page.getByRole('button',{name:text,exact});
  const durable=()=>page.evaluate(()=>localStorage.getItem('augment-gp.championship.v1'));
  const create=async query=>{
    await page.goto(base+'season.html'+query);await button(/^새 시즌/,false).tap();await button('시즌 생성').tap();
    await button('1전 경기 소개').waitFor();
  };
  await create(''); const previous=await durable();assert.ok(JSON.parse(previous).state.id);
  await create('?tires=1');assert.equal(await durable(),previous);
  await button('1전 경기 소개').tap();await button('경기 시작').tap();
  await page.waitForURL(u=>u.searchParams.get('seasonRound')==='1'&&u.searchParams.get('tires')==='1');
  const offer=page.locator('#race-augment-overlay');
  await tap(offer.locator('.card[data-card-id]').first());await tap(offer.locator('#confirm:not(:disabled)'));
  const picker=page.locator('#ag07-tire-picker');
  await tap(picker.locator('label[data-compound="hard"]'));await tap(button('타이어 확정'));
  await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('augment-gp.trial-tires-1.championship.checkpoint.')&&
    localStorage.getItem(k).includes('"hard"')));
  await page.reload();
  await page.waitForFunction(()=>window.__agp3d?.snapshot()?.firstFrameMs!=null);
  assert.equal(await picker.isVisible(),false,'chosen compound cannot be changed after refresh');
  assert.equal(await durable(),previous);
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('augment-gp.championship.checkpoint.'))),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: 844×390 touch, official season A + isolated trial season B; real pregrid augment and hard tire, lap-journal persisted and restored without re-selection; official bytes unchanged.');
}finally{
  await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
