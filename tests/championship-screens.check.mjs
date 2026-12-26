// UI-focused browser fixtures: no synthetic result is game/AI completion evidence.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
  for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
    const mobile=width<1300,context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
    const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);console.log('Starting',width,height);page.on('pageerror',e=>{errors.push(e.message);console.error('pageerror:',e.message);});
    const by=(name,exact=true)=>page.getByRole('button',{name,exact}),trigger=async loc=>mobile?loc.tap():loc.press('Enter');
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal viewport overflow');
    const count=()=>page.evaluate(async()=>{const {readChampionship}=await import('./js/ui/championship-storage.js');return readChampionship().state.results.length;});
    const fixture=async(n)=>page.evaluate(async n=>{
      const {recordChampionshipResult,upcomingChampionshipRace}=await import('./js/sim/championship.js');
      const {readChampionship,saveChampionshipLocked}=await import('./js/ui/championship-storage.js');
      let state=readChampionship().state;
      for(let i=state.results.length;i<n;i++){
        const {trackId,round}=upcomingChampionshipRace(state);
        const entries=[10,8,6,5,4,3,2,1].map((points,k)=>({rank:k+1,carId:'car-'+((k+(i&&i+1))%8),points,elapsedTime:400+k,bestLap:38+k/10,finishTime:405+k,augments:['C01','L04','R05','C03']}));
        const s=recordChampionshipResult(state,{round,trackId,result:{entries:i?entries:entries.map((e,k)=>k<6?e:{...e,points:0,elapsedTime:null,finishTime:null,retired:true,laps:9}),pointsTotal:i?39:36}});
        const written=await saveChampionshipLocked(s,{expectedState:state});if(!written.ok)throw Error(written.error);state=s;
      }return state.id;
    },n);
    // 로고(메인 메뉴)는 앱 홈으로 가고, 거기서 시즌 메뉴로 다시 들어온다
    const viaHome=async()=>{await page.getByRole('link',{name:'Augment GP 메인 메뉴'}).click();await page.waitForURL('**/app.html');await page.goto(base+'season.html');await page.getByRole('heading',{name:'시즌 챔피언십'}).waitFor();};
    await page.goto(base+'season.html');await page.getByRole('heading',{name:'시즌 챔피언십'}).waitFor();
    await page.getByRole('img',{name:'하버 링 서킷 모양과 출발선'}).waitFor();await fit();
    assert.equal(await by(/이어하기/).isDisabled(),true);
    await trigger(by(/^설정/));await page.getByLabel('기본 시점').selectOption('tcam');await trigger(by('시즌 메뉴'));
    await trigger(by(/^새 시즌/));await page.getByLabel('시즌 난이도').selectOption('hard');await trigger(by('시즌 생성'));
    await page.getByRole('heading',{name:'시즌 일정'}).waitFor();assert.equal(await page.locator('.schedule li').count(),10);await fit();
    await trigger(by('챔피언십 순위'));assert.equal(await page.locator('tbody tr').count(),8);
    await trigger(by('1전 경기 소개'));await page.getByRole('heading',{name:'경기 정보'}).waitFor();await fit();
    await page.reload();await page.getByRole('heading',{name:'경기 정보'}).waitFor();
    await viaHome();
    await trigger(by(/^새 시즌/));await trigger(by('시즌 생성'));await trigger(by('취소'));assert.equal(await count(),0);
    await trigger(by('시즌 메뉴'));await trigger(by('저장 코드'));const code=await page.getByLabel('내 시즌 저장 코드').inputValue();assert.ok(code.startsWith('AGP5-1.'));
    await page.getByLabel('가져올 시즌 코드').fill('invalid');await trigger(by('기록 확인'));assert.match(await page.locator('#feedback').innerText(),/유효한/);
    await page.getByLabel('가져올 시즌 코드').fill(code);await trigger(by('기록 확인'));await trigger(by('취소'));assert.equal(await count(),0);
    const id=await fixture(1);await page.goto(base+'season.html?result=1&id='+id);await page.getByRole('heading',{name:'하버 링 결과'}).waitFor();await fit();await page.reload();assert.equal(await count(),1);
    await page.getByRole('heading',{name:'하버 링 결과'}).waitFor();assert.deepEqual((await page.locator('tbody tr').allInnerTexts()).map(t=>/리타이어/.test(t)&&/\+0/.test(t)),[0,0,0,0,0,0,1,1].map(Boolean));if(process.env.AGP_CAPTURES)await page.screenshot({path:process.env.AGP_CAPTURES+'/season-retired-'+width+'.png'});
    await trigger(by('획득 증강'));assert.equal(await page.locator('.build-list .line').count(),8);
    await trigger(by('누적 순위'));assert.equal(await page.locator('tbody tr').count(),8);
    await trigger(by('다음 경기 소개'));await page.getByRole('heading',{name:'에어로 필드'}).waitFor();
    await fixture(10);await page.goto(base+'season.html?result=10&id='+id);
    await trigger(by('시즌 최종 결산'));assert.equal(await page.locator('tbody tr').count(),8);await fit();
    await trigger(by('10전 종합 기록'));assert.equal(await page.locator('details').count(),10);
    const summary=page.locator('summary').last();await trigger(summary);assert.equal(await page.locator('details[open] tbody tr').count(),8);
    await trigger(by('새 시즌'));await trigger(by('시즌 생성'));await trigger(by('확인하고 저장'));await page.getByRole('heading',{name:'시즌 일정'}).waitFor();
    await viaHome();await trigger(by(/^완료 시즌 기록/));await trigger(by('결산 보기'));assert.equal(await page.locator('tbody tr').count(),8);
    await page.goto(base+'season.html?result=1&id='+id);await page.getByRole('heading',{name:'하버 링 결과'}).waitFor();
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await by('시즌 최종 결산').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('id'),id);await page.reload();await by('시즌 최종 결산').waitFor();
    await page.goto(base+'season.html?result=1&id=missing');await page.getByRole('heading',{name:'시즌 챔피언십'}).waitFor();assert.match(await page.locator('#feedback').innerText(),/기록이 없습니다/);
    assert.deepEqual(errors,[]);console.log(width+'×'+height, mobile?'touch':'keyboard','menu/schedule/intro/standings/archive/results/codes OK (UI fixtures)');await context.close();
  }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
