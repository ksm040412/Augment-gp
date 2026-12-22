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
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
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
  await page.locator('#academy-lessons li:nth-child(8) a').waitFor();
  assert.equal(await page.locator('#academy-lessons li').count(),8);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  for(const [i,a] of (await page.locator('#academy-lessons a').all()).entries()){
   assert.equal(new URL(await a.getAttribute('href'),origin).searchParams.get('academy'),String(i+1));
   const box=await a.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  }
  if(evidence&&width===844){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:evidence+'/academy-syllabus-844.jpg',type:'jpeg',quality:78});}
  await page.evaluate(async()=>{
   const {academyStore}=await import('./js/ui/academy-storage.js');const s=academyStore();s.start(4);s.complete(2);
   localStorage.setItem('academy-check-existing-season','unchanged');
  });
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#academy-continue').href.endsWith('academy=4'));
  assert.equal(await page.locator('#academy-count').textContent(),'1 / 8');
  // Isolated view: use real storage and state transitions, a small detached
  // vehicle-controls fixture, not a fake game result or physical graduation.
  await page.evaluate(async()=>{
   document.body.replaceChildren();
   const root=document.createElement('div');root.id='view3d';root.className='ag06 ag07';
   root.innerHTML='<div id="pads"><button data-control="throttle">가속</button><button data-control="brake">제동</button></div>';document.body.append(root);
   const {mountAcademyCoach}=await import('./js/ui/academy-coach.js');window.coach=mountAcademyCoach(root,{lesson:8});
   window.stepCoach=(tick,done=false)=>coach.update({phase:1,goal:'출발등이 꺼진 뒤 가속',hint:'먼저 누른 페달은 떼세요.',control:'throttle',tick,done});
   stepCoach(0);
  });
  await page.locator('.ac-coach').waitFor();await page.keyboard.press('ArrowUp');
  assert.match(await page.locator('.ac-input').innerText(),/W/);assert.equal(await page.locator('.ac-target').count(),1);
  await page.evaluate(()=>stepCoach(721));assert.match(await page.locator('.ac-tools summary').innerText(),/힌트 보기/);
  await act(page.locator('.ac-tools summary'));assert.match(await page.locator('.ac-tools').innerText(),/다시 도전/);
  await page.evaluate(()=>stepCoach(722,true));await page.getByRole('heading',{name:'교육 수료'}).waitFor();
  assert.deepEqual(await page.locator('.ac-done nav a').evaluateAll(es=>es.slice(0,3).map(e=>e.getAttribute('href'))),['./season.html#new','./ag07.html','./season.html']);
  await act(page.locator('.ac-done a[href="./season.html#new"]'));await page.getByRole('heading',{name:'새 시즌'}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('academy-check-existing-season')),'unchanged');
  await page.goto(origin+'academy.html');await page.waitForFunction(()=>document.querySelector('#academy-count').textContent==='2 / 8');
  assert.deepEqual(errors,[]);await ctx.close();console.log(width+'×'+height+': first visit / skip-or-start / 8 links / coach UI fixture / graduate navigation / storage OK');
 }
}finally{await browser.close();srv.close();}
