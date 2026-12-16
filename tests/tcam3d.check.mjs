// 3D-2 첫 세부 작업(?view=3d&cam=tcam): 플레이어 차량과 기본 T-Cam 브라우저 검사 (Chromium).
// - 이 환경의 WebGL은 SwiftShader(소프트웨어)다. FPS는 실기기 성능이 아니다. iPad Safari·사지방 PC 검사를 대신하지 않는다.
// - 차 형상·구도 계산 자체는 tests/stage3d-2.test.mjs 가 화면 없이 검사한다. 여기서는 실제로 그려진 화면을 본다.
// 실행: node tests/tcam3d.check.mjs   (SHOTDIR=폴더 를 주면 해상도별·거리판·코너 화면을 저장)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { decodePng } from './helpers/png.mjs';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { PALETTE } from '../js/render/3d/harbor-palette.js';
import { BOARD, curbPlan } from '../js/render/3d/track-geometry.js';
import { brakeBoardPoints } from '../js/render/track-view.js';
import { buildCarModel, carToWorld } from '../js/render/3d/car-model.js';
import { LIVERIES, DEFAULT_LIVERY } from '../js/render/3d/car-livery.js';
import { TCAM, tcamFov, tcamPose, projectTcam } from '../js/render/3d/tcam.js';
import { smoothHeading } from '../js/render/3d/chase-camera.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const VERSION = readFileSync(new URL('../js/version.js', import.meta.url), 'utf8').match(/VERSION = '([^']+)'/)[1];
const TRACK_DEF = JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring'];
const track = buildTrack(TRACK_DEF);
const MODEL = buildCarModel();
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const SHOT = (name, buf) => { if (process.env.SHOTDIR) writeFileSync(join(process.env.SHOTDIR, name), buf); };

async function open(viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const log = { outside: [], failed: [], errors: [] };
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}?view=3d&cam=tcam`);
  return { ctx, page, log };
}
const snap = (page) => page.evaluate(() => (window.__agp3d ? window.__agp3d.snapshot() : null));
async function waitFor(page, fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const s = await snap(page); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(50); }
}
async function holdAt(page, s) {
  const t = ((s % track.length) + track.length) % track.length;
  await page.evaluate((t) => window.__agp3d.holdTour(t), t);
  await waitFor(page, (x) => x.tourHold && Math.abs(x.tourS - t) < 1e-6, 5000);
  const f0 = (await snap(page)).frames; await waitFor(page, (x) => x.frames >= f0 + 2, 5000);
  return snap(page);
}
const closeInfo = async (page) => { if ((await snap(page)).infoOpen) await page.click('#view3d-info-toggle'); };

// 픽셀 분류: 차 색(리버리) + 코스 팔레트 중 가장 가까운 색. 조명 때문에 옆면은 어두워지므로 차 청록은 색상(초록≈파랑 ≫ 빨강)으로도 본다
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const LIV = LIVERIES[DEFAULT_LIVERY].slots;
const REF = [['asphalt', PALETTE.asphalt], ['grass', PALETTE.grass], ['sea', PALETTE.sea], ['sky', PALETTE.sky], ['curbRed', PALETTE.curbRed], ['curbWhite', PALETTE.curbWhite],
  ['line', PALETTE.line], ['wall', PALETTE.wall], ['carDark', LIV.carbon], ['carDark', LIV.tire]].map(([k, h]) => [k, hex(h)]);
function kind(r, g, b) {
  if (g > 90 && b > 90 && Math.abs(g - b) < 25 && g - r > 60) return 'teal'; // 차 청록 (바다 #009FC5 는 파랑이 38 더 커서 제외)
  let best = 'other', bd = 30;
  for (const [k, c] of REF) { const d = Math.hypot(r - c[0], g - c[1], b - c[2]); if (d < bd) { bd = d; best = k; } }
  return best;
}
const isCar = (k) => k === 'teal' || k === 'carDark';
async function pixels(page) {
  const png = decodePng(await page.screenshot());
  const at = (u, v) => { const x = Math.min(png.width - 1, Math.max(0, Math.round(u * png.width))), y = Math.min(png.height - 1, Math.max(0, Math.round(v * png.height))), i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
  return { png, at, kindAt: (u, v) => kind(...at(u, v)) };
}
const projW = (page, pts) => page.evaluate((pts) => pts.map((p) => window.__agp3d.project(p.x, p.y, p.h)), pts);

const SCREENS = [[568, 320], [844, 390], [1194, 834], [1280, 720]];
try {
  for (const [w, h] of SCREENS) {
    const tag = `${w}×${h}`;
    const { ctx, page, log } = await open({ width: w, height: h });
    let s = await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    check(`${tag} ?view=3d&cam=tcam: T-Cam 으로 시작, 차량 ID p1·청록 리버리·차 보임, 버전 ${VERSION}`, s?.status === 'running' && s.view === 'tcam' && s.car?.id === 'p1' && s.car.livery === 'teal' && s.car.visible && s.version === VERSION,
      `${s?.view} ${JSON.stringify(s?.car && { id: s.car.id, livery: s.car.livery, visible: s.car.visible })}`);
    await closeInfo(page);
    // 직선 300m 지점
    s = await holdAt(page, 300);
    const pk = await pixels(page);
    const W = pk.png.width, H = pk.png.height;
    // 화각: 넓은 화면은 50° 그대로 (차가 확대되지 않음)
    check(`${tag} 화각·자르기 면 = T-Cam 값 (세로 ${tcamFov(w / h)}°, near ${TCAM.near}m)`, Math.abs(s.car.fov - tcamFov(w / h)) < 1e-9 && s.car.near === TCAM.near, `fov ${s.car.fov} near ${s.car.near}`);
    // 차가 차지하는 화면: 가운데 60% 열에서 차 색 픽셀이 처음 3% 이상 나오는 줄 (지평선 아래만 본다)
    const pose = s.car.pose;
    const expect = (() => { const a = w / h, f = tcamFov(a), q = tcamPose(pose); let top = 1; for (let k = 0; k < MODEL.vertexCount; k++) { const r = projectTcam(q, f, a, carToWorld(pose, [MODEL.positions[3 * k], MODEL.positions[3 * k + 1], MODEL.positions[3 * k + 2]])); if (r.z > 0 && r.u >= 0 && r.u <= 1 && r.v >= 0 && r.v <= 1) top = Math.min(top, r.v); } return top; })();
    let topRow = -1;
    const x0 = Math.round(W * 0.2), x1 = Math.round(W * 0.8);
    for (let y = Math.round(H * 0.45); y < H && topRow < 0; y++) {
      let n = 0;
      for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; if (isCar(kind(pk.png.data[i], pk.png.data[i + 1], pk.png.data[i + 2]))) n++; }
      if (n >= (x1 - x0) * 0.03) topRow = y;
    }
    const share = 1 - topRow / H;
    check(`${tag} 차가 화면 아래 약 40~43% 차지 (그려진 화면, 계산값 ${(100 * (1 - expect)).toFixed(1)}% ±2%)`, topRow > 0 && share >= 0.38 && share <= 0.45 && Math.abs(topRow / H - expect) <= 0.02, `그려진 차 윗줄 ${topRow}px/${H}px → ${(share * 100).toFixed(1)}%`);
    // 앞바퀴 양쪽: 타이어 윗면(바퀴 꼭대기 조금 앞)이 어두운 차 색. 아래쪽은 청록 미러 뒤에 일부 가려진다 (의도된 배치)
    // 흰 노즈: 헤일로 가운데 기둥(카본)이 노즈 가운데를 가리므로 기둥 좌우의 노즈 윗면을 본다
    const fw = MODEL.keyPoints.frontWheelTopR, noseTop = (f) => 0.58 - 0.28 * ((f - 0.95) / 1.35);
    const wp = await projW(page, [carToWorld(pose, [fw[0] + 0.08, fw[1] - 0.02, -fw[2]]), carToWorld(pose, [fw[0] + 0.08, fw[1] - 0.02, fw[2]]), carToWorld(pose, [1.6, noseTop(1.6) - 0.005, -0.13]), carToWorld(pose, [1.6, noseTop(1.6) - 0.005, 0.13])]);
    const wl = pk.kindAt(wp[0].u, wp[0].v), wr = pk.kindAt(wp[1].u, wp[1].v);
    const inFrame = (p) => p.inFront && p.u > 0.02 && p.u < 0.98 && p.v > 0.02 && p.v < 0.98;
    check(`${tag} 앞바퀴 양쪽이 화면 안에 보임 (타이어 색), 좌우 반전 없음`, inFrame(wp[0]) && inFrame(wp[1]) && wl === 'carDark' && wr === 'carDark' && wp[0].u < 0.5 && wp[1].u > 0.5,
      `왼쪽 ${wp[0].u.toFixed(3)},${wp[0].v.toFixed(3)} ${wl} / 오른쪽 ${wp[1].u.toFixed(3)},${wp[1].v.toFixed(3)} ${wr}`);
    const noseL = pk.at(wp[2].u, wp[2].v), noseR = pk.at(wp[3].u, wp[3].v);
    check(`${tag} 흰 노즈가 헤일로 기둥 좌우로 보임`, inFrame(wp[2]) && inFrame(wp[3]) && noseL.every((c) => c > 190) && noseR.every((c) => c > 190), `왼 rgb ${noseL.join(',')} / 오 rgb ${noseR.join(',')}`);
    // 노즈 끝 부근 좌우 가시성 (Codex 3D-2 검토 권고). T-Cam 에서 노즈 끝 한가운데는 헤일로 가운데 기둥 뒤에 있다(지금 디자인·카메라 그대로).
    // 그래서 끝 바로 뒤(2.05m, 끝 2.30m) 노즈 윗면을 기둥 좌우에서 보고(흰색), 끝 앞 1.2m 바닥 좌우가 도로색인지 본다
    // → 노즈 끝이 좌우 모두 보이고 그 앞 도로와 구분된다. 앞날개(높이 0.06~0.13m)는 이 카메라 높이에서 차체에 가려 대상에서 뺀다
    const tip = await projW(page, [carToWorld(pose, [2.05, noseTop(2.05) - 0.005, -0.09]), carToWorld(pose, [2.05, noseTop(2.05) - 0.005, 0.09]),
      carToWorld(pose, [3.5, 0, -0.3]), carToWorld(pose, [3.5, 0, 0.3])]);
    const tipC = tip.slice(0, 2).map((p) => pk.at(p.u, p.v)), tipK = tip.slice(2).map((p) => pk.kindAt(p.u, p.v));
    check(`${tag} 노즈 끝 부근 좌우가 보임 (끝 0.25m 뒤 윗면이 기둥 좌우 모두 흰색, 끝 앞 바닥 좌우 도로색, 좌우 순서 맞음)`,
      tip.every(inFrame) && tipC.every((c) => c.every((v) => v > 190)) && tipK.every((k) => k === 'asphalt') && tip[0].u < 0.5 && tip[1].u > 0.5 && tip[2].u < 0.5 && tip[3].u > 0.5,
      `끝 왼 rgb ${tipC[0].join(',')} (${Math.round((0.5 - tip[0].u) * W)}px) / 오 rgb ${tipC[1].join(',')} (${Math.round((tip[1].u - 0.5) * W)}px) · 앞 바닥 ${tipK.join(',')}`);
    // 차 색 비율과 앞쪽 도로: 지평선과 차 사이 중심선 위 3곳이 도로색 (노즈와 앞차 자리 사이에 도로가 보인다)
    const roadPts = await projW(page, [12, 20, 35].map((d) => { const p = poseAt(track, 300 + d); return { x: p.x, y: p.y, h: 0 }; }));
    const roadK = roadPts.map((p) => pk.kindAt(p.u, p.v));
    let teal = 0; for (let i = 0; i < W * H; i += 5) if (kind(pk.png.data[i * 4], pk.png.data[i * 4 + 1], pk.png.data[i * 4 + 2]) === 'teal') teal++;
    check(`${tag} 노즈 앞 도로가 보임 (앞 12·20·35m 중심선이 도로색이고 차 윗줄보다 위), 청록 차체가 화면에 보임`, roadK.every((k) => k === 'asphalt') && roadPts.every((p) => p.v < topRow / H) && teal * 5 / (W * H) > 0.05,
      `${roadK.join(',')} / 청록 ${(100 * teal * 5 / (W * H)).toFixed(1)}%`);
    check(`${tag} 그리기 호출: 코스·차 7회 이하 (코스 6 + 차 1) + 바퀴 덩어리 1~2회 (2-2d, 무늬·흐린 바퀴)`, s.calls - s.wheels.calls <= 7 && s.calls - s.wheels.calls >= 6 && s.wheels.calls >= 1 && s.wheels.calls <= 2 && s.wheels.instances === 4, `호출 ${s.calls} (바퀴 ${s.wheels.calls}), 화면 삼각형 ${s.triangles}`);
    SHOT(`3d-2-tcam-${w}x${h}.png`, await page.screenshot());

    // 제동 거리판: 각 판 35m 앞(카메라는 차 1.8m 뒤)에서 양쪽 판이 화면 안이고 차에 가리지 않음. 판 크기(px)를 기록
    const boards = brakeBoardPoints(track, TRACK_DEF.brakeBoards);
    const bres = [];
    for (const dist of TRACK_DEF.brakeBoards.distances) {
      await holdAt(page, TRACK_DEF.brakeBoards.cornerS - dist - 35);
      const bp = await pixels(page);
      for (const b of boards.filter((q) => q.dist === dist)) {
        const rx = -Math.sin(b.heading), ry = Math.cos(b.heading), half = BOARD.width / 2, zc = BOARD.bottom + BOARD.height / 2;
        // 판 앞면 안쪽(가장자리 20% 제외) 픽셀: 판은 무채색(흰 바탕·짙은 숫자·멀리서 섞인 회색)이고, 가리는 것(청록 차·잔디·하늘)은 유채색.
        // 무채색 60% 이상 + 밝은 흰색 15% 이상이면 판이 보이는 것 (제안. 카본 헤일로는 어둡기만 해서 흰색 조건을 못 채움)
        const [l, c, r, tp, bt] = await projW(page, [{ x: b.x - rx * half, y: b.y - ry * half, h: zc }, { x: b.x, y: b.y, h: zc }, { x: b.x + rx * half, y: b.y + ry * half, h: zc },
          { x: b.x, y: b.y, h: zc + BOARD.height / 2 }, { x: b.x, y: b.y, h: zc - BOARD.height / 2 }]);
        const px = Math.round(Math.abs(r.u - l.u) * W);
        const X0 = Math.min(l.u, r.u) * W, X1 = Math.max(l.u, r.u) * W, Y0 = tp.v * H, Y1 = bt.v * H;
        let n = 0, gray = 0, bright = 0;
        for (let y = Math.ceil(Y0 + 0.2 * (Y1 - Y0)); y < Y1 - 0.2 * (Y1 - Y0); y++) for (let x = Math.ceil(X0 + 0.2 * (X1 - X0)); x < X1 - 0.2 * (X1 - X0); x++) {
          const i = (y * W + x) * 4, R = bp.png.data[i], G = bp.png.data[i + 1], B = bp.png.data[i + 2];
          n++; if (Math.max(R, G, B) - Math.min(R, G, B) <= 16) gray++; if (R > 200 && G > 200 && B > 200) bright++;
        }
        const onBoard = n > 0 && gray / n >= 0.6 && bright / n >= 0.15;
        bres.push({ dist, side: (b.x - poseAt(track, TRACK_DEF.brakeBoards.cornerS - dist).x) * rx + (b.y - poseAt(track, TRACK_DEF.brakeBoards.cornerS - dist).y) * ry > 0 ? '오' : '왼', inFrame: inFrame(c), onBoard, px });
      }
      if (dist === 300 && w === 1194) SHOT('3d-2-tcam-board-300.png', await page.screenshot());
    }
    const btxt = bres.map((o) => `${o.dist}${o.side}:${o.px}px${o.onBoard ? '' : '·가림'}`).join(' ');
    check(`${tag} 제동 거리판: 각 판 35m 앞 T-Cam 에서 좌우 6개 모두 화면 안, 차에 가리지 않음`, bres.length === 6 && bres.every((o) => o.inFrame && o.onBoard), btxt);
    // 판 폭: iPad·PC 크기는 브라우저 거리판 검사와 같은 기준 40px 이상 (제안). 휴대폰 크기는 기록만 (Codex: 휴대폰 가독성은 T-Cam 에서 재확인, 크기는 바꾸지 않음)
    if (Math.min(w, h) >= 600 || w >= 1280) check(`${tag} 제동 거리판 폭 40px 이상 (iPad·PC 크기)`, bres.every((o) => o.px >= 40), btxt);
    else console.log(`기록 - ${tag} 휴대폰 크기 거리판 폭 (공식 대상 아님, 기준 미적용): ${btxt}`);

    // 코너 진입·출구 (1번 헤어핀): 진입 연석 시작 40m 앞에서 정점 쪽 도로가, 정점에서 출구 쪽 도로가 화면 안에 보이고 차·헤일로에 가리지 않음
    const T1 = curbPlan(track).corners.find((c) => c.id === 'T1');
    const sAt = (i) => track.cum[i];
    for (const [name, carS, targets] of [['진입', sAt(T1.turnIn) - 40, [sAt(T1.turnIn), sAt(T1.turnIn) + 15, sAt(T1.apexFrom)]], ['출구', sAt(T1.apexTo) - 20, [sAt(T1.apexTo), (sAt(T1.apexTo) + sAt(T1.turnOut)) / 2, sAt(T1.turnOut)]]]) {
      const st = await holdAt(page, carS);
      const cp = await pixels(page);
      const pts = await projW(page, targets.map((t) => { const p = poseAt(track, t); return { x: p.x, y: p.y, h: 0 }; }));
      const ks = pts.map((p) => (inFrame(p) ? cp.kindAt(p.u, p.v) : 'out'));
      const ok = ks.every((k) => ['asphalt', 'line', 'curbRed', 'curbWhite'].includes(k));
      check(`${tag} 1번 헤어핀 ${name} (차 ${Math.round(carS)}m): ${name === '진입' ? '꺾이는 곳·정점' : '정점 끝·출구'} 도로가 화면 안에 보이고 차에 가리지 않음`, ok, `${targets.map((t, k) => `${Math.round(t)}m:${ks[k]}`).join(' ')} · 카메라 ${st.camera.x.toFixed(1)},${st.camera.y.toFixed(1)}`);
      if (w === 1194) SHOT(`3d-2-tcam-hairpin-${name === '진입' ? 'entry' : 'exit'}.png`, await page.screenshot());
    }
    // 움직임: 정지를 풀면 차와 카메라가 순회 위치를 따라 앞으로 간다 (차량 ID p1 을 따라감)
    await page.evaluate(() => window.__agp3d.holdTour(null));
    const a = await snap(page); await wait(700); const b = await snap(page);
    const moved = ((b.tourS - a.tourS) % track.length + track.length) % track.length;
    const follow = Math.hypot(b.car.pose.x - poseAt(track, b.tourS).x, b.car.pose.y - poseAt(track, b.tourS).y) < 1e-6 && Math.abs(b.car.pose.heading - smoothHeading(track, b.tourS)) < 1e-9;
    check(`${tag} T-Cam 이 움직이는 차(p1)를 따라감 (순회 위치·그리기용 매끄러운 방향)`, moved > 3 && follow, `0.7초에 ${moved.toFixed(1)}m`);
    check(`${tag} 콘솔 오류 0건, 외부 요청·요청 실패·404 0건`, log.errors.length + log.outside.length + log.failed.length === 0, [...log.errors, ...log.outside, ...log.failed].join(', '));
    await ctx.close();
  }
  // 다른 카메라에서는 차를 보이지 않는다 (기존 확인용 카메라 검사 화면 보존): 전체 화면의 그리기 호출 6회 그대로
  {
    const { ctx, page } = await open({ width: 1194, height: 834 });
    await waitFor(page, (x) => x.status === 'running' && x.frames > 3);
    await page.evaluate(() => window.__agp3d.holdTour(300));
    for (let k = 0; k < 7 && (await snap(page)).view !== 'overview'; k++) { await page.click('#view3d-cam'); await wait(200); }
    const f0 = (await snap(page)).frames; const s = await waitFor(page, (x) => x.frames >= f0 + 2);
    check('전체 카메라로 바꾸면 차는 숨김, 화각·자르기 면은 기존 값(60°·0.5m), 그리기 호출 6회', s.view === 'overview' && s.car.visible === false && s.car.fov === 60 && s.car.near === 0.5 && s.calls === 6, `${s.view} visible ${s.car.visible} fov ${s.car.fov} calls ${s.calls}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
