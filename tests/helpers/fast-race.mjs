// 검사 전용: 실제 3D 화면에서 내 차를 기본 AI에게 맡기고 다음 증강 선택(또는 완주)까지 계산만 빨리 돌린다.
// 배포 파일은 바꾸지 않는다. 카드 선택·결과 창·메뉴는 실제로 눌러서 지나간다.
const HOOK = `
  window.__fastRace=Object.freeze({
    model:()=>drive,
    segment(limit=Infinity){
      if(selectionHeld()||preparing()||paused||raceEnded())throw Error('멈춘 상태에서는 빨리 돌릴 수 없음');
      let frame=0;drive.hide();drive.show();drive.frame(0,true,true);
      const from=drive.race.tick;
      while(!drive.selection?.held&&!raceEnded()&&drive.race.tick-from<limit&&frame<60000)drive.frame(++frame*1000/60,true,true);
      drive.hide();drive.show();syncSelection();
      return {finished:raceEnded(),held:!!drive.selection?.held,tick:drive.race.tick};
    },
  });
`;
const once = (source, needle) => { if (source.split(needle).length !== 2) throw new Error('검사용 연결 지점이 바뀜: ' + needle); };
/** autopilot 을 끄면 내 차 운전자는 원래대로다. 저장한 랩에서 이어하기처럼 내 입력 기록이 맞아야 하는 검사에 쓴다 */
export async function installFastRace(target, { autopilot = true } = {}) {
  await target.addInitScript((on) => {
    window.__fastRaceProxy = async (drive) => {
      if (!on) return;
      const [{ createAiDriver }, { setDriver }] = await Promise.all(['ai', 'race'].map((n) => import(new URL('./js/sim/' + n + '.js', location.href))));
      setDriver(drive.race, 'car-0', createAiDriver('car-0', drive.race.track), { log: false });
    };
  }, autopilot);
  await target.route((url) => url.pathname.endsWith('/js/ui/view3d.js'), async (route) => {
    const response = await route.fetch(), source = await response.text(), state = '  let drive = null,', start = '    if(drive.selection){';
    once(source, state); once(source, start);
    await route.fulfill({ response, body: source.replace(state, () => HOOK + state).replace(start, () => '    if(new URLSearchParams(location.search).has("race")&&!new URLSearchParams(location.search).has("academy"))await window.__fastRaceProxy(drive);\n' + start) });
  });
}
export const snap = (page) => page.evaluate(() => window.__agp3d.snapshot());
export async function awaitRace(page) {
  await page.waitForFunction(() => { const s = window.__agp3d?.snapshot(); return s?.status === 'failed' || (s?.status === 'running' && s.firstFrameMs !== null); }, null, { timeout: 90000 });
  const s = await snap(page); if (s.status !== 'running') throw new Error('경기 시작 실패 ' + s.reason + ' ' + s.msgBody); return s;
}
/** 증강 선택 화면에서 첫 카드를 고르고 카운트다운이 끝날 때까지 기다린다 */
export async function chooseCard(page, press = 'tap') {
  const ui = page.locator('#race-augment-overlay'), before = (await snap(page)).raceSelection;
  await page.evaluate(() => window.__agp3d.setFrameStep(250)); // 시즌 주소에서는 무시된다(실제 시간)
  await ui.locator('.card:not([data-card-id=L03])').first()[press](); await ui.locator('#confirm')[press]();
  await page.waitForFunction((n) => { const s = window.__agp3d.snapshot(); return s.raceSelection.owned.length === n && !s.raceSelection.offer && !s.raceResume?.holding; }, before.owned.length + 1, { timeout: 60000 });
  await page.evaluate(() => window.__agp3d.setFrameStep(null));
}
export const segment = (page, limit) => page.evaluate((n) => window.__fastRace.segment(n ?? Infinity), limit);
/** 지금부터 내 차가 완주할 때까지: 카드가 나오면 고르고 이어 간다 */
export async function driveToFinish(page, press) {
  for (let i = 0; i < 6; i++) { if ((await snap(page)).raceSelection?.offer) await chooseCard(page, press); if ((await segment(page)).finished) return; }
  throw new Error('완주하지 못함');
}
