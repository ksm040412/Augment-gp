// Test-only browser sampling; actual 60Hz race, grants and inputs at genuine lap boundaries.
// The native AI occupies the human seat so we can repeat the route; no teleports or fake offers.
import assert from 'node:assert/strict';
import { readFileSync,mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
 const p=await browser.newPage({viewport:{width:667,height:320},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 const shots=process.env.AGP_REPAIR_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
 const shot=async n=>{if(shots)await p.screenshot({path:shots+'/'+n+'.png'});};
 await p.addInitScript(()=>{
   const proto=(window.AudioContext??window.webkitAudioContext).prototype,create=proto.createOscillator;
   window.__repairToneCount=0;
   proto.createOscillator=function(...args){const osc=create.apply(this,args),f=osc.frequency,orig=f.setValueAtTime;
     f.setValueAtTime=function(v,t){if(Math.abs(v-391.995)<.001)window.__repairToneCount++;return orig.call(f,v,t);};
     return osc;};
 });
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const cdp=await p.context().newCDPSession(p);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:59,right:59,top:0,bottom:21}});
 await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
   const src=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
   const at="  if (document.hidden) st.status = 'hidden';", draw='    scene.frame(dt, rearViewFrame(now));';
   assert.equal(src.split(at).length,2);assert.equal(src.split(draw).length,2);
   const code=`window.__qaRepair=(()=>{
     const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
     let manual=false,render=false;
     return {async attach(){stop();manual=true;frameStepForTest=1000/60;
       const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
       setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});
     }, draw:()=>!manual||render, tick:()=>drive.race.tick,
     run(n,toLap=false){stop();for(let i=0;i<n;i++){render=i===n-1;loop(performance.now());stop();
       if(toLap===true&&drive.selection.held)break;
       if(toLap==='receipt'&&document.querySelector('.ag07-damage[data-repair-toast=true]'))break;}render=false;},};
   })();`;
   return route.fulfill({contentType:'text/javascript',body:src.replace(draw,'    if(!window.__qaRepair||window.__qaRepair.draw())scene.frame(dt,rearViewFrame(now));').replace(at,code+at)});
 });
 await p.goto(base+'?view=3d&race=1&track=harbor-ring&cam=cockpit&damage=1&damageprofile=guard&recovery=both&damagetest=severe&dpr=1&launchSeed=59',{waitUntil:'domcontentloaded'});
 const overlay=p.locator('#race-augment-overlay'),repair=overlay.locator('#repair-offer'),confirm=overlay.locator('#confirm');
 await overlay.locator('.card').first().waitFor();
 await p.waitForFunction(()=>window.__qaRepair&&__agp3d.snapshot().firstFrameMs!==null);
 await p.evaluate(()=>__qaRepair.attach());
 const snapshot=()=>p.evaluate(()=>{const s=__agp3d.snapshot();return {tick:s.drive.tick,selection:s.raceSelection,r:s.ag07.recovery,countdown:s.raceResume};});
 const run=(n,flag=false)=>p.evaluate(([n,flag])=>__qaRepair.run(n,flag),[n,flag]);
 assert.equal(await repair.isVisible(),false,'no service before start');
 const gridState=await snapshot();
 await overlay.locator('.card').first().tap();await confirm.tap();
 await run(1100);
 const ins=await snapshot();
 assert.ok(ins.r.target && ins.r.meters>0,JSON.stringify(ins.r));
 const meter=p.locator('.ag07-clean-meter');assert.equal(await meter.isVisible(),true);
 const dims=[[667,320,59,21],[844,390,47,21],[1194,834,0,0],[1366,768,0,0]];
 async function size([width,height,lr,bottom]){
   await p.setViewportSize({width,height});await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:lr,right:lr,top:0,bottom}});
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 }
 for(const dim of dims){
   await size(dim);const geom=await p.evaluate(()=>{
     const r=document.querySelector('.ag07-damage').getBoundingClientRect();
     const overlap=x=>x.left<r.right-.5&&x.right>r.left+.5&&x.top<r.bottom-.5&&x.bottom>r.top+.5;
     return {r:[r.left,r.top,r.width,r.height],hits:[...document.querySelectorAll('#pads button,#view3d-drive button,#view3d-left-hud,.ag06-owned-cards,.ag06-timing,.ag06-rank,#view3d-dash')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden'&&overlap(n.getBoundingClientRect())).map(n=>n.id||n.className),
       text:document.querySelector('.ag07-clean-meter').textContent};});
   assert.deepEqual(geom.hits,[],JSON.stringify({dim,geom}));assert.match(geom.text,/복구 [0-9]+%/);await shot('driving-'+dim[0]);console.log('HUD',dim.slice(0,2),geom);
 }
 await run(4500,'receipt');
 for(const dim of dims.slice(0,2)){
   await size(dim);const toast=p.locator('.ag07-damage .ag07-damage-notice');
   assert.match(await toast.innerText(),/복구 · .+ → /);
   assert.ok(await toast.evaluate(n=>{const a=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect();
     return a.width>0&&a.height>0&&a.top>=p.top&&a.bottom<=p.bottom+.5&&a.left>=p.left&&a.right<=p.right+.5;
   }), 'compact receipt not clipped: '+dim);
 }
 const tone=await p.evaluate(()=>({count:__repairToneCount,audio:__agp3d.snapshot().ag07.audio}));
 if(tone.audio.playing){assert.equal(tone.count,1);console.log('native Web Audio, one repair envelope');}
 else console.log('repair tone not measured: race bus not playing',tone);
 await run(12000,true);const held=await snapshot();assert.equal(held.selection.offer.lap,3);
 assert.ok(held.r.history.some(x=>x.type==='auto'),'autonomous clean recovery committed');
 let offer=held.selection.emergencyRepair;assert.ok(offer.canUse);
 const button=overlay.locator('.card').first();await button.tap();
 assert.equal(await button.getAttribute('aria-pressed'),'true');const firstTick=held.tick;
 for(const dim of dims){
   await size(dim);const measured=await overlay.evaluate((el,[w,h,lr,bottom])=>{
     const sh=el.shadowRoot,boxes=[...sh.querySelectorAll('.card,.roll,#repair-offer,#detail,#confirm')].map(n=>{const r=n.getBoundingClientRect();return {ref:n.id||n.className,x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};});
     const bad=boxes.filter(a=>a.w<=0||a.h<43.9||a.x<lr-1||a.r>w-lr+1||a.y<-.5||a.b>h-bottom+1);
     const overlaps=[];for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){
       const a=boxes[i],b=boxes[j];if(a.x<b.r-.5&&a.r>b.x+.5&&a.y<b.b-.5&&a.b>b.y+.5)overlaps.push([a.ref,b.ref]);
     }
     return {bad,overlaps};
   },dim);
   assert.deepEqual(measured,{bad:[],overlaps:[]},JSON.stringify({dim,measured}));
   await shot('selection-'+dim[0]);await repair.tap();const caption=await overlay.locator('#dialog').innerText();assert.match(caption,/리롤 1회/);
   assert.ok(caption.includes(offer.before+' → '+offer.after),caption);
   assert.equal(await overlay.locator('#app').evaluate(x=>x.inert),true);
   const bounds=await overlay.locator('#repair-apply').boundingBox();assert.ok(bounds&&bounds.y+bounds.height<=dim[1]-dim[3]+1,JSON.stringify({dim,bounds}));
   await shot('confirmation-'+dim[0]);await overlay.locator('#repair-back').tap();await run(20);
   assert.equal((await snapshot()).tick,firstTick);assert.equal((await snapshot()).selection.remainingRerolls,held.selection.remainingRerolls);
   assert.equal(await button.getAttribute('aria-pressed'),'true');
   console.log('selection / cancel / freeze',dim.slice(0,2));
 }
 await repair.tap();await overlay.locator('#repair-apply').tap();
 const done=await snapshot();assert.equal(done.r.emergencyUses,1);assert.equal(done.tick,firstTick);
 assert.deepEqual(done.selection.offer.candidates,held.selection.offer.candidates);assert.equal(done.selection.remainingRerolls,held.selection.remainingRerolls-1);
 assert.equal(done.r.parts[offer.part],offer.after);assert.equal(await button.getAttribute('aria-pressed'),'true');
 await repair.tap();assert.equal(await overlay.locator('#repair-apply').isDisabled(),true);await p.keyboard.press('Escape');
 await confirm.tap();const prep=await snapshot();assert.equal(prep.countdown.remainingMs,2000);
 await run(100);assert.equal((await snapshot()).tick,firstTick);await run(30);assert.ok((await snapshot()).tick>firstTick);
 await p.locator('#view3d-pause').click();
 await p.locator('[data-ag06-action=restart]').click();
 await Promise.all([p.waitForEvent('domcontentloaded'),p.locator('[data-ag06-action=restart-confirm]').click()]);
 await overlay.locator('.card').first().waitFor();
 const fresh=await snapshot();
 assert.equal(fresh.selection.offer.lap,1);assert.equal(fresh.tick,0);
 assert.equal(fresh.selection.remainingRerolls,gridState.selection.remainingRerolls);
 assert.deepEqual(fresh.r.parts,gridState.r.parts);assert.equal(fresh.r.emergencyUses,0);
 assert.equal(fresh.r.meters,0);assert.deepEqual(fresh.r.history,[]);
 assert.deepEqual(errors,[]);console.log('lap 3 confirmed; one repair and one reroll, same three cards, full 2 s hold, actual restart resets all recovery state. Browser only.');
}finally{await browser.close();server.close();}
