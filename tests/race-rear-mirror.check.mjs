// 2-3c-2: 실제 3D 레이스 브라우저 검사. 소프트웨어 Chromium은 실기기 Safari가 아니다.
import { installStage2TrackOnly, stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { startServer, BASE } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
// playwright 에 들어 있는 PNG 해석기를 쓴다. 따로 설치할 것이 없다
const { PNG } = createRequire(require.resolve('playwright'))('playwright-core/lib/utilsBundle');
const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}${BASE}`;
const chromiumPath = process.env.AGP_CHROMIUM;
const shots = process.env.SHOT;
if (shots) mkdirSync(shots,{recursive:true});
const browser = await chromium.launch(chromiumPath ? {executablePath:chromiumPath,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']} : {});
const GAME = '?view=3d&race=1&art=classic&dpr=1&seasonSeed=42';
const map = '#view3d-minimap', panel = '#view3d-rear-mirror', button = '#view3d-rear-toggle';
const screenshot = async (p,name) => { if(shots) await p.screenshot({path:join(shots,`Rear-${name}.png`)}); };
const snap = p => p.evaluate(()=>window.__agp3d.snapshot());
const nextFrames = p => p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
const overlaps = (a,b) => a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height;
const boxOf = (p,s) => p.locator(s).boundingBox();
const layoutErrors=[];
async function verifyBox(p) {
  const [m,r,b,l,d,s,inf,cam,back] = await Promise.all([map,panel,button,'#view3d-lights','#view3d-drive','#pads .cluster.left',
    '#view3d-info-toggle','#view3d-cam','#view3d-bar > a'].map(s=>boxOf(p,s)));
  assert.ok(m&&r&&b&&l);
  assert.equal(r.x,m.x);
  assert.equal(r.width,m.width);
  assert.ok(Math.abs(r.width/r.height-3)<0.015);
  assert.ok(r.y-(m.y+m.height)>4 && r.y-(m.y+m.height)<6);
  assert.ok(s.y-r.y-r.height>=8);
  if([l,d,s].some(q=>overlaps(q,r)||overlaps(q,m)))layoutErrors.push(JSON.stringify({viewport:p.viewportSize(),m,r,l,d,s})); // 나머지도 검사한 뒤 끝에서 실패시킨다
  assert.ok([l,inf,cam,back].every(q=>!overlaps(q,b)),JSON.stringify({b,l,inf,cam,back}));
  assert.ok(b.width>=44&&b.height>=44);
  assert.equal(await p.locator(panel).evaluate(n=>getComputedStyle(n).pointerEvents),'none');
  assert.equal(await p.locator(panel).evaluate(n=>{
    const r=n.getBoundingClientRect();
    return n.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  }),false);
  console.log('미러 폭·조향까지 여백',...[r.width,s.y-r.y-r.height].map(n=>Number(n.toFixed(2))));
}
async function verifyCountdownBar(p, { wideLabels = false, expanded = false } = {}) {
  const samples = await p.evaluate(({ wideLabels,expanded })=>{
    const bar=document.getElementById('view3d-bar'), info=document.getElementById('view3d-info-toggle');
    const lamp=document.getElementById('view3d-lights'), dots=[...lamp.querySelectorAll('.dot')];
    const start=info.textContent, arrow=expanded?'▾':'▸';
    const labels=wideLabels?[start,`FPS 측정 ${arrow}`,`9 FPS ${arrow}`,`99 FPS ${arrow}`,`120 FPS ${arrow}`]:[start];
    const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
    const center=b=>document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    try {
      return labels.map(label=>{
        info.textContent=label;
        const nodes=[...bar.children].filter(n=>!n.hidden&&n.getBoundingClientRect().width>0);
        const controls=nodes.map(n=>{const b=rect(n);return {id:n.id||'2D',b,hit:n.contains(center(b))};});
        return { label, bar:rect(bar), controls, lamp:rect(lamp),
          bulbs:dots.map(n=>{const b=rect(n);return {b,on:n.classList.contains('on'),hit:nodes.some(c=>c.contains(center(b)))};}),
          passive:getComputedStyle(lamp).pointerEvents==='none' };
      });
    } finally { info.textContent=start; }
  },{wideLabels,expanded});
  let clearance=Infinity;
  for(const {label,bar,controls,lamp,bulbs,passive} of samples){
    const caption=JSON.stringify({label,bar,controls,lamp,bulbs});
    const on=controls.some(c=>c.id==='view3d-rear-toggle');
    assert.equal(on,!expanded,caption);
    assert.equal(controls.length,expanded?3:4,caption);
    assert.ok(passive && lamp.width>0 && lamp.height>0,caption);
    for(const [i,{b,hit}] of controls.entries()){
      assert.ok(hit && b.width>=44 && b.height>=44,caption);
      assert.ok(!overlaps(b,lamp) && controls.slice(i+1).every(other=>!overlaps(b,other.b)),caption);
      if(b.y<lamp.y+lamp.height && lamp.y<b.y+b.height)
        clearance=Math.min(clearance,Math.max(lamp.x-(b.x+b.width),b.x-(lamp.x+lamp.width)));
    }
    assert.ok(lamp.x>=bar.x && lamp.x+lamp.width<=bar.x+bar.width,caption);
    assert.equal(bulbs.length,5,caption);
    for(const [i,{b,on,hit}] of bulbs.entries()){
      assert.ok(on && !hit && b.width>=10 && b.height>=10,caption);
      assert.ok(b.x>=lamp.x && b.y>=lamp.y && b.x+b.width<=lamp.x+lamp.width && b.y+b.height<=lamp.y+lamp.height,caption);
      assert.ok(bulbs.slice(i+1).every(other=>!overlaps(b,other.b)),caption);
    }
  }
  return Number.isFinite(clearance)?Number(clearance.toFixed(2)):null;
}
function colorInImage(image, color) {
  const dots=[];
  for(let x=0;x<image.width;x++) for(let y=0;y<image.height;y++){
    const i=(y*image.width+x)*4, p=image.data;
    if(color.every((n,c)=>Math.abs(p[i+c]-n)<20))dots.push([x,y]);
  }
  assert.ok(dots.length>=2,JSON.stringify({color,dots}));
  return dots.reduce((sum,[x])=>sum+x,0)/dots.length;
}
try{
 const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});
 const p=await context.newPage(), cdp=await context.newCDPSession(p);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
   // 스냅샷 재현용으로 충돌 없는 실제 경기 위치를 검사 요청에만 노출한다. 저장소의 앱 코드는 건드리지 않는다.
   const response=await route.fetch(),body=await response.text(),marker='    ({ lerpPose }';
   assert.ok(body.includes(marker));
   await route.fulfill({response,body:stage2TrackOnly(body).replace(marker,'    drive.playInputs([]); window.__rearFixture = () => drive;\n'+marker)});
 });
 await p.goto(origin+GAME);
 await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running'&&window.__agp3d.snapshot().frames>0);
 assert.equal(await p.locator(button).getAttribute('aria-pressed'),'false');
 assert.equal(await p.locator(panel).isVisible(),false);
 assert.equal((await snap(p)).rearMirror,null);
 await p.locator(button).tap();
 await p.waitForFunction(()=>window.__agp3d.snapshot().rearMirror?.ready);
 assert.equal(await p.locator(button).getAttribute('aria-pressed'),'true');
 // 실제 60Hz 출발 순서에서 5등이 모두 켜진 300틱까지 재생하고, 같은 순번에서 화면만 바꾼다.
 await p.evaluate(()=>{
   const d=window.__rearFixture();
   d.hide();d.show();d.frame(1000,true,true);
   d.playInputs(Array.from({length:300},()=>({steer:0,throttle:0,brake:0})));
   for(let t=1;t<=300;t++)d.frame(1000+t*1000/60+.001,true,true);
   d.playInputs([]);d.hide();d.show();
 });
 await p.waitForFunction(()=>document.querySelectorAll('#view3d-lights .dot.on').length===5);

 for(const [width,height,left,right,bottom] of [[480,280,44,44,12],[480,270,44,44,20],[520,280,44,44,12],[520,320,44,44,12],[568,280,44,0,12],[568,320,0,0,0],
   [600,600,44,0,0],[601,600,44,0,0],[760,400,44,0,12],[761,400,44,0,12],[844,390,44,0,12],[1024,768,0,0,0],[1194,834,24,0,20]]){
   await p.setViewportSize({width,height});
   await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left,right,bottom}});
   await nextFrames(p);
   console.log(`${width}×${height} / ${left},${right},${bottom}`);
   await verifyBox(p);
   console.log('HUD ↔ 출발등 최소 여유',await verifyCountdownBar(p));
 }

 // P3: 제보의 양쪽 59px 네 화면과 변곡점(519/520, 559/560, 599/600).
 const narrow=[479,480,519,520,521,559,560,568,569,599,600];
 for(const camera of ['tcam','cockpit']){
   if((await snap(p)).view!==camera) await p.locator('#view3d-view').tap();
   await p.waitForFunction(v=>window.__agp3d.snapshot().view===v,camera);
   for(const width of narrow){
     await p.setViewportSize({width,height:320});
     await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:16}});
     await nextFrames(p);
     assert.match(await p.locator('#view3d-cam').getAttribute('aria-label'),camera==='tcam'?/T-Cam/:/콕핏/);
     console.log(`P3 ${camera} ${width}×320 / 59,59: 최소 여유`,await verifyCountdownBar(p,{wideLabels:true}));
     if(width===520){
       await p.locator('#view3d-info-toggle').tap();
       await p.locator('#view3d-info-body').waitFor();
       await p.locator(button).waitFor({state:'hidden'});
       assert.equal(await p.locator(panel).isVisible(),false);
       console.log('P3 진단 열림: 최소 여유',await verifyCountdownBar(p,{wideLabels:true,expanded:true}));
       await p.locator('#view3d-info-toggle').tap();
       await p.locator(button).waitFor();
       assert.equal(await p.locator(button).getAttribute('aria-pressed'),'true');
     }
   }
 }
 await p.locator('#view3d-view').tap();
 await p.waitForFunction(()=>window.__agp3d.snapshot().view==='tcam');

 await p.setViewportSize({width:480,height:265});
 await nextFrames(p);
 assert.equal(await p.locator(panel).isVisible(),false);
 assert.equal(await p.locator(button).isVisible(),false);
 assert.ok(await p.locator(map).isVisible());
 await p.setViewportSize({width:844,height:390});
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:44,right:0,bottom:12}});
 await p.locator(panel).waitFor();
 const mid=async s=>{const a=await boxOf(p,s);return {x:a.x+a.width/2,y:a.y+a.height/2};};
 const dispatch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const gas={...await mid('[data-control="throttle"]'),id:1},toggle={...await mid(button),id:2};
 await dispatch('touchStart',[gas]);
 await dispatch('touchStart',[gas,toggle]);
 await dispatch('touchEnd',[toggle]);
 await p.waitForFunction(()=>document.getElementById('view3d-rear-toggle').getAttribute('aria-pressed')==='false');
 assert.equal(await p.locator(button).getAttribute('aria-pressed'),'false');
 assert.equal((await snap(p)).drive.input.throttle,1);
 await dispatch('touchEnd',[gas]);
 await p.locator(button).focus();
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>window.__agp3d.snapshot().rearMirror?.ready);
 assert.equal(await p.locator(button).getAttribute('aria-pressed'),'true');

 // 같은 실제 코스에 좌·우 서로 다른 팀 차를 놓아 영상의 색 픽셀로 반전 확인. 각 차는 실제 8대 경기에 속한다.
 await p.evaluate(async()=>{
   const {poseAt,project}=await import(new URL('./js/sim/track.js',location.href));
   const drive=window.__rearFixture(), race=drive.race,t=race.track;
   const q=poseAt(t,530), c=Math.cos(q.heading),s=Math.sin(q.heading);
   race.lights=null;
   for(const a of race.cars){
     const f=a.isPlayer?0:a.id==='car-1'||a.id==='car-4'?-15:28+a.slot*7;
     const l=a.id==='car-1'?-2.8:a.id==='car-4'?2.8:0;
     const point={x:q.x+f*c-l*s,y:q.y+f*s+l*c};const pr=project(t,point.x,point.y,q.index);
     Object.assign(a.session.car,{...point,heading:q.heading,vx:0,vy:0});
     Object.assign(a.session,pr,{anchorS:pr.s,anchorDist:pr.s,dist:pr.s,surface:'asphalt'});
   }
   drive.hide();drive.show();drive.frame(1000,true,true);
   drive.playInputs([{steer:0,throttle:0,brake:0}]);drive.frame(1017,true,true);
   drive.playInputs([]);drive.hide();drive.show();
 });
 await p.waitForFunction(()=>{const s=window.__agp3d.snapshot();return s.rearMirror?.ready&&Math.abs(s.rearMirror.lastPose.x-s.drive.cur.x)<2.1;});
 async function mirroredColors() {
   const image=PNG.sync.read(await p.locator(panel).screenshot());
   const red=colorInImage(image,[224,64,58]),blue=colorInImage(image,[58,111,224]);
   assert.ok(red<image.width*.49&&blue>image.width*.51&&blue-red>=7,JSON.stringify({red,blue,w:image.width}));
   console.log('실제 영상 속 차체 색 중심',Math.round(red),Math.round(blue));
 }
 await mirroredColors();await screenshot(p,'TCam');
 await p.locator('#view3d-view').tap();
 await p.waitForFunction(()=>window.__agp3d.snapshot().view==='cockpit');
 await mirroredColors();await screenshot(p,'Cockpit');

 await p.evaluate(()=>window.__agp3d.playInputs(null));
 const recoveries=(await snap(p)).drive.recoveries;
 await p.locator('#view3d-recover').tap();
 await p.waitForFunction(n=>window.__agp3d.snapshot().drive.recoveries>n,recoveries);
 assert.ok((await snap(p)).rearMirror.ready);
 await p.evaluate(()=>window.__agp3d.playInputs([]));
 await p.setViewportSize({width:390,height:844});
 await p.locator(panel).waitFor({state:'hidden'});
 assert.equal(await p.locator(button).isVisible(),false);
 await p.setViewportSize({width:844,height:390});
 await p.locator(panel).waitFor();
 assert.ok((await snap(p)).drive.paused);
 await p.locator('#view3d-info-toggle').tap();
 await p.locator(panel).waitFor({state:'hidden'});
 await p.locator('#view3d-info-toggle').tap();
 await p.locator(panel).waitFor();

 const old=await snap(p);
 const lostPossible=await p.evaluate(()=>{
   const gl=document.getElementById('view3d-canvas').getContext('webgl2');
   window.__rearLose=gl.getExtension('WEBGL_lose_context');
   if(!window.__rearLose)return false;
   window.__rearLose.loseContext();return true;
 });
 assert.ok(lostPossible,'Chromium 컨텍스트 강제 손실 사용 가능');
 await p.waitForFunction(()=>window.__agp3d.snapshot().status==='lost');
 const lost=await snap(p);
 assert.equal(lost.drive.tick,old.drive.tick);
 assert.equal(await p.locator(panel).isVisible(),false);
 assert.equal(await p.locator(button).isVisible(),false);
 await p.evaluate(()=>window.__rearLose.restoreContext());
 await p.waitForFunction(()=>window.__agp3d.snapshot().restored===1,null,{timeout:15000});
 await p.locator('#view3d-msg button').filter({hasText:'다시 그리기'}).click();
 await p.waitForFunction(n=>window.__agp3d.snapshot().rearMirror?.frames>n,old.rearMirror.frames);
 assert.equal((await snap(p)).drive.tick,lost.drive.tick);
 assert.ok((await snap(p)).drive.paused);
 assert.equal(await p.locator(button).getAttribute('aria-pressed'),'true');
 await p.locator('#view3d-pause').tap();
 await p.evaluate(async()=>{
   const {poseAt,project}=await import(new URL('./js/sim/track.js',location.href));
   const drive=window.__rearFixture(),r=drive.race,t=r.track,cp=t.checkpoints.length-1;
   r.lights=null;
   for (const c of r.cars) {
     const d=c.isPlayer?2:42+c.slot*7,q=poseAt(t,t.length-d),lat=c.isPlayer?1.2:c.slot%2?-2.6:2.6;
     const x=q.x-Math.sin(q.heading)*lat,y=q.y+Math.cos(q.heading)*lat,o=c.session,at=project(t,x,y,q.index);
     Object.assign(o.car,{x,y,heading:q.heading,vx:Math.cos(q.heading)*28,vy:Math.sin(q.heading)*28});
     Object.assign(o,{...at,dist:9*t.length+at.s,lap:9,lastCp:cp,nextCp:0,started:true,anchorS:t.checkpoints[cp],anchorDist:9*t.length+t.checkpoints[cp],
       lapStart:-40,bestLap:38.4,lapTimes:Array(9).fill(39.5),surface:'asphalt'});
   }
   drive.playInputs(null);
 });
 await p.locator('#race-results[open]').waitFor({timeout:40000});
 assert.equal(await p.locator(panel).isVisible(),false);
 assert.equal(await p.locator(button).isVisible(),false);
 const points=await p.locator('#race-results tbody td:last-child').allTextContents();
 assert.deepEqual(points.map(Number),[10,8,6,5,4,3,2,1]);
 assert.deepEqual(errors,[]);
 console.log('실제 미러: 멀티터치/키보드·양쪽 카메라의 반전 영상·복구·회전·진단·컨텍스트·결승 통과');
 await context.close();

 const plain = await browser.newContext({viewport:{width:844,height:390}});
 const noMirror = await plain.newPage();
 for (const query of ['?race=1', '?solo=1','?view=3d&drive=1','?view=3d']){
   await noMirror.goto(origin+query);
   await noMirror.waitForFunction(q=>q.includes('view=3d') ? window.__agp3d?.snapshot().status==='running' : !!window.__agp?.snapshot().drive,query);
   assert.equal(await noMirror.locator(button).count(),0);
   assert.equal(await noMirror.locator(panel).count(),0);
 }
 await installStage2TrackOnly(noMirror); // 출발 전 카드 선택 동안에는 버튼이 숨는다
 await noMirror.goto(origin+GAME+'&rear=15');
 await noMirror.locator(button).click();
 await noMirror.waitForFunction(()=>window.__agp3d.snapshot().rearMirror?.ready);
 assert.equal((await snap(noMirror)).rearMirror.fps,15);
 await plain.close();
 console.log('2D, 3D 단독/확인에는 없음 · 15장/초 저부하 선택 통과');
 assert.deepEqual(layoutErrors,[],'지도·미러가 버튼·신호와 겹치지 않는다');
} finally {
 await browser.close();
 server.close();
}
