// 기존 2D 경기 화면의 작은 화면 배치 검사 (Codex 3D-0 검토 P2, Chromium 모바일 에뮬레이션).
// - 휴대폰은 PRD 공식 대상 기기가 아니다. iPhone Safari·Android 실기기 결과가 아니다.
// - 작은 화면(짧은 변 600px 미만, 제안)만 배치를 바꾸고, iPad·PC 배치는 그대로인지 함께 확인한다.
// 실행: node tests/mobile2d.check.mjs   (SHOTDIR=폴더 를 주면 화면을 저장)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const MIN_TOUCH = 44; // 제안
const overlap = (a, b) => !!(a && b && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5);
const R = (x) => ({ l: x.x, t: x.y, r: x.x + x.w, b: x.y + x.h });
const fmt = (r) => `${Math.round(r.l)},${Math.round(r.t)}–${Math.round(r.r)},${Math.round(r.b)}`;

async function layout(w, h, mobile) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  const log = { outside: [], errors: [] };
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  await page.goto(`${origin}${BASE}`);
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().race?.lightsShown?.box, null, { timeout: 8000 });
  await wait(300);
  const d = await page.evaluate(() => {
    const s = window.__agp.snapshot();
    const box = (e) => { const q = e.getBoundingClientRect(); return { id: e.id || e.dataset.control, l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
    const vis = (e) => getComputedStyle(e).display !== 'none' && !e.closest('[hidden]');
    return {
      lights: s.race.lightsShown.box, hud: s.race.hudShown,
      top: [...document.querySelectorAll('#top button')].filter(vis).map(box),
      pads: [...document.querySelectorAll('#pads button')].map(box),
      sw: document.documentElement.scrollWidth, iw: innerWidth,
    };
  });
  return { ctx, page, log, d };
}

// ===== 1. 작은 화면: 상단 버튼·기록 상자·신호 상자·작은 글씨 줄·조작 버튼이 서로 겹치지 않음
for (const [w, h] of [[568, 320], [844, 390], [915, 412]]) {
  const tag = `${w}×${h}`;
  const { ctx, page, log, d } = await layout(w, h, true);
  if (process.env.SHOTDIR && w === 568) writeFileSync(join(process.env.SHOTDIR, '2d-568x320.png'), await page.screenshot());
  const areas = [['기록 상자', R(d.hud.box)], ['신호 상자', R(d.lights)], ['작은 글씨 줄', R(d.hud.info)],
    ...d.top.map((b) => [`버튼 ${b.id}`, b]), ...d.pads.map((b) => [`조작 ${b.id}`, b])];
  const hits = [];
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    if (areas[i][0].startsWith('조작') && areas[j][0].startsWith('조작')) continue;
    if (overlap(areas[i][1], areas[j][1])) hits.push(`${areas[i][0]}×${areas[j][0]}`);
  }
  check(`${tag}: 작은 화면 배치 사용, 🎥 버튼 숨김(패널·C 키로 전환 가능)`, d.hud.compact && !d.top.some((b) => b.id === 'camera') && d.top.length === 3);
  check(`${tag}: 상단 버튼·기록 상자·신호 상자·글씨 줄·조작 버튼 겹침 없음`, hits.length === 0,
    hits.length ? hits.join(', ') : `신호 ${fmt(R(d.lights))}, 글씨 ${fmt(R(d.hud.info))}, 버튼 ${d.top.map(fmt).join(' / ')}`);
  check(`${tag}: 상단 버튼이 화면 안, 높이 ${MIN_TOUCH}px 이상`, d.top.every((b) => b.l >= 0 && b.r <= w && b.t >= 0 && b.h >= MIN_TOUCH), d.top.map((b) => `${b.id} ${Math.round(b.w)}×${Math.round(b.h)}`).join(', '));
  check(`${tag}: 가로 스크롤 없음, 콘솔 오류·외부 요청 0건`, d.sw <= d.iw && log.errors.length === 0 && log.outside.length === 0, [...log.errors, ...log.outside].join(', '));
  // 카메라 전환은 ⚙ 조절 패널과 C 키로 그대로 가능
  const cam0 = (await page.evaluate(() => window.__agp.snapshot().camera.mode));
  await page.tap('#tune');
  await page.tap('#camera-panel');
  const cam1 = (await page.evaluate(() => window.__agp.snapshot().camera.mode));
  await page.tap('#tune-close');
  await page.keyboard.press('KeyC');
  const cam2 = (await page.evaluate(() => window.__agp.snapshot().camera.mode));
  check(`${tag}: 카메라 전환 — 조절 패널 버튼과 C 키`, cam1 !== cam0 && cam2 === cam0, `${cam0} → ${cam1} → ${cam2}`);
  await ctx.close();
}

// ===== 2. iPad·PC: 기존 배치 그대로 (신호 상자 가운데 y 70, 글씨 줄 y 132, 🎥 버튼 표시)
for (const [w, h, mobile] of [[1194, 834, true], [1280, 720, false]]) {
  const { ctx, d } = await layout(w, h, mobile);
  check(`${w}×${h}: 기존 배치 유지`, !d.hud.compact && d.lights.y === 70 && Math.abs(d.lights.x - (w - d.lights.w) / 2) < 0.01 && d.hud.info.y === 132
    && d.top.some((b) => b.id === 'camera') && d.top.length === 4 && d.top.every((b) => b.h >= 48), `신호 ${fmt(R(d.lights))}, 버튼 ${d.top.length}개`);
  await ctx.close();
}

// ===== 3. 매우 낮은 화면 667×280 — 공간이 부족해 일부 겹침이 남는다 (기록만, 통과/실패에 넣지 않음)
{
  const { ctx, d } = await layout(667, 280, true);
  const hits = [];
  for (const p of d.pads) if (overlap(R(d.hud.info), p)) hits.push(`작은 글씨 줄×조작 ${p.id}`);
  for (const b of d.top) if (overlap(R(d.lights), b)) hits.push(`신호 상자×버튼 ${b.id}`);
  console.log(`참고 - 667×280: ${hits.length ? `겹침 ${hits.join(', ')} (알려진 한계, 후속 작업)` : '겹침 없음'}`);
  await ctx.close();
}

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
