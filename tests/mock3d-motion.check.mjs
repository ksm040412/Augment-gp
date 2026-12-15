// 3D-4 보완 (사용자 실기기 '모형 차 7대가 뚝뚝 끊김' + Codex 분석) 집중 브라우저 검사 (Chromium). 실기기 검사를 대신하지 않는다.
// 모형 차 위치가 코스 점(약 2m 간격)에 붙지 않고 진행 거리로 이어서 움직이는지 본다.
// 실제 시간에 기대지 않도록 화면 프레임마다 1/60초가 지난 것으로 계산하고(setFrameStep), 자동 운전 입력을 계산 순번별로 재생한다(playInputs).
// 실행: node tests/mock3d-motion.check.mjs (약 30초)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createSession, stepSession } from '../js/sim/session.js';
import { makeInputFrame } from '../js/sim/input-frame.js';
import { DEFAULT_CAR as P } from '../js/sim/params.js';
import { createTestDriver } from './helpers/driver.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url), 'utf8')).tracks['harbor-ring']);
const AUTO = (() => {
  const s = createSession(track, { carId: 'car-0' }), drive = createTestDriver(track, P), list = [];
  for (let t = 1; t <= 4800; t++) { const d = drive(s); list.push(d); stepSession(s, makeInputFrame({ carId: 'car-0', tick: t, seq: t, ...d })); }
  return list;
})();

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const log = { outside: [], errors: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('request', (r) => { if (!r.url().startsWith(origin + BASE)) log.outside.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(`pageerror ${e.message}`));
  await page.goto(`${origin}${BASE}?view=3d&drive=1&mock=8&dpr=1`);
  await page.waitForFunction(() => window.__agp3d && window.__agp3d.snapshot().frames > 3);
  await page.evaluate((l) => { window.__agp3d.setFrameStep(1000 / 60); window.__agp3d.playInputs(l); }, AUTO);

  // 두 속도 구간에서, 화면 프레임마다 그린 직후의 모형 차 자세와 계산 순번을 모은다
  const collect = (n) => page.evaluate((count) => new Promise((resolve) => {
    const out = [];
    const step = () => {
      const s = window.__agp3d.snapshot();
      out.push({ tick: s.drive.tick, speed: s.drive.speed, poses: s.mock.poses.map((p) => ({ x: p.x, y: p.y, h: p.heading })), player: { x: s.drive.cur.x, y: s.drive.cur.y } });
      if (out.length < count) requestAnimationFrame(step); else resolve(out);
    };
    requestAnimationFrame(step);
  }), n);
  for (const [label, minSpeed] of [['약 60km/h 이상', 60 / 3.6], ['약 160km/h 이상', 160 / 3.6]]) {
    await page.waitForFunction((v) => window.__agp3d.snapshot().drive.speed >= v, minSpeed, { timeout: 60000 });
    const fr = await collect(90);
    let moved = 0, frozen = 0, worst = 0, tickSteps = 0;
    for (let k = 1; k < fr.length; k++) {
      if (fr[k].tick === fr[k - 1].tick) continue; // 이번 프레임에 계산이 없었으면(고정 틱이라 드묾) 비교하지 않는다
      tickSteps += 1;
      const ds = (fr[k].speed + fr[k - 1].speed) / 2 * (fr[k].tick - fr[k - 1].tick) / 60;
      for (let c = 0; c < fr[k].poses.length; c++) {
        const a = fr[k - 1].poses[c], b = fr[k].poses[c], d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d === 0) frozen += 1; else moved += 1;
        worst = Math.max(worst, d / ds);
      }
    }
    check(`${label}: 계산이 진행된 프레임마다 모형 차 7대가 모두 움직인다 (멈춘 프레임 0)`, tickSteps > 60 && frozen === 0 && moved === tickSteps * 7,
      `비교 ${tickSteps}프레임 × 7대, 멈춤 ${frozen}, 속력 ${(fr.at(-1).speed * 3.6).toFixed(0)}km/h`);
    check(`${label}: 한 프레임 이동이 진행 거리와 비슷하다 (순간 이동 없음, 최대 1.6배 미만)`, worst > 0.5 && worst < 1.6, `최대 ${worst.toFixed(2)}배`);
  }
  const s = await page.evaluate(() => window.__agp3d.snapshot());
  check('모형 7대 표시·복구 0', s.mock.count === 7 && s.mock.visible === 7 && s.drive.recoveries === 0);
  check('외부 요청 0 · 콘솔 오류 0', !log.outside.length && !log.errors.length, [...log.outside, ...log.errors].slice(0, 3).join(' | '));
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
