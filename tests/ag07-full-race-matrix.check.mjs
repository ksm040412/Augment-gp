// Actual AG07 routes and race loop, accelerated between checkpoints by a
// Playwright-only hook. No app files, laps, scores, cards or inputs are rewritten;
// only car-0 uses the stock AI proxy. A real WebGL first frame is required;
// between checkpoints the test may suppress draws while retaining real UI,
// timers, physics and results. This is not real-device FPS QA.
import { menuReady, readCircuits } from './helpers/circuit-menu.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import {
  CANONICAL_IDS, MATRIX_SCENARIOS, inspectInventory, chooseReplayCard, pickerQuery,
} from '../tools/verify-ag07-races.mjs';
import { STAGE4_AUGMENTS } from '../js/sim/augment-catalog.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';

const raw=process.argv.slice(2);
assert.ok(raw.every(x=>CANONICAL_IDS.includes(x)||MATRIX_SCENARIOS.some(r=>r.id===x)));
assert.equal(new Set(raw).size,raw.length);
assert.ok(raw.filter(x=>MATRIX_SCENARIOS.some(y=>y.id===x)).length<=1);
const scenario=MATRIX_SCENARIOS.find(r=>raw.includes(r.id))??MATRIX_SCENARIOS[0];
const inventory=inspectInventory();
const requested=raw.filter(x=>CANONICAL_IDS.includes(x));
const courses=inventory.filter(c=>!requested.length||requested.includes(c.id));
const { chromium }=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({
  ...(process.env.AGP_CHROMIUM?{executablePath:process.env.AGP_CHROMIUM}:{}),
  args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'],
});
const server=await startServer(0);
const base='http://127.0.0.1:'+server.address().port+BASE;
const viewport={width:1024,height:576};
const reader=p=>p.evaluate(()=>window.__agp3d.snapshot());
const progress=(...msg)=>{if(process.env.AGP_REPLAY_VERBOSE==='1')console.error('[AG07 replay]',...msg);};

function watch(p){
  const errors=[],requests=[],badHttp=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>requests.push(req.url()));
  p.on('response',res=>{if(res.status()>=400)badHttp.push([res.status(),res.url()]);});
  return {requests,assertClean(){
    assert.deepEqual(errors,[]);
    assert.deepEqual(badHttp,[]);
    assert.ok(requests.every(url=>url.startsWith(base)||url.startsWith('blob:')||url.startsWith('data:')),'Unexpected off-origin asset request');
  }};
}

async function awaitRace(p){
  await p.waitForFunction(()=>{
    const s=window.__agp3d?.snapshot();
    return s?.status==='failed'||(s?.status==='running'&&s.firstFrameMs!==null);
  },undefined,{timeout:60_000});
  const s=await reader(p);
  assert.equal(s.status,'running',JSON.stringify({reason:s.reason,title:s.msgTitle}));
  assert.equal(s.drive.race.cars.length,8);
  assert.equal(s.drive.race.laps,10);
  return s;
}

