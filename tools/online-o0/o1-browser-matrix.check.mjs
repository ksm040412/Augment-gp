// Real Chromium rendering and input over ordered loopback WebSocket with
// controlled application-frame delays. Not WAN, real TCP loss, or iOS FPS.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startO0Server} from './server.mjs';
import {startO1OrderRelay} from './o1-order-relay.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const rearMode=process.env.O1_MATRIX_REAR??'on';
assert.ok(['on','off'].includes(rearMode));
const rtts=(process.env.O1_MATRIX_RTT??'0,50,100,140,170,200,250').split(',').map(Number);
assert.ok(rtts.every(v=>Number.isFinite(v)&&v>=0&&v<=300));
const browsers=await Promise.all([0,1].map(()=>chromium.launch({executablePath:process.env.AGP_CHROMIUM,
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']})));
const rows=[];
const keyWait=async(page,get,arg,timeout=30000)=>page.waitForFunction(get,arg,{timeout});
const runConfig=ms=>({rtt:ms,jitter:ms>=140?12:0,stall:ms===250?200:0});
try{
 for(const ms of rtts){
  const condition=runConfig(ms),s=await startO0Server({seed:59});
  let relay,host,guest;
  try{
   relay=await startO1OrderRelay(s.url,condition);
   const url=relay.url+'/online-o1.html?lab=1&check=1&quality=fixed';
   host=await browsers[0].newPage({viewport:{width:900,height:520}});
   guest=await browsers[1].newPage({viewport:{width:900,height:520}});
   const errors=[];for(const p of [host,guest]){p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)});}
   await Promise.all([host.goto(url),guest.goto(url)]);
   await host.locator('#o1-create').click();
   const codeHandle=await keyWait(host,()=>/[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}/.exec(document.querySelector('#o1-room-code')?.textContent??'')?.[0].replace('-',''));
   await guest.locator('#o1-code').fill(await codeHandle.jsonValue());await codeHandle.dispose();
   await guest.locator('#o1-join').click();
   await Promise.all([host.locator('#o1-ready').click(),guest.locator('#o1-ready').click()]);
   await Promise.all([host,guest].map(p=>p.locator('#o1-select button[data-slot]').first().click()));
   await Promise.all([host,guest].map(p=>keyWait(p,()=>globalThis.__agpO1?.snapshot().authority?.go===true)));
   if(rearMode==='off')await Promise.all([host,guest].map(p=>p.locator('#o1-rear-toggle').click()));
   const timing=host.evaluate(()=>new Promise(resolve=>{
    const fpsAt=[],begin=performance.now();
    let keyAt=null,firstPose=null;
    window.addEventListener('keydown',e=>{if(e.code==='ArrowUp'&&keyAt===null)keyAt=performance.now();},{capture:true});
    const raf=t=>{
      const s=window.__agpO1.snapshot();
      if(keyAt!==null&&firstPose===null&&s.frame?.self?.speed>0.001)firstPose=performance.now()-keyAt;
      fpsAt.push(t);
      if(t-begin<4200){requestAnimationFrame(raf);return;}
      const gaps=fpsAt.slice(1).map((n,i)=>n-fpsAt[i]).sort((a,b)=>a-b);
      resolve({localFirstMovingFrameMs:firstPose,
        sampleMs:fpsAt.at(-1)-fpsAt[0],frames:fpsAt.length,
        rafHz:(fpsAt.length-1)*1000/(fpsAt.at(-1)-fpsAt[0]),rafGapP95Ms:gaps[Math.ceil(.95*gaps.length)-1]??null});
    };
    requestAnimationFrame(raf);
   }));
   // Allow the sampling hook to install before delivering the actual keyboard event.
   await host.waitForTimeout(200);
   const before=relay.bytes.serverToClient;
   await Promise.all([host.keyboard.down('ArrowUp'),guest.keyboard.down('ArrowUp')]);
   await host.waitForTimeout(350);
   await guest.keyboard.down('ArrowRight');
   await host.waitForTimeout(240);
   await guest.keyboard.up('ArrowRight');
   await host.waitForTimeout(2750);
   await Promise.all([host.keyboard.up('ArrowUp'),guest.keyboard.up('ArrowUp')]);
   await guest.keyboard.down('ArrowDown');
   await host.waitForTimeout(240);
   await guest.keyboard.up('ArrowDown');
   const render=await timing;
   const reports=await Promise.all([host,guest].map(p=>p.evaluate(()=>{
    const s=window.__agpO1.snapshot();
    const {samples,rtt,mean,p95,drops,inBytes,outBytes,telemetry}=s.network;
    return {carId:s.carId,tick:s.tick,metrics:s.metrics,
      view:{frames:s.view?.frames??null,tick:s.view?.tick??null},
      network:{samples,rtt,mean,p95,drops,inBytes,outBytes,telemetry:telemetry?{
        phase:telemetry.phase,total:telemetry.total,recent:telemetry.recent,traffic:telemetry.traffic}:null},phase:s.phase};
   })));
   assert.equal(errors.length,0,errors.join(' | '));
   assert.notEqual(reports[0].carId,reports[1].carId);
   assert.ok(reports.every(r=>r.tick>20));
   const row={requested:condition,rearMode,render,reports,payloadServerToClientsDuringDriveBytes:relay.bytes.serverToClient-before,payloadTotal:{...relay.bytes}};
   rows.push(row);console.error('O1 RTT',ms,JSON.stringify({render,reports}));
  }catch(error){
    console.error('matrix case',ms,await Promise.all([host,guest].map(p=>p?.locator('#o1-status').textContent({timeout:1000}).catch(()=>null))));
    throw error;
  }finally{await Promise.all([host?.close(),guest?.close()]);await relay?.close();await s.close();}
 }
 console.log(JSON.stringify({method:'ordered loopback WS delay/jitter/HOL; automated keyboard inputs; software Chromium',rows},null,2));
}finally{await Promise.all(browsers.map(b=>b.close()));}
