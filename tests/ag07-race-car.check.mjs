// 블렌더 레이싱카·콕핏 파일이 정상·차단·깨짐·무응답일 때 실제 8대 경기, 차고, 홈이 열리고 계속되는지 본다.
// 하나라도 없으면 차와 콕핏이 함께 지금 모델로 돌아간다. AGP_ONLY=ok|slow500|slow1000|car|cockpit|broken|stalled|stalledCockpit|rooms, AGP_CAR_SHOTS=폴더
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), only = process.env.AGP_ONLY, shots = process.env.AGP_CAR_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
const cases = {
  ok: [null, 'harbor-ring'], slow500: [500, 'harbor-ring'], slow1000: [1000, 'harbor-ring'],            // 초당 KB, 지연 80ms
  car: ['**/race-car.glb', 'aero-field', (r) => r.abort()], cockpit: ['**/race-cockpit.bin', 'harbor-ring', (r) => r.abort()],
  broken: ['**/race-car.glb', 'aero-field', (r) => r.fulfill({ status: 200, body: 'not a model' })], stalled: ['**/race-car.glb', 'aero-field', () => {}],
  stalledCockpit: ['**/race-cockpit.bin', 'harbor-ring', () => {}],
};
const page = async (size = { width: 640, height: 360 }) => {
  const c = await browser.newContext({ viewport: size, serviceWorkers: 'block' }), p = await c.newPage(), errors = [], warnings = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
  return { c, p, errors, warnings };
};
try {
  for (const [name, [pattern, track, handler]] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { c, p, errors, warnings } = await page(); if (handler) await p.route(pattern, handler);
    else if (pattern) { const net = await c.newCDPSession(p); await net.send('Network.enable'); await net.send('Network.setCacheDisabled', { cacheDisabled: true });
      await net.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: pattern * 1000, uploadThroughput: pattern * 1000 }); }
    await p.addInitScript(() => { const seen = window.__loading = []; setInterval(() => { const n = document.getElementById('race-loading'), v = n ? n.dataset.state ?? 'wait' : 'none'; if (seen.at(-1) !== v) seen.push(v); }, 100); });
    const t0 = Date.now(); await p.goto(`${base}?view=3d&race=1&art=ag07&track=${track}&cam=cockpit`);
    await p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'running' && s.firstFrameMs !== null; }, null, { timeout: 120000 });
    const opened = Date.now() - t0, snap = () => p.evaluate(() => { const s = window.__agp3d.snapshot(); return { tick: s.drive.race.tick, model: s.artDetail.vehicles.model, mounted: s.artDetail.vehicles.mounted, cockpit: s.artDetail.cockpit.triangles }; });
    const offer = p.locator('#race-augment-overlay .card').first(); await offer.waitFor({ timeout: 20000 }); await offer.click();
    await p.locator('#race-augment-overlay #confirm').click();
    const loading = await p.evaluate(() => ({ seen: window.__loading, left: document.documentElement.dataset.raceLoading ?? null }));   // 로딩 화면이 오류 없이 끝까지 이어졌는지
    assert.ok(!loading.seen.some((v) => /error|fail/.test(v)) && !loading.left, name + ' 로딩 ' + JSON.stringify(loading));
    const a = await snap(); await p.waitForFunction((n) => window.__agp3d.snapshot().drive.race.tick > n + 60, a.tick, { timeout: 40000 });
    const b = await snap(), fresh = !handler;
    assert.equal(b.model, fresh ? 'race-car' : 'ag04', name); assert.equal(b.mounted, 8, name); assert.deepEqual(errors, [], name);
    assert.equal(b.cockpit > 14000, fresh, name + ' 콕핏은 차와 함께 바뀐다 ' + b.cockpit);
    assert.equal(warnings.some((w) => /Blender (race car|cockpit) unavailable/.test(w)), !fresh, name + ' 경고 ' + warnings.join('|'));
    if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
    console.log('OK', name, '화면까지', opened + 'ms', b.model, '콕핏', b.cockpit, '경기 계산', a.tick, '→', b.tick, '로딩', loading.seen.join('>')); await c.close();
  }
  if (!only || only === 'rooms') for (const lost of [false, true]) {
    const { c, p, errors } = await page({ width: 1000, height: 560 }); if (lost) await p.route('**/race-car.glb', (r) => r.abort());
    await p.route('**/room.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>' }));
    await p.goto(base + 'room.html');
    const seen = await p.evaluate(async () => {
      const api = await import('./js/render/3d/ag07-garage-scene.js'), out = [];
      for (let i = 0; i < 3; i++) {                                  // 세 번 드나들어도 남는 것이 없어야 한다
        const old = document.querySelector('canvas'), cv = document.createElement('canvas'); old.replaceWith(cv);
        const sc = await api.createGarageScene({ canvas: cv }); while (!(sc.metrics().triangles > 0)) await new Promise(requestAnimationFrame);
        const m = sc.metrics(); out.push([m.model.model, m.triangles, m.geometries, m.textures, m.resources.scenes]); if (i < 2) { sc.dispose(); out.at(-1).push(sc.metrics().resources.scenes); }
      }
      return out;
    });
    assert.ok(seen.every((r) => r[0] === (lost ? 'ag04' : 'race-car')), JSON.stringify(seen));
    assert.deepEqual(seen[1], seen[0]); assert.deepEqual(seen[2], seen[0].slice(0, 5)); assert.equal(seen[0][5], 0);
    if (shots) await p.screenshot({ path: `${shots}/garage-${lost ? 'fallback' : 'new'}.png` });
    await p.goto(base + 'app.html'); await p.waitForFunction(() => document.querySelector('#ag08-showroom')?.dataset.sceneStatus === 'ready', null, { timeout: 60000 });
    if (shots) await p.screenshot({ path: `${shots}/home-${lost ? 'fallback' : 'new'}.png` });
    assert.deepEqual(errors, []); console.log('OK 차고 3회·홈', lost ? '지금 차로 표시' : '새 차', JSON.stringify(seen[0])); await c.close();
  }
} finally { await browser.close(); server.close(); }
