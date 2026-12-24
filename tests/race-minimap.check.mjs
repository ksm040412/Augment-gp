// 실제 3D 경기 진입용 집중 검사. 렌더 기준은 기존 위치 보간, 아이폰 안전 영역은 Chromium으로 흉내만 낸다.
import { installStage2TrackOnly,stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { buildMinimapGeometry } from '../js/ui/race-minimap.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(0);
const url = `http://127.0.0.1:${server.address().port}${BASE}`;
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const geometry = buildMinimapGeometry(track);
const custom = process.env.AGP_CHROMIUM;
const shots = process.env.SHOT;
if (shots) mkdirSync(shots,{recursive:true});
const browser = await chromium.launch(custom ? { executablePath: custom, args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] } : {});
const MAP='#view3d-minimap', actual='?view=3d&race=1&art=classic&dpr=1&seasonSeed=42';
const closeEnough = (a,b,d=0.01)=>Math.abs(a-b)<=d;
const deg = h => Math.round(h*18000/Math.PI)/100;
async function ready(p) {
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running' &&
    document.querySelectorAll('#view3d-minimap [data-car-id][transform]').length===8,null,{timeout:50000});
}
async function getFrame(p) {
  return p.evaluate(()=> {
    const s=window.__agp3d.snapshot();
    const glyphs=[...document.querySelectorAll('#view3d-minimap [data-car-id]')];
    const markers=glyphs.map(n=>({
      id:n.dataset.carId,
      transform:n.getAttribute('transform'),
      done:n.hasAttribute('data-finished'),
      center:n.transform.baseVal.getItem(0).matrix,
    })).map(n=>({...n,x:n.center.e,y:n.center.f}));
    const path=document.querySelector('#view3d-minimap .race-minimap__track').getAttribute('d');
    const finish=document.querySelector('#view3d-minimap [data-start-finish]').getAttribute('transform');
    return {s,markers,path,finish};
  });
}
function verify(frame,live=null) {
  const {s,markers,path,finish}=frame;
  const poses=live ?? [{id:'car-0',...s.car.pose},...s.rivals.list.map(r=>({id:r.id,...r.pose}))];
  assert.equal(path,geometry.path);
  assert.equal(finish,`translate(${geometry.finish.x} ${geometry.finish.y}) rotate(${geometry.finish.degrees})`);
  assert.equal(markers.length,8);
  assert.equal(markers.at(-1).id,'car-0');
  for (const m of markers) {
    const q=poses.find(p=>p.id===m.id);
    assert.ok(q,m.id);
    assert.ok(closeEnough(m.x,geometry.x(q.x)) && closeEnough(m.y,geometry.y(q.y)),
      `${m.id} 지도 중심 ${m.x},${m.y}와 실제 ${geometry.x(q.x)},${geometry.y(q.y)}`);
    if (m.id==='car-0') assert.ok(m.transform.endsWith(`rotate(${deg(q.heading)})`),m.transform);
  }
}
const layoutErrors=[];
async function checkBox(p) {
  const painted = await p.locator(MAP).evaluate(n=>[...n.querySelectorAll('.race-minimap__rival')].map(group=>{
    const dot=group.querySelector('circle');
    const style=getComputedStyle(dot);
    const diameter=2*dot.r.baseVal.value+parseFloat(style.strokeWidth);
    return {diameter, screenWidth:diameter*dot.getScreenCTM().a, label:group.querySelector('title')?.textContent,
      paintedText:!!group.querySelector('text'), fill:style.fill};
  }));
  assert.equal(painted.length,7);
  assert.equal(new Set(painted.map(q=>q.fill)).size,7);
  assert.ok(painted.every(q=>closeEnough(q.diameter,5.8) && q.screenWidth>=2.9 && q.label && !q.paintedText),JSON.stringify(painted));
  const map=await p.locator(MAP).boundingBox();
  assert.ok(map && map.width>=80,map && JSON.stringify(map));
  const boxes=await Promise.all(['#view3d-lights','#view3d-drive','#pads .cluster.left'].map(sel=>p.locator(sel).boundingBox()));
  for (const box of boxes.filter(Boolean)) {
    const overlap=map.x+map.width>box.x && box.x+box.width>map.x && map.y+map.height>box.y && box.y+box.height>map.y;
    if(overlap)layoutErrors.push(JSON.stringify({viewport:p.viewportSize(),map,box})); // 나머지도 검사한 뒤 끝에서 실패시킨다
  }
  assert.ok(boxes[2].y - map.y - map.height >= 20,JSON.stringify({map,steer:boxes[2]}));
  const flag=await p.locator(MAP+' .race-minimap__finish-tag rect').boundingBox();
  assert.ok(flag && flag.x>=map.x && flag.x+flag.width<=map.x+map.width &&
    flag.y>=map.y && flag.y+flag.height<=map.y+map.height);
  assert.equal(await p.locator(MAP).evaluate(n=>getComputedStyle(n).pointerEvents),'none');
  assert.ok(await p.locator(MAP).evaluate(n=>{
    const r=n.getBoundingClientRect();
    return !n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  return [map.width, map.height, boxes[2].y-map.y-map.height].map(x=>+x.toFixed(1));
}

try {
  const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const p=await context.newPage(), cdp=await context.newCDPSession(p);
  await installStage2TrackOnly(p);
  const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(url+actual);
  await ready(p);
  const first=await getFrame(p);verify(first);
  await p.evaluate(()=>window.__agp3d.setFrameStep(1));
  if (shots) await p.screenshot({path:join(shots,'Harbor-Minimap-TCam.png')});
  // 출발 전 신호의 실제 위치와 겹치지 않는지 확인. 화면 안에서도 뒤 카메라 예정 자리에는 손대지 않는다.
  const sizes=[[480,280,44,44,12],[568,280,44,0,12],[568,320,0,0,0],[600,600,44,0,0],[601,600,44,0,0],[760,400,44,0,12],[761,400,44,0,12],[844,390,44,0,12],[1024,768,0,0,0],[1194,834,24,0,20]];
  for (const [width,height,left,right,bottom] of sizes) {
    await p.setViewportSize({width,height});
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left,right,bottom}});
    assert.ok(await p.locator('#view3d-lights').isVisible(),'레이스 실제 출발등이 켜진 구간에서 검사');
    console.log(`레이아웃 ${width}×${height} / 안전 여백 ${left},${right},${bottom} / 패널 폭·높이·조향 여유`, await checkBox(p));
  }
  await p.setViewportSize({width:844,height:390});
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:44,right:0,bottom:12}});
  await p.locator('#view3d-info-toggle').tap();
  assert.equal(await p.locator(MAP).isVisible(),false);
  await p.locator('#view3d-info-toggle').tap();
  await p.locator(MAP).waitFor();
  await p.setViewportSize({width:390,height:844});
  await p.locator(MAP).waitFor({state:'hidden'});
  await p.waitForFunction(()=>window.__agp3d.snapshot().drive.portrait);
  const tick=await p.evaluate(()=>window.__agp3d.snapshot().drive.tick);
  assert.equal(await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(window.__agp3d.snapshot().drive.tick)))),tick);
  await p.setViewportSize({width:844,height:390});
  await p.locator(MAP).waitFor();
  await p.waitForFunction(()=>!window.__agp3d.snapshot().drive.portrait);
  if (await p.evaluate(()=>window.__agp3d.snapshot().drive.paused)) await p.locator('#view3d-pause').tap();

  await p.evaluate(()=>{
    window.__agp3d.setFrameStep(1000/15);
    window.__agp3d.playInputs(Array.from({length:850},(_,i)=>({throttle:1,brake:0,steer:i>550 ? 0.14 : 0})));
  });
  await p.waitForFunction(()=>window.__agp3d.snapshot().drive.tick>530);
  const moved=await getFrame(p);verify(moved);
  if (shots) await p.screenshot({path:join(shots,'Harbor-Minimap-Running.png')});
  assert.notEqual(moved.markers.at(-1).transform,first.markers.at(-1).transform);
  await p.locator('#view3d-view').tap();
  await p.waitForFunction(()=>window.__agp3d.snapshot().view==='cockpit');
  verify(await getFrame(p));
  if (shots) await p.screenshot({path:join(shots,'Harbor-Minimap-Cockpit.png')});

  await p.evaluate(()=>window.__agp3d.playInputs(null));
  const oldRec=await p.evaluate(()=>window.__agp3d.snapshot().drive.recoveries);
  await p.locator('#view3d-recover').tap();
  await p.waitForFunction(n=>window.__agp3d.snapshot().drive.recoveries>n,oldRec);
  verify(await getFrame(p));
  assert.deepEqual(errors,[]);
  console.log('실제 출발·움직임·8대·방향·T-Cam/콕핏·가로/세로·복구·비가로채기 통과');
  await context.close();

  const finishCtx=await browser.newContext({viewport:{width:844,height:390}});
  const f=await finishCtx.newPage();
  await f.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch();
    let body=await response.text();
    assert.equal(body.split('  let drive = null,').length,2);
    body=stage2TrackOnly(body).replace('  let drive = null,','  window.__mapFixture = () => drive?.race; let drive = null,');
    await route.fulfill({response,body});
  });
  await f.goto(url+actual);
  await ready(f);
  await f.evaluate(async()=>{
    const {poseAt,project}=await import(new URL('./js/sim/track.js',location.href));
    const r=window.__mapFixture(),t=r.track,cp=t.checkpoints.length-1;
    r.lights=null;
    for (const c of r.cars) {
      const d=c.isPlayer?2:42+c.slot*7, q=poseAt(t,t.length-d), lat=c.isPlayer?1.2:c.slot%2?-2.6:2.6;
      const x=q.x-Math.sin(q.heading)*lat, y=q.y+Math.cos(q.heading)*lat;
      const s=c.session, at=project(t,x,y,q.index);
      Object.assign(s.car,{x,y,heading:q.heading,vx:Math.cos(q.heading)*28,vy:Math.sin(q.heading)*28});
      Object.assign(s,{...at,dist:9*t.length+at.s,lap:9,lastCp:cp,nextCp:0,started:true,anchorS:t.checkpoints[cp],anchorDist:9*t.length+t.checkpoints[cp],
        lapStart:-40,bestLap:38.4,lapTimes:Array(9).fill(39.5),surface:'asphalt'});
    }
  });
  await f.locator('#race-results[open]').waitFor({timeout:40000});
  const final=await f.evaluate(()=>window.__mapFixture().cars.map(c=>({id:c.id,finished:c.finished,x:c.session.car.x,y:c.session.car.y,heading:c.session.car.heading})));
  assert.equal(final.filter(c=>c.finished).length,8);
  const last=await getFrame(f);
  verify(last,final);
  assert.ok(last.markers.every(c=>c.done));
  const points=await f.locator('#race-results tbody td:last-child').allTextContents();
  assert.deepEqual(points.map(Number),[10,8,6,5,4,3,2,1]);
  await f.getByRole('button',{name:'화면 보기'}).click();
  assert.ok(await f.locator(MAP).isVisible());
  console.log('결승선 실제 통과·AI 마무리 8대 지도·결과 39점 유지 통과');
  await finishCtx.close();

  const scope=await browser.newContext({viewport:{width:844,height:390}});
  const solo=await scope.newPage();
  for (const [query,mode] of [['?race=1',false],['?solo=1',false],['?view=3d&drive=1&dpr=1',true],['?view=3d&dpr=1',true]]) {
    await solo.goto(url+query);
    await solo.waitForFunction(mode=>mode ? window.__agp3d?.snapshot().status==='running' : !!window.__agp?.snapshot().drive,mode,{timeout:50000});
    assert.equal(await solo.locator(MAP).count(),0);
  }
  await scope.close();
  console.log('3D 8대 경기 전용이며 2D·3D 단독/순회에는 없음');
  assert.deepEqual(layoutErrors,[],'지도가 버튼·신호와 겹치지 않는다');
} finally {
  await browser.close();
  server.close();
}
