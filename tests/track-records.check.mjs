// 단일 경기 개인 기록 화면 검사: 실제 4랩 경기를 완주해 저장·안내·커리어 표시를 본다 (Chromium, 실기기 결과가 아니다)
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { installFastRace, awaitRace, driveToFinish } from './helpers/fast-race.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), shots = process.env.AGP_SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE, errors = [];
const browser = await chromium.launch({ executablePath: process.env.AGP_CHROMIUM || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const SIZES = [[844, 390], [667, 375], [1180, 820], [1366, 768]];
try {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, deviceScaleFactor: shots ? 2 : 1, serviceWorkers: 'block' });
  await installFastRace(context); const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
  const ledger = () => page.evaluate(() => JSON.parse(localStorage.getItem('augment-gp.career.v1')));
  const race = async (extra = '') => {
    await page.goto(base + '?view=3d&race=1&art=ag07&track=harbor-ring&dpr=1&launchSeed=59&seasonSeed=7&laps=4' + extra); await awaitRace(page); await driveToFinish(page, 'click');
    await page.locator('#race-results[open]').waitFor({ timeout: 90000 }); await page.locator('#race-results tbody tr').nth(7).waitFor({ timeout: 90000 });
  };
  const note = page.locator('#race-results .result-record');
  // 1) 정식 규칙이 아닌 시험 주소는 저장하지도 알리지도 않는다
  await race('&synergy=0'); assert.equal(await ledger(), null); assert.equal(await note.isVisible(), false); console.log('OK 시험 주소: 저장·안내 없음');
  // 2) 첫 기록
  await race(); await note.waitFor(); assert.match(await note.innerText(), /^개인 베스트 랩 첫 기록\s+4랩 완주 첫 기록$/);
  let c = await ledger(); assert.deepEqual([c.events.length, c.trackRecords.length, c.trackRecords[0].laps, c.trackRecords[0].recordVersion], [0, 1, 4, 'ag07-cards-rules-3']);
  assert.equal((await page.locator('#race-results .result-metrics .result-time').nth(1).innerText()).trim(), `0:${(c.trackRecords[0].lap.ms / 1000).toFixed(3)}`, '저장한 랩 = 결과의 최고 랩');
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    const bad = await page.evaluate(() => { const rail = document.querySelector('.result-player-rail'), port = rail.getBoundingClientRect(), out = []; rail.scrollTop = 0;
      if (rail.scrollWidth > rail.clientWidth + 1) out.push('가로 넘침'); for (const p of document.querySelectorAll('.result-record p')) { const r = p.getBoundingClientRect(); if (r.right > port.right + .5 || r.bottom > port.bottom + .5 || p.scrollWidth > p.clientWidth + 1) out.push(p.textContent); } return out; });
    assert.deepEqual(bad, [], width + 'x' + height); await shot(`first-${width}x${height}`);
  }
  await page.setViewportSize({ width: 844, height: 390 }); console.log('OK 첫 기록: 저장·안내, 네 화면');
  // 3) 예전 기록을 느리게 바꿔 두면 같은 경기가 새 기록이 되고, 빠르게 바꿔 두면 그대로다
  const fake = (ms) => page.evaluate((d) => { const c = JSON.parse(localStorage.getItem('augment-gp.career.v1')); c.trackRecords[0].lap.ms = d; localStorage.setItem('augment-gp.career.v1', JSON.stringify(c)); }, ms);
  const best = c.trackRecords[0].lap.ms; await fake(best + 1500); await race(); await note.waitFor();
  assert.match(await note.innerText(), /^NEW RECORD · 개인 베스트 랩 \d+\.\d{3}초 단축/); await shot('new-record');
  await fake(1000); await race(); assert.equal(await note.isVisible(), false); assert.equal((await ledger()).trackRecords[0].lap.ms, 1000); console.log('OK 새 기록·기록 못 깸');
  // 4) 커리어: 단일 표시, 이전 카드 규칙의 시즌 기록은 따로
  await fake(best); await page.evaluate(async () => { const { mergeCareerReceipts, readCareer } = await import('./js/ui/career-storage.js'); const { epoch } = readCareer().data;
    await mergeCareerReceipts([{ epoch, verified: true, event: { runId: 'old:1', round: 1, trackId: 'harbor-ring', difficulty: 'normal', rank: 2, points: 8, elapsedMs: 400000, bestLapMs: 30000, fastestLap: null, augments: ['C01', 'R01', 'C07', 'L01'], overtakes: 1, recordVersion: 'ag07-season-21cf414-v1', final: null } }]); });
  await page.goto(base + 'career.html#circuits'); const first = page.locator('.record-list > details').first(); await first.locator('summary').first().tap();
  const text = await first.innerText(); assert.match(text, /4랩 경기 · 단일 경기 · 보통/); assert.match(text, /최고 4랩 완주/); assert.match(text, /참가 1/); assert.match(text, /이전 카드 규칙의 기록/); assert.doesNotMatch(text.split('이전 카드 규칙의 기록')[0], /0:30\.000/);
  await first.getByText('이전 카드 규칙의 기록').tap(); assert.match(await first.innerText(), /0:30\.000/);
  for (const [width, height] of [...SIZES, [390, 844]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(100); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로 넘침 ' + width); await shot(`career-${width}x${height}`); }
  assert.deepEqual(errors, []); console.log('PASS track-records');
} finally { await browser.close(); server.close(); }
