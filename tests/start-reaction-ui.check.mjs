// Chromium software rendering. Skip draw calls under software load; physics advances through
// the real loop/selection and inputs are native keyboard/CDP touchscreen events.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(105000);
 const source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
 const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
 assert.equal(source.split(at).length,2);
 assert.equal(source.split(draw).length,2);
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>route.fulfill({contentType:'application/javascript',body:source.replace(draw,'    if(!window.__startQa?.sample)scene.frame(dt, rearViewFrame(now));').replace(at,`
  window.__startQa={
    sample:true,
    run(n){
      frameStepForTest=1000/60;
      for(let i=0;i<n;i++){
        if(raf){cancelAnimationFrame(raf);raf=0;}
        loop(performance.now());
      }
      if(raf){cancelAnimationFrame(raf);raf=0;}
    }
  };
`+at)}));
 await page.goto(base+'?view=3d&race=1&start=1&damage=0&cam=cockpit&track=harbor-ring&seasonSeed=19&launchSeed=59&dpr=1',{waitUntil:'domcontentloaded'});
 const overlay=page.locator('#race-augment-overlay'), card=overlay.locator('.card[data-card-id]:not([data-card-id=L03])').first();
 await card.tap();
 await overlay.locator('#confirm').tap();
 const snapshot=()=>page.evaluate(()=>__agp3d.snapshot());
 const initial=await snapshot(),go=initial.ag07.launch.goTick;
 const run=n=>page.evaluate(n=>__startQa.run(n),n);
 const cdp=await page.context().newCDPSession(page);
 const gas=await page.locator('#pads [data-control=throttle]').boundingBox();assert.ok(gas);
 const brake=await page.locator('#pads [data-control=brake]').boundingBox();assert.ok(brake);
 const steer=await page.locator('#pads [data-control=left]').boundingBox();assert.ok(steer);
 const position=(p,id)=>({x:p.x+p.width/2,y:p.y+p.height/2,id});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[position(gas,1),position(brake,2)]});
 await run(Math.max(1,go+120-initial.drive.race.tick));
 const held=await snapshot();
 assert.equal(held.drive.input.brake,1);
 assert.equal(held.drive.race.startReaction.tick,null);
 assert.equal(held.drive.race.startReaction.awaitRelease,true);
 assert.deepEqual([held.drive.speed,held.drive.reverseHold,held.drive.x,held.drive.y],
   [0,0,initial.drive.x,initial.drive.y]);
 assert.equal(await page.locator('.ag07-start-call').innerText(),'가속을 놓고 다시 누르세요');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await run(5);
 const cleared=await snapshot();
 assert.deepEqual(cleared.drive.input,{steer:0,throttle:0,brake:0});
 assert.equal(cleared.drive.speed,0);assert.equal(cleared.drive.race.startReaction.tick,null);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[position(gas,1),position(steer,2)]});
 await run(2);
 const launched=await snapshot(),result=launched.drive.race.startReaction;
 assert.ok(result.tick&&result.delayTicks>=120);assert.ok(launched.drive.speed>0);
 assert.equal(launched.drive.input.steer,-1);
 assert.match(await page.locator('.ag07-start-call').innerText(),/^REACTION TIME \d+\.\d{3}s$/);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await run(2);
 const after=await snapshot();assert.equal(after.drive.input.steer,0);assert.deepEqual(after.drive.race.startReaction,result);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({chromium:'844x390 cockpit',heldSpeed:held.drive.speed,heldReverseHold:held.drive.reverseHold,heldDisplacement:Math.hypot(held.drive.x-initial.drive.x,held.drive.y-initial.drive.y),result,cancelInput:after.drive.input}));
}finally{await browser.close();server.close();}
