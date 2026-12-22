// Browser-only fixture: real AG07 scene and physics, flags from a prepared
// lap-down configuration, not a claim that this situation arose naturally.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),url='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const dir=process.env.SHOT;if(dir)mkdirSync(dir,{recursive:true});
try {
 const p=await browser.newPage({viewport:{width:667,height:320},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 p.setDefaultTimeout(90000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route(u=>u.pathname.endsWith('/js/ui/view3d.js'),route=>{
  const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
  const needle="  if (document.hidden) st.status = 'hidden';";
  assert.equal(src.split(needle).length,2);
  return route.fulfill({contentType:'text/javascript',body:src.replace(needle,`
    window.__flagTest = {
      stop(){cancelAnimationFrame(raf);raf=0;},
      async placeScene(clear=false){
        this.stop();const {place}=await import('../../tests/helpers/blue-flag-scene.mjs');
        const r=drive.race; if(!r.blueFlags)throw Error('blue rule not installed');
        // Settle starting grid via actual fixed steps. Confirm via the real selector first.
        drive.hide();drive.show();drive.frame(0,true,true);
        for(let i=1;i<=430;i++)drive.frame(i*1000/60+.0001,true,true);
        const L=r.track.length,here=201;
        for (const c of r.cars)place(r,c.id,here+85+c.slot*11,0,30);
        place(r,drive.carId,here,0,35);place(r,'car-1',here-13+(clear?0:L),-3,45);
        r.blueFlags.update();
        drive.hide();drive.show();drive.frame(0,true,true);drive.frame(17,true,true);
        this.draw();return r.blueFlags.get(drive.carId)?.id;
      },
      draw(){this.stop();frameStepForTest=0;loop(performance.now());this.stop();}
    };
  `+needle)});
 });
 await p.goto(url+'?view=3d&race=1&art=ag07&track=harbor-ring&cam=cockpit&seasonSeed=43921&launchSeed=59',{waitUntil:'domcontentloaded'});
 const cards=p.locator('#race-augment-overlay .card[data-card-id]'), button=p.locator('#race-augment-overlay #confirm');
 await cards.first().waitFor();await p.waitForFunction(()=>window.__flagTest && __agp3d.snapshot().firstFrameMs!==null);
 await p.evaluate(()=>__flagTest.stop());await cards.first().evaluate(n=>n.click());await button.evaluate(n=>n.click());
 assert.equal(await p.evaluate(()=>__flagTest.placeScene()),'car-1');
 const flag=p.locator('.ag07-blue-flag');
 for(const [w,h] of [[667,320],[844,390],[1194,834],[1366,768]]){
  await p.setViewportSize({width:w,height:h});await p.evaluate(()=>{window.dispatchEvent(new Event('resize'));__flagTest.draw();});
  assert.ok(await flag.isVisible());assert.match(await flag.textContent(),/BLUE FLAG · 좌후방 양보/);
  assert.ok(await flag.getAttribute('data-urgent')!==null);
  const bounds=await flag.evaluate(n=>{
    const b=n.getBoundingClientRect();const obstacles=[...document.querySelectorAll('#view3d-minimap svg,#view3d-rear-mirror,#pads button,.ag06-speed-shell,.ag06-cards,.ag06-timing,#view3d-drive button')];
    return {within:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight,fit:n.scrollWidth<=n.clientWidth+1,
      covered:obstacles.filter(el=>{const a=el.getBoundingClientRect();return a.width&&a.height&&b.left<a.right&&b.right>a.left&&b.top<a.bottom&&b.bottom>a.top;}).map(n=>n.id||n.classList.toString())};
  });assert.deepEqual(bounds,{within:true,fit:true,covered:[]},JSON.stringify({w,h,bounds}));
  const risk=await p.locator('.race-proximity[data-side="left"]').evaluate(n=>n.hidden?0:Number(n.dataset.risk));
  assert.notEqual(risk,1); // same rear target must not duplicate the generic approach cue
  if(dir)await p.screenshot({path:join(dir,w+'x'+h+'.jpg'),type:'jpeg',quality:76,timeout:120000});
  console.log('PASS',w,h,'AG07, actual qualifying flag, visible text/no overlap, no duplicate approach');
 }
 assert.equal(await p.evaluate(()=>__flagTest.placeScene(true)),undefined);assert.equal(await flag.isVisible(),false);
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
