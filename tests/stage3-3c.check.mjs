// True 3D 8-car URL, native card touches, genuine 60Hz racing. Chromium supplies
// 30/60 virtual rendering and samples heavy software rasterizing at checkpoints.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { AG06_RARITIES } from '../js/ui/ag06-augments.js';
import { racePaces, raceStyles, raceCardSeed, raceGridSettings } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const guide=process.env.AGP_COUNTDOWN_CAPTURE;
if(guide)mkdirSync(guide,{recursive:true});
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const grid=raceGridSettings(), setup={round:1,difficulty:'normal'};
const model=createRaceLoop(track,{order:grid.order,paces:racePaces(setup),styles:raceStyles(),selectAugments:true,selectOpponentAugments:true,
  selectionSeed:raceCardSeed(grid.seasonSeed,1,59),lights:ag07LaunchPlan(new URLSearchParams('launchSeed=59')).lights});
const pilot=createTestDriver(track,DEFAULT_CAR), ms=1000/60, plan=[], selections=[];
let t=0;
model.frame(t,true,true);
while(!model.race.byId['car-0'].finished && model.race.tick<45000){
  if(model.selection.held){
    const o=model.selection.snapshot().offer;
    const id=o.candidates.find(c=>!['L02','L03'].includes(c))??o.candidates[0];
    selections.push({lap:o.lap,id,tick:model.race.tick});
    assert.ok(model.confirmSelection({offerId:o.id,cardId:id}).ok);
    model.frame(t,true,true);
  }
  const controls=pilot(model.session);plan.push(controls);model.playInputs([controls]);
  t+=ms;model.frame(t,true,true);
}
assert.deepEqual(selections.map(o=>o.lap),[1,3,5,7]);
const settle=createRaceFinish(model.race);
while(settle.snapshot().phase==='settling')settle.advance();
const reference=settle.snapshot().result;
assert.equal(reference.pointsTotal,39);

