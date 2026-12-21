// P1 터치 조작 버튼 입력 고착 (사용자 실기기 iPhone·iPad, 2026-12-16) 브라우저 검사 (Chromium).
// - 손가락 입력은 CDP 터치 이벤트(실제 터치 이벤트 경로: PointerEvent + TouchEvent)로 보낸다. 실기기 손가락 입력은 아니다.
// - 'pointerup·lostpointercapture 누락'은 window 붙잡기 단계에서 그 이벤트를 막아 흉내 낸다(터치 이벤트는 그대로 간다).
// - 버튼 색(.on)뿐 아니라 입력값(steer·throttle·brake)과 다음 물리 계산에 실린 입력 프레임(frameInput)까지 확인한다.
// - Chromium 결과는 iOS Safari 실기기 해결 판정을 대신하지 않는다.
// 실행: node tests/touch-stuck.check.mjs
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'} - ${name}${detail ? ` (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const exe=process.env.AGP_CHROMIUM;
const browser = await chromium.launch(exe?{executablePath:exe,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:undefined);
const errors = [];

async function open(query, snapName) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  // 해제 이벤트 누락 흉내 장치: 페이지 코드보다 먼저 window 붙잡기 단계에 단다(게임의 window touchend 안전망보다 먼저 막을 수 있게)
  await ctx.addInitScript(() => {
    window.__blk = new Set();
    for (const t of ['pointerup', 'lostpointercapture', 'pointercancel', 'touchend']) window.addEventListener(t, (e) => { if (window.__blk.has(t)) e.stopImmediatePropagation(); }, true);
  });
  if(process.env.AGP_INPUT_ONE_FRAME==='1'&&snapName==='__agp3d'){
    await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
      const response=await route.fetch(),source=await response.text(),draw='    scene.frame(dt, rearViewFrame(now));';
      if(source.split(draw).length!==2)throw Error('Expected exactly one renderer call');
      const body=source.replace(draw,'    if(!window.__qaFirstInputFrame){window.__qaFirstInputFrame=true;scene.frame(dt,rearViewFrame(now));}');
      await route.fulfill({response,body});
    });
  }
  await page.goto(`${origin}${BASE}${query}`);
  const cdp = await ctx.newCDPSession(page);
  const snap = () => page.evaluate((n) => (window[n] ? window[n].snapshot() : null), snapName);
  // 진단 창구 모양을 하나로: { input, pointers, frameInput, tick, paused, diag }
  const state = async () => {
    const s = await snap();
    if (!s) return null;
    const d = s.drive && snapName === '__agp3d' ? s.drive : s;
    const on = await page.evaluate(() => [...document.querySelectorAll('#pads [data-control].on')].map((e) => e.dataset.control).sort().join(','));
    return { input: d.input, pointers: d.pointers, frameInput: snapName === '__agp3d' ? d.frameInput : d.lastFrame && { steer: d.lastFrame.steer, throttle: d.lastFrame.throttle, brake: d.lastFrame.brake }, tick: snapName === '__agp3d' ? d.tick : s.tick, paused: d.paused, portrait: d.portrait, diag: d.touchDiag || { synced: NaN, touches: NaN, lastRelease: {} }, on, raw: s };
  };
  const waitFor = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const s = await state(); if (s && fn(s)) return s; if (Date.now() > end) return s; await wait(40); } };
  const center = async (c, dx = 0) => { const r = await page.locator(`#pads [data-control="${c}"]`).boundingBox(); return { x: r.x + r.width / 2 + dx, y: r.y + r.height / 2 }; };
  const P = {
    left: { ...(await center('left')), id: 1 }, right: { ...(await center('right')), id: 2 },
    brake: { ...(await center('brake')), id: 3 }, throttle: { ...(await center('throttle')), id: 4 },
    throttle2: { ...(await center('throttle', 12)), id: 5 }, left2: { ...(await center('left', 8)), id: 6 },
    throttle3: { ...(await center('throttle', -12)), id: 7 },
  };
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  // CDP: touchStart·touchMove 는 닿아 있는 손가락 전체를, touchEnd 는 떼는 손가락만 받는다 (확인: 남은 손가락을 넘기면 그 손가락이 떨어진다)
  const held = new Map();
  const down = async (...names) => { for (const n of names) { held.set(n, P[n]); await touch('touchStart', [...held.values()]); } };
  const up = async (...names) => { for (const n of names) { const p = held.get(n); held.delete(n); await touch('touchEnd', [p]); } };
  const move = async (name, dx, dy) => { const p = held.get(name); held.set(name, { ...p, x: p.x + dx, y: p.y + dy }); await touch('touchMove', [...held.values()]); };
  const cancelAll = async () => { held.clear(); await touch('touchCancel', []); };
  // pointerup·lostpointercapture(·pointercancel) 누락 흉내: window 붙잡기 단계에서 막는다
  // 누락 흉내: 고른 이벤트를 window 붙잡기 단계에서 막는다 (기본 pointerup·lostpointercapture, touchend 는 따로 고를 때만)
  const block = (on, types = ['pointerup', 'lostpointercapture']) => page.evaluate(({ on, types }) => {
    window.__blk.clear();
    if (on) for (const t of types) window.__blk.add(t);
  }, { on, types });
  const settle = () => page.evaluate(() => new Promise((r) => setTimeout(r, 30))); // 해제 안전망(setTimeout 0) 뒤
  // 다음 물리 계산에 실린 입력: 계산 순번이 2 넘게 지나간 뒤의 입력 프레임
  const nextFrame = async () => { const t0 = (await state()).tick; return waitFor((s) => s.tick >= t0 + 2 || s.paused, 3000); };
  return { ctx, page, state, waitFor, down, up, move, cancelAll, block, settle, nextFrame, held, touch, P };
}
const IN = (s) => `${s.input.steer}/${s.input.throttle}/${s.input.brake}`;
const FR = (s) => (s.frameInput ? `${s.frameInput.steer}/${s.frameInput.throttle}/${s.frameInput.brake}` : '-');
const is = (s, steer, throttle, brake) => s.input.steer === steer && s.input.throttle === throttle && s.input.brake === brake;
const frameIs = (s, steer, throttle, brake) => s.frameInput && s.frameInput.steer === steer && s.frameInput.throttle === throttle && s.frameInput.brake === brake;
const EXPECT = { left: [-1, 0, 0], right: [1, 0, 0], throttle: [0, 1, 0], brake: [0, 0, 1] };

