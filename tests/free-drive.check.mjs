// AI 없는 자유주행 브라우저 검사. AGP_ONLY=a|b(10코스 진입 절반씩) | lap(실제 화면에서 한 랩) | prompt(출발 안내 배치) | flow(정지·회전·터치 취소·기록 보존·경로 분리)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { buildTrack } from '../js/sim/track.js';
import { createFreeDrive } from '../js/sim/free-drive.js';
import { createAiDriver } from '../js/sim/ai.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.env.AGP_ONLY, wants = (k) => !only || only === k;
const browser = await chromium.launch({ ...(process.env.AGP_CHROMIUM && { executablePath: process.env.AGP_CHROMIUM }), args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
const snap = (p) => p.evaluate(() => __agp3d.snapshot());
const errors = [];
async function page(size = { width: 844, height: 390 }) {
  const c = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true }), p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.stack ?? e.message)); return p;
}
async function open(p, query) {
  await p.goto(base + query, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'failed' || s?.status === 'running' && s.firstFrameMs !== null; }, null, { timeout: 45000 });
  const s = await snap(p); assert.equal(s.status, 'running', s.reason + ' ' + s.msgBody); return s;
}
const tick = (p, n) => p.waitForFunction((k) => __agp3d.snapshot().drive.tick >= k, n, { timeout: 40000 });
async function courses(list) {
  for (const [i, course] of list.entries()) {
    const p = await page(), view = i % 2 ? 'tcam' : 'cockpit';
    const s = await open(p, '?view=3d&free=1&dpr=1&track=' + course.id + '&cam=' + view);
    assert.equal(s.art, 'ag07'); assert.equal(s.ag07.course, course.id); assert.equal(s.ag07.sceneryReady, true); assert.equal(s.view, view);
    assert.deepEqual([s.drive.free.waiting, s.drive.free.cars, s.drive.tick], [true, 1, 0]);
    assert.equal(s.rivals?.count ?? 0, 0); assert.equal(s.artDetail.vehicles.mounted, 1); assert.equal(s.raceSelection, null); assert.equal(s.raceResult, null); assert.equal(s.opponentAugments, null);
    assert.equal(await p.locator('.race-minimap__player').count(), 1); assert.equal(await p.locator('.race-minimap__rival').count(), 0);
    assert.equal(await p.locator('#view3d-minimap').isVisible(), true); assert.equal(await p.locator('#view3d-lights').count(), 0);
    assert.equal(await p.locator('#view3d-free-start').isVisible(), true); assert.equal(await p.locator('.ag06-rank-value').textContent(), 'FREE');
    assert.equal(s.ag06.settings.rearView, true); assert.equal(s.ag06.settings.ag07Sound, true);
    const frames = s.frames; await p.waitForFunction((n) => __agp3d.snapshot().frames > n + 10, frames); assert.equal((await snap(p)).drive.tick, 0, '첫 가속 전에는 멈춰 있다');
    await p.keyboard.down('ArrowUp'); await tick(p, 30); await p.keyboard.up('ArrowUp');
    const d = (await snap(p)).drive; assert.equal(d.free.waiting, false); assert.ok(d.speed > 1);
    assert.equal(await p.locator('#view3d-free-start').isVisible(), false);
    console.log('OK', course.ko, view); await p.context().close();
  }
}
try {
  if (wants('a')) await courses(AG07_COURSES.slice(0, 5));
  if (wants('b')) await courses(AG07_COURSES.slice(5));
  if (wants('lap')) {
    // 정해 둔 입력을 실제 화면에서 재생해 한 랩을 마친다. 기대값은 같은 입력의 화면 없는 계산
    const track = buildTrack(JSON.parse(readFileSync(new URL('../data/ag07-courses.json', import.meta.url))).tracks['aero-field']);
    const d = createFreeDrive(track), ai = createAiDriver('car-0', track, {}), list = [];
    let now = 0; d.frame(now, true);
    while (d.session.lap < 1 || list.length % 60) {
      const f = ai.peek({ carId: 'car-0', tick: d.session.tick + 1, state: d.view(), lead: null, traffic: null }); ai.commit();
      const input = { steer: f.steer, throttle: d.waiting ? 1 : f.throttle, brake: f.brake }; list.push(input); d.setInput(input); d.frame(now += 1000 / 60, true);
      if (d.session.tick < list.length) list.pop();
    }
    const p = await page({ width: 480, height: 270 }); await open(p, '?view=3d&free=1&dpr=1&track=aero-field&rear=0');
    await p.evaluate((l) => { __agp3d.playInputs(l); __agp3d.setFrameStep(80); }, list);
    await p.waitForFunction((n) => __agp3d.snapshot().drive.tick >= n, list.length, { timeout: 240000, polling: 250 });
    const s = await snap(p); assert.equal(s.drive.lap, 1); assert.ok(Math.abs(s.drive.free.bestLap - d.session.bestLap) < 1e-6);
    const t = await p.evaluate(() => ['.ag06-best-value', '.ag06-gap-value', '.ag06-lap-value'].map((q) => document.querySelector(q).textContent));
    assert.match(t[0], /^\d\d:\d\d\.\d{3}$/); assert.equal(t[1], t[0]); assert.equal(t[2], '2');
    console.log('OK 한 랩', list.length, '틱 · 베스트', t[0]); await p.context().close();
  }
  if (wants('prompt')) {
    // 출발 안내가 버튼·기록·미니맵·조작 버튼과 겹치지 않는다 (좌우 안전 영역 포함, 두 시점)
    const p = await page({ width: 667, height: 320 }), cdp = await p.context().newCDPSession(p); await open(p, '?view=3d&free=1&dpr=1&track=harbor-ring&cam=cockpit');
    for (const [width, height, sides] of [[667, 320, [[0, 0], [59, 59], [59, 0], [0, 59]]], [568, 320, [[0, 0]]], [844, 390, [[0, 0], [59, 59], [47, 0]]], [932, 430, [[59, 59]]], [1194, 834, [[0, 0]]], [1366, 768, [[0, 0]]]])
      for (const [left, right] of sides) for (const view of ['cockpit', 'tcam']) {
        await p.setViewportSize({ width, height }); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left, right } });
        if ((await snap(p)).view !== view) await p.keyboard.press('KeyC');
        await p.waitForFunction((v) => __agp3d.snapshot().view === v, view); const n = (await snap(p)).frames; await p.waitForFunction((k) => __agp3d.snapshot().frames > k + 2, n);
        const r = await p.evaluate(() => { const box = (e) => e.getBoundingClientRect(), a = box(document.querySelector('#view3d-free-start')), out = [];
          for (const e of document.querySelectorAll('#view3d-drive button, #pads button, .ag06-timing, .ag06-rank, #view3d-left-hud, .ag06-speed-shell, #ag07-sound')) { const b = box(e); if (b.width && b.height && getComputedStyle(e).visibility !== 'hidden' && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push((e.id || e.className || e.dataset.control) + ' ' + (Math.min(a.right, b.right) - Math.max(a.left, b.left)).toFixed(1) + 'px'); }
          return { out, a: [a.left, a.right, a.width, a.height], inset: getComputedStyle(document.querySelector('#pads')).paddingRight }; });
        assert.equal(r.inset, Math.max(20, right) + 'px', '안전 영역이 실제로 적용됨'); assert.deepEqual(r.out, [], `${width}×${height} ${left}/${right} ${view}`);
        assert.ok(r.a[2] > 0 && r.a[0] >= left && r.a[1] <= width - right && r.a[3] < 45, `${width}×${height} 한 줄로 보임 ${r.a}`);
      }
    console.log('OK 출발 안내 겹침 없음'); await p.context().close();
  }
  if (wants('flow')) {
    const p = await page(); await open(p, '?view=3d&free=1&dpr=1&track=salt-run');
    const seed = await p.evaluate(() => { for (const k of ['championship.v1', 'career.v1', 'garage.v1']) localStorage.setItem('augment-gp.' + k, '{"probe":"' + k + '"}'); return JSON.stringify(Object.entries(localStorage).sort()); });
    const cdp = await p.context().newCDPSession(p), box = await p.locator('[data-control=throttle]').boundingBox();
    const at = [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }], touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    // 첫 물리 계산 전에 취소된 터치는 출발이 아니다: 화면 프레임을 1ms 로 늦춰 가속은 읽혔지만 계산은 0번인 상태를 만든다
    await p.evaluate(() => __agp3d.setFrameStep(1)); await touch('touchStart', at); await p.waitForFunction(() => __agp3d.snapshot().drive.input.throttle === 1);
    const shown = (await snap(p)).frames; await p.waitForFunction((n) => __agp3d.snapshot().frames >= n + 2, shown); assert.equal((await snap(p)).drive.tick, 0);
    await touch('touchCancel', []); await p.waitForFunction(() => __agp3d.snapshot().drive.input.throttle === 0); await p.evaluate(() => __agp3d.setFrameStep(null));
    const after = (await snap(p)).frames; await p.waitForFunction((n) => __agp3d.snapshot().frames >= n + 10, after);
    const idle = (await snap(p)).drive; assert.deepEqual([idle.free.waiting, idle.tick, idle.speed], [true, 0, 0]); assert.equal(await p.locator('#view3d-free-start').isVisible(), true);
    // 실제 터치로 출발, 취소하면 가속이 남지 않는다
    await touch('touchStart', at); await tick(p, 20); await touch('touchCancel', []);
    assert.equal((await snap(p)).drive.input.throttle, 0); assert.equal((await snap(p)).drive.pointers, 0);
    // 복구
    await p.locator('#view3d-recover').tap(); await p.waitForFunction(() => __agp3d.snapshot().drive.recoveries === 1);
    // 정지: 시간이 흐르지 않고, 메뉴에 증강 칸이 없다
    await p.locator('#view3d-pause').tap(); await p.waitForFunction(() => __agp3d.snapshot().ag06.menuOpen);
    const held = (await snap(p)).drive.tick; await p.waitForTimeout(400); assert.equal((await snap(p)).drive.tick, held);
    assert.equal(await p.locator('#ag06-pause-menu [data-ag06-action=owned]').isVisible(), false);
    await p.locator('#ag06-pause-menu [data-ag06-action=resume]').tap(); await tick(p, held + 5);
    // 화면 회전: 세로에서 멈추고, 가로로 돌아와 직접 재개
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForFunction(() => __agp3d.snapshot().drive.portrait);
    const turned = (await snap(p)).drive.tick; await p.waitForTimeout(400); assert.equal((await snap(p)).drive.tick, turned);
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForFunction(() => __agp3d.snapshot().ag06.menuOpen);
    assert.equal(await p.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())), seed, '자유주행은 저장 기록을 쓰지 않는다');
    // 서킷 선택으로 복귀
    await p.locator('#ag06-pause-menu [data-ag06-action=return]').tap(); await p.locator('[data-ag06-action=return-confirm]').tap();
    await p.waitForURL(base + 'ag07.html?track=salt-run&ai=off'); console.log('OK 터치 출발·취소·복구·정지·회전·기록 보존·복귀');
    // 경로 분리: race=1 이 함께 있으면 정식 8대 경기, 기존 drive=1 은 그대로, 시즌 주소는 자유주행이 되지 않는다
    const race = await open(p, '?view=3d&race=1&free=1&dpr=1&launchSeed=59'); assert.equal(race.drive.race.cars.length, 8); assert.equal(race.rivals.count, 7); assert.equal(race.drive.free, undefined);
    const old = await open(p, '?view=3d&drive=1&dpr=1'); assert.equal(old.ag07, undefined); assert.equal(old.art, 'classic'); assert.equal(old.drive.free, undefined);
    await p.goto(base + '?view=3d&free=1&season=x&seasonRound=1'); await p.waitForFunction(() => document.body.dataset.bootError === '시즌 경기');
    console.log('OK 정식 경기·기존 단독 주행·시즌 경로 분리'); await p.context().close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS free-drive', only ?? 'all');
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
