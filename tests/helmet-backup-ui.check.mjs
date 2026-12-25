// Seed accepted QA receipts only in an isolated ephemeral browser. Verify actual preview DOM and write.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),url='http://127.0.0.1:'+server.address().port+BASE+'career.html';
const shots=process.env.AGP_HELMET_SHOTS;if(shots)await mkdir(shots,{recursive:true});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
 for(const [width,height] of [[667,320],[844,390],[1194,834],[1366,768]]){
   const ctx=await browser.newContext({viewport:{width,height},hasTouch:width<1300,isMobile:width<1300});
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url);await p.locator('.licence-gear').waitFor();
   const code=await p.evaluate(async()=>{
      const {CAREER_KEY,mergeCareerReceipts,exportCareerCode,equipCareerAwards}=await import('./js/ui/career-storage.js?v=helmet4');
      const {readGarage,equipGarageHelmet,equipGarageLivery}=await import('./js/ui/garage-storage.js?v=helmet4');
      const {CHAMPIONSHIP_SCHEDULE:tracks}=await import('./js/sim/championship.js');
      const receipts=tracks.map((trackId,i)=>({epoch:'initial-v1',verified:true,event:{runId:'qa.helmet.backup',branchId:'branch-a',round:i+1,trackId,difficulty:'hard',rank:1,points:10,
        elapsedMs:385000+i,bestLapMs:37000,fastestLap:true,augments:['C01','C03','C06','L02'],overtakes:12,recordVersion:'qa',final:i===9?{rank:1,points:100,wins:10,podiums:10,rounds:tracks.map(trackId=>({trackId,rank:1}))}:null}}));
      if((await mergeCareerReceipts(receipts)).accepted!==10)throw Error('seed');
      const opt=()=>({expectedRaw:readGarage().raw});
      if(!(await equipGarageLivery('world-champion',opt())).ok||!(await equipGarageHelmet('crown',opt())).ok)throw Error('equip');
      if(!(await equipCareerAwards({title:'title-a30',badges:['a22','a30','a16']},opt())).ok)throw Error('identity');
      const b=exportCareerCode();localStorage.removeItem(CAREER_KEY);return b;
   });
   await p.reload();await p.locator('.licence-gear').waitFor();
   const click=async node=>width<1300?node.tap():node.click();
   await click(p.locator('.manage>summary'));const codeInput=p.getByLabel('가져올 커리어 코드');
   await codeInput.fill(code);
   const preview=p.getByRole('button',{name:'가져올 기록 미리보기',exact:true});
   await click(preview);assert.equal(await p.locator('.import-livery').innerText(),'AG ORIGINAL → WORLD CHAMPION');
   assert.equal(await p.locator('.import-helmet').innerText(),'AG ORIGINAL → CROWN');
   assert.equal(await p.locator('.import-unlocks').innerText(),'새로 해금되는 외형 26개 · 리버리 13개 / 헬멧 13개');
   await click(p.getByRole('button',{name:'취소',exact:true}));assert.equal(await p.evaluate(()=>localStorage.getItem('augment-gp.career.v1')),null);
   await click(preview);await click(p.getByRole('button',{name:'확인하고 가져오기'}));await p.getByText('커리어 백업을 확인하고 반영했습니다.').waitFor();
   const actual=await p.evaluate(async()=>{const s=(await import('./js/ui/garage-storage.js?v=helmet4')).readGarage();return [s.equipped,s.helmetEquipped,s.data.events.length,s.data.achievements.title,s.data.achievements.badges.length];});
   assert.deepEqual(actual,['world-champion','crown',10,'title-a30',3]);
   assert.match(await p.locator('.licence-gear').innerText(),/HELMET\s*CROWN\s*CAR\s*WORLD CHAMPION/);
   assert.match(await p.locator('.licence-helmet').getAttribute('src'),/\/crown\.webp$/);
   if(shots){await p.locator('.licence-helmet').evaluate(n=>n.decode());await p.evaluate(()=>scrollTo(0,0));
      await p.screenshot({path:join(shots,'career-helmet-profile-'+width+'.png')});}
   assert.equal(await p.locator('canvas').count(),0);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await click(p.locator('.manage>summary'));await click(p.locator('.manage>summary'));
   await p.getByLabel('가져올 커리어 코드').fill(code);await click(preview);
   assert.equal(await p.locator('.import-livery').innerText(),'WORLD CHAMPION → WORLD CHAMPION');
   assert.equal(await p.locator('.import-helmet').innerText(),'CROWN → CROWN');
   assert.equal(await p.locator('.import-unlocks').innerText(),'새로 해금되는 외형 0개 · 리버리 0개 / 헬멧 0개');
   assert.deepEqual(errors,[]);console.log(width+'×'+height+' PASS actual backup preview/cancel/import; title, badges, profile and equipment agree');await ctx.close();
 }
 // Optional prior-release browser: load the exact two v3 modules from the reviewed
 // #135 commit, NOT an imitation of its parser. Requires that Git revision locally.
 if(process.env.AGP_HELMET_CHECK_V3==='1'){
   const prior='6b99b828dd1b36179f3f748dde1eb83e795d5570';
   const repo=new URL('../',import.meta.url),oldSource=path=>execFileSync('git',['show',prior+':'+path],{cwd:repo,encoding:'utf8'});
   const ctx=await browser.newContext(),oldTab=await ctx.newPage(),newTab=await ctx.newPage();
   await oldTab.route('**/qa-old-tab.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><title>#135 QA</title></html>'}));
   for(const path of ['js/ui/career-storage.js','js/sim/career.js']){
     const src=oldSource(path);await oldTab.route('**/'+path+'*',r=>r.fulfill({contentType:'text/javascript',body:src}));
   }
   await oldTab.goto(new URL('qa-old-tab.html',url).href);
   assert.equal(await oldTab.evaluate(async()=>{
      window.oldLedger=await import('./js/ui/career-storage.js?v=prior-reader');
      window.oldBase=window.oldLedger.readCareer().raw;return window.oldLedger.readCareer().data.version;
   }),3);
   await newTab.goto(url);await newTab.locator('.licence-gear').waitFor();
   const newRaw=await newTab.evaluate(async()=>{const m=await import('./js/ui/garage-storage.js?v=helmet4'),v=m.readGarage();const out=await m.equipGarageHelmet('polar',{expectedRaw:v.raw});return out.raw;});
   assert.equal(JSON.parse(newRaw).version,4);
   assert.deepEqual(await oldTab.evaluate(async()=>{
      const a=window.oldLedger,state=a.readCareer(),change=await a.changeCareerNickname('오래된 탭',{expectedRaw:window.oldBase});
      return [state.ok,state.code,change.ok,change.code,localStorage.getItem(a.CAREER_KEY)];
   }),[false,'corrupt',false,'corrupt',newRaw]);
   await ctx.close();console.log('PASS exact #135 v3 tab could not overwrite v4 in the same browser');
 }
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
