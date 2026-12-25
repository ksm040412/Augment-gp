// 2-3c-3 실제 레이스 회귀. Chromium 노치 흉내이며 iOS 실기기 검사는 아니다.
import { stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const address=`http://127.0.0.1:${server.address().port}${BASE}`;
const custom=process.env.AGP_CHROMIUM;
const shots=process.env.SHOT;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch(custom?{executablePath:custom,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:{});
const warn='.race-proximity';
const game='?view=3d&race=1&art=classic&dpr=1&seasonSeed=42';
const next=p=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
const snapshot=p=>p.evaluate(()=>window.__agp3d.snapshot());
const selector=k=>`${warn}[data-side="${k}"]`;
const status=(p,left,right)=>p.waitForFunction(([a,b])=>{
  const val=side=>{const n=document.querySelector(`.race-proximity[data-side="${side}"]`);return n&&!n.hidden?Number(n.dataset.risk):0;};
  return val('left')===a&&val('right')===b;
},[left,right],{timeout:10000});

async function fixture(p, positions) {
  // 브라우저 요청에서만 실제 경기 배치를 재현한다. 이후 같은 60Hz 계산과 3D 진입을 쓴다.
  await p.evaluate(async positions=>{
    const {poseAt,project}=await import(new URL('./js/sim/track.js',location.href));
    const d=window.__proximityFixture(), r=d.race, t=r.track, at=poseAt(t,530);
    const c=Math.cos(at.heading),s=Math.sin(at.heading);
    r.lights=null;
    for(const q of r.cars) {
      const spec=positions[q.id]??(q.isPlayer?[0,0,32]:[32+q.slot*17,0,32]);
      const [f,l,vf=32,vl=0,extra=0,ghost=false,finished=false,spin=false]=spec;
      const x=at.x+f*c-l*s,y=at.y+f*s+l*c;
      const pr=project(t,x,y,at.index);
      Object.assign(q.session.car,{x,y,heading:at.heading+extra,vx:vf*c-vl*s,vy:vf*s+vl*c,yaw:0});
      Object.assign(q.session,pr,{dist:pr.s,anchorS:pr.s,anchorDist:pr.s,surface:'asphalt',locked:false});
      q.finished=finished;
      q.ghost=ghost?{since:r.tick,until:r.tick+90,max:r.tick+300}:null;
      q.spin.active=spin;
    }
    d.hide();d.show();d.frame(1000,true,true);
    d.playInputs([{steer:0,throttle:0,brake:0}]);d.frame(1017,true,true);
    d.playInputs([]);d.hide();d.show();
  },positions);
  await next(p);
}

async function layout(p) {
  return p.evaluate(()=>{
    const rect=n=>{const b=n.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height};};
    const blocks=[...document.querySelectorAll('#view3d-left-hud,#view3d-drive,#view3d-dash,#view3d-lights,#view3d-bar>* ,#pads .cluster button')]
      .map(n=>[n.id||n.textContent,rect(n)]).filter(([,b])=>b.w>0&&b.h>0);
    const bar=document.getElementById('view3d-bar').getBoundingClientRect();
    const hit=n=>{const b=rect(n);return n.contains(document.elementFromPoint(b.x+b.w/2,b.y+b.h/2));};
    return {width:innerWidth,height:innerHeight,left:bar.left,right:bar.right,markers:[...document.querySelectorAll('.race-proximity')]
      .map(n=>({side:n.dataset.side,b:rect(n),active:!n.hidden,passive:getComputedStyle(n).pointerEvents==='none',hit:hit(n)})),blocks};
  });
}
const overlap=(a,b)=>a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h;

try {
  const ctx=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const p=await ctx.newPage(), cdp=await ctx.newCDPSession(p);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(),body=await response.text(),marker='    ({ lerpPose }';
    assert.ok(body.includes(marker));
    await route.fulfill({response,body:stage2TrackOnly(body).replace(marker,'    drive.playInputs([]); window.__proximityFixture = () => drive;\n'+marker)});
  });
  await p.goto(address+game);
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running'&&window.__agp3d.snapshot().frames>0);
  assert.equal(await p.locator(warn).count(),2);
  await status(p,0,0);
  assert.equal(await p.locator('#view3d-rear-toggle').getAttribute('aria-pressed'),'false');
  const left=selector('left'), right=selector('right');
  const look=s=>p.locator(s).evaluate(n=>[getComputedStyle(n).color,getComputedStyle(n,'::before').clipPath,n.getAttribute('aria-label')]);

  await fixture(p,{'car-1':[-12,-3,40]});
  await status(p,1,0);
  const approach=await look(left);
  await fixture(p,{'car-1':[0,-3,32]});
  await status(p,2,0);
  const alongside=await look(left);
  await fixture(p,{'car-1':[1,-3,32,4]});
  await status(p,3,0);
  const danger=await look(left);
  for(let k=0;k<3;k++)assert.equal(new Set([approach[k],alongside[k],danger[k]]).size,3);
  await fixture(p,{'car-1':[9,-3,39]});
  await status(p,0,0);
  // P2: 보통 옆차 범위 밖의 ±4.5m를 실제 HUD의 흰→주황→꺼짐으로 읽는다.
  for (const side of [-1,1]) {
    await fixture(p,{'car-0':[0,0,26],'car-1':[-14,4.5*side,42]});
    await status(p,side<0?1:0,side>0?1:0);
    await fixture(p,{'car-0':[0,0,26],'car-1':[-4,4.5*side,42]});
    await status(p,side<0?2:0,side>0?2:0);
    await fixture(p,{'car-0':[0,0,26],'car-1':[9,4.5*side,42]});
    await status(p,0,0);
  }
  console.log('P2 실제 HUD: 같은 차 ±4.5m 뒤 접근→옆 주황→추월 후 해제');
  await fixture(p,{'car-1':[0,-3,32,0,0,true],'car-2':[0,3,32,0,0,false,true]});
  await status(p,0,0);

  await fixture(p,{'car-1':[-12,-3,40],'car-2':[1,-3,32],'car-3':[1,3,32,-4]});
  await status(p,2,3); // 왼쪽에는 두 차량 중 옆차, 오른쪽에는 실제 교차 위험
  assert.match((await look(right))[2],/오른쪽 충돌 위험/);
  const movingTick=(await snapshot(p)).drive.race.tick;
  for(const camera of ['tcam','cockpit']){
    if((await snapshot(p)).view!==camera)await p.locator('#view3d-view').tap();
    await p.waitForFunction(v=>window.__agp3d.snapshot().view===v,camera);
    for(const mirror of [false,true]){
      const toggle=p.locator('#view3d-rear-toggle');
      if((await toggle.getAttribute('aria-pressed')==='true')!==mirror)await toggle.tap();
      await p.waitForFunction(on=>!document.getElementById('view3d-rear-mirror').hidden===on,mirror);
      for(const [w,h,l,r,b] of [[480,270,44,44,20],[480,320,59,59,16],[520,320,59,59,16],[560,320,59,59,16],[568,320,59,59,16],
        [568,280,44,0,12],[600,600,44,0,0],[844,390,44,0,12],[1024,768,0,0,0],[1194,834,24,0,20]]){
        await p.setViewportSize({width:w,height:h});
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:l,right:r,bottom:b}});
        await next(p);
        const measured=await layout(p);
        const note=JSON.stringify({camera,mirror,w,h,measured});
        assert.ok(measured.markers.length===2,note);
        for(const {side,b:box,active,passive,hit} of measured.markers){
          assert.ok(active&&passive&&!hit,note);
          assert.ok(box.x>=measured.left&&box.x+box.w<=measured.right,note);
          assert.ok(side==='left'?box.x+box.w<=w*.44:box.x>=w*.56,note);
          assert.ok(measured.blocks.every(([,q])=>!overlap(box,q)),note);
        }
        assert.equal((await snapshot(p)).drive.race.tick,movingTick,'HUD만 바뀌고 물리 순번은 고정');
        if(shots&&w===844&&mirror)await p.screenshot({path:join(shots,`Proximity-${camera}.png`)});
      }
    }
  }
  console.log('실제 40 배치: 10개 화면 × 두 카메라 × 미러 끔/켬, 입력 비가로채기와 HUD 겹침 없음');

  await p.setViewportSize({width:568,height:320});
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:16}});
  await next(p);
  const accel=await p.locator('[data-control="throttle"]').boundingBox();
  const finger={x:accel.x+accel.width/2,y:accel.y+accel.height/2,id:1};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]});
  assert.equal((await snapshot(p)).drive.input.throttle,1);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[finger]});
  await p.locator('#view3d-info-toggle').tap();
  await status(p,0,0);
  await p.locator('#view3d-info-toggle').tap();
  await status(p,2,3);
  await p.setViewportSize({width:320,height:568});
  await status(p,0,0);
  await p.setViewportSize({width:568,height:320});
  await p.waitForFunction(()=>window.__agp3d.snapshot().drive.paused);
  await status(p,0,0);
  await p.locator('#view3d-pause').tap();
  await status(p,2,3);
  await p.evaluate(()=>{const a=window.__proximityFixture();a.race.byId['car-0'].ghost={until:a.race.tick+90};a.race.tick++;});
  await status(p,0,0);
  assert.deepEqual(errors,[]);
  console.log('접근→옆차→위험→해제, 양쪽 단계, 터치·진단·회전·복구 고스트 회귀 통과');
  await ctx.close();

  const q=await browser.newPage({viewport:{width:844,height:390}});
  for(const query of ['?race=1', '?solo=1','?view=3d&drive=1','?view=3d']){
    await q.goto(address+query);
    await q.waitForFunction(v=>v?window.__agp3d?.snapshot().status==='running':!!window.__agp?.snapshot().drive,query.includes('view=3d'));
    assert.equal(await q.locator(warn).count(),0);
  }
  console.log('2D·3D 단독/순회에는 경고 노드 없음');
} finally {
  await browser.close();
  server.close();
}
