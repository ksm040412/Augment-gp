// QA-only, same-origin subpath. No production race state/points are injected.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const p=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(30000);
  await p.goto(base+'season.html');
  const href=await p.evaluate(async()=>{
    const {createChampionship}=await import('./js/sim/championship.js');
    const {saveChampionshipLocked}=await import('./js/ui/championship-storage.js');
    const {championshipRaceHref}=await import('./js/ui/championship-race.js');
    const state=createChampionship({id:'browser-season',seed:93,difficulty:'hard'});
    if(!(await saveChampionshipLocked(state,{expectedState:null})).ok)throw Error('fixture save');
    return championshipRaceHref(state);
  });
  await p.goto(new URL(href,base).href,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__agp3d?.snapshot().raceSelection?.offer || window.__agp3d?.snapshot().reason);
  const loaded=await p.evaluate(()=>{
    const st=__agp3d.snapshot();
    return {version:st.version,reason:st.reason,catalog:st.ag07?.catalogSize,offer:st.raceSelection?.offer?.candidates,
      setup:st.drive?.race?.setup,blockStep:__agp3d.setFrameStep(100),blockScript:__agp3d.playInputs([{throttle:1}])};
  });
  assert.equal(loaded.reason,null,JSON.stringify(loaded));assert.equal(loaded.catalog,32);
  assert.equal(loaded.offer.length,3);assert.equal(loaded.setup.difficulty,'hard');assert.equal(loaded.blockStep,null);assert.equal(loaded.blockScript,null);
  console.log('PASS: canonical season reaches real Harbor selector (3 legal cards, 32-card catalog); physics test inputs disabled');
  const wrong=new URL(href,base);wrong.searchParams.set('round','3');
  await p.goto(wrong.href);await p.waitForFunction(()=>window.__agp3d?.snapshot().reason==='championship');
  const savedRounds=()=>p.evaluate(async()=>(await import('./js/ui/championship-storage.js')).readChampionship().state.results.length);
  assert.equal(await savedRounds(),0);
  console.log('PASS: mismatching round rejected before WebGL, no result written');
  const stale=(await readFile(new URL('../js/ui/race-results.js',import.meta.url),'utf8'))
    .replace('createRaceResultsView.championshipVersion=1;','');
  await p.route(url=>url.pathname.endsWith('/js/ui/race-results.js'),r=>r.fulfill({contentType:'text/javascript',body:stale}));
  await p.goto(new URL(href,base).href);
  await p.waitForFunction(()=>window.__agp3d?.snapshot().reason==='championship-rules');
  assert.equal(await savedRounds(),0);
  console.log('PASS: stale result view fails closed; no season points assigned');
  await p.unrouteAll();
  const saveBytes=()=>p.evaluate(()=>({
    season:localStorage.getItem('augment-gp.championship.v1'),
    laps:Object.keys(localStorage).filter(k=>k.startsWith('augment-gp.championship.checkpoint.'))
      .sort().map(k=>[k,localStorage.getItem(k)]),
  }));
  const beforeSingle=await saveBytes();
  await p.goto(base+'?view=3d&race=1&track=harbor-ring&seasonSeed=93&launchSeed=59');
  await p.waitForFunction(()=>window.__agp3d?.snapshot().raceSelection?.offer?.candidates?.length===3);
  assert.equal(await p.locator('#view3d-checkpoint-status').count(),0);
  assert.deepEqual(await saveBytes(),beforeSingle);
  console.log('PASS: actual single race offer stays outside the season and lap stores');
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
