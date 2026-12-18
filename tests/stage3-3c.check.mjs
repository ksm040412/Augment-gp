// True 3D 8-car URL, native card touches, genuine 60Hz racing. Chromium supplies
// 30/60 virtual rendering and samples heavy software rasterizing at checkpoints.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { streamSeed } from '../js/sim/rng.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { racePaces, raceStyles, raceGridSettings } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const guide=process.env.AGP_COUNTDOWN_CAPTURE;
if(guide)mkdirSync(guide,{recursive:true});
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const grid=raceGridSettings(), setup={round:1,difficulty:'normal'};
const model=createRaceLoop(track,{order:grid.order,paces:racePaces(setup),styles:raceStyles(),selectAugments:true,
  selectionSeed:streamSeed(grid.seasonSeed,'race-card:1')});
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

const server=await startServer(0), url=`http://127.0.0.1:${server.address().port}${BASE}?view=3d&race=1&dpr=1&launchSeed=59`;
const exe=process.env.AGP_CHROMIUM;
const browser=await chromium.launch(exe?{executablePath:exe,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:undefined);
const sameRank=r=>r.entries.map(({carId,rank,points,augments})=>[carId,rank,points,augments??null]);
let pair=null;
try{
  for(const [hz,cam,size,notch] of [[60,'tcam',{width:844,height:390},true],[30,'cockpit',{width:1194,height:834},false]]){
    const p=await browser.newPage({viewport:size,hasTouch:true,isMobile:true,reducedMotion:'reduce'}), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    if(notch){
      const cdp=await p.context().newCDPSession(p);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:47,right:47,bottom:21}});
    }
    await p.route('**/js/ui/view3d.js',async route=>{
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
    assert.deepEqual(sameRank(result),sameRank(reference));
    for(const [i,r] of result.entries.entries()){
      for(const key of ['finishTime','elapsedTime','bestLap'])assert.ok(Math.abs(r[key]-reference.entries[i][key])<=0.005,key);
    }
    if(pair) assert.deepEqual(result,pair);
    else pair=result;
    assert.deepEqual(errors,[]);
    console.log(cam,hz,': 4 native selections, 3 preparations, all 8×10 laps, 39 points, exact matched Chromium result');
    await p.close();
  }
}finally{await browser.close();server.close();}
