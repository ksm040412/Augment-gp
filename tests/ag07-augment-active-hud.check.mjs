// AG07 Stage 4 real browser / native touch / actual simulator + DOM. Road
// placement fixtures merely reach neutral test positions; all grant, brake,
// acceleration, timers, render, and UI transitions below are production code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer,BASE } from '../tools/serve.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const base='http://127.0.0.1:'+server.address().port+BASE;
const custom=process.env.AGP_CHROMIUM, feedbackOff=process.env.AGP_FEEDBACK_OFF==='1';
const checkAudio=process.env.AGP_FEEDBACK_AUDIO==='1';
const browser=await chromium.launch({...(custom?{executablePath:custom}:{}),
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const inputs=Object.freeze({
  C06:{grid:2718,launch:11,cam:'cockpit'},R05:{grid:170,launch:59,cam:'tcam'},
  L04:{grid:3,launch:59,cam:'cockpit'},L05:{grid:9,launch:59,cam:'tcam'},
});
const selected=process.argv.slice(2);
assert.ok(selected.every(id=>Object.hasOwn(inputs,id)));
const map=selected.length?selected:Object.keys(inputs);

async function inspect(id){
  const cfg=inputs[id],ctx=await browser.newContext({viewport:{width:667,height:320},deviceScaleFactor:1,
    isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const p=await ctx.newPage(), cdp=await ctx.newCDPSession(p);
  if(checkAudio)await p.addInitScript(()=>{
    const proto=(window.AudioContext??window.webkitAudioContext).prototype, create=proto.createOscillator;
    window.feedbackTones=[];
    // Wrap the parameter of the native, unchanged oscillator. No audio mocks,
    // capture permission, AudioContext replacement, or app sound injection.
    proto.createOscillator=function(...args){
      const osc=create.apply(this,args), param=osc.frequency, call=param.setValueAtTime;
      const notes=[];window.feedbackTones.push(notes);
      param.setValueAtTime=function(value,time){
        notes.push(value);return call.call(this,value,time);
      };
      return osc;
    };
  });
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
  const errors=[],outside=[],bad=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!/^(?:data:|blob:)/.test(r.url())&&!r.url().startsWith(base))outside.push(r.url());});
  p.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()]);});
  try {
    await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,route=>{
      let source=readFileSync(new URL('../js/ui/view3d.js',import.meta.url),'utf8');
      const frame='    scene.frame(dt, rearViewFrame(now));';
      const install="  if (document.hidden) st.status = 'hidden';";
      assert.equal(source.split(frame).length,2);assert.equal(source.split(install).length,2);
      const testDriver=`
    window.__ownedEffectFixture=(()=>{
      const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};
      const frame=(draw=false)=>{stop();window.__ownedEffectDraw=draw;loop(performance.now());stop();};
      return {attach(){stop();frameStepForTest=1000/60;window.__ownedEffectDraw=false;},
        frame,race:()=>drive.race,tick:()=>drive.race.tick};
    })();
`;
      source=source.replace(frame,'    if(!window.__ownedEffectFixture||window.__ownedEffectDraw!==false)scene.frame(dt, rearViewFrame(now));')
        .replace(install,testDriver+install);
      return route.fulfill({contentType:'text/javascript',body:source});
    });
    const uri='?view=3d&race=1&dpr=1&catalog=20'+
      '&seasonSeed='+cfg.grid+'&launchSeed='+cfg.launch+'&cam='+cfg.cam+(feedbackOff?'&feedback=0':'');
    await p.goto(base+uri,{waitUntil:'domcontentloaded'});
    const offer=p.locator('#race-augment-overlay');
    const candidate=offer.locator('[data-card-id="'+id+'"].card');
    await candidate.waitFor({timeout:60_000});
    await p.waitForFunction(()=>__agp3d.snapshot().firstFrameMs!==null);
    await p.evaluate(()=>window.__ownedEffectFixture.attach());
    const shell=p.locator('.ag06-owned-cards'), notice=p.locator('.ag07-augment-notice');
    if(feedbackOff)assert.equal(await notice.count(),0);
    else assert.equal(await notice.isVisible(),false);
    const badge=shell.locator('li[data-card-id="'+id+'"]');
    const snap=()=>p.evaluate(()=>__agp3d.snapshot());
    const engine=()=>p.evaluate(async id=>{
      const base=new URL('.',location.href), r=window.__ownedEffectFixture.race();
      const [{augmentationView},{goTickOf},{stage4RestartAudit}]=await Promise.all(
        ['augment','race','stage4-restart'].map(n=>import(new URL('js/sim/'+n+'.js',base))));
      const view=augmentationView(r,'car-0');
      return {tick:r.tick,go:goTickOf(r.lights),active:view.cards.find(c=>c.id===id)?.progress[0],
        c06:id==='C06'?stage4RestartAudit(r,'car-0'):null,carSpeed:Math.hypot(r.byId['car-0'].session.car.vx,r.byId['car-0'].session.car.vy)};
    },id);
    const step=(n,draw=false)=>p.evaluate(([n,draw])=>{
      for(let i=0;i<n;i++)__ownedEffectFixture.frame(draw&&i===n-1);
    },[n,draw]);
    const seek=async t=>{
      await p.evaluate(t=>{for(let i=0;i<5000&&__ownedEffectFixture.tick()<t;i++)__ownedEffectFixture.frame();},t);
      assert.equal((await engine()).tick,t);
    };
    const layout=()=>p.evaluate(()=>{
      const read=n=>{const {left,top,right,bottom,width,height}=n.getBoundingClientRect();return {left,top,right,bottom,width,height};};
      const elems=[...document.querySelectorAll('#pads button')];
      const pads=elems.map(n=>({control:n.dataset.control,...read(n)}));
      const box=read(document.querySelector('.ag06-owned-cards'));
      const overlaps=pads.some(b=>box.left<b.right&&box.right>b.left&&box.top<b.bottom&&box.bottom>b.top);
      const sameTarget=pads.every(b=>document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('#pads button')?.dataset.control===b.control);
      return {box,pads,overlaps,sameTarget};
    });
    const status=()=>badge.evaluate(b=>({state:b.dataset.state,label:b.getAttribute('aria-label'),
      signal:getComputedStyle(b.querySelector('.ag07-owned-signal')).display,
      meter:b.querySelector('.ag06-owned-progress').hidden?null:{
        kind:b.querySelector('.ag06-owned-progress').dataset.kind,
        fill:b.querySelector('.ag06-owned-fill').style.transform,
      }}));
    const touch=async control=>{
      const target=p.locator('#pads button[data-control="'+control+'"]'), b=await target.boundingBox();
      assert.ok(b&&b.width>=44&&b.height>=44,control+' detached or too small');
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:11}]});
      assert.equal((await snap()).drive.input[control],1,control+' trusted touch did not register');
    };
    const up=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const place=(s,u)=>p.evaluate(async ([at,speed])=>{
      const {poseAt,project}=await import(new URL('./js/sim/track.js',location.href));
      const r=__ownedEffectFixture.race(),t=r.track,v=r.byId['car-0'].session,g=poseAt(t,at),h=g.heading;
      assertPlayerLap();
      Object.assign(v.car,{x:g.x,y:g.y,heading:h,vx:Math.cos(h)*speed,vy:Math.sin(h)*speed,yaw:0,steer:0,reverseHold:0});
      const q=project(t,g.x,g.y,g.index),cp=t.checkpoints.findLastIndex(c=>c<=q.s);
      Object.assign(v,{...q,started:true,lapStart:Math.max(0,v.time-.4),dist:q.s,
        anchorS:t.checkpoints[cp],anchorDist:t.checkpoints[cp],lastCp:cp,nextCp:(cp+1)%t.checkpoints.length,surface:'asphalt'});
      function assertPlayerLap(){if(v.lap!==0||v.locked)throw Error('Placement requires GT play on lap one');}
    },[s,u]);

    const boot=await snap();
    assert.equal(boot.ag07.stage4,true);
    assert.equal(boot.view,cfg.cam);
    assert.equal(await shell.locator('li').count(),0);
    await candidate.tap();
    assert.equal(await shell.locator('li').count(),0,'preview did not grant a card');
    await offer.locator('#confirm').tap();
    await step(2,true);
    if(checkAudio){
      const initial=(await snap()).ag07.audio;
      if(!initial.enabled&&!initial.starting)await p.locator('#ag07-sound').tap();
      await p.waitForFunction(()=>__agp3d.snapshot().ag07.audio.enabled);
    }
    await badge.waitFor();
    assert.equal(await badge.getAttribute('data-ag07-effect'),'committed');
    assert.equal((await snap()).ag06.owned[0].acquiredLap,1);
    await badge.locator('img').evaluate(img=>img.decode());
    const icon=new URL(await badge.locator('img').getAttribute('src'));
    assert.equal(icon.pathname,BASE+(id==='L05'?'art/ag06/icons/':'art/ag07/stage4-icons/')+'augment-'+id.toLowerCase()+'.svg');
    const first=await engine(), go=first.go;
    assert.equal(first.active.active,false);
    assert.equal((await status()).signal,'none');
    await seek(go);
    assert.equal((await status()).signal,'none');
    assert.equal(await notice.isVisible(),false,'no pre-GO toast');
    const before=await layout();
    assert.equal(before.overlaps,false);assert.equal(before.sameTarget,true);assert.ok(before.box.width>=24);
    let from,duration;
    if(id==='R05'||id==='L04'){
      from=go+1;duration=id==='R05'?900:600;
      await seek(from);
    }else if(id==='C06'){
      assert.equal((await status()).meter,null);
      await place(400,0);
      await touch('throttle');await step(1);await up();
      assert.equal((await engine()).c06.activations.length,0,'launch from rest cannot fire');
      await place(400,100/3.6+.1);
      await touch('brake');await step(1);await up();
      const armed=await engine();
      assert.ok(armed.c06.arms.at(-1).before>=100/3.6&&armed.c06.arms.at(-1).after<100/3.6);
      assert.equal(armed.c06.activations.length,0);
      assert.equal((await status()).meter,null);
      await touch('throttle');await step(1);
      const scheduled=await engine(), fire=scheduled.c06.activations.at(-1);
      assert.ok(scheduled.carSpeed>armed.carSpeed);
      assert.equal(fire.from,scheduled.tick+1);
      assert.equal((await status()).signal,'none');
      from=fire.from;duration=240;
      await step(1);await up();
    }else {
      assert.deepEqual((await status()).meter,{kind:'charge',fill:'scaleX(0)'});
      await place(785,66);
      await touch('brake');await step(30);
      const partial=await status();
      assert.equal(partial.meter.kind,'charge');assert.notEqual(partial.meter.fill,'scaleX(0)');
      assert.match(partial.label,/충전 \d+ \/ 120 km\/h/);
      await step(68);await up();
      const armed=await engine();
      assert.equal(armed.active.armed,true);
      assert.equal((await status()).state,'ready');
      if(!feedbackOff){
        assert.equal(await notice.isVisible(),true);
        assert.match(await notice.innerText(),/파워 뱅크.*충전 완료/s);
      }
      assert.equal((await status()).meter.fill,'scaleX(1)');
      await place(1099.8,32);await step(1);
      const scheduled=await engine();
      assert.equal(scheduled.active.queued,true);
      assert.equal((await status()).signal,'none');assert.equal((await status()).meter,null);
      from=scheduled.tick+1;duration=240;
      await seek(from);
    }
    const on=await engine(), live=await status();
    assert.equal(on.tick,from);
    assert.equal(on.active.active,true);
    assert.equal(on.active.durationTicks,duration);
    assert.equal(live.state,'active');assert.notEqual(live.signal,'none');
    assert.equal(live.meter.kind,'timer');assert.match(live.label,new RegExp(Math.ceil(duration/60)+'초 남음'));
    if(!feedbackOff){
      const expected={C06:/리스타트.*가속 \+20%/s,R05:/집중 주행.*그립 \+15%/s,
        L04:/한계 돌파.*가속 \+35%.*그립 −8%/s,L05:/파워 뱅크.*가속 \+35%.*최고속도 \+15%/s}[id];
      assert.equal(await notice.isVisible(),true);
      assert.match(await notice.innerText(),expected);
      assert.equal(await badge.locator('.ag07-owned-seconds').textContent(),Math.ceil(duration/60)+'초');
      const correct=await notice.evaluate(n=>{
        const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        const r=n.getBoundingClientRect();
        const blocks=[...document.querySelectorAll('#pads button,#view3d-lights,#view3d-rear-mirror,.ag06-timing,.ag06-speed-shell,.ag06-rank')];
        const active=blocks.filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
        return {notice:r.toJSON(),animation:getComputedStyle(n).animationName,pointer:getComputedStyle(n).pointerEvents,
          overlaps:active.filter(e=>overlaps(r,e.getBoundingClientRect())).map(e=>[e.id,e.className,e.getBoundingClientRect().toJSON()])};
      });
      assert.deepEqual([correct.notice.height<=50,correct.overlaps,correct.animation,correct.pointer],[true,[],'none','none'],
        'toast leaves controls, lights, rear mirror and telemetry clear: '+JSON.stringify(correct));
      if(checkAudio&&id!=='L05'){
        const pair={C06:[540,734],R05:[720,554],L04:[440,659]}[id];
        const traces=await p.evaluate(()=>window.feedbackTones);
        const cueOscillator=traces.find(notes=>notes.includes(880));
        assert.ok(cueOscillator,'native race oscillator carries the existing red-light signal');
        assert.deepEqual(cueOscillator.slice(-2),pair,'the existing race cue oscillator received this power cue: '+JSON.stringify(traces));
      }
      if(process.env.AGP_HUD_SHOTS)await p.screenshot({path:process.env.AGP_HUD_SHOTS+'-notice-'+id+'.png'});
    }
    if(cfg.cam==='cockpit'){
      const pause=p.locator('#view3d-pause'), menu=p.locator('#ag06-pause-menu');
      await pause.tap();
      assert.equal(await notice.isVisible(),false,'pause immediately clears notices');
      await menu.locator('[data-ag06-action="owned"]').tap();
      const detail=menu.locator('.ag06-owned-full-card[data-card-id="'+id+'"]:visible');
      await detail.waitFor();
      assert.match(await detail.getByRole('progressbar').getAttribute('aria-valuetext'),/발동 중/);
      await step(60);
      assert.equal((await engine()).tick,from);
      assert.deepEqual(await status(),live);
      await p.keyboard.press('Escape');
      await menu.locator('[data-ag06-action="resume"]:visible').tap();
    }
    if(process.env.AGP_HUD_SHOTS)await p.screenshot({path:process.env.AGP_HUD_SHOTS+'-'+id+'.png'});
    const whileActive=await layout();
    assert.deepEqual(whileActive,before,'indicators cannot move owned box or control areas');
    // 효과 알림은 1.5초(90틱) 보인다 (ag07-augment-feedback.js lifetime.effect). 정지했다 돌아온 알림은 다시 나오지 않는다
    if(!feedbackOff&&cfg.cam!=='cockpit'){await seek(from+80);assert.equal(await notice.isVisible(),true,'notice stays for its whole window');}
    await seek(from+94);
    assert.equal(await notice.isVisible(),false,'single notice expires in the configured window');
    await seek(from+duration-1);
    const last=await engine(),lastBadge=await status();
    assert.equal(last.active.active,true);assert.equal(last.active.remainingTicks,0);
    assert.equal(lastBadge.meter.fill,'scaleX(0)');
    await seek(from+duration);
    assert.equal((await engine()).active.active,false);
    assert.equal((await status()).signal,'none');
    assert.equal((await status()).meter?.kind??null,id==='L05'?'charge':null);
    if(id==='C06')assert.equal((await engine()).c06.activations.at(-1).appliedTicks,240);
    assert.deepEqual([errors,outside,bad],[[],[],[]]);
    console.log(JSON.stringify({id,feedbackOff,checkAudio,stage4:true,camera:cfg.cam,viewport:[667,320],safe:[59,59,21],go,from,duration,
      firstInactive:from+duration,touchAndNoOverlap:before.sameTarget&&!before.overlaps,badge:before.box}));
  } finally{await ctx.close();}
}

try{for(const id of map)await inspect(id);}
finally{await browser.close();server.close();}
