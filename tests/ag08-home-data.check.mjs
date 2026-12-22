// Local Chromium data + navigation integration, separate from real WebGL composition checks.
// GPU unavailable on purpose here: the real shell must remain usable without it.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ROOT } from '../tools/app-files.mjs';
import { browserArgs, openSite } from './helpers/app-site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const site = await openSite({root:ROOT});
const browser = await chromium.launch({...browserArgs,args:[...browserArgs.args,'--disable-webgl']});
const home = 'app.html', url = p => site.url + p;
try {
  const c = await browser.newContext({viewport:{width:1280,height:720},reducedMotion:'reduce'});
  const p = await c.newPage(), errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url(home));
  const select = async key => { await p.locator('[data-hub-menu="'+key+'"]').focus();
    assert.equal(await p.locator('[data-hub-menu].is-selected').getAttribute('data-hub-menu'),key); };
  const txt = async sel => await p.locator(sel).textContent();
  const koreanFirst=await p.evaluate(()=>['#hub-title,#hub-subtitle','#hub-enter-label,#hub-enter-en'].map(pair=>{
    const [ko,en]=document.querySelectorAll(pair);return /[가-힣]/.test(ko.textContent)&&
      Number.parseFloat(getComputedStyle(ko).fontSize)>Number.parseFloat(getComputedStyle(en).fontSize);
  }));assert.deepEqual(koreanFirst,[true,true], 'Korean title / CTA precede and outweigh English');

  assert.equal(await txt('#hub-driver'),'루키 드라이버'); assert.match(await txt('#record'),/0 \/ 10경기/);
  assert.equal(await txt('#lessons'),'0 / 8'); assert.equal(await txt('#hub-title'),'1전 · 하버 링'); assert.equal(await p.locator('#hub-next').count(),0);
  await select('quick'); assert.match(await txt('#record'),/10개 서킷/); assert.equal(await p.locator('#hub-enter').getAttribute('href'),'./ag07.html');
  const fixture=await p.evaluate(async () => {
    const st=await import('./js/ui/championship-storage.js?v=helmet4'), cs=await import('./js/ui/career-storage.js?v=helmet4');
    const sim=await import('./js/sim/championship.js'), {CAREER_RECORD_VERSION}=await import('./js/sim/career.js');
    const prefs=await import('./js/ui/ag07-preferences.js'), ac=(await import('./js/ui/academy-storage.js')).academyStore();
    let s=sim.createChampionship({id:'ag08-home-check',seed:81,difficulty:'hard'});
    const original=s,started=st.saveChampionship(s,{expectedState:null});if(!started.ok)throw Error(started.error);
    const q=sim.upcomingChampionshipRace(s),entries=[10,8,6,5,4,3,2,1].map((points,k)=>({rank:k+1,carId:'car-'+(k+1)%8,
      points,elapsedTime:400+k,bestLap:38+k/10,finishTime:405+k,augments:['C01','L04','R05','C03']}));
    s=sim.recordChampionshipResult(s,{round:q.round,trackId:q.trackId,result:{entries,pointsTotal:39}});
    const stored=st.saveChampionship(s,{expectedState:original}); if(!stored.ok)throw Error(stored.error);
    const data=cs.readCareer().data; data.nickname='검수 드라이버';data.garage.equipped='arctic-white';data.helmets.equipped='polar';
    data.events=[{runId:s.id,round:1,trackId:q.trackId,difficulty:'hard',rank:8,points:1,elapsedMs:407000,bestLapMs:38700,fastestLap:false,
      augments:['C01','L04','R05','C03'],overtakes:3,recordVersion:CAREER_RECORD_VERSION,final:null}];
    localStorage.setItem(cs.CAREER_KEY,JSON.stringify(data));ac.complete(1);ac.skip(2);ac.start(3);prefs.saveAG07Preference('camera','tcam');
    return [st.CHAMPIONSHIP_KEY,cs.CAREER_KEY,prefs.AG07_PREFS_KEY].map(k=>[k,localStorage.getItem(k)]);
  });
  await p.reload();assert.equal(await txt('#hub-driver'),'검수 드라이버');assert.match(await txt('#hub-xp'),/143 XP/);
  assert.equal(await txt('#hub-title'),'2전 · 에어로 필드'); assert.match(await txt('#record'),/1 \/ 10경기 완료 · P8 · 1점/);
  await select('garage');assert.match(await txt('#record'),/ARCTIC WHITE · POLAR/);
  await select('academy');assert.match(await txt('#record'),/1 \/ 8강 수료 · 03 코너 공략/);
  assert.match(await p.locator('#hub-enter').getAttribute('href'),/academy=3$/);
  assert.equal(await p.locator('[data-hub-menu=settings]').count(),0); await p.locator('.settings-link').focus();await p.keyboard.press('Enter');await p.waitForURL('**/season.html#settings');
  assert.ok(await p.getByRole('button',{name:'패치노트 보기'}).isVisible());
  await p.goto(url(home));assert.deepEqual(await p.evaluate(f=>f.map(([k])=>[k,localStorage.getItem(k)]),fixture),fixture);
  const remote=await c.newPage(); await remote.goto(url('app.html'));await p.bringToFront();
  await remote.evaluate(([key])=>{const v=JSON.parse(localStorage.getItem(key));v.nickname='변경된 드라이버';localStorage.setItem(key,JSON.stringify(v));},fixture[1]);
  await p.waitForFunction(()=>document.querySelector('#hub-driver').textContent==='변경된 드라이버');
  await remote.evaluate(([key])=>localStorage.setItem(key,'{broken'),fixture[1]);
  await p.waitForFunction(()=>document.querySelector('#hub-driver').textContent==='기록 확인 필요');await select('garage');
  assert.match(await txt('#record'),/기본 차량 미리보기/);assert.equal(await p.evaluate(k=>localStorage.getItem(k),fixture[1][0]),'{broken');
  await remote.close();await c.close();
  const mobile=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const tp=await mobile.newPage();await tp.goto(url(home));
  assert.equal(await tp.locator('.menu-inspect:visible').count(),0); assert.ok(await tp.locator('#hub-season-summary').isVisible());
  assert.match(await tp.locator('#hub-season-summary').innerText(),/하버 링/);
  // Touch tablets have room to preview without entering, phones open the link directly.
  await tp.setViewportSize({width:1194,height:834});await tp.locator('[data-hub-preview=garage]').tap();assert.equal(tp.url(),url(home));
  assert.match(await tp.locator('#record').innerText(),/리버리 3\/12 · 헬멧 3\/12/);await tp.setViewportSize({width:844,height:390});
  await tp.locator('[data-hub-menu=academy]').tap();await tp.waitForURL('**/academy.html');
  assert.equal(await tp.locator('#academy-lessons a').count(),4);await tp.locator('a[data-app-return][href="./app.html"]').first().tap();
  await tp.waitForURL('**/app.html');assert.equal(await tp.locator('#hub-driver').textContent(),'루키 드라이버');
  assert.deepEqual(errors,[]);await mobile.close();
  console.log('PASS AG08 home: clean/persisted/corrupt, official standing/XP/equipment, cross-tab refresh, one-tap entry/return; Chromium WebGL-disabled fallback (not physical iOS).');
} finally {await browser.close();site.close();}
