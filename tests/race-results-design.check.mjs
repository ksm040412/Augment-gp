// Real AG07 3D background and production results UI. Deterministic *display fixtures*
// are installed only in this test's routed modules; not a race/season-save simulation.
// The original race-results/race-length/menu-flow/championship tests exercise real scoring.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { awaitRace, chooseCard } from './helpers/fast-race.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const dir=process.env.AGP_SHOTS; if(dir)mkdirSync(dir,{recursive:true});
const before=process.env.AGP_RESULTS_BEFORE==='1';
const captureSizes=process.env.AGP_RESULTS_CAPTURE?.split(',');
const capture=(w,h)=>dir&&(!captureSizes||captureSizes.includes(w+'x'+h));
async function screenshot(cdp,path){
  // CDP captures the real composited WebGL/DOM pixels without triggering a new
  // layout viewport or screenshot font-wait loop in Playwright.
  let timer;
  try{const {data}=await Promise.race([cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('composited screenshot timeout')),30000);})]);writeFileSync(path,Buffer.from(data,'base64'));}
  finally{clearTimeout(timer);}
}
const sizes=[[667,320,59,21],[844,390,47,21],[956,440,62,21],[1180,820,0,0],[1366,768,0,0]];
const cases=[
  {id:'p5-4',laps:4,rank:5},
  {id:'p1-7',laps:7,rank:1},
  {id:'p8-10',laps:10,rank:8,long:true,penalty:true},
  {id:'p5-long',laps:10,rank:5,long:true,penalty:true},
  {id:'season-success',laps:10,rank:2,season:'success'},
  {id:'season-failure',laps:10,rank:3,season:'failure',penalty:true},
  {id:'no-augments',laps:4,rank:5,empty:true},
  {id:'unsettled',laps:4,rank:5,unsettled:true},
];
const selected=process.argv.length>2?cases.filter(c=>process.argv.slice(2).includes(c.id)):cases;
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 for(const fixture of selected){
  const context=await browser.newContext({viewport:{width:1366,height:768},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   // Keep the real rendered frame in the compositor while taking evidence. In
   // software WebGL a continuously rendering scene can starve screenshot capture.
   // This does not change production rendering or fixture geometry.
   await context.route(url=>url.pathname.endsWith('/js/ui/view3d.js'),async route=>{
     const response=await route.fetch();let source=await response.text();
     assert.ok(source.includes('  let drive = null,'));
     assert.ok(source.includes('if(!benchmark?.stopped)raf = requestAnimationFrame(loop);'));
     source=source.replace('  let drive = null,','  window.__fastRace={model:()=>drive}; let drive = null,')
       .replace('if(!benchmark?.stopped)raf = requestAnimationFrame(loop);','if(!benchmark?.stopped&&!window.__visualFreeze)raf = requestAnimationFrame(loop); else if(window.__visualFreeze)window.__visualFrame=()=>new Promise(r=>requestAnimationFrame(t=>{loop(t);r()}));');
     await route.fulfill({response,body:source});
   });
   // Only the browser fixture replaces the result's read source. No production hook.
   await context.route(url=>url.pathname.endsWith('/js/ui/race-results.js'),async route=>{
    const response=await route.fetch();let source=await response.text();
    assert.ok(source.includes('const state = createRaceFinish(race);'));
    source=source.replace('const state = createRaceFinish(race);',`const original=createRaceFinish(race); const state={...original,snapshot:()=>window.__visualResult??original.snapshot()}; 
      if(window.__visualScenario.season) championshipFinish=window.__visualSave;
      ${before?'':'nickname=window.__visualScenario.long?"아주아주긴레이싱드라이버닉네임입니다정말길어요끝":"에이펙스"; readBuildArchive=carId=>window.__visualArchive?.(carId);'}`)
    // switch to injected finisher before constructing presentation, for season UI only
    .replace('const state = createRaceFinish(race);','');
    await route.fulfill({response,body:source});
   });
   await context.addInitScript(f=>{
    window.__visualScenario=f;
    window.__visualSaveCount=0;
    window.__visualSave=async()=>{
      window.__visualSaveCount++;
      await new Promise(r=>{window.__releaseVisualSave=r;});
      if(f.season==='failure' && window.__visualSaveCount===1)return {ok:false,retry:true,message:'결과를 저장하지 못했습니다. 다시 시도하거나, 닫기 전에 아래 저장 코드를 복사하세요.',code:'시험 전용 저장 코드'};
      return {ok:true,seasonPoints:23,message:'시즌에 경기 결과를 반영했습니다.',href:'./season.html',career:{
        reward:{total:180,finish:100,position:80,multiplier:1},before:{level:1,ratio:.9},after:{level:2,ratio:.1,toNext:100},levelsGained:1,
        nickname:'에이펙스',awardIds:['a01'],newLiveries:['solar-flare'],newHelmets:['inferno'],event:{laps:10}
      }};
    };
   },fixture);
   const page=await context.newPage(),cdp=await context.newCDPSession(page),errors=[];
   page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.stack);});
   await page.goto(base+'?view=3d&race=1&track=harbor-ring&art=ag07&dpr=1&cam=tcam&seasonSeed=7&launchSeed=59'+(fixture.laps===10?'':'&laps='+fixture.laps));
   await awaitRace(page);await chooseCard(page,'click');
   const storedBefore=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>/^(augment-gp\.(career|championship))/.test(k)));
   const expected=await page.evaluate(async f=>{
     const race=window.__fastRace.model().race, player=race.byId['car-0'];
     const order=race.cars.filter(c=>!c.isPlayer).map(c=>c.id);order.splice(f.rank-1,0,player.id);
     const entries=order.map((carId,i)=>{
       const elapsed=f.laps*36+i*1.337;
       const best=35.098+i*.24;
       const augments=f.empty?undefined:['L04','R05','C01','C04'].slice(0,f.laps===4?2:f.laps===7?3:4);
       const info={carId,rank:i+1,points:[10,8,6,5,4,3,2,1][i],elapsedTime:elapsed,bestLap:best,augments};
       if(f.penalty&&carId===player.id){info.elapsedTime-=2;info.adjustedElapsedTime=elapsed;info.sportingReview={seconds:2,decisions:[]};}
       return info;
     });
     const mine=entries.find(e=>e.carId===player.id);
     const {synergyIconUrl}=await import(new URL('./js/ui/ag07-synergy-icons.js',location.href).href);
     window.__visualArchive=id=>id===player.id&&!f.empty?{iconForSynergy:synergyIconUrl,combos:[{id:'redzone',type:'special',label:'레드존',completedLap:1,ingredients:['L04','R05']}]}:null;
     player.session.lapTimes=Array.from({length:f.laps},(_,i)=>mine.bestLap+Math.abs(i-1)*.541);
     for(const entry of entries){
       const car=race.byId[entry.carId];car.session.lap=f.laps;car.session.bestLap=entry.bestLap;car.finished=true;car.finishTick=race.tick;car.finishTime=entry.elapsedTime;
     }
     race.finishOrder.splice(0,race.finishOrder.length,...order);
     window.__visualResult=f.unsettled?{phase:'settling',finished:1,total:8,result:null}:{phase:'complete',finished:8,total:8,result:{entries,pointsTotal:39}};
     return {mine,entries};
   },fixture);
   const dialog=page.locator('#race-results[open]');
   if(fixture.unsettled){
     await page.locator('#race-results-dock-home').waitFor();
     await page.keyboard.press('Escape');await dialog.waitFor();
     assert.equal(await dialog.locator('h2').textContent(),'결과 계산 중');
     assert.equal(await dialog.locator('table').isVisible(),false);
     await page.evaluate(()=>{window.__visualResult={phase:'incomplete',finished:3,total:8,result:null};});
     await page.waitForFunction(()=>document.querySelector('#race-results')?.dataset.resultPhase==='incomplete');
     assert.match(await dialog.locator('#race-results-summary').textContent(),/점수를 부여하지 않았습니다/);
     assert.equal(await dialog.locator('tbody tr').count(),0);
     await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
     await page.locator('#race-results-open').press('Enter');await dialog.waitFor();
     assert.equal(await dialog.locator('tbody tr').count(),0);
     assert.deepEqual(errors,[]);console.log('PASS waiting / incomplete / keyboard reopen');continue;
   }
   await dialog.waitFor({timeout:60000});
   assert.equal(await dialog.locator('tbody tr').count(),8);
   if(fixture.season){
     await page.waitForFunction(()=>window.__visualSaveCount===1&&typeof window.__releaseVisualSave==='function');
     assert.equal(await dialog.locator('#race-results-home').isVisible(),false,'save not finished — cannot leave');
     assert.equal(await dialog.locator('#race-results-retry').isDisabled(),true);
     if(!before)assert.match(await dialog.locator('.result-progress').textContent(),/저장 중/);
     await page.evaluate(()=>window.__releaseVisualSave());
     await page.waitForFunction(()=>document.querySelector('#race-results-season-note'));
   }
   await page.evaluate(()=>{window.__visualFreeze=true;});
   await page.waitForFunction(()=>!!window.__visualFrame);
   for(const [w,h,side,bottom] of sizes){
     await page.setViewportSize({width:w,height:h});await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,top:0,bottom}});
     await page.evaluate(async()=>{await window.__visualFrame();await new Promise(r=>requestAnimationFrame(r));});
     if(!before){
       const nickname=fixture.long?'아주아주긴레이싱드라이버닉네임입니다정말길어요끝':'에이펙스';
       assert.equal(await dialog.locator('.result-nickname').textContent(),nickname);
       assert.equal(await dialog.locator('.race-results-player .result-driver-name').textContent(),nickname);
       assert.equal(await dialog.locator('.result-rank').textContent(),'P'+fixture.rank+' // '+fixture.rank+'위');
       assert.equal(await dialog.locator('.result-lap').count(),fixture.laps);
       assert.equal(await dialog.locator('.result-lap.fastest').count(),1);
       assert.equal(await dialog.locator('.result-own-augments').isVisible(),!fixture.empty);
       if(!fixture.empty){
         assert.equal(await dialog.locator('.result-own-chip').count(),fixture.laps===4?2:fixture.laps===7?3:4);
         assert.match(await dialog.locator('.result-own-synergy').textContent(),/레드존/);
         assert.match(await dialog.locator('.result-own-synergy img').getAttribute('src'),/redzone.svg$/);
       }
       if(fixture.penalty){assert.match(await dialog.locator('.race-results-player').textContent(),/추돌 \+2초/);assert.match(await dialog.locator('.result-reviews').textContent(),/추돌 페널티 \+2초/);}
       assert.equal(await dialog.locator('tbody tr.race-results-player td:nth-child(4)').textContent(),fixture.rank===1?'선두':'+'+((expected.mine.adjustedElapsedTime??expected.mine.elapsedTime)-(expected.entries[0].adjustedElapsedTime??expected.entries[0].elapsedTime)).toFixed(3)+'초');
       if(fixture.season==='success')assert.match(await dialog.locator('.result-progress').textContent(),/23점/);
       if(fixture.season==='failure')assert.match(await dialog.locator('.result-progress').textContent(),/미확정/);
       const layout=await dialog.evaluate((d,{side,bottom,long})=>{
         const bad=[],b=d.getBoundingClientRect(), rect=n=>n.getBoundingClientRect(), visible=n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden';
         if(b.left<side-.6||b.right>innerWidth-side+.6||b.top<-.6||b.bottom>innerHeight-bottom+.6)bad.push('safe-area '+[b.left,b.top,b.right,b.bottom]);
         for(const n of d.querySelectorAll('button'))if(visible(n)){const r=rect(n);if(r.height<43.5||r.width<43.5||r.left<b.left-.6||r.right>b.right+.6||r.top<b.top-.6||r.bottom>b.bottom+.6)bad.push('button '+n.textContent);}
         for(const n of d.querySelectorAll('*'))if(visible(n)&&[...n.childNodes].some(t=>t.nodeType===3&&t.textContent.trim())&&parseFloat(getComputedStyle(n).fontSize)<10.99)bad.push('font '+n.textContent);
         const heading=d.querySelector('.result-heading-copy'), tools=d.querySelector('.result-header-tools');
         if(rect(heading).right>rect(tools).left+.6)bad.push('header overlap');
         const r=d.querySelector('.race-results-table'), t=d.querySelector('table'), rail=d.querySelector('.result-player-rail');
         if(r.scrollWidth>r.clientWidth+1||rail.scrollWidth>rail.clientWidth+1)bad.push('horizontal scroll');
         const before=r.scrollTop,header=()=>rect(t.querySelector('thead th')).bottom, mine=t.querySelector('.race-results-player th');
         // A DOM-visible node can be clipped or wrap; measure actual text line boxes and
         // intersection with scrollports rather than relying on isVisible().
         const lines=n=>{const range=document.createRange();range.selectNodeContents(n);return [...range.getClientRects()].filter(x=>x.height>0&&x.width>0);};
         for(const n of d.querySelectorAll('.result-nickname,.result-driver-name,.result-car,.result-progress')){
           const textRects=lines(n), style=getComputedStyle(n), tops=new Set(textRects.map(x=>Math.round(x.top)));
           if(tops.size!==1||style.whiteSpace!=='nowrap')bad.push('wrapped '+n.className+' '+n.textContent);
           if(n.matches('.result-nickname,.result-driver-name')){
             if(n.title!==n.textContent||n.getAttribute('aria-label')!==n.textContent||style.textOverflow!=='ellipsis'||style.overflowX!=='hidden')bad.push('nickname metadata/ellipsis '+n.textContent);
             if(!long&&n.matches('.result-nickname,.race-results-player .result-driver-name')&&n.scrollWidth>n.clientWidth+1)bad.push('short nickname clipped '+n.textContent);
           }else if(textRects.some(x=>x.right>rect(n).right+1))bad.push('truncated non-nickname '+n.textContent);
         }
         const progress=d.querySelector('.result-progress'), driver=d.querySelector('.result-driver'), scoring=d.querySelector('.result-scoring');
         if(rect(progress).top<Math.max(rect(driver).bottom,rect(scoring).bottom)-1)bad.push('progress not on separate row');
         rail.scrollTop=0;r.scrollTop=0;
         const port=rect(r), cards=[...d.querySelectorAll('.result-own-chip')], railPort=rect(rail);
         const fully=(q,p,top=p.top)=>q.top>=top-1&&q.bottom<=p.bottom+1&&q.left>=p.left-1&&q.right<=p.right+1;
         const initialRows=[...t.querySelectorAll('tbody tr')].filter(q=>fully(rect(q),port,header())).length;
         const initialCards=cards.filter(q=>fully(rect(q),railPort)).length;
         if(innerWidth>=844&&initialRows!==8)bad.push('initial visible rows '+initialRows);
         if(innerWidth>=844&&initialCards!==cards.length)bad.push('initial visible cards '+initialCards+'/'+cards.length);
         for(const row of t.querySelectorAll('tbody tr')){
           const q=rect(row), m=rect(mine);
           if(!row.classList.contains('race-results-player')&&q.top<m.bottom-1&&q.bottom>m.top+1)bad.push('player covers another row');
           if(q.top<port.bottom-1&&q.bottom>port.bottom+1)bad.push('partially clipped row '+row.textContent);
         }
         let count=0;
         for(const y of [0,60,9999]){r.scrollTop=y;let m=rect(mine),rb=rect(r);if(m.top<header()-1||m.bottom>rb.bottom+1)bad.push('player row '+y);const full=[...t.querySelectorAll('tbody th')].map(rect).filter(x=>x.top>=header()-1&&x.bottom<=rb.bottom+1).sort((a,b)=>a.bottom-b.bottom);let n=0,end=-Infinity;for(const q of full){if(q.top>=end-1){n++;end=q.bottom;}}count=Math.max(count,n);}
         r.scrollTop=before;return {bad,count,initialRows,initialCards,table:[r.clientHeight,r.scrollHeight],rail:[rail.clientHeight,rail.scrollHeight]};
       },{side,bottom,long:!!fixture.long});assert.deepEqual(layout.bad,[],fixture.id+' '+w+'x'+h+' '+JSON.stringify(layout));if(w>=844)assert.equal(layout.count,8,'8대 한눈에 '+w+'x'+h);console.log(fixture.id,w,h,JSON.stringify(layout));
     }
     if(capture(w,h)){
       const path=dir+'/'+fixture.id+'-'+w+'x'+h+'.png';
       try{await screenshot(cdp,path);}catch(error){console.warn('첫 화면 캡처 재시도',fixture.id,w,h,error.message);await page.evaluate(()=>window.__visualFrame());await screenshot(cdp,path);}
     }
     if(!before&&fixture.season){
       await dialog.getByRole('button',{name:fixture.season==='success'?'보상 · 저장':'저장 안내'}).click();
       if(fixture.season==='success'){
         const unlock=dialog.locator('[data-career-helmets-new]');await unlock.scrollIntoViewIfNeeded();assert.ok(await unlock.isVisible(),'unlock remains reachable');
       }else{
         await dialog.locator('[data-season-backup] summary').click();await dialog.locator('[data-season-backup] textarea').scrollIntoViewIfNeeded();
         assert.equal(await dialog.locator('[data-season-backup] textarea').inputValue(),'시험 전용 저장 코드');
       }
       assert.equal(await dialog.locator('tbody tr').count(),8,'reward and backup do not replace standings');
       if(capture(w,h)){
         const path=dir+'/'+fixture.id+'-detail-'+w+'x'+h+'.png';
         try{await screenshot(cdp,path);}catch(error){console.warn('상세 캡처 재시도',fixture.id,w,h,error.message);await page.evaluate(()=>window.__visualFrame());await screenshot(cdp,path);}
       }
       if(fixture.season==='failure')await dialog.locator('[data-season-backup] summary').click();
       await dialog.getByRole('button',{name:'내 성적 보기'}).click();
     }
   }
   if(!before&&fixture.season){
     await dialog.getByRole('button',{name:fixture.season==='success'?'보상 · 저장':'저장 안내'}).click();
     if(fixture.season==='failure'){
       const href=page.url(), prompt=page.waitForEvent('dialog');
       const leaving=dialog.locator('#race-results-home').click();
       const confirm=await prompt;assert.match(confirm.message(),/아직 저장하지 못했습니다/);await confirm.dismiss();await leaving;
       assert.equal(page.url(),href,'failed save cancellation stays in result screen');
       await dialog.locator('[data-season-backup] summary').click();
       assert.equal(await dialog.locator('[data-season-backup] textarea').inputValue(),'시험 전용 저장 코드');
       await dialog.locator('#race-results-retry').click();await page.waitForFunction(()=>window.__visualSaveCount===2);
       assert.equal(await dialog.locator('#race-results-home').isVisible(),false);
       await page.evaluate(()=>window.__releaseVisualSave());await page.waitForFunction(()=>document.querySelector('[data-career-reward]'));
     }
     assert.ok(await dialog.locator('[data-career-reward]').isVisible());
     assert.match(await dialog.locator('.result-progress').textContent(),/23점/);
     if(dir)await screenshot(cdp,dir+'/'+fixture.id+'-rewards.png');
   }
   if(!before){
     // Browser-visible numerical data, not only a screenshot.
     const {resultTime}=await import('../js/ui/race-results-presentation.js');
     assert.deepEqual(await dialog.locator('tbody tr td:nth-child(3)>span').allTextContents(),expected.entries.map(e=>resultTime(e.adjustedElapsedTime??e.elapsedTime)));
     assert.deepEqual(await dialog.locator('tbody tr td:nth-child(5)').allTextContents(),expected.entries.map(e=>resultTime(e.bestLap)));
     assert.deepEqual(await dialog.locator('tbody tr td:last-child').allTextContents(),expected.entries.map(e=>String(e.points)));
     await dialog.locator('.result-lap-details summary').click();assert.equal(await dialog.locator('.result-lap-details ol li:visible').count(),fixture.laps);await dialog.locator('.result-lap-details summary').click();
   }
   if(!before&&!fixture.empty){await dialog.getByRole('button',{name:'증강 조합 보기'}).click();assert.equal(await dialog.locator('.race-results-augment-car').count(),8);await dialog.getByRole('button',{name:'순위 보기'}).click();}
   assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>/^(augment-gp\.(career|championship))/.test(k))),storedBefore);
   assert.deepEqual(errors,[]);
  }finally{await context.close();}
 }
}finally{await browser.close();server.close();}
