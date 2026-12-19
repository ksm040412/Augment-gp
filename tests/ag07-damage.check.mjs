// 차량 파손 시험판 HUD 브라우저 검사 (Chromium). 실행: node tests/ag07-damage.check.mjs
// - &damage=1&damagetest=severe : 시작부터 내 차 4부위 심각 → HUD 보임, 조향 버튼·증강 HUD·기존 HUD 와 겹침 없음(4화면 × 콕핏·T-Cam)
// - &damage=0·주소 없음 : HUD 없음, 스냅샷에 파손 칸 없음(기본 꺼짐)
// - 폐기된 &damagetest=repair: 정상 상태. 손상 시험의 상세도 읽기 전용이고 시간·정비 버튼 없음.
// Chromium 결과는 iPhone·iPad Safari 실기기 확인을 대신하지 않는다. 화면 캡처는 AGP_DAMAGE_SHOTS=폴더 일 때만.
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}${BASE}`;
const browser = await chromium.launch({ executablePath: process.env.AGP_CHROMIUM || undefined, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=user-gesture-required'] });
const SHOTS = process.env.AGP_DAMAGE_SHOTS;
const COURSE = '?view=3d&race=1&art=ag07&track=aero-field&catalog=20&dpr=1&launchSeed=11';
const SCREENS = [
  ['iPhone 667×320', { viewport: { width: 667, height: 320 }, hasTouch: true, isMobile: true }, { top: 0, left: 59, right: 59, bottom: 21 }],
  ['iPhone 844×390', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, { top: 0, left: 47, right: 47, bottom: 21 }],
  ['iPad 1194×834', { viewport: { width: 1194, height: 834 }, hasTouch: true }, null],
  ['PC 1366×768', { viewport: { width: 1366, height: 768 } }, null],
];
async function open(ctxOpts, insets, query) {
  const page = await browser.newPage(ctxOpts);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (insets) { const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets }); }
  await page.goto(base + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const a = window.__agp3d?.snapshot(); return a?.status === 'failed' || (a?.status === 'running' && a.firstFrameMs !== null); }, null, { timeout: 45000 });
  return { page, errors };
}
// 파손 HUD 와 겹치면 안 되는 것: 조향·가속·제동 버튼, 위쪽 버튼 줄, 미니맵·후방 묶음, 보유 증강, 증강 알림, 순위·시간 상자, 계기판
const OVERLAP = (sel) => [...document.querySelectorAll(sel)].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').map((n) => { const r = n.getBoundingClientRect(); return { sel: n.id || n.className || n.tagName, r: [r.left, r.top, r.right, r.bottom] }; });
const AVOID = '#pads button, #view3d-drive button, #view3d-bar button, #view3d-left-hud, .ag06-owned-cards, .ag07-augment-notice, .ag06-timing, .ag06-rank, #view3d-lights, #view3d-dash';

try {
  for (const [name, opts, insets] of SCREENS) {
    for (const cam of ['cockpit', 'tcam']) {
      const { page, errors } = await open(opts, insets, `${COURSE}&cam=${cam}&damage=1&damagetest=severe`);
      await page.waitForSelector('.ag07-damage:not([hidden])', { timeout: 15000 }).catch(() => {});
      const info = await page.evaluate(([avoidSel, overlapSrc]) => {
        const overlapFn = new Function('sel', 'return (' + overlapSrc + ')(sel)');
        const d = document.querySelector('.ag07-damage');
        if (!d || d.hidden) return { shown: false };
        const a = d.getBoundingClientRect();
        const hits = overlapFn(avoidSel).filter((o) => a.left < o.r[2] - 0.5 && a.right > o.r[0] + 0.5 && a.top < o.r[3] - 0.5 && a.bottom > o.r[1] + 0.5).map((o) => o.sel);
        const s = __agp3d.snapshot();
        return { shown: true, rect: [a.left, a.top, a.width, a.height].map(Math.round), place: d.dataset.place, size: d.dataset.size, hits, text: d.innerText.replace(/\s+/g, ' '),
          inside: a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, view: s.view, damaged: s.ag07?.damage?.['car-0']?.damaged };
      }, [AVOID, OVERLAP.toString()]);
      check(`${name} ${cam}: 파손 HUD 보임·화면 안`, info.shown && info.inside && info.damaged === true && info.view === cam, JSON.stringify({ rect: info.rect, place: info.place, size: info.size }));
      check(`${name} ${cam}: 조향 버튼·증강·기존 HUD 와 겹침 없음`, info.shown && info.hits.length === 0, info.hits?.join(','));
      check(`${name} ${cam}: 색 외 글자 표시(기호·단계)`, info.shown && /✕/.test(info.text) && /심각/.test(info.text.replace(/\s/g, '')), info.text?.slice(0, 80));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/damage-${name.replace(/\W+/g, '-')}-${cam}.png` });
      check(`${name} ${cam}: 페이지 오류 없음`, errors.length === 0, errors.join(' | '));
      await page.close();
    }
  }
  // 기본 꺼짐
  for (const q of ['', '&damage=0']) {
    const { page, errors } = await open(SCREENS[2][1], null, `${COURSE}&cam=tcam${q}&damagetest=severe`);
    const s = await page.evaluate(() => ({ node: !!document.querySelector('.ag07-damage'), damage: __agp3d.snapshot().ag07?.damage }));
    check(`파손 꺼짐(${q || '주소 없음'}): HUD·파손 기록 없음 (damagetest 만으로 켜지지 않음)`, !s.node && s.damage === undefined && errors.length === 0);
    await page.close();
  }
  // 예전 즐겨찾기가 남아 있어도 파손이나 수리 능력이 생기지 않는다.
  {
    const { page, errors } = await open(SCREENS[2][1], null, `${COURSE}&cam=tcam&damage=1&damagetest=repair`);
    const car = await page.evaluate(()=>__agp3d.snapshot().ag07?.damage?.['car-0']);
    check('폐기 경로: 시작 파손 없음', car?.damaged === false);
    await page.locator('#view3d-pause').click();
    const panel=page.locator('#ag06-pause-menu .ag07-damage-detail');
    await panel.waitFor();
    check('폐기 경로: 수리·예상 시간 없음', await panel.locator('button').count()===0 && !/수리|정비|타이어/.test(await panel.innerText()));
    check('폐기 경로: 페이지 오류 없음', errors.length===0);
    await page.close();
  }
  {
    const { page, errors } = await open(SCREENS[2][1], null, `${COURSE}&cam=tcam&damage=1&damagetest=front`);
    await page.waitForSelector('.ag07-damage:not([hidden])', { timeout: 15000 });
    await page.locator('#view3d-pause').click();
    const panel=page.locator('#ag06-pause-menu .ag07-damage-detail'); await panel.waitFor();
    const text=await panel.innerText();
    check('파손 상세: 네 부위·실제 그립 손실', ['프론트 윙','리어 윙','사이드포드','서스펜션','코너링 그립'].every(word=>text.includes(word)) && /−[0-9.]+%/.test(text));
    check('파손 상세: 수리 동작·정비 시간 없음', await panel.locator('button').count()===0 && !/수리|정비|타이어/.test(text));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/damage-pause-detail.png` });
    check('파손 상세: 페이지 오류 없음', errors.length===0);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
const fail = results.filter((x) => !x).length;
console.log(`\n파손 HUD 검사: ${results.length - fail}/${results.length} 통과`);
process.exit(fail ? 1 : 0);
