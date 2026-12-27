// 화면 이동 검사: 단일 경기·자유주행·시즌·아카데미를 멈추거나 끝낸 뒤 실제로 눌러서 앱 홈까지 돌아온다.
// iPhone 가로 844×390·667×375, iPad 1180×820, PC 1366×768. 터치와 키보드(Tab·Enter·Esc만) 모두.
//   node tests/menu-flow.check.mjs [844x390] [touch|keys] [stop|finish|season|season-finish|root]  (여러 개를 쓰면 그 조합만)
// Chromium 검사이며 iPad·iPhone Safari 실기기 결과가 아니다.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { installFastRace, awaitRace, chooseCard, segment, driveToFinish, snap } from './helpers/fast-race.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), shots = process.env.AGP_SHOTS;
const pickArg = (all) => { const hit = all.filter((v) => args.includes(v)); return hit.length ? hit : all; };
const SIZES = pickArg(['844x390', '667x375', '1180x820', '1366x768']), INPUTS = pickArg(['touch', 'keys']), PARTS = pickArg(['stop', 'finish', 'season', 'season-finish', 'root']);
if (shots) mkdirSync(shots, { recursive: true });
const server = await startServer(0), base = 'http://127.0.0.1:' + server.address().port + BASE;
const browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const errors = [];
let page, input, tag;

