// 두 번 누르기 검사: 실제 터치를 0·60·120·250·500ms 간격으로 두 번 보내, 두 번째 손가락이 막 바뀐 화면의 버튼을 누르지 않는지 본다.
// 인자: 화면 크기(844x390 1180x820 667x320)와 부분(race free retry academy guard)을 골라 나눠 돌릴 수 있다. 없으면 전부.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { menuReady } from './helpers/circuit-menu.mjs';
import { installFastRace, awaitRace, driveToFinish } from './helpers/fast-race.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), args = process.argv.slice(2);
const pick = (all) => { const hit = all.filter((v) => args.includes(v)); return hit.length ? hit : all; };
const SIZES = pick(['844x390', '1180x820', '667x320']), PARTS = pick(['race', 'free', 'retry', 'academy', 'guard']), GAPS = [0, 60, 120, 250, 500];
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE, bad = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, ok, extra = '') => { console.log((ok ? 'OK ' : '실패 ') + name + (extra && ` (${extra})`)); if (!ok) bad.push(name); };
let size;
async function open(fast = false) {
  const [width, height] = size.split('x').map(Number);
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  if (fast) await installFastRace(c, { autopilot: true });
  const p = await c.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', (e) => bad.push(size + ' ' + e.message)); p.cdp = await c.newCDPSession(p);
  p.moves = []; p.on('framenavigated', (f) => { if (f === p.mainFrame()) p.moves.push(f.url().replace(base, './')); });
  return p;
}
const middle = async (l) => { await l.waitFor(); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
/** 손가락 한 번. 화면이 처리하기를 기다리지 않고 보내야 정한 간격이 지켜진다 */
const tap = (p, [x, y]) => { for (const [type, touchPoints] of [['touchStart', [{ x, y }]], ['touchEnd', []]]) p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints }).catch(() => {}); };
async function twice(p, at, gap, n = 2) { tap(p, at); while (--n) { if (gap) await wait(gap); tap(p, at); } }
/** 경기가 열리거나 메뉴로 되돌아갈 때까지 기다렸다가, 되돌아간 적이 없는지 본다 */
async function stays(p, name, away) {
  p.moves.length = 0; const until = Date.now() + 60000; let on = false;
  while (Date.now() < until && !on && !p.moves.some((u) => away.test(u))) { on = await p.evaluate(() => window.__agp3d?.snapshot().status === 'running' && !document.querySelector('#race-loading')).catch(() => false); if (!on) await wait(150); }
  check(`${size} ${name}`, on && !p.moves.some((u) => away.test(u)), p.moves.join(' → ').slice(0, 160));
}
const start = async (p, free) => { await p.goto(base + 'ag07.html' + (free ? '?ai=off' : '?laps=4')); await menuReady(p); await wait(300); return middle(p.locator('#ag07-go:not([hidden])')); };
try {
  for (size of SIZES) {
    for (const [part, free, label] of [['race', false, '레이스 출발'], ['free', true, '연습 출발']]) if (PARTS.includes(part)) for (const gap of GAPS) {
      const p = await open(), at = await start(p, free); const done = twice(p, at, gap); const seen = stays(p, `${label} 두 번 ${gap}ms → 경기 유지`, /ag07\.html/); await done; await seen; await p.context().close();
    }
    // 다시 경기는 같은 주소를 새로 여는 동안 두 번째 누름이 옛 화면에 닿으므로, 세 번 넘게 누르기도 본다 (고치기 전에는 여기서 실패했다)
    if (PARTS.includes('retry')) for (const [gap, n] of [...GAPS.map((g) => [g, 2]), [600, 3], [400, 4], [250, 5]]) {
      const p = await open(true); await p.goto(base + '?view=3d&race=1&art=ag07&track=harbor-ring&laps=4'); await awaitRace(p); await driveToFinish(p, 'click');
      if (!await p.locator('#race-results[open]').count()) await p.locator('#race-results-open').click().catch(() => {});
      await p.locator('#race-results tbody tr').nth(7).waitFor({ timeout: 90000 }); const at = await middle(p.locator('#race-results-retry')); await p.evaluate(() => { window.__old = true; });
      p.moves.length = 0; await twice(p, at, gap, n); await wait(1500); await p.waitForFunction(() => !window.__old && (window.__agp3d?.snapshot().status === 'running' || !location.search.includes('view=3d')), null, { timeout: 60000 }).catch(() => {});
      check(`${size} 다시 경기 ${n}번 ${gap}ms → 새 경기`, p.url().includes('view=3d') && !p.moves.some((u) => /ag07\.html/.test(u)) && p.moves.length > 0, p.moves.join(' → ').slice(0, 160)); await p.context().close();
    }
    if (PARTS.includes('academy')) for (const gap of GAPS) {
      const p = await open(); await p.goto(base + 'app.html'); await wait(600); const at = await middle(p.locator('[data-hub-menu=academy]')); await twice(p, at, gap); await p.waitForURL(/academy(\.html|=)/); await wait(1500);
      check(`${size} 드라이빙 아카데미 두 번 ${gap}ms → 수업 목록`, /academy\.html/.test(p.url()), p.url().replace(base, './'));
      if (gap === 500 && /academy\.html/.test(p.url())) { tap(p, await middle(p.locator('#academy-lessons a').first())); await p.waitForURL(/academy=1/).catch(() => {}); check(`${size} 아카데미: 그 뒤 한 번 누르면 1강`, /academy=1/.test(p.url())); }
      await p.context().close();
    }
    if (PARTS.includes('guard')) {
      // 경기 파일을 붙잡아 로딩 화면을 오래 두고, 새 페이지의 로딩 화면에서 '돌아가기'를 확인한다
      for (const [ms, back] of [[250, false], [500, false], [900, true]]) {
        const p = await open(); let release; const held = new Promise((r) => { release = r; }); await p.route('**/js/ui/view3d.js*', async (r) => { await held; await r.continue().catch(() => {}); });
        await p.goto(base + '?view=3d&race=1&art=ag07&track=harbor-ring', { waitUntil: 'commit' }); const at = await middle(p.locator('#race-loading .rl-foot [data-rl-back]'));
        // 화면이 나온 시각은 게임과 따로, 첫 프레임이 그려진 때로 잰다
        const shown = await p.evaluate(() => new Promise((ok) => { const see = () => { const e = performance.getEntriesByName('first-contentful-paint')[0]; if (e) ok(performance.timeOrigin + e.startTime); else setTimeout(see, 5); }; see(); }));
        const late = Date.now() - shown; if (late > ms) { check(`${size} 바뀐 페이지 ${ms}ms: 환경이 느려 시각을 못 맞춤`, false, `${Math.round(late)}ms`); release(); await p.context().close(); continue; }
        await wait(ms - late); tap(p, at); await wait(1200);
        check(`${size} 바뀐 페이지의 로딩 화면 ${ms}ms: 돌아가기 ${back ? '동작' : '무시'}`, /ag07\.html/.test(p.url()) === back, p.url().replace(base, './'));
        if (!back) { tap(p, at); await p.waitForURL(/ag07\.html/, { timeout: 8000 }).catch(() => {}); check(`${size} 무시한 뒤 다시 누르면 돌아가기`, /ag07\.html/.test(p.url())); }
        release(); await p.context().close();
      }
      // 오류 화면은 0.7초 안이라도 막지 않는다: 덮개가 나오자마자 오류로 바꾼 뒤 바로 누른다
      for (const which of ['.rl-error', '.rl-foot']) {
        const p = await open(); await p.route('**/js/ui/view3d.js*', () => {}); await p.goto(base + 'ag07.html'); await menuReady(p);
        const r = await p.evaluate((q) => { window.__agpRaceLoading.begin('./?view=3d&race=1&art=ag07&track=harbor-ring'); const api = window.__agpRaceLoading.get(); api.fail('검사용 오류'); const b = [...document.querySelectorAll('#race-loading ' + q + ' [data-rl-back]')].find((n) => n.getClientRects().length); if (!b) return null; const x = b.getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; }, which);
        if (!r) { console.log(`-- ${size} 오류 화면에 ${which} 돌아가기는 보이지 않음`); await p.context().close(); continue; }
        tap(p, r); await wait(400); check(`${size} 오류 화면 ${which} 돌아가기는 바로 동작`, await p.locator('#race-loading').count() === 0); await p.context().close();
      }
    }
  }
  assert.deepEqual(bad, []); console.log('PASS double-tap');
} finally { await browser.close(); server.close(); }
