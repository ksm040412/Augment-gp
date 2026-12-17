import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer as launchCandidate, BASE } from './serve.mjs';
// Run against a separate checkout at the exact baseline; no browser hooks are shipped.
const baseDir=process.env.AGP_MIRROR_BASE;
assert.ok(baseDir,'AGP_MIRROR_BASE must point to a baseline Augment GP checkout');
const { startServer: launchBase }=await import(pathToFileURL(resolve(baseDir,'tools/serve.mjs')).href);
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,candidate]=await Promise.all([launchBase(0),launchCandidate(0)]);
const custom=process.env.AGP_CHROMIUM;
const b=await chromium.launch(custom?{executablePath:custom,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:{});
const spec=process.env.MIRROR_BENCH??'844x390@1';
const [w,h,dpr]=spec.split(/[x@]/).map(Number);
const count=Number(process.env.MIRROR_FRAMES??60);
const settle=14;
const config=[['base',base,0],['off',candidate,0],['20',candidate,20],['15',candidate,15]];
const samples={};
const idx=(a,q)=>a[Math.min(a.length-1,Math.floor(q*a.length))];
try{
 const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:dpr});
 await p.route('**/js/ui/view3d.js',async route=>{
   const response=await route.fetch();const text=await response.text();
   const init='    ({ lerpPose }',frame='    if (minimap) minimap.update';
   assert.ok(text.includes(init)&&text.includes(frame));
   const body=text.replace(init,'    drive.playInputs([]); window.__mirrorBenchDrive = () => drive;\n'+init)
         .replace(frame,'    window.__mirrorBenchFrame?.(now, scene, drive);\n'+frame);
   await route.fulfill({response,body});
 });
 for(const stage of ['grid','moving']){
  samples[stage]={};
  // OFF at both ends shows run-to-run variance; predeclare direction instead of choosing faster passes.
  for(const [key,s,rate] of (stage==='grid'?config:[config[1],config[3],config[2],config[0]])){
   await p.goto(`http://127.0.0.1:${s.address().port}${BASE}?view=3d&race=1&round=1&diff=normal&dpr=${dpr}&seasonSeed=1&rear=${rate===15?15:20}`);
   await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running');
   if(rate) await p.locator('#view3d-rear-toggle').click();
   const result=await p.evaluate(async({count,settle,stage,rate})=>{
     const sim=window.__mirrorBenchDrive();
     if(stage==='moving'){
       const {DEFAULT_CAR}=await import(new URL('./js/sim/params.js',location.href));
       const {createTestDriver}=await import(new URL('./tests/helpers/driver.mjs',location.href));
       const decide=createTestDriver(sim.race.track,DEFAULT_CAR);
       sim.hide();sim.show();sim.frame(1000,true,true);
       for(let i=1;i<=2400;i++){sim.playInputs([decide(sim.session)]);sim.frame(1000+i*1000/60+.001,true,true);}
       sim.playInputs([]);sim.hide();sim.show();
       if(sim.race.tick!==2400)throw Error('unmatched prep tick: '+sim.race.tick);
     }
     await new Promise(resolve=>{
       let n=0;window.__mirrorBenchFrame=()=>{if(++n===settle){window.__mirrorBenchFrame=null;resolve();}};
     });
     window.__agp3d.setFrameStep(1000/60);
     if(stage==='moving'){
        sim.hide();sim.show();
        sim.playInputs(Array.from({length:count+2},()=>({steer:0,throttle:1,brake:0})));
     }
     return await new Promise(resolve=>{
       const samples=[];
       window.__mirrorBenchFrame=(now,scene,drive)=>{
         const g=scene.stats(),m=g.rearMirror;
         samples.push({now,tick:drive.race.tick,calls:g.calls,tris:g.triangles,extraCalls:m?.extraCalls??0,
           extraTris:m?.extraTriangles??0,feed:m?.frames??0,feedAt:m?.lastAt??null,feedCalls:m?.lastCalls??0,
           feedTris:m?.lastTriangles??0,view:g.view,x:drive.session.car.x,y:drive.session.car.y,
           rivals:drive.race.cars.slice(0,7).map(r=>[r.session.car.x,r.session.car.y])});
         if(samples.length===count){
           sim.playInputs([]);window.__mirrorBenchFrame=null;resolve(samples);
         }
       };
     });
   },{count,settle,stage,rate});
   const a=result.map(x=>x.now),ms=a.slice(1).map((n,i)=>n-a[i]).sort((x,y)=>x-y),duration=(a.at(-1)-a[0])/1000;
   const mean=key=>result.reduce((s,n)=>s+n[key],0)/result.length;
   const stats={fps:(a.length-1)/duration,median:idx(ms,.5),p95:idx(ms,.95),max:ms.at(-1),feedFPS:(result.at(-1).feed-result[0].feed)/duration,
     calls:mean('calls'),tris:mean('tris'),extraCalls:mean('extraCalls'),extraTris:mean('extraTris'),feedRange:result.reduce((r,k)=>[Math.min(r[0],k.feedCalls),Math.max(r[1],k.feedCalls)], [Infinity,0]),
     feedTris:result[0].feedTris,lastFeedTris:result.at(-1).feedTris,firstTick:result[0].tick,lastTick:result.at(-1).tick};
   console.log(JSON.stringify({spec,count,stage,key,stats}));
   samples[stage][key]={stats,result};
   if(process.env.MIRROR_RESULTS)writeFileSync(process.env.MIRROR_RESULTS,JSON.stringify(samples));
   const old=samples[stage].base?.result??samples[stage].off?.result;
   if(old&&old!==result){
     const shape=q=>q.map(({tick,x,y,rivals,calls,tris})=>[tick,x,y,rivals,calls,tris]);
     assert.deepEqual(shape(result),shape(old),`${stage} ${key} physics/draws differ`);
   }
  }
 }
}finally{await b.close();base.close();candidate.close();}
