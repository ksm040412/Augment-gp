// 3D-1 하버 링 첫 작업(?view=3d): 코스 3D 형상 브라우저 검사 (Chromium).
// - 이 환경의 WebGL은 SwiftShader(소프트웨어)다. FPS는 실기기 성능이 아니다. iPad Safari·사지방 PC 검사를 대신하지 않는다.
// - 형상 자체(좌표·폭·삼각형 방향·경계)는 tests/stage3d-1.test.mjs 가 화면 없이 검사한다. 여기서는 실제로 그려진 화면을 본다.
// 실행: node tests/harbor3d.check.mjs   (SHOTDIR=폴더 를 주면 전체·직선·코너 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { PALETTE } from '../js/render/3d/harbor-palette.js';
import { curbPlan, roadProfile, offsetPoint, MARKINGS, WALL, finishLine, BOARD } from '../js/render/3d/track-geometry.js';
import { brakeBoardPoints } from '../js/render/track-view.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const TRACK_DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(TRACK_DEF);
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const URL3D = `${origin}${BASE}?view=3d`;
const browser = await chromium.launch();

async function open(ctxOpts, url, { route } = {}) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  if (route) await page.route(route.match, route.handler);
  const log = { requests: [], outside: [], failed: [], errors: [] };
  page.on('request', (r) => { log.requests.push(r.url()); if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(url);
  return { ctx, page, log };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const s = await snap(page);
    if (s && fn(s)) return s;
    if (Date.now() > end) return s;
    await wait(50);
  }
}

// 픽셀 색 분류 (임시 색 + 조명). 도로 #42464D 회색, 잔디 #529B52 초록, 바다 #2B5F7A, 하늘 #87CEEB, 벽 #C6D0D9 밝은 회색
// 위를 보는 면은 조명 뒤에도 팔레트 색 그대로 그려진다(아래 '조명' 검사). 가장 가까운 팔레트 색으로 분류한다.
// 벽 옆면만 조명 때문에 어두워진다 → 벽 색 × 옆면 밝기(측정값 110,121,113 근처)도 'wall' 로 본다.
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const REF = [['asphalt', PALETTE.asphalt], ['grass', PALETTE.grass], ['sea', PALETTE.sea], ['sky', PALETTE.sky], ['curbRed', PALETTE.curbRed], ['curbWhite', PALETTE.curbWhite],
  ['line', PALETTE.line], ['wall', PALETTE.wall], ['finish', PALETTE.finish], ['finishBlack', PALETTE.finishBlack]].map(([k, h]) => [k, hex(h)]).concat([['wall', [110, 121, 113]]]);
function kind(r, g, b) {
  let best = 'other', bd = 30; // 이 거리(RGB) 안에서만 분류 (제안). 경계의 섞인 색은 'other'
  for (const [k, c] of REF) { const d = Math.hypot(r - c[0], g - c[1], b - c[2]); if (d < bd) { bd = d; best = k; } }
  return best === 'finish' ? 'line' : best;
}
async function pixels(page) {
  const png = decodePng(await page.screenshot());
  return { png, at: (u, v) => { const x = Math.min(png.width - 1, Math.max(0, Math.round(u * png.width))), y = Math.min(png.height - 1, Math.max(0, Math.round(v * png.height))), i = (y * png.width + x) * 4; return kind(png.data[i], png.data[i + 1], png.data[i + 2]); } };
}
function shares(png) {
  const c = {};
  const n = png.width * png.height;
  for (let i = 0; i < n; i += 7) { const k = kind(png.data[i * 4], png.data[i * 4 + 1], png.data[i * 4 + 2]); c[k] = (c[k] || 0) + 1; }
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +((700 * v) / n).toFixed(1)]));
}
// 평면 점 → 화면 비율 위치 (게임의 지금 카메라)
const proj = (page, pts) => page.evaluate((pts) => pts.map(([x, y]) => window.__agp3d.project(x, y)), pts);
// 진단 정보창이 가린 곳은 빼고 본다
const infoRect = (page) => page.evaluate(() => { const e = document.getElementById('view3d-info-body'); if (e.hidden) return null; const q = e.getBoundingClientRect(); return { l: q.left / innerWidth, t: q.top / innerHeight, r: q.right / innerWidth, b: q.bottom / innerHeight }; });
const covered = (p, r) => r && p.u >= r.l - 0.01 && p.u <= r.r + 0.01 && p.v >= r.t - 0.01 && p.v <= r.b + 0.01;
const barCovered = (p) => p.v < 0.09; // 위쪽 버튼 줄

