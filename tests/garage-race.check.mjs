// Actual WebGL integration: seed an official-shaped QA career but use the real
// game renderer and admission, player identity, checkpoint, and preferences.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
 args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const server=await startServer(0), base='http://127.0.0.1:'+server.address().port+BASE;
const dir=process.env.AGP_GARAGE_SHOTS;if(dir)await mkdir(dir,{recursive:true});
let inspectionPage;
try{
 const ctx=await browser.newContext({viewport:{width:844,height:390},deviceScaleFactor:1});
 const page=await ctx.newPage(),errors=[];inspectionPage=page;
 page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log('BROWSER',m.text());});
 page.on('pageerror',e=>errors.push(String(e)));
 // Prevent a continuous software-GPU render queue from starving the
 // compositor screenshot. The first frame and requested capture frames
 // still call the complete production renderer; inputs and physics are unchanged.
 const src=await readFile(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
 const draw='    scene.frame(dt, rearViewFrame(now));';
 assert.equal(src.split(draw).length,2);
 await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/u,r=>r.fulfill({contentType:'text/javascript',body:src.replace(draw,
  '    if(st.firstFrameMs===null || window.__garageCaptureFrame){window.__garageCaptureFrame=false;scene.frame(dt, rearViewFrame(now));}')}));
 const paint=()=>page.evaluate(()=>window.__agp3d?.snapshot?.()?.car?.playerLivery);
 async function capture(name){
  if(!dir)return;
  await page.evaluate(()=>{window.__garageCaptureFrame=true;});
  await page.waitForFunction(()=>window.__garageCaptureFrame===false);
  const cdp=await ctx.newCDPSession(page);
  try{
   const {data}=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true});
   const {writeFile}=await import('node:fs/promises');
   await writeFile(join(dir,name+'.png'),Buffer.from(data,'base64'));
  }finally{await cdp.detach();}
 }
 async function boot(target,expected){
  await page.goto(new URL(target,base).href);
  console.log('VERIFY',new URL(page.url()).searchParams.get('seasonRound')?'season':new URL(page.url()).searchParams.get('catalog')==='20'?'practice':'single',expected);
  await page.waitForFunction(()=>{
   const s=window.__agp3d?.snapshot();
   return s?.firstFrameMs!=null||s?.status==='failed'||document.body.dataset.bootError;
  },null,{timeout:120000});
  const state=await page.evaluate(()=>window.__agp3d?.snapshot()??{error:document.body.innerText});
  assert.equal(state.car?.playerLivery,expected,JSON.stringify({status:state.status,art:state.art,car:state.car?.id,paint:state.car?.playerLivery,requested:state.car?.requestedLivery,vehicles:state.artDetail?.vehicles,message:state.msgBody??state.error}));
  return state;
 }
 await page.goto(base+'season.html');
 const race=await page.evaluate(async()=>{
   const {createChampionship}=await import('./js/sim/championship.js');
   const {saveChampionshipLocked}=await import('./js/ui/championship-storage.js?v=garage3');
   const {championshipRaceHref}=await import('./js/ui/championship-race.js?v=garage3');
   const {mergeCareerReceipts}=await import('./js/ui/career-storage.js?v=garage3');
   const {readGarage,equipGarageLivery}=await import('./js/ui/garage-storage.js?v=garage3');
   const season=createChampionship({id:'garage-webgl-season',seed:93,difficulty:'normal'});
   const events=[1,2].map(i=>({epoch:'initial-v1',verified:true,event:{runId:'verified-demo-'+i,
     branchId:'garage-qa-'+i,round:1,trackId:'harbor-ring',difficulty:'normal',rank:1,points:10,elapsedMs:398000,
     bestLapMs:37000,fastestLap:true,augments:['C01','C03','C06','L02'],overtakes:10,recordVersion:'garage-check',final:null}}));
   if(!(await mergeCareerReceipts(events)).ok)throw Error('career seed rejected');
   if(!(await equipGarageLivery('crimson-edge',{expectedRaw:readGarage().raw})).ok)throw Error('crimson equip rejected');
   const saved=await saveChampionshipLocked(season);if(!saved.ok)throw Error('season save rejected');
   return championshipRaceHref(season,saved.branchId);
 });
 const cockpit=await boot(race,'crimson-edge');
 assert.equal(cockpit.view,'cockpit');assert.equal(cockpit.car.id,'car-0');assert.equal(cockpit.drive.race.cars.filter(c=>!c.isPlayer).length,7);
 // Menu cards hide the body. Dismiss them using the real equip workflow.
 const offer=page.locator('#race-augment-overlay');
 await offer.locator('.card[data-card-id]').first().evaluate(n=>n.click());
 await offer.locator('#confirm').evaluate(n=>n.click());
 await capture('garage-season-crimson-cockpit-844');
 await page.keyboard.press('KeyC');
 await page.waitForFunction(()=>window.__agp3d?.snapshot?.()?.view==='tcam');
 assert.equal(await paint(),'crimson-edge');
 await capture('garage-season-crimson-tcam-844');
 const rivalStyles=cockpit.rivals.list.map(r=>[r.id,r.livery]).sort(([a],[b])=>a.localeCompare(b));
 await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('augment-gp.championship.checkpoint.v1.')&&JSON.parse(localStorage.getItem(k)).liveryId==='crimson-edge'));
 const other=await ctx.newPage();await other.goto(base+'season.html');
 await other.evaluate(async()=>{
  const {readGarage,equipGarageLivery}=await import('./js/ui/garage-storage.js?v=garage3');
  if(!(await equipGarageLivery('arctic-white',{expectedRaw:readGarage().raw})).ok)throw Error('second tab equip rejected');
 });
 await other.close();assert.equal(await paint(),'crimson-edge');
 const resumed=await boot(race,'crimson-edge');assert.deepEqual(resumed.rivals.list.map(r=>[r.id,r.livery]).sort(([a],[b])=>a.localeCompare(b)),rivalStyles);
 console.log('PASS canonical AG07 season cockpit/T-Cam, all 7 team identities, frozen mid-race equip and checkpoint repaint');
 const single=await boot('./?view=3d&race=1&art=ag07&track=harbor-ring&cam=tcam','arctic-white');
 assert.deepEqual(single.rivals.list.map(r=>[r.id,r.livery]).sort(([a],[b])=>a.localeCompare(b)),rivalStyles);
 const practice=await boot('./?view=3d&race=1&art=ag07&track=aero-field&catalog=20&cam=tcam&livery=augment-legend','arctic-white');
 assert.equal(practice.ag07?.practice,true);
 console.log('PASS new official single race and practice pick new equipment; URL parameter cannot unlock a livery');
 assert.deepEqual(errors,[]);
}catch(error){
 console.error('Garage race status',await inspectionPage?.evaluate(()=>({url:location.href,status:window.__agp3d?.snapshot()?.status,view:window.__agp3d?.snapshot()?.view,firstFrame:window.__agp3d?.snapshot()?.firstFrameMs,paint:window.__agp3d?.snapshot()?.car?.playerLivery,message:document.body.innerText.slice(-450)})).catch(()=>null));
 throw error;
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
