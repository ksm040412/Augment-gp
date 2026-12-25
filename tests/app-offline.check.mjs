// 저장한 뒤 서버를 완전히 끄고 브라우저까지 다시 켜서 확인: 새 시즌 저장, 차고·커리어, 3D 10코스, 아카데미 8강, 4강 수동 출발, 1강 수료 저장.
// 배포 파일 그대로 쓴다(코드 주입 없음). 소프트웨어 렌더라 진행은 setFrameStep(검사용 고정 시간)으로 당긴다. 실기기 확인을 대신하지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserArgs, makeVersion, openSite, status } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const v = makeVersion(), site = await openSite(v), dir = mkdtempSync(join(tmpdir(), 'agp-offline-')), only = process.env.AGP_ONLY;
const open = async () => {
  const c = await chromium.launchPersistentContext(dir, { ...browserArgs, viewport: { width: 667, height: 320 }, hasTouch: true });
  c.setDefaultTimeout(90000);
  // Chromium may restore multiple tabs from this temporary test profile.
  // Normalize only at launch; the strict post-race single-page check remains.
  const [first,...rest]=c.pages();
  for(const p of rest)await p.close();
  if(!first)await c.newPage();
  assert.equal(c.pages().length,1,'temporary test profile startup has exactly one tab');
  return c;
};
const KEY = 'augment-gp.championship.v1', listed = new Set(v.paths), asked = new Set(), bad = [], errors = [];
let c = await open();
const watch = (p) => { p.on('pageerror', (e) => errors.push(p.url() + ' ' + e)); p.on('request', (r) => { if (r.url().startsWith(site.url)) asked.add(new URL(r.url()).pathname.slice('/Augment-gp/'.length) || 'index.html'); });
  p.on('requestfailed', (r) => bad.push(r.url() + ' ' + r.failure()?.errorText)); p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); }); return p; };