async function verifyPicker(){
  const p=await browser.newPage({viewport,hasTouch:true});
  const log=watch(p);
  try {
    await p.goto(base+'ag07.html');
    const readLinks=()=>readCircuits(p);
    const normal=await readLinks();
    assert.equal(normal.length,10);
    assert.equal(new Set(normal.map(x=>x.shape)).size,10);
    assert.ok(normal.every(x=>x.shape?.length>200));
    for(const [i,c] of inventory.entries()){
      assert.equal(normal[i].name,c.ko);
      assert.equal(normal[i].href,'./?'+pickerQuery(c.id));
    }
    await p.locator('input[name=camera][value=tcam]').check();
    await p.locator('input[name=camera][value=cockpit]').check();
    await p.locator('input[name=difficulty][value=hard]').check();
    const alternate=await readLinks();
    alternate.forEach((a,i)=>assert.equal(a.href,'./?'+pickerQuery(inventory[i].id,{camera:'cockpit',difficulty:'hard'})));
    // One genuine chooser click and the real driver's menu return, without
    // the replay hook or a seeded query override.
    await p.locator('.course[data-course=aero-field]').tap();
    assert.ok(new URL(p.url()).pathname.endsWith('ag07.html'),'카드만 골라서는 경기로 가지 않는다');
    await p.locator('#ag07-go').tap();
    const aero=await awaitRace(p);
    assert.equal(aero.ag07.course,'aero-field');
    assert.equal(aero.ag07.practice,false);
    assert.equal(aero.ag07.catalogSize,29);
    assert.equal(aero.view,'cockpit');
    assert.equal(aero.drive.race.setup.difficulty,'hard');
    assert.equal(aero.raceSelection.offer.lap,1);
    assert.equal(aero.opponentAugments.receipts.length,7);
    const picker=p.locator('#race-augment-overlay');
    await picker.locator('.card:not([data-card-id=L03])').first().tap();
    await picker.locator('#confirm').tap();
    await p.waitForFunction(()=>window.__agp3d.snapshot().raceSelection.owned.length===1);
    await p.getByRole('button',{name:'일시정지'}).tap();
    const menu=p.locator('#ag06-pause-menu');
    await menu.locator('[data-ag06-action="return"]').press('Enter');
    const confirm=menu.locator('[data-ag06-action="return-confirm"]');
    await confirm.waitFor({state:'visible'});
    await Promise.all([
      p.waitForURL(base+'ag07.html?track=aero-field&diff=hard',{waitUntil:'domcontentloaded',timeout:60000}),
      confirm.press('Enter'),
    ]);
    await menuReady(p);
    assert.equal(await p.locator('.course').count(),10);
    assert.equal(await p.locator('.course input:checked').getAttribute('value'),'aero-field');
    log.assertClean();
    return normal.map(x=>x.href);
  } finally { await p.close(); }
}

async function verifyUnregisteredRoute(){
  const p=await browser.newPage({viewport});
  const log=watch(p);
  try{
    await p.goto(base+'?view=3d&race=1&art=ag07&track=not-a-registered-circuit&dpr=1');
    await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='failed',undefined,{timeout:60_000});
    const s=await reader(p);
    assert.equal(s.reason,'data');
    assert.equal(s.drive,null);
    assert.equal(s.raceSelection,null);
    assert.equal(s.opponentAugments,null);
    log.assertClean();
  } finally {await p.close();}
}

const browserHook=`
  let drive = null;
  window.__ag07RaceWitness=Object.freeze({
    model:()=>drive,
    segment(){
      if(selectionHeld()||preparing()||paused||raceEnded())throw Error('Test cannot start at a held boundary');
      let frame=0;
      drive.hide(); drive.show();
      drive.frame(0,true,true);
      while(!drive.selection?.held&&!drive.race.byId[PLAYER_CAR].finished&&frame<60000)
        drive.frame(++frame*1000/60,true,true);
      drive.hide(); drive.show(); syncSelection();
      return {finished:drive.race.byId[PLAYER_CAR].finished,held:!!drive.selection?.held,tick:drive.race.tick};
    },
  });
`;

async function installHarness(p){
  await p.addInitScript(()=>{
    window.__ag07InstallProxy=async drive=>{
      if(drive.race.tick!==0)throw Error('Test proxy must be assigned to the initial grid');
      const [{createAiDriver},{setDriver}]=await Promise.all(['ai','race'].map(name=>
        import(new URL('./js/sim/'+name+'.js',location.href))));
      setDriver(drive.race,'car-0',createAiDriver('car-0',drive.race.track),{log:false});
    };
  });
  await p.route(url=>url.href.startsWith(base)&&url.pathname.endsWith('/js/ui/view3d.js'),async route=>{
    const response=await route.fetch();
    const source=await response.text();
    const needle='  let drive = null;';
    const startup='    if(drive.selection){';
    assert.equal(source.split(needle).length,2,'Race witness injection anchor changed');
    assert.equal(source.split(startup).length,2,'Race construction injection anchor changed');
    const draw='    scene.frame(dt, rearViewFrame(now));';
    assert.equal(source.split(draw).length,2,'Scene draw injection anchor changed');
    await route.fulfill({response,body:source.replace(needle,browserHook)
      .replace(startup,'    await window.__ag07InstallProxy(drive);\n'+startup)
      .replace(draw,'    if(!window.__ag07NoMoreSceneDraws){ '+draw.trim()+' }')});
  });
}

