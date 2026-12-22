// Actual cockpit WebGL render comparison. Test-only hooks never ship in the game.
// Disable just the teaching Group, retaining the same pose, camera, scene & physics tick.
import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),srv=await startServer(0);
const root='http://127.0.0.1:'+srv.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const evidence=process.env.AGP_ACADEMY_CAPTURES;
if(evidence)await mkdir(evidence,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720},isMobile:true,hasTouch:true});
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('request',r=>requests.push(r.url()));page.setDefaultTimeout(90000);
  function inject(file,from,to){
    const src=readFileSync(new URL('../'+file,import.meta.url),'utf8');assert.equal(src.split(from).length,2);
    return page.route(u=>u.pathname.endsWith('/'+file),r=>r.fulfill({contentType:'application/javascript',body:src.replace(from,to)}));
  }
  await inject('js/render/3d/academy-road-guides.js','  const ink=createRoadInk(renderer);',`
    window.__roadGroup=group;
    const ink=createRoadInk(renderer);`);
  await inject('js/ui/view3d.js',"  if (document.hidden) st.status = 'hidden';",`
    window.__roadTest={draw(on){
      if(window.__roadGroup)window.__roadGroup.visible=on;
      scene.frame(0,null);const t=scene.stats();return {draws:t.calls,triangles:t.triangles,tick:drive.race.tick,view:t.view,s:drive.session.s};
    },approachStop(to){
      // Script real driving inputs, then capture before crossing the marked boundary.
      if(raf){cancelAnimationFrame(raf);raf=0;}
      for(let i=0;i<1200&&drive.session.s<to&&!academy.stopped;i++){
        const p=academy.snapshot().phase;
        drive.setInput({throttle:drive.view().forward<37?1:0,steer:p===1?-.45:p===2?.5:0});
        virtualNow+=1000/60;drive.frame(virtualNow,true,true);
        coach.update(academy.update());academyArt.update();
      }
      updateDash();return {s:drive.session.s,lesson:academy.snapshot()};
    },async enterApex(to){
      if(raf){cancelAnimationFrame(raf);raf=0;}
      // Seeded actual controls; no teleport, fabricated pass or injected lesson result.
      const {aiDecide,AI_BASIC}=await import('../sim/ai.js');
      let i=0;while(drive.session.s<to&&i++<1100){
        const v=drive.view(),s=drive.session.s,p=aiDecide(track,drive.session.params,v,AI_BASIC,.57);
        drive.setInput(s>740&&s<810&&v.forward>30?{...p,throttle:0,brake:.75}:p);
        virtualNow+=1000/60;drive.frame(virtualNow,true,true);coach.update(academy.update());academyArt.update();
      }
      updateDash();return {s:drive.session.s,lesson:academy.snapshot()};
    }};
    if(raf){cancelAnimationFrame(raf);raf=0;}
  `+"  if (document.hidden) st.status = 'hidden';");
  for(const n of [1,3,8,0]){
    requests.length=0;const url=root+'?view=3d&race=1'+(n?'&academy='+n:'');
    await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__roadTest&&__agp3d.snapshot().status==='running');
    // neutralize the application's scheduled rAF for these paired reads in one JS task
    const pair=await page.evaluate(()=>{const g=window.__agp3d.snapshot().academyGuides??null;
      const bare=__roadTest.draw(false),marked=__roadTest.draw(true);return {guides:g,bare,marked};});
    assert.equal(pair.bare.tick,pair.marked.tick);assert.equal(pair.bare.s,pair.marked.s);
    if(n===1||n===3){
      assert.equal(pair.guides.lesson,n);assert.ok(pair.marked.draws>pair.bare.draws);assert.ok(pair.marked.triangles>pair.bare.triangles);
      assert.ok(pair.marked.draws-pair.bare.draws<=5);assert.equal(pair.guides.extraPasses,0);
      if(n===1){
        assert.deepEqual(pair.guides.zones,[{kind:'stop',start:250,end:340}]);
        for(const [to,name] of [[202,'lesson01-braking-transition-1280'],[229,'lesson01-braking-approach-1280']]){
          const x=await page.evaluate(to=>__roadTest.approachStop(to),to);
          assert.equal(x.lesson.phase,3);assert.ok(Math.abs(x.lesson.targetDistanceM-(250-to))<2,JSON.stringify(x));
          await page.evaluate(()=>__roadTest.draw(true));
          if(evidence)await page.screenshot({path:evidence+'/'+name+'.jpg',type:'jpeg',quality:88});
        }
      }
      if(n===3){
        for(const [to,name] of [[961,'lesson03-apex-entry-1280'],[1004,'lesson03-apex-1280']]){
          const st=await page.evaluate(to=>__roadTest.enterApex(to),to);assert.equal(st.lesson.failed,false);assert.ok(st.s>=to&&st.s<to+1);
          if(to===961)assert.equal(st.lesson.phase,1);else assert.equal(st.lesson.phase,2);
          await page.evaluate(()=>__roadTest.draw(true));
          if(evidence)await page.screenshot({path:evidence+'/'+name+'.jpg',type:'jpeg',quality:86});
        }
      }
    }else{assert.equal(pair.bare.draws,pair.marked.draws);assert.equal(pair.bare.triangles,pair.marked.triangles);
      if(n===8)assert.equal(pair.guides.atlas,0);else{assert.equal(pair.guides,null);assert.ok(!requests.some(u=>u.includes('/academy-road-')));}}
    console.log(JSON.stringify({lesson:n,...pair}));
  }
  assert.deepEqual(errors,[]);console.log('PASS: same-pose WebGL draws, corner approach, graduation/off isolation; no browser errors.');
}finally{await browser.close();srv.close();}
