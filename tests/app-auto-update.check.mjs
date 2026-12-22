// 자동 업데이트·패치노트를 실제 Chromium 으로 확인. 이전 버전은 실제로 배포됐던 커밋(494a01c, v0.2.73)을 그대로 쓴다.
//   AGP_ONLY=old|auto|break|kill 로 나눠 실행할 수 있다. '앱을 새로 연다' = 창을 모두 닫고 새 창을 연다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserArgs, deployedVersion, makeVersion, openSite, status } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.env.AGP_ONLY, shots = process.env.AGP_APP_CAPTURES; if (shots) mkdirSync(shots, { recursive: true });
const next = (v, n) => ({ 'js/version.js': (s) => s.replace(/VERSION = '[\d.]+'/, `VERSION = '${v}'`), 'season.html': (s) => s.replace('</body>', `<i data-v="${n}"></i></body>`),
  'data/patch-notes.json': (s) => JSON.stringify([{ version: v, date: '2026-12-30', added: ['시험 ' + v], gameplay: [], balance: [], fixed: [] }, ...JSON.parse(s)]) });
const old = deployedVersion(process.env.AGP_OLD_COMMIT || '494a01c'), now = makeVersion(), v75 = makeVersion(next('0.2.75', 75)), v76 = makeVersion(next('0.2.76', 76));
const browser = await chromium.launch(browserArgs), ok = (t) => console.log('OK ' + t);
const SEEN = 'augment-gp.patch-notes.v1', popup = (p) => p.locator('dialog.patch-notes[open]');
const records = (p) => p.evaluate((k) => JSON.stringify(Object.entries(localStorage).filter(([n]) => n !== k).sort()), SEEN);
const seen = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.seen ?? null, SEEN);
const files = (site) => site.log.map((x) => x.rel).filter((p) => p !== 'ag-worker.js' && p !== 'favicon.ico');
const countLoads = (c) => c.addInitScript(() => { if (location.pathname.endsWith('/app.html')) sessionStorage.setItem('test.loads', +(sessionStorage.getItem('test.loads') ?? 0) + 1); });
const loads = (p) => p.evaluate(() => +sessionStorage.getItem('test.loads'));
async function context(size = { width: 844, height: 390 }) { const c = await browser.newContext({ viewport: size }); c.setDefaultTimeout(30000); c.problems = []; c.on('weberror', (e) => c.problems.push(String(e.error()))); return c; }
async function launch(c, site) { for (const p of c.pages()) await p.close(); const p = await c.newPage(); await p.waitForTimeout(700); await p.goto(site.url + 'app.html'); return p; }
async function install(c, site) { const p = await c.newPage(); await p.goto(site.url + 'app.html'); await p.click('#save'); await status(p, /오프라인 준비 완료/); await p.reload(); await status(p, /오프라인 준비 완료/); return p; }
// 브라우저가 스스로 활성화하지 않은 채 앱이 새로 열린 경우(iOS 등)를 만든다: 창은 유지하고 '새로 연 것' 표시만 지운다
const relaunchHeld = async (p) => { await p.evaluate(() => { sessionStorage.removeItem('augment-gp.app.launch'); sessionStorage.removeItem('test.loads'); }); await p.reload(); };

