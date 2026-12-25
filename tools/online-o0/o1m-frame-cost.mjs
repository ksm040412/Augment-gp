// 같은 브라우저·같은 화면 크기에서 싱글 8대 경기와 온라인 8대 경기의 한 장 비용을 견준다(하버 링, 콕핏, 후방 거울 켬, 가속만 누름).
// 소프트웨어 렌더링이라 ms와 FPS는 실기기 성능이 아니다. 두 화면의 차이와 그리기 수만 본다.
//   node tools/online-o0/o1m-frame-cost.mjs [가로] [세로] [배율] [터치 1/0]
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
import {startServer,BASE} from '../serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [width=844,height=390,ratio=2,touch=1]=process.argv.slice(2).map(Number),seconds=20;
const online=await startO0Server({seed:73}),site=await startServer(0),base='http://127.0.0.1:'+site.address().port+BASE,until=async(f,what,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
// 화면 갱신(rAF) 하나마다 JS가 쓴 시간과 WebGL 그리기 호출·삼각형을 센다. 두 화면에 똑같이 끼운다.
function meter(){
  const rows=[],now=()=>performance.now();let calls=0,tris=0,cost=0,open=false;
  const gl=WebGL2RenderingContext.prototype,count=(mode,n,k=1)=>{calls++;if(mode===4)tris+=n/3*k;};
  for(const [name,f] of Object.entries({drawArrays:a=>count(a[0],a[2]),drawElements:a=>count(a[0],a[1]),drawArraysInstanced:a=>count(a[0],a[2],a[3]),drawElementsInstanced:a=>count(a[0],a[1],a[4])})){
    const real=gl[name];gl[name]=function(...a){f(a);return real.apply(this,a);};}
  const raf=requestAnimationFrame.bind(window);let stamp=0;
  window.requestAnimationFrame=cb=>raf(t=>{
    if(t!==stamp){if(open&&calls)rows.push({t:stamp,cost,calls,tris});stamp=t;cost=calls=tris=0;open=true;}
    const a=now();try{cb(t);}finally{cost+=now()-a;}
  });
  window.__meter={take(from){return rows.filter(r=>r.t>=from);},now};
}
const mid=a=>[...a].sort((x,y)=>x-y)[a.length>>1],p95=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1],r1=n=>Math.round(n*10)/10;
const sum=rows=>({frames:rows.length,jsMedianMs:r1(mid(rows.map(r=>r.cost))),jsP95Ms:r1(p95(rows.map(r=>r.cost))),intervalMedianMs:r1(mid(rows.slice(1).map((r,i)=>r.t-rows[i].t))),
  callsMedian:mid(rows.map(r=>r.calls)),callsMax:Math.max(...rows.map(r=>r.calls)),trianglesMedian:Math.round(mid(rows.map(r=>r.tris))),trianglesMax:Math.round(Math.max(...rows.map(r=>r.tris)))});
async function page(url){
  const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const c=await b.newContext({viewport:{width,height},deviceScaleFactor:ratio,hasTouch:!!touch,isMobile:!!touch,serviceWorkers:'block'}),p=await c.newPage();p.setDefaultTimeout(90000);
  await p.addInitScript(meter);await p.goto(url);return {b,p,buffer:s=>p.locator(s).evaluate(e=>e.width+'×'+e.height)};
}
async function sample(p){await p.keyboard.down('ArrowUp');const from=await p.evaluate(()=>__meter.now());await sleep(seconds*1000);return sum(await p.evaluate(f=>__meter.take(f),from));}
let peer;
try{
  const s=await page(base+'?view=3d&race=1&art=ag07&track=harbor-ring&cam=cockpit');
  const ui=s.p.locator('#race-augment-overlay');await ui.locator('.card').first().click();await ui.locator('#confirm').click();
  await s.p.waitForFunction(()=>{const v=window.__agp3d?.snapshot();return v?.status==='running'&&v.drive?.race&&v.drive.locked===false;},null,{timeout:60000});
  const single={buffer:await s.buffer('#view3d-canvas'),...await sample(s.p)};await s.b.close();
  const o=await page(online.url.replace('ws:','http:')+'/online-o1.html?check=1&quality=fixed');
  await o.p.locator('#o1-create-grid').click();const room=await until(()=>[...online.rooms.values()][0],'방');
  peer=await connectProbe(online.url);peer.send({type:'join',mode:'o1',code:room.code});await peer.wait(m=>m.type==='welcome');
  await until(async()=>!await o.p.locator('#o1-ready').isDisabled(),'준비');peer.send({type:'loaded',rev:room.rev});peer.send({type:'ready',rev:room.rev});await o.p.locator('#o1-ready').click();
  await until(()=>room.phase==='PICK','선택');room.deadline=1;await until(()=>room.phase==='RACING'&&room.snapshot().go,'온라인 출발');
  const net={buffer:await o.buffer('#o1-canvas'),...await sample(o.p)};await o.b.close();
  console.log('소프트웨어 렌더링. 실기기 성능이 아니다. '+width+'×'+height+' 배율 '+ratio);
  console.log(JSON.stringify({single}));console.log(JSON.stringify({online:net}));
}finally{await peer?.close();await online.close();site.close();}
