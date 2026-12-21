// Isolated synthetic official-receipt fixtures. No player-origin storage or game RNG.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const shots=process.env.AGP_CAREER_SHOTS;if(shots)await mkdir(shots,{recursive:true});
const server=await startServer(0),root='http://127.0.0.1:'+server.address().port+BASE;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
  for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
    const mobile=width<1300,ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
    const hit=async b=>mobile?b.tap():b.press('Enter');
    const btn=name=>p.getByRole('button',{name,exact:true}),tab=name=>p.getByRole('tab',{name,exact:true});
    const card=id=>p.locator('[data-award="'+id+'"]');
    const fit=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const state=()=>p.evaluate(async()=>(await import('./js/ui/career-storage.js?v=garage3')).readCareer().data.achievements);
    await p.goto(root+'career.html#achievements');await card('a30').waitFor();await fit();assert.equal(await p.locator('.aw-item').count(),30);
    assert.match(await p.locator('.aw-total').innerText(),/0 \/ 30/);
    assert.equal(await p.locator('.aw-item img').evaluateAll(async imgs=>(await Promise.all(imgs.map(async i=>{await i.decode();return i.naturalWidth>0;}))).filter(Boolean).length),30);
    await hit(btn('달성'));await p.getByText('이 조건에 해당하는 도전과제가 없어요.').waitFor();
    await hit(btn('전체'));await p.getByLabel('도전과제 카테고리').selectOption('strategy');
    assert.equal(await p.locator('.aw-item').count(),6);await card('a27').waitFor();
    await hit(btn('칭호·배지 편집'));await p.locator('#awards-editor').waitFor();
    assert.ok(await p.locator('#aw-title-select option[value=title-a07]').evaluate(n=>n.disabled));
    assert.ok(await p.locator('#aw-badge-select').isDisabled());await hit(btn('닫기'));
    // Pre-2nd-stage Career 1 ledger (no achievements), representing a known, accepted round.
    await p.evaluate(async()=>{
      const {CAREER_RECORD_VERSION:recordVersion}=await import('./js/sim/career.js');
      const {readCareer,CAREER_KEY}=await import('./js/ui/career-storage.js?v=garage3');
      const base=readCareer().data;delete base.achievements;
      base.events=[{runId:'prior:season',round:1,trackId:'harbor-ring',difficulty:'normal',rank:1,points:10,elapsedMs:410001,bestLapMs:40100,fastestLap:true,
        augments:['C01','R01','C07','L01'],overtakes:13,recordVersion,final:null}];
      // Missing achievements in v2 is corruption, not a legacy migration.
      const broken=JSON.stringify({...base,version:2});
      localStorage.setItem(CAREER_KEY,broken);
      const bad=readCareer();
      if(bad.ok||bad.code!=='corrupt'||localStorage.getItem(CAREER_KEY)!==broken)throw Error('malformed v2 was accepted or overwritten');
      base.version=1;
      localStorage.setItem(CAREER_KEY,JSON.stringify(base));
    });
    await p.reload();await p.locator('#career-award-notice:not([hidden])').waitFor();await card('a01').waitFor();await fit();
    const earned=(await state()).earned;assert.ok(earned.includes('a07'));assert.equal(new Set(earned).size,earned.length);
    await p.reload();await card('a30').waitFor();assert.ok(await p.locator('#career-award-notice').isHidden());
    await hit(btn('달성'));assert.equal(await p.locator('.aw-item').count(),earned.length);
    assert.ok(await p.locator('.aw-item progress').evaluateAll(ns=>ns.every(n=>n.value===n.max)));
    await hit(btn('칭호·배지 편집'));await p.getByLabel('장착 칭호').selectOption('title-a07');
    for(const id of ['a01','a07','a08']){
      await p.getByLabel('추가할 대표 배지').selectOption(id);await hit(btn('배지 추가'));
      assert.ok(await p.locator('#aw-badge-select option[value="'+id+'"]').evaluate(n=>n.disabled));}
    assert.ok(await p.getByLabel('추가할 대표 배지').isDisabled());
    await hit(btn('첫 포디움 앞으로'));await hit(btn('변경 저장'));await p.locator('#awards-editor').waitFor({state:'detached'});
    let a=await state();assert.deepEqual(a.badges,['a07','a01','a08']);assert.equal(a.title,'title-a07');
    await hit(tab('개요'));await p.locator('.aw-identity').waitFor();assert.match(await p.locator('.aw-tag').innerText(),/포디움 헌터/);
    assert.deepEqual(await p.locator('.aw-identity img').evaluateAll(nodes=>nodes.map(n=>n.alt)),['첫 포디움','첫 발걸음','첫 번째 체커기']);
    await p.reload();await p.locator('.aw-identity').waitFor();await fit();
    await hit(tab('도전과제'));await card('a30').waitFor();
    if(shots){await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:join(shots,'career-awards-fixture-'+width+'.png')});
      if(width===667){await p.locator('.aw-grid').scrollIntoViewIfNeeded();await card('a01').scrollIntoViewIfNeeded();await p.screenshot({path:join(shots,'career-awards-cards-fixture-667.png')});}}
    await hit(btn('칭호·배지 편집'));await p.locator('#awards-editor').waitFor();await fit();
    if(shots)await p.screenshot({path:join(shots,'career-awards-editor-fixture-'+width+'.png')});
    await hit(btn('첫 발걸음 해제'));await hit(btn('닫기'));assert.deepEqual((await state()).badges,['a07','a01','a08']); // cancel leaves settings intact
    await hit(btn('칭호·배지 편집'));await p.getByLabel('장착 칭호').selectOption('');await hit(btn('첫 발걸음 해제'));await hit(btn('변경 저장'));
    await p.locator('#awards-editor').waitFor({state:'detached'});a=await state();assert.equal(a.title,null);assert.deepEqual(a.badges,['a07','a08']);
    if(width===667){await p.setViewportSize({width:320,height:667});await fit();await p.setViewportSize({width,height});}
    if(width===1366){
      await hit(btn('칭호·배지 편집'));const other=await ctx.newPage();await other.goto(root+'career.html#achievements');
      await other.locator('.aw-item').first().waitFor();await other.getByRole('button',{name:'칭호·배지 편집',exact:true}).click();
      await other.getByLabel('장착 칭호').selectOption('rookie');await other.getByRole('button',{name:'변경 저장'}).click();await other.locator('#awards-editor').waitFor({state:'detached'});
      await hit(btn('변경 저장'));await p.locator('#awards-editor .aw-error').getByText(/다른 화면에서/).waitFor();assert.equal((await state()).title,'rookie');await other.close();await hit(btn('닫기'));
      await tab('도전과제').focus();await tab('도전과제').press('Home');await p.locator('.license').waitFor();
      await tab('개요').press('End');await p.locator('.aw-hero').waitFor();
    }
    assert.deepEqual(errors,[]);console.log(width+'×'+height,mobile?'touch':'keyboard','PASS, 30 SVGs, retro once, filters, locked, equip/order/remove/reload (synthetic receipts)');await ctx.close();
  }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
