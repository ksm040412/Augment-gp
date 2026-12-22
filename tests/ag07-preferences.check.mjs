// Actual static /Augment-gp/ entry, native mouse/key/touch gestures, and
// Chromium software WebGL. The visibility override is a controlled lifecycle
// event, not a physical app-switch or a physical Safari audio device.
import { menuReady, pick } from './helpers/circuit-menu.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { AG07_PREFS_KEY } from '../js/ui/ag07-preferences.js';
import { BASE,startServer } from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({...(process.env.AGP_CHROMIUM?{executablePath:process.env.AGP_CHROMIUM}:{}),
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=user-gesture-required']});
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const context=await browser.newContext({viewport:{width:667,height:320},hasTouch:true,isMobile:true});
await context.addInitScript(()=>{
  window.qaAudioContexts=0;
  const Original=window.AudioContext;
  if(Original)window.AudioContext=class extends Original{constructor(...a){super(...a);window.qaAudioContexts++;}};
});
const p=await context.newPage(),errors=[],requests=[];
p.setDefaultTimeout(30_000);
p.on('pageerror',e=>errors.push(e.message));
p.on('request',r=>requests.push(r.url()));
const cdp=await context.newCDPSession(p);
await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
const scenario='?view=3d&race=1&seasonSeed=2718&launchSeed=11&dpr=1';
const practice='?view=3d&race=1&track=aero-field&catalog=20&launchSeed=11&dpr=1';
const snap=()=>p.evaluate(()=>__agp3d.snapshot());
const counts=()=>p.evaluate(()=>window.qaAudioContexts);
const saved=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),AG07_PREFS_KEY);
const action=id=>p.locator('#ag06-pause-menu [data-ag06-action="'+id+'"]').filter({visible:true});
const prefs=async values=>{
  const s=await snap();
  for(const [key,value] of Object.entries(values))assert.equal(s.ag06.settings[key],value,key);
  return s;
};
const waitReady=()=>p.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!==null&&
  window.__agp3d?.snapshot().status==='running',null,{timeout:60_000});
