// 실제 Chromium 서비스 워커로 확인: 첫 저장 중단·이어받기, 업데이트 성공·실패, 손상 복구, 중복 탭, 온라인 분리, 저장본 삭제, 화면 크기.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { browserArgs, makeVersion, openSite, status } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.env.AGP_APP_CAPTURES; if (shots) await mkdir(shots, { recursive: true });
const mark = (n) => ({ 'js/version.js': (s) => s + '\nexport const APP_TEST_VERSION = ' + n + ';\n', 'season.html': (s) => s.replace('</body>', '<i data-test-version="' + n + '"></i></body>') });
const v1 = makeVersion(mark(1)), v2 = makeVersion(mark(2)), v3 = makeVersion(mark(3));
const site = await openSite(v1), browser = await chromium.launch(browserArgs);
const ok = (t) => console.log('OK ' + t);
try {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 } }); c.setDefaultTimeout(30000);
  const errors = [], home = await c.newPage(); home.on('pageerror', (e) => errors.push(String(e)));
  const text = () => home.locator('#status').innerText(), press = (p = home) => p.click('#save');
  const cacheNames = () => home.evaluate(() => caches.keys());
  const version = async (p) => { await p.goto(site.url + 'season.html'); return p.locator('[data-test-version]').getAttribute('data-test-version'); };

  // 1. 첫 방문: 등록 없음, 첫 연출은 창마다 한 번, 화면 크기
  // The 1.55 s intro starts in the parser. A slow initial load can legitimately
  // finish after it has gone; observe the real, styled element in that document.
  await home.addInitScript(() => {
    window.__introWasVisible = false;
    const observe = new MutationObserver(() => {
      const n = document.querySelector('#intro');
      if (!n || n.hidden || !n.getClientRects().length) return;
      const style = getComputedStyle(n);
      if (style.display !== 'none' && style.visibility === 'visible' && Number(style.opacity) > 0) {
        window.__introWasVisible = true; observe.disconnect();
      }
    });
    observe.observe(document, {subtree:true, childList:true, attributes:true, attributeFilter:['hidden']});
    addEventListener('load', () => observe.disconnect(), {once:true});
  });
  await home.goto(site.url + 'app.html');
  assert.equal(await home.evaluate(() => window.__introWasVisible), true, 'first launch displayed the intro');
  await status(home, /저장 전.*인터넷이 있어야/);
  assert.equal(await home.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
  await home.locator('#intro').waitFor({state:'detached'}); await home.reload();
  assert.equal(await home.locator('#intro').isVisible(), false);
  assert.equal(await home.evaluate(() => window.__introWasVisible), false, 'same window never replayed the intro');
  for (const [width, height] of [[1366, 768], [1194, 834], [1024, 768], [844, 390], [667, 320], [390, 844], [834, 1194]]) {
    await home.setViewportSize({ width, height });
    const m = await home.evaluate(() => ({ w: document.documentElement.scrollWidth - innerWidth, h: document.documentElement.scrollHeight - innerHeight,
      out: [...document.querySelectorAll('header button,.cta,nav a')].filter((e) => { const r = e.getBoundingClientRect(); if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return false; return r.left < 0 || r.right > innerWidth + 1 || r.width < 44 || r.height < 44; }).length }));
    assert.deepEqual([m.w <= 0, m.out], [true, 0], width + '×' + height + JSON.stringify(m));
    if (width > height && height >= 390) assert.ok(m.h <= 1, `세로 넘침 ${width}×${height}: ${m.h}`);
    if (shots) await home.screenshot({ path: `${shots}/home-${width}x${height}.jpg`, type: 'jpeg', quality: 80 });
    for (const [id, open] of [['#install-help', '#install']]) { await home.click(open); const b = await home.locator(id).boundingBox(); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= width + 1 && b.y + b.height <= height + 1, id);
      if (shots && width === 844) await home.screenshot({ path: `${shots}/install-844.jpg`, type: 'jpeg', quality: 80 }); await home.locator(id + ' form button').click(); }
  }
  await home.setViewportSize({ width: 844, height: 390 });
  const calm = await browser.newContext({ reducedMotion: 'reduce' }), quiet = await calm.newPage(); await quiet.goto(site.url + 'app.html'); assert.equal(await quiet.locator('#intro').isVisible(), false); await calm.close();
  ok('첫 방문·연출·감속 설정·7개 화면 크기');

  // 2. 웹으로 바로 들어와도, 앱에서 들어와도 메인 메뉴는 앱 홈 하나. 옵션 없는 첫 주소는 앱 홈으로 가고 뒤로 가기가 되풀이되지 않는다
  const web = await (await browser.newContext()).newPage();
  for (const p of ['season', 'ag07', 'academy']) { await web.goto(site.url + p + '.html'); await web.getByRole('link', { name: /메인 메뉴/ }).first().click(); await web.waitForURL('**/app.html'); }
  for (const p of ['garage', 'career']) { await web.goto(site.url + p + '.html'); await web.getByRole('link', { name: /메인 메뉴/ }).first().click(); await web.waitForURL('**/app.html'); }
  await web.goto(site.url + 'career.html'); await web.goto(site.url); await web.waitForURL('**/app.html'); assert.equal(await web.locator('#screen').count(), 0);
  await web.goBack(); await web.waitForURL('**/career.html'); await web.goForward(); await web.waitForURL('**/app.html');
  await web.goto(site.url + 'season.html'); await web.getByRole('link', { name: '앱 설치 · 오프라인 저장' }).click(); await web.waitForURL('**/app.html'); await web.context().close();
  for (const p of ['season', 'academy']) { await home.goto(site.url + p + '.html'); await home.locator('a[href="./app.html"]').first().click(); await home.waitForURL('**/app.html'); }
  await home.goto(site.url + 'ag07.html'); await home.getByRole('link', { name: '메인 메뉴' }).click(); await home.waitForURL('**/app.html');
  ok('메인 메뉴 = 앱 홈 (웹·앱 같음) · 첫 주소 이동 · 뒤로 가기');

  // 3. 기존 기록과 다른 앱 캐시를 심고, 저장 중 끊김 → 재시도 이어받기
  await home.goto(site.url + 'season.html#new'); await home.getByText('시즌 생성', { exact: true }).first().click();
  await home.waitForFunction(() => localStorage.getItem('augment-gp.championship.v1'));
  await home.evaluate(async () => { localStorage.setItem('agp:academy:v1:pass1', '1'); localStorage.setItem('other-game.save', 'keep'); localStorage.setItem('augment-gp.ag07-controls.v1', '{"keep":1}');
    await (await caches.open('other-game-v9')).put('./x', new Response('keep')); });
  const records = () => home.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  await home.goto(site.url + 'app.html'); const before = await records();
  assert.ok(await home.locator('#hub-season-summary').isVisible()); assert.match(await home.locator('#hub-season-summary').innerText(), /0\/10 완료 · 하버 링/); assert.match(await home.locator('#lessons').innerText(), /1 \/ 8/);
  site.reset(); site.downAfter = 150; await press();
  await status(home, /저장하지 못했습니다/); assert.equal(await home.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), false);
  site.reset(); await press(); await status(home, /오프라인 준비 완료/);
  const second = site.log.filter((x) => x.rel !== 'ag-worker.js').length; assert.ok(second > 0 && second <= v1.paths.length - 100, '이어받기 ' + second);
  ok(`저장 중단 → 이어받기 (${v1.paths.length}개 중 두 번째에 ${second}개)`);

  // 4. 업데이트: 경기 창이 열려 있으면 미룸 → 닫으면 받음 → 게임 창이 있으면 적용 거절 → 적용
  await home.reload(); await status(home, /오프라인 준비 완료/);
  const race = await c.newPage(); await race.goto(site.url + '?race=1&seasonSeed=7&round=3&diff=hard'); await race.locator('#screen').waitFor();
  await race.evaluate(() => { window.__alive = 1; });
  site.reset(); site.version = v2; await home.reload(); await status(home, /경기 창이 열려 있어/);
  await race.close(); site.reset(); await home.reload(); await status(home, /새 버전이 준비/);
  const changed = site.log.map((x) => x.rel).filter((p) => p !== 'ag-worker.js'); assert.ok(changed.length <= 4, '바뀐 파일만: ' + changed);
  const menu = await c.newPage(); assert.equal(await version(menu), '1', '적용 전에는 이전 버전');
  await menu.evaluate(() => { window.__alive = 1; }); await press(); await status(home, /다른 게임 창 1개/); assert.equal(await menu.evaluate(() => window.__alive), 1);
  await menu.close(); const twin = await c.newPage(); await twin.goto(site.url + 'app.html'); await status(twin, /새 버전이 준비/);
  await Promise.all([home.waitForEvent('load'), twin.waitForEvent('load'), press()]); await status(home, /오프라인 준비 완료/); await status(twin, /오프라인 준비 완료/);
  site.stop(); assert.equal(await version(twin), '2'); await twin.close(); site.reset();
  assert.deepEqual((await cacheNames()).length, 2); assert.equal(await records(), before);
  ok('업데이트: 경기 중 미룸 · 바뀐 파일 ' + changed.length + '개만 · 열린 창 있으면 거절 · 두 앱 홈 함께 전환 · 기록 동일');

  // 5. 업데이트 실패 3종 → 이전 버전이 서버 없이도 동작 → 네트워크 복구 뒤 성공
  for (const [name, spoil] of [['누락', () => site.missing.add('js/version.js')], ['변조', () => site.broken.add('js/version.js')], ['중단', () => { site.downAfter = 0; }]]) {
    site.reset(); site.version = v2; await home.reload(); await status(home, /오프라인 준비 완료/); site.version = v3; spoil();
    await home.reload(); await status(home, /업데이트를 받지 못했습니다.*그대로/, 20000).catch(async (e) => { throw new Error(name + ': ' + await text() + ' / ' + e.message); });
    site.stop(); const p = await c.newPage(); assert.equal(await version(p), '2', name); await p.close();
  }
  site.reset(); await home.evaluate(() => dispatchEvent(new Event('online'))); await status(home, /새 버전이 준비/);
  await Promise.all([home.waitForEvent('load'), press()]); await status(home, /오프라인 준비 완료/);
  { const p = await c.newPage(); assert.equal(await version(p), '3'); await p.close(); }
  assert.equal(await records(), before); ok('업데이트 누락·변조·중단 → 이전 버전 유지, 연결 복구 → 새 버전');

  // 6. 잘못된 캐시: 변조 발견·복구, 서버가 다른 버전일 때 섞지 않음
  const spoilCache = (path, body) => home.evaluate(async ([path, body]) => { const n = (await caches.keys()).find((k) => k.startsWith('agp-pwa:')), k = await caches.open(n), u = new URL(path, location.href).href;
    if (body === null) await k.delete(u); else await k.put(u, new Response(body)); }, [path, body]);
  await spoilCache('js/version.js', 'broken('); await press(); await home.click('#verify'); await home.getByText('문제 있는 파일 1개').waitFor();
  if (shots) await home.screenshot({ path: `${shots}/storage-844.jpg`, type: 'jpeg', quality: 80 });
  await home.click('#repair'); await status(home, /오프라인 준비 완료/); await press(); await home.click('#verify'); await home.getByText('모두 정상입니다').waitFor(); await home.click('#storage form button');
  // 화면을 열 때마다 브라우저가 새 버전을 스스로 확인하므로, 서비스 워커 파일만 v3 로 묶어 '아직 업데이트를 모르는' 순간을 만든다
  site.workerOf = v3; await spoilCache('season.html', null); site.version = v2; { const p = await c.newPage(); await p.goto(site.url + 'season.html'); await p.getByText('저장된 게임 파일이 빠졌습니다').waitFor(); await p.close(); }
  site.version = v3; await home.reload(); await status(home, /저장 파일 1개가 없습니다/); await press(); await status(home, /오프라인 준비 완료/);
  ok('손상 발견·복구, 다른 버전 파일을 섞지 않음');

  // 7. 온라인 화면은 저장본(v3)이 아니라 서버(v2)의 화면과 부품을 함께 쓴다
  site.reset(); site.version = v2; const online = await c.newPage(); await online.goto(site.url + 'online-o1.html'); await online.waitForLoadState('networkidle');
  // 브라우저의 보통 HTTP 캐시가 아니라 서비스 워커가 넘겨주는지 보려고 다시 읽기로 요청한다
  await online.evaluate(() => fetch('./js/sim/track.js', { cache: 'reload' }).then((r) => r.text()));
  const got = site.log.map((x) => x.rel); for (const p of ['online-o1.html', 'js/online/o1-client.js', 'js/sim/track.js']) assert.ok(got.includes(p), '서버에서 받아야 함 ' + p);
  await online.close(); site.version = v3; site.workerOf = null; ok('온라인 화면 분리');

  // 8. 저장본 삭제: 게임 창이 있으면 거절, 자기 캐시만, 기록·다른 캐시 유지 → 두 창에서 동시에 다시 저장
  home.on('dialog', (d) => d.accept()); await home.reload(); await status(home, /오프라인 준비 완료/);
  const other = await c.newPage(); await other.goto(site.url + 'garage.html'); await press(); await home.click('#remove'); await home.getByText('다른 게임 창 1개').waitFor(); await other.close();
  await Promise.all([home.waitForEvent('load'), home.click('#remove')]); await status(home, /저장 전/);
  assert.deepEqual(await cacheNames(), ['other-game-v9']); assert.equal(await records(), before);
  const b = await c.newPage(); await b.goto(site.url + 'app.html'); await status(b, /저장 전/);
  await Promise.all([press(home), press(b)]); await status(home, /오프라인 준비 완료/); await status(b, /오프라인 준비 완료/); assert.equal((await cacheNames()).length, 2);
  ok('저장본 삭제 범위 · 두 창 동시 저장'); assert.deepEqual(errors, []);
  console.log('PASS app-update');
} finally { await browser.close(); site.close(); for (const v of [v1, v2, v3]) v.remove(); }
