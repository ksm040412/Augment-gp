// See real picker hrefs, then exercise the exact shipped boot route for each.
// Chrome SwiftShader can be expensive; stop a run as soon as the first WebGL
// frame is verified. This is not an FPS or physical-device test.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const base='http://127.0.0.1:'+server.address().port+BASE;
const selected=process.argv.slice(2);
assert.ok(selected.every(id=>AG07_COURSES.some(c=>c.id===id)));
const launch=()=>chromium.launch({...(process.env.AGP_CHROMIUM?{executablePath:process.env.AGP_CHROMIUM}:{}),
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=user-gesture-required']});
function setupWatch(p){
  const errors=[],external=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());});
  return {errors,external};
}
try{
 const menuBrowser=await launch();
 let menuLinks;
 try{
   const p=await menuBrowser.newPage({viewport:{width:1024,height:640}});
   await p.goto(base+'ag07.html',{waitUntil:'domcontentloaded',timeout:60000});
   await p.locator('#ag07-course-grid a.course').last().waitFor({timeout:30000});
   menuLinks=await p.locator('#ag07-course-grid a.course').evaluateAll(es=>es.map(e=>({url:e.href,label:e.getAttribute('aria-label')})));
   assert.equal(menuLinks.length,10);
   assert.deepEqual(menuLinks.map(l=>new URL(l.url).searchParams.get('track')),AG07_COURSES.map(c=>c.id));
   assert.ok(menuLinks.every(l=>!new URL(l.url).searchParams.has('catalog')));
 }finally{await menuBrowser.close();}
 console.log(JSON.stringify({picker:menuLinks.length,defaultLinksWithoutOverride:true}));
 for(const [i,course] of AG07_COURSES.entries()){
   if(selected.length&&!selected.includes(course.id))continue;
   const br=await launch();
   const ctx=await br.newContext({viewport:{width:800,height:450},deviceScaleFactor:1,hasTouch:true,isMobile:true});
   const p=await ctx.newPage(),watch=setupWatch(p);
   try {
     // The first race is a real click from the normal menu. For other races,
     // follow the exact DOM href observed above, using a fresh WebGL process.
     if(i===0){
       await p.goto(base+'ag07.html',{waitUntil:'domcontentloaded',timeout:60000});
       await p.getByRole('link',{name:menuLinks[i].label}).tap({timeout:30000});
     }else{
       await p.goto(menuLinks[i].url,{waitUntil:'commit',timeout:60000});
     }
     await p.waitForFunction(()=>{
       const s=window.__agp3d?.snapshot();
       return s?.status==='failed'||s?.status==='running'&&s.firstFrameMs!==null;
     },null,{polling:130,timeout:70000});
     const s=await p.evaluate(()=>__agp3d.snapshot());
     assert.equal(s.status,'running',JSON.stringify({id:course.id,error:s.reason,witness:s.msgBody}));
     assert.equal(s.art,'ag07');
     assert.equal(s.ag07.course,course.id);
     assert.equal(s.ag07.practice,false);
     assert.equal(s.ag07.catalogSize,i===0?30:29);
     assert.deepEqual([s.view,s.ag06.settings.rearView,s.ag06.settings.ag07Sound],['cockpit',true,true]);
     assert.equal(s.ag07.audio.context,null,'no trusted in-race action yet');
     assert.equal(s.raceSelection.offer.lap,1);
     assert.equal(new Set(s.raceSelection.offer.candidates).size,3);
     if(i!==0)assert.ok(!s.raceSelection.offer.candidates.includes('L05'));
     assert.deepEqual(s.opponentAugments.tierOrder,s.raceSelection.tierOrder);
     assert.equal(s.opponentAugments.receipts.length,7);
     assert.ok(s.ag07.sportingTrial!==true);
     assert.deepEqual(watch.errors,[]);assert.deepEqual(watch.external,[]);
     if (i===0&&process.env.AGP_PICKER_NATIVE==='1'){
       const card=p.locator('#race-augment-overlay .card:not([data-card-id=L03])').first();
       await card.tap();
       await p.waitForFunction(()=>__agp3d.snapshot().ag07.audio.enabled===true,null,{polling:130,timeout:30000});
       await p.locator('#race-augment-overlay #confirm').tap();
       await p.waitForFunction(()=>__agp3d.snapshot().rearMirror?.frames>0,null,{polling:130,timeout:30000});
     }
     console.log(JSON.stringify({id:course.id,catalog:s.ag07.catalogSize,camera:s.view,candidates:s.raceSelection.offer.candidates,presentation:s.art,opponents:7,native:i===0&&process.env.AGP_PICKER_NATIVE==='1'}));
   }finally{await br.close();}
 }
}finally{server.close();}
