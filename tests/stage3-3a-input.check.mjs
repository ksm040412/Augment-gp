// Isolated 3-3a trusted browser input/layout test. Reuses the existing Playwright test tooling.
// node tests/stage3-3a-input.check.mjs  (AGP_BROWSER=webkit tests WebKit where available.)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { startServer,BASE } from '../tools/serve.mjs';
const engines=createRequire(import.meta.url)(process.env.AGP_PLAYWRIGHT??'playwright');
const engine=process.env.AGP_BROWSER??'chromium';
assert.ok(engine==='chromium'||engine==='webkit');
const server=await startServer(0);
const url='http://127.0.0.1:'+server.address().port+BASE+'trial-ui/';
const browser=await engines[engine].launch(engine==='chromium'&&process.env.AGP_CHROMIUM?
  {executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
const checks=[];
let fatal;
function pass(s){checks.push(s);console.log('통과 - '+s);}
const remaining=async page=>Number((await page.locator('#remaining').innerText()).split('/')[0]);
const phase=page=>page.locator('#app').getAttribute('data-trial-phase');
const lap=async page=>Number((await page.locator('#lap').innerText()).split('/')[0]);
const trace=()=>{window.keyCounts={repeats:0,trustedClicks:0};document.addEventListener('keydown',e=>{
 if(e.isTrusted&&e.repeat&&(e.key==='Enter'||e.key===' '))window.keyCounts.repeats++;
},true);document.addEventListener('click',e=>{if(e.isTrusted)window.keyCounts.trustedClicks++;},true);};
async function open(example='rare',opts={},insets=null){
  const page=await browser.newPage({reducedMotion:'reduce',...opts});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(trace);
  if(insets){
    if(engine==='chromium'){
      await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride',{insets});
    }else{
      // Linux WebKit doesn't expose a notch control. Replace only environment values
      // in the served CSS, keeping all measurements/layout code otherwise unchanged.
      await page.route('**/trial-ui/style.css',async route=>{
        const response=await route.fetch();let css=await response.text();
        for(const [key,value] of Object.entries(insets))css=css.replaceAll('env(safe-area-inset-'+key+')',value+'px');
        await route.fulfill({response,body:css});
      });
    }
  }
  await page.goto(url+'?example='+example);
  await page.locator('.card').first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  return {page,errors};
}
async function finish({page,errors}){assert.deepEqual(errors,[]);await page.close();}
async function repeat(page,key){
  for(let i=0;i<2;i++){
    await page.waitForTimeout(220);await page.keyboard.down(key);
  }
}
try{
  for(const key of ['Enter','Space']){
    const run=await open(),{page}=run;
    const roll=page.locator('.roll').first();
    await roll.focus();
    await page.keyboard.down(key);await repeat(page,key);await page.keyboard.up(key);
    assert.equal(await remaining(page),3,key);
    assert.equal((await page.evaluate(()=>window.keyCounts)).repeats,2);
    // A real new press, including one shortly after the prior release, is accepted.
    await page.keyboard.press(key);
    assert.equal(await remaining(page),2,key);
    pass(key+' 누름 유지 1회·정상 재입력');
    await finish(run);
  }
  {
    const run=await open(),{page}=run;
    await page.locator('.card').first().click();
    await page.locator('.roll').first().focus();
    await page.keyboard.down('Space');
    await page.locator('#confirm').focus();
    await repeat(page,'Space');
    await page.keyboard.up('Space');
    assert.equal(await phase(page),'choosing');
    assert.equal(await remaining(page),4);
    await page.keyboard.press('Space');
    await page.locator('[data-command=continue]').waitFor();
    assert.equal(await phase(page),'confirmed');
    pass('Space 누른 동안 포커스가 이동해도 새 버튼을 확정하지 않음');
    await finish(run);
  }
  {
    const run=await open(),{page}=run;
    await page.locator('.card').first().click();
    await page.locator('#confirm').focus();
    await page.keyboard.down('Enter');
    await page.locator('[data-command=continue]').waitFor();
    await repeat(page,'Enter');
    assert.equal(await phase(page),'confirmed');assert.equal(await lap(page),3);
    await page.keyboard.up('Enter');
    await page.keyboard.down('Enter');
    await page.locator('.card').last().waitFor();
    assert.equal(await lap(page),5);
    await repeat(page,'Enter');await page.keyboard.up('Enter');
    assert.ok(await page.locator('#confirm').isDisabled());
    assert.equal(await page.locator('#slots .slt img.g').count(),2);
    pass('확정→다음 랩 모달→새 카드 포커스를 누름 유지로 건너뛰지 않음');
    await finish(run);
  }
  {
    const run=await open(),{page}=run;
    await page.locator('#examples').focus();
    await page.keyboard.down('Enter');
    await page.locator('[data-scenario=launch]').waitFor();
    await repeat(page,'Enter');
    assert.equal(await page.locator('#dialogTitle').innerText(),'선택 예시');
    await page.keyboard.up('Enter');
    await page.locator('[data-scenario=launch]').focus();
    await page.keyboard.down('Enter');
    await page.waitForFunction(()=>document.getElementById('app').dataset.scenario==='launch');
    await page.locator('.roll').first().focus();
    await repeat(page,'Enter');await page.keyboard.up('Enter');
    assert.equal(await lap(page),1);assert.equal(await remaining(page),4);
    // Assistive/programmatic click without a key event follows the normal button path.
    await page.locator('.roll').first().evaluate(x=>x.click());
    assert.equal(await remaining(page),3);
    pass('예시 열기·전환 재활성화 방지 및 키 없는 버튼 활성화');
    await finish(run);
  }
  {
    const run=await open('rare',{viewport:{width:667,height:320},isMobile:true,hasTouch:true}),{page}=run;
    const roll=page.locator('.roll').first();
    const spot=await roll.boundingBox();
    await page.touchscreen.tap(spot.x+spot.width/2,spot.y+spot.height/2);
    await page.touchscreen.tap(spot.x+spot.width/2,spot.y+spot.height/2);
    assert.equal(await remaining(page),3);
    await page.waitForTimeout(185);
    await roll.tap();
    assert.equal(await remaining(page),2);
    await page.locator('.card').first().tap();
    const ok=await page.locator('#confirm').boundingBox();
    await page.touchscreen.tap(ok.x+ok.width/2,ok.y+ok.height/2);
    await page.touchscreen.tap(ok.x+ok.width/2,ok.y+ok.height/2);
    await page.locator('[data-command=continue]').waitFor();
    assert.equal(await page.locator('#dialog .row').count(),2);
    assert.equal(await phase(page),'confirmed');
    pass('실제 브라우저 빠른 터치 중복 방지 및 정상 재탭');
    await finish(run);
  }
  const viewports=[
    [568,320,0,0],[568,320,59,21],[667,320,0,0],[667,320,59,21],
    [932,376,0,0],[1194,834,0,14],[1440,900,0,0],
  ];
  for(const [width,height,side,bottom] of viewports){
    const mobile=width<1200,compact=width<=700;
    for(const exemplar of compact?['launch','rare','legendary']:['rare']){
      const run=await open(exemplar,{viewport:{width,height},isMobile:mobile,hasTouch:mobile},{top:0,right:side,bottom,left:side}),{page}=run;
      if(exemplar==='legendary')await page.locator('.roll').first().tap(); // reveals L07 next to L06.
      const q=await page.evaluate(()=>{
        const b=e=>{const {top,right,bottom,left,height,width}=e.getBoundingClientRect();return {top,right,bottom,left,height,width};};
        return {scroll:document.documentElement.scrollWidth,view:innerWidth,confirm:b(document.querySelector('#confirm')),
          header:b(document.querySelector('#examples')),meta:b(document.querySelector('.meta')),
          cards:[...document.querySelectorAll('.choice')].map(e=>({card:b(e.querySelector('.card')),
            title:b(e.querySelector('.cardtitle')),effect:b(e.querySelector('.effect')),roll:b(e.querySelector('.roll'))}))};
      });
      assert.ok(q.scroll<=q.view&&q.confirm.height>=44,JSON.stringify(q));
      assert.equal(q.cards.length,3);
      for(const x of q.cards){
        assert.ok(x.roll.height>=44&&x.effect.bottom<=x.card.bottom+1,JSON.stringify({width,side,exemplar,x}));
        if(compact)assert.ok(x.title.bottom<=x.effect.top+1,JSON.stringify({width,side,exemplar,x}));
      }
      if(compact)assert.ok(q.confirm.bottom<=height-bottom+1&&q.confirm.right<=width-side+1,JSON.stringify({width,side,exemplar,q}));
      if(compact)assert.ok(q.header.bottom<=q.meta.top||q.header.left>=q.meta.right,JSON.stringify({width,side,q}));
      if(exemplar==='rare')assert.match(await page.locator('[data-card-id=R04] .effect').innerText(),/가속 \+5~15%/);
      if(exemplar==='legendary'){
        assert.match(await page.locator('[data-card-id=L06] .effect').innerText(),/5~15% 감소/);
        assert.match(await page.locator('[data-card-id=L06] .effect').innerText(),/9·10랩 가속 \+35% 외 2종/);
        assert.match(await page.locator('[data-card-id=L07] .effect').innerText(),/가속 −10%/);
      }
      if(process.env.AGP_SCREENSHOTS&&width===568&&side===59){
        await mkdir(process.env.AGP_SCREENSHOTS,{recursive:true});
        await page.locator('.card').nth(1).tap();
        await page.evaluate(()=>scrollTo(0,0));
        await page.screenshot({path:resolve(process.env.AGP_SCREENSHOTS,exemplar+'.png'),animations:'disabled'});
      }
      pass(width+'×'+height+' inset '+side+'/'+bottom+' '+exemplar+' '+
        '확정 하단 '+q.confirm.bottom.toFixed(1)+'px');
      await finish(run);
    }
  }
}catch(e){fatal=e;}finally{
  await browser.close();
  await new Promise(r=>server.close(r));
}
if(fatal)throw fatal;
console.log(checks.length+'/'+checks.length+' '+engine);
