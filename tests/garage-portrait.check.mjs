// 차고 세로 화면 검사: 폭 320·360·390·430에서 오른쪽이 잘리거나 버튼이 겹치지 않는지 본다. AGP_SHOTS=폴더면 사진도 남긴다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), shots = process.env.AGP_SHOTS;
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE, bad = [];
try {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), p = await c.newPage();
  p.on('pageerror', (e) => bad.push(e.message));
  // 실제 순서처럼 가로로 연 뒤 세로로 돌린다
  await p.goto(base + 'garage.html'); await p.locator('#garage-list button').first().waitFor({ state: 'attached', timeout: 15000 }); p.setDefaultTimeout(8000);
  for (const [width, height] of [[320, 667], [360, 740], [390, 844], [430, 932]]) for (const mode of ['car', 'helmet']) for (const list of ['open', 'closed']) {
    await p.setViewportSize({ width, height }); await p.locator(`#garage-${mode}-tab`).tap();
    if (await p.locator('#garage').getAttribute('data-collection') !== list) await p.locator('#garage-panel-toggle').tap();
    await p.waitForTimeout(150);
    const found = await p.evaluate(() => {
      const W = document.documentElement.clientWidth, out = [], box = (n) => n.getBoundingClientRect(), name = (n) => n.id || n.dataset.preset || n.className || n.textContent.trim();
      const seen = (n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden';
      // 시점 버튼 줄과 목록은 옆·아래로 밀어 볼 수 있으므로, 그 상자 자체만 본다
      const scrolls = (n) => n.parentElement?.closest('.presets,.collection-list');
      for (const n of document.querySelectorAll('#garage *')) if (seen(n) && !n.closest('svg') && n.tagName !== 'OPTION' && !scrolls(n)) { const b = box(n); if (b.right > W + 0.5 || b.left < -0.5) out.push(`넘침 ${name(n)} ${Math.round(b.left)}~${Math.round(b.right)}/${W}`); }
      const buttons = [...document.querySelectorAll('#garage button,#garage a')].filter((n) => seen(n) && !scrolls(n));
      for (const n of buttons) { const b = box(n); if (b.width < 43.5 || b.height < 43.5) out.push(`작음 ${name(n)} ${b.width}x${b.height}`); }
      const solid = [...buttons, ...[...document.querySelectorAll('.bay,.driver,.brand')].filter(seen)];
      solid.forEach((a, i) => solid.slice(i + 1).forEach((b) => { const x = box(a), y = box(b); if (x.width && y.width && x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5) out.push(`겹침 ${name(a)} × ${name(b)}`); }));
      // 상자 안 글자가 잘리거나 이웃 글자 위로 삐져나오는지
      for (const n of document.querySelectorAll('.garage-head .btn,.garage-modes button,.back,#garage-level')) if (seen(n) && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1) && getComputedStyle(n).display !== 'inline') out.push(`글자 잘림 ${name(n)}`);
      const level = box(document.querySelector('#garage-level')), tabs = box(document.querySelector('.garage-modes')); if (level.left < tabs.right) out.push('레벨 글자가 탭과 겹침');
      const strip = document.querySelector('.presets'); strip.scrollLeft = 1e4; const last = box(strip.lastElementChild), s = box(strip); if (seen(strip) && last.right > s.right + 1) out.push('마지막 시점 버튼에 닿을 수 없음');
      strip.scrollLeft = 0; if (seen(strip) && box(strip.firstElementChild).left < s.left - 1) out.push('첫 시점 버튼에 닿을 수 없음');
      return out;
    });
    const tag = `${width}×${height} ${mode} 목록 ${list}`; if (found.length) { bad.push(tag); console.log('실패 ' + tag + '\n   ' + found.join('\n   ')); } else console.log('OK ' + tag);
    if (shots) await p.screenshot({ path: `${shots}/garage-${width}-${mode}-${list}.png` });
  }
  assert.deepEqual(bad, []); console.log('PASS garage-portrait');
} finally { await browser.close(); server.close(); }
