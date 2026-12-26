// 2-4: 실제 2D·3D 주소에서, 테스트 브라우저 안에서만 10랩 결승 직전 상태를 배치한다.
import { stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}${BASE}`;
const custom = process.env.AGP_CHROMIUM;
const browser = await chromium.launch(custom ? { executablePath: custom, args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] } : {});

async function checkRoute(query, size, is3d, { course = '하버 링', practice = false, late = [] } = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route(url=>url.pathname.endsWith(is3d?'/js/ui/view3d.js':'/js/main.js'), async route => {
      const response = await route.fetch();
      let source = await response.text();
      // 테스트 러너에만 race 참조를 노출한다. 배포 코드에는 결승 지름길이 없다.
      if (is3d) {
        assert.ok(source.includes('  let drive = null,'));
        source = (practice ? source : stage2TrackOnly(source))
          .replace('  let drive = null,', '  window.__finishFixture = () => drive?.race; let drive = null,');
      } else source += '\nwindow.__finishFixture = () => race;\n';
      await route.fulfill({ response, body: source });
    });
    const read = () => page.evaluate(is3d => (is3d ? window.__agp3d : window.__agp).snapshot().raceResult, is3d);
    await page.goto(base + query);
    await page.waitForFunction(is3d => !!window.__finishFixture?.() && !!(is3d ? window.__agp3d : window.__agp)?.snapshot().raceResult, is3d, { timeout: 40000 });
    const open = page.locator('#race-results-open');
    const dialog = page.getByRole('dialog', { name: '경기 결과' });
    await open.waitFor({ state: 'hidden' });
    assert.equal((await read()).phase, 'racing');
    if (practice) {
      const snap = await page.evaluate(() => window.__agp3d.snapshot());
      assert.equal(snap.ag07.course, 'aero-field');
      assert.equal(snap.ag07.practice, true);
      assert.equal(snap.raceSelection, null);
      assert.equal(await page.locator('#race-augment-overlay').count(), 0);
    }
    await page.evaluate(async (late) => {
      const { poseAt, project } = await import(new URL('./js/sim/track.js', location.href).href);
      const race = window.__finishFixture(), t = race.track;
      race.lights = null; // 테스트 준비에서만 첫 6초 신호 대기를 건너뛴다.
      const cp = t.checkpoints.length - 1;
      for (const c of race.cars) {
        const d = c.isPlayer ? 2.0 : 42 + c.slot * 7;
        const p = poseAt(t, t.length - d), lat = c.isPlayer ? 1.2 : c.slot % 2 ? -2.6 : 2.6;
        const v = c.isPlayer ? 29 : 28, x = p.x - Math.sin(p.heading)*lat, y = p.y + Math.cos(p.heading)*lat;
        const s = c.session, q = project(t, x, y, p.index);
        Object.assign(s.car, { x,y, heading:p.heading,vx:Math.cos(p.heading)*v,vy:Math.sin(p.heading)*v });
        Object.assign(s, { ...q, dist: 9*t.length + q.s, lap: 9, lastCp: cp, nextCp: 0, started:true, anchorS: t.checkpoints[cp],
          anchorDist: 9*t.length + t.checkpoints[cp], lapStart: -40, bestLap: 38.4, lapTimes: Array(9).fill(39.5), surface:'asphalt' });
        if (late.includes(c.id)) Object.assign(s, { lap: 7, dist: 7*t.length + q.s, anchorDist: 7*t.length + t.checkpoints[cp], lapTimes: Array(7).fill(39.5) }); // 30초 안에 못 들어올 차
      }
      window.__resultsRaf = 0;
      const noteFrame = () => { window.__resultsRaf++; if (!document.querySelector('#race-results[open]')) requestAnimationFrame(noteFrame); };
      requestAnimationFrame(noteFrame);
    }, late);
    await dialog.waitFor({ timeout: 40000 });
    assert.equal(await dialog.locator('.race-results-course').innerText(), course + ' · 결승');
    assert.equal(await dialog.getByRole('table', { name: course + ' 경기 결과', exact: true }).count(), 1);
    const stats = await page.evaluate(() => {
      const r = window.__finishFixture(), player = r.byId['car-0'];
      const container = document.querySelector('#race-results'), controls = [...container.querySelectorAll('button:not([hidden])')];
      const scroll = container.querySelector('.race-results-table');
      const box = container.getBoundingClientRect();
      const geom = { fits: box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1,
        buttons: controls.map(b => b.getBoundingClientRect().height),
        horizontal: scroll.scrollWidth - scroll.clientWidth };
      return { geom, frames: window.__resultsRaf, wonLap: player.session.lap, tick: r.tick, finishTick: player.finishTick, finalOrder: r.finishOrder };
    });
    const points = await dialog.locator('tbody tr td:last-child').allTextContents();
    assert.equal(stats.finalOrder.length, 8 - late.length);
    assert.equal(stats.wonLap, 10);
    assert.ok(stats.tick > stats.finishTick); // 플레이어 뒤에도 일반 물리가 몇 틱 더 돌았다.
    assert.ok(stats.frames > 2); // 한 프레임에서 다 돌리지 않았다.
    assert.ok(stats.geom.fits && stats.geom.horizontal <= 1 && stats.geom.buttons.length === 4 && stats.geom.buttons.every(h => h >= 44), JSON.stringify(stats.geom));
    assert.deepEqual(points.map(Number), [10,8,6,5,4,3,2,1].map((n, i) => i < 8 - late.length ? n : 0));
    const times = await dialog.locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.cells[2].textContent));
    assert.deepEqual(times.map((v) => v.startsWith('리타이어')), Array.from({ length: 8 }, (_, i) => i >= 8 - late.length));
    if (late.length) { assert.equal(stats.tick, stats.finishTick + 1800); await dialog.screenshot({ path: process.env.AGP_CAPTURES ? process.env.AGP_CAPTURES + '/retired-' + (is3d ? '3d' : '2d') + '.png' : undefined }); }
    assert.equal(await dialog.locator('tbody tr').count(), 8);
    assert.equal(await dialog.getByRole('button', {name:'증강 조합 보기'}).count(), 0);
    const first = (await read()).result;
    assert.equal(first.pointsTotal, late.length ? 36 : 39);
    assert.deepEqual(first.entries.filter(e => !e.retired).map(e => e.carId), stats.finalOrder);
    assert.deepEqual(first.entries.filter(e => e.retired).map(e => e.carId).sort(), late);
    for (let i=0;i<2;i++) {
      if (i === 0) await dialog.getByRole('button', {name:'화면 보기'}).tap();
      else await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(), false);
      await page.waitForFunction(() => document.activeElement?.id === 'race-results-open');
      if (i === 0) await open.tap();
      else await open.press('Enter');
      assert.equal(await dialog.locator('tbody tr').count(), 8);
      assert.deepEqual((await read()).result, first);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    assert.ok(await dialog.isVisible());
    assert.deepEqual((await read()).result, first);
    await page.setViewportSize(size);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 60000 }),
      dialog.getByRole('button', { name:'다시 경기' }).tap(),
    ]);
    await page.waitForFunction(is3d => !!window.__finishFixture?.() && !!(is3d ? window.__agp3d : window.__agp)?.snapshot().raceResult, is3d, { timeout: 60000 });
    assert.equal((await read()).phase, 'racing');
    assert.equal((await read()).result, null);
    assert.deepEqual(errors, []);
    console.log(`통과 ${is3d ? '3D' : '2D'} ${size.width}×${size.height} · 8대 ${late.length ? '36점, 2대 리타이어' : '39점'} · ${stats.tick-stats.finishTick}틱 나눠 계산 · 닫기/재열기/회전/새 경기`);
  } finally { await ctx.close(); }
}

async function checkSolo(query, is3d) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  try {
    const p=await ctx.newPage();
    await p.goto(base+query);
    await p.waitForFunction(is3d => is3d ? !!window.__agp3d?.snapshot()?.drive : !!window.__agp?.snapshot()?.drive, is3d, { timeout: 40000 });
    assert.equal(await p.locator('#race-results').count(), 0);
    console.log(`통과 ${is3d?'3D':'2D'} 단독 주행에는 결과 화면 없음`);
  } finally { await ctx.close(); }
}

try {
  await checkRoute('?race=1', { width: 568, height: 320 }, false);
  await checkRoute('?view=3d&race=1&dpr=1', { width:844, height:390 }, true);
  await checkRoute('?race=1', { width: 844, height: 390 }, false, { late: ['car-2', 'car-5'] });
  await checkRoute('?view=3d&race=1&dpr=1', { width: 667, height: 320 }, true, { late: ['car-2', 'car-5'] });
  await checkRoute('?view=3d&race=1&track=aero-field&catalog=20&dpr=1', { width:667, height:320 }, true,
    { course:'에어로 필드', practice:true });
  await checkSolo('?solo=1', false);
  await checkSolo('?view=3d&drive=1&dpr=1', true);
} finally { await browser.close(); server.close(); }
