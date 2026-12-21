// Optional developer QA (not a runtime dependency). Start a local Pages-subpath server,
// use software Chromium. All lap/finish/offer data come from the actual fixed-step race.
// AGP_CHROMIUM may point to a system browser; AGP_QA_SHOTS may name an output folder.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { careerView } from '../js/sim/career.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE,hub=base+'season.html';
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const KEY='augment-gp.championship.v1', CAREER='augment-gp.career.v1', sizes=[[667,320],[844,390],[1194,834],[1366,768]], errors=[];
const caseReset=process.env.AGP_QA_CAREER_RESET_DENIED==='1';
const ctx=await browser.newContext({hasTouch:true,viewport:{width:844,height:390},deviceScaleFactor:1,reducedMotion:'reduce'});
// Test input only: choose the season seed; do not intercept any grid, AI or card RNG.
await ctx.addInitScript(()=>{
 if(!location.pathname.endsWith('/season.html'))return;
 const native=crypto.getRandomValues.bind(crypto);
 Object.defineProperty(crypto,'getRandomValues',{value(buf){if(buf instanceof Uint32Array&&buf.length===1){buf[0]=93;return buf;}return native(buf);}});
});
// Observe successful career writes without intercepting timing or mutating data.
if(!caseReset)await ctx.addInitScript(key=>{
 if(!new URLSearchParams(location.search).has('seasonRound'))return;
 const write=Storage.prototype.setItem;
 window.__careerWrites=[];
 Storage.prototype.setItem=function(k,v){
  const result=write.call(this,k,v);
  if(this===localStorage&&k===key)window.__careerWrites.push(String(v));
  return result;
 };
},CAREER);
if(caseReset)await ctx.addInitScript(key=>{
 if(!new URLSearchParams(location.search).has('seasonRound'))return;
 const read=Storage.prototype.getItem;
 window.__denyCareer=true;
 Storage.prototype.getItem=function(k){if(window.__denyCareer&&this===localStorage&&k===key)throw new Error('career read blocked');return read.call(this,k);};
},CAREER);
const page=await ctx.newPage(), btn=(p,name)=>p.getByRole('button',{name,exact:true});
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(25000);
const saved=(p)=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const waitText=(p,frag)=>p.getByText(frag,{exact:false}).first().waitFor();
const pagesize=(p,w,h)=>p.setViewportSize({width:w,height:h});
const dir=process.env.AGP_QA_SHOTS;if(dir)await mkdir(dir,{recursive:true});
const shot=async(p,name)=>{if(dir)try{await p.screenshot({path:join(dir,name+'.png'),timeout:8000});}catch{console.warn('Optional screenshot skipped:',name);}};
const accessibility=async(p,label)=>{
 if(process.env.AGP_QA_RACE_ONLY==='1')return;
 for(const [w,h] of sizes){
  await pagesize(p,w,h);
  const bad=await p.evaluate(()=>{
   const fail=[];if(document.documentElement.scrollWidth>innerWidth+1)fail.push('horizontal overflow');
   const live=[...document.querySelectorAll('main button:not([disabled]),main a[href],main select')].filter(n=>n.getClientRects().length);
   for(const node of live){
    const r=node.getBoundingClientRect();if(!r.width||r.height<43.5||r.left < -.6||r.right>innerWidth+.6)fail.push(node.innerText||node.tagName);
    for(const prev of live.slice(0,live.indexOf(node))){const b=prev.getBoundingClientRect();
     if(r.left<b.right-.5&&r.right>b.left+.5&&r.top<b.bottom-.5&&r.bottom>b.top+.5)fail.push('overlap '+node.innerText);}
   }
   return fail;
  });assert.deepEqual(bad,[],label+' '+w+'x'+h);
  await shot(p,label+'-'+w);
 }await pagesize(p,844,390);
};
const view3d=/\/js\/ui\/view3d\.js(?:\?.*)?$/u;
async function installDriver(p){
 const src=await readFile(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
 const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
 assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
 await p.route(view3d,r=>r.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if (st.firstFrameMs === null) scene.frame(dt, rearViewFrame(now));').replace('if (drive) updateDash();', 'if (drive && !window.__champQA?.pumping) updateDash();').replace('if (minimap) minimap.update(', 'if (minimap && !window.__champQA?.pumping) minimap.update(').replace(at,`
 window.__champQA=(()=>{
  const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
  let pumping=false;
  return {get pumping(){return pumping;},
   async attach(){
    const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
    stop();frameStepForTest=1000/60;
    setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});},
   run(n){
    stop();pumping=true;
    try{for(let i=0;i<n;i++){loop(performance.now());stop();
     if(drive.selection?.held||raceResults.snapshot().phase==='complete')break;}}
    finally{pumping=false;}
    return {held:drive.selection?.held,tick:drive.race.tick,phase:raceResults.snapshot().phase};},
  };
 })();`+at)}));
}
async function storageEdges(){
 for(const scenario of ['corrupt','blocked','tab']){
  const c=await browser.newContext({viewport:{width:667,height:320}});
  try{
   await c.addInitScript(({scenario,key})=>{
    if(scenario==='corrupt')localStorage.setItem(key,'{broken');
    else {const old=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
     if(k===key&&(scenario==='blocked'||this===localStorage))throw new DOMException('blocked','QuotaExceededError');return old.call(this,k,v);
    };}
   },{scenario,key:KEY});
   const p=await c.newPage();await p.goto(hub);
   if(scenario==='corrupt'){
    await waitText(p,'손상된 시즌');assert.ok(await p.getByRole('button',{name:/이어하기/}).isDisabled());
    await p.getByRole('button',{name:/새 시즌/}).click();await btn(p,'시즌 생성').click();await btn(p,'취소').click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),KEY),'{broken');
   }else{
    await p.getByRole('button',{name:/새 시즌/}).click();await btn(p,'시즌 생성').click();
    if(scenario==='blocked'){await waitText(p,'저장하지 못했습니다');assert.equal(await saved(p),null);}
    else {await waitText(p,'이 탭에서만');await p.reload();await btn(p,'1전 경기 소개').waitFor();assert.equal(await saved(p),null);}
   }console.log('PASS storage '+scenario);
  }finally{await c.close();}
 }
}
try {
 await page.goto(hub);await waitText(page,'저장된 시즌 없음');await accessibility(page,'home');
 const start=page.getByRole('button',{name:/새 시즌/});await start.focus();await page.keyboard.press('Enter');
 await page.getByLabel('시즌 난이도').selectOption('normal');
 await btn(page,'시즌 생성').evaluate(n=>{n.click();n.click();});await btn(page,'1전 경기 소개').waitFor();
 const opening=await saved(page);assert.equal(opening.state.results.length,0);
 assert.equal(await page.locator('.schedule li').count(),10);await accessibility(page,'schedule');
 await btn(page,'챔피언십 순위').tap();assert.equal(await page.locator('tbody tr').count(),8);
 await btn(page,'1전 경기 소개').tap();await page.locator('.course-map svg').waitFor();await accessibility(page,'intro');
 await page.reload();await btn(page,'경기 시작').waitFor();const sp=await ctx.newPage();await sp.goto(hub);
 await sp.getByRole('link',{name:/단일 경기/}).click();await sp.waitForURL('**/ag07.html');
 assert.deepEqual(await saved(sp),opening);await sp.close();console.log('PASS home, calendar, standings, keyboard/touch, intro refresh, single selector');
 let resetEpoch=null;
 if(caseReset)resetEpoch=await page.evaluate(async()=>{
  const api=await import('./js/ui/career-storage.js?v=helmet4');
  const x=await api.resetCareer({expectedRaw:api.readCareer().raw,confirmed:true,confirmText:'커리어 초기화'});
  if(!x.ok)throw Error(x.error);
  return x.data.epoch;
 });
 await installDriver(page);await btn(page,'경기 시작').tap();await page.waitForURL('**/*seasonRound=1*');
 const raceUrl=page.url(),offer=page.locator('#race-augment-overlay'),card=offer.locator('.card[data-card-id]'),confirm=offer.locator('#confirm');
 // This checks the real first frame, including the renderer, BEFORE pumping virtual display time.
 await page.waitForFunction(()=>document.querySelector('#race-augment-overlay')?.shadowRoot?.querySelector('.card')||document.body.dataset.bootError||window.__agp3d?.snapshot?.()?.status==='failed',null,{timeout:120000});
 await card.first().waitFor({timeout:150000});await page.waitForFunction(()=>window.__champQA&&window.__agp3d?.snapshot()?.firstFrameMs!=null,null,{timeout:120000});
 assert.equal(await card.count(),3);
 await page.evaluate(()=>__champQA.attach());
 console.log('PASS season race admitted, 3 actual cards and renderer first frame; season seed',opening.state.seed,'launch',new URL(raceUrl).searchParams.get('launchSeed'));
 for(const expected of [1,3,5,7]){
  const s=await page.evaluate(()=>({lap:__agp3d.snapshot().raceSelection?.offer?.lap,tick:__agp3d.snapshot().drive.tick}));
  assert.equal(s.lap,expected);assert.equal(await card.count(),3);const chosen=await card.first().getAttribute('data-card-id');
  // The game RAF has been stopped for fixed-step replay; trigger the real card/confirm handlers
  // without asking Playwright to wait for animation stability. Menu navigation above uses touch.
  await card.first().evaluate(n=>n.click());assert.ok(await confirm.isEnabled());
  await confirm.evaluate(n=>n.click());let x;
  if(expected!==1)assert.equal(await page.evaluate(()=>__agp3d.snapshot().raceResume.remainingMs),2000);
  for(let i=0;i<50;i++){x=await page.evaluate(()=>__champQA.run(700));if(x.held||x.phase==='complete')break;}
  assert.ok(expected===7?x.phase==='complete':x.held,'missing next event '+JSON.stringify(x));console.log('real choice lap '+expected+' '+chosen+' → tick '+x.tick+' / '+x.phase);
 }
 if(caseReset){
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.careerOutbox?.length===1,KEY);
  const result=await saved(page),receipt=result.careerOutbox[0];
  assert.equal(result.state.results.length,1);assert.equal(receipt.epoch,null);assert.equal(receipt.witness,resetEpoch);
  assert.equal(result.state.results[0].result.entries.reduce((sum,e)=>sum+e.points,0),39);
  await waitText(page,'커리어 화면에서 XP 저장을 다시 시도');
  const recovered=await page.evaluate(async(k)=>{
   const {flushCareerReceipts}=await import('./js/ui/championship-storage.js?v=helmet4');
   window.__denyCareer=false;
   const initial=JSON.parse(localStorage.getItem(k)).events.length;
   const first=await flushCareerReceipts(),again=await flushCareerReceipts();
   return {initial,accepted:first.accepted,stale:first.stale,pending:first.pending,repeat:again.pending,count:JSON.parse(localStorage.getItem(k)).events.length};
  },CAREER);
  assert.deepEqual(recovered,{initial:0,accepted:1,stale:0,pending:0,repeat:0,count:1});
  console.log('PASS career reset with ledger unreadable at both boundaries: actual 8×10, 39 points, exact-once XP after retry');
  await page.goto(base+'career.html');await waitText(page,'드라이버 커리어');
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).events.length,CAREER),1);
 }else{
 await page.waitForFunction(([k,c])=>JSON.parse(localStorage.getItem(k))?.state.results.length===1 &&
   !JSON.parse(localStorage.getItem(k))?.careerOutbox && JSON.parse(localStorage.getItem(c))?.events.length===1,[KEY,CAREER],{timeout:15000});
 const driverRaw=()=>page.evaluate(k=>localStorage.getItem(k),CAREER);
 const settlementRaw=await page.evaluate(()=>window.__careerWrites.find(raw=>{
  const row=JSON.parse(raw);
  return row.events.length===1&&row.achievements.earned.includes('a01')&&!row.achievements.seen.includes('a01');
 }));
 assert.ok(settlementRaw,'capture the successful race settlement before its acknowledgement');
 const settlement=JSON.parse(settlementRaw),driverEvent=settlement.events[0];
 assert.equal(driverEvent.round,1);assert.equal(driverEvent.runId,opening.state.id);
 assert.equal(driverEvent.trackId,'harbor-ring');assert.ok(driverEvent.overtakes>=0);
 assert.ok(driverEvent.bestLapRound>=1&&driverEvent.bestLapRound<=10);
 assert.deepEqual(driverEvent.bestLapAugments,driverEvent.augments.slice(0,[1,3,5,7].filter(l=>l<=driverEvent.bestLapRound).length));
 console.log('PASS official best-lap loadout',driverEvent.bestLapRound,driverEvent.bestLapAugments.join('/'));
 const one=await saved(page),round=one.state.results[0];
 assert.equal(round.result.entries.length,8);assert.equal(round.result.entries.reduce((a,e)=>a+e.points,0),39);assert.ok(round.result.entries.every(e=>e.augments.length===4));
 // The finish controller normally opens the modal itself; its trigger is behind the backdrop.
 const resultDialog=page.locator('dialog#race-results');
 const autoOpened=await resultDialog.evaluate(d=>d.open);
 if(!autoOpened)await page.locator('#race-results-open').tap();
 console.log('PASS real result saved; dialog '+(autoOpened?'already open':'opened with results button'));
 await page.locator('dialog#race-results[open]').waitFor();
 await resultDialog.locator('[data-career-reward]').getByRole('heading',{name:/커리어 · \+\d+ XP/}).waitFor();
 const earnedNotice=resultDialog.locator('[data-career-achievements-new]');
 await earnedNotice.waitFor();assert.ok(Number(await earnedNotice.getAttribute('data-career-achievements-new'))>=1);
 // This notice is constructed only after the acknowledgement write. Capture
 // the durable baseline now, and compare exactly what the write was allowed to change.
 const scoredDriver=await driverRaw(),confirmed=JSON.parse(scoredDriver);
 const earnedState=confirmed.achievements;
 assert.ok(earnedState.earned.includes('a01')&&earnedState.seen.includes('a01'));
 const newSeen=earnedState.seen.filter(id=>!settlement.achievements.seen.includes(id));
 assert.equal(newSeen.length,Number(await earnedNotice.getAttribute('data-career-achievements-new')));
 assert.deepEqual(earnedState.seen,[...settlement.achievements.seen,...newSeen]);
 assert.ok(newSeen.every(id=>settlement.achievements.earned.includes(id)));
 const liveryNotice=resultDialog.locator('[data-career-liveries-new]');
 if(driverEvent.rank<=3){
  await liveryNotice.waitFor();assert.match(await liveryNotice.innerText(),/SOLAR FLARE/);
  assert.ok(confirmed.garage.unlocked.includes('solar-flare')&&confirmed.garage.seen.includes('solar-flare'));
  assert.equal(confirmed.garage.equipped,'original');
  console.log('PASS official podium unlocks a livery once without equipping it');
  if(dir){await liveryNotice.scrollIntoViewIfNeeded();await shot(page,'race-livery-unlock-844');
    await resultDialog.locator('[data-career-reward]').scrollIntoViewIfNeeded();}
 }
 const newHelmets=confirmed.helmets.seen.filter(id=>!settlement.helmets.seen.includes(id));
 const helmetNotice=resultDialog.locator('[data-career-helmets-new]');
 if(driverEvent.fastestLap)assert.ok(newHelmets.includes('inferno'));
 if(newHelmets.length){
  await helmetNotice.waitFor();
  assert.equal(Number(await helmetNotice.getAttribute('data-career-helmets-new')),newHelmets.length);
  assert.equal(confirmed.helmets.equipped,'helmet-original','rewards must not auto-equip');
  if(dir){await helmetNotice.scrollIntoViewIfNeeded();await shot(page,'race-helmet-unlock-844');}
 }
 console.log('PASS actual official cosmetic summary and one-time helmet acknowledgement',newHelmets.join(','));
 assert.deepEqual({...confirmed,achievements:{...earnedState,seen:settlement.achievements.seen},
  garage:{...confirmed.garage,seen:settlement.garage.seen},helmets:{...confirmed.helmets,seen:settlement.helmets.seen}},settlement,
  'acknowledging notices changes only seen IDs, not XP inputs or official records');
 const xp=v=>careerView(v.events,v.nickname).progress.totalXp;
 assert.equal(xp(confirmed),xp(settlement));
 const assertStableCareer=async()=>{
  const raw=await driverRaw(),current=JSON.parse(raw);
  assert.deepEqual(current.events,confirmed.events);
  assert.equal(xp(current),xp(confirmed));
  assert.deepEqual(current.achievements,earnedState);
  assert.equal(raw,scoredDriver);
 };
 console.log('PASS official 60Hz award summary and durable seen flags',earnedState.earned.join(','));
 await shot(page,'career-live-results-844');
 await btn(resultDialog,'챔피언십 순위').tap();
 await btn(page,'다음 경기 소개').waitFor();await accessibility(page,'result');console.log('PASS championship result, scores, and four layouts');
 await page.reload();await btn(page,'다음 경기 소개').waitFor();assert.deepEqual(await saved(page),one);await assertStableCareer();
 await btn(page,'획득 증강').tap();assert.equal(await page.locator('.build-list .line').count(),8);console.log('PASS refreshed result and archived builds for eight drivers');
 await btn(page,'다음 경기 소개').evaluate(n=>{n.click();n.click();});await btn(page,'경기 시작').waitFor();
 await page.reload();await waitText(page,'Aero Field');await shot(page,'round2-intro');assert.deepEqual(await saved(page),one);await assertStableCareer();console.log('PASS round 2 introduction and unchanged score on reload');
 await btn(page,'경기 시작').tap();await card.first().waitFor({timeout:120000});
 const nextUrl=page.url();assert.equal(new URL(nextUrl).searchParams.get('track'),'aero-field');
 assert.equal(await page.evaluate(()=>__agp3d.snapshot().raceSelection.offer.lap),1);assert.deepEqual(await saved(page),one);await assertStableCareer();console.log('PASS real 8x10 / 39; four natural choices; three guarded 2s resumes; result/reload; round 2');
 await page.goto(raceUrl);await btn(page,'다음 경기 소개').waitFor({timeout:90000});assert.deepEqual(await saved(page),one);await assertStableCareer();
 await page.goto(nextUrl+'&race=1');await waitText(page,'시즌 경기를 열 수 없습니다');assert.deepEqual(await saved(page),one);
 await page.unroute(view3d);await page.route(view3d,r=>r.fulfill({contentType:'text/javascript',body:'export function startView3d(){ throw Error("old runtime was executed"); }'}));
 await page.goto(nextUrl);await waitText(page,'이전 버전');assert.deepEqual(await saved(page),one);
 console.log('PASS stale first-round URL idempotent; invalid and mixed-cache season route fail closed');
 }
 await storageEdges();assert.deepEqual(errors,[]);console.log('PASS software Chromium; not physical iPhone/iPad Safari or real-time FPS');
}catch(error){
 const diagnostic=await page.evaluate(()=>({url:location.href,text:document.body.innerText.slice(-1100),
   state:window.__agp3d?.snapshot?.()?.status,reason:window.__agp3d?.snapshot?.()?.msgBody,hidden:document.hidden,
   offer:window.__agp3d?.snapshot?.()?.raceSelection?.offer?.lap,
   nodes:document.querySelector('#race-augment-overlay')?.shadowRoot?.querySelector('.card')?.getBoundingClientRect()?.toJSON(),
   qa:!!window.__champQA})).catch(()=>null);
 console.error('Browser state',JSON.stringify(diagnostic),'errors:',errors,error);throw error;
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
