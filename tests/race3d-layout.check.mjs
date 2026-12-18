// 2-2c 보완 (Codex v0.2.33 검토 P2): 3D 8대 경기 출발 신호 상자 배치 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// 화면 15종(2-2d: 480×320 추가, Codex v0.2.34 P3) × 시점 2개(T-Cam·콕핏) × 안전 여백 2종에서 신호 상자가 위쪽 버튼·주행 버튼·계기판과 겹치지 않고 화면 안에 있는지 본다.
// 기존 배치 유지: 큰 화면(가로 1100 초과)은 화면 위 가운데, 휴대폰 크기(짧은 변 600 미만)는 위쪽 줄 진단 버튼 오른쪽.
// 실행: node tests/race3d-layout.check.mjs (약 1분)
import { installStage2TrackOnly } from './helpers/stage2-track-only.mjs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const SIZES = [[480, 320], [568, 320], [667, 375], [844, 390], [768, 650], [800, 600], [820, 700], [900, 700], [1024, 768], [1080, 810], [1100, 750], [1133, 744], [1180, 820], [1280, 720], [1366, 1024]];
const INSETS = [null, { top: 24, left: 48, right: 48, bottom: 20 }];
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const errors = [];
const boxes = {};
try {
  for (const [w, h] of SIZES) for (const cam of ['tcam', 'cockpit']) for (const ins of INSETS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await installStage2TrackOnly(page);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    if (ins) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: ins }); }
    await page.goto(`${origin}${BASE}?view=3d&race=1&art=classic&dpr=1${cam === 'cockpit' ? '&cam=cockpit' : ''}`);
    await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().drive && window.__agp3d.snapshot().drive.race.lightsShown && window.__agp3d.snapshot().view, null, { timeout: 30000 });
    const r = await page.evaluate(() => {
      const box = document.getElementById('view3d-lights').getBoundingClientRect();
      const els = [...document.querySelectorAll('#view3d-bar > *, #view3d-drive > *, #pads button, #view3d-dash')].filter((e) => e.offsetParent !== null);
      const hits = els.filter((e) => { const q = e.getBoundingClientRect(); return !(q.right <= box.left || q.left >= box.right || q.bottom <= box.top || q.top >= box.bottom); })
        .map((e) => { const q = e.getBoundingClientRect(); const ox = Math.min(q.right, box.right) - Math.max(q.left, box.left); return `${e.id || e.textContent.trim()} ${Math.round(ox)}px`; });
      return { view: window.__agp3d.snapshot().view, hits, box: { l: box.left, r: box.right, t: box.top, b: box.bottom }, vw: innerWidth, vh: innerHeight };
    });
    const inside = r.box.l >= 0 && r.box.r <= r.vw && r.box.t >= 0 && r.box.b <= r.vh / 2; // 화면 위쪽 절반 안 (도로·차 쪽을 가리지 않게)
    const key = `${w}×${h} ${cam}${ins ? ' 여백' : ''}`;
    boxes[key] = r.box;
    check(`${key}: 신호 상자가 버튼·계기판과 겹치지 않고 화면 위쪽 절반 안`, r.view === cam && r.hits.length === 0 && inside,
      `상자 ${Math.round(r.box.l)}~${Math.round(r.box.r)} × ${Math.round(r.box.t)}~${Math.round(r.box.b)}${r.hits.length ? ` · 겹침 ${r.hits.join(', ')}` : ''}`);
    await ctx.close();
  }
  // 기존 배치 유지: 큰 화면 = 위 가운데 64px(여백 없음), 휴대폰 = PR #80의 FPS 진단용 여유 오른쪽(왼쪽 110px, 위 17px)
  const big = ['1133×744', '1180×820', '1280×720', '1366×1024'].map((k) => boxes[`${k} tcam`]);
  check('큰 화면(1133·1180·1280·1366) 배치 그대로: 위 64px, 가로 가운데', big.every((b, i) => Math.round(b.t) === 64 && Math.abs((b.l + b.r) / 2 - [1133, 1180, 1280, 1366][i] / 2) < 1), big.map((b) => Math.round(b.t)).join('/'));
  const mid = ['768×650', '800×600', '820×700', '900×700', '1024×768', '1080×810', '1100×750'].map((k) => boxes[`${k} tcam`]);
  check('중간 크기(가로 600~1100, 세로 600 이상): 오른쪽 버튼 두 줄 아래 114px, 가로 가운데', mid.every((b) => Math.round(b.t) === 114), mid.map((b) => Math.round(b.t)).join('/'));
  const phone = ['568×320', '667×375', '844×390'].map((k) => boxes[`${k} tcam`]);
  check('휴대폰 크기 PR #80 배치: 왼쪽 110px, 위 17px', phone.every((b) => Math.round(b.l) === 110 && Math.round(b.t) === 17), phone.map((b) => `${Math.round(b.l)},${Math.round(b.t)}`).join(' / '));
  // 2-2d P3: 가로 520 미만 휴대폰만 상자를 줄인다 (점 14px·간격 2·안쪽 여백 5/4 → 폭 88px), 위치(왼쪽 110·위 17)는 휴대폰과 같다
  const narrow = boxes['480×320 tcam'], narrowIns = boxes['480×320 tcam 여백'];
  check('480×320: 신호 상자만 작게 (폭 88px, 왼쪽 110px·위 17px, 여백 48px 이면 왼쪽 148px)', Math.round(narrow.r - narrow.l) === 88 && Math.round(narrow.l) === 110 && Math.round(narrow.t) === 17 && Math.round(narrowIns.l) === 148,
    `폭 ${Math.round(narrow.r - narrow.l)}, ${Math.round(narrow.l)},${Math.round(narrow.t)} / 여백 ${Math.round(narrowIns.l)}`);
  check('568×320 이상 휴대폰 상자 크기 그대로 (폭 132px)', ['568×320', '667×375', '844×390'].every((k) => Math.round(boxes[`${k} tcam`].r - boxes[`${k} tcam`].l) === 132));
  check('콘솔 오류 0건', errors.length === 0, errors.slice(0, 2).join(' / '));
} catch (e) {
  check(`검사 실행 오류: ${e.message}`, false);
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
