// Optional software Chromium UI check: use production offers, fixed-step race
// and renderer setup. Skip only GPU draws (this is not visual or FPS evidence).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
 page.setDefaultTimeout(210000);page.setDefaultNavigationTimeout(150000);
 const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.error('Page error',error.message);});
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
  const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
  const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
  assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
  const hook=`window.__legendaryRetestQa=(()=>{const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
   return {async attach(){stop();frameStepForTest=1000/60;
     const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
     setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});},
    run(n,until){stop();for(let i=0;i<n;i++){loop(performance.now());stop();if(until&&drive.selection.held)break;}}
   };})();`;
  return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    // test-only: all HUD and physical ticks, no GPU draws').replace(at,hook+at)});
 });
 const offer=page.locator('#race-augment-overlay'),choose=id=>offer.locator('.card[data-card-id='+id+']');
 const snap=()=>page.evaluate(()=>{const s=__agp3d.snapshot();return {selection:s.raceSelection,synergy:s.ag07.synergy,mode:s.ag07.legendaryTrial,overrides:s.ag07.legendaryOverrides,launchSeed:s.ag07.launch?.seed,course:s.ag07.course,tick:s.drive.tick};});
 const click=locator=>locator.evaluate(n=>n.click());
 const run=(n,until=false)=>page.evaluate(([n,u])=>__legendaryRetestQa.run(n,u),[n,until]);
 const pick=async id=>{await click(choose(id));await click(offer.locator('#confirm'));assert.equal((await snap()).selection.offer,null);};
 for(const [seed,opt,id,face,detailRule] of [[156,'l04=c','L04',/10초 · 그립 −8%.*가속 \+40%/s,/10초간 가속 \+40%/],[16,'l08=17','L08',/제동력 −17%/,/제동력 −17%/]]){
  console.log('Opening',id,seed,opt);
  await page.goto(base+'?view=3d&race=1&art=ag07&track=harbor-ring&legendary=candidate&seasonSeed='+seed+'&launchSeed=59&cam=cockpit&rear=0&sound=0&'+opt,{waitUntil:'domcontentloaded'});
  await offer.locator('.card').first().waitFor().catch(async error=>{
    console.error('No picker',await page.evaluate(()=>({status:document.body.innerText.slice(0,400),art:window.__agp3d?.snapshot().artFallback})));throw error;
  });
  console.log('Offers',await offer.locator('.card').evaluateAll(cards=>cards.map(c=>c.dataset.cardId)));
  await choose(id).waitFor({timeout:10000});await page.waitForFunction(()=>window.__legendaryRetestQa&&__agp3d.snapshot().firstFrameMs!=null);
  await page.evaluate(()=>__legendaryRetestQa.attach());
  const first=await snap();assert.equal(first.mode,'candidate');assert.equal(first.course,'harbor-ring');assert.equal(first.launchSeed,59);assert.equal(first.selection.offer.lap,1);
  assert.deepEqual(first.selection.offer.candidates,id==='L04'?['L04','L01','L13']:['L01','L12','L08']);
  assert.equal(first.overrides?.[opt.split('=')[0]],opt.split('=')[1]);
  assert.match(await choose(id).innerText(),face);
  await click(choose(id));await click(offer.locator('#detail'));
  assert.match(await offer.locator('#dialog').innerText(),detailRule);
  await click(offer.locator('#detail-back'));await pick(id);await run(360);
  await click(page.locator('#view3d-pause'));await click(page.locator('#ag06-pause-menu [data-ag06-action=owned]'));
  assert.match(await page.locator('.ag06-owned-full-card').innerText(),detailRule);
  console.log(id,'natural arm shown in picker, card detail, and owned detail');
  if(id==='L04'){
   await page.keyboard.press('Escape');await click(page.locator('#ag06-pause-menu [data-ag06-action=resume]'));
   for(let i=0;i<12;i++){await run(1000,true);if((await snap()).selection?.offer)break;}
   assert.equal((await snap()).selection.offer?.lap,3);
   assert.ok(await choose('R05').isVisible());
   await pick('R05');await run(160);
   const combo=(await snap()).synergy.completed.find(x=>x.id==='redzone');
   assert.equal(combo?.active,true);
   console.log('Natural lap 1 L04 → lap 3 R05, Redzone actually active',JSON.stringify(combo));
  }
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
