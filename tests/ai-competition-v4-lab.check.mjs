// Software browser checks native form submissions, not graphics or physics.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer();
const root='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--disable-gpu']});
try {
 const p=await browser.newPage({viewport:{width:667,height:320},hasTouch:true,isMobile:true});
 const cases=[
  ['legacy','기존 AI로 달리기',0],['legacy','기존 AI + 슬립스트림',1],
  ['competition-v4','AI v4 + 슬립스트림',1],['competition-v4','AI v4 단독',0],
  ['competition-v3-hold','v3 라인 유지로 달리기',0],
  ['competition-v3-hold','v3 라인 유지로 달리기',1],
  ['competition-v2','v2 전술만',0],['competition-v1','경쟁 AI v1',0],
 ];
 await p.route(/\/index\.html\?/,r=>r.fulfill({contentType:'text/html',body:'<title>Trial admission request received</title>'}));
 for(const [policy,label,wake] of cases){
  await p.goto(root+'ai-lab.html');
  assert.equal(await p.locator('#circuit option').count(),10);
  assert.equal(await p.locator('form').evaluate(x=>x.clientWidth===x.scrollWidth),true);
  assert.equal(await p.locator('#circuit').inputValue(),'glass-gate');
  assert.equal(await p.locator('details').evaluate(el=>el.open),false);
  await p.locator('#comparison-preset').selectOption('harbor');
  await p.locator('#comparison-preset').selectOption('glass');
  await p.locator('#trial-auto').selectOption('1');
  await p.locator('#camera').selectOption('tcam');
  // Even a prior setting from a different older trial may not change the
  // four clearly named buttons. A v1-v3 button preserves its own setting.
  await p.locator('details > summary').click();
  await p.locator('#drafting').selectOption(String(['legacy','competition-v4'].includes(policy)?1-wake:wake));
  if(['legacy','competition-v4'].includes(policy))await p.locator('details > summary').click();
  await p.getByRole('button',{name:label,exact:true}).click();
  await p.waitForURL(u=>u.searchParams.get('ai')===policy);
  const q=new URL(p.url()).searchParams;
  assert.deepEqual([q.get('track'),q.get('diff'),q.get('round'),q.get('seasonSeed'),q.get('launchSeed'),
    q.get('slipstream'),q.get('trialAuto'),q.get('cam'),q.has('season')],
    ['glass-gate','normal','3','30871','59',String(wake),'1','tcam',false]);
 }
 console.log('PASS 8/8: four named trial arms, legacy modes and S2 toggles, mobile preset, 10 circuits, camera and automatic acceleration.');
}finally{
 await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
