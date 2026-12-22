// Real menu/hub pages. The coach isolated view contract is tested separately
// from the actual 60 Hz simulation driver, not presented as a driven race.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'), srv=await startServer(0),origin='http://127.0.0.1:'+srv.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const evidence=process.env.AGP_ACADEMY_CAPTURES;
if(evidence)await mkdir(evidence,{recursive:true});
try{
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1280,720],[1366,768]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:width<1200,hasTouch:width<1200});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const act=async loc=>width<1200?loc.tap():loc.click();
  await page.goto(origin+'season.html');
  const invite=page.getByRole('complementary',{name:'첫 주행 추천'});
  await invite.waitFor();assert.equal(await page.getByRole('button',{name:/새 시즌/}).count(),1);
  if(width===667){
   await act(invite.getByRole('button',{name:'건너뛰기'}));await page.reload();
   await page.locator('.save-actions').waitFor();assert.equal(await invite.count(),0);
   await act(page.locator('.save-actions a[href="./academy.html"]'));
  }else await act(invite.getByRole('link',{name:'시작하기'}));
  await page.locator('#academy-lessons .academy-card').first().waitFor();
  assert.equal(await page.locator('#academy-continue').textContent(),'첫 수업 시작');
  assert.equal(await page.locator('#academy-progress .earned').count(),0);
  assert.equal(await page.locator('#academy-prev').isDisabled(),true);
  for(let n=1;n<=2;n++){
   if(n===2)await act(page.getByRole('button',{name:'다음 페이지'}));
   assert.equal(await page.locator('#academy-page-counter').textContent(),'PAGE '+n+' / 2');
   assert.equal(await page.locator('#academy-lessons li').count(),4);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   const links=await page.locator('#academy-lessons a').all(),boxes=[];
   for(const [i,a] of links.entries()){
    assert.equal(new URL(await a.getAttribute('href'),origin).searchParams.get('academy'),String(i+1+(n-1)*4));
    const box=await a.boundingBox();assert.ok(box.width>=44&&box.height>=44);boxes.push(box);
   }
   assert.ok(Math.abs(boxes[0].y-boxes[1].y)<2&&boxes[1].x>boxes[0].x&&boxes[2].y>boxes[0].y); // real 2×2
   await page.locator('#academy-lessons img').evaluateAll(es=>Promise.all(es.map(e=>e.decode())));
   assert.equal(await page.locator('#academy-lessons img').evaluateAll(es=>es.every(e=>e.complete&&e.naturalWidth>0)),true);
   if(evidence){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:evidence+'/academy-hub-'+width+'x'+height+'-p'+n+'.jpg',type:'jpeg',quality:86});}
  }
  assert.equal(await page.locator('#academy-next').isDisabled(),true);
  await act(page.getByRole('button',{name:'이전 페이지'}));
  assert.equal(await page.locator('#academy-page-counter').textContent(),'PAGE 1 / 2');
  await page.evaluate(async()=>{
   const {academyStore}=await import('./js/ui/academy-storage.js');const s=academyStore();s.skip(3);s.start(4);s.complete(2);
   localStorage.setItem('academy-check-existing-season','unchanged');
  });
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#academy-continue').href.endsWith('academy=4'));
  assert.equal(await page.locator('#academy-count').textContent(),'1 / 8');
  assert.equal(await page.locator('#academy-lessons li.skipped').count(),1);
  assert.equal(await page.locator('#academy-progress .earned').count(),1); // a skip never fills a segment
  assert.equal(await page.locator('#academy-license').textContent(),'IN PROGRESS');
  // Isolated view: use real storage and state transitions, a small detached
  // vehicle-controls fixture, not a fake game result or physical graduation.
  await page.evaluate(async()=>{
   document.body.replaceChildren();
   const root=document.createElement('div');root.id='view3d';root.className='ag06 ag07';
   root.innerHTML='<div id="pads"><button data-control="throttle">가속</button><button data-control="brake">제동</button></div>';document.body.append(root);
   const {mountAcademyCoach}=await import('./js/ui/academy-coach.js');window.coach=mountAcademyCoach(root,{lesson:8});
   window.stepCoach=(tick,done=false)=>coach.update({phase:0,stageNo:1,stageCount:1,mode:'졸업',name:'졸업 경기',goal:'출발등이 꺼진 뒤 가속',hint:'먼저 누른 페달은 떼세요.',control:'throttle',tick,done,failed:false,holding:false,canBegin:false,detail:[],info:'',note:'',brief:null,choices:null,pickerNote:null,progress:0});
   stepCoach(0);
  });
  await page.locator('.ac-coach').waitFor();await page.keyboard.press('ArrowUp');
  assert.match(await page.locator('.ac-input').innerText(),/W/);assert.equal(await page.locator('.ac-target').count(),1);
  await page.evaluate(()=>stepCoach(721));assert.equal(await page.locator('#ac-step').innerText(),'졸업 경기');
  await act(page.locator('.ac-tools summary'));assert.match(await page.locator('.ac-tools').innerText(),/먼저 누른 페달은 떼세요[\s\S]*다시 도전/);
  await page.evaluate(()=>stepCoach(722,true));await page.getByRole('heading',{name:'교육 수료'}).waitFor();
  assert.deepEqual(await page.locator('.ac-done nav a').evaluateAll(es=>es.slice(0,3).map(e=>e.getAttribute('href'))),['./season.html#new','./ag07.html','./season.html']);
  await act(page.locator('.ac-done a[href="./season.html#new"]'));await page.getByRole('heading',{name:'새 시즌'}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('academy-check-existing-season')),'unchanged');
  await page.goto(origin+'academy.html');await page.waitForFunction(()=>document.querySelector('#academy-count').textContent==='2 / 8');
  assert.equal(await page.locator('#academy-license').textContent(),'IN PROGRESS'); // final lesson alone isn't a full pass
  const second=await ctx.newPage();await second.goto(origin+'academy.html');
  await second.evaluate(async()=>{
   const s=(await import('./js/ui/academy-storage.js')).academyStore();
   for(let n=1;n<=8;n++)s.complete(n);
  });
  await page.waitForFunction(()=>document.querySelector('#academy-license').textContent==='ISSUED'); // live cross-tab completion
  await second.close();await page.reload();await page.waitForFunction(()=>document.querySelector('#academy-license').textContent==='ISSUED');
  assert.equal(await page.locator('#academy-progress .earned').count(),8);
  assert.deepEqual(errors,[]);await ctx.close();console.log(width+'×'+height+': first visit / skip-or-start / 8 links / coach UI fixture / graduate navigation / storage OK');
 }
}finally{await browser.close();srv.close();}
