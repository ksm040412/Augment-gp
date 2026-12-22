import { menuReady, pick } from './helpers/circuit-menu.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
import { AG07_COURSES } from '../js/ui/ag07-courses.js';
import { buildTrack } from '../js/sim/track.js';
const { chromium }=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({...(process.env.AGP_CHROMIUM&&{executablePath:process.env.AGP_CHROMIUM}),args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=user-gesture-required']});
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const old=JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks;
const newer=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const p=await browser.newPage({viewport:{width:1024,height:576},hasTouch:true});
p.setDefaultTimeout(20000);
const errors=[],outside=[],localRequests=new Set();
p.on('pageerror',e=>errors.push(e.stack??e.message));
p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))outside.push(r.url());else localRequests.add(r.url());});
async function open(page,query){
 await page.goto(base+query,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>{const app=window.__agp3d?.snapshot();return app?.status==='failed'||(app?.status==='running'&&app.firstFrameMs!==null)},null,{timeout:45000});
 const s=await page.evaluate(()=>__agp3d.snapshot());
 assert.equal(s.status,'running',JSON.stringify({s,errors}));
 return s;
}
const screenshot=(page,name)=>!process.env.AG07_SHOTS?null:page.screenshot({path:'captures/'+name+'.png'});
try{
 await p.goto(base+'ag07.html');
 await menuReady(p);
 assert.equal(await p.locator('#ag07-course-grid .course').count(),10);
 const shapes=await p.locator('#ag07-course-grid svg path.track').evaluateAll(nodes=>nodes.map(x=>x.getAttribute('d')));
 assert.equal(shapes.length,10);assert.equal(new Set(shapes).size,10);assert.ok(shapes.every(x=>x.length>200));
 assert.equal(await pick(p,'glass-gate'),'./?view=3d&race=1&art=ag07&track=glass-gate');
 assert.equal(await p.locator('input[name=camera][value=cockpit]').isChecked(),true);
 await p.locator('input[name=camera][value=tcam]').check();
 assert.equal(await pick(p,'glass-gate'),'./?view=3d&race=1&art=ag07&track=glass-gate&cam=tcam');
 await p.locator('input[name=camera][value=cockpit]').check();
 await p.locator('input[name=difficulty][value=hard]').check();
 assert.equal(await pick(p,'glass-gate'),'./?view=3d&race=1&art=ag07&track=glass-gate&cam=cockpit&diff=hard');
 await p.locator('input[name=camera][value=tcam]').check();
 await p.locator('input[name=difficulty][value=normal]').check();
 await screenshot(p,'ag07-course-picker');
 console.log('picker 10 distinct canonical silhouettes; camera/difficulty links; no season routing');
 for(const course of AG07_COURSES){
   localRequests.clear();
   const query=course.id==='harbor-ring'?'?view=3d&race=1&dpr=1&seasonSeed=9&launchSeed=59&cam=tcam&rear=0&catalog=20':
     '?view=3d&race=1&art=ag07&track='+course.id+'&dpr=1&launchSeed=59&cam=tcam&rear=0&catalog=20';
   const s=await open(p,query);
   const reference=buildTrack((course.id==='harbor-ring'?old:newer)[course.id]);
   assert.equal(s.art,'ag07');
   assert.equal(s.ag07.course,course.id);
   assert.equal(s.ag07.practice,course.id!=='harbor-ring');
   assert.equal(s.ag07.stage4,course.id==='harbor-ring'?true:undefined);
   assert.equal(s.ag07.sceneryReady,true);
   assert.equal(s.ag07.audio.enabled,false);
   assert.equal(s.ag06.settings.ag07Sound,true);
   assert.equal(s.track.length,reference.length);
   assert.equal(s.drive.race.cars.length,8);
   assert.equal(s.rivals.count,7);
   const detail=s.artDetail.vehicles;
   const wheels=detail.highWheels+detail.nearWheels+detail.farWheels;
   assert.equal(detail.mounted,8);assert.equal(wheels,32);
   assert.equal(s.car.fov,50);
   assert.equal(s.car.pillar.opacity,.25);
   if(course.id==='harbor-ring'){
      assert.deepEqual(s.artDetail.landscape.brakingDistance,{
        course:'harbor-ring',zones:1,boards:3,draws:2,triangles:108,extraFramePasses:0,
      });
      assert.equal(s.raceSelection.offer.lap,1);
      assert.equal(s.opponentAugments.receipts.length,7);
      assert.deepEqual(s.opponentAugments.tierOrder,s.raceSelection.tierOrder);
      assert.equal(s.ag07.launch.goTick,360);
      await p.locator('#race-augment-overlay .card[data-card-id=L05]').tap();
      await p.locator('#race-augment-overlay #confirm').tap();
      await p.waitForFunction(()=>__agp3d.snapshot().drive.tick>0);
      const owned=(await p.evaluate(()=>__agp3d.snapshot())).ag06.owned;
      assert.equal(owned.length,1);
      assert.equal(owned[0].id,'L05');
   }else {
      assert.equal(s.raceSelection,null);
      assert.equal(s.opponentAugments,null);
      assert.equal(s.artDetail.landscape.courseScenery,'ready');
      if(course.id==='glass-gate')assert.deepEqual(s.artDetail.landscape.brakingDistance,{
        course:'glass-gate',zones:5,boards:14,draws:2,triangles:504,extraFramePasses:0,
      });
      assert.equal(s.artDetail.landscape.draws,1);
      const scenery=[...localRequests].filter(x=>x.includes('/art/ag07/courses/'));
      assert.equal(scenery.filter(x=>x.endsWith('/'+course.id+'.glb')).length,1);
      assert.equal(scenery.length,course.id==='glass-gate'?2:1);
      assert.match(await p.locator('.ag07-race-type').innerText(),/증강 없음/);
   }
   await screenshot(p,'ag07-'+course.id+'-tcam');
   console.log('live race',course.id,s.track.length.toFixed(2),s.rivals.count+1,wheels,
     s.ag07.practice?'practice 10 laps':'official augment flow',s.artDetail.landscape?.draws??'Harbor stock AG05');
 }
 p.setDefaultTimeout(15000);
 const mob=await browser.newPage({viewport:{width:667,height:320},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const cdp=await mob.context().newCDPSession(mob);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
 const mErrors=[];mob.on('pageerror',e=>mErrors.push(e.stack??e.message));
 const fresh=await open(mob,'?view=3d&race=1&art=ag07&track=aero-field&catalog=20&cam=cockpit&dpr=1');
 const read=()=>mob.evaluate(()=>__agp3d.snapshot());
 assert.equal(fresh.view,'cockpit');assert.equal(fresh.ag07.audio.enabled,false);
 assert.ok(await mob.locator('#ag07-sound').isVisible());
 const overlap=await mob.evaluate(()=>{
   const a=document.querySelector('#ag07-sound').getBoundingClientRect();
   return [...document.querySelectorAll('#pads button,#view3d-lights')].filter(n=>!n.hidden).some(n=>{
      const b=n.getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   });
 });
 assert.equal(overlap,false);
 await screenshot(mob,'ag07-aero-mobile-cockpit');
 await mob.locator('#ag07-sound').tap();
 await mob.waitForFunction(()=>{const a=__agp3d.snapshot().ag07.audio;return a.enabled&&a.playing},null,{timeout:15000});
 await mob.locator('#view3d-pause').tap();
 const paused=await read();
 assert.equal(paused.ag07.audio.playing,false);assert.ok(paused.ag06.menuOpen);
 const action=k=>mob.locator('#ag06-pause-menu [data-ag06-action='+k+']').filter({visible:true});
 await action('settings').tap();
 await mob.locator('#ag06-pause-menu [data-ag06-setting=ag07Volume][data-ag06-value=quiet]').tap();
 await mob.locator('#ag06-pause-menu [data-ag06-setting=ag07Motion]').tap();
 assert.equal((await read()).drive.tick,paused.drive.tick);
 assert.equal((await read()).ag06.settings.ag07Volume,'quiet');
 assert.equal((await read()).ag06.settings.ag07Motion,false);
 await screenshot(mob,'ag07-audio-settings');
 await mob.keyboard.press('Escape');
 await action('resume').tap();
 await mob.waitForFunction(()=>__agp3d.snapshot().ag07.audio.playing);
 await mob.locator('#ag07-sound').tap();
 await mob.waitForFunction(()=>!__agp3d.snapshot().ag07.audio.enabled&&!__agp3d.snapshot().ag07.audio.playing);
 assert.deepEqual(mErrors,[]);
 console.log('native compact audio unlock, settings, suspend/resume, same clock stop, OFF and non-overlap passed');
 await mob.close();
 localRequests.clear();
 const oldDeck=await open(p,'?view=3d&race=1&stage4=0&dpr=1&seasonSeed=2718&launchSeed=11');
 assert.equal(oldDeck.ag07.stage4,undefined);
 assert.equal(oldDeck.raceSelection.offer.candidates.length,3);
 assert.ok(!oldDeck.raceSelection.offer.candidates.includes('C06'));
 const explicitStage4=await open(p,'?view=3d&race=1&stage4=1&dpr=1&seasonSeed=2718&launchSeed=11');
 assert.equal(explicitStage4.ag07.stage4,true);
 assert.ok(explicitStage4.raceSelection.offer.candidates.includes('C06'));
 localRequests.clear(); // 앞의 두 화면은 AG07 이 맞다. 여기부터가 옛 화면이다
 const classic=await open(p,'?view=3d&race=1&art=ag06&dpr=1');
 assert.equal(classic.art,'ag06');assert.equal(classic.ag07,undefined);assert.equal(classic.track.name,old['harbor-ring'].name);
 // 옛 화면은 AG07 그림·소리·HUD 를 받지 않는다. 2D 와 함께 쓰는 작은 규칙·이름표 파일만, 정확히 이 목록이다
 assert.deepEqual([...localRequests].filter(x=>/ag07/.test(x)).map(x=>x.slice(base.length).split('?')[0]).sort(),['js/render/3d/ag07-garage-livery.js',
  ...['applied-label','augment-status','evolution-view','race-options','repair-route','repair-selection'].map(n=>'js/ui/ag07-'+n+'.js')]);
 // A single blocked scenic file may not change the circuit's actual place.
 await p.route('**/art/ag07/courses/glass-gate.glb',route=>route.abort());
 const fallback=await open(p,'?view=3d&race=1&art=ag07&track=glass-gate&dpr=1');
 assert.equal(fallback.ag07.course,'glass-gate');assert.equal(fallback.ag07.sceneryReady,false);
 assert.equal(fallback.art,'ag07');assert.equal(fallback.artDetail.landscape.courseScenery,'fallback');
 assert.equal(fallback.track.length,buildTrack(newer['glass-gate']).length);
 await p.unroute('**/art/ag07/courses/glass-gate.glb');
 await p.route('**/js/render/3d/ag07-pack.js*',route=>route.abort());
 const harborFallback=await open(p,'?view=3d&race=1&cam=cockpit&launchSeed=86');
 assert.equal(harborFallback.art,'ag06');
 assert.equal(harborFallback.ag07,undefined);
 assert.equal(harborFallback.artDetail.cockpit.triangles,13060);
 assert.equal(harborFallback.drive.race.lights.goTick,360);
 assert.ok(harborFallback.raceSelection.offer);
 const practiceFallback=await open(p,'?view=3d&race=1&art=ag07&track=glass-gate');
 assert.equal(practiceFallback.art,'classic');
 assert.equal(practiceFallback.track.length,buildTrack(newer['glass-gate']).length);
 assert.equal(practiceFallback.raceSelection,null);
 assert.equal(practiceFallback.ag07,undefined);
 await p.unroute('**/js/render/3d/ag07-pack.js*');
 const solo=await open(p,'?view=3d&drive=1&art=ag07');
 assert.equal(solo.art,'classic');assert.equal(solo.ag07,undefined);
 await p.goto(base+'?art=ag07');
 assert.equal(await p.evaluate(()=>window.__agp3d),undefined);
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 console.log('legacy, solo, 2D plus optional and required AG07 fallback routes passed; zero external HTTP');
}finally{await browser.close();server.close();}
