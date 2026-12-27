// 경기 길이 선택(10·7·4랩) 화면 검사 (Chromium, 소프트웨어 WebGL. 실기기 결과가 아니다)
//   node tests/race-length.check.mjs [menu|choice|finish]   쓰지 않으면 모두
//   AGP_SHOTS=폴더  사진 저장
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { menuReady } from './helpers/circuit-menu.mjs';
import { installFastRace, awaitRace, chooseCard, segment, snap } from './helpers/fast-race.mjs';
import { RACE_FORMATS } from '../js/sim/race-format.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const PARTS = ['menu', 'choice', 'finish'].filter((p) => process.argv.length < 3 || process.argv.includes(p)), shots = process.env.AGP_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const SIZES = [[667, 320, 59, 21], [844, 390, 47, 21], [956, 440, 62, 21], [1180, 820, 0, 0], [1366, 768, 0, 0]], KEY = 'augment-gp.ag07-controls.v1';
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] }), errors = [];
async function open(size = [844, 390]) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: shots ? 2 : 1, reducedMotion: 'reduce', serviceWorkers: 'block' }), page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) errors.push('외부 요청 ' + r.url()); });
  return { context, page, cdp: await context.newCDPSession(page) };
}
async function resize({ page, cdp }, [width, height, side, bottom]) {
  await page.setViewportSize({ width, height }); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, top: 0, bottom } });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const checked = (page) => page.locator('input[name=laps]:checked').getAttribute('value');
const href = (page) => page.locator('#ag07-go').getAttribute('href');

async function menu() {
  const o = await open(), { page } = o; await page.goto(base + 'ag07.html'); await menuReady(page);
  assert.equal(await checked(page), '10'); assert.equal(new URLSearchParams((await href(page)).slice(3)).has('laps'), false, '10랩 주소는 예전과 같다');
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), KEY), null, '고르기 전에는 저장하지 않는다');
  const faces = await page.locator('#ag07-lengths label').allInnerTexts(); assert.equal(faces.length, 3);
  for (const [i, f] of RACE_FORMATS.entries()) assert.match(faces[i].replace(/\s+/g, ' '), new RegExp(`^${f.laps}랩 증강 ${f.cards}장 · 약 \\d+분$`));
  for (const size of SIZES) {
    await resize(o, size); await page.evaluate(() => scrollTo(0, 0)); const n = size[0] + 'x' + size[1];
    assert.deepEqual(await page.evaluate(() => { const bad = [];
      if (document.documentElement.scrollWidth > innerWidth) bad.push('가로 넘침');
      for (const s of document.querySelectorAll('#ag07-lengths span')) { const b = s.getBoundingClientRect(); if (b.width < 44 || b.height < 44 || b.left < 0 || b.right > innerWidth || s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1) bad.push(s.textContent + ' ' + JSON.stringify(b)); }
      const first = document.querySelector('#ag07-lengths span').getBoundingClientRect(), foot = document.querySelector('footer').getBoundingClientRect(); if (first.bottom > foot.top) bad.push('처음 화면에 길이 선택이 안 보임');
      const c = document.querySelector('#ag07-chosen'); if (c.scrollWidth > c.clientWidth + 1 || foot.bottom > innerHeight + 1) bad.push('아래 줄 넘침'); return bad; }), [], n);
    await shot(page, 'menu-' + n);
  }
  await resize(o, SIZES[1]); await page.locator('input[name=laps][value="7"]').tap(); assert.match(await page.locator('#ag07-chosen').innerText(), /8대 · 7랩 · 증강 3장 · 약\s\d+분/);
  assert.equal(new URLSearchParams((await href(page)).slice(3)).get('laps'), '7');
  const minutes = await page.locator('#ag07-lengths label small').first().innerText(); await page.locator('.course input[value=glass-gate]').check(); assert.notEqual(await page.locator('#ag07-lengths label small').first().innerText(), minutes, '예상 시간은 서킷에 맞춘다');
  await page.goto(base + 'ag07.html'); await menuReady(page); assert.equal(await checked(page), '7', '마지막 선택을 기억한다');
  await page.goto(base + 'ag07.html?laps=4'); await menuReady(page); assert.equal(await checked(page), '4', '경기에서 돌아온 주소가 먼저다');
  await page.goto(base + 'ag07.html?laps=5'); await menuReady(page); assert.equal(await checked(page), '7', '없는 길이는 무시한다');
  await page.locator('input[name=opponents][value=off]').check(); assert.equal(await page.locator('#ag07-lengths').evaluate((n) => n.disabled), true); assert.equal(new URLSearchParams((await href(page)).slice(3)).get('race'), null);
  await page.goto(base + 'ag07.html?catalog=20'); await menuReady(page); assert.equal(await page.locator('#ag07-lengths').evaluate((n) => n.disabled), true); assert.doesNotMatch(await href(page), /laps/);
  await page.goto(base + 'app.html'); await page.evaluate((k) => localStorage.setItem(k, '{"raceLaps":"7","camera":"tcam"}'), KEY); await page.goto(base + 'ag07.html'); await menuReady(page); assert.equal(await checked(page), '10', '깨진 값은 기본 10랩');
  await o.context.close(); console.log('OK 길이 선택: 다섯 화면, 기본 10랩, 기억·복귀·자유주행');
}

