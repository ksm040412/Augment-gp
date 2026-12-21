// Synthetic official-shaped settlement receipts only for presentation tests.
// Never a claim of actual game/AI completion. No production test-seeding URL.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const shots=process.env.AGP_CAREER_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
  for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
    const mobile=width<1300;
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
    const tab=name=>page.getByRole('tab',{name,exact:true}),button=name=>page.getByRole('button',{name,exact:true});
    const hit=async loc=>{if(mobile)await loc.tap();else await loc.press('Enter');};
    const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+width);
    const state=()=>page.evaluate(async()=>(await import('./js/ui/career-storage.js')).readCareer().data);
    const seed=()=>page.evaluate(async()=>{
      const {CAREER_RECORD_VERSION:recordVersion}=await import('./js/sim/career.js');
      const {CHAMPIONSHIP_SCHEDULE:tracks}=await import('./js/sim/championship.js');
      const {readCareer,mergeCareerReceipts}=await import('./js/ui/career-storage.js');
      const {epoch}=readCareer().data,ranks=[2,1,2,3,1,1,2,1,2,1],points=[10,8,6,5,4,3,2,1];
      const rounds=tracks.map((trackId,i)=>({trackId,rank:ranks[i]}));
      const rows=tracks.map((trackId,i)=>({epoch,event:{runId:'ui-season:1',round:i+1,trackId,difficulty:'normal',rank:ranks[i],points:points[ranks[i]-1],elapsedMs:479200+i*100,bestLapMs:41137+i*100,
        fastestLap:i===0,augments:['C01','R01','C07','L01'],overtakes:i===5?null:i+1,recordVersion,
        final:i!==9?null:{rank:1,points:ranks.reduce((s,r)=>s+points[r-1],0),wins:ranks.filter(r=>r===1).length,podiums:10,rounds}}}));
      return (await mergeCareerReceipts(rows)).accepted;
    });
    await page.goto(base+'career.html');
    await page.getByRole('heading',{name:'루키 드라이버',exact:true}).waitFor();await fit();
    assert.equal(await page.locator('progress').getAttribute('value'),'0');
    await hit(tab('서킷 기록'));await page.locator('.record-list').waitFor();
    assert.equal(await page.locator('.record-list>details').count(),10);
    await hit(page.locator('.record-list summary').first());assert.match(await page.locator('.record-body').first().innerText(),/아직 기록이 없어요/);
    await hit(tab('시즌 역사'));await page.getByRole('heading',{name:'아직 완료한 시즌이 없어요.'}).waitFor();await page.goBack();await page.locator('.record-list').waitFor();
    // Rotate one actual simulated viewport; pageshow is not evidence of physical-device Safari.
    if(width===667){await page.setViewportSize({width:320,height:667});await fit();await page.setViewportSize({width,height});}
    assert.equal(await seed(),10);
    await page.goto(base+'career.html#overview');await page.reload();
    await page.getByText('1개',{exact:true}).waitFor();
    assert.match(await page.locator('.stats').innerText(),/누적 완주 랩\s*100/);
    assert.match(await page.locator('#career-panel').innerText(),/계측 기록이 있는 9경기/);await fit();
    const summary=page.locator('.manage>summary');await hit(summary);
    const nickname=page.getByLabel('드라이버 닉네임 (최대 24자)');
    await nickname.fill('한'.repeat(25));await hit(button('닉네임 저장'));await page.getByText('닉네임은 24자 이하로 입력하세요.').waitFor();
    await nickname.fill('청록 에이펙스');await hit(button('닉네임 저장'));await page.getByRole('heading',{name:'청록 에이펙스'}).waitFor();
    assert.equal((await state()).events.length,10);await hit(summary);await page.evaluate(()=>scrollTo(0,0));
    if(shots)await page.screenshot({path:join(shots,'career-overview-fixture-'+width+'.png')});
    await hit(tab('서킷 기록'));await hit(page.locator('.record-list>details>summary').first());
    assert.match(await page.locator('.record-list>details[open]').innerText(),/0:41\.137/);await fit();
    if(shots&&width===1194)await page.screenshot({path:join(shots,'career-circuit-fixture-'+width+'.png')});
    await hit(tab('시즌 역사'));await hit(page.locator('.season-list summary').first());
    assert.equal(await page.locator('.round').count(),10);assert.match(await page.locator('.season-list').innerText(),/메리디언 GP/);await fit();
    if(shots&&width===1194)await page.screenshot({path:join(shots,'career-history-fixture-'+width+'.png')});
    await hit(tab('개요'));await hit(summary);await hit(button('커리어 코드 내보내기'));
    const code=await page.getByLabel('내 커리어 백업 코드').inputValue();assert.ok(code.startsWith('AGPC1.'));
    const input=page.getByLabel('가져올 커리어 코드');
    await input.fill('AGP5-1.other');await hit(button('가져올 기록 미리보기'));await page.getByText(/올바른 커리어 백업 코드가 아닙니다/).waitFor();
    await input.fill(code);await hit(button('가져올 기록 미리보기'));await page.getByRole('heading',{name:'가져오기 전 확인'}).waitFor();
    await hit(button('취소'));assert.equal((await state()).events.length,10);
    await hit(button('가져올 기록 미리보기'));await hit(button('확인하고 가져오기'));
    await page.getByText('커리어 백업을 확인하고 반영했습니다.').waitFor();assert.equal((await state()).events.length,10);
    await hit(button('커리어 초기화 요청'));const erase=button('커리어 영구 초기화');
    assert.ok(await erase.isDisabled());await page.getByLabel('계속하려면 ‘커리어 초기화’를 입력하세요.').fill('잘못 입력');assert.ok(await erase.isDisabled());
    await hit(button('취소'));assert.equal((await state()).events.length,10);
    if(width===1366){
      await hit(tab('개요'));await tab('개요').press('ArrowRight');await page.locator('.record-list').waitFor();await fit();
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
      await page.locator('.record-list>details').last().waitFor();assert.equal((await state()).nickname,'청록 에이펙스');
      await hit(button('커리어 초기화 요청'));await page.getByLabel('계속하려면 ‘커리어 초기화’를 입력하세요.').fill('커리어 초기화');await hit(erase);
      await page.getByText('커리어를 초기화했습니다. 시즌 저장은 변경하지 않았습니다.').waitFor();assert.equal((await state()).events.length,0);
      await input.fill(code);await hit(button('가져올 기록 미리보기'));await hit(button('확인하고 가져오기'));
      await page.getByText('커리어 백업을 확인하고 반영했습니다.').waitFor();assert.equal((await state()).events.length,10);
      // Real tab 2 changes the profile while tab 1 is editing. The stale form must not overwrite it.
      const second=await context.newPage();await second.goto(base+'career.html');
      await second.locator('.manage>summary').click();await second.getByLabel('드라이버 닉네임 (최대 24자)').fill('새 탭 드라이버');
      await second.getByRole('button',{name:'닉네임 저장',exact:true}).click();
      await second.getByRole('heading',{name:'새 탭 드라이버'}).waitFor();await second.close();
      await page.getByText(/다른 탭의 변경을 확인했습니다/).waitFor();
      await nickname.fill('오래된 탭');await hit(button('닉네임 저장'));await page.getByText(/다른 화면에서 커리어가 변경됐습니다/).waitFor();
      assert.equal((await state()).nickname,'새 탭 드라이버');
      await hit(summary);await hit(summary);await nickname.fill('새로 읽은 탭');await hit(button('닉네임 저장'));
      await page.getByText('닉네임을 저장했습니다. 기존 경기 기록은 그대로예요.').waitFor();assert.equal((await state()).nickname,'새로 읽은 탭');
      // Corrupt isolated fixture: never substitute a writable blank profile or erase storage.
      await page.evaluate(async()=>{const {CAREER_KEY}=await import('./js/ui/career-storage.js');localStorage.setItem(CAREER_KEY,'broken test fixture');});
      await page.reload();await page.getByRole('alert').waitFor();await hit(button('다시 읽기'));
      assert.equal(await page.locator('.manage').count(),0);
      assert.equal(await page.evaluate(async()=>localStorage.getItem((await import('./js/ui/career-storage.js')).CAREER_KEY)),'broken test fixture');
    }
    assert.deepEqual(errors,[]);console.log(width+'×'+height,mobile?'touch':'keyboard','empty, tabs, records, trophy, name, backup, reset safeguards OK (UI fixtures)');
    await context.close();
  }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
