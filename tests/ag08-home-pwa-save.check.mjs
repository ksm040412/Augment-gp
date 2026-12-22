// Targeted actual-browser check for the save-button path while the AG08 showroom is live.
// The existing app-update full run can time out under concurrent software rendering;
// this still uses the genuine button, worker installation and interrupted download.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { browserArgs, makeVersion, openSite, status } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const v = makeVersion(), site = await openSite(v), browser = await chromium.launch(browserArgs);
try {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const p = await c.newPage();
  await p.goto(site.url + 'app.html');
  await status(p, /저장 전/);
  await p.waitForFunction(() => document.querySelector('#ag08-showroom').dataset.sceneStatus === 'ready', null, { timeout: 60000 });
  assert.match(await p.locator('#save').innerText(), /오프라인 저장/);
  console.log('OK 실제 홈 장면 준비 및 저장 버튼');
  site.reset(); site.downAfter = 150;
  await p.click('#save');
  await status(p, /저장하지 못했습니다/);
  assert.equal(await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), false);
  site.reset(); await p.click('#save'); await status(p, /오프라인 준비 완료/);
  assert.equal(await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), true);
  console.log('PASS 실제 장면에서 클릭 → 다운로드 중단 및 안전 보존 → 재시도 완료');
  await c.close();
} finally {
  await browser.close(); site.close(); v.remove();
}
