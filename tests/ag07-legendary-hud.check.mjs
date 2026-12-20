// Optional software Chromium check of naturally dealt cards. Only the camera render
// is sampled: all selection transactions and each 60 Hz physics step use game code.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
console.log('Serving real game',base);
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const output=process.env.AGP_LEGENDARY_SHOTS;
const light=process.env.AGP_LEGENDARY_LIGHT==='1';
if(output)mkdirSync(output,{recursive:true});
try{
 for(const id of ['L13','L12']){
  console.log('Opening',id);
  const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  let requests=0;page.on('response',r=>{if(++requests%40===0||r.status()>=400)console.log('Loaded resources',requests,r.status(),r.url().split('/').pop());});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(120000);page.setDefaultNavigationTimeout(120000);
  const shot=async name=>{if(output)await page.screenshot({path:output+'/'+name+'.png',timeout:90000});};
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
   const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
   const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
   assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
   const hook=`window.__lgQA=(()=>{let attached=false,draw=false;const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
    return {draw:()=>draw,async attach(){stop();attached=true;frameStepForTest=1000/60;
     ${light?'scene.resize(422,195,1);':''}
     const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
     setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});},
     run(n,paint){stop();for(let i=0;i<n;i++){draw=paint&&i===n-1;loop(performance.now());stop();}draw=false;}
   };})();`;
   return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if(!window.__lgQA||window.__lgQA.draw())scene.frame(dt,rearViewFrame(now));').replace(at,hook+at)});
  });
  await page.goto(base+'?view=3d&race=1&art=ag07&track=harbor-ring&legendary=candidate&seasonSeed=10&launchSeed=59&cam=cockpit&dpr=1'+(light?'&rear=0&sound=0':''),{waitUntil:'domcontentloaded'});
  const offer=page.locator('#race-augment-overlay'),select=offer.locator('.card[data-card-id='+id+']'),owned=page.locator('.ag06-owned-cards [data-card-id='+id+']');
  console.log('Navigated',id);
  try { await offer.locator('.card').first().waitFor(); console.log('Offer',await offer.locator('.card').evaluateAll(v=>v.map(x=>x.dataset.cardId))); await select.waitFor(); }catch(e){throw Error('Natural offer missing '+id+'; '+await page.locator('body').innerText()+'; '+errors.join('; '),{cause:e});}
  await page.waitForFunction(()=>window.__lgQA&&window.__agp3d?.snapshot().firstFrameMs!=null);
  await page.evaluate(()=>__lgQA.attach());
  const ids=await offer.locator('.card').evaluateAll(cards=>cards.map(c=>c.dataset.cardId));
  assert.ok(ids.includes('L12')&&ids.includes('L13'));
  console.log(id,'first offer',ids);
  if(id==='L13'){if(light)await shot('legendary-lap1-selector-only');await page.evaluate(()=>__lgQA.run(1,true));console.log('Offer painted');await shot('legendary-lap1-offer');console.log('Offer captured');}
  await select.evaluate(n=>n.click());await offer.locator('#confirm').evaluate(n=>n.click());
  const run=(n,draw=false)=>page.evaluate(([n,d])=>__lgQA.run(n,d),[n,draw]);
  let state;
  for(let t=0;t<3000;t+=30){
   await run(30);
   state=await page.evaluate(id=>document.querySelector('.ag06-owned-cards [data-card-id='+id+']')?.getAttribute('aria-label')||'',id);
   if(id==='L13'?(await page.evaluate(id=>document.querySelector('.ag06-owned-cards [data-card-id='+id+'] .ag07-owned-seconds')?.textContent||'',id))?.match(/^[1-7]\/7$/):state?.includes('현재')&&state.includes('%'))break;
  }
  await run(1,true);console.log('Actual race painted',id,state);
  const label=await owned.getAttribute('aria-label');
  assert.match(label,id==='L13'?/중첩.*[1-7].*7|[1-7] *\/ *7/:/공식 순위|현재.*위/);
  await shot('legendary-'+id.toLowerCase()+'-race');
  await page.locator('#view3d-pause').evaluate(n=>n.click());await page.locator('#ag06-pause-menu [data-ag06-action=owned]').evaluate(n=>n.click());
  const detail=page.locator('.ag06-owned-details .ag06-owned-state');const text=await detail.innerText();
  assert.match(text,id==='L12'?/위.*%/ : /중첩/);
  await shot('legendary-'+id.toLowerCase()+'-detail');
  assert.deepEqual(errors,[]);console.log(id,JSON.stringify({label,detail:text}));await page.close();
 }
}catch(error){console.error(error);throw error;}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
