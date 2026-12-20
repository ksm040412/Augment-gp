// Software Chromium against the repository's Pages-subpath test server.
// This is an admission and actual input smoke test, not a performance result.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const errors=[];
  async function makePage(){
    const p=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
    p.on('pageerror',error=>errors.push(error.message));p.setDefaultTimeout(120000);
    // Software renderer: paint the first real world frame but avoid spamming
    // a second GPU pass while we verify only admission/overlay/real inputs.
    await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
      const code=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
      const line='    scene.frame(dt, rearViewFrame(now));';
      assert.equal(code.split(line).length,2);
      return route.fulfill({contentType:'text/javascript',body:code.replace(line,
        '    if(!globalThis.__labPainted){scene.frame(dt,rearViewFrame(now));globalThis.__labPainted=true;}')});
    });
    return p;
  }
  const hub=base+'ai-lab.html';
  async function open(p,policy,label,{draft=false,auto=false}={}){
    await p.goto(hub,{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.querySelector('#circuit')?.options.length===10);
    assert.equal(await p.locator('form').evaluate(n=>n.scrollWidth),await p.locator('form').evaluate(n=>n.clientWidth));
    await p.locator('#drafting').selectOption(draft?'1':'0');
    await p.locator('#trial-auto').selectOption(auto?'1':'0');
    const button=p.locator('button[name=ai]').filter({hasText:label});
    assert.equal(await button.getAttribute('value'),policy);
    if(!await button.isVisible())await p.locator('details:not([open]) > summary').click();
    await p.getByRole('button',{name:label,exact:true}).click();
    await p.waitForURL(u=>u.searchParams.get('ai')===policy);
    assert.equal(new URL(p.url()).searchParams.get('slipstream'),draft?'1':'0');
    await p.waitForFunction(()=>{const s=window.__agp3d?.snapshot?.();return s?.firstFrameMs!=null||s?.reason;},null,{timeout:160000});
    const st=await p.evaluate(()=>__agp3d.snapshot());
    assert.equal(st.reason,null,st.detail);assert.equal(st.drive.race.aiPolicy,policy);
    assert.equal(st.view,'cockpit');assert.equal(st.ag07.catalogSize,32);
    assert.equal(st.raceSelection.offer.candidates.length,3);
    assert.equal(st.drive.race.slipstream?.strength,draft ? .15 : undefined);
    assert.equal(st.drive.autoAccel,auto);
    assert.equal(await p.locator('#ag07-slipstream').count(),draft?1:0);
    assert.equal(await p.locator('#ag07-slipstream:visible').count(),0,'no draft at staging');
    const cars=st.drive.race.cars;
    assert.equal(cars.filter(c=>c.control==='human').length,1);
    assert.equal(cars.filter(c=>c.control==='ai').length,7);
    assert.equal(cars.filter(c=>c.aiPolicy===policy).length,policy==='legacy'?0:7);
    assert.equal(await p.locator('#view3d-checkpoint-status').count(),0);
    const query=new URL(p.url()).searchParams;for(const key of ['ai','slipstream','trialAuto'])query.delete(key);
    return {query:query.toString(),grid:cars.map(c=>[c.id,c.slot]),cards:st.raceSelection.offer.candidates,launch:st.ag07.launch};
  }
  const before=await makePage(),legacy=await open(before,'legacy','기존 AI로 달리기');
  console.log('Legacy: actual 3D, grid and first offer loaded.');
  await before.context().close();
  const selected=process.env.AGP_AI_BROWSER_POLICY==='competition-v1'?'competition-v1':'competition-v2';
  const p=await makePage(),trial=await open(p,selected,selected==='competition-v1'?'경쟁 AI v1':'v2 전술만');
  console.log('Trial: actual 3D and seven versioned competing drivers loaded.');
  assert.deepEqual(trial,legacy,'race settings, actual grid, cards and signals match');
  const overlay=p.locator('#race-augment-overlay');
  await p.keyboard.press('Digit1');
  await overlay.locator('#confirm').click();
  await overlay.waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>__agp3d.snapshot().raceSelection.owned.length),1);
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('augment-gp.championship.'))),false);
  await p.context().close();
  for(const [policy,label,draft,auto] of [
    ['legacy','기존 AI로 달리기',true,false],
    ['competition-v3-hold','v3 라인 유지로 달리기',false,false],
    ['competition-v3-hold','v3 라인 유지로 달리기',true,true],
  ]){
    const q=await makePage();
    assert.deepEqual(await open(q,policy,label,{draft,auto}),legacy);
    await q.context().close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: both real 3D races launch identically except for seven rival drivers; keyboard choice equips actual card; no season or lap key.');
} finally {
  await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
