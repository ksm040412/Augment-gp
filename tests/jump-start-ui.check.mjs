// Actual subpath, AG07 art, keyboard and CDP multi-touch. Step the production clock;
// skip redundant scene draws ONLY between observations, never the captured frame.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
 const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
 for(const s of [at,draw,'    raf = requestAnimationFrame(loop);'])assert.equal(source.split(s).length,2);
 const hook=`
  window.__jumpQA={draw:false,
    run(n,paint=false){
      frameStepForTest=1000/60;
      for(let i=0;i<n;i++){
        if(raf){cancelAnimationFrame(raf);raf=0;}
        this.draw=paint&&i===n-1;loop(performance.now());this.draw=false;
      }
      if(raf){cancelAnimationFrame(raf);raf=0;}
    }
  };
`;
 const instrumented=source.replace(draw,'    if(st.firstFrameMs===null||window.__jumpQA?.draw)scene.frame(dt, rearViewFrame(now));')
  .replace('    raf = requestAnimationFrame(loop);','    if(!window.__jumpQA)raf = requestAnimationFrame(loop);').replace(at,hook+at);
 const errors=[];
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
  await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:instrumented}));
  await page.goto(base+'?view=3d&race=1&track=harbor-ring&seasonSeed=19&launchSeed=59&dpr=1',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__jumpQA&&window.__agp3d?.snapshot().firstFrameMs!=null);
  const overlay=page.locator('#race-augment-overlay');await overlay.locator('.card').first().tap();await overlay.locator('#confirm').tap();
  const snapshot=()=>page.evaluate(()=>__agp3d.snapshot());const run=(n,paint=false)=>page.evaluate(([n,p])=>__jumpQA.run(n,p),[n,paint]);
  await run(125);let state=await snapshot();const go=state.ag07.launch.goTick;
  assert.ok(state.drive.race.tick<go);assert.equal(state.drive.race.startReaction.jumpStart,undefined);
  const cdp=await page.context().newCDPSession(page);
  const gas=await page.locator('#pads [data-control=throttle]').boundingBox();const pos={x:gas.x+gas.width/2,y:gas.y+gas.height/2,id:1};
  const down=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pos]});
  const up=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  if(width===1366)await page.keyboard.down('ArrowUp');else await down();
  await run(1,true);state=await snapshot();assert.ok(state.drive.race.startReaction.jumpStart);
  const warning=page.locator('#view3d-lights .ag07-jump');assert.equal(await warning.isVisible(),true);
  assert.match(await warning.innerText(),/JUMP START/);assert.match(await warning.innerText(),/출발 지연 \+1\.0초/);
  const bounds=await warning.boundingBox(),dots=await page.locator('#view3d-lights .dot.on').first().boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.y+dots.height<height*.5&&bounds.y>=dots.y+dots.height);
  if(width===844&&process.env.AGP_JUMP_CAPTURE)await page.screenshot({path:process.env.AGP_JUMP_CAPTURE,type:'jpeg',quality:76});
  if(width===1366)await page.keyboard.up('ArrowUp');else await up();
  await run(go-state.drive.race.tick);assert.match(await warning.innerText(),/출발까지 1\.0초/);
  await down();await run(10);
  if(width===667){await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});}
  if(width===844){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:10,y:height/2,id:1}]});await up();}
  if(width===1194){await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await up();}
  await run(34);assert.match(await warning.innerText(),/출발까지 0\.3초/);
  await run(16);state=await snapshot();assert.equal(state.drive.speed,0);assert.equal(await warning.count(),0);
  await run(2);state=await snapshot();
  if(width===1366){assert.ok(state.drive.speed>0);await up();}
  else{assert.equal(state.drive.speed,0);await page.keyboard.down('ArrowUp');await run(2);assert.ok((await snapshot()).drive.speed>0);await page.keyboard.up('ArrowUp');}
  console.log('PASS honest AG07 start events, release and HUD '+width+'×'+height);await page.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.close();}
