// 복구·자동 가속 버튼 터치 (v0.2.48, 독립 검토 P2-1) 브라우저 검사 (Chromium).
// 문제: 한 손가락으로 가속을 누른 채 다른 손가락으로 ↺ 복구(2D·3D)·자동 가속(3D)을 누르면 모바일 Chromium 이 click 을 만들지 않아
//   아무 일도 일어나지 않았다(v0.2.47 정지 버튼과 같은 원인). 이제 정지 버튼처럼 bindTapButton 으로 듣는다.
// 확인: 유효한 탭 1번 = 정확히 1번(따라온 click 무시), 가속·제동·조향을 누른 채 탭, 터치 취소·버튼 밖에서 떼기 = 0번,
//   키보드 Enter·Space(버튼 초점) = 1번씩, 마우스 click = 1번씩(터치 PC), 누르고 있던 가속·제동·조향은 그대로.
// - 손가락 입력은 CDP 터치 이벤트. 모바일 기기 흉내(isMobile)와 터치 가능한 PC 두 가지로 본다.
// - Chromium 결과는 iPhone·iPad Safari 실기기 확인을 대신하지 않는다.
// 실행: node tests/button-tap.check.mjs
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];

// [이름, 주소, 버튼, 스냅샷 창구, 읽을 값]
const CASES = [
  ['3D 주행 복구', '?view=3d&drive=1', '#view3d-recover', '__agp3d', 'recover'],
  ['3D 주행 자동 가속', '?view=3d&drive=1', '#view3d-auto', '__agp3d', 'auto'],
  ['3D 경기 복구', '?view=3d&race=1&art=classic', '#view3d-recover', '__agp3d', 'recover'],
  ['3D 경기 자동 가속', '?view=3d&race=1&art=classic', '#view3d-auto', '__agp3d', 'auto'],
  ['2D 단독 복구', '?solo=1', '#recover', '__agp', 'recover'],
];
const DEVICES = [['모바일 흉내(Pixel 7 가로)', { ...devices['Pixel 7 landscape'] }], ['터치 PC 1180×820', { viewport: { width: 1180, height: 820 }, hasTouch: true }]];