try {
  let p = c.pages()[0]; await p.goto(site.url + 'app.html'); await p.click('#save'); await status(p, /오프라인 준비 완료/);
  await c.close(); site.stop(); // 서버 끔 + 브라우저 재시작 = 오프라인 재시작
  c = await open(); p = watch(c.pages()[0]); await c.setOffline(true);
  await p.goto(site.url + 'app.html'); await status(p, /오프라인 준비 완료/);
  const mode3d = async (query, ready) => { const q = watch(await c.newPage()); await q.goto(site.url + query); await q.waitForFunction(ready); return q; };
  // 기다리는 한도는 벽시계가 아니라 물리 틱이다: maxTicks 안에 조건이 안 되면 실패. 틱이 60초 동안 한 번도 안 나아가면 멈춤으로 보고 실패
  const academy = (q) => q.evaluate(() => { const x = __agp3d.snapshot(); return { tick: x.academy.tick, phase: x.academy.phase, done: x.academy.done, failed: x.academy.failed, dist: x.drive.dist, speed: x.drive.speed }; });
  const advance = async (q, reached, maxTicks) => { let s = await academy(q); const from = s.tick;
    while (!await reached(s)) { assert.ok(s.tick - from <= maxTicks, `${maxTicks}틱 안에 안 됨 ${JSON.stringify(s)}`); assert.ok(!s.failed, JSON.stringify(s));
      await q.waitForFunction((t) => __agp3d.snapshot().academy.tick > t, s.tick, { timeout: 60000 }); s = await academy(q); } return s; };
  if (!only || only === 'menus') {
    await p.click('.cta'); await p.locator('#championship').getByText('새 시즌', { exact: true }).first().click(); await p.getByText('시즌 생성', { exact: true }).first().click();
    await p.waitForFunction((k) => localStorage.getItem(k), KEY); const season = await p.evaluate((k) => localStorage.getItem(k), KEY);
    await c.close(); c = await open(); p = watch(c.pages()[0]); await c.setOffline(true); await p.goto(site.url + 'app.html');
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), season); assert.ok(await p.locator('#hub-season-summary').isVisible()); assert.match(await p.locator('#hub-season-summary').innerText(), /0\/10 완료 · 하버 링/);
    console.log('OK 오프라인 재시작 · 새 시즌 저장 유지');
    await p.goto(site.url + 'garage.html'); await p.waitForFunction(() => document.querySelectorAll('#garage-collection button, #garage-collection img').length > 3); await p.waitForTimeout(2500);
    await p.goto(site.url + 'career.html'); await p.locator('h1').first().waitFor(); await p.waitForTimeout(500);
    await p.goto(site.url + 'ag07.html'); await p.locator('#ag07-course-grid[aria-busy="false"]').waitFor();
    await p.waitForFunction(() => { const all = [...document.querySelectorAll('.course img')]; return all.length === 10 && all.every((i) => i.complete && i.naturalWidth > 0); });
    await p.goto(site.url + 'academy.html'); await p.locator('#academy-lessons a').first().waitFor();
    await p.goto(site.url + '?race=1&seasonSeed=7&round=3&diff=hard'); await p.locator('#screen').waitFor(); assert.match(p.url(), /seasonSeed=7&round=3&diff=hard/); await p.waitForTimeout(500);
    console.log('OK 차고 · 커리어 · 빠른 경기 · 아카데미 목록 · 2D 비교 주소');
    // 시즌 메뉴에서 실제 시즌 경기 주소로 들어가기
    await p.goto(site.url + 'season.html');
    const href = await p.evaluate(async () => { const [{ championshipRaceHref }, { readChampionship }] = await Promise.all([import('./js/ui/championship-race.js?v=helmet4'), import('./js/ui/championship-storage.js?v=helmet4')]); const s = readChampionship(); return championshipRaceHref(s.state, s.branchId); });
    assert.match(href, /view=3d/); await p.goto(new URL(href, site.url).href); await p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.drive && s.raceSelection?.offer; });
    assert.equal(await p.evaluate(() => __agp3d.snapshot().msgShown), false); assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), season); console.log('OK 시즌 1전 3D 진입 · 시즌 기록 동일');
    // The season-entry scenario is finished. Do not leave a live 8-car renderer
    // competing with every independent offline course/academy scene in the full run.
    const racePage = p;
    p = watch(await c.newPage());
    await racePage.close();
    assert.ok(racePage.isClosed()); assert.deepEqual(c.pages(), [p]);
    await p.goto(site.url + 'season.html');
    await p.locator('#championship').getByText('새 시즌', { exact: true }).first().waitFor();
    assert.equal(await p.evaluate(() => typeof window.__agp3d), 'undefined');
    assert.equal(await p.evaluate((k) => localStorage.getItem(k), KEY), season, '닫은 시즌 경기의 저장 원문 유지');
  }
  if (!only || only === 'courses') {
    const ids = ['harbor-ring', ...Object.keys(JSON.parse(readFileSync(join(v.root, 'data/ag07-courses.json'), 'utf8')).tracks)];
    assert.equal(ids.length, 10);
    for (const id of ids) {
      const q = await mode3d(`?view=3d&race=1&art=ag07&track=${id}`, () => { const s = window.__agp3d?.snapshot(); return s?.drive && s.ag07?.sceneryReady && s.raceSelection?.offer; });
      const s = await q.evaluate(() => __agp3d.snapshot()); assert.equal(s.ag07.course, id); assert.equal(s.msgShown, false); await q.close();
    }
    console.log('OK 3D 10코스: ' + ids.join(' '));
    for (const id of ['harbor-ring', 'glass-gate']) {
      const q = await mode3d(`?view=3d&free=1&track=${id}`, () => { const s = window.__agp3d?.snapshot(); return s?.drive?.free && s.ag07?.sceneryReady; });
      const s = await q.evaluate(() => __agp3d.snapshot()); assert.equal(s.ag07.course, id); assert.equal(s.drive.free.cars, 1); assert.equal(s.msgShown, false); await q.close();
    }
    console.log('OK 오프라인 자유주행');
  }
  if (!only || only === 'academy') {
    for (let n = 1; n <= 8; n++) {
      const q = await mode3d(`?view=3d&race=1&academy=${n}`, () => { const s = window.__agp3d?.snapshot(); return s?.academy && s.status === 'running' && document.querySelector('#academy-coach'); }); // running: 키 입력까지 연결된 뒤. 불러오는 중에 누른 키는 게임이 받지 않는다
      assert.equal((await q.evaluate(() => __agp3d.snapshot())).academy.phase, 0, String(n));
      const go = async () => { await q.waitForTimeout(400); await q.keyboard.press('Enter'); await q.waitForFunction(() => !__agp3d.snapshot().academy.holding); };
      if (n === 4) { // 안내를 읽는 동안에는 경기가 시작되지 않는다 (시간이 아니라 실제로 그린 프레임 수로 확인)
        await q.evaluate(() => new Promise((ok) => { let left = 40; const f = () => --left ? requestAnimationFrame(f) : ok(); requestAnimationFrame(f); }));
        assert.equal((await academy(q)).tick, 0);
        await q.waitForTimeout(400); await q.keyboard.down('ArrowUp'); await advance(q, (s) => s.tick > 5, 60); await q.keyboard.up('ArrowUp');
      }
      if (n === 2) { // 2강을 끝까지: 세 번 모두 불이 꺼진 뒤에 가속한다. 오프라인에서 단계 전환과 수료 저장까지 이어진다
        await q.evaluate(() => __agp3d.setFrameStep(1000 / 30));
        for (let k = 0; k < 3; k++) {
          await go(); await q.waitForFunction(() => __agp3d.snapshot().drive.race.lights.phase === 'go'); await q.keyboard.down('ArrowUp');
          await q.waitForFunction((k) => { const a = __agp3d.snapshot().academy; return a.failed || a.done || a.phase > k; }, k); await q.keyboard.up('ArrowUp');
          const a = await q.evaluate(() => __agp3d.snapshot().academy); assert.equal(a.failed, false, a.goal); assert.ok(a.done || a.phase === k + 1);
        }
        await q.getByRole('heading', { name: '스타트 완료' }).waitFor(); assert.equal(await q.evaluate(() => localStorage.getItem('agp:academy:v1:pass2')), '1');
      }
      await q.close();
    }
    await p.goto(site.url + 'app.html'); assert.match(await p.locator('#lessons').innerText(), /1 \/ 8/); console.log('OK 아카데미 8강 진입 · 4강 읽는 동안 정지 · 2강 완주와 수료 저장');
  }
  const out = [...asked].filter((x) => !listed.has(x)); assert.deepEqual(out, [], '목록에 없는 실행 요청'); assert.deepEqual(bad.filter((x) => !/ERR_ABORTED/.test(x)), []); assert.deepEqual(errors, []);
  console.log(`PASS app-offline ${only ?? 'all'} · 실제 요청한 파일 ${asked.size}개가 모두 저장 목록 안`);
} finally { await c.close().catch(() => {}); site.close(); v.remove(); rmSync(dir, { recursive: true, force: true }); }
