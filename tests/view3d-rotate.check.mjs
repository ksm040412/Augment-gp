// 화면을 돌릴 때 3D 그림 크기가 실제 화면과 같은지 (사용자 아이폰 신고 2026-12-25: 가로 956 화면에 세로 폭 440 그림이 늘어나 눌려 보임).
// iPhone Safari 는 돌리는 도중 resize 신호를 먼저 보내고 window.innerWidth 를 나중에 바꿀 수 있다. 그 순간을 흉내 낸다:
// 신호가 오는 동안 창 크기가 옛 값으로 읽히고, 뒤늦게 맞는 값이 되어도 신호는 다시 오지 않는다. 실기기 검사를 대신하지 않는다.
// 실행: node tests/view3d-rotate.check.mjs   (AGP_SHOTS=폴더 → 사진)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(0), origin = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), errors = [];
const shots = process.env.AGP_SHOTS;
const snap = (p) => p.evaluate(() => { const s = window.__agp3d.snapshot(), c = document.querySelector('#view3d-canvas'), n = document.querySelector('#view3d-rotate');
  return { w: s.canvasW, h: s.canvasH, cw: c.clientWidth, ch: c.clientHeight, frames: s.frames, rotate: !!n && !n.hidden && n.getClientRects().length > 0 }; });
const drawn = async (p) => { const { frames } = await snap(p); await p.waitForFunction((n) => window.__agp3d.snapshot().frames > n + 3, frames, { timeout: 30000 }); return snap(p); };
try {
  for (const [w, h] of [[956, 440], [844, 390], [1180, 820]]) for (const [name, stale] of [['폭만 늦음', [h, h]], ['폭·높이 모두 늦음', [h, w]], ['늦지 않음', null]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true }), p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => {
      const real = {}; window.__stale = null;
      for (const k of ['innerWidth', 'innerHeight']) { real[k] = Object.getOwnPropertyDescriptor(window, k).get; Object.defineProperty(window, k, { configurable: true, get: () => (window.__stale ? window.__stale[k === 'innerWidth' ? 0 : 1] : real[k].call(window)) }); }
    });
    await p.goto(`${origin}${BASE}?view=3d&race=1&art=classic&dpr=1&cam=cockpit`);
    await p.waitForFunction(() => window.__agp3d?.snapshot().frames > 3, null, { timeout: 60000 });
    await p.setViewportSize({ width: h, height: w }); const tall = await drawn(p);
    assert.deepEqual([tall.w, tall.h, tall.rotate], [h, w, true], '세로');
    // 가로로 돌아오는 동안 옛 값이 읽히고, 신호가 모두 지난 뒤에야 맞는 값이 된다
    await p.evaluate((s) => { window.__stale = s; }, stale);
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400);
    await p.evaluate(() => { window.__stale = null; });
    const wide = await drawn(p); if (shots) await p.screenshot({ path: `${shots}/rotate-${w}-${stale ? stale.join('x') : 'ok'}.png` });
    assert.deepEqual([wide.w, wide.h], [wide.cw, wide.ch], `${w}×${h} ${name}: 그림 크기 = 화면 크기`);
    assert.equal(wide.rotate, false, `${w}×${h} ${name}: 가로에서는 돌리기 안내 없음`);
    console.log(`OK ${w}×${h} ${name}`); await ctx.close();
  }
  assert.deepEqual(errors, []); console.log('PASS view3d-rotate');
} finally { await browser.close(); server.close(); }