// ===== 1. PC 1280×720: 기본 = 하버 링 전체
{
  const { ctx, page, log } = await open({ viewport: { width: 1280, height: 720 } }, URL3D);
  const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 20);
  check('?view=3d 진입: 하버 링 시험(3D-1 코스 + 3D-2 차량·T-Cam) 실행 중', s?.status === 'running' && s.scene === 'harbor' && s.label.includes('하버 링') && s.version === VERSION, `${s?.status} ${s?.label}`);
  check('Three.js r187 로컬 모듈 + 코스 파일(data/tracks.json) 사용', s?.revision === '187' && log.requests.some((u) => new URL(u).pathname === `${BASE}data/tracks.json`)
    && log.requests.some((u) => new URL(u).pathname === `${BASE}js/render/3d/harbor-scene.js`) && log.requests.some((u) => new URL(u).pathname === `${BASE}js/render/3d/track-geometry.js`));
  check('코스 자료 그대로: 하버 링 2302m, 중심선 점 1151개', s?.track.name === '하버 링' && Math.abs(s.track.length - track.length) < 1e-6 && s.track.count === track.count, `${s?.track.length.toFixed(1)}m`);
  const g = s.geometry;
  // 3D-1 첫 작업: 정점 20722 · 삼각형 20720 · 호출 5회 → 두 번째 작업(경계선·연석): 정점 26116 · 삼각형 25716 · 호출 6회
  // → 연석 배치 개선(코너마다 진입·정점·탈출 12구간): 정점 26638 · 삼각형 25968 · 호출 6회 (연석만 늘어남)
  // → 결승선 체크무늬(24×5칸, 경계선+연석과 한 덩어리): 코스 정점 27114 · 삼각형 26206, 결승선 따로 그리던 1회가 줄어듦
  check('코스 형상 크기: 정점 27114 · 삼각형 26206 (아스팔트 2302, 경계선 4604, 연석 644, 잔디 4604, 벽 13812, 결승선 체크무늬 240)', g.vertices === 27114 && g.triangles === 26206
    && g.layers.asphalt.triangles === 2302 && g.layers.lines.triangles === 4604 && g.layers.curbs.triangles === 644 && g.layers.wall.triangles === 13812 && g.layers.finish.triangles === 240, JSON.stringify(g.layers));
  check('그리기 호출 6회 (아스팔트·경계선+연석+결승선·잔디·벽+거리판 몸통·바다·거리판 숫자 면)', s.calls === 6, `호출 ${s.calls}, 화면 삼각형 ${s.triangles}`);
  check('카메라 기본 = 전체, 진단 정보에 코스·카메라 표시', s.view === 'overview' && (await page.textContent('#view3d-info-body')).includes('카메라: 전체 (임시)') && (await page.textContent('#view3d-cam')).includes('전체'));

  // 전체 화면: 코스 전체가 화면 안 + 2D 지도와 같은 방향(x 오른쪽, y 아래) — 좌우·상하 반전 없음
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (let i = 0; i < track.count; i++) { b.minX = Math.min(b.minX, track.xs[i]); b.maxX = Math.max(b.maxX, track.xs[i]); b.minY = Math.min(b.minY, track.ys[i]); b.maxY = Math.max(b.maxY, track.ys[i]); }
  const edge = await proj(page, [[b.minX, (b.minY + b.maxY) / 2], [b.maxX, (b.minY + b.maxY) / 2], [(b.minX + b.maxX) / 2, b.minY], [(b.minX + b.maxX) / 2, b.maxY]]);
  check('전체: 2D 지도와 같은 방향 (x가 클수록 오른쪽, y가 클수록 아래)', edge[1].u > edge[0].u && edge[3].v > edge[2].v, edge.map((p) => `${p.u.toFixed(2)},${p.v.toFixed(2)}`).join(' / '));
  const all = await proj(page, Array.from({ length: track.count }, (_, i) => [track.xs[i], track.ys[i]]));
  check('전체: 코스 중심선 1151점 모두 화면 안', all.every((p) => p.inFront && p.u > 0 && p.u < 1 && p.v > 0 && p.v < 1));
  // 진단 정보를 접고 중심선 위 픽셀이 모두 도로색인지 본다 (노면 끊김·빈틈 확인)
  await page.click('#view3d-info-toggle');
  await wait(300);
  const px = await pixels(page);
  const samples = Array.from({ length: 230 }, (_, k) => Math.floor((k * track.count) / 230)); // 약 10m 간격
  const pts = await proj(page, samples.map((i) => [track.xs[i], track.ys[i]]));
  const bad = [];
  // s = 0~3m 는 흰 결승선이라 뺀다
  pts.forEach((p, k) => { if (track.cum[samples[k]] >= 4 && !barCovered(p) && px.at(p.u, p.v) !== 'asphalt') bad.push(`s=${track.cum[samples[k]].toFixed(0)}m ${px.at(p.u, p.v)}`); });
  check('전체: 중심선 위(약 10m 간격 230곳, 결승선 제외)가 모두 도로색 — 노면 끊김 없음', bad.length === 0, bad.length ? bad.slice(0, 6).join(', ') : `${pts.filter((p) => !barCovered(p)).length}곳`);
  // 벽 바깥 4m 지점은 바다(코스 밖), 도로 끝 바깥 4m(잔디 가운데쯤)는 잔디
  const offs = (o) => samples.filter((_, k) => k % 3 === 0).map((i) => [track.xs[i] - track.ty[i] * o(i), track.ys[i] + track.tx[i] * o(i)]);
  const grassPts = [...await proj(page, offs((i) => track.hw[i] + 5)), ...await proj(page, offs((i) => -track.hw[i] - 5))];
  const seaPts = [...await proj(page, offs((i) => track.hw[i] + track.grass + 6)), ...await proj(page, offs((i) => -track.hw[i] - track.grass - 6))];
  const gBad = grassPts.filter((p) => !barCovered(p) && px.at(p.u, p.v) !== 'grass').length, sBad = seaPts.filter((p) => !barCovered(p) && px.at(p.u, p.v) !== 'sea').length;
  check('전체: 도로 양옆 5m는 잔디, 벽 바깥 6m는 바다 (경계 위치가 코스 자료와 맞음)', gBad <= 2 && sBad <= 2, `잔디 아닌 곳 ${gBad}/${grassPts.length}, 바다 아닌 곳 ${sBad}/${seaPts.length} (화면 1px ≈ 1m라 경계 걸침 2곳까지 허용, 제안)`);
  if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, '3d-1-overview.png'), await page.screenshot());

  // 카메라 버튼: 전체 → 직선 → 왼쪽 코너 → 오른쪽 코너 → 순회 → T-Cam(3D-2) → 콕핏(3D-3a) → 전체
  const order = [];
  for (let k = 0; k < 7; k++) {
    await page.click('#view3d-cam');
    await wait(400);
    const v = await snap(page);
    order.push(v.view);
    if (v.view === 'tour' || v.view === 'tcam' || v.view === 'cockpit' || v.view === 'overview') continue; // T-Cam 화면은 tests/tcam3d.check.mjs, 콕핏은 tests/cockpit3d.check.mjs
    // 확인 지점 앞쪽 중심선 위가 도로색, 하늘·잔디·벽이 보인다
    const spot = v.spots[v.view];
    const ahead = await proj(page, [5, 10, 15, 20, 25].map((d) => { const p = poseAt(track, spot.s + d); return [p.x, p.y]; }));
    const pk = await pixels(page);
    const sh = shares(pk.png);
    const onRoad = ahead.filter((p) => p.inFront && p.v > 0.1 && p.v < 1 && p.u > 0 && p.u < 1).map((p) => pk.at(p.u, p.v));
    check(`${v.view} 카메라: 앞쪽 중심선 위가 도로, 하늘·잔디·벽·도로가 보임`, onRoad.length >= 3 && onRoad.every((k2) => k2 === 'asphalt') && sh.sky > 3 && sh.grass > 3 && sh.asphalt > 5 && (sh.wall || 0) > 0.3 && (sh.other || 0) < 5,
      `중심선 ${onRoad.join(',')}, 하늘 ${sh.sky}% 잔디 ${sh.grass}% 도로 ${sh.asphalt}% 벽 ${sh.wall || 0}% 분류 안 됨 ${sh.other || 0}%`);
    if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, `3d-1-${v.view}.png`), await page.screenshot());
  }
  check('카메라 버튼 순서: 직선 → 왼쪽 코너 → 오른쪽 코너 → 순회 → T-Cam → 콕핏 → 전체', order.join(',') === 'straight,left,right,tour,tcam,cockpit,overview', order.join(','));
  const goView = async (v) => { for (let k = 0; k < 8 && (await snap(page)).view !== v; k++) { await page.click('#view3d-cam'); await wait(200); } await wait(250); };
  const plan = curbPlan(track);
  // 결승선 체크무늬: 평면 점 (x, y)가 어느 칸 위인지 (칸 밖이면 null). 형상과 같은 계산(finishLine)을 쓴다
  const FIN = finishLine(track);
  const finishCellAt = (x, y) => {
    const dx = x - track.xs[0], dy = y - track.ys[0], along = dx * track.tx[0] + dy * track.ty[0], lat = -dx * track.ty[0] + dy * track.tx[0];
    if (along < 0 || along > FIN.rows * FIN.cellDepth || Math.abs(lat) > FIN.halfWidth) return null;
    const r = Math.min(FIN.rows - 1, Math.floor(along / FIN.cellDepth)), c = Math.min(FIN.cols - 1, Math.floor((lat + FIN.halfWidth) / FIN.cellWidth));
    return FIN.cells[r * FIN.cols + c];
  };
  const near = (pk, p, want) => { for (const [du, dv] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (pk.at(p.u + du / pk.png.width, p.v + dv / pk.png.height) === want) return true; return false; };
  const inView = (p) => p.inFront && p.u > 0.02 && p.u < 0.98 && p.v > 0.12 && p.v < 0.98;

  // 조명: 위를 보는 면이 팔레트 색 그대로(채널마다 ±8 안, 제안) — 지나치게 어둡거나 밝지 않음
  {
    await goView('right');
    const sp = (await snap(page)).spots.right;
    const pk = await pixels(page);
    const rgbAt = (p) => { const x = Math.round(p.u * pk.png.width), y = Math.round(p.v * pk.png.height), i = (y * pk.png.width + x) * 4; return [pk.png.data[i], pk.png.data[i + 1], pk.png.data[i + 2]]; };
    const pose = poseAt(track, sp.s + 8);
    const [road, grassP] = await proj(page, [[pose.x, pose.y], (() => { const q = offsetPoint(track, pose.index, -(track.hw[pose.index] + 5)); return [q.x, q.y]; })()]);
    const got = { asphalt: rgbAt(road), grass: rgbAt(grassP), sky: rgbAt({ u: 0.5, v: 0.15 }) };
    const bad = Object.entries(got).filter(([k, c]) => c.some((v, n) => Math.abs(v - hex(PALETTE[k])[n]) > 8));
    check('조명: 위를 보는 면(도로·잔디)과 하늘이 팔레트 색 그대로 (±8, 너무 어둡거나 밝지 않음)', bad.length === 0, Object.entries(got).map(([k, c]) => `${k} ${c.join(',')} (팔레트 ${hex(PALETTE[k]).join(',')})`).join(' / '));
  }
  // 경계선: 직선 카메라에서 도로 양쪽 끝 안쪽 0.09m(경계선 가운데)가 경계선 색
  {
    await goView('straight');
    const sp = (await snap(page)).spots.straight;
    const pts = [];
    for (const d of [6, 10, 14, 18]) { const pose = poseAt(track, sp.s + d), i = pose.index; for (const side of [-1, 1]) { const q = offsetPoint(track, i, side * (track.hw[i] - MARKINGS.lineWidth / 2)); pts.push([q.x, q.y, side]); } }
    const pp = await proj(page, pts.map(([x, y]) => [x, y]));
    const pk = await pixels(page);
    const res = pp.map((p, k) => ({ side: pts[k][2], ok: inView(p) && near(pk, p, 'line') }));
    check('경계선: 직선에서 도로 왼쪽·오른쪽 끝 모두 경계선 색', res.filter((r) => r.side < 0).every((r) => r.ok) && res.filter((r) => r.side > 0).every((r) => r.ok), res.map((r) => `${r.side < 0 ? '왼' : '오'}${r.ok ? '○' : '×'}`).join(' '));
  }
  // 연석: 화면에 보이는 연석 칸 가운데 색이 계획(쪽·빨강·흰색 교대)과 같고, 계획에 연석이 없는 쪽에는 연석 색이 없다.
  // 3D-1 연석 배치 개선(2026-12-14): 코너마다 진입(바깥)·정점(안쪽)·탈출(바깥). 이전의 '반대쪽(바깥)에는 연석 없음'은
  // '계획상 그 자리에 연석이 없는 쪽에는 연석 색 없음'으로 바꿨다 (바깥 연석이 생겼으므로). 판정 방법은 그대로다.
  const allStripes = [];
  for (const run of plan.runs) for (let q = 1; q < run.length - 2; q++) {
    const side = run.side, i = (run.from + q) % track.count, j = (i + 1) % track.count, pr = roadProfile(track, plan, i);
    const o = side === 'right' ? (pr.curbR + pr.lineR) / 2 : (pr.curbL + pr.lineL) / 2;
    const a = offsetPoint(track, i, o), b2 = offsetPoint(track, j, o);
    const o1 = side === 'right' ? pr.curbR : pr.curbL, o2 = side === 'right' ? pr.lineR : pr.lineL; // 연석 칸의 안·바깥 끝 (폭 확인용)
    const w1 = offsetPoint(track, i, o1), w2 = offsetPoint(track, i, o2);
    const opp = side === 'right' ? plan.left : plan.right; // 같은 자리 반대쪽에 계획된 연석이 없을 때만 '없음'을 판정
    const oa = offsetPoint(track, i, -o), ob = offsetPoint(track, j, -o);
    allStripes.push({ side, roles: run.parts.map((p) => `${p.corner}-${p.role}`), red: q % 2 === 0, oppFree: opp[i] === 0 && opp[j] === 0,
      x: (a.x + b2.x) / 2, y: (a.y + b2.y) / 2, ox: (oa.x + ob.x) / 2, oy: (oa.y + ob.y) / 2, ax: a.x, ay: a.y, bx: b2.x, by: b2.y, w1x: w1.x, w1y: w1.y, w2x: w2.x, w2y: w2.y });
  }
  async function judgeCurbs() {
    const pk = await pixels(page);
    const stripes = allStripes;
    const pp = await proj(page, stripes.map((t) => [t.x, t.y]));
    // 멀거나 비스듬히 보여 몇 px 밖에 안 되는 칸은 경계 색이 섞이므로, 화면에서 길이 8px·두께 4px 이상인 칸만 판정한다 (제안)
    const ends = await proj(page, stripes.flatMap((t) => [[t.ax, t.ay], [t.bx, t.by], [t.w1x, t.w1y], [t.w2x, t.w2y]]));
    const px2 = (a, b) => Math.hypot((a.u - b.u) * pk.png.width, (a.v - b.v) * pk.png.height);
    // 폭은 칸 길이 방향에 수직인 두께로 잰다 (비스듬히 보이면 가로로 길어도 세로 1~2px일 수 있다)
    const thick = (k) => {
      const [a1, a2, b1, b2] = ends.slice(4 * k, 4 * k + 4).map((q) => [q.u * pk.png.width, q.v * pk.png.height]);
      const lx = a2[0] - a1[0], ly = a2[1] - a1[1], wx = b2[0] - b1[0], wy = b2[1] - b1[1];
      return Math.abs(lx * wy - ly * wx) / Math.max(Math.hypot(lx, ly), 1e-9);
    };
    const big = (k) => ends[4 * k].inFront && ends[4 * k + 1].inFront && px2(ends[4 * k], ends[4 * k + 1]) >= 8 && thick(k) >= 4;
    // 벽에 가린 칸은 판정하지 않는다: 카메라→칸 시선이 평면에서 안전벽 안쪽 면을 지날 때 그 높이가 벽 높이보다 낮으면 가림
    const cam3 = (await snap(page)).camera;
    const hidden = (t) => {
      for (const sd of [-1, 1]) for (let i = 0; i < track.count; i++) {
        const j = (i + 1) % track.count;
        const p1 = offsetPoint(track, i, sd * (track.hw[i] + track.grass)), p2 = offsetPoint(track, j, sd * (track.hw[j] + track.grass));
        const dx = t.x - cam3.x, dy = t.y - cam3.y, ex = p2.x - p1.x, ey = p2.y - p1.y, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const r = ((p1.x - cam3.x) * ey - (p1.y - cam3.y) * ex) / den, w = ((p1.x - cam3.x) * dy - (p1.y - cam3.y) * dx) / den;
        if (r > 0 && r < 0.999 && w >= 0 && w <= 1 && cam3.height * (1 - r) < WALL.height) return true;
      }
      return false;
    };
    const all = pp.map((p, k) => ({ p, t: stripes[k], k })).filter(({ p, k }) => inView(p) && big(k));
    const seen = all.filter(({ t }) => !hidden(t));
    const wrong = seen.filter(({ p, t }) => !near(pk, p, t.red ? 'curbRed' : 'curbWhite'));
    const oppP = await proj(page, stripes.map((t) => [t.ox, t.oy]));
    const opp = oppP.filter((p, k) => stripes[k].oppFree && inView(p) && big(k) && p.v > 0.45 && ['curbRed', 'curbWhite'].includes(pk.at(p.u, p.v)));
    const roles = {};
    for (const { t } of seen) for (const r of t.roles) roles[r] = (roles[r] || 0) + 1;
    const detail = `보이는 칸 ${seen.length} (벽에 가려 뺀 칸 ${all.length - seen.length}), 틀린 칸 ${wrong.length}, 연석 없는 쪽 연석 색 ${opp.length}곳, 용도별 ${JSON.stringify(roles)}`
      + (wrong.length ? ` — ${wrong.slice(0, 8).map(({ p, t, k }) => `#${k}${t.side[0]}${t.red ? 'R' : 'W'}→${pk.at(p.u, p.v)}@${p.u.toFixed(2)},${p.v.toFixed(2)}`).join(' ')}` : '');
    return { ok: wrong.length === 0 && opp.length === 0, seen: seen.length, roles, detail, sh: shares(pk.png) };
  }
  // (1) 기존 확인용 지점 카메라: 오른쪽 코너·왼쪽 코너
  for (const [cam, side] of [['right', 'right'], ['left', 'left']]) {
    await goView(cam);
    if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, `3d-1-curb-${cam}.png`), await page.screenshot());
    const r = await judgeCurbs();
    check(`${cam === 'right' ? '오른쪽' : '왼쪽'} 코너 카메라: 보이는 연석 칸이 계획(쪽·적백 교대)과 같고, 연석 없는 쪽에 연석 색 없음`, r.ok && r.seen >= 6, r.detail);
    check(`${cam === 'right' ? '오른쪽' : '왼쪽'} 코너 카메라: 연석 빨강·흰색이 모두 화면에 보임`, (r.sh.curbRed || 0) >= 0.1 && (r.sh.curbWhite || 0) >= 0.1, `빨강 ${r.sh.curbRed || 0}% 흰색 ${r.sh.curbWhite || 0}%`);
  }
  // (2) 코너별 진입·정점·탈출 장면: 순회 카메라를 진행 거리에 세워(holdTour) 그 장면의 용도 연석이 실제로 보이는지
  {
    await goView('tour');
    const wasOpen = (await snap(page)).infoOpen;
    if (wasOpen) await page.click('#view3d-info-toggle');
    const at = (c, role) => { const r = plan.runs.find((x) => x.parts.some((p) => p.corner === c && p.role === role)); return r; };
    const scenes = [];
    for (const c of plan.corners) {
      const e = at(c.id, 'entry'), a = at(c.id, 'apex'), x = at(c.id, 'exit');
      // 카메라는 진행 거리 s 에서 뒤 16m·앞 30m 를 본다 → 연석 시작 6m 앞에 세우면 연석이 화면 아래쪽부터 보인다
      scenes.push([c.id, 'entry', e.s - 6, e.side], [c.id, 'apex', a.s - 6, a.side], [c.id, 'exit', x.s - 6, x.side]);
    }
    const shot = { 'T1-entry': '3d-1-curb-hairpin-entry.png', 'T1-apex': '3d-1-curb-hairpin-apex.png', 'T1-exit': '3d-1-curb-hairpin-exit.png', 'T2-apex': '3d-1-curb-left-corner.png' };
    for (const [cid, role, s0, side] of scenes) {
      const s = ((s0 % track.length) + track.length) % track.length;
      await page.evaluate((s) => window.__agp3d.holdTour(s), s);
      await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s) < 1e-6, 5000);
      const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + 2, 5000);
      const r = await judgeCurbs();
      const c = plan.corners.find((k) => k.id === cid);
      const name = `${cid}(${c.dir === 'right' ? '오른쪽' : '왼쪽'}${c.turnDeg > 150 ? ' 헤어핀급' : ''}) ${{ entry: '진입', apex: '정점', exit: '탈출' }[role]}`;
      check(`${name} 장면(${Math.round(s)}m): ${side === 'right' ? '오른쪽' : '왼쪽'} ${role === 'apex' ? '안쪽' : '바깥'} 연석이 3칸 이상 보이고 모든 칸 색이 계획과 같음`, r.ok && (r.roles[`${cid}-${role}`] || 0) >= 3, r.detail);
      if (process.env.SHOTDIR && shot[`${cid}-${role}`]) writeFileSync(join(process.env.SHOTDIR, shot[`${cid}-${role}`]), await page.screenshot());
    }
    await page.evaluate(() => window.__agp3d.holdTour(null));
    if (wasOpen) await page.click('#view3d-info-toggle');
  }
  // 직선 카메라 화면에는 연석이 없다 (직선 전체에 반복하지 않음)
  {
    await goView('straight');
    const sh = shares((await pixels(page)).png);
    check('직선 화면: 연석 색 없음', (sh.curbRed || 0) < 0.05, `빨강 ${sh.curbRed || 0}%`);
  }
  // ── 순회 카메라 검사는 목적별로 나눈다 (Codex P2, 2026-12-14) ──
  //  A. 고정 거리 노면 형상: 순회 카메라를 진행 거리 s 에 세워(holdTour) 같은 장면을 반복 재현해 노면 색을 본다 (실시간 속도와 무관)
  //  B. 카메라 연속성 수치: tests/stage3d-1-camera.test.mjs (Node, 화면 없이 1,151개 구간 경계·화면 투영 2차 차분)
  //  C. 실제 렌더링: 자동 순회가 실시간으로 움직이는 동안 표본을 충분히 모은다 (화면 캡처 지연은 따로 세고, 표본 부족은 실패)
  const holdTour = (s) => page.evaluate((s) => window.__agp3d.holdTour(s), s);
  const nextFrames = async (n = 2) => { const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + n, 5000); };
  // A. 고정 거리: 직선·좌우 코너 지점, 연석 구간의 시작·가운데·끝, 1번 헤어핀 최대 튐 지점(948m), 결승선 앞·위·뒤
  {
    await goView('tour');
    const spots = (await snap(page)).spots;
    const list = [['직선', spots.straight.s], ['왼쪽 코너', spots.left.s], ['오른쪽 코너', spots.right.s], ['헤어핀 948m', 948.17]];
    for (const r of plan.runs) {
      const s0 = track.cum[r.from], len = r.length * (track.length / track.count);
      list.push([`${r.side === 'right' ? '오른쪽' : '왼쪽'} 연석 시작`, s0 - 8], [`${r.side === 'right' ? '오른쪽' : '왼쪽'} 연석 가운데`, s0 + len / 2 - 8], [`${r.side === 'right' ? '오른쪽' : '왼쪽'} 연석 끝`, s0 + len - 14]);
    }
    list.push(['결승선 앞', track.length - 12], ['결승선', 0], ['결승선 뒤', 12]);
    const wasOpen = (await snap(page)).infoOpen;
    if (wasOpen) await page.click('#view3d-info-toggle'); // 진단창이 표본을 가리지 않게 잠시 접는다
    const bad = [];
    let judged = 0;
    for (const [name, s0] of list) {
      const s = ((s0 % track.length) + track.length) % track.length;
      await holdTour(s);
      // 진단 숫자(snapshot)는 일정 간격으로만 새로 고쳐지므로, 세운 위치가 반영될 때까지 기다린 뒤 몇 장 더 그린다
      const st = await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s) < 1e-6, 5000);
      await nextFrames();
      if (!st.tourHold || Math.abs(st.tourS - s) > 1e-6) { bad.push(`${name}: 카메라가 ${s.toFixed(1)}m 에 서지 않음`); continue; }
      // 카메라 앞 6m·12m 단면: 도로 가운데·도로(연석 안쪽) 좌우·경계선 좌우·잔디 좌우, 연석이 있는 쪽은 연석 칸 색
      const pts = [];
      for (const d of [6, 12]) {
        const i = poseAt(track, s + d).index, pr = roadProfile(track, plan, i), k = (i + 1) % track.count;
        const mid = (o) => { const a = offsetPoint(track, i, o), b = offsetPoint(track, k, o); return [(a.x + b.x) / 2, (a.y + b.y) / 2]; };
        // 결승선 띠(s = 0 ~ 3m, 흰색, 분류는 'line') 위의 도로 표본은 결승선 색을 기대한다
        // 결승선 체크무늬(s = 0~3m) 위의 도로 표본은 그 칸의 색(검정 또는 흰색, 흰색은 분류상 'line')을 기대한다
        const road = (o) => { const [x, y] = mid(o); const c = finishCellAt(x, y); return [[x, y], c ? (c.dark ? 'finishBlack' : 'line') : 'asphalt']; };
        const [p0, w0] = road(0), [p1, w1] = road(pr.curbL + 1.5), [p2, w2] = road(pr.curbR - 1.5);
        pts.push([p0, w0, '도로 가운데'], [p1, w1, '도로 왼쪽'], [p2, w2, '도로 오른쪽'],
          [mid(-track.hw[i] + MARKINGS.lineWidth / 2), 'line', '왼쪽 경계선'], [mid(track.hw[i] - MARKINGS.lineWidth / 2), 'line', '오른쪽 경계선'],
          [mid(-track.hw[i] - track.grass / 2), 'grass', '왼쪽 잔디'], [mid(track.hw[i] + track.grass / 2), 'grass', '오른쪽 잔디']);
        for (const r of plan.runs) {
          const q = (i - r.from + track.count) % track.count;
          if (q < 1 || q >= r.length - 2) continue; // 양 끝 좁아지는 칸은 빼고 폭이 다 찬 칸만
          const o = r.side === 'right' ? (pr.curbR + pr.lineR) / 2 : (pr.curbL + pr.lineL) / 2;
          pts.push([mid(o), q % 2 === 0 ? 'curbRed' : 'curbWhite', `${r.side === 'right' ? '오른쪽' : '왼쪽'} 연석`]);
        }
      }
      const pp = await proj(page, pts.map(([p]) => p));
      const pk = await pixels(page);
      pp.forEach((p, k) => {
        const [, want, what] = pts[k];
        judged++;
        // 화면 밖 표본은 통과로 세지 않고 실패로 남긴다 (유효 표본 부족을 정상으로 처리하지 않음)
        if (!inView(p)) bad.push(`${name} ${what}: 화면 밖`);
        else if (!near(pk, p, want)) bad.push(`${name} ${what}: ${pk.at(p.u, p.v)} (기대 ${want})`);
      });
      if (process.env.SHOTDIR && name === '헤어핀 948m') writeFileSync(join(process.env.SHOTDIR, '3d-1-tour-hairpin.png'), await page.screenshot());
    }
    await holdTour(null);
    if (wasOpen) await page.click('#view3d-info-toggle');
    check(`A. 고정 거리 노면: ${list.length}개 지점(직선·좌우 코너·연석 시작/가운데/끝·헤어핀·결승선)에서 도로·경계선·잔디·연석 색 정상`, bad.length === 0 && judged >= list.length * 14,
      `표본 ${judged}개, 틀림 ${bad.length}개${bad.length ? ' — ' + bad.slice(0, 6).join(' / ') : ''}`);
    const back = await waitFor(page, (x) => x.tourHold === false, 5000);
    check('A. 고정 거리 검사 뒤 순회가 다시 움직임 (검사용 정지 해제)', back.tourHold === false);
  }
  // 결승선 체크무늬: 순회 카메라를 결승선 앞뒤 여러 지점에 세워, 화면에 충분히 크게 보이는 칸(가로·세로 6px 이상, 제안)의
  // 가운데 색이 계획(검정·흰색 교대)과 같은지. 같은 지점을 두 번 그려 픽셀이 같은지(깜빡임 없음)도 본다.
  {
    await goView('tour');
    const wasOpen = (await snap(page)).infoOpen;
    if (wasOpen) await page.click('#view3d-info-toggle');
    const res = [];
    let judgedAll = 0, flick = 0;
    for (const s0 of [-24, -18, -12, -8, -4, 2]) {
      const s = ((s0 % track.length) + track.length) % track.length;
      await page.evaluate((s) => window.__agp3d.holdTour(s), s);
      await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s) < 1e-6, 5000);
      const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + 2, 5000);
      const pk = await pixels(page);
      // 칸 가운데와 칸 네 변 가운데(크기 확인용)
      const pts = FIN.cells.flatMap((c) => {
        const ax = track.tx[0], ay = track.ty[0], nx = -track.ty[0], ny = track.tx[0];
        const hw2 = FIN.cellWidth / 2, hd = FIN.cellDepth / 2;
        return [[c.x, c.y], [c.x - nx * hw2, c.y - ny * hw2], [c.x + nx * hw2, c.y + ny * hw2], [c.x - ax * hd, c.y - ay * hd], [c.x + ax * hd, c.y + ay * hd]];
      });
      const pp = await proj(page, pts);
      const px = (a, b) => Math.hypot((a.u - b.u) * pk.png.width, (a.v - b.v) * pk.png.height);
      let judged = 0;
      const wrong = [];
      FIN.cells.forEach((c, k) => {
        const [m, l, r, f, b] = pp.slice(5 * k, 5 * k + 5);
        if (![m, l, r, f, b].every((q) => q.inFront) || !inView(m) || px(l, r) < 6 || px(f, b) < 6) return;
        judged++;
        const got = pk.at(m.u, m.v), want = c.dark ? 'finishBlack' : 'line';
        if (got !== want) wrong.push(`${c.row},${c.col}:${got}`);
      });
      // 같은 지점을 다시 그려 결승선 칸 픽셀이 같은지 (겹친 면이 있으면 프레임마다 바뀐다)
      const f1 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f1 + 2, 5000);
      const pk2 = await pixels(page);
      FIN.cells.forEach((c, k) => { const m = pp[5 * k]; if (m.inFront && inView(m) && pk.at(m.u, m.v) !== pk2.at(m.u, m.v)) flick++; });
      judgedAll += judged;
      res.push(`${Math.round(s0)}m:${judged}칸${wrong.length ? `·틀림 ${wrong.length}(${wrong.slice(0, 3).join(' ')})` : ''}`);
      if (process.env.SHOTDIR && s0 === -12) writeFileSync(join(process.env.SHOTDIR, '3d-1-finish.png'), await page.screenshot());
      res.wrong = (res.wrong || 0) + wrong.length;
    }
    await page.evaluate(() => window.__agp3d.holdTour(null));
    if (wasOpen) await page.click('#view3d-info-toggle');
    check(`결승선 체크무늬: s = 0 위치에서 흑백 칸이 계획대로 교대 (결승선 앞뒤 6개 지점, 판정 칸 ${judgedAll}개)`, (res.wrong || 0) === 0 && judgedAll >= 60, res.join(' / '));
    check('결승선 통과 중 깜빡임 없음: 같은 지점을 다시 그려도 결승선 칸 픽셀이 같음', flick === 0, `바뀐 칸 ${flick}개`);
  }
  // 제동 거리판 (3D-1 세부 작업 3): 2D 와 같은 위치 6개, 300·200·100 순서, 좌우 숫자 방향, 흰 판에 짙은 숫자.
  //  순회 카메라를 각 판 앞(BOARD_LOOK m 뒤)에 세우고, 판 앞면 네 모서리를 투영해 그 사각형 안 픽셀을 센다.
  {
    const want = brakeBoardPoints(track, TRACK_DEF.brakeBoards);
    const st = (await snap(page)).boards;
    check('제동 거리판 6개: 2D 와 같은 위치·방향, 300·300·200·200·100·100 순서 (진행 방향 오른쪽·왼쪽)', st?.count === 6
      && st.list.every((b, k) => b.dist === want[k].dist && Math.abs(b.x - want[k].x) < 1e-9 && Math.abs(b.y - want[k].y) < 1e-9 && b.heading === want[k].heading)
      && st.list.map((b) => `${b.dist}${b.side[0]}`).join(',') === '300r,300l,200r,200l,100r,100l', st ? st.list.map((b) => `${b.dist}${b.side === 'right' ? '오' : '왼'}(${b.x.toFixed(1)},${b.y.toFixed(1)})`).join(' ') : '없음');
    await goView('tour');
    const wasOpen = (await snap(page)).infoOpen;
    if (wasOpen) await page.click('#view3d-info-toggle');
    const BOARD_LOOK = 15; // 판 앞 15m 에서 본다 (제안: 판 폭이 화면에서 40px 이상)
    const out = [];
    const isWhite = (r, g, b) => r > 200 && g > 200 && b > 200, isDark = (r, g, b) => r < 90 && g < 90 && b < 100;
    for (const dist of TRACK_DEF.brakeBoards.distances) {
      const s = TRACK_DEF.brakeBoards.cornerS - dist - BOARD_LOOK;
      await page.evaluate((s) => window.__agp3d.holdTour(s), s);
      await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s) < 1e-6, 5000);
      const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + 2, 5000);
      const { png } = await pixels(page);
      for (const b of want.filter((q) => q.dist === dist)) {
        const fx = Math.cos(b.heading), fy = Math.sin(b.heading), rx = -fy, ry = fx, w = BOARD.width / 2, z0 = BOARD.bottom, z1 = BOARD.bottom + BOARD.height;
        const c = await page.evaluate((pts) => pts.map(([x, y, h]) => window.__agp3d.project(x, y, h)), [
          [b.x - rx * w, b.y - ry * w, z0], [b.x + rx * w, b.y + ry * w, z0], [b.x + rx * w, b.y + ry * w, z1], [b.x - rx * w, b.y - ry * w, z1]]);
        const side = (b.x - poseAt(track, TRACK_DEF.brakeBoards.cornerS - dist).x) * -Math.sin(b.heading) + (b.y - poseAt(track, TRACK_DEF.brakeBoards.cornerS - dist).y) * Math.cos(b.heading) > 0 ? '오' : '왼';
        const vis = c.every((q) => q.inFront && q.u > 0 && q.u < 1 && q.v > 0.1 && q.v < 1);
        // 운전자 왼쪽 모서리가 화면 왼쪽(좌우 반전 없음), 위 모서리가 화면 위
        const upright = c[1].u > c[0].u && c[3].v < c[0].v;
        // 사각형 안(가장자리 15% 제외) 픽셀: 흰 판 / 짙은 숫자, 왼쪽 1/3 과 오른쪽 1/3 의 숫자 픽셀
        const W = png.width, H = png.height;
        const x0 = Math.round(Math.min(c[0].u, c[3].u) * W), x1 = Math.round(Math.max(c[1].u, c[2].u) * W), y0 = Math.round(Math.min(c[2].v, c[3].v) * H), y1 = Math.round(Math.max(c[0].v, c[1].v) * H);
        const ix0 = x0 + 0.15 * (x1 - x0), ix1 = x1 - 0.15 * (x1 - x0), iy0 = y0 + 0.15 * (y1 - y0), iy1 = y1 - 0.15 * (y1 - y0);
        let n = 0, white = 0, dark = 0;
        for (let y = Math.ceil(iy0); y < iy1; y++) for (let x = Math.ceil(ix0); x < ix1; x++) {
          const i = (y * W + x) * 4, r = png.data[i], g = png.data[i + 1], bb = png.data[i + 2];
          n++;
          if (isWhite(r, g, bb)) white++;
          if (isDark(r, g, bb)) dark++;
        }
        // 숫자 방향: 같은 글꼴로 브라우저에서 그린 기준 판(같은 크기)과 화면 판의 밝기 상관을 바로/거울상으로 비교한다.
        // 바로 읽히면 '바로' 상관이 높고 '거울상' 상관은 낮다 (경계 테두리는 좌우 대칭이라 안쪽만 비교).
        const bw = x1 - x0, bh = y1 - y0;
        const ref = await page.evaluate(({ bw, bh, label }) => {
          const c = document.createElement('canvas'); c.width = bw; c.height = bh;
          const g = c.getContext('2d'); g.scale(bw / 512, bh / 307);
          g.fillStyle = '#111820'; g.fillRect(0, 0, 512, 307); g.fillStyle = '#F5F5F5'; g.fillRect(12, 12, 488, 283);
          g.fillStyle = '#111820'; g.font = `bold ${Math.round(307 * 0.72)}px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(label), 256, 307 * 0.54);
          const d = g.getImageData(0, 0, bw, bh).data, L = [];
          for (let k = 0; k < bw * bh; k++) L.push((d[4 * k] + d[4 * k + 1] + d[4 * k + 2]) / 3);
          return L;
        }, { bw, bh, label: dist });
        const A = [], R = [], M = [];
        for (let y = Math.ceil(iy0); y < iy1; y++) for (let x = Math.ceil(ix0); x < ix1; x++) {
          const i = (y * W + x) * 4, lx = x - x0, ly = y - y0;
          A.push((png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3); R.push(ref[ly * bw + lx]); M.push(ref[ly * bw + (bw - 1 - lx)]);
        }
        const corr = (a, b) => { const ma = a.reduce((p, q) => p + q, 0) / a.length, mb = b.reduce((p, q) => p + q, 0) / b.length; let sab = 0, saa = 0, sbb = 0; a.forEach((v, k) => { sab += (v - ma) * (b[k] - mb); saa += (v - ma) ** 2; sbb += (b[k] - mb) ** 2; }); return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0; };
        const cN = corr(A, R), cM = corr(A, M);
        out.push({ dist, side, vis, upright, px: x1 - x0, n, white: n ? white / n : 0, dark: n ? dark / n : 0, cN, cM });
      }
      if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, `3d-1-board-${dist}.png`), await page.screenshot());
    }
    await page.evaluate(() => window.__agp3d.holdTour(null));
    if (wasOpen) await page.click('#view3d-info-toggle');
    const txt = out.map((o) => `${o.dist}${o.side}:${o.px}px 흰${(o.white * 100).toFixed(0)}% 숫자${(o.dark * 100).toFixed(0)}% 상관 바로${o.cN.toFixed(2)}/거울${o.cM.toFixed(2)}`).join(' / ');
    check('제동 거리판: 각 판 앞에서 좌우 판 6개 모두 화면 안, 폭 40px 이상, 위아래·좌우 반전 없음', out.length === 6 && out.every((o) => o.vis && o.upright && o.px >= 40), txt);
    check('제동 거리판: 흰 판(30% 이상)에 짙은 숫자(5% 이상)가 보임', out.every((o) => o.white >= 0.3 && o.dark >= 0.05), txt);
    // 기준(제안): 바로 상관 0.5 이상, 거울상보다 0.1 이상 높음
    check('제동 거리판: 좌우 6개 판 모두 숫자가 바로 읽힘 (같은 글꼴 기준 판과 바로 상관이 높고 거울상 상관보다 0.1 이상 높음)', out.every((o) => o.cN >= 0.5 && o.cN - o.cM >= 0.1), txt);
  }
  // 검사용 probe 동시 요청 회귀 검사 (Codex 검토 보완, 2026-12-14): 예전에는 요청 칸이 하나라 두 번째 요청이 첫 요청을 지워
  // 첫 Promise 가 영원히 끝나지 않았다. 세 요청(한 프레임 2개 + 연속 3프레임 1개)을 한 번에 보내 모두 끝나는지, 각자 자기 지점을 받는지 본다.
  {
    await goView('tour');
    const r = await page.evaluate(async () => {
      const a = window.__agp3d.probe({ points: [{ ahead: 20, lateral: 0 }] });
      const b = window.__agp3d.probe({ points: [{ ahead: 30, lateral: 3 }, { ahead: 40, lateral: -3 }] });
      const c = window.__agp3d.probe({ frames: 3, points: [{ ahead: 25, lateral: 0 }] });
      const timeout = new Promise((res) => setTimeout(() => res('timeout'), 5000));
      const all = await Promise.race([Promise.all([a, b, c]), timeout]);
      if (all === 'timeout') return { timeout: true };
      const [ra, rb, rc] = all;
      return { timeout: false, fa: ra.frame, fb: rb.frame, fc: rc.map((x) => x.frame), na: ra.points.length, nb: rb.points.length, nc: rc.map((x) => x.points.length), la: ra.points[0].ahead, lb: rb.points.map((p) => p.ahead) };
    });
    const ok = !r.timeout && r.fa === r.fb && r.na === 1 && r.nb === 2 && r.la === 20 && r.lb.join() === '30,40'
      && r.fc.length === 3 && r.fc[0] === r.fa && r.fc[1] === r.fa + 1 && r.fc[2] === r.fa + 2 && r.nc.every((n) => n === 1);
    check('검사용 probe 동시 요청: 앞 요청이 사라지지 않고 3개 모두 끝남 (같은 프레임 2개는 같은 프레임 번호, 연속 3프레임은 +1씩, 각자 자기 지점)', ok, JSON.stringify(r));
  }
  // 결승선 접근·통과 연속 프레임 (Codex 검토 보완 2차, 2026-12-14): 실행 환경 FPS 와 무관하게 같은 구간을 본다.
  //  - 한 번 지나가기(pass): 순회를 결승선 45m 앞(카메라는 61m 앞)에서 다시 움직이게 하고, 순회가 65m 를 움직일 때까지
  //    (= 카메라가 결승선을 지난 뒤까지) 이어지는 프레임을 빠짐없이 같은 프레임 읽기로 모은다. 프레임 수가 아니라 거리로 멈춘다.
  //  - 프레임마다 화면에 가로·세로 6px 이상으로 보이는 칸(고정 거리 검사와 같은 기준)의 가운데 색이 계획과 같아야 한다.
  //  - 칸이 보인 프레임(유효 프레임)이 20장(제안, 낮추지 않음)이 될 때까지 시작 위치를 0.6m씩 바꿔 다시 지나간다 (최대 10번).
  //  - 결과를 나눠 센다: 렌더링 오류(색 틀림) / 프레임 누락(번호 끊김) / 구간 미달(접근 전부터 통과 뒤까지 못 봄) / 표본 부족(10번 뒤에도 20장 미만) / 시간 초과.
  //  - 조건: 실제 FPS, 그리고 순회 이동을 프레임마다 고정 시간으로 바꾼 저FPS(15)·30·60·120FPS 흉내 (setTourStep, 검사 전용).
  {
    await goView('tour');
    const wasOpen = (await snap(page)).infoOpen;
    if (wasOpen) await page.click('#view3d-info-toggle');
    const ax = track.tx[0], ay = track.ty[0], nx = -track.ty[0], ny = track.tx[0];
    const hw2 = FIN.cellWidth / 2, hd = FIN.cellDepth / 2;
    const world = FIN.cells.flatMap((c) => [{ x: c.x, y: c.y }, { x: c.x - nx * hw2, y: c.y - ny * hw2, read: false }, { x: c.x + nx * hw2, y: c.y + ny * hw2, read: false },
      { x: c.x - ax * hd, y: c.y - ay * hd, read: false }, { x: c.x + ax * hd, y: c.y + ay * hd, read: false }]);
    // 기준값 (제안): 시작 45m 앞, 이동 65m(카메라 16m 뒤 → 카메라가 결승선을 2m 이상 지남), 유효 20장, 최대 10번,
    // 한 번 지나가기 최대 1200프레임·30초, 조건 하나 최대 120초 (무한 대기 방지)
    const START = -45, TRAVEL = 65, NEED = 20, MAX_PASSES = 10, PASS_FRAMES = 1200, PASS_MS = 30000, COND_MS = 120000;
    const { width: W, height: H } = page.viewportSize(); // 3D 캔버스는 화면 전체
    const px = (a, b) => Math.hypot((a.u - b.u) * W, (a.v - b.v) * H);
    const signed = (t) => (t > track.length / 2 ? t - track.length : t); // 결승선 기준 앞(−)·뒤(+)
    async function onePass(start) {
      const s0 = ((start % track.length) + track.length) % track.length;
      await page.evaluate((s) => window.__agp3d.holdTour(s), s0);
      await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - s0) < 1e-6, 5000);
      // 정지 해제와 요청을 같은 순간에 보낸다 → 움직이기 시작한 첫 프레임부터 읽힌다
      const r = await page.evaluate(async ({ world, n, travel, ms }) => {
        window.__agp3d.holdTour(null);
        const p = window.__agp3d.probe({ frames: n, travel, world });
        const out = await Promise.race([p, new Promise((res) => setTimeout(() => res(null), ms))]);
        if (!out) return { timeout: true };
        return { timeout: false, stop: out.stop, frames: out.map((f) => ({ frame: f.frame, tourS: f.tourS, camera: f.camera, world: f.world })) };
      }, { world, n: PASS_FRAMES, travel: TRAVEL, ms: PASS_MS });
      if (r.timeout) return { timeout: true };
      let gaps = 0, valid = 0, cells = 0;
      const wrong = [];
      r.frames.forEach((f, k) => {
        if (k > 0 && f.frame !== r.frames[k - 1].frame + 1) gaps++;
        let j = 0;
        FIN.cells.forEach((c, i) => {
          const [m, l, rr, fr, bk] = f.world.slice(5 * i, 5 * i + 5);
          if (![m, l, rr, fr, bk].every((q) => q.inFront) || !inView(m) || !m.rgb || px(l, rr) < 6 || px(fr, bk) < 6) return;
          j++;
          const got = kind(...m.rgb), want = c.dark ? 'finishBlack' : 'line';
          if (got !== want) wrong.push(`${f.frame}:${c.row},${c.col}:${got}`);
        });
        if (j) { valid++; cells += j; }
      });
      const first = r.frames[0], last = r.frames[r.frames.length - 1];
      const camFirst = signed(project(track, first.camera.x, first.camera.y).s), camLast = signed(project(track, last.camera.x, last.camera.y).s);
      // 구간: 첫 프레임은 접근 전(순회 30m 이상 앞), 마지막 프레임은 카메라가 결승선을 지난 뒤, 거리로 멈춤
      const covered = r.stop === 'travel' && signed(first.tourS) <= -30 && camLast > 0;
      return { timeout: false, frames: r.frames.length, gaps, valid, cells, wrong, covered, camFirst, camLast, stop: r.stop, step: r.frames.length > 1 ? TRAVEL / (r.frames.length - 1) : 0 };
    }
    async function condition(label, dt, maxPasses = MAX_PASSES) {
      await page.evaluate((dt) => window.__agp3d.setTourStep(dt), dt);
      const t0 = Date.now(), res = { label, passes: 0, valid: 0, cells: 0, wrong: [], gaps: 0, notCovered: 0, timeouts: 0, frames: 0, step: 0 };
      while (res.valid < NEED && res.passes < maxPasses && Date.now() - t0 < COND_MS) {
        const r = await onePass(START + 0.6 * res.passes);
        res.passes++;
        if (r.timeout) { res.timeouts++; continue; }
        res.valid += r.valid; res.cells += r.cells; res.wrong.push(...r.wrong); res.gaps += r.gaps; res.frames += r.frames;
        if (!r.covered) res.notCovered++;
        res.step = Math.max(res.step, r.step);
        res.last = r;
      }
      await page.evaluate(() => window.__agp3d.setTourStep(null));
      res.shortage = res.valid < NEED;
      return res;
    }
    const conds = [['실제 FPS', null], ['저FPS(15) 흉내', 1 / 15], ['30FPS 흉내', 1 / 30], ['60FPS 흉내', 1 / 60], ['120FPS 흉내', 1 / 120]];
    for (const [label, dt] of conds) {
      const r = await condition(label, dt);
      const kinds = [r.wrong.length && `렌더링 오류 ${r.wrong.length}칸 (${r.wrong.slice(0, 3).join(' ')})`, r.gaps && `프레임 누락 ${r.gaps}`, r.notCovered && `구간 미달 ${r.notCovered}번`,
        r.shortage && `표본 부족 (유효 ${r.valid}장 < ${NEED})`, r.timeouts && `시간 초과 ${r.timeouts}번`].filter(Boolean);
      const detail = `${r.passes}번 지나감, 프레임 ${r.frames}장(프레임당 약 ${r.step.toFixed(2)}m), 유효 ${r.valid}장, 판정 칸 ${r.cells}개`
        + (r.last ? `, 카메라 ${r.last.camFirst.toFixed(1)}m → ${r.last.camLast.toFixed(1)}m` : '') + (kinds.length ? ` — ${kinds.join(' / ')}` : ', 문제 없음');
      check(`결승선 접근·통과 연속 프레임 [${label}]: 접근 전부터 통과 뒤까지 빠짐없이, 유효 프레임 ${NEED}장 이상, 칸 색 틀림 0`,
        r.wrong.length === 0 && r.gaps === 0 && r.notCovered === 0 && r.timeouts === 0 && !r.shortage, detail);
    }
    // 분류 대조: 저FPS 에서 1번만 지나가게 하면 유효 프레임이 모자라야 하고, 그것이 '렌더링 오류'가 아니라 '표본 부족'으로만 나뉘어야 한다
    {
      const r = await condition('대조', 1 / 15, 1);
      check('결승선 연속 프레임 분류 대조: 저FPS 1번만 지나가면 표본 부족으로 분류 (렌더링 오류·프레임 누락·구간 미달 0)',
        r.passes === 1 && r.shortage && r.valid > 0 && r.wrong.length === 0 && r.gaps === 0 && r.notCovered === 0 && r.timeouts === 0, `유효 ${r.valid}장 (기준 ${NEED}장), 판정 칸 ${r.cells}개, 틀림 ${r.wrong.length}`);
    }
    if (wasOpen) await page.click('#view3d-info-toggle');
  }
  // C. 실제 렌더링 (Codex P2 보완, 2026-12-14): 자동 순회가 실시간으로 움직이는 동안, 같은 렌더링 프레임에서
  //    순회 진행 거리·투영 위치·노면 픽셀을 함께 읽는다(__agp3d.probe → 그 프레임을 그린 직후 readPixels).
  //    이전 방식은 진단창 숫자(250ms마다 갱신)와 화면 캡처 시점이 달라 느린 환경에서 표본 대부분이 '지연'으로 빠졌다.
  //    표본 부족(측정 지점이 화면 밖·읽기 실패)과 실제 렌더링 오류(도로가 아닌 색)를 따로 센다. 기준은 그대로: 유효 표본 8장 이상(제안).
  {
    await goView('tour');
    const spec = { points: [20, 30, 40, 55].flatMap((ahead) => [-3, 0, 3].map((lateral) => ({ ahead, lateral }))) };
    const need = 8, minPts = 10; // 표본마다 화면 안 측정 지점 10개 이상(12개 중)을 요구 (제안)
    const bad = [], thin = [];
    let n = 0, tries = 0;
    const seenS = new Set(), frames = [];
    const frames0 = (await snap(page)).frames;
    for (const end = Date.now() + 30000; Date.now() < end && n < need; tries++) {
      const r = await page.evaluate((spec) => window.__agp3d.probe(spec), spec);
      if (!r || r.view !== 'tour' || r.tourHold) { thin.push('probe 없음'); continue; }
      frames.push(r.frame);
      const valid = r.points.filter((p) => p.rgb && inView(p));
      if (valid.length < minPts) { thin.push(`s=${r.tourS.toFixed(0)} 화면 안 ${valid.length}곳`); await wait(300); continue; }
      n++; seenS.add(Math.round(r.tourS));
      const off = valid.filter((p) => kind(...p.rgb) !== 'asphalt');
      if (off.length) bad.push(`s=${r.tourS.toFixed(0)}m ${off.map((p) => `${p.ahead}m/${p.lateral}m:${kind(...p.rgb)}(${p.rgb.join(',')})`).join(' ')}`);
      await wait(300);
    }
    const ran = (await snap(page)).frames - frames0;
    const increasing = frames.every((f, k) => k === 0 || f > frames[k - 1]);
    check(`C. 자동 순회 실제 렌더링(같은 프레임 읽기): 앞쪽 노면(중심·좌우 3m) 매 장면 도로색, 유효 표본 ${need}장 이상·장마다 화면 안 ${minPts}곳 이상`,
      bad.length === 0 && n >= need && seenS.size >= need && increasing && ran > 0,
      `${bad.length ? '렌더링 오류 ' + bad.slice(0, 3).join(' / ') + ' — ' : ''}유효 ${n}장(서로 다른 위치 ${seenS.size}곳), 표본 부족 ${thin.length}회${thin.length ? ' (' + thin.slice(0, 3).join(', ') + ')' : ''}, 그동안 그린 프레임 ${ran}`);
    // 같은 프레임 읽기가 정말 그 자리를 읽는지: 같은 장면에서 잔디 한가운데(도로 끝 + 5m)는 잔디색으로 읽혀야 한다
    {
      const r = await page.evaluate(() => window.__agp3d.probe({ points: [25, 35].flatMap((ahead) => [-1, 1].map((sd) => ({ ahead, lateral: sd * 12 }))) }));
      const v = r.points.filter((p) => p.rgb && inView(p));
      check('C. 같은 프레임 읽기 대조: 잔디 한가운데(옆 12m)는 잔디색으로 읽힘 (읽는 위치가 맞음)', v.length >= 3 && v.every((p) => kind(...p.rgb) === 'grass'), v.map((p) => `${p.ahead}m/${p.lateral}m:${kind(...p.rgb)}`).join(' '));
    }
    // 화면 캡처로도 한 번: 실제 화면(캔버스 → 페이지)에 도로가 보이는지 (캡처 지연과 무관한 비율 검사)
    const sh = shares((await pixels(page)).png);
    check('C. 자동 순회 화면 캡처: 도로·잔디가 화면에 보임 (캔버스가 페이지에 그려짐)', (sh.asphalt || 0) >= 10 && (sh.grass || 0) >= 5, `도로 ${sh.asphalt || 0}% 잔디 ${sh.grass || 0}%`);
    if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, '3d-1-tour.png'), await page.screenshot());
  }
  await goView('overview');
  // 좌우 방향: 오른쪽 코너 카메라에서 코너 끝(앞 60m)이 화면 오른쪽으로, 왼쪽 코너는 왼쪽으로 휜다
  const turnSide = async (cam) => {
    for (let k = 0; k < 7 && (await snap(page)).view !== cam; k++) { await page.click('#view3d-cam'); await wait(200); }
    const sp = (await snap(page)).spots[cam];
    const [near, far] = await proj(page, [5, 45].map((d) => { const p = poseAt(track, sp.s + d); return [p.x, p.y]; }));
    return far.u - near.u;
  };
  const rs = await turnSide('right'), ls = await turnSide('left');
  check('좌우 반전 없음: 오른쪽 코너는 화면 오른쪽으로, 왼쪽 코너는 왼쪽으로 휜다', rs > 0.02 && ls < -0.005, `오른쪽 ${rs.toFixed(3)}, 왼쪽 ${ls.toFixed(3)}`);
  // 순회: 표시 전용으로 앞으로 움직이고, 탭을 숨기면 멈추며 돌아와도 밀린 시간을 따라잡지 않는다
  for (let k = 0; k < 7 && (await snap(page)).view !== 'tour'; k++) { await page.click('#view3d-cam'); await wait(200); }
  const t1 = await snap(page); await wait(1000); const t2 = await snap(page);
  const moved = ((t2.tourS - t1.tourS) + track.length) % track.length;
  check('순회 카메라: 코스를 따라 앞으로 움직임 (표시 전용 40m/s, 물리 아님)', t2.view === 'tour' && moved > 5 && moved < 60, `1초에 ${moved.toFixed(1)}m`);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const h1 = await snap(page); await wait(1500); const h2 = await snap(page);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await wait(250);
  const h3 = await snap(page);
  const after = ((h3.tourS - h2.tourS) + track.length) % track.length;
  check('탭 숨김: 그리기 멈춤, 복귀 후 밀린 1.5초를 따라잡지 않음', h1.status === 'hidden' && h2.frames === h1.frames && h3.status === 'running' && after < 20, `복귀 뒤 이동 ${after.toFixed(1)}m (따라잡으면 60m 이상)`);
  // 2D 화면으로
  await page.click('#view3d-bar a');
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  check('← 2D 화면으로: 기본 8대 경기 화면', (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1' && (await page.evaluate(() => window.__agp.snapshot().race?.cars.length)) === 8);
  check('콘솔 오류 0건, 외부 요청·요청 실패·404 0건', log.errors.length === 0 && log.outside.length === 0 && log.failed.length === 0, [...log.errors, ...log.outside, ...log.failed].join(', '));
  await ctx.close();
}

// ===== 2. 시작 카메라를 주소로 고르기 (&cam=), 3D-0 직선 장면 보존 (&scene=straight)
{
  const { ctx, page, log } = await open({ viewport: { width: 1280, height: 720 } }, `${URL3D}&cam=right`);
  const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 5);
  check('&cam=right: 오른쪽 코너 카메라로 시작', s?.view === 'right', s?.view);
  await ctx.close();
  const st = await open({ viewport: { width: 1280, height: 720 } }, `${URL3D}&scene=straight`);
  const s2 = await waitFor(st.page, (x) => x.status === 'running' && x.frames > 5);
  check('&scene=straight: 3D-0 직선 시험 장면 그대로 (하버 링 파일·코스 파일 요청 없음, 카메라 버튼 숨김)', s2?.scene === 'straight' && s2.label === '3D-0 호환성 시험' && typeof s2.carX === 'number'
    && !st.log.requests.some((u) => /harbor-scene|track-geometry|tracks\.json/.test(u)) && await st.page.locator('#view3d-cam').isHidden(), s2?.label);
  check('두 경로 콘솔 오류·외부 요청 0건', log.errors.length + st.log.errors.length === 0 && log.outside.length + st.log.outside.length === 0);
  await st.ctx.close();
}

// ===== 3. 파일 실패: 코스 파일·하버 링 장면 파일 404 → 안내와 2D 복귀
for (const [name, file, reason] of [['코스 파일 tracks.json', 'data/tracks.json', 'data'], ['harbor-scene.js', 'js/render/3d/harbor-scene.js', 'module'], ['track-geometry.js', 'js/render/3d/track-geometry.js', 'module']]) {
  // 주소 뒤에 ?v= 같은 판 표시가 붙어도 같은 파일로 본다
  const route = { match: (u) => u.pathname === BASE + file, handler: (r) => r.fulfill({ status: 404, body: 'not found' }) };
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, URL3D, { route });
  const s = await waitFor(page, (x) => x.status === 'failed', 8000);
  check(`${name} 실패: 이유 표시`, s?.reason === reason && s.msgShown && s.msgTitle.includes('불러오지 못했습니다'), `${s?.reason} ${s?.detail}`);
  // 코스 파일은 2D도 함께 쓰는 공용 자료 → '2D 게임도 제한될 수 있음'. 3D 전용 파일 실패 → '2D 게임은 그대로' (Codex 3D-1 검토 P2)
  if (reason === 'data') check(`${name} 실패: 2D 게임도 제한될 수 있다고 안내 ('2D는 그대로' 문구 없음)`, s.msgBody.includes('2D 게임도') && !s.msgBody.includes('그대로 쓸 수 있습니다'), s.msgBody);
  else check(`${name} 실패: 3D 전용 파일이라 '2D 게임은 그대로 쓸 수 있습니다' 안내 유지`, s.msgBody.includes('2D 게임은 그대로 쓸 수 있습니다') && !s.msgBody.includes('2D 게임도'), s.msgBody);
  await page.click('#view3d-msg a');
  // 코스 파일 실패는 2D 화면에서도 같은 파일을 못 받으므로(같은 404 설정) 2D 화면이 열린 것까지만 본다
  await page.waitForFunction(() => !!window.__agp, null, { timeout: 8000 });
  check(`${name} 실패: 2D 화면 복귀`, (await page.evaluate(() => location.pathname + location.search)) === BASE + '?race=1');
  await ctx.close();
}
// WebGL 2 미지원도 3D 전용 실패 → '2D 게임은 그대로' 유지
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { const orig = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : orig.call(this, t, ...a); }; });
  const page = await ctx.newPage();
  await page.goto(URL3D);
  const s = await waitFor(page, (x) => x.status === 'failed', 8000);
  check(`WebGL 2 미지원: '2D 게임은 그대로 쓸 수 있습니다' 안내 유지`, s?.reason === 'no-webgl2' && s.msgBody.includes('2D 게임은 그대로 쓸 수 있습니다'), s?.msgBody);
  await ctx.close();
}

// ===== 4. 휴대폰·iPad 크기: 위쪽 버튼이 화면 안·겹침 없음·누를 수 있는 크기, 코스 전체가 보임, 터치로 카메라 전환
for (const [w, h, dpr, label] of [[320, 568, 2, '320×568 세로'], [390, 844, 3, '390×844 세로'], [568, 320, 2, '568×320'], [844, 390, 3, '844×390'], [1194, 834, 2, 'iPad 1194×834'], [1280, 720, 1, 'PC 1280×720']]) {
  const { ctx, page, log } = await open({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: !label.startsWith("PC"), hasTouch: true }, URL3D);
  const s = await waitFor(page, (x) => x.status === 'running' && x.frames > 5);
  const r = await page.evaluate(() => ['#view3d-info-toggle', '#view3d-cam', '#view3d-bar a'].map((q) => { const e = document.querySelector(q).getBoundingClientRect(); return { l: e.left, t: e.top, r: e.right, b: e.bottom, h: e.height }; }));
  const inside = r.every((q) => q.l >= 0 && q.r <= w && q.t >= 0 && q.b <= h && q.h >= 44);
  const apart = r[0].r <= r[1].l + 0.5 && r[1].r <= r[2].l + 0.5;
  check(`${label}: 진단·카메라·2D 버튼이 화면 안, 겹침 없음, 높이 44px 이상`, inside && apart, r.map((q) => `${Math.round(q.l)}–${Math.round(q.r)}`).join(' / '));
  // 버튼 글자가 잘리지 않음: 카메라 이름이 가장 긴 상태(왼쪽 코너·오른쪽 코너 등)까지 모두, FPS가 잡힌 뒤 확인 (Codex 3D-1 검토 P2)
  await waitFor(page, (x) => x.fps > 0, 4000);
  const clipped = [];
  let shown = '';
  for (let k = 0; k < 7; k++) {
    const m = await page.evaluate(() => ['#view3d-info-toggle', '#view3d-cam', '#view3d-bar a'].map((q) => { const e = document.querySelector(q); const b = e.getBoundingClientRect(); return { q, text: e.textContent, sw: e.scrollWidth, cw: e.clientWidth, l: b.left, r: b.right }; }));
    const v = (await snap(page)).view;
    for (const e of m) if (e.sw > e.cw + 0.5) clipped.push(`${v} ${e.q} "${e.text}" ${e.sw}>${e.cw}`);
    if (!(m.every((e) => e.l >= 0 && e.r <= w) && m[0].r <= m[1].l + 0.5 && m[1].r <= m[2].l + 0.5)) clipped.push(`${v} 겹침/화면 밖`);
    if (k === 0) shown = m.map((e) => `[${e.text}]`).join(' ');
    await page.click('#view3d-cam');
    await wait(150);
  }
  const compact = Math.min(w, h) < 600;
  const toggleText = await page.textContent('#view3d-info-toggle');
  check(`${label}: 카메라 7종(T-Cam·콕핏 포함) 모두 위쪽 버튼 글자 잘림 없음 (scrollWidth ≤ clientWidth)`, clipped.length === 0, clipped.length ? clipped.join(', ') : shown);
  check(`${label}: ${compact ? '작은 화면 요약 ([N FPS ▾] [🎥 …] [← 2D])' : '기존 요약 (▸ 실행 중 · N FPS, ← 2D 화면으로)'}`,
    compact ? /^\d+ FPS [▸▾]$/.test(toggleText) && (await page.textContent('#view3d-bar a')) === '← 2D'
      : /^[▸▾] 실행 중 · \d+ FPS$/.test(toggleText) && (await page.textContent('#view3d-bar a')) === '← 2D 화면으로', toggleText);
  for (let k = 0; k < 7 && (await snap(page)).view !== 'overview'; k++) { await page.click('#view3d-cam'); await wait(100); }
  const all = await proj(page, Array.from({ length: track.count }, (_, i) => [track.xs[i], track.ys[i]]));
  check(`${label}: 전체 카메라에 코스 전체가 보임`, all.every((p) => p.u > 0 && p.u < 1 && p.v > 0 && p.v < 1));
  await page.tap('#view3d-cam');
  await wait(300);
  check(`${label}: 터치로 카메라 전환`, (await snap(page)).view === 'straight');
  check(`${label}: 콘솔 오류·외부 요청 0건, 렌더링 해상도 상한 1.5`, log.errors.length === 0 && log.outside.length === 0 && s.dpr === Math.min(dpr, 1.5), `DPR ${s.dpr}`);
  await ctx.close();
}

// ===== 5. 기본 2D 화면은 하버 링 3D 파일을 내려받지 않는다
{
  const { ctx, page, log } = await open({ ...devices['iPad Pro 11 landscape'] }, `${origin}${BASE}?race=1`);
  await page.waitForFunction(() => window.__agp && window.__agp.snapshot().loaded, null, { timeout: 8000 });
  await wait(500);
  check('기본 2D 화면: 3D 파일(vendor/three, js/render/3d, view3d.js) 요청 0건', !log.requests.some((u) => /\/vendor\/three\/|\/js\/render\/3d\/|\/js\/ui\/view3d\.js/.test(u)) && log.errors.length === 0);
  await ctx.close();
}

await browser.close();
server.close();
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
