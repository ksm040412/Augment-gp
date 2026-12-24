// 웹에서 직접 쓰는 2D·3D 경기와 일반·오류 복귀의 시즌 그리드만 검사한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { createSeasonGrid } from '../js/sim/season-grid.js';
import { parseRaceSetup, racePaces } from '../js/ui/race-setup.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}${BASE}`;
const custom = process.env.AGP_CHROMIUM;
const browser = await chromium.launch(custom ? {
  executablePath: custom, args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
} : {});
const common = { viewport: { width:844,height:390 }, deviceScaleFactor:1, isMobile:true, hasTouch:true };
let count = 0;

async function checkRace(page, mode, seed) {
  await page.waitForFunction(mode => {
    if (!mode) return window.__agp?.snapshot().race?.cars?.length === 8;
    const s = window.__agp3d?.snapshot();
    return s?.status === 'running' && s.drive?.race?.cars?.length === 8 && s.rivals?.visible === 7;
  }, mode, { timeout:40000 });
  const out = await page.evaluate(mode => {
    const s = mode ? window.__agp3d.snapshot() : window.__agp.snapshot();
    const race = mode ? s.drive.race : s.race;
    return { cars:race.cars, rivals:mode ? s.rivals.visible : null, setup:race.setup };
  },mode);
  const order = [...createSeasonGrid(seed),'car-0'];
  assert.deepEqual(out.cars.map(c=>c.id),order);
  assert.deepEqual(out.cars.map(c=>c.slot),[1,2,3,4,5,6,7,8]);
  assert.deepEqual(out.cars.map(c=>c.control),[...Array(7).fill('ai'),'human']);
  const expectedSetup = parseRaceSetup(new URL(page.url()).searchParams);
  assert.deepEqual(out.setup,expectedSetup);
  const paces = racePaces(expectedSetup);
  for (const c of out.cars.slice(0,7)) assert.equal(c.pace,paces[c.id]);
  if (mode) assert.equal(out.rivals,7);
  count++;
}

try {
  const ctx = await browser.newContext(common);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(base+'?race=1');
  await checkRace(p,false,1);
  await p.goto(base+'?view=3d&race=1&art=classic&dpr=1');
  await checkRace(p,true,1);
  await p.goto(base+'?seasonSeed=42&round=1&diff=easy');
  await checkRace(p,false,42);
  await p.reload();
  await checkRace(p,false,42);
  await p.goto(base+'?view=3d&race=1&art=classic&seasonSeed=42&round=3&diff=hard&dpr=1');
  await checkRace(p,true,42);
  await p.reload();
  await checkRace(p,true,42);
  const opener=p.locator('#race-augment-overlay .card:not([data-card-id="L03"])').first();
  await opener.click();
  await p.locator('#race-augment-overlay #confirm').click();
  await p.locator('#view3d-bar a').click();
  assert.equal(p.url(),base+'?race=1&seasonSeed=42&round=3&diff=hard');
  await checkRace(p,false,42);
  await p.goto(base+'?solo=1&seasonSeed=42');
  await p.waitForFunction(()=>!!window.__agp?.snapshot().drive);
  assert.equal(await p.evaluate(()=>window.__agp.snapshot().race),null);
  await p.goto(base+'?view=3d&drive=1&seasonSeed=42&dpr=1');
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status === 'running' && !!window.__agp3d.snapshot().rivals);
  const solo = await p.evaluate(()=>window.__agp3d.snapshot());
  assert.equal(solo.drive.race,null);
  assert.equal(solo.rivals.count,0);
  assert.deepEqual(errors,[]);
  await ctx.close();

  // 3D 모듈은 로드됐어도 WebGL을 못 쓰는 상황과, 모듈 다운로드 자체가 실패한 상황을 각각 확인한다.
  for (const fail of ['webgl','module']) {
    const broken = await browser.newContext(common);
    const fallback = await broken.newPage();
    if (fail === 'webgl') await fallback.addInitScript(()=>{
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type,...args) {
        return type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl' ? null : get.call(this,type,...args);
      };
    });
    else await fallback.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>route.abort('failed'));
    await fallback.goto(base+'?view=3d&race=1&art=classic&seasonSeed=42&round=2&diff=hard');
    await fallback.locator(fail === 'webgl' ? '#view3d-msg a' : '.boot-error a').click();
    assert.equal(fallback.url(),base+'?race=1&seasonSeed=42&round=2&diff=hard');
    await checkRace(fallback,false,42);
    await broken.close();
  }
  console.log(`시즌 그리드 실제 경기 ${count}/9, 2D·3D 단독 유지, 정상/오류 2D 복귀 성공`);
} finally {
  await browser.close();
  server.close();
}