async function open(size, autopilot) {
  const [width, height] = size.split('x').map(Number);
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: input === 'touch', isMobile: input === 'touch' && width < 1300, reducedMotion: 'reduce' });
  await installFastRace(context, { autopilot }); page = await context.newPage();
  page.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) errors.push(tag + ' 외부 요청 ' + r.url()); });
  return context;
}
/** 터치면 실제로 누르고, 키보드면 Tab 으로 그 자리까지 간 뒤 Enter 를 누른다 (코드로 초점을 옮기지 않는다) */
async function press(locator) {
  await locator.waitFor({ timeout: 30000 });
  if (input === 'touch') { await locator.scrollIntoViewIfNeeded(); await locator.tap(); return; }
  for (let i = 0; i < 60; i++) {
    if (await locator.evaluate((n) => n.getRootNode().activeElement === n)) { await page.keyboard.press('Enter'); return; }
    await page.keyboard.press('Tab');
  }
  throw new Error(tag + ' Tab 으로 갈 수 없는 버튼: ' + await locator.textContent());
}
const pause = () => input === 'keys' ? page.keyboard.press('Escape') : press(page.locator('#view3d-pause'));
const home = () => page.waitForURL((u) => u.pathname.endsWith('/app.html'), { timeout: 15000, waitUntil: 'domcontentloaded' });
const menu = page_ => page.locator('#ag06-pause-menu[open]' + (page_ ? '[data-page=' + page_ + ']' : ''));
const action = (name) => page.locator(`#ag06-pause-menu[open] [data-ag06-action="${name}"]:visible`);
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${tag.replace(/ /g, '-')}-${name}.png` }); };
const ok = (text) => console.log('OK', tag, '·', text);
/** 화면 밖으로 나가거나 44px 보다 작은 버튼 */
const badButtons = (scope) => page.evaluate((q) => [...document.querySelectorAll(q)].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').flatMap((n) => {
  const b = n.getBoundingClientRect(); return b.width < 43.5 || b.height < 43.5 || b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5 || b.bottom > innerHeight + 0.5 ? [n.id + ' ' + n.textContent.trim() + ' ' + [b.left, b.top, b.width, b.height].map(Math.round)] : []; }), scope);

/** 앱 홈에서 메뉴를 눌러 들어간다 */
async function fromHome(name, target) {
  await page.goto(base + 'app.html'); await page.locator(`[data-hub-menu=${name}]`).waitFor();
  await page.locator('#intro').waitFor({ state: 'hidden' }).catch(() => {});
  await press(page.locator(`[data-hub-menu=${name}]`));
  // 넓은 화면에서는 첫 누름이 미리보기일 수 있다. 그때는 들어가기 버튼을 누른다
  // 이동이 시작됐는지로 가른다. 다 불러오는 시간까지 2.5초에 넣으면 느린 이동을 '미리보기'로 잘못 본다
  await page.waitForURL(target, { timeout: 2500, waitUntil: 'commit' }).catch(async () => { await press(page.locator('#hub-enter')); });
  await page.waitForURL(target);
}
async function startSingle(free = false) {
  await fromHome('quick', /ag07\.html/); await page.waitForFunction(() => { const g = document.querySelector('#ag07-go'); return g && !g.hidden; });
  if (free) await page.locator('input[name=opponents][value=off]').check({ force: true });
  await press(page.locator('#ag07-go')); await page.waitForURL(/view=3d/); await awaitRace(page);
}
/** 정지 메뉴에서 메인 메뉴로: 한 번은 취소해 그대로인지 보고, 다시 눌러 나간다 */
async function pauseToHome(warning) {
  await pause(); await menu('home').waitFor({ timeout: 10000 }); assert.deepEqual(await badButtons('#ag06-pause-menu button'), [], tag + ' 정지 메뉴 버튼');
  await press(action('main')); await menu('main').waitFor(); assert.match(await menu().innerText(), warning); await shot('leave');
  await press(page.locator('#ag06-pause-menu [data-ag06-page=main] .ag06-menu-cancel')); await menu('home').waitFor(); assert.match(page.url(), /view=3d/);
  await press(action('main')); await press(action('main-confirm')); await home();
}
const offer = () => page.evaluate(() => { const s = window.__agp3d.snapshot().raceSelection, m = window.__fastRace.model(); return JSON.stringify([s.owned, s.remainingRerolls, s.offer, m.race.tick, m.race.cars.map((c) => c.car)]); });
/** 증강 선택 중: 일시정지 창을 열고 닫아도 후보·리롤·난수·시간이 그대로인지 본다 */
async function selectionLeave() {
  const leave = page.locator('#race-augment-overlay #leave'), sheet = page.locator('#race-augment-overlay #dialog'); await leave.waitFor();
  const before = await offer(), box = await leave.boundingBox(); assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
  if (input === 'keys') await page.keyboard.press('Escape'); else await press(leave);
  await sheet.getByText('일시정지').waitFor(); await shot('select-leave');
  if (input === 'keys') await page.keyboard.press('Escape'); else await press(sheet.getByRole('button', { name: '선택 계속하기' }));
  await sheet.waitFor({ state: 'hidden' }); assert.equal(await offer(), before, tag + ' 취소하면 후보·리롤·시간이 그대로'); assert.match(page.url(), /view=3d/);
  await press(leave); return { sheet, before };
}

async function stopFlows() {
  await startSingle(); const { sheet } = await selectionLeave();
  await press(sheet.getByRole('button', { name: '메인 메뉴' })); await home(); ok('단일 경기: 증강 선택 중 나가기(취소 후 후보·리롤 그대로) → 앱 홈');
  await startSingle(); await chooseCard(page, 'click'); await segment(page, 600); await pauseToHome(/메인 메뉴로 나가면 이번 경기 진행과 장착한 증강을 잃습니다/); ok('단일 경기: 정지 → 확인 → 앱 홈');
  await startSingle(true); await pauseToHome(/랩타임은 사라집니다/); ok('자유주행: 정지 → 확인 → 앱 홈');
  await fromHome('academy', /academy\.html/);
  await page.waitForTimeout(800); // 화면이 열린 직후 0.7초는 두 번 누르기로 보고 무시한다 (double-tap.check.mjs 가 확인)
  await press(page.locator('#academy-continue')); await page.waitForURL(/academy=1/); await awaitRace(page);
  await pauseToHome(/이 수업의 시작 지점부터/); ok('아카데미: 정지 → 확인 → 앱 홈');
  // 메뉴 화면들도 '메인 메뉴' 한 번으로 앱 홈
  for (const p of ['garage.html', 'career.html', 'academy.html', 'ag07.html', 'season.html', 'season.html#settings']) {
    await page.goto('about:blank'); await page.goto(base + p); await press(page.getByRole('link', { name: /메인 메뉴/ }).first()); await home();
  }
  ok('차고·커리어·아카데미·서킷 선택·시즌·설정: 메인 메뉴 → 앱 홈');
}
const padsVisible = () => page.evaluate(() => ['#pads button', '#view3d-recover', '#view3d-auto'].flatMap((q) => [...document.querySelectorAll(q)]).filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').length);
const results = () => page.locator('#race-results[open]');
/** 완주 직후: 정지 버튼으로 결과 창을 연다. 누르기 직전에 남은 차 계산이 끝나면 결과 창이 스스로 열리며 버튼을 가리므로,
    못 누른 것은 결과 창이 실제로 열려 있을 때만 정상으로 본다. 정지 버튼으로 여는 것 자체는 아래 '완주 뒤 정지 버튼'이 늘 확인한다 */
async function openResults() {
  for (let i = 0; i < 3 && !await results().count(); i++) {
    // 키보드는 막 스스로 열린 창을 Esc 가 닫을 수 있어 다시 누른다 (사람과 같은 순서)
    if (input === 'keys') await page.keyboard.press('Escape');
    else try { await page.locator('#view3d-pause').tap({ timeout: 4000 }); } catch (e) { if (!await results().count()) throw e; }
    await results().waitFor({ timeout: 2000 }).catch(() => {});
  }
  await results().waitFor({ timeout: 5000 });
}
/** 결과 표: 휴대폰 가로에서 몇 줄이 온전히 보이는지, 밀어도 내 줄이 보이는지 */
async function checkTable() {
  const seen = () => page.evaluate(() => { const box = document.querySelector('.race-results-table').getBoundingClientRect(), head = document.querySelector('#race-results thead th').getBoundingClientRect().bottom;
    const inside = (n) => { const b = n.getBoundingClientRect(); return b.top >= head - 1 && b.bottom <= box.bottom + 1; };
    return { rows: [...document.querySelectorAll('#race-results tbody tr')].filter((r) => inside(r.children[0])).length, mine: inside(document.querySelector('.race-results-player').children[0]) }; });
  const list = [];
  for (const at of [0, 60, 1e4]) { await page.evaluate((y) => { document.querySelector('.race-results-table').scrollTop = y; }, at); const v = await seen(); assert.ok(v.mine, tag + ' 내 순위 줄이 보임 ' + at); list.push(v.rows); }
  assert.deepEqual(await badButtons('#race-results button'), [], tag + ' 결과 창 버튼'); return Math.max(...list);
}
async function finishFlow() {
  await startSingle(); if (input === 'touch') assert.ok(await padsVisible() > 0 || await page.locator('#race-augment-overlay').isVisible());
  await driveToFinish(page, 'click');
  const dockHome = page.locator('#race-results-dock-home'); await dockHome.waitFor(); assert.equal(await padsVisible(), 0, tag + ' 완주하면 조작 버튼이 없다');
  await openResults(); assert.ok(await page.locator('#race-results-home').isVisible(), '계산 중에도 나갈 수 있다');
  await results().locator('tbody tr').nth(7).waitFor({ timeout: 90000 }); assert.equal(await results().locator('h2').first().textContent(), '경기 결과');
  assert.deepEqual(await results().locator('footer button:visible').allTextContents(), ['화면 보기', '메인 메뉴', '서킷 선택', '다시 경기']);
  const colors = await results().locator('footer button').evaluateAll((n) => n.map((b) => getComputedStyle(b).backgroundColor)); assert.equal(new Set(colors.slice(0, 3)).size, 1); assert.notEqual(colors[3], colors[0], '하나만 강조');
  const original = page.viewportSize(); if (await page.locator('#race-results tbody tr').count() !== 8) throw Error('8대');
  for (const [width, height] of [[844, 390], [667, 375], [1180, 820], [1366, 768]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(150); const rows = await checkTable(); assert.equal(rows, 8, `${tag} ${width}×${height} 결과 줄 ${rows}`); await shot('results-' + width); }
  await page.setViewportSize(original); await page.waitForTimeout(150); ok('결과 창: 네 화면 크기 모두 8대가 한눈에, 내 줄 고정, 강조 하나');
  await press(page.locator('#race-results-close')); await results().waitFor({ state: 'hidden' });
  assert.ok(await page.locator('#race-results-open').isVisible() && await dockHome.isVisible()); assert.deepEqual(await badButtons('.race-results-dock button'), []); await shot('closed');
  await pause(); await results().waitFor(); await page.waitForTimeout(700); assert.ok(await results().count(), '정지 버튼을 뗀 손가락이 결과 창을 다시 닫지 않는다'); assert.match(page.url(), /view=3d/);
  await page.keyboard.press('Escape'); await results().waitFor({ state: 'hidden' }); await page.keyboard.press('Escape'); await results().waitFor(); ok('완주 뒤 정지 버튼·Esc → 결과 창');
  await press(page.locator('#race-results-close')); await press(page.locator('#race-results-open')); await results().waitFor();
  await press(page.locator('#race-results-home')); await home(); ok('단일 경기: 10랩 완주 → 결과 → 앱 홈');
}
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('augment-gp.championship.v1') ?? 'null')?.state?.results.length ?? null);
async function seasonFlow() {
  await page.goto(base + 'season.html#new'); await press(page.getByRole('button', { name: '시즌 생성' })); await press(page.getByRole('button', { name: '1전 경기 소개' })); await press(page.getByRole('button', { name: '경기 시작' }));
  await page.waitForURL(/seasonRound=1/); await awaitRace(page);
  const first = await selectionLeave(); assert.match(await first.sheet.innerText(), /저장된 지점부터/); await press(first.sheet.getByRole('button', { name: '시즌 일정으로' })); await page.waitForURL(/season\.html/);
  const enter = async () => { await page.goto(base + 'season.html'); await press(page.getByRole('button', { name: /^이어하기/ })); await press(page.getByRole('button', { name: '1전 경기 소개' })); await press(page.getByRole('button', { name: /경기 (이어하기|시작)/ })); await page.waitForURL(/seasonRound=1/); await awaitRace(page); await page.locator('#race-augment-overlay #leave').waitFor(); };
  await enter(); assert.equal(await offer(), first.before, tag + ' 나갔다 와도 같은 후보'); ok('시즌: 증강 선택 중 나갔다 와도 후보·리롤 그대로');
  // 리롤을 쓴 뒤 나가도 되돌아가거나 다시 뽑히지 않는다
  await press(page.locator('#race-augment-overlay .roll').first()); await page.waitForFunction((n) => window.__agp3d.snapshot().raceSelection.remainingRerolls === n, (await snap(page)).raceSelection.remainingRerolls === 4 ? 3 : (await snap(page)).raceSelection.remainingRerolls);
  await page.waitForFunction(() => document.querySelector('[data-checkpoint-state]')?.dataset.checkpointState === 'saved'); await page.waitForTimeout(700); const rolled = await offer();
  await press(page.locator('#race-augment-overlay #leave')); await press(page.locator('#race-augment-overlay #dialog').getByRole('button', { name: '메인 메뉴' })); await home();
  await enter(); assert.equal(await offer(), rolled, tag + ' 리롤 뒤에도 같은 후보·남은 리롤'); ok('시즌: 리롤 뒤 앱 홈에 다녀와도 후보·남은 리롤 그대로');
  await chooseCard(page, 'click'); await segment(page, 300); await pauseToHome(/저장된 랩 시작 지점부터 이어갈 수 있습니다/); assert.equal(await saved(), 0); ok('시즌: 정지 → 확인 → 앱 홈');
}
async function seasonFinish() {
  await page.goto(base + 'season.html#new'); await press(page.getByRole('button', { name: '시즌 생성' })); await press(page.getByRole('button', { name: '1전 경기 소개' })); await press(page.getByRole('button', { name: '경기 시작' })); await awaitRace(page);
  // 저장이 끝나기 전에 나가는 버튼이 한 번이라도 보이는지 화면이 바뀔 때마다 기록한다
  await page.evaluate(() => { window.__early = []; const see = () => { const n = JSON.parse(localStorage.getItem('augment-gp.championship.v1') ?? 'null')?.state?.results.length; for (const q of ['#race-results-home', '#race-results-dock-home']) if (n === 0 && document.querySelector(q)?.getClientRects().length) window.__early.push(q); requestAnimationFrame(see); }; see(); });
  await driveToFinish(page, 'click'); await page.waitForTimeout(200);
  if (!await results().count() && !await saved()) { await openResults(); assert.match(await results().innerText(), /시즌 점수를 저장한 뒤 나갈 수 있어요|경기 결과/); }
  await results().locator('tbody tr').nth(7).waitFor({ timeout: 90000 }); await page.locator('#race-results-home:visible').waitFor({ timeout: 30000 });
  assert.equal(await saved(), 1); assert.deepEqual(await page.evaluate(() => window.__early), [], '저장 전에는 나가는 버튼이 없다'); assert.equal(await page.locator('#race-results-courses').count(), 0); await shot('season-results');
  await press(page.locator('#race-results-home')); await home(); assert.equal(await saved(), 1); ok('시즌: 완주 → 결과 저장 → 앱 홈 (저장 전 나가기 버튼 없음, 점수 1경기 저장)');
}
/** 옵션 없는 첫 주소와 뒤로 가기, 옵션 있는 기존 주소 */
async function rootFlow() {
  const asked = []; page.on('request', (r) => asked.push(r.url())); await page.goto(base + 'career.html'); await page.goto(base); await home();
  assert.equal(new URL(page.url()).pathname, BASE + 'app.html'); assert.ok(!asked.some((u) => /js\/main\.js|vendor\/three|js\/ui\/view3d\.js/.test(u)), '2D·3D 게임을 내려받지 않는다');
  await page.goBack(); await page.waitForURL(/career\.html/); await page.goForward(); await home(); await page.goto(base + 'index.html'); await home(); ok('첫 주소 → 앱 홈, 뒤로 가기 한 번에 이전 화면');
  for (const [q, want] of [['?race=1', 'race'], ['?solo=1', 'solo'], ['?check=input', 'input'], ['?round=3&diff=hard', 'race']]) {
    await page.goto(base + q); await page.waitForFunction((w) => { const s = window.__agp?.snapshot(); return s && (w === 'input' || s.loaded); }, want); const s = await page.evaluate(() => window.__agp.snapshot()); assert.equal(want === 'race' ? s.race?.cars.length : want === 'solo' ? s.solo : s.mode, want === 'race' ? 8 : want === 'solo' ? true : 'input', q); assert.equal(new URL(page.url()).search, q);
  }
  ok('?race=1 · ?solo=1 · ?check=input · ?round=3&diff=hard 는 기존 2D 화면 그대로');
}
async function run(size, name, flow, autopilot = true) {
  tag = `${size} ${input === 'touch' ? '터치' : '키보드'} ${name}`; const context = await open(size, autopilot);
  try { await flow(); } catch (e) { await page.screenshot({ path: (shots ?? '/tmp') + '/menu-flow-fail.png' }).catch(() => {}); throw new Error(tag + ' 실패 ' + page.url().replace(base, './') + '\n' + (e.stack ?? e)); }
  await context.close();
}
try {
  for (const size of SIZES) for (input of INPUTS) {
    if (PARTS.includes('stop')) await run(size, 'stop', stopFlows);
    // 10랩 완주는 휴대폰 터치와 PC 키보드에서 한 번씩 한다 (결과 창은 그 안에서 네 크기로 본다)
    const long = size === '844x390' && input === 'touch' || size === '1366x768' && input === 'keys';
    if (long && PARTS.includes('finish')) await run(size, 'finish', finishFlow);
    if (long && PARTS.includes('season')) await run(size, 'season', seasonFlow, false);
    if (long && PARTS.includes('season-finish')) await run(size, 'season-finish', seasonFinish);
    if (long && PARTS.includes('root')) await run(size, 'root', rootFlow);
  }
  assert.deepEqual(errors, []); console.log('PASS 화면 이동', SIZES.join(' '), INPUTS.join(' '), PARTS.join(' '));
} finally { await browser.close(); server.close(); }