const server=await startServer(0), url=`http://127.0.0.1:${server.address().port}${BASE}?view=3d&race=1&dpr=1&launchSeed=59&stage4=0`;
const exe=process.env.AGP_CHROMIUM;
const browser=await chromium.launch(exe?{executablePath:exe,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:undefined);
const sameRank=r=>r.entries.map(({carId,rank,points,augments})=>[carId,rank,points,augments??null]);
const resultCapture=process.env.AGP_RESULT_CAPTURE;
if(resultCapture)mkdirSync(resultCapture,{recursive:true});
async function checkAugmentResult(p, result, cam) {
  const dialog=p.getByRole('dialog',{name:'경기 결과'});
  const open=p.getByRole('button',{name:'결과 보기'});
  const change=dialog.locator('.race-results-switch');
  const scroll=dialog.locator('.race-results-table');
  const panel=dialog.locator('#race-results-augments');
  const table=dialog.getByRole('table');
  await dialog.waitFor();
  assert.equal(await change.getAttribute('aria-expanded'),'false');
  assert.ok(await table.isVisible());
  assert.equal(await panel.locator('img').count(),0);
  if(cam==='tcam'){
    const cdp=await p.context().newCDPSession(p);
    await p.setViewportSize({width:667,height:320});
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
  }
  const points=()=>table.locator('tbody tr td:last-child').allTextContents();
  const tableSnapshot=await points();
  assert.deepEqual(tableSnapshot.map(Number),[10,8,6,5,4,3,2,1]);
  if(resultCapture)await p.screenshot({path:resolve(resultCapture,cam+'-standings.png')});
  await change.tap();
  assert.equal(await change.getAttribute('aria-expanded'),'true');
  assert.equal(await table.isVisible(),false);
  await panel.waitFor();
  const rendered=await panel.locator('.race-results-augment-car').evaluateAll(rows=>rows.map(row=>[
    row.dataset.carId, row.querySelector('.race-results-augment-rank').textContent,
    [...row.querySelectorAll('.race-results-augment-chip')].map(chip=>[
      chip.dataset.cardId, chip.dataset.tier, chip.querySelector('.race-results-augment-name').textContent,
      chip.querySelector('.race-results-augment-tier').textContent,
      new URL(chip.querySelector('img').src).pathname.split('/').at(-1),
    ]),
  ]));
  assert.deepEqual(rendered,result.entries.map(entry=>[entry.carId,entry.rank+'위',entry.augments.map(id=>[
    id,TRIAL_AUGMENTS[id].tier, TRIAL_AUGMENTS[id].name, AG06_RARITIES[TRIAL_AUGMENTS[id].tier].label, 'augment-'+id.toLowerCase()+'.svg',
  ])]));
  assert.equal(rendered.flatMap(row=>row[2]).length,32);
  const geom=await dialog.evaluate(node=>{
    const scroll=node.querySelector('.race-results-table');
    const box=node.getBoundingClientRect();
    const controls=[...node.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
    return {safe:box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1,
      widths:scroll.scrollWidth-scroll.clientWidth,scrollable:scroll.scrollHeight>scroll.clientHeight,
      heights:controls.map(b=>b.height), visible:controls.every(b=>b.top>=box.top&&b.bottom<=box.bottom)};
  });
  assert.ok(geom.safe && geom.visible && geom.widths<=1 && geom.heights.every(h=>h>=44),JSON.stringify(geom));
  const firstImage=panel.locator('img').first();
  await firstImage.evaluate(node=>node.decode());
  if(resultCapture)await p.screenshot({path:resolve(resultCapture,cam+'-augments.png')});
  if(cam==='tcam'){
    // A true compact first fold must show a full group, not merely a
    // technically scrollable sliver. Also cover the narrower 568px landscape.
    const compact=async width=>{
      const size=await p.evaluate(()=>[innerWidth,innerHeight]);
      if(size[0]!==width)await p.setViewportSize({width,height:320});
      const first=await panel.locator('.race-results-augment-car').first().boundingBox();
      const scroller=await scroll.boundingBox();
      const hint=panel.getByText('↓ 아래로 스크롤',{exact:true});
      const footer=await dialog.getByRole('button',{name:'다시 경기'}).boundingBox();
      assert.ok(first && scroller && first.y+first.height<=scroller.y+scroller.height+1,JSON.stringify({width,first,scroller}));
      assert.ok(footer.y+footer.height<=300);
      assert.ok(await hint.isVisible());
      assert.ok(await scroll.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
      if(resultCapture&&width===568)await p.screenshot({path:resolve(resultCapture,'tcam-compact-568.png')});
    };
    await compact(667);await compact(568);await p.setViewportSize({width:667,height:320});
  }
  if(resultCapture)writeFileSync(resolve(resultCapture,cam+'-confirmed-result.json'),JSON.stringify({result,rendered,geom},null,2)+'\n');
  if(geom.scrollable){
    await scroll.focus();
    await p.keyboard.press('End');
    await p.waitForFunction(()=>document.querySelector('.race-results-table').scrollTop>0);
  }
  await change.focus();await p.keyboard.press('Enter');
  assert.equal(await change.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await points(),tableSnapshot);
  assert.deepEqual(await p.evaluate(()=>__agp3d.snapshot().raceResult.result),result);
  await change.tap();
  await dialog.getByRole('button',{name:'화면 보기'}).tap();
  await open.tap();
  assert.equal(await change.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await points(),tableSnapshot);
  assert.deepEqual(await p.evaluate(()=>__agp3d.snapshot().raceResult.result),result);
  await dialog.getByRole('button',{name:'다시 경기'}).tap();
  await p.locator('#race-augment-overlay .card').first().waitFor();
  assert.equal(await dialog.isVisible(),false);
  assert.equal(await panel.locator('.race-results-augment-chip').count(),0);
  assert.equal(await p.evaluate(()=>__agp3d.snapshot().raceResult.result),null);
  console.log(cam,'result combo 32 confirmed IDs/icons/rarities,',JSON.stringify(geom), 'touch+keyboard toggle/close/reopen/retry');
}
let pair=null;
try{
  for(const [hz,cam,size,notch] of [[60,'tcam',{width:844,height:390},true],[30,'cockpit',{width:1194,height:834},false]]){
    const p=await browser.newPage({viewport:size,hasTouch:true,isMobile:true,reducedMotion:'reduce'}), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    if(notch){
      const cdp=await p.context().newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:47,right:47,bottom:21}});
    }
    await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
      const response=await route.fetch(), source=await response.text();
      const render='    scene.frame(dt, rearViewFrame(now));';
      const locate='  if (document.hidden) st.status';
      assert.equal(source.split(render).length,2);assert.equal(source.split(locate).length,2);
      const body=source.replace(render,`
        const signature=(preparation?.label??'')+':'+selectionHeld()+':'+raceEnded();
        if(st.frames%700===0 || signature!==window.__qaRender)scene.frame(dt,rearViewFrame(now));
        window.__qaRender=signature;`).replace(locate,`
        window.__qaResumeDrive=()=>{
          if(raf)cancelAnimationFrame(raf);
          raf=0; frameStepForTest=1000/60;
          return {
            frame(delta){ if(raf)cancelAnimationFrame(raf);raf=0;frameStepForTest=delta;loop(performance.now());
              if(raf)cancelAnimationFrame(raf);raf=0; },
            script(list){drive.playInputs(list);},
            finish(){return raceResults.snapshot().phase==='complete';},
            tick(){return drive.race.tick;},
            offer(){return drive.selection.held;},
            state(){return JSON.stringify({ tick:drive.race.tick, clock:drive.clock.tick, rng:drive.race.aiRng.state,
              rows:drive.raceInfo().standings,
              cars:drive.race.cars.map(c=>[c.id,c.finished,c.contact.count,c.spin.count,c.session]) });}
          };
        };
`+locate);
      await route.fulfill({response,body});
    });
    await p.goto(url+'&cam='+cam);
    await p.locator('#race-augment-overlay .card').first().waitFor();
    await p.evaluate(frames=>{window.qa=window.__qaResumeDrive();qa.script(frames);},plan);
    const advance=async(n,delta=1000/hz)=>p.evaluate(([n,delta])=>{for(let i=0;i<n;i++)qa.frame(delta);},[n,delta]);
    const state=()=>p.evaluate(()=>qa.state());
    const snap=()=>p.evaluate(()=>__agp3d.snapshot());
    const overlay=p.locator('#view3d-resume-countdown');
    for(const {lap,id,tick} of selections){
      await p.evaluate(({tick,delta})=>{
        for(let i=0;i<18000&&qa.tick()<tick&&!qa.offer();i++)qa.frame(delta);
      },{tick,delta:1000/hz});
      assert.equal((await snap()).raceSelection.offer.lap,lap);assert.equal((await snap()).drive.tick,tick);
      await p.locator(`#race-augment-overlay [data-card-id="${id}"]`).tap();
      assert.equal((await snap()).raceSelection.owned.includes(id),false);
      await p.locator('#race-augment-overlay #confirm').tap();
      const start=await snap();
      if(lap===1){
        assert.equal(start.drive.race.lightsShown,true);
        assert.equal(start.raceResume.label,null);
        await advance(300*hz/60+1); // reset frame plus first 300 real world ticks
        const mid=await snap();
        assert.equal(mid.drive.tick,300);assert.equal(mid.drive.race.lightsLit,5);
        await advance(60*hz/60);
        assert.equal((await snap()).drive.race.lightsShown,false);
        continue;
      }
      const held=await state();
      const label=()=>overlay.getAttribute('data-phase');
      assert.equal(await label(),'2');assert.equal(start.raceResume.remainingMs,2000);
      assert.equal(await overlay.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
      const capture=async tag=>{
        if(guide&&lap===3)await p.screenshot({path:resolve(guide,cam+'-'+tag+'.png')});
      };
      await advance(hz-1);assert.equal(await label(),'2');assert.equal(await state(),held);await capture('2');
      await advance(1);assert.equal(await label(),'1');assert.equal(await state(),held);await capture('1');
      await advance(hz-1);assert.equal(await label(),'1');assert.equal(await state(),held);
      await advance(1);assert.equal(await label(),'GO');assert.equal((await snap()).raceResume.holding,false);
      assert.equal((await snap()).drive.tick,tick);await capture('GO');
      await advance(hz/2-1);assert.equal(await label(),'GO');
      await advance(1);assert.equal(await label(),null);assert.equal((await snap()).drive.tick,tick+30);
      console.log(cam,hz,'lap',lap,'world stop tick',tick,'2s / GO 500ms exact');
    }
    await p.evaluate(delta=>{for(let i=0;i<18000&&!qa.finish();i++)qa.frame(delta);},1000/hz);
    const ended=await snap(), result=ended.raceResult.result;
    assert.equal(ended.raceResult.phase,'complete');assert.equal(result.pointsTotal,39);
    assert.ok(ended.drive.race.cars.every(c=>c.lap===10&&c.finished));
    assert.equal(await p.locator('#race-results tbody tr').count(),8);
    assert.equal(ended.opponentAugments.receipts.length,28);
    assert.deepEqual(ended.opponentAugments.errors,[]);
    assert.equal(ended.opponentAugments.ended,true);
    assert.deepEqual(sameRank(result),sameRank(reference));
    for(const [i,r] of result.entries.entries()){
      for(const key of ['finishTime','elapsedTime','bestLap'])assert.ok(Math.abs(r[key]-reference.entries[i][key])<=0.005,key);
    }
    if(pair) assert.deepEqual(result,pair);
    else pair=result;
    await checkAugmentResult(p,result,cam);
    assert.deepEqual(errors,[]);
    console.log(cam,hz,': 4 native selections, 3 preparations, all 8×10 laps, 39 points, exact matched Chromium result');
    await p.close();
  }
}finally{await browser.close();server.close();}