try {
  for (const [dev, opts] of DEVICES) {
    for (const [mode, q, sel, snapName, kind] of CASES) {
      const tag = `${dev} ${mode}`;
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
    if(q.includes('race=1'))await installStage2TrackOnly(page);
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
      await page.addInitScript((s) => { window.__clicks = 0; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest(s)) window.__clicks++; }, true); }, sel);
      await page.goto(`${origin}${BASE}${q}`);
      // 출발 잠금이 풀린 뒤 (경기는 출발 신호 뒤에만 복구를 받는다 — 기존 복구 가능 조건 그대로)
      await page.waitForFunction((n) => {
        const s = window[n] && window[n].snapshot(); if (!s) return false;
        if (n === '__agp3d') return s.status === 'running' && !!s.drive && !s.drive.locked;
        return s.loaded && s.drive && !s.drive.locked;
      }, snapName, { timeout: 40000 });
      await wait(300);
      const cdp = await ctx.newCDPSession(page);
      const st = () => page.evaluate(([n, k]) => {
        const s = window[n].snapshot();
        const d = n === '__agp3d' ? s.drive : s;
        const rec = n === '__agp3d' ? s.drive.recoveries : s.drive.recoveries;
        const me = n === '__agp3d' && s.drive.race ? s.drive.race.cars.find((x) => x.id === 'car-0') : null;
        return { value: k === 'auto' ? (d.autoAccel ? 1 : 0) : rec, recoveries: rec, auto: d.autoAccel, input: { ...d.input }, paused: d.paused, clicks: window.__clicks, ghost: !!(me && me.ghost) };
      }, [snapName, kind]);
      // 바뀐 횟수: 복구 = 복구 수 차이, 자동 가속 = 켬·끔이 바뀐 횟수(한 번에 하나씩 보므로 0 또는 1)
      const changed = (a, b) => (kind === 'auto' ? (a.value !== b.value ? 1 : 0) : b.value - a.value);
      const box = async (s, dx = 0) => { const r = await page.locator(s).boundingBox(); return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2, h: r.height }; };
      const bb = await box(sel);
      const B = { x: bb.x, y: bb.y, id: 9 };
      const pad = async (c, id) => { const p = await box(`#pads [data-control="${c}"]`); return { x: p.x, y: p.y, id }; };
      const THR = await pad('throttle', 4), BRK = await pad('brake', 5), LEFT = await pad('left', 6);
      const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
      // 따라오는 click 까지 (0.8초 무시 구간 안), 다음 계산에서 복구 처리.
      // 경기에서는 복구하면 1.5초 고스트가 되고, 고스트 중 수동 복구 요청은 버린다(2-3a 기존 규칙). 그래서 경기 복구는 고스트가 끝날 때까지 기다린다.
      const settle = async () => {
        await wait(300);
        if (kind !== 'recover') return;
        const end = Date.now() + 8000;
        while ((await st()).ghost && Date.now() < end) await wait(100);
      };

      // 1) 한 손가락 탭 2번 → 2번 (탭마다 1번, 따라온 click 으로 2번 되지 않음)
      let a = await st();
      await t('touchStart', [B]); await wait(50); await t('touchEnd', [B]); await settle();
      let b = await st();
      await t('touchStart', [B]); await wait(50); await t('touchEnd', [B]); await settle();
      let c = await st();
      check(`${tag}: 한 손가락 탭 = 탭마다 1번 (따라온 click 무시)`, changed(a, b) === 1 && changed(b, c) === 1, `${changed(a, b)}·${changed(b, c)}, 버튼 click ${c.clicks - a.clicks}개`);

      // 2) 가속·제동·왼쪽 조향을 누른 채 다른 손가락으로 탭 → 1번, 누르던 입력 그대로
      for (const [name, P, key, want] of [['가속', THR, 'throttle', 1], ['제동', BRK, 'brake', 1], ['왼쪽 조향', LEFT, 'steer', -1]]) {
        await t('touchStart', [P]); await wait(150);
        a = await st();
        await t('touchStart', [P, B]); await wait(50); await t('touchEnd', [B]); await settle();
        b = await st();
        await t('touchEnd', [P]); await wait(150);
        check(`${tag}: ${name}을 누른 채 탭 → 1번, ${name} 그대로`, a.input[key] === want && changed(a, b) === 1 && b.input[key] === want && b.paused === false,
          `누르는 중 ${a.input[key]}→${b.input[key]}, 바뀜 ${changed(a, b)}번, 버튼 click ${b.clicks - a.clicks}개`);
      }

      // 3) 터치 취소·버튼 밖으로 밀고 나가 떼기 → 0번
      a = await st();
      await t('touchStart', [B]); await wait(50); await t('touchCancel', []); await settle();
      await t('touchStart', [B]); await wait(30);
      await t('touchMove', [{ ...B, y: B.y - bb.h * 3 }]); await wait(30);
      await t('touchEnd', [{ ...B, y: B.y - bb.h * 3 }]); await settle();
      await t('touchStart', [THR]); await wait(100); await t('touchStart', [THR, B]); await wait(50); await t('touchCancel', []); await settle(); // 가속 중 누르다 전체 취소
      b = await st();
      check(`${tag}: 터치 취소·밖에서 떼기·가속 중 누르다 취소 → 0번`, changed(a, b) === 0, `바뀜 ${changed(a, b)}`);

      // 4) 키보드 Enter·Space(버튼 초점) → 1번씩 (터치 직후 0.8초 안이라도)
      await t('touchStart', [B]); await wait(50); await t('touchEnd', [B]); await wait(100);
      a = await st();
      if (kind === 'recover') { await settle(); a = await st(); } // 경기: 고스트가 끝난 뒤 키보드 (터치 뒤 0.8초는 지날 수 있음 — 키보드는 언제나 받음)
      await page.locator(sel).focus(); await page.keyboard.press('Enter'); await settle();
      b = await st();
      await page.keyboard.press('Space'); await settle();
      c = await st();
      check(`${tag}: 키보드 Enter·Space → 1번씩`, changed(a, b) === 1 && changed(b, c) === 1, `Enter ${changed(a, b)}, Space ${changed(b, c)}`);
      await page.locator(sel).blur();

      // 5) 마우스 click → 1번씩 (터치 PC 만)
      if (!opts.isMobile) {
        await wait(900); // 터치 뒤 0.8초 지난 뒤 (마우스는 터치 직후라도 받지만, 앞 click 과 섞이지 않게)
        a = await st();
        await page.mouse.click(bb.x, bb.y); await settle();
        b = await st();
        await page.mouse.click(bb.x, bb.y); await settle();
        c = await st();
        check(`${tag}: 마우스 click → 1번씩`, changed(a, b) === 1 && changed(b, c) === 1, `${changed(a, b)}·${changed(b, c)}`);
      }
      await ctx.close();
    }
  }
  check('콘솔 오류·요청 실패 0건', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('검사 실행', false, e.stack || String(e));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
