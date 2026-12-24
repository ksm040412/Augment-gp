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
  await page.goto(`${origin}${BASE}?race=1`);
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
for (const [w, h] of [[568, 320], [667, 280], [844, 390], [915, 412]]) {
  const tag = `${w}×${h}`;
  const { ctx, page, log, d } = await layout(w, h, true);
  if (process.env.SHOTDIR && w === 568) writeFileSync(join(process.env.SHOTDIR, '2d-568x320.png'), await page.screenshot());
  const areas = [['기록 상자', R(d.hud.box)], ['신호 상자', R(d.lights)], ['작은 글씨 줄', R(d.hud.info)],
    ...d.top.map((b) => [`버튼 ${b.id}`, b]), ...d.pads.map((b) => [`조작 ${b.id}`, b])];
  const hits = [];
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    if (areas[i][0].startsWith('조작') && areas[j][0].startsWith('조작')) continue;
    // 낮은 화면(low): 버전·FPS 한 줄이 기록 상자 안에 들어간다 — 겹침이 아니라 포함 검사로 본다
    if (d.hud.low && areas[i][0] === '기록 상자' && areas[j][0] === '작은 글씨 줄') continue;
    if (overlap(areas[i][1], areas[j][1])) hits.push(`${areas[i][0]}×${areas[j][0]}`);
  }
  if (w === 667) {
    const bx = R(d.hud.box), inf = R(d.hud.info);
    check(`${tag}: 세로가 낮아 작은 글씨 3줄 대신 버전·FPS 한 줄을 기록 상자 안에 표시`, d.hud.low && inf.l >= bx.l && inf.r <= bx.r && inf.t >= bx.t && inf.b <= bx.b, `상자 ${fmt(bx)}, 글씨 ${fmt(inf)}`);
  } else check(`${tag}: 작은 글씨 줄은 기존처럼 기록 상자 아래`, !d.hud.low && d.hud.info.y >= d.hud.box.y + d.hud.box.h);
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
  check(`${w}×${h}: 기존 배치 유지`, !d.hud.compact && !d.hud.low && d.hud.box.h === 112 && d.lights.y === 70 && Math.abs(d.lights.x - (w - d.lights.w) / 2) < 0.01 && d.hud.info.y === 132
    && d.top.some((b) => b.id === 'camera') && d.top.length === 4 && d.top.every((b) => b.h >= 48), `신호 ${fmt(R(d.lights))}, 버튼 ${d.top.length}개`);
  await ctx.close();
}

