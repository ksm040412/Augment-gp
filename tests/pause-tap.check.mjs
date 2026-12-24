// 화면 정지(⏸) 버튼 터치 (v0.2.47) 브라우저 검사 (Chromium).
// 문제: 한 손가락으로 가속을 누른 채 다른 손가락으로 ⏸ 를 누르면 모바일 Chromium 이 click 을 만들지 않아 정지되지 않았다(2D·3D, v0.2.44·v0.2.45).
// - 손가락 입력은 CDP 터치 이벤트(PointerEvent + TouchEvent 경로)로 보낸다. 모바일 기기 흉내(isMobile)와 터치 가능한 PC 두 가지로 본다.
// - 확인: 유효한 터치 한 번 = 정지·재개 한 번(따라온 click 으로 두 번 바뀌지 않음), 가속을 누른 채 ⏸, 재개 뒤 입력 초기화(#60: 정지 전부터 누르던 손가락은
//   다시 누를 때까지 입력 없음), 새로 누르면 바로 가속, 터치 취소·밖으로 밀고 나가 떼기는 바뀌지 않음, 키보드(Esc·Enter)·마우스 click 은 한 번씩.
// - Chromium 결과는 iPhone·iPad Safari 실기기 확인을 대신하지 않는다.
// 실행: node tests/pause-tap.check.mjs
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

const CASES = [
  ['3D 주행', '?view=3d&drive=1', '#view3d-pause', '__agp3d'],
  ['2D 단독', '?solo=1', '#pause', '__agp'],
  ['2D 경기', '?race=1', '#pause', '__agp'],
];
const DEVICES = [['모바일 흉내(Pixel 7 가로)', { ...devices['Pixel 7 landscape'] }], ['터치 PC 1180×820', { viewport: { width: 1180, height: 820 }, hasTouch: true }]];

