// 실제 온라인 화면에서 자동 화질과 '왜 끊기는지' 안내를 본다. 8대, 휴대폰(844×390·667×320)과 PC(1366×768).
// 이 환경은 소프트웨어 렌더링이라 원래 느리다. 화질이 내려가는 순서와 화면 배치만 보고, FPS는 실기기 성능이 아니다.
// 기기 종류는 프레임 간격(ms)을 정해 흉내 낸다. phone: 낮추면 빨라짐, back: 거울은 꺼도 그대로, pc: 무엇을 해도 그대로(30FPS로 묶인 기기와 같은 규칙), rear: 거울만 무거움.
//   node tools/online-o0/o1m-trouble.check.mjs [phone|back|pc|rear]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {connectProbe} from './probe-client.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),shots=process.env.AGP_CAPTURES,only=process.argv[2];if(shots)await mkdir(shots,{recursive:true});
const until=async(f,what,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const cases={phone:{width:844,height:390,ratio:3,touch:true,gap:s=>({1.5:1000,1.25:850,1:720,.75:600})[s.resolutionCap]-(s.mirror?0:130),want:['1.5→1.25','1.25→1','1→0.75','거울 끔','0.75→1.5','거울 켬','1.5→0.75','거울 끔'],end:[4,.75,false,true,false]},
  back:{width:844,height:390,ratio:3,touch:true,gap:s=>({1.5:1000,1.25:850,1:720,.75:600})[s.resolutionCap],want:['1.5→1.25','1.25→1','1→0.75','거울 끔','0.75→1.5','거울 켬','1.5→0.75'],end:[3,.75,true,false,true]},
  pc:{width:1366,height:768,ratio:1,touch:false,gap:()=>1000,want:['1.5→0.75','0.75→1.5','거울 끔','거울 켬'],end:[0,1.5,true,false,true]},
  rear:{width:1366,height:768,ratio:1,touch:false,gap:s=>s.mirror?1000:600,want:['1.5→0.75','0.75→1.5','거울 끔','거울 켬','거울 끔'],end:[1,1.5,false,true,false]}};
for(const [name,o] of Object.entries(cases)){
  if(only&&only!==name)continue;
  const server=await startO0Server({seed:73});let browser,peer;const errors=[];
  try{
    browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const c=await browser.newContext({viewport:{width:o.width,height:o.height},deviceScaleFactor:o.ratio,hasTouch:o.touch,isMobile:o.touch}),p=await c.newPage();p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
    // 받은 스냅샷을 손잡이 하나로 막았다가 한꺼번에 넘긴다
    await p.addInitScript('window.__gap='+o.gap);
    await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);let due=0;window.requestAnimationFrame=f=>f.name!=='frame'?raf(f):raf(function wait(t){if(t<due)return raf(wait);const s=window.__agpO1?.snapshot().quality.screen;due=s?t+window.__gap(s)-8:0;f(t);});});
    await p.addInitScript(()=>{const real=WebSocket;window.__hold=false;const waiting=[];window.WebSocket=class extends real{set onmessage(f){super.onmessage=e=>{if(window.__hold||waiting.length)waiting.push([f,e]);else f(e);};}get onmessage(){return super.onmessage;}};
      window.__free=()=>{window.__hold=false;for(const [f,e] of waiting.splice(0))f(e);};});
    await p.goto(server.url.replace('ws:','http:')+'/online-o1.html?check=1');
    await p.locator('#o1-create-grid').click();const room=await until(()=>[...server.rooms.values()][0],'방');
    peer=await connectProbe(server.url);peer.send({type:'join',mode:'o1',code:room.code});await peer.wait(m=>m.type==='welcome');
    await until(async()=>!await p.locator('#o1-ready').isDisabled(),'준비');peer.send({type:'loaded',rev:room.rev});peer.send({type:'ready',rev:room.rev});await p.locator('#o1-ready').click();
    await until(()=>room.phase==='PICK','선택');room.deadline=1;await until(()=>room.phase==='RACING'&&room.snapshot().go,'출발');
    const read=()=>p.evaluate(()=>({text:document.getElementById('o1-trouble').textContent,s:__agpO1.snapshot().quality.screen})),first=await read(),steps=[];let before=first.s,seen='';
    assert.deepEqual([first.s.qualityLevel,first.s.resolutionCap,first.s.mirror,first.text],[0,1.5,true,'']);assert.equal(first.s.renderWidth,Math.floor(o.width*Math.min(1.5,o.ratio)));
    await until(async()=>{const {text,s}=await read();if(s.resolutionCap!==before.resolutionCap)steps.push(before.resolutionCap+'→'+s.resolutionCap);if(s.mirror!==before.mirror)steps.push('거울 '+(s.mirror?'켬':'끔'));before=s;seen||=text;return steps.length>=o.want.length;},'화질 단계 '+o.want,110000);
    assert.deepEqual(steps,o.want);assert.equal(before.renderWidth,Math.floor(o.width*Math.min(o.ratio,o.end[1])));
    const same=s=>assert.deepEqual([s.qualityLevel,s.resolutionCap,s.mirror,s.mirrorAutoOff,s.loweringNoGain],o.end),stopped=o.end[4];same(before);assert.equal(await p.locator('#o1-rear').isVisible(),o.end[2]);
    if(stopped){await sleep(6500);const r=await read();same(r.s);assert.doesNotMatch(r.text,/기기가 느려/,'그만둔 뒤에는 안내도 없다');await until(async()=>(await read()).text==='','안내 없음');}else assert.match((await read()).text,/기기가 느려 화질을 낮췄어요/);
    console.log('통과: '+name+' 화질 '+steps.join(' · '));
    if(shots)await p.screenshot({path:join(shots,'slow-'+name+'.png')});
    // 거울은 사람이 다시 켤 수 있고, 켠 뒤에는 자동으로 끄지 않는다
    if(name==='phone'){await p.locator('#o1-rear-toggle').dispatchEvent('click');await sleep(6000);const s=(await read()).s;assert.deepEqual([s.mirror,s.mirrorAutoOff],[true,false],'다시 켠 거울');}
    for(let i=0;i<6&&!/인터넷/.test((await read()).text);i++){await p.evaluate(()=>{window.__hold=true;});await sleep(2600);await p.evaluate(()=>window.__free());await sleep(500);}
    const text=(await read()).text;assert.match(text,stopped?/^인터넷이 불안정해요$/:/인터넷이 불안정해요 · 기기가 느려 화질을 낮췄어요/);
    for(const [w,h] of o.touch?[[844,390],[667,320]]:[[1366,768],[1024,768]]){
      await p.setViewportSize({width:w,height:h});await sleep(1500);
      const bad=await p.evaluate(()=>{const e=document.getElementById('o1-trouble'),r=e.getBoundingClientRect(),out=[];if(!r.width||r.left<0||r.right>innerWidth||r.top<0)out.push('화면 밖');if(e.scrollWidth>e.clientWidth+1)out.push('잘림');
        for(const q of document.querySelectorAll('.strip,.instruments,#o1-map,#o1-rear,#pads button,.ag06-timing,.ag06-telemetry')){const b=q.getBoundingClientRect();if(q.checkVisibility()&&b.width&&Math.min(b.right,r.right)-Math.max(b.left,r.left)>1&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1)out.push('겹침 '+(q.id||q.className));}return out;});
      if(shots)await p.screenshot({path:join(shots,'net-'+w+'x'+h+'.png')});assert.deepEqual(bad,[],w+'×'+h);
    }
    await p.locator('#o1-quality').dispatchEvent('click');const panel=await p.locator('#o1-quality-panel [data-values]').textContent();
    for(const re of [/화면 \d+×\d+/,{phone:/화질 단계 3 .*후방 거울 켬$/m,back:/화질 단계 3 .*후방 거울 켬 · 화질을 더 낮춰도 빨라지지 않음/,pc:/화질 단계 0 .*후방 거울 켬 · 화질을 낮춰도 빨라지지 않음/,rear:/화질 단계 1 .*해상도 상한 1.5 · 후방 거울 자동으로 끔$/m}[name],/상대 차 튐\(30cm 초과\) \d+회/,/상대 차 작은 덜컥임\(5cm 초과\) ([\d.]+%|—)$/m,/서버가 버린 시간 \d+ms/])assert.match(panel,re);
    const report=JSON.stringify(await p.evaluate(()=>__agpO1.snapshot().quality));for(const secret of [room.code,room.seats[0].token,room.runId])assert.equal(report.includes(secret),false);
    if(name!=='phone'){ // 새 방(새 3D 화면)에서도 맞춘 화질이 이어진다
      await p.locator('#o1-quality-panel [data-close]').click();await p.locator('#o1-leave').dispatchEvent('click');await until(()=>p.locator('#o1-create-grid').isVisible(),'첫 화면');await p.locator('#o1-create-grid').click();
      const next=await until(async()=>{const s=await read().then(r=>r.s,()=>null);return s?.renderWidth===Math.floor((await p.evaluate(()=>innerWidth))*Math.min(o.ratio,o.end[1]))&&await p.locator('#o1-stage[data-rendered]').count()&&s;},'새 화면');
      same(next);
    }
    // 이 환경은 한 장이 0.2초를 넘어 덜컥임을 재지 못한다('—'). 잰 값이 있을 때의 글은 같은 창에 값을 넣어 본다.
    const shown=await p.evaluate(async()=>{const {diagnosticPanel}=await import('./js/online/o1-diagnostic-panel.js'),q=__agpO1.snapshot().quality;
      const d=diagnosticPanel(()=>({...q,correction:{...q.correction,rivalJoltOver5cmPercent:.123}})),made=[...document.querySelectorAll('#o1-quality-panel')].at(-1);made.hidden=false;d.refresh();return made.querySelector('[data-values]').textContent;});
    assert.match(shown,/^상대 차 작은 덜컥임\(5cm 초과\) 0.12%$/m);
    assert.deepEqual(errors,[]);console.log('통과: '+name+' 원인 안내 배치와 진단 글');
  }finally{await peer?.close();await browser?.close();await server.close();}
}
console.log('PASS o1m-trouble. 소프트웨어 렌더링, 실기기 FPS 아님');