async function choice() {
  for (const f of RACE_FORMATS) {
    const o = await open(), { page } = o; await page.goto(base + `?view=3d&race=1&art=ag07&track=harbor-ring&dpr=1&launchSeed=59&seasonSeed=7${f.laps === 10 ? '' : '&laps=' + f.laps}`); await awaitRace(page);
    await page.locator('#race-augment-overlay .card').nth(2).waitFor();
    for (const size of SIZES) {
      await resize(o, size); const n = f.laps + '랩 ' + size[0] + 'x' + size[1];
      const v = await page.locator('#race-augment-overlay').evaluate((h, inset) => { const q = (s) => h.shadowRoot.querySelector(s), all = (s) => [...h.shadowRoot.querySelectorAll(s)], t = (s) => q(s).textContent.replace(/\s+/g, ' ').trim(), bad = [];
        for (const c of all('.card')) { const a = c.getBoundingClientRect(); for (const s of ['.cardtitle', '.effect', '.evo-choice']) { const b = c.querySelector(s)?.getBoundingClientRect(); if (b && (b.top < a.top || b.bottom > a.bottom + .5)) bad.push(c.dataset.cardId + s); } }
        for (const s of ['#confirm', '#detail', '#slots', '.nav']) { const b = q(s).getBoundingClientRect(); if (b.bottom > innerHeight - inset + .5 || b.right > innerWidth + .5 || b.left < 0) bad.push(s + ' 화면 밖 ' + b.bottom); }
        return { lap: t('#lap'), which: t('#which'), left: t('#remaining'), steps: all('#steps i').length, slots: q('#slots').children.length, bad }; }, size[3]);
      assert.deepEqual(v, { lap: '01 / ' + f.laps, which: '01 / 0' + f.cards, left: `${f.rerolls} / ${f.rerolls}`, steps: f.rerolls, slots: f.cards, bad: [] }, n);
      await shot(page, `choice-${f.laps}-${size[0]}x${size[1]}`);
    }
    await o.context.close(); console.log('OK 증강 선택 ' + f.laps + '랩: 다섯 화면, 칸 수·리롤·아래 버튼');
  }
}

async function finish() {
  for (const f of RACE_FORMATS.filter((x) => x.laps !== 10)) {
    const o = await open(), { page, context } = o; await installFastRace(context); await page.goto(base + `?view=3d&race=1&art=ag07&track=harbor-ring&dpr=1&launchSeed=59&seasonSeed=7&laps=${f.laps}`); await awaitRace(page);
    const picks = [];
    for (let i = 0; i < 6; i++) {
      const s = await snap(page); if (s.raceSelection.offer) { picks.push(s.raceSelection.offer.lap); await chooseCard(page, 'click'); }
      if (i === 1) { await page.locator('#view3d-pause').tap(); await page.locator('#ag06-pause-menu[open]').waitFor(); assert.match(await page.locator('.ag06-menu-count').textContent(), new RegExp(`^2 / ${f.cards}$`)); await shot(page, `pause-${f.laps}`);
        assert.match(await page.locator('body').innerText(), new RegExp(`/ ${f.laps}`)); await page.locator('#ag06-pause-menu [data-ag06-action=resume]').tap(); await page.waitForFunction(() => { const x = window.__agp3d.snapshot(); return !x.raceResume?.holding && !document.querySelector('#ag06-pause-menu[open]'); }, null, { timeout: 60000 }); }
      if ((await segment(page)).finished) break;
    }
    assert.deepEqual(picks, [...f.selectionLaps]);
    const rows = page.locator('#race-results tbody tr'); await page.locator('#race-results-dock-home').waitFor(); await page.locator('#race-results[open]').waitFor({ timeout: 90000 }); // 결과 창은 저절로 열린다
    await rows.nth(7).waitFor({ timeout: 90000 }); await shot(page, `result-${f.laps}`);
    // 단일 경기는 시즌·커리어 정산(경험치·통계)에 남지 않고, 서킷 개인 기록만 남는다
    assert.deepEqual(await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('augment-gp.career.v1')); return [Object.keys(localStorage).filter((k) => /championship/.test(k)).length, c.events.length, c.achievements.earned.length, c.trackRecords.map((r) => r.laps)]; }), [0, 0, 0, [f.laps]]);
    await page.locator('#race-results footer').getByRole('button', { name: '서킷 선택' }).tap(); await page.waitForURL(/ag07\.html/); await menuReady(page); assert.equal(await checked(page), String(f.laps), '돌아와도 같은 길이');
    await context.close(); console.log(`OK ${f.laps}랩 완주: ${picks.join('·')}랩 증강 → 결과 → 서킷 선택`);
  }
}
try { for (const p of PARTS) await { menu, choice, finish }[p](); assert.deepEqual(errors, []); console.log('경기 길이 검사 통과: ' + PARTS.join('·')); }
finally { await browser.close(); server.close(); }
