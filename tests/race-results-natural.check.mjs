// Actual 4/7/10-lap result, fixed 60 Hz and existing finish classifier.
// The existing fast-race QA pilot operates the actual player; after the player
// finishes, the test drains the *same* finish controller in normal batches
// without waiting for software-rendered frames. Not a frame-rate/timing test.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {startServer,BASE} from '../tools/serve.mjs';
import {installFastRace,awaitRace,driveToFinish,snap} from './helpers/fast-race.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const shots=process.env.AGP_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const laps of [4,7,10]){
  if(process.argv.length>2&&!process.argv.includes(String(laps)))continue;
  const ctx=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   await installFastRace(ctx);
   await ctx.route(url=>url.pathname.endsWith('/js/ui/race-results.js'),async route=>{
     const response=await route.fetch();const source=await response.text(),needle='const state = createRaceFinish(race);';
     assert.equal(source.split(needle).length,2);
     await route.fulfill({response,body:source.replace(needle,needle+`window.__settleRealForTest=()=>{let batch=0;while(state.snapshot().phase==='settling'&&batch++<750)state.advance();return state.snapshot();};`)});
   });
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto(base+'?view=3d&race=1&track=harbor-ring&dpr=1&launchSeed=59&seasonSeed=7'+(laps===10?'':'&laps='+laps));
   await awaitRace(page);await driveToFinish(page,'click');
   const result=await page.evaluate(()=>window.__settleRealForTest());
   assert.equal(result.phase,'complete');assert.equal(result.result.pointsTotal,39);
   assert.equal(result.result.entries.length,8);
   const mine=result.result.entries.find(r=>r.carId==='car-0');
   assert.equal(mine.augments.length,laps===4?2:laps===7?3:4);
   const dialog=page.locator('#race-results[open]');await dialog.waitFor({timeout:90000});
   assert.equal(await dialog.locator('.result-rank').textContent(),'P'+mine.rank+' // '+mine.rank+'위');
   assert.equal(await dialog.locator('.result-lap').count(),laps);
   assert.deepEqual(await dialog.locator('.result-own-chip').evaluateAll(a=>a.map(x=>x.dataset.cardId)),mine.augments);
   assert.deepEqual((await snap(page)).raceResult.result,result.result);
   assert.equal(await dialog.locator('tbody tr').count(),8);
   // 단일 경기는 시즌 저장·커리어 정산을 만들지 않고, 결과 화면과 같은 서킷 개인 기록 한 줄만 남긴다 (v0.2.96)
   await page.waitForFunction(()=>localStorage.getItem('augment-gp.career.v1'));
   const saved=await page.evaluate(()=>({keys:Object.keys(localStorage).filter(k=>/career|championship/.test(k)),career:JSON.parse(localStorage.getItem('augment-gp.career.v1'))}));
   assert.deepEqual(saved.keys,['augment-gp.career.v1']);assert.equal(saved.career.events.length,0);assert.equal(saved.career.trackRecords.length,1);
   assert.equal(saved.career.trackRecords[0].finish.ms,Math.round(mine.elapsedTime*1000));assert.deepEqual(saved.career.trackRecords[0].finish.augments,mine.augments);
   assert.deepEqual(errors,[]);
   console.log('PASS',laps+'랩','실제 8대 완주',mine.rank+'위',mine.points+'점','증강',mine.augments.join('/'),'실제 기록과 UI 일치');
   if(shots)await page.screenshot({path:shots+'/natural-'+laps+'.png',timeout:30000});
  }finally{await ctx.close();}
 }
}finally{await browser.close();server.close();}
