// 실기기 1대1 시험 보완 확인: 확대 막기, 대기실 스크롤·입력, 자동 재접속, 직접 해제, 15초 초과. 로컬 Chromium 터치 결과다.
// iPad Safari의 확대 동작은 Chromium과 달라 이 검사로 증명할 수 없다. 실기기 확인이 필요하다.
// 화면 숨김은 document.hidden 값을 바꿔 흉내 낸다. 인터넷 끊김은 브라우저의 오프라인 기능을 쓴다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const until=async(f,what,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const server=await startO0Server({seed:73}),base=server.url.replace('ws:','http:').replace(/\/$/,''),browsers=[],errors=[],shots=process.env.AGP_CAPTURES;
if(shots)await mkdir(shots,{recursive:true});
const sizes=[[844,390],[1180,820]];
try{
  const pads=await Promise.all(sizes.map(async([width,height])=>{
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const context=await b.newContext({viewport:{width,height},hasTouch:true,isMobile:true}),p=await context.newPage();p.setDefaultTimeout(30000);
    p.on('pageerror',e=>errors.push(e.message));const cdp=await context.newCDPSession(p),sent=[];let welcomes=0;
    p.on('websocket',w=>{w.on('framesent',f=>{const m=JSON.parse(f.payload);if(m.type==='input')sent.push(m);});w.on('framereceived',f=>{if(typeof f.payload==='string'&&JSON.parse(f.payload).type==='welcome')welcomes++;});});
    const touch=(type,points=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
    const scale=()=>p.evaluate(()=>visualViewport.scale);
    // held: 이미 누르고 있는 손가락. 두 손가락을 벌렸다가 뗀다.
    async function pinch(x,y,held=[]){
      let two=d=>[...held,[x-d,y,8],[x+d,y,9]];
      await touch('touchStart',two(15));for(let d=25;d<=125;d+=20)await touch('touchMove',two(d));await touch('touchEnd',two(125).slice(held.length));
      await sleep(250);
    }
    async function doubleTap(x,y,held=[]){for(let i=0;i<2;i++){await touch('touchStart',[...held,[x,y,8]]);await touch('touchEnd',[[x,y,8]]);await sleep(60);}await sleep(350);}
    return {p,context,cdp,width,height,touch,scale,pinch,doubleTap,sent,welcomes:()=>welcomes,shot:()=>p.evaluate(()=>window.__agpO1?.snapshot()),
      status:()=>p.locator('#o1-status').innerText()};
  }));
  const [a,b]=pads,all=f=>Promise.all(pads.map(f));
  // 0. 이 손동작이 정말 확대를 일으키는지: 확대가 허용된 연결 시험 화면
  await all(async d=>{
    await d.p.goto(base+'/online-test.html');
    assert.ok(await d.p.evaluate(()=>[...document.querySelectorAll('input,textarea')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)),'연결 시험 입력 글자 16px');
    await d.pinch(d.width/2,d.height/2);assert.ok(await d.scale()>1.2,'손동작 확인 '+await d.scale());
  });
  console.log('통과: 확대 손동작이 연결 시험 화면에서는 배율을 키운다(검사가 확대를 잡아낼 수 있다)');
  // 1. 대기실
  await all(async d=>{
    await d.p.goto(base+'/online-o1.html?lab=1&check=1');await d.p.locator('#o1-create').waitFor();assert.equal(await d.scale(),1);
    for(const px of await d.p.evaluate(()=>[...document.querySelectorAll('input,textarea')].map(e=>parseFloat(getComputedStyle(e).fontSize))))assert.ok(px>=16,'입력 글자 '+px);
    const box=await d.p.locator('#o1-lobby').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    await d.pinch(x,y);await d.pinch(20,d.height/2);await d.pinch(d.width/2,20);await d.doubleTap(x,box.y+20);
    const wide=await d.scale();assert.equal(wide,1,'대기실 배율(맨 위 띠 벌리기 포함)');
    // 한쪽만 빠져도 Chromium에서는 다른 쪽이 막아 배율이 그대로라, 두 장치를 따로 확인한다(iPad Safari는 둘 다 쓴다).
    assert.deepEqual(await d.p.evaluate(()=>{const lobby=document.getElementById('o1-lobby'),t=n=>new Touch({identifier:n,target:lobby,clientX:200+n*50,clientY:200});
      const move=new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[t(1),t(2)]}),pinch=new Event('gesturestart',{bubbles:true,cancelable:true});
      return {twoFingers:!lobby.dispatchEvent(move),gesture:!lobby.dispatchEvent(pinch),page:getComputedStyle(document.documentElement).touchAction,lobby:getComputedStyle(lobby).touchAction};}),
      {twoFingers:true,gesture:true,page:'none',lobby:'pan-y'},'확대 막기 장치 두 개');
    // 위아래 밀기: 내용이 넘치게 창 높이만 줄여서 확인한다.
    await d.p.locator('#o1-lobby').evaluate(e=>{e.style.maxHeight='180px';});
    const c=await d.p.locator('#o1-lobby').boundingBox(),cx=c.x+c.width-14;
    await d.touch('touchStart',[[cx,c.y+150,1]]);for(let k=1;k<=6;k++)await d.touch('touchMove',[[cx,c.y+150-k*18,1]]);await d.touch('touchEnd',[[cx,c.y+42,1]]);
    await until(()=>d.p.locator('#o1-lobby').evaluate(e=>e.scrollTop>30),'대기실 밀기',5000);
    await d.p.locator('#o1-lobby').evaluate(e=>{e.style.maxHeight='';e.scrollTop=0;});
    assert.equal(await d.p.locator('#o1-code').evaluate(e=>getComputedStyle(e).userSelect!=='none'&&e.dispatchEvent(new Event('selectstart',{bubbles:true,cancelable:true}))),true,'글자 선택');
  });
  await a.p.locator('#o1-create').tap();
  const code=await until(async()=>(await a.p.locator('#o1-room-code').innerText()).match(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/)?.[0].replace('-',''),'방 코드');
  await b.p.locator('#o1-code').tap();await b.p.keyboard.type(code);assert.equal(await b.p.locator('#o1-code').inputValue(),code);await b.p.locator('#o1-join').tap();
  assert.ok(await a.p.locator('#o1-room-code').evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);const s=getSelection();s.removeAllRanges();s.addRange(r);return s.toString()===e.textContent&&getComputedStyle(e).userSelect!=='none';}),'방 코드 선택');
  await all(d=>d.p.locator('#o1-ready').tap());await all(d=>d.p.locator('#o1-select [data-slot="0"]').tap());
  await all(d=>until(async()=>{const s=await d.shot();return s?.authority?.go&&s.view?.rendered;},'출발',40000));
  console.log('통과: 대기실 배율 1, 위아래 밀기, 코드 입력과 선택');
  // 2. 주행 중 여러 손가락
  const padOf=async(d,name)=>{const r=await d.p.locator('[data-control='+name+']').boundingBox();return [r.x+r.width/2,r.y+r.height/2];};
  await all(async d=>{
    assert.equal(await d.p.locator('header #o1-disconnect').count(),0,'주행 버튼 줄에 연결 해제가 없다');assert.equal(await d.p.locator('#o1-disconnect').isVisible(),false);
    const gas=[...await padOf(d,'throttle'),1],left=[...await padOf(d,'left'),2],mid=[d.width/2,d.height*.55];
    await d.touch('touchStart',[gas]);await until(async()=>(await d.shot()).input.throttle===1,'가속');
    await d.pinch(...mid,[gas]);assert.equal(await d.scale(),1,'가속하며 벌리기');
    await d.touch('touchStart',[gas,left]);await d.touch('touchMove',[[gas[0]-20,gas[1]-15,1],[left[0]+20,left[1]-15,2]]);await sleep(200);assert.equal(await d.scale(),1,'두 버튼에서 손가락 움직이기');
    await d.touch('touchEnd',[left]);await d.doubleTap(...mid,[gas]);await d.touch('touchEnd',[gas]);
    await d.pinch(...mid);await d.doubleTap(...mid);await d.doubleTap(left[0],left[1]);await d.pinch(d.width/2,20);
    assert.equal(await d.scale(),1,'주행 배율');assert.deepEqual(await d.p.evaluate(()=>[scrollX,scrollY,visualViewport.offsetLeft,visualViewport.offsetTop]),[0,0,0,0]);
    assert.deepEqual((await d.shot()).input,{steer:0,throttle:0,brake:0});
  });
  console.log('통과: 주행 중 두 손가락·두 번 누르기 뒤 배율 1');
  if(shots)await all(d=>d.p.screenshot({path:join(shots,'drive-'+d.width+'.png'),timeout:60000}));
  const hide=(d,v)=>d.p.evaluate(v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)dispatchEvent(new Event('pageshow'));},v);
  const seatOf=async d=>server.rooms.get(code).seats.find(s=>s.carId===d.car);await all(async d=>{d.car=(await d.shot()).carId;});
  const padsHidden=d=>d.p.locator('#o1-controls').evaluate(e=>getComputedStyle(e).visibility==='hidden');
  async function returned(d,n){
    await until(async()=>{const s=await d.shot();return s.connected&&s.carId===d.car&&s.authority&&s.phase==='RACING';},'같은 차로 돌아옴',14000);
    assert.equal(d.welcomes(),n,'접속은 한 번만');assert.deepEqual((await d.shot()).input,{steer:0,throttle:0,brake:0},'남은 입력 없음');
    const s=await seatOf(d);assert.ok(s.send);assert.equal(await padsHidden(d),false);assert.equal(await d.p.locator('#o1-lobby').isVisible(),false);
  }
  // 3. 가속을 누른 채 화면 숨김 → 다시 보임
  const gas=[...await padOf(a,'throttle'),1];await a.touch('touchStart',[gas]);await until(async()=>(await a.shot()).input.throttle===1,'가속');
  await hide(a,true);await until(async()=>!(await seatOf(a)).send,'서버가 떠남을 안다');await sleep(1500);
  assert.match(await a.status(),/다른 앱이나 화면으로 넘어가서/);assert.equal((await a.shot()).connected,false,'숨은 동안 접속하지 않는다');assert.equal(await padsHidden(a),true,'주행 버튼 숨김');
  const g=Number((await a.p.locator('#o1-grace').innerText()).match(/(\d+)초/)[1]);assert.ok(g>=8&&g<=14,'남은 시간 '+g);
  if(shots)await a.p.screenshot({path:join(shots,'away-'+a.width+'.png'),timeout:60000});
  const mark=a.sent.length;await hide(a,false);await returned(a,2);
  await sleep(500);assert.ok(a.sent.slice(mark).every(m=>!m.throttle&&!m.steer&&!m.brake),'누르고 있던 가속이 다시 실리지 않는다');await a.touch('touchEnd',[gas]);
  console.log('통과: 화면 숨김 뒤 자동 재접속, 남은 입력 없음');
  // 4. 인터넷 끊김 → 돌아옴
  await b.context.setOffline(true);await until(async()=>!(await b.shot()).connected,'끊김');assert.match(await b.status(),/인터넷 연결이 끊겼어요/);
  await sleep(2500);assert.equal(b.welcomes(),1);assert.equal(await padsHidden(b),true);
  if(shots)await b.p.screenshot({path:join(shots,'offline-'+b.width+'.png'),timeout:60000});
  await b.context.setOffline(false);await returned(b,2);
  console.log('통과: 인터넷이 돌아온 뒤 자동 재접속');
  // 5. 직접 해제: 화면 전환과 online에도 돌아오지 않고, 버튼으로만 돌아온다
  await b.p.locator('#o1-quality').tap();await b.p.locator('#o1-disconnect').scrollIntoViewIfNeeded();
  await b.pinch(b.width-160,200);assert.equal(await b.scale(),1,'진단 창 배율');
  if(shots)await b.p.screenshot({path:join(shots,'panel-'+b.width+'.png'),timeout:60000});
  await b.p.locator('#o1-disconnect').tap();await until(async()=>/직접 연결을 해제/.test(await b.status()),'직접 해제 안내');
  assert.equal(await b.p.locator('#o1-quality-panel').isVisible(),false);
  await hide(b,true);await hide(b,false);await b.p.evaluate(()=>dispatchEvent(new Event('online')));await sleep(4000);
  assert.equal((await b.shot()).connected,false);assert.equal(b.welcomes(),2);
  await b.p.locator('#o1-reconnect').tap();await returned(b,3);
  console.log('통과: 직접 해제는 자동 재접속하지 않고 버튼으로만 돌아온다');
  // 6. 15초 초과
  await hide(a,true);await sleep(15600);assert.match(await a.status(),/15초가 지났어요/);assert.equal(await a.p.locator('#o1-grace').isVisible(),false);
  await hide(a,false);await sleep(2500);assert.equal(a.welcomes(),2,'늦으면 자동으로 접속하지 않는다');
  if(shots)await a.p.screenshot({path:join(shots,'late-'+a.width+'.png'),timeout:60000});
  await b.p.getByText('한 사람이 15초 안에 돌아오지 못했거나').waitFor();
  // 7. 방을 나간 뒤에는 돌아가지 않는다
  await a.p.locator('#o1-leave').tap();await a.p.getByText('방에서 나왔습니다').waitFor();await hide(a,true);await hide(a,false);await sleep(1500);
  assert.equal(a.welcomes(),2);assert.ok(await a.p.locator('#o1-create').isVisible());
  console.log('통과: 15초 초과 안내, 나간 뒤 재접속 없음');
  assert.deepEqual(errors,[]);console.log('PASS o1-return 844×390 · 1180×820 터치');
}catch(e){console.error(e.stack,errors);process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await server.close();}