// 1. 실제 이전 배포본(v0.2.73) → 이번 버전. 실제 형식의 시즌·커리어·업적·리버리·헬멧·아카데미·설정
async function fromDeployed() {
  const site = await openSite(old), c = await context();
  try {
    let p = await c.newPage(); await p.goto(site.url + 'season.html#new'); await p.getByText('시즌 생성', { exact: true }).first().click(); await p.waitForFunction(() => localStorage.getItem('augment-gp.championship.v1'));
    const facts = () => p.evaluate(async () => { const at = (f) => import(new URL(f, document.baseURI).href);
      const [{ readChampionship }, career, { careerView }, { readAG07Preferences }] = await Promise.all([at('js/ui/championship-storage.js?v=helmet4'), at('js/ui/career-storage.js?v=helmet4'), at('js/sim/career.js?v=helmet4'), at('js/ui/ag07-preferences.js')]);
      const s = readChampionship(), k = career.readCareer(), g = career.garageViewFromCareer(k); return JSON.stringify([s.state, k.ok, k.data, careerView(k.data.events, k.data.nickname), g, readAG07Preferences()]); });
    await p.evaluate(async () => { const at = (f) => import(new URL(f, document.baseURI).href);
      const sim = await at('js/sim/championship.js'), store = await at('js/ui/championship-storage.js?v=helmet4'), career = await at('js/ui/career-storage.js?v=helmet4'), { CAREER_RECORD_VERSION } = await at('js/sim/career.js'), prefs = await at('js/ui/ag07-preferences.js');
      let state = store.readChampionship().state;
      for (let i = 0; i < 3; i++) { const { trackId, round } = sim.upcomingChampionshipRace(state), entries = [10, 8, 6, 5, 4, 3, 2, 1].map((points, k) => ({ rank: k + 1, carId: 'car-' + (k + i) % 8, points, elapsedTime: 400 + k, bestLap: 38 + k / 10, finishTime: 405 + k, augments: ['C01', 'L04', 'R05', 'C03'] }));
        const s = sim.recordChampionshipResult(state, { round, trackId, result: { entries, pointsTotal: 39 } }), w = await store.saveChampionshipLocked(s, { expectedState: state }); if (!w.ok) throw Error(w.error); state = s; }
      const base = career.readCareer().data; delete base.achievements; base.version = 1;
      base.events = [{ runId: 'prior:season', round: 1, trackId: 'harbor-ring', difficulty: 'normal', rank: 1, points: 10, elapsedMs: 410001, bestLapMs: 40100, fastestLap: true, augments: ['C01', 'R01', 'C07', 'L01'], overtakes: 13, recordVersion: CAREER_RECORD_VERSION, final: null }];
      localStorage.setItem(career.CAREER_KEY, JSON.stringify(base)); prefs.saveAG07Preference('camera', 'tcam'); prefs.saveAG07Preference('ag07Volume', 'loud');
      localStorage.setItem('agp:academy:v1:pass1', '1'); localStorage.setItem('agp:academy:v1:pass4', '1'); await (await caches.open('other-game-v9')).put('./x', new Response('keep')); });
    await p.goto(site.url + 'career.html#achievements'); await p.locator('#career-award-notice:not([hidden])').waitFor();
    const equipped = await p.evaluate(async () => { const m = await import('./js/ui/career-storage.js?v=helmet4'); let v = m.garageViewFromCareer(m.readCareer()); const l = v.unlocked.find((x) => x !== v.garage.equipped); v = await m.equipLiveryInCareer(l, { expectedRaw: v.raw });
      const h = v.unlockedHelmets.find((x) => x !== v.helmetState.equipped); v = await m.equipHelmetInCareer(h, { expectedRaw: v.raw }); return [v.ok, l, h, m.readCareer().data.garage.equipped, m.readCareer().data.helmets.equipped]; });
    assert.ok(equipped[0] && equipped[1] && equipped[2]); assert.deepEqual(equipped.slice(1, 3), equipped.slice(3));
    await p.goto(site.url + 'garage.html'); await p.waitForTimeout(800); await p.goto(site.url + 'app.html'); await p.click('#save'); await status(p, /오프라인 준비 완료/); await p.reload(); await status(p, /오프라인 준비 완료/);
    const before = await records(p), data = await facts(); assert.match(await p.locator('#record').innerText(), /3 \/ 10경기/);
    // 새 버전 배포 → 이전 앱이 열릴 때 스스로 찾아 바뀐 파일만 받는다
    site.reset(); site.version = now; p = await launch(c, site); await status(p, /새 버전이 준비/);
    const got = files(site), size = got.length; assert.ok(size < 40, '바뀐 파일만: ' + size); assert.equal(await popup(p).count(), 0);
    // 시즌 화면이 열려 있으면 앱 홈을 새로 열어도 바뀌지 않는다
    await p.goto(site.url + 'season.html'); await p.evaluate(() => { window.__alive = 1; }); const second = await c.newPage(); await second.goto(site.url + 'app.html'); await status(second, /새 버전이 준비/); await second.waitForTimeout(500);
    assert.equal(await p.evaluate(() => window.__alive), 1); assert.match(await p.locator('#build-number').innerText(), /0\.2\.73/);
    // 모두 닫고 새로 열면 재설치 없이 새 버전 + 패치노트 한 번
    p = await launch(c, site); await popup(p).waitFor(); const text = await popup(p).innerText();
    for (const t of ['v0.2.74', '2026. 12. 22', '신규 콘텐츠', '게임플레이 개선', '밸런스 변경', '오류 수정', '확인']) assert.ok(text.includes(t), t);
    assert.equal(await popup(p).locator('details').count(), 1); assert.equal(await seen(p), null, '확인 전에는 본 것으로 적지 않음');
    await status(p, /오프라인 준비 완료/); assert.equal(await records(p), before); assert.equal(await facts(), data, '새 버전이 읽은 시즌·레벨·업적·리버리·헬멧·설정');
    // 확인 전에 앱이 꺼지면 다시 나오고, 확인한 뒤에는 나오지 않는다
    p = await launch(c, site); await popup(p).waitFor(); await popup(p).getByRole('button', { name: '확인' }).click(); await popup(p).waitFor({ state: 'detached' }); assert.equal(await seen(p), '0.2.74');
    await countLoads(c); site.reset();
    for (let i = 0; i < 4; i++) { p = await launch(c, site); await status(p, /오프라인 준비 완료/); await p.waitForTimeout(400); assert.equal(await popup(p).count(), 0); assert.equal(await loads(p), 1, '새로고침 없음'); }
    assert.deepEqual(files(site), [], '같은 버전에서는 다시 받지 않음'); assert.equal(await records(p), before);
    // 서버 없이 다시 열기, 설정에서 지난 패치노트 보기
    site.stop(); p = await launch(c, site); await status(p, /오프라인 준비 완료/); await p.goto(site.url + 'season.html#settings'); await p.getByRole('button', { name: '패치노트 보기' }).click(); await popup(p).waitFor();
    assert.deepEqual(await popup(p).locator('.patch-version').allInnerTexts(), ['v0.2.74', 'v0.2.73', 'v0.2.72']);
    await popup(p).locator('summary').nth(2).click(); assert.ok(await popup(p).getByText('등가교환').isVisible()); if (shots) await p.screenshot({ path: shots + '/notes-settings.png' });
    await p.keyboard.press('Escape'); await popup(p).waitFor({ state: 'detached' });
    for (const f of ['garage.html', 'career.html', 'academy.html', '?race=1&seasonSeed=7']) assert.equal((await p.goto(site.url + f)).status(), 200);
    assert.equal(await records(p), before); assert.ok((await p.evaluate(() => caches.keys())).includes('other-game-v9')); assert.deepEqual(c.problems, []);
    ok(`실제 배포본 v0.2.73 → v0.2.74: 받은 파일 ${size}개, 기록 동일, 패치노트 1회, 같은 버전 4회 반복, 오프라인`);
  } finally { await c.close(); site.close(); }
}
// 2. 새 앱 홈끼리: 진행률, 열린 창 보류, 새로 열 때 한 번만 자동 적용, 직접 확인 단추, 여러 버전 건너뛰기
async function automatic() {
  const site = await openSite(now), c = await context();
  try {
    let p = await c.newPage(); await p.goto(site.url + 'season.html#new'); await p.getByText('시즌 생성', { exact: true }).first().click(); await p.waitForFunction(() => localStorage.getItem('augment-gp.championship.v1')); await p.close(); // 새 플레이어가 시즌부터 시작한 경우
    await countLoads(c); p = await install(c, site); assert.equal(await popup(p).count(), 0, '처음 온 사람에게는 업데이트 창 없음'); assert.equal(await seen(p), '0.2.74');
    await p.click('#save'); await p.click('#check'); await status(p, /최신 버전입니다 · v0\.2\.74/);
    site.reset(); site.version = v75; site.delay = 500; await p.evaluate(() => { window.__bar = []; new MutationObserver(() => { const b = document.querySelector('#progress'); if (!b.hidden) window.__bar.push([b.value, b.max, document.querySelector('#status').textContent]); }).observe(document.querySelector('main'), { subtree: true, childList: true, attributes: true, characterData: true }); });
    await p.click('#save'); await p.click('#check'); await status(p, /새 버전이 준비.*자동으로 적용/); const bar = await p.evaluate(() => window.__bar);
    assert.ok(bar.length > 5 && bar.some(([, , t]) => /업데이트 받는 중 \d+ \/ \d+/.test(t)) && bar.at(-1)[0] <= bar.at(-1)[1]); assert.ok(files(site).length <= 5, files(site).join());
    // 같은 창에서 새로고침하거나 게임 화면에 다녀와도 저절로 바뀌지 않는다
    await p.reload(); await status(p, /새 버전이 준비/); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').count(), 0); await p.goto(site.url + 'app.html'); await status(p, /새 버전이 준비/);
    for (const f of ['?race=1&seasonSeed=7', '?view=3d&race=1&academy=1', 'season.html', 'app.html']) { const other = await c.newPage(); await other.goto(site.url + f); await other.evaluate(() => { window.__alive = 1; });
      await relaunchHeld(p); await status(p, /다른 창이 열려 있어 적용을 미뤘습니다/); await p.waitForTimeout(300); assert.equal(await other.evaluate(() => window.__alive), 1, f); assert.equal(await loads(p), 1); await other.close(); }
    await relaunchHeld(p); await popup(p).waitFor(); assert.equal(await loads(p), 2, '적용 뒤 한 번만 다시 열림'); assert.match(await popup(p).innerText(), /v0\.2\.75/); await popup(p).getByRole('button', { name: '확인' }).click();
    await p.waitForTimeout(1200); assert.equal(await loads(p), 2); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').getAttribute('data-v'), '75');
    // 확인한 적이 0.2.73 이면 사이에 놓친 노트를 함께
    await p.evaluate((k) => localStorage.setItem(k, '{"seen":"0.2.73"}'), SEEN); p = await launch(c, site); await popup(p).waitFor(); assert.deepEqual(await popup(p).locator('.patch-version').allInnerTexts(), ['v0.2.75', 'v0.2.74']);
    assert.deepEqual(c.problems, []); ok('진행률 · 창 4종 보류 · 새로 열 때 1회 적용 · 직접 확인 · 건너뛴 노트');
    for (const [width, height] of [[1194, 834], [844, 390], [667, 320], [390, 844], [1366, 768]]) { await p.setViewportSize({ width, height }); const b = await popup(p).boundingBox(), k = await popup(p).getByRole('button', { name: '확인' }).boundingBox();
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height && k.height >= 44 && k.y + k.height <= b.y + b.height, `${width}×${height}`);
      assert.ok(await popup(p).evaluate((d) => d.scrollWidth <= d.clientWidth && parseFloat(getComputedStyle(d.querySelector('li')).fontSize) >= 15)); if (shots) await p.screenshot({ path: `${shots}/notes-${width}x${height}.png` }); }
    ok('패치노트 5개 화면 크기');
  } finally { await c.close(); site.close(); }
}
// 3. 내려받다 끊김 → 재시도, 받아 둔 파일 손상 → 이전 버전 유지 → 다시 받아 적용
async function broken() {
  const site = await openSite(now), c = await context();
  try {
    let p = await install(c, site); site.reset(); site.version = v75; site.downAfter = 1; p = await launch(c, site); await status(p, /업데이트를 받지 못했습니다.*지금 버전/); assert.match(await p.locator('#save').innerText(), /다시 시도/);
    await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').count(), 0); await p.goto(site.url + 'app.html'); await status(p, /업데이트를 받지 못했습니다|오프라인 준비 완료/); await p.waitForTimeout(500);
    if (/다시 시도/.test(await p.locator('#save').innerText())) await p.click('#save'); else { await p.click('#save'); await p.click('#check'); }
    await status(p, /업데이트를 받지 못했습니다/); site.reset(); await p.click('#save'); await status(p, /새 버전이 준비/);
    const harm = () => p.evaluate(async (rev) => { const k = await caches.open((await caches.keys()).find((n) => n.endsWith(':' + rev))); await k.put(new URL('season.html', location.href).href, new Response('손상')); }, v75.revision);
    await harm(); await relaunchHeld(p); await status(p, /새 버전이 준비/); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').count(), 0, '손상된 채로 적용하지 않음'); assert.equal(await p.locator('#build-number').innerText(), 'v0.2.74');
    await p.goto(site.url + 'app.html'); await status(p, /새 버전이 준비/); await harm(); site.stop(); await relaunchHeld(p); await status(p, /새 버전을 다시 받지 못했습니다.*지금 버전/); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('#build-number').innerText(), 'v0.2.74');
    site.reset(); await p.goto(site.url + 'app.html'); await relaunchHeld(p); await status(p, /새 버전이 준비/); await relaunchHeld(p); await popup(p).waitFor(); assert.match(await popup(p).innerText(), /0\.2\.75/);
    await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').getAttribute('data-v'), '75'); assert.deepEqual(c.problems, []); ok('다운로드 중단·재시도 · 받아 둔 파일 손상 → 이전 버전 유지 → 다시 받아 자동 적용');
  } finally { await c.close(); site.close(); }
}
// 4. 내려받는 도중 브라우저가 꺼짐 → 오프라인에서 이전 버전 → 이어받아 적용. 받는 사이 더 새로운 버전이 나온 경우 포함
async function killed() {
  const site = await openSite(now), dir = mkdtempSync(join(tmpdir(), 'agp-kill-')); let c;
  const start = async () => { c = await chromium.launchPersistentContext(dir, { ...browserArgs, viewport: { width: 844, height: 390 } }); c.setDefaultTimeout(30000); const p = c.pages()[0]; await p.goto(site.url + 'app.html'); return p; };
  try {
    let p = await start(); await p.click('#save'); await status(p, /오프라인 준비 완료/); await p.evaluate(() => localStorage.setItem('agp:academy:v1:pass1', '1')); const before = await records(p); await p.waitForTimeout(1500);
    site.reset(); site.version = v75; site.hang.add('season.html'); await p.reload(); await status(p, /업데이트 받는 중|업데이트를 내려받는 중/); await p.waitForTimeout(1500); await c.close();
    site.stop(); p = await start(); await status(p, /오프라인 준비 완료|업데이트를 받지/); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('#build-number').innerText(), 'v0.2.74'); assert.equal(await records(p), before); await c.close();
    site.reset(); site.version = v76; p = await start(); await status(p, /새 버전이 준비/); await c.close(); p = await start(); await popup(p).waitFor(); assert.match(await popup(p).innerText(), /0\.2\.76/); assert.equal(await records(p), before);
    assert.equal((await p.evaluate(() => caches.keys())).length, 1, '중단된 저장본 정리'); site.stop(); await p.goto(site.url + 'season.html'); assert.equal(await p.locator('[data-v]').getAttribute('data-v'), '76'); ok('업데이트 도중 앱 종료 → 이전 버전 → 더 새로운 버전 적용');
  } finally { await c?.close().catch(() => {}); site.close(); rmSync(dir, { recursive: true, force: true }); }
}
try {
  const jobs = { old: fromDeployed, auto: automatic, break: broken, kill: killed }, run = Object.keys(jobs).filter((k) => !only || k === only); assert.ok(run.length);
  const results = await Promise.allSettled(run.map((k) => jobs[k]())); results.forEach((r, i) => { if (r.status === 'rejected') { console.log('FAIL ' + run[i], r.reason?.stack); process.exitCode = 1; } });
  if (!process.exitCode) console.log('PASS app-auto-update ' + (only ?? 'all'));
} finally { await browser.close(); for (const v of [old, now, v75, v76]) v.remove(); }
