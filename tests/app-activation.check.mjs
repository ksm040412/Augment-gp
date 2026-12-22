// P2 회귀(#147 독립 검수): 새 버전을 다 받은 뒤 적용 직전에 저장본이 유실·손상되고 네트워크까지 끊겨도 이전 정상 버전으로 실행되는지 실제 Chromium 으로 확인.
// 파일 삭제/손상 × 수동 적용/모든 창 종료 뒤 자동 활성화. 이어서 네트워크 복구 → 다시 받기 → 적용, 기록 유지, 버전 혼용 없음을 본다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { browserArgs, makeVersion, openSite, status } from './helpers/app-site.mjs';
import { waitUntil } from './helpers/wait-until.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
// 화면(html)과 부품(js)에 버전을 함께 적어 한 화면이 두 버전을 섞어 쓰는지 본다
const mark = (n) => ({ 'js/version.js': (s) => s + '\nglobalThis.__part = ' + n + ';\n', 'season.html': (s) => s.replace('</body>', '<i data-v="' + n + '"></i></body>'), 'career.html': (s) => s.replace('</body>', '<i data-v="' + n + '"></i></body>') });
const v1 = makeVersion(mark(1)), v2 = makeVersion(mark(2)), v3 = makeVersion(mark(3));
const browser = await chromium.launch(browserArgs), only = process.env.AGP_ONLY;
const RECORDS = { 'agp:academy:v1:pass1': '1', 'augment-gp.ag07-controls.v1': '{"keep":1}', 'other-game.save': 'keep' };