const open=async query=>{await p.goto(base+query,{waitUntil:'domcontentloaded'});await waitReady();return await snap();};
const active=()=>p.waitForFunction(()=>__agp3d.snapshot().ag07.audio.playing);
try {
  const fresh=await open(scenario);
  assert.equal(fresh.raceSelection.offer.lap,1);
  assert.equal(fresh.ag07.stage4,true);
  assert.equal(fresh.ag07.catalogSize,32); // v0.2.72 정규: 하버 링 32종 (docs/AG07.md)
  assert.equal(fresh.view,'cockpit');
  assert.equal(fresh.car.pillar.opacity,.25);
  assert.equal((fresh.rearMirror?.frames??0),0);
  await prefs({camera:'cockpit',rearView:true,ag07Sound:true,ag07Volume:'normal'});
  assert.equal(fresh.ag07.audio.context,null);
  assert.equal(await saved(),null);
  await p.evaluate(()=>document.querySelector('#view3d-canvas').dispatchEvent(new MouseEvent('click',{bubbles:true,composed:true})));
  assert.equal(await counts(),0);
  const card=p.locator('#race-augment-overlay .card:not([data-card-id="L03"])').first();
  await card.tap();
  await p.waitForFunction(()=>__agp3d.snapshot().ag07.audio.enabled);
  assert.equal(await counts(),1);
  assert.equal((await snap()).ag07.audio.playing,false,'not while selecting');
  assert.equal((await snap()).ag07.audio.testing,false,'automatic gesture has no test chime');
  await p.locator('#race-augment-overlay #confirm').tap();
  await active();
  await p.waitForFunction(()=>(__agp3d.snapshot().rearMirror?.frames??0)>0);
  assert.equal((await snap()).rearMirror.fps,20);
  assert.equal(await saved(),null,'default unlock did not create a saved choice');
  console.log('native Harbor default + authored lap1 selection: cockpit/25% halo, one sound graph, live rear; no autoplay and no default writes');

  await p.keyboard.press('c');
  await p.waitForFunction(()=>__agp3d.snapshot().view==='tcam');
  assert.equal((await snap()).car.fov,50);
  await p.locator('#view3d-pause').tap();
  assert.equal((await snap()).ag07.audio.playing,false);
  const frozen=(await snap()).drive.tick;
  await action('settings').press('Enter');
  await p.locator('[data-ag06-setting=rearView]').press('Enter');
  await p.locator('[data-ag06-setting=ag07Volume][data-ag06-value=quiet]').press('Enter');
  await p.locator('[data-ag06-setting=ag07Sound]').press('Enter');
  await prefs({camera:'tcam',rearView:false,ag07Sound:false,ag07Volume:'quiet'});
  assert.equal((await snap()).drive.tick,frozen);
  assert.deepEqual(await saved(),{camera:'tcam',rearView:false,ag07Volume:'quiet',ag07Sound:false});
  await p.keyboard.press('Escape');
  await action('resume').press('Enter');
  assert.equal((await snap()).ag07.audio.playing,false);

  let savedEntry=await open(practice);
  assert.equal(savedEntry.view,'tcam');
  assert.equal(savedEntry.car.fov,50);
  await prefs({camera:'tcam',rearView:false,ag07Sound:false});
  await p.keyboard.press('ArrowUp');
  assert.equal(await counts(),0,'explicit sound OFF defeats normal unlock');
  const beforeURL=await saved();
  const urlEntry=await open(practice+'&cam=cockpit&rear=1&sound=1');
  assert.equal(urlEntry.view,'cockpit');
  await prefs({camera:'cockpit',rearView:true,ag07Sound:true,ag07Volume:'quiet'});
  assert.equal(await counts(),0);
  await p.keyboard.press('ArrowUp');
  await active();
  assert.equal(await counts(),1);
  assert.deepEqual(await saved(),beforeURL,'URL and implicit sound unlock do not rewrite choices');
  console.log('native toggle/settings and URL precedence: T-Cam50, rear and sound OFF persisted, URL overrides session only');

  await p.keyboard.down('ArrowLeft');
  await p.waitForFunction(()=>__agp3d.snapshot().drive.input.steer===-1);
  await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  let interrupted=await snap();
  assert.equal(interrupted.status,'hidden');
  assert.equal(interrupted.ag07.audio.playing,false);
  assert.equal(interrupted.drive.input.steer,0);
  await p.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await active();
  assert.equal(await counts(),1);
  assert.equal((await snap()).drive.input.steer,0);
  await p.keyboard.up('ArrowLeft');
  await p.keyboard.down('ArrowLeft');
  await p.waitForFunction(()=>__agp3d.snapshot().drive.input.steer===-1);
  await p.keyboard.up('ArrowLeft');

  await p.locator('#view3d-pause').tap();
  await action('restart').press('Enter');
  await Promise.all([p.waitForEvent('framenavigated'),action('restart-confirm').press('Enter')]);
  await waitReady();
  await prefs({camera:'cockpit',rearView:true,ag07Sound:true});
  assert.equal(await counts(),0,'restarted document still needs fresh activation');
  assert.equal((await snap()).drive.input.steer,0);
  await p.keyboard.press('ArrowUp');
  await active();
  assert.equal(await counts(),1);
  assert.deepEqual(await saved(),beforeURL);
  console.log('native pause/restart + controlled background return: no duplicate graph and no stale steering, preference retained');

  await p.goto(base+'ag07.html');
  await menuReady(p);
  assert.equal(await p.locator('input[name=camera][value=tcam]').isChecked(),true);
  assert.equal((await pick(p,'aero-field')).includes('&cam='),false);
  await p.locator('input[name=camera][value=cockpit]').check();
  assert.match(await pick(p,'aero-field'),/&cam=cockpit/);
  assert.equal((await saved()).camera,'cockpit');

  requests.length=0;
  const ag06=await open(scenario+'&art=ag06&rear=1&sound=1');
  assert.equal(ag06.view,'tcam');
  assert.equal(ag06.ag07,undefined);
  assert.equal(ag06.ag06.settings.rearView,false);
  const solo=await open('?view=3d&drive=1&dpr=1');
  assert.equal(solo.view,'tcam');
  assert.equal(solo.ag07,undefined);
  assert.ok(!requests.some(u=>u.includes('/js/ui/ag07-preferences.js')),'legacy routes do not request AG07 preferences');
  await p.route('**/js/render/3d/ag07-pack.js*',route=>route.abort());
  const fallback=await open(scenario);
  assert.equal(fallback.art,'ag06');
  assert.equal(fallback.view,'tcam');
  assert.equal(fallback.ag06.settings.rearView,false);
  assert.equal(fallback.ag07,undefined);
  assert.equal(await counts(),0);
  assert.deepEqual(errors,[]);
  console.log('course chooser honors stored choice, legacy AG06/solo/fallback unaffected, zero page errors');
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
