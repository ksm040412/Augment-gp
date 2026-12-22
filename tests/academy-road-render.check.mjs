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
    },async play(phase,to){
      // 실제 입력으로 달려 그 단계·위치까지 간다. 위치 옮기기나 통과 주입은 없다
      if(raf){cancelAnimationFrame(raf);raf=0;}
      const {aiDecide,AI_BASIC}=await import('../sim/ai.js');
      for(let i=0;i<6000;i++){
        const a=academy.snapshot(),v=drive.view(),s=drive.session.s,g=[[150,-3.5],[250,3.5],[350,-3.5],[450,3.5]].find(q=>q[0]>s);
        if(a.failed||a.done||a.phase===phase&&!a.holding&&s>=to)break;
        if(a.holding)academy.begin();
        const p=aiDecide(track,drive.session.params,v,AI_BASIC,ACADEMY===3?.57:.8,null,ACADEMY===1&&a.phase===1&&g?g[1]:null,Infinity,0);
        drive.setInput(ACADEMY===3?p:a.phase===0?{throttle:1}:a.phase===1?{...p,throttle:v.forward<25?1:0,brake:0}:{...p,throttle:0,brake:a.phase===2&&s>575||a.phase===3&&s>554?1:0});
        virtualNow+=1000/60;drive.frame(virtualNow,true,true);coach.update(academy.update());academyArt.update();
      }
      updateDash();return {s:drive.session.s,lesson:academy.snapshot(),guides:window.__agp3d.snapshot().academyGuides};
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
      const stops=n===1?[[1,120,[]],[2,570,[{kind:'brake',start:600,end:690}]],[3,520,[{kind:'stop',start:560,end:620}]]]:[[0,961,null],[0,1004,null]];
      for(const [phase,to,zones] of stops){
        const x=await page.evaluate(([p,to])=>__roadTest.play(p,to),[phase,to]);assert.equal(x.lesson.failed,false,x.lesson.goal);assert.equal(x.lesson.phase,phase);assert.ok(x.s>=to&&x.s<to+2,String(x.s));
        if(zones)assert.deepEqual(x.guides.zones,zones,'그림은 그 단계의 판정 구역만');if(n===1&&phase===1)assert.equal(x.guides.cones,8);
        const [off,on]=await page.evaluate(()=>[__roadTest.draw(false),__roadTest.draw(true)]);assert.ok(on.draws>off.draws&&on.draws-off.draws<=5);
        if(evidence)await page.screenshot({path:evidence+'/road-'+n+'-'+phase+'-'+to+'.jpg',type:'jpeg',quality:86});
      }
    }else{assert.equal(pair.bare.draws,pair.marked.draws);assert.equal(pair.bare.triangles,pair.marked.triangles);
      if(n===8)assert.equal(pair.guides.atlas,0);else{assert.equal(pair.guides,null);assert.ok(!requests.some(u=>u.includes('/academy-road-')));}}
    console.log(JSON.stringify({lesson:n,...pair}));
  }
  assert.deepEqual(errors,[]);console.log('PASS: same-pose WebGL draws, corner approach, graduation/off isolation; no browser errors.');
}finally{await browser.close();srv.close();}
