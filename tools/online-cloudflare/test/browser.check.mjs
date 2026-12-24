// 브라우저 2개로 연결 시험(30초)과 1대1 주행, 서버 재시작 안내를 확인한다. 배포 묶음과 정적 파일을 로컬 workerd로 띄운다.
// 1366×768 키보드 + 844×390 터치. 로컬 Chromium 결과이며 실제 인터넷·iPad·사지방 PC 결과가 아니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildAssets } from '../scripts/build-assets.mjs';
import { KEY, bundle, startOnline } from './helpers.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const until=async(f,what,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const assets=await mkdtemp(join(tmpdir(),'agp-assets-')),persist=await mkdtemp(join(tmpdir(),'agp-do-'));
const script=await bundle({entry:'../src/worker.mjs'});await buildAssets(assets+'/');
const errors=[],requests=[],wires=[[],[]],captures=process.env.AGP_CAPTURES;if(captures)await mkdir(captures,{recursive:true});
let mf=await startOnline({entry:{script},persist,https:true,assets}),browsers=[];
try{
  const base=(await mf.ready).href,port=Number(new URL(base).port),origin=new URL(base).origin;
  const pages=[];
  for(const [i,o] of [{viewport:{width:1366,height:768}},{viewport:{width:844,height:390},hasTouch:true,isMobile:true}].entries()){
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const c=await b.newContext({...o,ignoreHTTPSErrors:true}),p=await c.newPage();p.setDefaultTimeout(30000);pages.push(p);
    p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    p.on('request',r=>requests.push(r.url()));
    p.on('websocket',ws=>{requests.push(ws.url());ws.on('framesent',f=>{const m=JSON.parse(f.payload);if(m.type==='input')wires[i].push({at:performance.now(),...m});});});
  }
  const [pc,pad]=pages;
  // 1. 연결 시험
  await pc.goto(base);assert.equal(new URL(pc.url()).pathname,'/online-test.html');await pad.goto(base+'online-test.html');
  await pad.locator('#test-key').fill('wrong-key-wrong-key-wrong-key');await pad.locator('#test-start').tap();
  await pad.getByText('접속 키가 맞지 않아요').waitFor();assert.equal(await pad.locator('#test-verdict').innerText(),'시험하지 못함');
  errors.length=0; // 위의 403은 의도한 거절이다
  await Promise.all(pages.map(async(p,i)=>{await p.locator('#test-key').fill(KEY);await (i?p.locator('#test-start').tap():p.locator('#test-start').click());}));
  await Promise.all(pages.map(p=>until(async()=>await p.locator('#test-result').isVisible(),'연결 시험 결과',45000)));
  const report=[];
  for(const p of pages){
    assert.equal(await p.locator('#test-verdict').innerText(),'접속됨');
    const text=await p.locator('#test-text').inputValue();report.push(text);
    for(const w of ['평균 지연','심할 때 지연','끊김 횟수: 0번','서버 위치'])assert.ok(text.includes(w),w+'\n'+text);
    assert.equal(text.includes(KEY),false);assert.equal(p.url().includes(KEY),false);
    assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'가로로 넘치지 않는다');
    await p.locator('#test-copy').click();assert.ok((await until(()=>p.locator('#test-copied').innerText(),'복사 안내')).length);
  }
  if(captures)await Promise.all(pages.map((p,i)=>p.screenshot({path:join(captures,'probe-'+i+'.png'),fullPage:true})));
  console.log('통과: 연결 시험 두 화면\n'+report[1]);
  // 2. 1대1 주행
  await Promise.all(pages.map(p=>p.goto(base+'online-o1.html?check=1')));
  for(const p of pages)await p.locator('#o1-key').fill(KEY);
  await pc.locator('#o1-create').click();
  const code=await until(async()=>(await pc.locator('#o1-room-code').innerText()).match(/^[0-9A-F]{8}$/)?.[0],'방 코드');
  await pad.locator('#o1-code').fill('00000000');await pad.locator('#o1-join').tap();await pad.getByText('방 코드를 확인하세요').waitFor();
  errors.length=0; // 위의 404는 의도한 거절이다
  await pad.locator('#o1-code').fill(code);await pad.locator('#o1-join').tap();
  await Promise.all(pages.map((p,i)=>i?p.locator('#o1-ready').tap():p.locator('#o1-ready').click()));
  await Promise.all(pages.map((p,i)=>p.locator('#o1-select [data-slot="'+i+'"]').click()));
  const shot=p=>p.evaluate(()=>window.__agpO1?.snapshot());
  const mine=s=>s.authority?.cars.find(c=>c.id===s.carId);
  await Promise.all(pages.map(p=>until(async()=>(await shot(p))?.authority?.go,'출발 신호',40000)));
  await pc.keyboard.down('ArrowUp');
  const box=await pad.locator('#o1-controls [data-control=throttle]').boundingBox(),cdp=await pad.context().newCDPSession(pad);
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const gas={x:box.x+box.width/2,y:box.y+box.height/2,id:1};await touch('touchStart',[gas]);
  await Promise.all(pages.map(p=>until(async()=>mine(await shot(p))?.speed>8,'차가 달린다',40000)));
  const t0=Date.now(),step=m=>console.log('['+((Date.now()-t0)/1000).toFixed(1)+'초] '+m);step('두 차 출발');
  // 짧은 조향 탭: 누름과 뗌이 모두 서버에 도착해야 한다.
  const lbox=await pad.locator('#o1-controls [data-control=left]').boundingBox(),left={x:lbox.x+lbox.width/2,y:lbox.y+lbox.height/2,id:2};
  const mark=wires.map(w=>w.length);
  for(let i=0;i<5;i++){await Promise.all([pc.keyboard.press('ArrowLeft'),(async()=>{await touch('touchStart',[gas,left]);await touch('touchEnd',[left]);})()]);await sleep(160);}
  await sleep(400);
  for(const [i,w] of wires.entries()){
    const steer=w.slice(mark[i]).map(m=>m.steer);let taps=0;steer.forEach((v,k)=>{if(v===-1&&(steer[k+1]??0)===0)taps++;});
    assert.equal(taps,5,'화면 '+i+' 탭 '+steer.join(','));
  }
  step('탭 5/5');
  // 아주 빠르게 바꿔도 평균 초당 20번 이하
  const from=performance.now(),n0=wires[0].length;
  // 소프트웨어 렌더링에서는 실제 키 하나가 0.5초쯤 걸려, 빠른 연타는 화면 안에서 3초 동안 키 이벤트를 만들어 보낸다.
  const pressed=await pc.evaluate(async()=>{let n=0;const end=performance.now()+3000;while(performance.now()<end){
    for(let i=0;i<20;i++,n++){const code=i%2?'ArrowLeft':'ArrowRight';for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code,key:code,bubbles:true}));}
    await new Promise(r=>setTimeout(r,8));}return n;});assert.ok(pressed>=30,'연타 '+pressed);
  await sleep(300);const rate=(wires[0].length-n0-3)*1000/(performance.now()-from);assert.ok(rate<=20,'초당 '+rate);
  const s=await Promise.all(pages.map(shot));assert.equal(s[0].runId,s[1].runId);assert.notEqual(s[0].carId,s[1].carId);
  if(captures)await Promise.all(pages.map((p,i)=>p.screenshot({path:join(captures,'drive-'+i+'.png'),timeout:60000})));
  console.log('통과: 1대1 주행 키보드+터치, 탭 5/5, 빠른 입력 전송 초당 '+rate.toFixed(1)+'번');
  step('재접속 시작');
  // 3. 진단 창에서 직접 해제 → 버튼으로 재접속, 그다음 인터넷 끊김 → 자동 재접속
  await pad.locator('#o1-quality').tap();await pad.locator('#o1-disconnect').tap();await pad.locator('#o1-reconnect').tap();
  await until(async()=>{const x=await shot(pad);return x.connected&&x.carId===s[1].carId&&x.authority;},'같은 차로 재접속');
  console.log('통과: 직접 해제 뒤 같은 차로 재접속');
  await pad.context().setOffline(true);await until(async()=>!(await shot(pad)).connected,'인터넷 끊김');await sleep(500);await pad.context().setOffline(false);
  await until(async()=>{const x=await shot(pad);return x.connected&&x.carId===s[1].carId&&x.authority;},'같은 차로 자동 재접속');
  errors.length=0; // 끊긴 동안의 연결 실패 줄은 의도한 것이다
  console.log('통과: 인터넷이 돌아온 뒤 자동 재접속');
  step('재시작 시작');
  // 4. 서버 재시작
  assert.deepEqual(errors,[]);await mf.dispose();mf=null;
  mf=await startOnline({entry:{script},persist,https:true,assets,port});
  await Promise.all(pages.map(p=>p.getByText('서버가 다시 시작되어 경기가 종료됐어요').waitFor({timeout:30000})));
  for(const p of pages){assert.ok(await p.locator('#o1-create').isVisible());assert.ok(await p.locator('#o1-lobby').isVisible());}
  if(captures)await pad.screenshot({path:join(captures,'restart.png')});
  console.log('통과: 서버 재시작 안내 뒤 새 방을 만들 수 있는 화면');
  assert.ok(requests.every(u=>new URL(u).host===new URL(origin).host||u.startsWith('data:')||u.startsWith('blob:')),'다른 주소 요청 없음');
  assert.ok(requests.every(u=>!u.includes(KEY)),'주소에 접속 키 없음');
}catch(e){console.error(e.stack,errors);process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await mf?.dispose();await rm(assets,{recursive:true,force:true});await rm(persist,{recursive:true,force:true});}