try {
  for (const [dev, opts] of DEVICES) {
    for (const [mode, q, sel, snapName] of CASES) {
      const tag = `${dev} ${mode}`;
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
      // 버튼에 도착한 click 수 (따라온 click 이 실제로 왔는지 확인용)
      await page.addInitScript((s) => { window.__clicks = 0; document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest(s)) window.__clicks++; }, true); }, sel);
      await page.goto(`${origin}${BASE}${q}`);
      await page.waitForFunction((n) => { const s = window[n] && window[n].snapshot(); return s && (n === '__agp3d' ? s.status === 'running' && !!s.drive : s.loaded); }, snapName, { timeout: 30000 });
      await wait(300);
      const cdp = await ctx.newCDPSession(page);
      const st = () => page.evaluate((n) => {
        const s = window[n].snapshot();
        const d = n === '__agp3d' ? s.drive : s;
        return { paused: d.paused, input: d.input, tick: n === '__agp3d' ? d.tick : s.tick, clicks: window.__clicks, label: document.querySelector(n === '__agp3d' ? '#view3d-pause' : '#pause').textContent };
      }, snapName);
      const box = async (s, dx = 0) => { const r = await page.locator(s).boundingBox(); return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2, r }; };
      const pz = await box(sel);
      const PZ = { x: pz.x, y: pz.y, id: 9 };
      const THR = { ...(await box('#pads [data-control="throttle"]')), id: 4 };
      const THR2 = { ...(await box('#pads [data-control="throttle"]', 10)), id: 5 };
      delete THR.r; delete THR2.r;
      const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
      const settle = () => wait(250); // 따라오는 click 까지 기다림 (0.8초 무시 구간 안)

      // 1) 한 손가락 탭 두 번: 정지 → 재개, 한 번에 하나씩 (click 이 따라와도 두 번 바뀌지 않음)
      let s0 = await st();
      await t('touchStart', [PZ]); await wait(50); await t('touchEnd', [PZ]); await settle();
      const s1 = await st();
      await t('touchStart', [PZ]); await wait(50); await t('touchEnd', [PZ]); await settle();
      const s2 = await st();
      check(`${tag}: 한 손가락 탭 = 정지·재개 한 번씩 (따라온 click 무시)`, s0.paused === false && s1.paused === true && s2.paused === false,
        `${s0.paused}→${s1.paused}→${s2.paused}, 버튼 click ${s2.clicks - s0.clicks}개, 글자 '${s1.label}'→'${s2.label}'`);

      // 2) 가속을 누른 채 다른 손가락으로 ⏸ → 정지, 입력 0, 계산 멈춤
      await t('touchStart', [THR]); await wait(200);
      const sHold = await st();
      await t('touchStart', [THR, PZ]); await wait(50); await t('touchEnd', [PZ]); await settle();
      const sP = await st(); await wait(300); const sP2 = await st();
      check(`${tag}: 가속을 누른 채 ⏸ → 정지 (한 번)`, sHold.input.throttle === 1 && sP.paused === true, `누르는 중 가속 ${sHold.input.throttle}, 정지 ${sP.paused}, 버튼 click ${sP.clicks - sHold.clicks}개`);
      check(`${tag}: 정지 중 입력 초기화·계산 멈춤`, sP.input.throttle === 0 && sP2.tick === sP.tick, `가속 ${sP.input.throttle}, 계산 ${sP.tick}→${sP2.tick}`);

      // 3) 가속 손가락은 그대로, 다른 손가락으로 ⏸ → 재개. 정지 전부터 누르던 손가락은 다시 누를 때까지 입력 없음 (#60)
      await t('touchStart', [THR, PZ]); await wait(50); await t('touchEnd', [PZ]); await settle();
      const sR = await st();
      check(`${tag}: 가속을 누른 채 ⏸ → 재개 (한 번)`, sR.paused === false, `정지 ${sR.paused}`);
      check(`${tag}: 재개 뒤 입력 초기화 (정지 전부터 누르던 손가락은 가속 없음)`, sR.input.throttle === 0, `가속 ${sR.input.throttle}`);
      await t('touchStart', [THR, THR2]); await wait(150);
      const sN = await st();
      await t('touchEnd', [THR2]); await wait(150);
      const sN2 = await st();
      await t('touchEnd', [THR]); await wait(150);
      const sN3 = await st();
      check(`${tag}: 재개 뒤 새로 누르면 가속, 떼면 0`, sN.input.throttle === 1 && sN2.input.throttle === 0 && sN3.input.throttle === 0, `${sN.input.throttle}→${sN2.input.throttle}→${sN3.input.throttle}`);

      // 4) 터치 취소·밖으로 밀고 나가 떼기 → 바뀌지 않음
      const c0 = await st();
      await t('touchStart', [PZ]); await wait(50); await t('touchCancel', []); await settle();
      const c1 = await st();
      await t('touchStart', [PZ]); await wait(30);
      await t('touchMove', [{ ...PZ, y: PZ.y + pz.r.height * 3 }]); await wait(30);
      await t('touchEnd', [{ ...PZ, y: PZ.y + pz.r.height * 3 }]); await settle();
      const c2 = await st();
      check(`${tag}: 터치 취소·밖으로 밀고 나가 떼기 → 정지 안 바뀜`, c0.paused === false && c1.paused === false && c2.paused === false, `${c0.paused}→${c1.paused}→${c2.paused}`);

      // 5) 가속을 누른 채 ⏸ 를 누르다 취소 → 정지 안 바뀜, 가속 그대로
      await t('touchStart', [THR]); await wait(100);
      await t('touchStart', [THR, PZ]); await wait(50);
      await t('touchCancel', []); await settle();
      const cc = await st();
      check(`${tag}: 가속 중 ⏸ 누르다 전체 취소 → 정지 안 바뀜, 입력 0`, cc.paused === false && cc.input.throttle === 0, `정지 ${cc.paused}, 가속 ${cc.input.throttle}`);

      // 6) 터치 직후라도 키보드·마우스는 한 번씩 (모바일 흉내에서는 마우스 대신 터치만이라 PC 에서만)
      await t('touchStart', [PZ]); await wait(50); await t('touchEnd', [PZ]); await wait(100); // 정지 (터치 직후 0.8초 안)
      await page.keyboard.press('Escape'); await wait(150);
      const k1 = await st();
      await page.locator(sel).focus(); await page.keyboard.press('Enter'); await wait(150);
      const k2 = await st();
      check(`${tag}: 터치 직후라도 Esc·Enter(버튼 초점) 는 한 번씩`, k1.paused === false && k2.paused === true, `Esc 뒤 ${k1.paused}, Enter 뒤 ${k2.paused}`);
      await page.keyboard.press('Enter'); await wait(150);
      if (!opts.isMobile) {
        const m0 = await st();
        await page.mouse.click(pz.x, pz.y); await wait(150);
        const m1 = await st();
        await page.mouse.click(pz.x, pz.y); await wait(150);
        const m2 = await st();
        check(`${tag}: 마우스 click 은 한 번씩`, m0.paused === false && m1.paused === true && m2.paused === false, `${m0.paused}→${m1.paused}→${m2.paused}`);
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