// ===== 2b. 출발 신호 중 일시정지 (Codex 3D-0 검토 P2: 신호 안내와 가운데 일시정지 안내가 겹침)
// 신호등은 그대로 두고 신호 상자 안 문구를 일시정지 안내로 바꾼다. 가운데 문구는 그리지 않는다. 다른 상자·버튼과도 겹치지 않아야 한다.
for (const [w, h, mobile] of [[568, 320, true], [667, 280, true], [844, 390, true], [915, 412, true], [1194, 834, true], [1280, 720, false]]) {
  const tag = `${w}×${h} 신호 중 일시정지`;
  const { ctx, page, log } = await layout(w, h, mobile);
  await page.waitForFunction(() => window.__agp.snapshot().race.lights.lit >= 2, null, { timeout: 8000 });
  if (mobile) await page.tap('#pause'); else await page.click('#pause');
  await wait(300);
  const d = await page.evaluate(() => {
    const s = window.__agp.snapshot();
    const box = (e) => { const q = e.getBoundingClientRect(); return { id: e.id || e.dataset.control, l: q.left, t: q.top, r: q.right, b: q.bottom, w: q.width, h: q.height }; };
    const vis = (e) => getComputedStyle(e).display !== 'none' && !e.closest('[hidden]');
    return { paused: s.paused, shown: s.race.lightsShown, lit: s.race.lights.lit, hud: s.race.hudShown,
      top: [...document.querySelectorAll('#top button')].filter(vis).map(box), pads: [...document.querySelectorAll('#pads button')].map(box) };
  });
  if (process.env.SHOTDIR && (w === 568 || w === 667)) writeFileSync(join(process.env.SHOTDIR, `2d-pause-${w}x${h}.png`), await page.screenshot());
  const areas = [['기록 상자', R(d.hud.box)], ['신호 상자', d.shown && R(d.shown.box)], ['가운데 일시정지 문구', d.hud.pauseBox && R(d.hud.pauseBox)],
    ...d.top.map((b) => [`버튼 ${b.id}`, b]), ...d.pads.map((b) => [`조작 ${b.id}`, b])];
  if (!d.hud.low) areas.push(['작은 글씨 줄', R(d.hud.info)]);
  const hits = [];
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    if (areas[i][0].startsWith('조작') && areas[j][0].startsWith('조작')) continue;
    if (overlap(areas[i][1], areas[j][1])) hits.push(`${areas[i][0]}×${areas[j][0]}`);
  }
  check(`${tag}: 신호등 유지, 신호 상자 문구가 일시정지 안내, 가운데 문구 중복 없음`, d.paused && d.shown && d.shown.label === 'paused' && d.shown.lit === d.lit && d.hud.pauseBox === null,
    `신호 ${d.shown && d.shown.label}, 불 ${d.shown && d.shown.lit}/${d.lit}, 가운데 ${d.hud.pauseBox ? '있음' : '없음'}`);
  check(`${tag}: 신호 상자·기록 상자·버튼·조작 버튼 겹침 없음`, hits.length === 0, hits.length ? hits.join(', ') : `신호 ${d.shown && fmt(R(d.shown.box))}`);
  check(`${tag}: 콘솔 오류·외부 요청 0건`, log.errors.length === 0 && log.outside.length === 0, [...log.errors, ...log.outside].join(', '));
  await ctx.close();
}

