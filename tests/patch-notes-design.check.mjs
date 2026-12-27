// Render actual patch-note UI on existing AG07 pages (never a screenshot backdrop).
// Use AGP_PATCH_SHOTS=/tmp/patch-notes to save the six reference screenshots.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const notes=JSON.parse(await readFile(new URL('../data/patch-notes.json',import.meta.url),'utf8'));
const out=process.env.AGP_PATCH_SHOTS;
if(out)await mkdir(out,{recursive:true});
const sizes=[[667,320],[844,390],[390,844],[1194,834],[1280,720],[1366,768]];
const server=await startServer(),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const ctx=await browser.newContext({viewport:{width:1280,height:720},hasTouch:true});
const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
const modal=p.locator('dialog.patch-notes[open]'),ok=modal.getByRole('button',{name:'확인',exact:true}),scroll=modal.locator('.patch-scroll');
const v=(note)=>modal.locator('[data-patch-version="'+note.version+'"]');
const disclosure=(note,section)=>v(note).locator('[data-patch-section="'+section+'"]');
async function boundary(width,height,requireScroll=false){
 const m=await modal.boundingBox(),k=await ok.boundingBox();
 assert.ok(m.x>=-.5&&m.y>=-.5&&m.x+m.width<=width+.5&&m.y+m.height<=height+.5,'popup clamped to '+width+'x'+height);
 assert.ok(k.height>=44&&k.x>=m.x&&k.y>=m.y&&k.x+k.width<=m.x+m.width+.5&&k.y+k.height<=m.y+m.height+.5,'confirm pinned');
 const measure=await modal.evaluate(d=>{const s=d.querySelector('.patch-scroll');return {modalOverflow:d.scrollWidth>d.clientWidth+1,bodyOverflow:s.scrollWidth>s.clientWidth+1,pageOverflow:document.documentElement.scrollWidth>innerWidth+1,bodyFont:parseFloat(getComputedStyle(d.querySelector('li')).fontSize),canScroll:s.scrollHeight>s.clientHeight+1};});
 assert.equal(measure.modalOverflow,false);assert.equal(measure.bodyOverflow,false);assert.equal(measure.pageOverflow,false);assert.ok(measure.bodyFont>=15);if(requireScroll)assert.ok(measure.canScroll);
 const before=await ok.boundingBox();await scroll.evaluate(s=>{s.scrollTop=s.scrollHeight});const after=await ok.boundingBox();assert.deepEqual(before,after,'confirm must not scroll');
 await scroll.evaluate(s=>{s.scrollTop=0});return measure;
}
try{
 // Actual manual history path, with untouched season settings in background.
 await p.goto(base+'season.html#settings');
 await p.getByRole('button',{name:'패치노트 보기'}).click();await modal.waitFor();
 assert.deepEqual(await modal.locator('.patch-version').allInnerTexts(),notes.map(n=>'v'+n.version));
 for(const [width,height] of sizes){
  await p.setViewportSize({width,height});await boundary(width,height,height<=390);
 }
 // Every published version and every item is reachable; inactive details expand via actual controls.
 for(const note of notes){
  const detail=v(note),summary=detail.locator('summary');
  if(!await detail.evaluate(d=>d.open))await summary.click();
  for(const key of ['added','gameplay'])for(const item of note[key])assert.ok(await detail.getByText(item,{exact:true}).isVisible(),item);
  for(const key of ['fixed','balance']){
   const button=disclosure(note,key);
   if(await button.getAttribute('aria-expanded')==='true')await button.click();
   assert.equal(await button.getAttribute('aria-expanded'),'false');
   await button.click();assert.equal(await button.getAttribute('aria-expanded'),'true');
   const region=detail.locator('#'+await button.getAttribute('aria-controls'));
   for(const item of (note[key].length?note[key]:['변경 없음']))assert.ok(await region.getByText(item,{exact:true}).isVisible(),item);
   await button.click();assert.equal(await button.getAttribute('aria-expanded'),'false');
  }
 }
 // The native modal blocks clicks/taps to the real game underneath.
 await p.setViewportSize({width:667,height:320});
 await p.evaluate(()=>{window.__patchBehind=0;document.querySelector('#championship').addEventListener('click',()=>window.__patchBehind++);});
 await p.touchscreen.tap(1,1);assert.equal(await p.evaluate(()=>window.__patchBehind),0);assert.ok(await modal.isVisible());
 await ok.click();await modal.waitFor({state:'detached'});
 // Real season menu with actual single-current note UI (same exported view used by
 // automatic app notification); this yields the reference-comparison screenshots.
 await p.goto(base+'season.html');await p.waitForFunction(()=>document.querySelector('#build-number')?.textContent.includes('0.2.96'));
 const open=n=>p.evaluate(async x=>{const {openDialog}=await import('./js/ui/patch-notes-view.js');openDialog('업데이트 완료',[x]);},n);
 // 수정 한 줄뿐인 최신 노트는 낮은 화면에서도 다 보일 수 있다. 창·단추 검사는 똑같이 하고, 꼭 밀어 봐야 하는 검사는 내용이 있는 최근 노트로 한다.
 await open(notes[0]);await modal.waitFor();
 for(const [width,height] of sizes){await p.setViewportSize({width,height});await boundary(width,height);}
 await ok.click();await modal.waitFor({state:'detached'});
 const full=notes.find(n=>n.added.length&&n.gameplay.length);
 await open(full);await modal.waitFor();
 const measurements=[];
 for(const [width,height] of sizes){
  await p.setViewportSize({width,height});
  measurements.push([width,height,await boundary(width,height,height<=390)]);
  if(out)await p.screenshot({path:join(out,'patch-'+width+'x'+height+'.png')});
 }
 await disclosure(full,'fixed').click();await disclosure(full,'balance').click();
 await scroll.evaluate(s=>{s.scrollTop=s.scrollHeight});
 if(out)await p.screenshot({path:join(out,'patch-expanded.png')});
 await ok.click();await modal.waitFor({state:'detached'});
 // Real app home auto entry, with exactly the prior seen version on this ephemeral origin.
 await p.evaluate(()=>localStorage.setItem('augment-gp.patch-notes.v1',JSON.stringify({seen:'0.2.84'})));
 await p.goto(base+'app.html');await modal.waitFor();assert.deepEqual(await modal.locator('.patch-version').allInnerTexts(),['v0.2.96','v0.2.95','v0.2.94','v0.2.93','v0.2.92','v0.2.91','v0.2.90','v0.2.89','v0.2.88','v0.2.87','v0.2.86','v0.2.85']);
 if(out)await p.screenshot({path:join(out,'patch-app-home.png')});
 await ok.click();await p.waitForFunction(()=>JSON.parse(localStorage.getItem('augment-gp.patch-notes.v1'))?.seen==='0.2.96');
 assert.deepEqual(errors,[]);
 console.log('PASS patch-notes actual season + application',JSON.stringify(measurements));
}finally{await ctx.close();await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
