// Supplement the identical-pose canvas pairs with a normal, uninterrupted race;
// no intercepted resources, time override, fixed-pose hook or camera edits.
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {ROOT} from '../tools/app-files.mjs';
import {openSite,browserArgs} from './helpers/app-site.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const dir=join(resolve(process.env.AGP_BG_OUT||'/tmp/ag07-background-phase1'),'live');
await mkdir(dir,{recursive:true});
const site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
try{
 const page=await browser.newPage({viewport:{width:640,height:360},hasTouch:true,deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(60000);
 await page.goto(site.url+'?view=3d&race=1&art=ag07&track=aero-field&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!=null);
 const panel=page.locator('#race-augment-overlay');
 if(await panel.isVisible()){await panel.locator('.card').first().tap();await panel.locator('#confirm').tap();}
 await page.waitForFunction(()=>{const s=window.__agp3d.snapshot();return s.drive.race.lightsShown&&s.drive.race.lightsLit>0;});
 const snapshot=()=>page.evaluate(()=>{const s=__agp3d.snapshot();return {course:s.ag07.course,physicsTick:s.drive.race.tick,speed:s.drive.speed,lamp:s.drive.race.lights,lit:s.drive.race.lightsLit,cars:s.drive.race.cars.length,car:s.camera};});
 const grid=await snapshot();await page.screenshot({path:join(dir,'aero-real-grid.png')});
 await page.waitForFunction(()=>window.__agp3d.snapshot().drive.race.lights.phase==='go');
 await page.keyboard.down('ArrowUp');
 try {
   await page.waitForFunction(()=>window.__agp3d.snapshot().drive.speed>6);
   const underway=await snapshot();assert.equal(underway.cars,8);assert.ok(underway.physicsTick>grid.physicsTick);
   await page.screenshot({path:join(dir,'aero-real-acceleration.png')});
   assert.deepEqual(errors,[]);
   const record={input:'native ArrowUp held after lights out',clock:'real requestAnimationFrame; no simulation override',grid,underway};
   await writeFile(join(dir,'run.json'),JSON.stringify(record,null,2)+'\n');console.log('PASS',record);
 }finally{await page.keyboard.up('ArrowUp');}
}finally{await browser.close();site.close();}