// ===== 3. ⚙ 조절 패널 손가락 스크롤 (Codex 3D-0 재검토: 작은 화면에서 패널 아래쪽 버튼에 닿지 못함)
// - scrollTop 대입이 아니라 Chromium CDP 터치 이벤트(touchStart·touchMove·touchEnd)로 실제로 밀어서 확인한다.
// - 패널을 미는 동안 차량 입력이 생기지 않는지, 닫은 뒤 직접 재개 전까지 멈춰 있는지, 재개 뒤 주행·멀티터치가 정상인지 함께 본다.
const panelBox = (page) => page.evaluate(() => {
  const e = document.getElementById('panel'), q = e.getBoundingClientRect();
  const btn = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { t: b.top, b: b.bottom, cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; };
  return { sh: e.scrollHeight, ch: e.clientHeight, st: e.scrollTop, l: q.left, t: q.top, r: q.right, b: q.bottom,
    cam: btn('camera-panel'), rec: btn('records-open'), close: btn('tune-close'),
    docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, sx: scrollX, sy: scrollY, iw: innerWidth, ih: innerHeight };
});
// 버튼이 패널 보이는 영역 안에 다 들어왔는지
const inView = (p, k) => p[k].t >= p.t - 0.5 && p[k].b <= p.b + 0.5;
for (const [w, h] of [[568, 320], [667, 280], [844, 390], [915, 412], [1194, 834]]) {
  const tag = `${w}×${h} 조절 패널`;
  const { ctx, page, log } = await layout(w, h, true);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const swipe = async (x, y0, dy, id = 1) => {
    await touch('touchStart', [{ x, y: y0, id }]);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x, y: y0 + (dy * i) / 10, id }]); await wait(16); }
    await touch('touchEnd', []);
    await wait(250);
  };
  const tapAt = async (x, y) => { await touch('touchStart', [{ x, y, id: 9 }]); await wait(40); await touch('touchEnd', []); await wait(150); };
  // 출발 신호가 끝나 차가 움직일 수 있을 때까지 기다린다 (출발 잠금 해제)
  await page.waitForFunction(() => window.__agp.snapshot().drive && !window.__agp.snapshot().drive.locked, null, { timeout: 15000 });
  await page.tap('#tune');
  await wait(200);
  // 패널을 미는 동안 매 화면마다 입력·손가락 수를 기록한다
  await page.evaluate(() => {
    const m = window.__panelMon = { maxIn: 0, frameIn: 0, maxPointers: 0, run: true };
    const loop = () => {
      const s = window.__agp.snapshot(), f = s.lastFrame;
      m.maxIn = Math.max(m.maxIn, Math.abs(s.input.steer), s.input.throttle, s.input.brake);
      m.frameIn = Math.max(m.frameIn, Math.abs(f.steer), f.throttle, f.brake);
      m.maxPointers = Math.max(m.maxPointers, s.pointers);
      if (m.run) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const p0 = await panelBox(page);
  const tick0 = await page.evaluate(() => window.__agp.snapshot().tick);
  const tall = p0.sh > p0.ch + 1;
  // 패널 가운데 아래쪽(버튼 줄 위일 수 있음)에서 위로 밀기 — 버튼에서 시작한 밀기도 스크롤이 되어야 한다
  const sx = (p0.l + p0.r) / 2, sy = Math.min(p0.b - 20, (p0.t + p0.b) / 2 + 60);
  await swipe(sx, sy, -Math.min(140, (p0.b - p0.t) * 0.6));
  const p1 = await panelBox(page);
  if (tall) check(`${tag}: 내용이 화면보다 길 때 손가락으로 밀면 스크롤됨`, p1.st > 0, `내용 ${p0.sh}px, 보이는 높이 ${p0.ch}px, 밀기 뒤 scrollTop ${Math.round(p1.st)}px`);
  else check(`${tag}: 내용이 화면 안에 다 들어감 (스크롤 불필요)`, p1.st === 0 && inView(p1, 'close'), `내용 ${p0.sh}px, 보이는 높이 ${p0.ch}px`);
  // 아래 끝까지 더 밀어 닫기 버튼까지 보이게
  for (let i = 0; i < 4 && !inView(await panelBox(page), 'close'); i++) await swipe(sx, sy, -Math.min(140, (p0.b - p0.t) * 0.6));
  let p2 = await panelBox(page);
  const mon = await page.evaluate(() => { window.__panelMon.run = false; return window.__panelMon; });
  const tick1 = await page.evaluate(() => window.__agp.snapshot().tick);
  check(`${tag}: 패널을 미는 동안 차량 입력 없음(조향·가속·제동 0, 조작 버튼 손가락 0), 경기 정지 유지`, mon.maxIn === 0 && mon.frameIn === 0 && mon.maxPointers === 0 && tick1 === tick0,
    `입력 최대 ${mon.maxIn}, 입력 프레임 최대 ${mon.frameIn}, 손가락 ${mon.maxPointers}, tick ${tick0}→${tick1}`);
  check(`${tag}: 게임 화면 자체는 스크롤되지 않음`, p2.sx === 0 && p2.sy === 0 && p2.docW <= p2.iw && p2.docH <= p2.ih, `문서 ${p2.docW}×${p2.docH}, 화면 ${p2.iw}×${p2.ih}, 이동 ${p2.sx},${p2.sy}`);
  check(`${tag}: 기록 보기·닫기 버튼까지 손가락 스크롤로 도달`, inView(p2, 'rec') && inView(p2, 'close'), `기록 ${Math.round(p2.rec.t)}–${Math.round(p2.rec.b)}, 닫기 ${Math.round(p2.close.t)}–${Math.round(p2.close.b)}, 패널 ${Math.round(p2.t)}–${Math.round(p2.b)}`);
  // 카메라 버튼: 보이면 손가락으로 눌러 전환 (안 보이면 아래로 밀어 되돌린 뒤 누름)
  for (let i = 0; i < 4 && !inView(p2, 'cam'); i++) { await swipe(sx, (p2.t + p2.b) / 2 - 40, 80); p2 = await panelBox(page); }
  const cam0 = await page.evaluate(() => window.__agp.snapshot().camera.mode);
  await tapAt(p2.cam.cx, p2.cam.cy);
  const cam1 = await page.evaluate(() => window.__agp.snapshot().camera.mode);
  check(`${tag}: 카메라 버튼에 닿아 손가락으로 눌러 전환됨`, inView(p2, 'cam') && cam1 !== cam0, `${cam0} → ${cam1}`);
  // 기록 보기 버튼을 실제로 눌러 기록 화면이 열리는지, ← 조절로 돌아오기
  for (let i = 0; i < 4 && !inView(p2, 'rec'); i++) { await swipe(sx, sy, -80); p2 = await panelBox(page); }
  await tapAt(p2.rec.cx, p2.rec.cy);
  const recOpen = await page.evaluate(() => window.__agp.snapshot().recordsOpen);
  await page.tap('#records-back');
  await wait(150);
  check(`${tag}: 기록 보기 버튼을 눌러 기록 화면이 열림`, recOpen);
  // 닫기 버튼: 손가락으로 끝까지 밀어 보이게 한 뒤 손가락으로 누름
  p2 = await panelBox(page);
  for (let i = 0; i < 5 && !inView(p2, 'close'); i++) { await swipe(sx, sy, -140); p2 = await panelBox(page); }
  await tapAt(p2.close.cx, p2.close.cy);
  await wait(300);
  const after = await page.evaluate(() => { const s = window.__agp.snapshot(); return { open: s.panelOpen, paused: s.paused, tick: s.tick, dist: s.drive.dist }; });
  await wait(400);
  const after2 = await page.evaluate(() => { const s = window.__agp.snapshot(); return { paused: s.paused, tick: s.tick }; });
  check(`${tag}: 닫기 버튼으로 닫히고, 직접 재개 전까지 정지 유지`, !after.open && after.paused && after2.paused && after2.tick === after.tick, `열림 ${after.open}, 정지 ${after.paused}, tick ${after.tick}→${after2.tick}`);
  // 재개 뒤 주행: 가속 버튼을 손가락으로 누르고 있으면 차가 앞으로 간다
  await page.tap('#pause');
  await wait(200);
  const pad = (c) => page.evaluate((c) => { const q = document.querySelector(`#pads [data-control="${c}"]`).getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }, c);
  const thr = await pad('throttle'), left = await pad('left');
  const d0 = await page.evaluate(() => window.__agp.snapshot().drive.dist);
  await touch('touchStart', [{ x: thr.x, y: thr.y, id: 1 }]);
  await wait(800);
  // 두 손가락(가속 + 왼쪽)을 함께 누른 뒤 떼기
  await touch('touchStart', [{ x: thr.x, y: thr.y, id: 1 }, { x: left.x, y: left.y, id: 2 }]);
  await wait(300);
  const both = await page.evaluate(() => { const s = window.__agp.snapshot(); return { paused: s.paused, thr: s.input.throttle, steer: s.input.steer, pointers: s.pointers, dist: s.drive.dist }; });
  await touch('touchEnd', []);
  await wait(250);
  const rel = await page.evaluate(() => { const s = window.__agp.snapshot(); return { thr: s.input.throttle, brake: s.input.brake, steer: s.input.steer, pointers: s.pointers }; });
  check(`${tag}: 재개 뒤 가속 버튼으로 정상 주행`, !both.paused && both.dist > d0 + 1, `거리 ${d0.toFixed(1)} → ${both.dist.toFixed(1)} m`);
  check(`${tag}: 두 손가락(가속+왼쪽) 입력 후 모두 떼면 입력이 남지 않음`, both.thr === 1 && both.steer < 0 && both.pointers === 2 && rel.thr === 0 && rel.brake === 0 && rel.steer === 0 && rel.pointers === 0,
    `누름 가속 ${both.thr} 조향 ${both.steer} 손가락 ${both.pointers} → 뗌 가속 ${rel.thr} 제동 ${rel.brake} 조향 ${rel.steer} 손가락 ${rel.pointers}`);
  check(`${tag}: 콘솔 오류·외부 요청 0건`, log.errors.length === 0 && log.outside.length === 0, [...log.errors, ...log.outside].join(', '));
  await ctx.close();
}

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
