// 시즌 전체 점검(보고용, 게임에 포함되지 않음): 실제 시즌 화면을 눌러 1전부터 10전, 결산까지 진행한다.
// node tools/season-audit.mjs <시드> <난이도 easy|normal|hard> <결과 JSON 경로>
// 격리된 임시 Chromium 과 빈 저장소를 쓴다. 순위·점수·카드 후보·시간은 건드리지 않는다.
// 사람 차 입력만 AI 판단을 버튼 입력(-1·0·1)으로 바꿔 넣고, 첫 화면 뒤 그리기를 생략한다.
// 아래 hook 은 tests/championship-checkpoint.check.mjs 와 같은 검사용 코드다.
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {startServer,BASE} from './serve.mjs';
const [seedArg='93',difficulty='normal',out='season-audit.json']=process.argv.slice(2),seed=Number(seedArg);
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE,hub=base+'season.html';
const browser=await chromium.launch({args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--js-flags=--expose-gc']});
const key='augment-gp.championship.v1',prefix='augment-gp.championship.checkpoint.v1.';
const source=await readFile(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
const anchor="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
assert.equal(source.split(anchor).length,2);assert.equal(source.split(draw).length,2);
const hook=`
window.__checkpointQA=(()=>{
 let policy,api,carry=[0,0,0],pumping=false,script=null,scriptStart=0,record=null;
 function stop(){if(raf)cancelAnimationFrame(raf);raf=0;}
 function state(){
   const r=drive.race,s=drive.selection.snapshot(),o=s.offer;
   return {tick:r.tick,phase:raceResults.snapshot().phase,held:drive.selection.held,
     selection:{next:s.nextLap,remaining:s.remainingRerolls,owned:s.owned,offer:o&&
       {lap:o.lap,revision:o.revision,candidates:o.candidates,tier:o.tier,locks:o.rerollLocks}},
     cars:r.cars.map(c=>({id:c.id,type:c.driver.type,session:api.session(c.session),held:c.session.held,
       times:c.session.lapTimes,aug:api.augment(r,c.id),damage:api.damage(r,c.id),
       repair:api.repair(r,c.id),synergy:api.synergy(r,c.id)}))};
 }
 function buttons(){
   const r=drive.race,t=r.tick+1,c=r.byId[drive.carId];
   if(script){const f=script[t-scriptStart-1];if(f===undefined)throw Error('input trace exhausted at '+t);return f;}
   if(t<=api.go(r.lights)+10)return 1;
   const f=policy.peek({tick:t,state:api.session(c.session),lead:api.ahead(r,c),traffic:api.traffic(r,c)});policy.commit();
   const v=[f.steer,f.throttle,f.brake].map((x,k)=>{carry[k]+=x;const d=carry[k]>=0.5?1:carry[k]<=-0.5?-1:0;carry[k]-=d;return d;});
   return (v[0]+1) | (v[1]>0?4:0) | (v[2]>0?8:0) | (f.recover?16:0);
 }
 return {get pumping(){return pumping;},async attach(){
   stop();frameStepForTest=1000/60;
   const [a,s,t,r,g,d,h,y]=await Promise.all([import('../sim/ai.js'),import('../sim/session.js'),import('../sim/contact.js'),import('../sim/race.js'),import('../sim/augment.js'),import('../sim/damage.js'),import('../sim/damage-recovery.js'),import('../sim/synergy-runtime.js')]);
   policy=a.createAiDriver(drive.carId,drive.race.track,{pace:1});
   api={session:s.sessionView,ahead:t.carAhead,traffic:t.nearbyTraffic,go:r.goTickOf,augment:g.augmentationView,damage:d.damageOf,repair:h.readRepair,synergy:y.synergyRaceView};
   stop();return state();
 },state,record(){record=[];},trace(){return record;},play(seq){script=seq;scriptStart=drive.race.tick;},clear(){script=null;},
 run(max,stopLap=null){stop();pumping=true;
   try{for(let i=0;i<max;i++){
     if(drive.selection.held||raceResults.snapshot().phase==='complete')break;
     const before=drive.race.tick;
     // Only issue new inputs in an active driving frame, never a preparation/selection.
     let bits=1;
     if(!preparing()&&!paused){
       bits=buttons();
       const throttle=(bits&4)?1:0,brake=(bits&8)?1:0,steer=(bits&3)-1;
       drive.setInput({steer,steerHeld:steer!==0,throttle,manualThrottle:!!throttle,brake});
       if(bits&16)drive.requestRecover();
     }
     loop(performance.now());stop();
     // After the human crosses the line the real results controller can settle
     // the remaining opponents in a batch; those are not player-input samples.
     if(drive.race.tick-before>1&&(record||script||!drive.race.byId[drive.carId].finished))throw Error('non-unit sampled physics advance');
     if(record&&drive.race.tick!==before)record.push(bits);
     if(stopLap!==null&&drive.session.lap>=stopLap)break;
   }}finally{pumping=false;}
   return {tick:drive.race.tick,lap:drive.session.lap,held:drive.selection.held,phase:raceResults.snapshot().phase};
 }};
})();`;
const instrumented=source
 .replace('    raf = requestAnimationFrame(loop);','    if (!window.__checkpointQA) raf = requestAnimationFrame(loop);') // first real RAF renders once, test drives subsequent frames
 .replace('      syncSelection();','      if (!window.__checkpointQA?.pumping || selectionHeld()!==wasSelectionHeld || selectionHeld()) syncSelection();')
 .replace('    proximity?.update(!paused','    if (!window.__checkpointQA?.pumping) proximity?.update(!paused')
 .replace(draw,'    if (st.firstFrameMs === null) scene.frame(dt, rearViewFrame(now));').replace('if (drive) updateDash();','if (drive && !window.__checkpointQA?.pumping) updateDash();').replace('if (minimap) minimap.update(','if (minimap && !window.__checkpointQA?.pumping) minimap.update(').replace(anchor,hook+anchor);

const report={seed,difficulty,rounds:[],problems:[],console:[],started:new Date().toISOString()};
const save=()=>writeFile(out,JSON.stringify(report,null,1));
const problem=(round,what,detail)=>{report.problems.push({round,what,detail});console.log('문제',round,what,JSON.stringify(detail)?.slice(0,300));};
const ctx=await browser.newContext({hasTouch:true,viewport:{width:1194,height:834},deviceScaleFactor:1});
await ctx.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/u,r=>r.fulfill({contentType:'text/javascript',body:instrumented}));
await ctx.addInitScript(seed=>{if(!location.pathname.endsWith('/season.html'))return;
  const orig=crypto.getRandomValues.bind(crypto);Object.defineProperty(crypto,'getRandomValues',{value(b){if(b instanceof Uint32Array&&b.length===1){b[0]=seed;return b;}return orig(b);}});},seed);
const p=await ctx.newPage();p.setDefaultTimeout(40000);
let where='시작';
p.on('pageerror',e=>report.console.push([where,'pageerror',e.message]));
p.on('console',m=>{if(['error','warning'].includes(m.type()))report.console.push([where,m.type(),m.text().slice(0,300)]);});
p.on('response',r=>{if(r.status()>=400)report.console.push([where,'http '+r.status(),r.url().slice(base.length)]);});
p.on('request',r=>{if(!/^(blob:|data:)/.test(r.url())&&!r.url().startsWith(base))report.console.push([where,'외부 요청',r.url()]);});
const button=n=>p.getByRole('button',{name:n,exact:true}),state=()=>p.evaluate(()=>__checkpointQA.state());
const saved=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const cdp=await ctx.newCDPSession(p);
// 이 Chromium 이 띄운 프로세스만 더한다
const rss=()=>{const all=readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(pid=>{try{const s=readFileSync('/proc/'+pid+'/status','utf8');return {pid,pp:/PPid:\s+(\d+)/.exec(s)[1],kb:+(/VmRSS:\s+(\d+)/.exec(s)?.[1]??0),cmd:readFileSync('/proc/'+pid+'/cmdline','utf8')};}catch{return null;}}).filter(Boolean);
  const mine=new Set([String(process.pid)]);for(let i=0;i<6;i++)for(const x of all)if(mine.has(x.pp))mine.add(x.pid);mine.delete(String(process.pid));
  const o={};for(const x of all)if(mine.has(x.pid)){const t=/--type=([\w-]+)/.exec(x.cmd)?.[1]??'browser';o[t]=Math.round((o[t]??0)+x.kb/1024);}return o;};
const memory=async()=>{await cdp.send('HeapProfiler.collectGarbage');const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  return {heapMB:+(m.JSHeapUsedSize/1048576).toFixed(1),nodes:m.Nodes,listeners:m.JSEventListeners,documents:m.Documents,rss:rss()};};
await cdp.send('Performance.enable');
async function attach(){await p.waitForFunction(()=>window.__checkpointQA&&window.__agp3d?.snapshot()?.firstFrameMs!=null,null,{timeout:120000});return p.evaluate(()=>__checkpointQA.attach());}
async function equip(round,lap){
  const o=p.locator('#race-augment-overlay'),card=o.locator('.card[data-card-id]');
  const offer=await p.evaluate(()=>__agp3d.snapshot().raceSelection.offer);
  if(offer?.lap!==lap)problem(round,'카드 순서',{want:lap,got:offer?.lap});
  if(await card.count()!==3)problem(round,'카드 장수',{lap,count:await card.count()});
  const at=(round+lap)%3,id=await card.nth(at).getAttribute('data-card-id');
  await card.nth(at).evaluate(n=>n.click());await o.locator('#confirm').evaluate(n=>n.click());
  return id;
}
async function go(until,stopLap=null){let x;for(let i=0;i<150;i++){x=await p.evaluate(n=>__checkpointQA.run(480,n),stopLap);if(until(x))return x;}throw Error('다음 사건에 도달하지 못함 '+JSON.stringify(x));}
const settle=()=>p.evaluate(async()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('augment-gp.championship.checkpoint.v1.'));if(k&&navigator.locks)await navigator.locks.request(k,()=>{});});
const checkpoint=()=>p.evaluate(x=>Object.entries(localStorage).filter(([k])=>k.startsWith(x)).map(([k,v])=>({k:k.slice(-3),bytes:v.length,seq:JSON.parse(v).sequence,payload:!!JSON.parse(v).payload})),prefix);
async function resume(round,label){
  await settle();const before=await state(),old=await saved();
  await p.goto(hub);await p.getByRole('button',{name:/이어하기/}).first().click();await button(round+'전 경기 소개').click();await button('경기 이어하기').click();
  const t=Date.now();await p.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});const ms=Date.now()-t;
  const after=await attach();
  let same=true;try{assert.deepEqual(after,before);}catch(e){same=false;problem(round,'이어하기 상태 다름 '+label,{tick:[before.tick,after.tick],owned:[before.selection.owned,after.selection.owned],diff:e.message.slice(0,500)});}
  try{assert.deepEqual((await saved()).state,old.state);}catch{problem(round,'이어하기가 시즌 기록을 바꿈',label);}
  return {label,tick:before.tick,restoredTick:after.tick,same,ms};
}
const total=Object.fromEntries([...Array(8)].map((_,i)=>['car-'+i,0]));
try{
  await p.goto(hub+'#new');await p.getByLabel('시즌 난이도').selectOption(difficulty);await button('시즌 생성').click();await button('1전 경기 소개').waitFor();
  const opening=await saved();report.schedule=opening.state.schedule;
  for(let round=1;round<=10;round++){
    where=round+'전';const row={round,track:opening.state.schedule[round-1],cards:[],resume:[]},t0=Date.now();
    if(round===1)await button('1전 경기 소개').click();
    await button('경기 시작').click();await p.waitForURL('**/*seasonRound='+round+'*');
    if(new URL(p.url()).searchParams.get('track')!==row.track)problem(round,'코스 다름',p.url());
    await attach();row.loadMs=await p.evaluate(()=>__agp3d.snapshot().firstFrameMs);
    // 이어하기를 경기마다 다른 지점에서 한다: 3·5·7랩 카드 화면, 짝수 전은 랩 경계도 함께
    const offerLap=[3,5,7][round%3],lapStop=round%2===0?[4,6,8,9,2][round/2-1]:null;
    for(const lap of [1,3,5,7]){
      if(lap===offerLap)row.resume.push(await resume(round,lap+'랩 카드 화면'));
      row.cards.push(await equip(round,lap));
      if(lapStop!==null&&lapStop>=lap&&lapStop<(lap===7?10:lap+2)&&lapStop>1){
        await go(x=>x.lap>=lapStop||x.held,lapStop);row.resume.push(await resume(round,lapStop+'랩 완료 경계'));
      }
      const x=await go(x=>lap===7?x.phase==='complete':x.held);row.ticks=x.tick;
      if(lap===3)row.checkpoint=await checkpoint();
    }
    await p.waitForFunction(([k,n])=>JSON.parse(localStorage.getItem(k)).state.results.length===n,[key,round],{timeout:40000});
    const all=(await saved()).state.results,res=all[round-1].result;
    if(res.entries.reduce((a,e)=>a+e.points,0)!==39||res.entries.length!==8)problem(round,'점수 합계',res.entries.map(e=>e.points));
    if(res.entries.some((e,i)=>e.rank!==i+1))problem(round,'순위 번호',res.entries.map(e=>e.rank));
    if(res.entries.some((e,i,a)=>i&&(a[i-1].adjustedElapsedTime??a[i-1].finishTime)>(e.adjustedElapsedTime??e.finishTime)+1e-6))problem(round,'완주 시각과 순위가 어긋남',res.entries.map(e=>[e.carId,e.finishTime,e.adjustedElapsedTime]));
    const me=res.entries.find(e=>e.carId==='car-0');
    if(JSON.stringify(me.augments)!==JSON.stringify(row.cards))problem(round,'기록된 카드가 고른 카드와 다름',[me.augments,row.cards]);
    for(const e of res.entries)total[e.carId]+=e.points;
    Object.assign(row,{rank:me.rank,points:me.points,order:res.entries.map(e=>e.carId),
      times:res.entries.map(e=>+e.elapsedTime.toFixed(3)),
      snapshot:await p.evaluate(()=>{const s=__agp3d.snapshot();return {recoveries:s.drive.race.cars.map(c=>[c.id,c.recoveries]),contacts:s.drive.race.contact?.starts};}),raceMemory:await memory()});
    const dialog=p.locator('dialog#race-results');if(!await dialog.evaluate(d=>d.open))await p.locator('#race-results-open').click();
    await dialog.getByRole('button',{name:'챔피언십 순위',exact:true}).click();
    await button(round<10?'다음 경기 소개':'시즌 최종 결산').waitFor();
    row.hubMemory=await memory();row.storageKB=Math.round(await p.evaluate(()=>Object.entries(localStorage).reduce((a,[k,v])=>a+k.length+v.length,0))/1024);
    row.checkpointAfter=await checkpoint();
    await button('누적 순위').click();
    const shown=await p.locator('tbody tr').allInnerTexts();
    row.standings=shown.map(x=>x.replace(/\s+/g,' '));
    const want=Object.values(total).sort((a,b)=>b-a);
    const got=await p.evaluate(async k=>{const {championshipStandings}=await import('./js/sim/championship.js');return championshipStandings(JSON.parse(localStorage.getItem(k)).state).map(x=>[x.carId,x.points]);},key);
    if(got.some(([id,v],i)=>total[id]!==v||v!==want[i]))problem(round,'누적 점수가 따로 더한 값과 다름',{got,total});
    if(shown.length!==8||shown.some((x,i)=>!new RegExp('(^|\\D)'+got[i][1]+'(\\D|$)').test(x)))problem(round,'화면 누적 순위와 기록이 다름',{shown,got});
    row.wallSec=Math.round((Date.now()-t0)/1000);report.rounds.push(row);await save();
    console.log(round+'전',row.track,'P'+row.rank,row.points+'점',row.cards.join('/'),row.resume.map(r=>r.label+(r.same?' 같음':' 다름')).join(', '),JSON.stringify(row.raceMemory),row.wallSec+'초');
    if(round<10){await button('다음 경기 소개').click();await button('경기 시작').waitFor();}
  }
  where='결산';
  await button('시즌 최종 결산').click();await p.getByRole('heading',{level:1}).first().waitFor();
  report.final={heading:await p.locator('h1').allInnerTexts(),table:(await p.locator('tbody tr').allInnerTexts()).map(x=>x.replace(/\s+/g,' ')),total};
  await p.reload();const again=(await p.locator('tbody tr').allInnerTexts()).map(x=>x.replace(/\s+/g,' '));
  if(JSON.stringify(again)!==JSON.stringify(report.final.table))problem('결산','새로고침 뒤 결산이 다름',again);
  await button('10전 종합 기록').click();if(await p.locator('details').count()!==10)problem('결산','종합 기록 수',await p.locator('details').count());
  const endState=(await saved()).state;
  await p.goto(hub);await p.getByRole('button',{name:/완료 시즌 기록/}).waitFor();
  report.continueAfterFinal=await p.getByRole('button',{name:/이어하기/}).evaluateAll(b=>b.map(x=>[x.innerText.replace(/\s+/g,' '),x.disabled]));
  await p.getByRole('button',{name:/새 시즌/}).first().click();await button('시즌 생성').click();await button('취소').click();
  if(JSON.stringify((await saved()).state)!==JSON.stringify(endState))problem('결산','새 시즌 취소가 기록을 바꿈',null);
  report.finished=true;
}catch(e){problem(where,'진행 막힘',{error:String(e).slice(0,700),page:await p.evaluate(()=>({url:location.href,text:document.body.innerText.slice(-500),offer:window.__agp3d?.snapshot?.().raceSelection?.offer?.lap,tick:window.__agp3d?.snapshot?.().drive?.tick})).catch(()=>null)});}
finally{await save();await browser.close();server.closeAllConnections();server.close();}
console.log('끝 문제',report.problems.length,'콘솔',report.console.length);
