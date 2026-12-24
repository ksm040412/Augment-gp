// 서킷 트레이닝 메뉴 브라우저 검사. AGP_ONLY=layout(6개 화면) | links(카드·시점·AI·난이도·방식 조합과 주소) | back(고른 뒤 다른 화면 → 브라우저 뒤로 가기) | start(실제 출발·터치 취소·회전·복귀)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { menuReady, pick, readCircuits } from './helpers/circuit-menu.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.env.AGP_ONLY, wants = (k) => !only || only === k, shots = process.env.AGP_SHOTS;
const browser = await chromium.launch({ ...(process.env.AGP_CHROMIUM && { executablePath: process.env.AGP_CHROMIUM }), args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE, errors = [];
async function menu(width, height, query = '', app = false) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: true }), p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  p.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  if (app) await p.addInitScript(() => sessionStorage.setItem('augment-gp.app.home', '1'));
  await p.goto(base + 'ag07.html' + query); await menuReady(p); return p;
}
const set = (p, name, value) => p.locator(`input[name=${name}][value=${value}]`).check();
const onMenu = (p) => new URL(p.url()).pathname.endsWith('/ag07.html');
const go = (p) => p.locator('#ag07-go').getAttribute('href');
const running = async (p) => { await p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'failed' || s?.status === 'running' && s.firstFrameMs !== null; }, null, { timeout: 60000 }); const s = await p.evaluate(() => __agp3d.snapshot()); assert.equal(s.status, 'running', s.msgBody); return s; };
try {
  if (wants('layout')) for (const [w, h] of [[667, 320], [844, 390], [390, 844], [1194, 834], [1280, 720], [1366, 768]]) for (const query of ['', '?ai=off&catalog=20']) {
    const p = await menu(w, h, query, true); await p.waitForFunction(() => [...document.images].every((i) => i.complete));
    const r = await p.evaluate(() => {
      const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const seen = (e) => e.getClientRects().length > 0, all = (q) => [...document.querySelectorAll(q)].filter(seen);
      const hit = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
      const pairs = (list) => { const o = []; list.forEach((a, i) => list.slice(i + 1).forEach((b) => { if (hit(box(a), box(b))) o.push(a.textContent.trim() + ' × ' + b.textContent.trim()); })); return o; };
      const out = { over: document.documentElement.scrollWidth - innerWidth, go: box(document.querySelector('#ag07-go')), cards: all('.course').map(box),
        clash: [...pairs(all('.controls label, .controls legend')), ...pairs(all('.course')), ...pairs(all('footer a, footer output')), ...pairs(all('.top strong, .top .section, .top .edition, h1'))],
        cut: all('.course .name, .course .availability, .course .badge, .controls span, footer a').filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent),
        small: all('.controls label, footer a, .course').filter((e) => box(e).h < 43.5 || box(e).w < 43.5).map((e) => e.textContent), images: all('.course img').filter((i) => i.naturalWidth > 0).length };
      scrollTo(0, 1e6); const foot = box(document.querySelector('footer')); out.hidden = all('.course, .note').filter((e) => box(e).b > foot.y + 0.5).map((e) => e.textContent); scrollTo(0, 0); return out;
    });
    const label = `${w}×${h} ${query}`;
    assert.ok(r.over <= 0, label + ' 가로 넘침 ' + r.over); assert.deepEqual(r.clash, [], label); assert.deepEqual(r.cut, [], label); assert.deepEqual(r.small, [], label); assert.deepEqual(r.hidden, [], label);
    assert.equal(r.images, 10, label); assert.ok(r.go.y >= 0 && r.go.b <= h && r.go.r <= w, label + ' 출발 버튼이 화면 안');
    const columns = r.cards.filter((c) => Math.abs(c.y - r.cards[0].y) < 1).length; assert.equal(columns, w === 390 ? 2 : 5, label);
    if (w >= 1194) assert.ok(r.cards[9].b < r.go.y, label + ' 10장이 스크롤 없이 보임');
    if (shots) await p.screenshot({ path: `${shots}/menu-${w}x${h}${query ? '-free' : ''}.png` });
    console.log('OK', label, columns + '열'); await p.context().close();
  }
  if (wants('links')) {
    const p = await menu(1280, 720), rows = await readCircuits(p);
    assert.deepEqual(rows.map((r) => [r.id, r.name]), AG07_COURSES.map((c) => [c.id, c.ko])); assert.equal(new Set(rows.map((r) => r.shape)).size, 10);
    assert.deepEqual(rows.map((r) => r.href), AG07_COURSES.map((c) => './?view=3d&race=1&art=ag07&track=' + c.id), '기본 주소는 이전과 같다');
    assert.equal(await p.locator('input[name=camera][value=cockpit]').isChecked(), true); assert.equal(await p.getByRole('link', { name: '메인 메뉴' }).getAttribute('href'), './app.html', '웹에서도 메인 메뉴는 앱 홈');
    assert.equal(await p.locator('input[name=catalog]').first().isVisible(), false, '기존 비교는 평소 화면에 없다'); assert.equal(await p.getByText('2D 경기').count(), 0);
    // 비교용 경기 방식은 ?catalog=20 주소로 열었을 때만 고를 수 있다. 조합 검사는 그 주소에서 전부 한다
    await p.goto(base + 'ag07.html?catalog=20'); await menuReady(p); assert.equal(await p.locator('input[name=catalog]').first().isVisible(), true);
    for (const cam of ['tcam', 'cockpit']) for (const ai of ['on', 'off']) for (const diff of ['easy', 'normal', 'hard']) for (const mode of ['expanded', 'comparison']) {
      await set(p, 'opponents', 'on'); await set(p, 'camera', cam); await set(p, 'difficulty', diff); await set(p, 'catalog', mode); await set(p, 'opponents', ai);
      for (const id of ['harbor-ring', 'meridian-gp']) {
        const q = new URLSearchParams((await pick(p, id)).slice(3)), get = (k) => q.get(k), label = String(q);
        assert.equal(get('view'), '3d', label); assert.equal(get('track'), id, label); assert.equal(get('cam'), cam, label);
        assert.deepEqual([get('race'), get('free'), get('art')], ai === 'on' ? ['1', null, 'ag07'] : [null, '1', null], label);
        assert.equal(get('diff'), diff === 'normal' ? null : diff, label); assert.equal(get('catalog'), mode === 'comparison' ? '20' : null, label);
      }
      assert.equal(await p.locator('input[name=difficulty][value=easy]').isDisabled(), ai === 'off'); assert.equal(await p.locator('input[name=catalog][value=expanded]').isDisabled(), ai === 'off');
      assert.equal(await p.locator('#ag07-go').textContent(), ai === 'off' ? '연습 출발' : '레이스 출발');
      assert.match(await p.locator('#ag07-chosen').textContent(), ai === 'off' ? /메리디언 GP.*혼자/ : /메리디언 GP.*8대 · 10랩/);
    }
    const free = await readCircuits(p); assert.ok(free.every((r) => r.availability === 'AI·증강 없음' && new URLSearchParams(r.href.slice(3)).get('free') === '1'));
    // 키보드: 화살표로 서킷을 옮긴다
    await p.locator('.course input:checked').focus(); const before = await go(p); await p.keyboard.press('ArrowRight'); assert.notEqual(await go(p), before); assert.ok(onMenu(p));
    await p.context().close();
    // 개발용 시험 주소와 복귀 주소
    const dev = await menu(1280, 720, '?evolution=0&synergy=0&start=1&legendary=0&damage=1&recovery=both&damageprofile=guard&stewards=trial&rear=15&sound=0&cam=tcam&track=lumen-city&diff=hard');
    const want = { evolution: '0', synergy: '0', start: '1', legendary: '0', damage: '1', recovery: 'both', damageprofile: 'guard', stewards: 'trial', rear: '15', sound: '0', cam: 'tcam', track: 'lumen-city', diff: 'hard' };
    const q = new URLSearchParams((await go(dev)).slice(3)); for (const [k, v] of Object.entries(want)) assert.equal(q.get(k), v, k); await dev.context().close();
    const bad = await menu(1280, 720, '?track=nope&ai=maybe&diff=zzz'); assert.equal(await go(bad), './?view=3d&race=1&art=ag07&track=harbor-ring'); await bad.context().close();
    console.log('OK 10코스 · 시점 2 × AI 2 × 난이도 3 × 방식 2 · 키보드 · 시험 주소 유지 · 잘못된 값');
  }
  if (wants('back')) {
    // 고른 서킷은 주소의 track 에만 적는다: 뒤로 가기에서 유지, 시험 주소는 그대로, 방문 기록은 늘지 않음
    const keep = '?evolution=0&damage=1&diff=hard&cam=tcam&track=ridge-park&rear=15', p = await menu(1280, 720, keep);
    const query = () => Object.fromEntries(new URL(p.url()).searchParams), before = query(), depth = await p.evaluate(() => history.length);
    assert.equal(p.url(), base + 'ag07.html' + keep, '고르기 전에는 주소를 바꾸지 않는다');
    await pick(p, 'aero-field'); const href = await pick(p, 'lumen-city');
    assert.deepEqual(query(), { ...before, track: 'lumen-city' }); assert.equal(await p.evaluate(() => history.length), depth);
    for (const leave of ['footer a[href*="season.html"]', '#ag07-go']) {
      await p.locator(leave).click(); await p.waitForFunction(() => !location.pathname.endsWith('/ag07.html')); await p.goBack(); await menuReady(p);
      assert.equal(await p.locator('.course input:checked').getAttribute('value'), 'lumen-city', leave); assert.equal(await go(p), href, leave); assert.deepEqual(query(), { ...before, track: 'lumen-city' }, leave);
    }
    await p.context().close();
    // 주소 옵션 없이 들어온 보통 경우
    const plain = await menu(1280, 720); await pick(plain, 'glass-gate'); await plain.locator('footer a[href*="season.html"]').click(); await plain.waitForURL(/season\.html/); await plain.goBack(); await menuReady(plain);
    assert.equal(await plain.locator('.course input:checked').getAttribute('value'), 'glass-gate'); assert.equal(await go(plain), './?view=3d&race=1&art=ag07&track=glass-gate'); await plain.context().close();
    console.log('OK 뒤로 가기에서 고른 서킷 유지 · 시험 주소 유지 · 방문 기록 그대로');
  }
  if (wants('start')) {
    const p = await menu(844, 390), cdp = await p.context().newCDPSession(p), touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const center = async (q) => { const b = await p.locator(q).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    // 누르다 취소하거나 버튼 밖에서 떼면 고르거나 출발하지 않는다
    for (const q of ['.course[data-course=ridge-park]', '#ag07-go']) {
      const at = await center(q); await touch('touchStart', [at]); await touch('touchCancel', []);
      await touch('touchStart', [at]); await touch('touchMove', [{ x: at.x, y: at.y - 90 }]); await touch('touchEnd', []); await p.waitForTimeout(150);
      assert.ok(onMenu(p), q); assert.equal(await p.locator('.course input:checked').getAttribute('value'), 'harbor-ring', q);
    }
    await p.evaluate(() => scrollTo(0, 0));
    await p.locator('.course[data-course=copper-works]').tap(); await p.waitForTimeout(300); assert.ok(onMenu(p), '카드만 고르면 출발하지 않는다');
    // 화면을 돌려도 고른 값이 남는다
    await p.setViewportSize({ width: 390, height: 844 }); await p.setViewportSize({ width: 844, height: 390 }); assert.match(await go(p), /track=copper-works/);
    await set(p, 'difficulty', 'hard'); await p.locator('#ag07-go').tap(); let s = await running(p);
    assert.equal(s.ag07.course, 'copper-works'); assert.equal(s.view, 'cockpit'); assert.equal(s.rivals.count, 7); assert.equal(s.drive.race.cars.length, 8); assert.equal(s.drive.race.setup.difficulty, 'hard'); assert.ok(s.raceSelection.offer);
    console.log('OK 카드 → 설정 → 출발: 8대 경기');
    const back = await p.locator('#view3d-bar a.btn').getAttribute('href'); assert.equal(back, './ag07.html?track=copper-works&diff=hard');
    await p.goto(new URL(back, base).href); await menuReady(p); assert.match(await go(p), /track=copper-works&diff=hard$/);
    await set(p, 'opponents', 'off'); await p.locator('#ag07-go').tap(); s = await running(p);
    assert.equal(s.ag07.course, 'copper-works'); assert.equal(s.drive.free.cars, 1); assert.equal(s.drive.race, null);
    assert.equal(await p.locator('#view3d-bar a.btn').getAttribute('href'), './ag07.html?track=copper-works&diff=hard&ai=off');
    console.log('OK 터치 취소 · 회전 · 자유주행 출발 · 고른 값으로 복귀'); await p.context().close();
  }
  assert.deepEqual(errors, []); console.log('PASS circuit-training', only ?? 'all');
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