async function scenario(path, harm, auto) {
  const name = `${auto ? '자동 활성화' : '수동 적용'} · ${path} ${harm}`, site = await openSite(v1), c = await browser.newContext({ viewport: { width: 844, height: 390 } });
  c.setDefaultTimeout(30000);
  try {
    let home = await c.newPage(); const errors = []; c.on('weberror', (e) => errors.push(String(e.error())));
    await home.goto(site.url + 'season.html#new'); await home.getByText('시즌 생성', { exact: true }).first().click(); await home.waitForFunction(() => localStorage.getItem('augment-gp.championship.v1'));
    await home.evaluate(async (r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); await (await caches.open('other-game-v9')).put('./x', new Response('keep')); }, RECORDS);
    await home.goto(site.url + 'career.html'); await home.locator('[data-v]').waitFor({ state: 'attached' }); await home.goto(site.url + 'garage.html'); await home.waitForTimeout(500);
    const records = (p) => p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    await home.goto(site.url + 'app.html'); const before = await records(home); assert.ok(JSON.parse(before).length >= 4);
    await home.click('#save'); await status(home, /오프라인 준비 완료/); await home.reload(); await status(home, /오프라인 준비 완료/);
    site.version = v2; await home.reload(); await status(home, /새 버전이 준비/);
    // 대기 중인 새 저장본만 망가뜨리고 서버를 끊는다
    await home.evaluate(async ([rev, path, harm]) => { const n = (await caches.keys()).find((k) => k.startsWith('agp-pwa:') && k.endsWith(':' + rev)), k = await caches.open(n), u = new URL(path, location.href).href;
      if (harm === '삭제') { if (!await k.delete(u)) throw Error('지울 파일 없음'); } else await k.put(u, new Response('손상된 내용', { headers: { 'content-type': 'text/html' } })); }, [v2.revision, path, harm]);
    site.stop();
    if (auto) { // 다른 주소의 창만 남기고 앱 창을 모두 닫는다 → 브라우저가 저절로 활성화
      await home.close(); home = await c.newPage(); await home.goto('about:blank'); await home.waitForTimeout(800); await home.goto(site.url + 'app.html');
      await waitUntil(home, async () => { const r = await navigator.serviceWorker.getRegistration(); return r.active?.state === 'activated' && !r.waiting; });
      await status(home, /이전 버전으로 실행/);
    } else { await home.click('#save'); await status(home, /적용하지 못했습니다.*지금 버전/); }
    const plays = async (n) => { const p = await c.newPage();
      for (const f of ['season.html', 'career.html']) { const r = await p.goto(site.url + f); assert.equal(r.status(), 200, name + ' ' + f); assert.equal(await p.locator('[data-v]').getAttribute('data-v'), String(n), name + ' 화면 버전');
        assert.equal(await p.evaluate(() => import('./js/version.js').then(() => globalThis.__part)), n, name + ' 부품 버전'); }
      assert.equal((await p.goto(site.url + '?race=1&seasonSeed=7&round=3&diff=hard')).status(), 200); await p.locator('#screen').waitFor(); assert.match(p.url(), /seasonSeed=7&round=3&diff=hard/);
      assert.equal((await p.goto(site.url + 'garage.html')).status(), 200); assert.equal((await p.goto(site.url + 'academy.html')).status(), 200); await p.close(); };
    await plays(1); assert.equal(await records(home), before);
    // 앱 홈을 다시 열어도(오프라인) 같은 버전. 서비스 워커가 멈췄다 다시 켜진 경우도 본다
    const cdp = await browser.newBrowserCDPSession(); for (const t of (await cdp.send('Target.getTargets')).targetInfos) if (t.type === 'service_worker' && t.url.startsWith(site.url)) await cdp.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
    await plays(1);
    // 네트워크 복구: 경기 창이 열려 있으면 바꾸지 않고, 닫은 뒤 다시 받아 적용
    site.reset(); const race = await c.newPage(); await race.goto(site.url + '?race=1&seasonSeed=7'); await race.locator('#screen').waitFor(); await race.evaluate(() => { window.__alive = 1; });
    await home.evaluate(() => dispatchEvent(new Event('online'))); await home.waitForTimeout(700);
    if (!auto) { await home.click('#save'); await status(home, /다른 게임 창 1개/); } else await status(home, /경기 창이 열려/);
    assert.equal(await race.evaluate(() => window.__alive), 1); await race.close();
    if (auto) { await home.click('#save'); await status(home, /새 버전이 준비/); }
    await Promise.all([home.waitForEvent('load'), home.click('#save')]); await status(home, /오프라인 준비 완료/);
    const fetched = site.log.map((x) => x.rel).filter((p) => p !== 'ag-worker.js'); assert.ok(fetched.length <= 1, '망가진 파일만 다시 받음: ' + fetched);
    site.stop(); await plays(2); assert.equal(await records(home), before);
    assert.deepEqual((await home.evaluate(() => caches.keys())).sort(), ['agp-pwa:' + site.url + ':' + v2.revision, 'other-game-v9'].sort()); assert.deepEqual(errors, []);
    console.log('OK ' + name + ' → 이전 버전 유지 → 복구 뒤 새 버전 · 기록 동일');
  } catch (e) { throw new Error(name + ': ' + e.message, { cause: e }); } finally { await c.close(); site.close(); }
}
// 이전 버전으로 실행 중일 때 더 새로운 버전(v3)이 나온 경우: 망가진 v2 를 건너뛰고 v3 로
async function newer() {
  const site = await openSite(v1), c = await browser.newContext(); c.setDefaultTimeout(30000);
  try {
    let home = await c.newPage(); await home.goto(site.url + 'app.html'); await home.click('#save'); await status(home, /오프라인 준비 완료/); await home.reload(); await status(home, /오프라인 준비 완료/);
    site.version = v2; await home.reload(); await status(home, /새 버전이 준비/);
    await home.evaluate(async (rev) => { const n = (await caches.keys()).find((k) => k.endsWith(':' + rev)); await caches.delete(n); }, v2.revision); // 저장본 전체 유실
    site.stop(); await home.close(); home = await c.newPage(); await home.waitForTimeout(800); await home.goto(site.url + 'app.html'); await status(home, /이전 버전으로 실행/);
    await home.goto(site.url + 'season.html'); assert.equal(await home.locator('[data-v]').getAttribute('data-v'), '1');
    site.reset(); site.version = v3; await home.goto(site.url + 'app.html'); await status(home, /새 버전이 준비/);
    await Promise.all([home.waitForEvent('load'), home.click('#save')]); await status(home, /오프라인 준비 완료/); site.stop();
    await home.goto(site.url + 'season.html'); assert.equal(await home.locator('[data-v]').getAttribute('data-v'), '3'); assert.equal((await home.evaluate(() => caches.keys())).length, 1);
    console.log('OK 저장본 전체 유실 → 이전 버전 → 더 새로운 버전으로 이동');
  } finally { await c.close(); site.close(); }
}
try {
  const jobs = [['season.html', '삭제', false], ['season.html', '손상', false], ['season.html', '삭제', true], ['season.html', '손상', true]];
  if (only !== 'newer') await Promise.all([jobs[0], jobs[2]].map((j) => scenario(...j)));
  if (only !== 'newer') await Promise.all([jobs[1], jobs[3]].map((j) => scenario(...j)));
  await newer();
  console.log('PASS app-activation');
} finally { await browser.close(); for (const v of [v1, v2, v3]) v.remove(); }
