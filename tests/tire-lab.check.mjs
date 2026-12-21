// Lab form and its real GET query. No physics/firewall bypass or graphics claim.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const svc=await startServer(0),root='http://127.0.0.1:'+svc.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--disable-gpu']});
try{
 const p=await browser.newPage({viewport:{width:667,height:320},isMobile:true,hasTouch:true});
 await p.route(/\/index\.html\?/,r=>r.fulfill({contentType:'text/html',body:'<title>Trial query checked</title>'}));
 for(const value of ['0','1']){
  await p.goto(root+'tire-lab.html');
  await p.waitForFunction(()=>document.querySelector('#tire-course')?.options.length===10);
  assert.equal(await p.locator('#tire-lab-form').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.equal(await p.getByRole('link',{name:'테스트 시즌 열기'}).getAttribute('href'),'./season.html?tires=1');
  await p.selectOption('#tire-course','lumen-city');
  await p.selectOption('[name=tireProfile]','draft');
  await p.locator('button[name=tires][value="'+value+'"]').click();
  await p.waitForURL(u=>u.searchParams.get('tires')===value);
  const q=new URL(p.url()).searchParams;
  assert.deepEqual([q.get('track'),q.get('tireProfile'),q.get('seasonSeed'),q.get('launchSeed'),q.get('race'),q.has('season')],
    ['lumen-city','draft','86161','59','1',false]);
 }
 console.log('PASS 2/2: named tire targets, 10-course picker, mobile form sizing, separate test-season entry.');
}finally{await browser.close();svc.closeAllConnections();await new Promise(r=>svc.close(r));}
