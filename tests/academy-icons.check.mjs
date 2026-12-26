// 아카데미 주행 화면 오른쪽 위 아이콘 네 개(시점·정지·다시·소리)의 그림이 단추 가운데 높이에 있는지 사진의 밝은 점으로 잰다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE, bad = [];
try {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage();
  await p.goto(base + '?view=3d&race=1&academy=1'); await p.waitForFunction(() => window.__agp3d?.snapshot().status === 'running' && !document.querySelector('#race-loading'), null, { timeout: 60000 });
  // 3D 배경의 밝은 부분이 섞이지 않게 단추 줄 바탕만 검게 한다 (배치는 그대로)
  await p.addStyleTag({ content: '#view3d-drive{background:#000!important}#view3d-drive button{background:#000!important}' });
  for (const [width, height] of [[667, 320], [844, 390], [1180, 820], [1366, 768]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(400);
    for (const id of ['view3d-view', 'view3d-pause', 'ac-restart', 'ag07-sound']) {
      const box = await p.locator('#' + id).boundingBox(), clip = { x: box.x + 3, y: box.y + 3, width: box.width - 6, height: box.height - 6 };
      const img = decodePng(await p.screenshot({ clip })); let top = Infinity, bottom = -1;
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const i = (y * img.width + x) * 4; if (Math.min(img.data[i], img.data[i + 1], img.data[i + 2]) > 130) { top = Math.min(top, y); bottom = Math.max(bottom, y); } }
      const off = bottom < 0 ? NaN : ((top + bottom + 1) / 2 / img.height - 0.5) * clip.height, ok = Math.abs(off) <= 2.5;
      console.log(`${ok ? 'OK' : '실패'} ${width}×${height} ${id} 가운데에서 ${off.toFixed(1)}px`); if (!ok) bad.push(`${width} ${id}`);
    }
  }
  assert.deepEqual(bad, []); console.log('PASS academy-icons');
} finally { await browser.close(); server.close(); }