async function confirmVisibleCard(p,offer,receiptCount){
  const cardId=chooseReplayCard(offer,STAGE4_AUGMENTS);
  const ui=p.locator('#race-augment-overlay');
  if(offer.lap>1)await p.evaluate(()=>window.__agp3d.setFrameStep(250));
  await ui.locator('.card[data-card-id="'+cardId+'"]').tap();
  await ui.locator('#confirm').tap();
  await p.waitForFunction(n=>{
    const s=window.__agp3d.snapshot();
    return s.raceSelection?.owned.length===n&&!s.raceSelection.offer&&!s.raceResume?.holding;
  },receiptCount,{timeout:60_000});
  if(offer.lap>1)await p.evaluate(()=>window.__agp3d.setFrameStep(null));
  return cardId;
}

async function verifyRace(course, unseededPickerHref){
  const p=await browser.newPage({viewport,hasTouch:true,deviceScaleFactor:1});
  const log=watch(p);
  try{
    await installHarness(p);
    const url=new URL(unseededPickerHref,base);
    url.searchParams.set('catalog','20'); // Keep the known historical comparison replay.
    if(scenario.difficulty!=='normal')url.searchParams.set('diff',scenario.difficulty);
    url.searchParams.set('seasonSeed',String(scenario.gridSeed));
    url.searchParams.set('launchSeed',String(scenario.launchSeed));
    url.searchParams.set('dpr','1');
    await p.goto(url.href);
    const start=await awaitRace(p);
    assert.equal(start.art,'ag07');
    assert.equal(start.ag07.course,course.id);
    assert.equal(start.ag07.practice,course.isPractice);
    assert.equal(start.ag07.stage4,course.isPractice?undefined:true);
    assert.equal(start.ag07.sceneryReady,true);
    assert.equal(start.track.length,course.length);
    assert.equal(start.track.name,course.ko);
    assert.equal(start.ag07.launch.goTick,ag07LaunchPlan(url.searchParams,null).goTick);
    assert.equal(start.drive.race.setup.difficulty,scenario.difficulty);
    assert.equal(start.rivals.count,7);
    progress(course.id,'first WebGL frame loaded');
    await p.evaluate(()=>{window.__ag07NoMoreSceneDraws=true;});
    const wheels=start.artDetail.vehicles;
    assert.equal(wheels.highWheels+wheels.nearWheels+wheels.farWheels,32);
    assert.ok(log.requests.includes(base+'data/'+course.file));
    if(course.isPractice){
      assert.equal(start.raceSelection,null);
      assert.equal(start.opponentAugments,null);
      assert.deepEqual(start.ag06.owned,[]);
      assert.match(await p.locator('.ag07-race-type').innerText(),/연습 · 증강 없음/);
      assert.ok(log.requests.includes(base+course.sceneryFile));
    } else {
      assert.equal(start.raceSelection.offer.lap,1);
      assert.equal(start.opponentAugments.receipts.length,7);
      assert.deepEqual(start.opponentAugments.tierOrder,start.raceSelection.tierOrder);
    }
    const playerCards=[];
    const milestones=course.isPractice?[]:[1,3,5,7];
    for(const lap of milestones){
      const s=await reader(p);
      const {offer,stopTick,error}=s.raceSelection;
      assert.equal(error,null);
      assert.equal(offer.lap,lap);
      assert.equal(s.drive.tick,stopTick);
      playerCards.push(await confirmVisibleCard(p,offer,playerCards.length+1));
      progress(course.id,'confirmed',lap,playerCards.at(-1));
      const stop=await p.evaluate(()=>window.__ag07RaceWitness.segment());
      assert.equal(stop.held,lap<7);
      assert.equal(stop.finished,lap===7);
    }
    if(course.isPractice){
      const stop=await p.evaluate(()=>window.__ag07RaceWitness.segment());
      assert.equal(stop.held,false);
      assert.equal(stop.finished,true);
    }
    progress(course.id,'player finished; beginning browser results');
    const dialog=p.getByRole('dialog',{name:'경기 결과'});
    await dialog.waitFor({timeout:90_000});
    assert.equal(await dialog.locator('tbody tr').count(),8);
    const s=await reader(p);
    const result=s.raceResult.result;
    assert.equal(s.raceResult.phase,'complete');
    assert.equal(result.pointsTotal,39);
    assert.deepEqual(result.entries.map(r=>r.points),[10,8,6,5,4,3,2,1]);
    const lapCounts=await p.evaluate(()=>window.__ag07RaceWitness.model().race.cars.map(c=>[c.id,c.session.lap,c.session.lapTimes.length,c.finished]));
    assert.ok(lapCounts.every(([,lap,n,done])=>lap===10&&n===10&&done));
    if(course.isPractice){
      assert.equal(s.raceSelection,null);
      assert.equal(s.opponentAugments,null);
      assert.ok(result.entries.every(r=>!r.augments));
      assert.equal(await dialog.getByRole('button',{name:'증강 조합 보기'}).count(),0);
    } else {
      assert.deepEqual(s.raceSelection.owned,playerCards);
      assert.deepEqual(s.opponentAugments.errors,[]);
      assert.equal(s.opponentAugments.receipts.length,28);
      assert.deepEqual(result.entries.find(r=>r.carId==='car-0').augments,playerCards);
      for(const entry of result.entries.filter(r=>r.carId!=='car-0')){
        const history=s.opponentAugments.cars[entry.carId].history;
        assert.deepEqual(history.map(x=>x.lap),milestones);
        for(const x of history){
          assert.equal(x.tier,STAGE4_AUGMENTS[x.cardId]?.tier);
          const lapStart=x.cardId==='R05'||x.cardId==='L04';
          const expectedEffect=x.cardId==='C06'?null:lapStart&&x.lap===1?start.ag07.launch.goTick+1:x.tick+1;
          assert.equal(x.effectTick,expectedEffect,x.cardId+' lap '+x.lap);
        }
        assert.deepEqual(history.map(x=>x.cardId),entry.augments);
      }
      await dialog.getByRole('button',{name:'증강 조합 보기'}).tap();
      assert.ok(await dialog.locator('#race-results-augments').isVisible());
    }
    log.assertClean();
    return {track:course.id,scenario:scenario.id,practice:course.isPractice,finishes:result.entries.length,
      laps:lapCounts.reduce((a,c)=>a+c[2],0),points:result.pointsTotal,playerCards,rivalReceipts:s.opponentAugments?.receipts.length??0,
      goTick:start.ag07.launch.goTick,finishOrder:result.entries.map(r=>r.carId),contactStarts:s.drive.race.contact.starts,
      recoveries:s.drive.race.cars.reduce((a,c)=>a+c.recoveries,0)};
  } finally {await p.close();}
}

try{
  const hrefs=await verifyPicker();
  await verifyUnregisteredRoute();
  console.log(JSON.stringify({picker:10,alternateCabinAndDifficultyLinks:true,actualPracticeClickAndReturn:true,unknownCourseFailsBeforeRace:true}));
  for(const c of courses){
    try{console.log(JSON.stringify(await verifyRace(c,hrefs[CANONICAL_IDS.indexOf(c.id)])));}
    catch(e){
      process.exitCode=1;
      console.error(JSON.stringify({failed:true,track:c.id,scenario:scenario.id,reason:e.message.slice(0,1100)}));
    }
  }
} finally {
  await browser.close();
  server.close();
}
