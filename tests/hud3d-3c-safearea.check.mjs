// 3D-3c 보완 (Codex v0.2.23 검토) 집중 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// P2: 좌우 안전 영역이 다른 좁은 가로 화면(왼쪽 44px·오른쪽 0 또는 반대)에서 계기판과 조작 버튼이 겹치던 문제
//     → 계기판을 좌우 버튼 여백 사이의 가운데에 둔다. 안전 영역은 CDP Emulation.setSafeAreaInsetsOverride 로 흉내 낸다.
// P3: 진단창 랩 표시 '완료 N랩' (계기판 '랩 N' = 지금 달리는 랩과 구분), 첫 결승선 통과 전후 확인.
// 실행: node tests/hud3d-3c-safearea.check.mjs
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const logs = [];
const BTN_W = (w, l, r) => Math.min(96, Math.max(56, (w - Math.max(20, l) - Math.max(20, r) - 148) / 4));

async function open(viewport, query, insets = null) {
  const ctx = await browser.newContext({ viewport, hasTouch: true });
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  logs.push(log);
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  if (insets) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, ...insets } }); }
  await page.goto(`${origin}${BASE}${query}`);
  return { ctx, page };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(40); }
}
const setView = async (page, v) => { if ((await snap(page)).view !== v) await page.keyboard.press('KeyC'); return waitFor(page, (x) => x.view === v, 3000); };
const boxes = (page) => page.evaluate(() => {
  const g = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; };
  return { dash: g('#view3d-dash'), left: g('#pads .cluster.left'), right: g('#pads .cluster.right'), btn: g('#pads [data-control="left"]'),
    inset: getComputedStyle(document.getElementById('pads')).paddingLeft + '/' + getComputedStyle(document.getElementById('pads')).paddingRight };
});

try {
  // ───── P2: 좁은 가로 화면 × 좌우 비대칭·대칭 안전 영역 × 콕핏·T-Cam (정지·자동·후진 표시를 모두 켠 가장 넓은 계기판) ─────
  for (const w of [480, 534, 568]) {
    for (const [l, r] of [[44, 0], [0, 44], [0, 0]]) {
      const tag = `${w}×320 안전 영역 왼${l}·오${r}`;
      const { ctx, page } = await open({ width: w, height: 320 }, '?view=3d&drive=1&cam=cockpit', { left: l, right: r });
      await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
      await page.click('#view3d-auto'); await page.click('#view3d-pause');
      await page.evaluate(() => { document.querySelector('#view3d-dash .rev').hidden = false; });
      for (const view of ['cockpit', 'tcam']) {
        await setView(page, view); await wait(100);
        const B = await boxes(page);
        const gapL = B.dash.l - B.left.r, gapR = B.right.l - B.dash.r;
        const bw = BTN_W(w, l, r);
        check(`${tag} ${view}: 계기판과 조작 버튼 겹침 0, 좌우 여유 ≥ 4px·서로 같음(±0.5px), 버튼 너비 ${bw.toFixed(1)}px(≥ 56) 그대로 식대로`,
          gapL >= 4 && gapR >= 4 && Math.abs(gapL - gapR) <= 0.5 && Math.abs(B.btn.w - bw) < 0.6 && B.btn.w >= 56 && B.dash.l >= 0 && B.dash.r <= w,
          `여유 ${gapL.toFixed(1)}/${gapR.toFixed(1)}px · 계기판 ${Math.round(B.dash.l)}~${Math.round(B.dash.r)} · 버튼 ${B.btn.w.toFixed(1)}px · 여백 ${B.inset}`);
      }
      await ctx.close();
    }
  }

  // ───── 일반 화면(안전 영역 0): 계기판 위치 그대로 = 화면 가운데 ─────
  for (const [w, h] of [[667, 375], [844, 390], [1194, 834], [1280, 720]]) {
    const { ctx, page } = await open({ width: w, height: h }, '?view=3d&drive=1&cam=cockpit');
    await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    const B = await boxes(page);
    const c = (B.dash.l + B.dash.r) / 2;
    check(`${w}×${h} 안전 영역 0: 계기판 가운데 = 화면 가운데 ${w / 2}px (위치 그대로), 버튼 96px`, Math.abs(c - w / 2) < 0.5 && B.btn.w === 96, `가운데 ${c.toFixed(1)}px`);
    await ctx.close();
  }

  // ───── P3: 첫 결승선 통과 전후 — 계기판 '결승선 전' → '랩 1', 진단창 '완료 0랩' 그대로 (고정 틱 재생) ─────
  {
    const { ctx, page } = await open({ width: 1194, height: 834 }, '?view=3d&drive=1');
    await waitFor(page, (x) => x.status === 'running' && x.frames > 3 && x.drive);
    if (!(await snap(page)).infoOpen) await page.click('#view3d-info-toggle');
    const diag = () => page.evaluate(() => (document.getElementById('view3d-info-body').textContent.match(/주행:[^\n]*/) || [''])[0]);
    const run = async (n) => {
      await page.evaluate((n) => { const a = window.__agp3d; a.setFrameStep(1000 / 60); a.playInputs(Array.from({ length: n }, () => ({ steer: 0, throttle: 1, brake: 0 }))); }, n);
      await waitFor(page, (x) => x.drive.scriptLeft === 0, 30000);
      await wait(400); // 진단 글자는 0.25초마다 고친다
      return { s: await snap(page), d: await diag() };
    };
    const a = await run(110); // 출발(결승선 20m 뒤)에서 가속 110계산 → 아직 결승선 전 (약 62 km/h)
    check(`첫 결승선 전 (${Math.round(a.s.drive.speed * 3.6)} km/h): 계기판 '${a.s.drive.dash.lap}', 진단창 '완료 0랩'`, !a.s.drive.started && a.s.drive.dash.lap === '결승선 전' && /· 완료 0랩 ·/.test(a.d) && !/· 랩 \d/.test(a.d), a.d);
    const b = await run(30); // 더 가속 → 결승선 통과
    check(`첫 결승선 통과 뒤 (${Math.round(b.s.drive.speed * 3.6)} km/h): 계기판 '${b.s.drive.dash.lap}' = 지금 달리는 랩, 진단창 '완료 ${b.s.drive.lap}랩' = 완료한 랩 수`,
      b.s.drive.started && b.s.drive.lap === 0 && b.s.drive.dash.lap === '랩 1' && /· 완료 0랩 ·/.test(b.d), b.d);
    await ctx.close();
  }

  const allLog = logs.flatMap((x) => [...x.errors, ...x.outside, ...x.failed]);
  check('콘솔 오류 0건, 외부 요청·요청 실패·404 0건', allLog.length === 0, allLog.slice(0, 5).join(', '));
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
