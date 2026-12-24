// 에어로 필드 모델 파일(GLB)이 정상·차단·무응답·깨짐일 때 실제 8대 경기가 열리고 계속 진행되는지 본다. AGP_ONLY=ok|blocked|stalled|broken
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), only = process.env.AGP_ONLY;
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
const cases = {
  ok: null,
  blocked: (r) => r.abort(),
  stalled: () => {},                                                     // 답이 영영 오지 않는 서버
  broken: (r) => r.fulfill({ status: 200, body: 'not a model' }),
};
try {
  for (const [name, handler] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const c = await browser.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block' }), p = await c.newPage(), errors = [], warnings = [];
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
    await p.route('**/aero-field-show.glb', (r) => r.abort());   // 에어쇼 모델이 없을 때 나오는 이전 배경을 검사한다
    let asked = 0; await p.route('**/aero-field-models.glb', (r) => { asked++; return handler ? handler(r) : r.continue(); });
    const t0 = Date.now(); await p.goto(base + '?view=3d&race=1&art=ag07&track=aero-field&cam=tcam');
    await p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'running' && s.firstFrameMs !== null; }, null, { timeout: 60000 });
    const opened = Date.now() - t0, tick = () => p.evaluate(() => window.__agp3d.snapshot().drive.race.tick);
    const offer = p.locator('#race-augment-overlay .card').first(); await offer.waitFor({ timeout: 20000 }); await offer.click();   // 출발 전 증강 한 장
    await p.locator('#race-augment-overlay #confirm').click();
    const a = await tick(); await p.waitForFunction((n) => window.__agp3d.snapshot().drive.race.tick > n + 60, a, { timeout: 40000 });
    assert.equal(asked, 1, name); assert.deepEqual(errors, [], name);
    assert.equal(warnings.some((w) => w.includes('airport models unavailable')), name !== 'ok', name + ' 경고 ' + warnings.join('|'));
    console.log('OK', name, '화면까지', opened + 'ms', '경기 계산', a, '→', await tick()); await c.close();
  }
} finally { await browser.close(); server.close(); }
