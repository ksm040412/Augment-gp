// 에어로 필드 에어쇼 배경 실제 화면 검사. AGP_ONLY=ok|free|blocked|stalled|broken|offline
// ok: 8대 경기, free: 자유주행, blocked·stalled·broken: 모델 파일 실패 때 이전 배경으로 진행, offline: 서버를 끈 뒤 진입
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { browserArgs, makeVersion, openSite, status } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), only = process.env.AGP_ONLY;
const RACE = '?view=3d&race=1&art=ag07&track=aero-field&cam=tcam', FREE = '?view=3d&free=1&track=aero-field&cam=cockpit', viewport = { width: 640, height: 360 };
const cases = {
  ok: [RACE, null], free: [FREE, null],
  blocked: [RACE, (r) => r.abort()],
  stalled: [RACE, () => {}],                                             // 답이 영영 오지 않는 서버
  broken: [RACE, (r) => r.fulfill({ status: 200, body: 'not a model' })],
};
const ready = (p) => p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'running' && s.firstFrameMs !== null; }, null, { timeout: 90000 });
const watch = (p) => { const log = { errors: [], warnings: [] }; p.on('pageerror', (e) => log.errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'warning') log.warnings.push(m.text()); }); return log; };
const kept = (log) => log.warnings.some((w) => /Aero Field show models unavailable|air show unavailable|airfield details unavailable/.test(w));
const info = (p) => p.evaluate(() => { const s = __agp3d.snapshot(); return { ready: s.ag07.sceneryReady, course: s.ag07.course, calls: s.calls, triangles: s.triangles }; });
if (only !== 'offline') {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
  try {
    for (const [name, [query, handler]] of Object.entries(cases)) {
      if (only && only !== name) continue;
      const c = await browser.newContext({ viewport, serviceWorkers: 'block' }), p = await c.newPage(), log = watch(p);
      let asked = 0, spare = 0; p.on('request', (r) => { if (r.url().includes('aero-field-models.glb')) spare++; }); await p.route('**/aero-field-show.glb', (r) => { asked++; return handler ? handler(r) : r.continue(); });
      const t0 = Date.now(); await p.goto(base + query); await ready(p); const opened = Date.now() - t0;
      let line;
      if (query === RACE) {
        const tick = () => p.evaluate(() => window.__agp3d.snapshot().drive.race.tick);
        const offer = p.locator('#race-augment-overlay .card').first(); await offer.waitFor({ timeout: 30000 }); await offer.click();   // 출발 전 증강 한 장
        await p.locator('#race-augment-overlay #confirm').click();
        const a = await tick(); await p.waitForFunction((n) => window.__agp3d.snapshot().drive.race.tick > n + 60, a, { timeout: 60000 }); line = '경기 계산 ' + a + ' → ' + await tick();
      } else {
        await p.keyboard.down('ArrowUp'); await p.waitForFunction(() => __agp3d.snapshot().drive.dist > 5, null, { timeout: 60000 }); await p.keyboard.up('ArrowUp');
        line = '달린 거리 ' + (await p.evaluate(() => __agp3d.snapshot().drive.dist)).toFixed(1) + 'm';
      }
      const s = await info(p); assert.equal(s.course, 'aero-field'); assert.equal(s.ready, true); assert.equal(spare, handler ? 1 : 0, name + ' 이전 배경 모델 요청');
      assert.equal(asked, 1, name); assert.deepEqual(log.errors, [], name); assert.equal(kept(log), Boolean(handler), name + ' 경고 ' + log.warnings.join('|'));
      console.log('OK', name, '화면까지', opened + 'ms', line, JSON.stringify(s)); await c.close();
    }
  } finally { await browser.close(); server.close(); }
}
if (!only || only === 'offline') {
  const v = makeVersion(), site = await openSite(v), dir = mkdtempSync(join(tmpdir(), 'agp-aero-'));
  const open = () => chromium.launchPersistentContext(dir, { ...browserArgs, viewport });
  let c = await open();
  try {
    let p = c.pages()[0]; await p.goto(site.url + 'app.html'); await p.click('#save'); await status(p, /오프라인 준비 완료/);
    await c.close(); site.stop(); c = await open(); await c.setOffline(true);
    for (const query of [RACE, FREE]) {
      p = await c.newPage(); const log = watch(p); await p.goto(site.url + query); await ready(p);
      assert.equal((await info(p)).ready, true); assert.deepEqual(log.errors, []); assert.equal(kept(log), false, log.warnings.join('|')); await p.close();
    }
    assert.ok(v.paths.includes('art/ag07/aero-field-show.glb')); console.log('OK offline 8대 경기 · 자유주행, 에어쇼 모델 포함');
  } finally { await c.close(); site.close(); rmSync(dir, { recursive: true, force: true }); v.remove(); }
}
