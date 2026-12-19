// Focused actual WebGL routes and native touches in independent browser tabs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({...(process.env.AGP_CHROMIUM&&{executablePath:process.env.AGP_CHROMIUM}),
 args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const scenarios=[
 ['Harbor expansion','','harbor-ring',true,false],
 ['Harbor twenty comparison','&catalog=20','harbor-ring',false,false],
 ['Harbor sporting trial','&catalog=30&stewards=trial','harbor-ring',true,false],
 ['Aero expansion','&track=aero-field','aero-field',true,false],
 ['Aero stewards excluded','&track=aero-field&stewards=trial','aero-field',true,false],
 ['Aero practice','&track=aero-field&catalog=20','aero-field',false,true],
 ['Harbor rollback','&catalog=30&stage4=0&cam=tcam&rear=0&sound=0','harbor-ring',false,false],
];
const selected=process.argv.slice(2);
assert.ok(selected.every(name=>scenarios.some(([label])=>label===name)));
try{
 for(const [label,query,id,expanded,practice] of scenarios.filter(([label])=>!selected.length||selected.includes(label))){
   const context=await browser.newContext({viewport:{width:667,height:320},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
   const page=await context.newPage(),c=await context.newCDPSession(page);
   await c.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
   const errors=[],external=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url());});
   try{
     await page.goto(base+'?view=3d&race=1&dpr=1&seasonSeed=9&launchSeed=59'+query,{waitUntil:'commit',timeout:70000});
     await page.waitForFunction(()=>{const a=window.__agp3d?.snapshot();return a?.status==='failed'||(a?.status==='running'&&a.firstFrameMs!==null)},null,{timeout:70000});
     const snap=()=>page.evaluate(()=>__agp3d.snapshot());
     const s=await snap();
     assert.equal(s.status,'running',JSON.stringify({label,state:s.status,reason:s.reason,errors}));
     assert.equal(s.art,'ag07');
     assert.equal(s.ag07.course,id);
     assert.equal(s.ag07.practice,practice);
     assert.equal(s.ag07.catalogSize,expanded?(id==='harbor-ring'?30:29):undefined);
     assert.equal(s.ag07.stage4,practice||label==='Harbor rollback'?undefined:true);
     const deck=expanded?(id==='harbor-ring'?30:29):label==='Harbor twenty comparison'?20:17;
     assert.equal(await page.locator('.ag07-race-type').textContent(),practice?'연습 · 증강 없음':'증강 '+deck+'종');
     assert.equal(s.ag07.sportingTrial===true,label==='Harbor sporting trial');
     assert.equal(s.view,label==='Harbor rollback'?'tcam':'cockpit');
     if(practice){
       assert.equal(s.raceSelection,null);assert.equal(s.opponentAugments,null);
     }else{
       const first=s.raceSelection.offer;
       assert.equal(first.candidates.length,3);
       assert.equal(s.opponentAugments.receipts.length,7);
       if(id!=='harbor-ring'){
         assert.ok(!first.candidates.includes('L05'));
         assert.ok(s.opponentAugments.receipts.every(x=>x.cardId!=='L05'));
       }
       assert.deepEqual(s.raceSelection.tierOrder,s.opponentAugments.tierOrder);
       const ui=page.locator('#race-augment-overlay');
       if(expanded){
         assert.equal(await ui.locator('#track').textContent(),s.track.name+' · 증강 '+deck+'종');
         const b=ui.locator('.roll:not([disabled])').first();
         await b.tap();
         const after=(await snap()).raceSelection.offer;
         assert.equal(after.candidates.filter((x,i)=>x!==first.candidates[i]).length,1);
         assert.equal(after.candidates.length,3);
       }
       await ui.locator('.card:not([data-card-id=L03])').first().tap();
       await ui.locator('#confirm').tap();
       await page.waitForFunction(()=>__agp3d.snapshot().raceSelection.owned.length===1);
       const final=await snap();
       assert.equal(final.ag06.owned.length,1);
       assert.equal(final.ag06.owned[0].id,final.raceSelection.owned[0]);
     }
     assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
     console.log(JSON.stringify({label,camera:s.view,catalog:s.ag07.catalogSize??(s.ag07.stage4?20:practice?0:17),practice}));
   }finally{await context.close();}
 }
}finally{await browser.close();server.close();}
