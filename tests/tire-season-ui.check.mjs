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
  await offer.locator('.card[data-card-id]').first().tap();await offer.locator('#confirm').tap();
  const picker=page.locator('#ag07-tire-picker');
  await picker.locator('label[data-compound="hard"]').tap();await button('타이어 확정').tap();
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