try {
  // ===== 3D 실제 주행 (?view=3d&drive=1) =====
  const T = await open('?view=3d&drive=1', '__agp3d');
  let s = await T.waitFor((x) => x.raw.status === 'running' && x.raw.drive);
  check('3D 주행 화면 준비', !!(s && s.raw.drive), s && s.raw.status);

  // 1) 버튼 4종 각각 5번 누르고 떼기
  for (const c of ['left', 'right', 'throttle', 'brake']) {
    let ok = true, last = '';
    for (let k = 0; k < 5; k++) {
      await T.down(c); s = await T.nextFrame();
      ok &&= is(s, ...EXPECT[c]) && frameIs(s, ...EXPECT[c]) && s.on === c && s.pointers === 1;
      await T.up(c); s = await T.nextFrame();
      ok &&= is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.on === '' && s.pointers === 0;
      last = `${IN(s)} 프레임 ${FR(s)}`;
    }
    check(`버튼 ${c}: 5번 누르고 떼기 — 누르면 값·색·물리 입력, 떼면 모두 0`, ok, last);
  }

  // 2) 두 손 조합과 해제 순서
  for (const [a, b] of [['throttle', 'left'], ['throttle', 'right'], ['brake', 'left'], ['brake', 'right']]) {
    const steer = b === 'left' ? -1 : 1, th = a === 'throttle' ? 1 : 0, br = a === 'brake' ? 1 : 0;
    await T.down(a, b); s = await T.nextFrame();
    const both = is(s, steer, th, br) && frameIs(s, steer, th, br) && s.pointers === 2;
    await T.up(b); s = await T.nextFrame();
    const steerOff = is(s, 0, th, br) && frameIs(s, 0, th, br) && s.on === a;
    await T.up(a); s = await T.nextFrame();
    const allOff = is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.pointers === 0;
    await T.down(b, a); await T.up(a); s = await T.nextFrame();
    const pedalOff = is(s, steer, 0, 0) && frameIs(s, steer, 0, 0) && s.on === b;
    await T.up(b); s = await T.nextFrame();
    check(`${a}+${b}: 동시 입력, 조향 먼저 떼면 조향만 0, 페달 먼저 떼면 페달만 0`, both && steerOff && allOff && pedalOff && is(s, 0, 0, 0), `${both}/${steerOff}/${allOff}/${pedalOff}`);
  }

  // 3) 빠른 좌우 전환 (겹쳐 누르기 포함)
  for (let k = 0; k < 10; k++) { await T.down('left'); await T.up('left'); await T.down('right'); await T.up('right'); }
  s = await T.nextFrame();
  const fast1 = is(s, 0, 0, 0) && s.pointers === 0;
  await T.down('left'); await T.down('right'); s = await T.nextFrame();
  const overlap = is(s, 0, 0, 0) && s.on === 'left,right';
  await T.up('left'); s = await T.nextFrame();
  const swap = is(s, 1, 0, 0) && frameIs(s, 1, 0, 0);
  await T.up('right'); s = await T.nextFrame();
  check('빠른 좌우 전환 10번 뒤 0, 겹쳐 누르면 조향 0, 왼쪽만 떼면 오른쪽 1', fast1 && overlap && swap && is(s, 0, 0, 0), `${fast1}/${overlap}/${swap}`);

  // 4) 버튼 밖으로 밀고 나가 떼기
  await T.down('throttle', 'left'); await T.move('left', 0, -260); s = await T.nextFrame();
  const outHeld = is(s, -1, 1, 0);
  await T.up('left'); s = await T.nextFrame();
  const outOff = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0);
  await T.up('throttle'); s = await T.nextFrame();
  check('버튼 밖으로 밀고 나가도 누름 유지, 밖에서 떼면 그 버튼만 해제', outHeld && outOff && is(s, 0, 0, 0), `${outHeld}/${outOff}`);

  // 5) 같은 버튼에 두 손가락
  await T.down('throttle', 'throttle2'); s = await T.nextFrame();
  const two = s.pointers === 2 && is(s, 0, 1, 0);
  await T.up('throttle'); s = await T.nextFrame();
  const one = s.pointers === 1 && is(s, 0, 1, 0) && frameIs(s, 0, 1, 0);
  await T.up('throttle2'); s = await T.nextFrame();
  check('같은 버튼 두 손가락: 하나 떼도 가속 유지, 둘 다 떼면 0', two && one && is(s, 0, 0, 0) && s.pointers === 0, `${two}/${one}`);

  // 6) pointerup·lostpointercapture 누락 흉내 (Codex 재현 조건)
  let syncedBefore = (await T.state()).diag.synced;
  await T.down('left'); await T.block(true); await T.up('left'); await T.settle(); s = await T.nextFrame();
  check('누락 흉내: 조향 손가락의 pointerup·lostpointercapture 가 안 와도 실제 활성 터치 0 → 조향 0·색 꺼짐·물리 입력 0', is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.on === '' && s.pointers === 0 && s.diag.synced === syncedBefore + 1 && s.diag.lastRelease.via === 'touch-sync',
    `${IN(s)} 프레임 ${FR(s)} 활성 터치 ${s.diag.touches} 안전망 ${s.diag.synced - syncedBefore}`);
  await T.down('throttle', 'left'); await T.up('left'); await T.settle(); s = await T.nextFrame();
  const keepTh = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0) && s.on === 'throttle' && s.pointers === 1;
  await T.up('throttle'); await T.settle(); s = await T.nextFrame();
  check('누락 흉내 + 멀티터치: 가속을 누른 채 조향만 떼면 조향만 해제(가속 유지), 가속도 떼면 0', keepTh && is(s, 0, 0, 0) && s.pointers === 0, `가속 유지 ${keepTh}`);
  await T.down('throttle', 'throttle2'); await T.up('throttle'); await T.settle(); s = await T.nextFrame();
  const sameKeep = is(s, 0, 1, 0) && s.pointers === 1;
  await T.up('throttle2'); await T.settle(); s = await T.nextFrame();
  check('누락 흉내 + 같은 버튼 두 손가락: 하나 떼면 가속 유지(기록 1개), 둘 다 떼면 0', sameKeep && is(s, 0, 0, 0) && s.pointers === 0, `${sameKeep}`);
  await T.block(true, ['pointerup', 'lostpointercapture', 'pointercancel']);
  await T.down('brake', 'right'); await T.cancelAll(); await T.settle(); s = await T.nextFrame();
  check('누락 흉내: pointercancel 까지 안 와도 touchcancel(활성 터치 0)로 모두 해제', is(s, 0, 0, 0) && s.pointers === 0 && s.on === '', IN(s));
  await T.block(false);
  // 같은 버튼 다시 누르기 (v0.2.45 수정): 첫 손가락의 해제 이벤트(pointerup·lostpointercapture·touchend)를 실제로 모두 누락시켜
  // 옛 기록이 남은 상태를 만든 뒤, 새 손가락 번호로 같은 버튼을 다시 눌렀다 뗀다
  await T.block(true, ['pointerup', 'lostpointercapture', 'touchend']); await T.down('left'); await T.up('left'); await T.settle(); await T.block(false);
  s = await T.nextFrame();
  const leftStuck = is(s, -1, 0, 0) && s.pointers === 1; // 누락이 실제로 일어났다 (손가락 없이 조향 −1 이 남음)
  await T.down('left2'); await T.settle(); s = await T.nextFrame();
  const rePress = is(s, -1, 0, 0) && frameIs(s, -1, 0, 0) && s.pointers === 1; // 새 손가락만 남고 옛 기록은 지워짐
  await T.up('left2'); await T.settle(); s = await T.nextFrame();
  check('해제 이벤트가 모두 누락된 뒤 새 손가락 번호로 같은 버튼을 다시 눌렀다 떼면 입력·색·물리 입력 0 (옛 입력 남지 않음)',
    leftStuck && rePress && is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.pointers === 0 && s.on === '', `누락 재현 ${leftStuck}, 다시 누름 기록 1개 ${rePress}, 뗀 뒤 ${IN(s)} 프레임 ${FR(s)}`);

  // 6b) 독립 검수 P3 (v0.2.45): 자동 가속 끔, 첫 손가락으로 가속을 누른 채 정지·재개 → 첫 손가락은 그대로 두고
  //     둘째 손가락으로 같은 버튼을 눌렀다 뗀다. 둘째 손가락의 pointerup·lostpointercapture 만 누락, touchend 는 전달
  {
    const s0 = await T.state();
    await T.down('throttle'); await T.page.keyboard.press('Escape'); await T.waitFor((x) => x.paused, 2000);
    await T.page.keyboard.press('Escape'); await T.waitFor((x) => !x.paused, 2000);
    await T.down('throttle2'); await T.settle(); s = await T.nextFrame();
    const pressed2 = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0) && s.on === 'throttle';
    await T.block(true); await T.up('throttle2'); await T.settle(); await T.block(false); s = await T.nextFrame();
    const released2 = is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.on === '' && s.pointers === 0;
    await T.up('throttle'); await T.settle(); s = await T.nextFrame();
    check('[P3] 가속 누른 채 정지·재개 → 첫 손가락 유지, 둘째 손가락(해제 포인터 이벤트 누락, touchend 전달)을 떼면 가속 색·입력·다음 물리 프레임 0',
      !s0.raw.drive.autoAccel && pressed2 && released2 && is(s, 0, 0, 0), `자동 가속 ${s0.raw.drive.autoAccel}, 누름 ${pressed2}, 둘째 뗀 뒤 ${released2}`);
    // 같은 순서에서 정상 해제(누락 없음)도 0
    await T.down('throttle'); await T.page.keyboard.press('Escape'); await T.waitFor((x) => x.paused, 2000);
    await T.page.keyboard.press('Escape'); await T.waitFor((x) => !x.paused, 2000);
    await T.down('throttle2'); await T.up('throttle2'); await T.settle(); s = await T.nextFrame();
    const normal = is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.on === '';
    // 재개 뒤 새 손가락 둘이 같은 버튼: 하나를 (누락으로) 떼도 마지막 손가락이 남아 있으면 유지
    await T.down('throttle2', 'throttle3'); await T.block(true); await T.up('throttle2'); await T.settle(); await T.block(false); s = await T.nextFrame();
    const keepLast = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0) && s.pointers === 1;
    await T.up('throttle3'); await T.settle(); s = await T.nextFrame();
    const after = is(s, 0, 0, 0) && s.pointers === 0;
    await T.up('throttle'); await T.settle(); s = await T.nextFrame();
    check('[P3] 같은 순서 정상 해제도 0, 재개 뒤 새 두 손가락은 마지막 손가락이 남아 있으면 가속 유지, 첫 손가락을 떼도 0',
      normal && keepLast && after && is(s, 0, 0, 0) && s.pointers === 0, `${normal}/${keepLast}/${after}`);
  }

  // 7) touchcancel 과 pointercancel 중복 처리
  syncedBefore = (await T.state()).diag.synced;
  await T.down('throttle', 'left'); await T.cancelAll(); await T.settle(); s = await T.nextFrame();
  check('touchcancel·pointercancel 이 함께 와도 한 번만 해제(안전망이 따로 지울 것 없음), 입력 0', is(s, 0, 0, 0) && s.pointers === 0 && s.diag.synced === syncedBefore, `안전망 ${s.diag.synced - syncedBefore}`);

  // 8) 장시간 정상 입력 유지 (실제 6초 + 그 사이 다른 손가락 터치로 안전망이 여러 번 돌아도 유지)
  await T.down('throttle', 'left');
  const t0 = (await T.state()).tick;
  for (let k = 0; k < 6; k++) { await wait(1000); await T.down('brake'); await T.up('brake'); }
  await T.settle(); s = await T.nextFrame();
  check('장시간(6초) 가속+조향 유지: 다른 손가락이 여러 번 눌렀다 떼도(안전망 6번 이상) 그대로', is(s, -1, 1, 0) && frameIs(s, -1, 1, 0) && s.pointers === 2 && s.tick - t0 > 200, `${IN(s)} 계산 ${s.tick - t0}회`);
  await T.up('left', 'throttle'); await T.settle();

  // 9) 입력 중 정지·재개
  await T.down('throttle'); await T.page.keyboard.press('Escape'); s = await T.waitFor((x) => x.paused, 2000);
  check('입력 중 정지: 터치 입력 비움(정지 중 남지 않음)', s.paused && is(s, 0, 0, 0) && s.pointers === 0 && s.on === '', IN(s));
  await T.page.keyboard.press('Escape'); s = await T.waitFor((x) => !x.paused, 2000); s = await T.nextFrame();
  const resumedZero = is(s, 0, 0, 0) && frameIs(s, 0, 0, 0);
  await T.up('throttle'); await T.settle(); s = await T.nextFrame();
  check('재개 뒤 정지 전 손가락은 이어지지 않고, 그 손가락을 떼도 문제 없음', resumedZero && is(s, 0, 0, 0) && s.pointers === 0, `${resumedZero}`);
  await T.down('throttle'); s = await T.nextFrame();
  check('재개 뒤 새로 누르면 정상 입력', is(s, 0, 1, 0) && frameIs(s, 0, 1, 0));
  await T.up('throttle'); await T.settle();

  // 10) 화면 회전·백그라운드·페이지 이탈
  await T.down('throttle', 'right');
  await T.page.setViewportSize({ width: 820, height: 1180 });
  s = await T.waitFor((x) => x.portrait, 3000);
  check('입력 중 세로로 회전: 입력·손가락 기록 0', s.portrait && is(s, 0, 0, 0) && s.pointers === 0, IN(s));
  await T.page.setViewportSize({ width: 1180, height: 820 }); await T.waitFor((x) => !x.portrait, 3000);
  await T.up('right', 'throttle'); await T.settle();
  await T.page.keyboard.press('Escape'); await T.waitFor((x) => !x.paused, 2000); // 회전으로 정지됨 → 재개
  await T.down('brake', 'left');
  await T.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  s = await T.state();
  const hid = is(s, 0, 0, 0) && s.pointers === 0;
  await T.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await T.up('left', 'brake'); await T.settle();
  await T.down('throttle'); await T.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  s = await T.state();
  const ph = is(s, 0, 0, 0) && s.pointers === 0;
  await T.up('throttle'); await T.settle();
  await T.down('left'); await T.page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  s = await T.state();
  const ps = is(s, 0, 0, 0) && s.pointers === 0;
  await T.up('left'); await T.settle();
  check('백그라운드(탭 숨김)·페이지 이탈(pagehide)·복귀(pageshow) 때 입력·기록 0', hid && ph && ps, `${hid}/${ph}/${ps}`);

  // 11) 자동 가속 켬/끔 회귀 + 키보드와 간섭 없음
  await T.page.click('#view3d-auto'); s = await T.nextFrame();
  const autoOn = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0);
  await T.down('brake'); s = await T.nextFrame();
  const autoBrake = is(s, 0, 0, 1);
  await T.block(true); await T.up('brake'); await T.settle(); await T.block(false); s = await T.nextFrame();
  const autoBack = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0) && s.pointers === 0;
  await T.page.click('#view3d-auto'); s = await T.nextFrame();
  check('자동 가속 켬: 가속 1, 브레이크 누르면 제동, (해제 누락이어도) 떼면 다시 가속, 끄면 0', autoOn && autoBrake && autoBack && is(s, 0, 0, 0), `${autoOn}/${autoBrake}/${autoBack}`);
  await T.page.keyboard.down('KeyW');
  await T.down('left'); await T.block(true); await T.up('left'); await T.settle(); await T.block(false); s = await T.nextFrame();
  const kb = is(s, 0, 1, 0) && frameIs(s, 0, 1, 0);
  await T.page.keyboard.up('KeyW'); s = await T.nextFrame();
  check('키보드 W 를 누른 채 터치 안전망이 돌아도 키보드 가속은 그대로, 키를 떼면 0', kb && is(s, 0, 0, 0), IN(s));
  const d = (await T.state()).diag;
  check('진단 창구(검사용 snapshot): 활성 포인터·터치 수·최근 해제·안전망 횟수', d && typeof d.pointers === 'number' && typeof d.touches === 'number' && d.lastRelease && d.synced > 0, JSON.stringify(d));
  const infoText = await T.page.evaluate(() => document.getElementById('view3d-info-body')?.textContent || document.body.innerText);
  check('일반 화면에는 터치 진단 글자를 넣지 않음', !/활성 터치|touch-sync|안전망/.test(infoText));
  await T.ctx.close();

  // ===== 2D 단독 주행 (?solo=1): 같은 입력 부품 =====
  const D = await open('?solo=1', '__agp');
  s = await D.waitFor((x) => x.raw.loaded);
  await D.down('throttle', 'left'); await D.block(true); await D.up('left'); await D.settle(); s = await D.nextFrame();
  const d2keep = is(s, 0, 1, 0) && s.pointers === 1 && s.on === 'throttle';
  await D.up('throttle'); await D.settle(); await D.block(false); s = await D.nextFrame();
  check('2D: 해제 누락 흉내에서도 조향만 해제·가속 유지, 모두 떼면 0 (색·물리 입력 포함)', d2keep && is(s, 0, 0, 0) && s.pointers === 0 && s.on === '' && frameIs(s, 0, 0, 0), `${d2keep} ${IN(s)} 프레임 ${FR(s)}`);
  {
    await D.down('throttle'); await D.page.keyboard.press('Escape'); await D.waitFor((x) => x.paused, 2000);
    await D.page.keyboard.press('Escape'); await D.waitFor((x) => !x.paused, 2000);
    await D.down('throttle2'); await D.settle(); s = await D.nextFrame();
    const p2 = is(s, 0, 1, 0) && s.on === 'throttle';
    await D.block(true); await D.up('throttle2'); await D.settle(); await D.block(false); s = await D.nextFrame();
    const r2 = is(s, 0, 0, 0) && frameIs(s, 0, 0, 0) && s.on === '' && s.pointers === 0;
    await D.up('throttle'); await D.settle();
    check('2D [P3]: 가속 누른 채 정지·재개 → 둘째 손가락(해제 포인터 이벤트 누락) 떼면 가속 색·입력·물리 입력 0', p2 && r2, `${p2}/${r2} ${IN(s)} 프레임 ${FR(s)}`);
  }
  await D.down('right'); await D.page.keyboard.press('Escape'); s = await D.waitFor((x) => x.paused, 2000);
  check('2D: 입력 중 정지하면 터치 입력 0', s.paused && is(s, 0, 0, 0) && s.pointers === 0, IN(s));
  await D.up('right'); await D.page.keyboard.press('Escape');
  await D.ctx.close();
} catch (e) {
  check('검사 실행 중 오류 없음', false, String(e && e.stack || e));
} finally {
  await browser.close();
  server.close();
}
check('콘솔 오류 0', errors.length === 0, errors.slice(0, 3).join(' | '));
const pass = results.filter(Boolean).length;
console.log(`\n${results.length}개 중 ${pass}개 통과`);
process.exit(pass === results.length ? 0 : 1);
