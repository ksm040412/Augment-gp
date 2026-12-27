// M1 확인: 브라우저 2개로 대기실 → 8대 주행 → 완주 → 다시 경기 → 끊김·재접속·기권. 1366×768 키보드 + 844×390 터치.
// 로컬 Chromium(소프트웨어 렌더링) 결과다. 실기기·실제 인터넷·FPS 결과가 아니다.
// 10랩은 실제로 7분쯤 걸린다. 기본은 서버 계산을 빨리 감아 완주시키고, AGP_REALTIME=1이면 실제 시간으로 끝까지 기다린다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {setDriver} from '../../js/sim/race.js';
import {startO0Server} from './server.mjs';
import {checkResult} from './o1m-result.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const until=async(f,what,ms=40000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const server=await startO0Server({seed:73}),base=server.url.replace('ws:','http:').replace(/\/$/,''),browsers=[],errors=[],shots=process.env.AGP_CAPTURES,realtime=process.env.AGP_REALTIME==='1';
if(shots)await mkdir(shots,{recursive:true});
const step=m=>console.log('통과: '+m);
try{
  const make=async(options,touch)=>{
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const context=await b.newContext({...options,permissions:touch?[]:['clipboard-read','clipboard-write']}),p=await context.newPage();p.setDefaultTimeout(40000);
    p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    const cdp=await context.newCDPSession(p),d={p,context,touch,name:touch?'pad':'pc',shot:()=>p.evaluate(()=>window.__agpO1?.snapshot()),press:s=>touch?p.locator(s).tap():p.locator(s).click(),
      status:()=>p.locator('#o1-status').innerText(),finger:(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points})};
    await p.goto(base+'/online-o1.html?check=1&quality=fixed');await p.locator('#o1-create-grid').waitFor();return d;
  };
  const [pc,pad]=await Promise.all([make({viewport:{width:1366,height:768}},false),make({viewport:{width:844,height:390},hasTouch:true,isMobile:true},true)]),both=[pc,pad],all=f=>Promise.all(both.map(f));
  const photo=async(d,n)=>{if(shots)await d.p.screenshot({path:join(shots,n+'-'+d.name+'.png'),timeout:60000});};
  const hide=(d,v)=>d.p.evaluate(v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)dispatchEvent(new Event('pageshow'));},v);
  const inside=async(d,sel)=>assert.deepEqual(await d.p.evaluate(sel=>[...document.querySelectorAll(sel)].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>[e.tagName+'#'+e.id,e.getBoundingClientRect()])
    .filter(([,r])=>r.width&&(r.left<-1||r.right>innerWidth+1)).map(([n,r])=>n+' '+r.left+'~'+r.right),sel),[],d.name+' 가로로 넘침');
  // 1. 방 만들기, 코드 복사, 대기실에서 15초 넘게 다른 앱에 다녀오기
  await pad.press('#o1-create-grid');
  const code=await until(async()=>(await pad.p.locator('#o1-room-code').innerText()).match(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/)?.[0].replace('-',''),'방 코드'),room=server.rooms.get(code);
  assert.match(await pad.p.locator('#o1-mode').innerText(),/2명 \+ AI 6대 · 하버 링 · 7랩 · 증강 3장/);
  await pad.press('#o1-laps [data-laps="10"]');await until(async()=>/10랩 · 증강 4장/.test(await pad.p.locator('#o1-mode').innerText()),'10랩으로 바꿈');
  await pad.press('#o1-copy');await until(async()=>/복사했어요|직접 복사/.test(await pad.p.locator('#o1-copy').innerText()),'복사 안내');
  await until(async()=>!await pad.p.locator('#o1-ready').isDisabled(),'차량 준비');await photo(pad,'lobby');
  await hide(pad,true);await until(()=>!room.seats[0].send,'서버가 떠남을 안다');await sleep(17000);
  assert.equal(room.phase,'LOBBY');assert.match(await pad.p.locator('#o1-grace').innerText(),/^돌아올 수 있는 시간 9분 4\d초$/);
  await hide(pad,false);await until(()=>room.seats[0].send,'대기실로 돌아옴');
  step('대기실에서 17초 다른 앱에 있다가 같은 방으로 돌아왔다');
  await pc.p.locator('#o1-code').fill(code);await pc.press('#o1-join');await until(()=>room.seats.length===2,'두 번째 사람');
  assert.match(await pc.p.locator('#o1-mode').innerText(),/2명 \+ AI 6대/);
  await pc.press('#o1-copy');await until(async()=>/복사했어요/.test(await pc.p.locator('#o1-copy').innerText()),'복사됨');assert.equal(await pc.p.evaluate(()=>navigator.clipboard.readText()),code.slice(0,4)+'-'+code.slice(4));
  await all(d=>until(async()=>!await d.p.locator('#o1-ready').isDisabled(),'준비 버튼'));await all(d=>d.press('#o1-ready'));
  // 선택 창에서 첫 카드를 골라 확정한다. 카드 자체의 확인은 o1m2-augment.check.mjs 가 한다.
  const picks=()=>all(async d=>{await until(()=>d.p.locator('#race-augment-overlay').isVisible(),'선택 창');await d.press('#race-augment-overlay [data-pick="0"]');await d.press('#race-augment-overlay #confirm');});
  await picks();
  // 2. 주행: 8대, 두 사람이 직접 출발
  await all(d=>until(async()=>{const s=await d.shot();return s?.authority?.go&&s.view?.rendered;},'출발 신호'));
  assert.equal(room.phase,'RACING');await all(async d=>assert.equal(await d.p.locator('#o1-picking').isVisible(),false));
  const gas=await pad.p.locator('[data-control=throttle]').boundingBox(),finger={x:gas.x+gas.width/2,y:gas.y+gas.height/2,id:1};
  const go=async()=>{await pc.p.keyboard.down('ArrowUp');await pad.finger('touchStart',[finger]);},lift=async()=>{await pc.p.keyboard.up('ArrowUp');await pad.finger('touchEnd',[finger]);};
  const speed=s=>s.authority.cars.find(c=>c.id===s.carId).speed;
  await go();await all(d=>until(async()=>speed(await d.shot())>10,'직접 가속'));await photo(pc,'race');await photo(pad,'race');
  await all(async d=>{
    const s=await d.shot();assert.equal(s.view.others.length,7);assert.equal(new Set(s.view.others.map(o=>o.id)).size,7);assert.equal(s.authority.cars.length,8);
    const hud=await d.p.locator('#view3d').innerText();assert.match(hud,/ONLINE · 2명 \+ AI 6대/);assert.doesNotMatch(hud,/증강 없는/);assert.match(hud,/8/);
    assert.equal(await d.p.locator('#o1-map .race-minimap__rival').count(),7);assert.equal(await d.p.locator('#o1-map .race-minimap__player').count(),1);
    assert.equal(await d.p.locator('#view3d-rear-mirror').isVisible(),true);assert.match(await d.p.locator('#o1-rival-input').innerText(),/^루키 드라이버 · /);await inside(d,'#view3d div, #view3d button, #view3d span');
  });
  // 미니맵의 원은 같은 장에 3D로 그린 상대 위치와 같다. 후방 거울은 같은 3D 차를 비춘다.
  const maps=await all(d=>d.p.evaluate(async()=>{
    const {buildMinimapGeometry}=await import('./js/ui/race-minimap.js'),{buildTrack}=await import('./js/sim/track.js'),g=buildMinimapGeometry(buildTrack((await (await fetch('./data/tracks.json')).json()).tracks['harbor-ring'])),out=[];let last='';
    for(let n=0;n<400&&out.length<4;n++){await new Promise(r=>setTimeout(r,16));const v=window.__agpO1.snapshot().view,key=v.others.map(o=>o.x).join();if(key===last)continue;last=key;
      out.push(v.others.map(o=>[document.querySelector('#o1-map [data-car-id="'+o.id+'"]').getAttribute('transform'),'translate('+g.x(o.x)+' '+g.y(o.y)+')']));}
    return out;}));
  for(const m of maps){assert.equal(m.length,4,'움직이는 네 장');for(const rows of m)for(const [shown,want] of rows)assert.equal(shown,want);}
  await lift();step('두 사람이 직접 출발했고 8대·미니맵·후방·순위가 보인다');
  // 완주까지: 두 사람 차를 기본 AI에 맡긴다. 규칙·물리·결과 계산은 실제 방 그대로다.
  const forward=async(run,done,what)=>{if(realtime)return until(done,what,12*60_000);
    for(;!['FINISHED','ABANDONED'].includes(run.phase)&&!done();await sleep(5)){hurry(run);for(let i=0;i<240&&run.phase==='RACING'&&!done();i++)run.step(performance.now());}assert.ok(done(),what);};
  // 3·5·7랩 선택: 서버 쪽에서 첫 카드로 마감을 앞당긴다 (시간 초과와 같은 결과)
  const hurry=run=>{if(run.phase==='PICK'&&!realtime)run.deadline=0;};
  const done=(d,what)=>until(async()=>/^완주! \d위/.test(await d.p.locator('#o1-finish-clock').innerText()),what);
  const said=(d,re,what)=>until(async()=>re.test(await d.p.locator('#o1-message').innerText()),what),label=(d,re,what)=>until(async()=>re.test(await d.p.locator('#o1-rival-input').innerText()),what);
  async function finish(run){
    const auto=()=>{for(const s of run.seats)if(s.send)setDriver(run.race,s.carId,run.ais.get(s.carId),{log:false});};
    auto();if(realtime){await until(()=>run.phase==='FINISHED','실제 시간 완주',12*60_000);return;}
    for(;!['FINISHED','ABANDONED'].includes(run.phase);await sleep(5)){hurry(run);if(run.phase==='RACING')auto();for(let i=0;i<240&&run.phase==='RACING';i++)run.step(performance.now());}
  }
  const table=d=>d.p.locator('#race-results tbody tr').evaluateAll(rows=>rows.map(r=>({car:r.dataset.car,cells:[...r.cells].map(c=>c.textContent)})));
  async function results(run){
    await all(d=>until(async()=>await d.p.locator('#race-results').isVisible(),'결과 화면'));const [a,b]=[await table(pc),await table(pad)],truth=run.result;
    assert.deepEqual(a.map(r=>[r.car,parseInt(r.cells[0]),...r.cells.slice(2)]),b.map(r=>[r.car,parseInt(r.cells[0]),...r.cells.slice(2)]),'두 화면이 같은 결과');
    assert.deepEqual(a.map(r=>r.car),truth.entries.map(e=>e.carId));assert.deepEqual(a.map(r=>Number(r.cells[5])),truth.entries.map(e=>e.points));
    assert.equal(a.reduce((n,r)=>n+Number(r.cells[5]),0),39);checkResult(run);
    // 완주한 차는 기록, 30초 안에 못 들어온 차는 '리타이어'. 최고 랩은 모두 있다.
    const time=/^\d+:\d\d\.\d{3}$/;truth.entries.forEach((e,i)=>{if(e.retired)assert.equal(a[i].cells[2],'리타이어');else assert.match(a[i].cells[2],time);assert.match(a[i].cells[4],time);});
    await all(d=>inside(d,'#race-results td, #race-results button'));
    await all(async d=>{for(const id of ['#race-results-retry','#o1-result-leave']){const r=await d.p.locator(id).boundingBox();assert.ok(r.y>=0&&r.y+r.height<=d.p.viewportSize().height,d.name+' '+id+' 밀지 않아도 보인다 '+JSON.stringify(r));}});return a;
  }
  // 조작이 없는 사람(PC): 10초 전 안내 → AI가 대신 운전 → 누르면 바로 돌려받음. 태블릿 차는 기본 AI에 맡긴다.
  const [padSeat,pcSeat]=['car-0','car-1'].map(id=>room.seats.find(s=>s.carId===id)),padCar=room.race.byId['car-0'],pcCar=room.race.byId['car-1'];
  await until(()=>!padSeat.pressing&&!pcSeat.pressing,'두 사람이 손을 뗐다');setDriver(room.race,'car-0',room.ais.get('car-0'),{log:false});
  await forward(room,()=>room.idleState(pcSeat)==='warn','안내 시각');await said(pc,/조작이 없어요 · \d+초 뒤 AI가 대신 운전해요/,'10초 전 안내');await photo(pc,'idle-warn');
  await forward(room,()=>pcSeat.auto,'AI가 넘겨받음');await said(pc,/AI가 대신 운전 중 · 조작하면 바로 돌려받아요/,'대신 운전 안내');await label(pad,/조작 없음 \(AI 운전\)/,'상대 화면 표시');await photo(pc,'idle-ai');
  await inside(pc,'#view3d div, #view3d button, #view3d span');
  await pc.p.keyboard.down('ArrowUp');await until(()=>pcCar.driver.type==='human'&&!pcSeat.auto,'바로 돌려받음');await until(async()=>await pc.p.locator('#o1-message').innerText()==='','안내가 사라짐');
  await pc.p.keyboard.up('ArrowUp');step('조작이 없으면 10초 전에 안내하고 AI가 몰다가, 누르면 바로 돌려준다');
  // 완주한 사람(태블릿)이 다른 앱에 17초 다녀온다. PC는 다시 손을 떼서 한참 뒤에 있다.
  await forward(room,()=>padCar.finished,'태블릿 완주');await done(pad,'완주 안내');await hide(pad,true);await until(()=>!padSeat.send,'완주 뒤 떠남');
  await label(pc,/· 완주$/,'상대 완주 표시');await sleep(17000);assert.equal(room.phase,'RACING');assert.equal(padSeat.out,false);
  assert.match(await pad.status(),/완주 기록은 그대로/);await hide(pad,false);await until(()=>padSeat.send,'15초가 지나도 돌아옴');await done(pad,'돌아온 뒤 완주 안내');
  step('완주한 뒤 17초 떠났다가 자동으로 돌아왔다. 기권이 아니다');
  await finish(room);assert.deepEqual(room.result.forfeits,[]);assert.equal(room.counters.results,1);const first=await results(room);
  await all(async d=>assert.doesNotMatch(await d.p.locator('#race-results').innerText(),/기권/));assert.ok(first.some(r=>r.car==='car-0')&&first.some(r=>r.car==='car-1'));await photo(pc,'result');await photo(pad,'result');
  step('10랩 완주'+(realtime?' (실제 시간)':' (서버 계산 빨리 감기)')+', 두 화면 결과 일치, 점수 합 39');
  // 3. 다시 경기
  const old=room.runId;await pc.press('#race-results-retry');await until(async()=>/상대가 다시 경기를/.test(await pad.p.locator('#o1-again-state').innerText()),'상대의 다시 경기 표시');
  assert.equal(room.runId,old);await pad.press('#race-results-retry');await until(()=>room.runId!==old&&room.phase==='LOBBY','대기실로 돌아옴');
  await all(d=>until(async()=>!await d.p.locator('#o1-ready').isDisabled(),'다시 준비'));await all(d=>d.press('#o1-ready'));await until(()=>room.phase==='PICK','새 경기');await picks();await until(()=>room.phase==='RACING','새 경기 출발');
  await all(d=>until(async()=>{const s=await d.shot();return s.phase==='RACING'&&s.authority?.go&&s.runId===room.runId&&s.view.rendered;},'두 번째 출발'));
  await all(async d=>assert.equal(await d.p.locator('#o1-lobby').isVisible(),false));
  await go();await all(d=>until(async()=>speed(await d.shot())>8,'두 번째 직접 가속'));await lift();step('같은 방에서 다시 경기 시작');
  // 4. 주행 중 끊김 → AI 대신 운전 → 돌아와 이어받기
  const seat=room.seats.find(s=>s.carId===room.seats.find(x=>x.carId==='car-0').carId),car=room.race.byId[seat.carId]; // 방을 만든 태블릿
  await hide(pad,true);await until(()=>!seat.send,'끊김');assert.equal(car.driver.type,'ai');
  await until(async()=>/끊김 \(AI 운전\)/.test(await pc.p.locator('#o1-rival-input').innerText()),'상대 끊김 표시');
  const from=car.session.car.x;await sleep(3000);assert.notEqual(car.session.car.x,from);
  await hide(pad,false);await until(()=>seat.send&&car.driver.type==='human','이어받음');await until(async()=>(await pad.shot()).phase==='RACING','주행 화면');
  await pad.finger('touchStart',[finger]);await until(async()=>(await pad.shot()).authority.cars.find(c=>c.id===seat.carId).input.throttle===1,'돌아온 뒤 직접 가속');await pad.finger('touchEnd',[finger]);
  step('끊긴 동안 AI가 몰고, 돌아온 뒤 이어받았다');
  // 5. 15초 초과 → 기권, 남은 사람은 끝까지
  await hide(pad,true);await until(()=>seat.out,'기권',25000);assert.equal(room.phase,'RACING');
  await until(async()=>/기권 \(AI 운전\)/.test(await pc.p.locator('#o1-rival-input').innerText()),'상대 기권 표시');await photo(pc,'forfeit');
  await hide(pad,false);await sleep(1000);assert.match(await pad.status(),/15초|기권/);await pad.press('#o1-reconnect').catch(()=>{});await until(async()=>/기권으로 처리/.test(await pad.status()),'기권 안내');
  await finish(room);await until(async()=>await pc.p.locator('#race-results').isVisible(),'기권 경기 결과');
  assert.ok((await table(pc)).some(r=>r.car==='car-0'&&/\(기권\)/.test(r.cells[1])));assert.match(await pc.p.locator('#o1-again-state').innerText(),/나갔어요/);assert.equal(await pc.p.locator('#race-results-retry').isDisabled(),true);
  await pc.press('#o1-result-leave');await pc.p.getByText('방에서 나왔습니다').waitFor();assert.ok(await pc.p.locator('#o1-create-grid').isVisible());
  step('15초 초과는 기권, AI가 완주, 남은 사람은 결과를 보고 나왔다');
  assert.deepEqual(errors,[]);console.log('PASS o1m-grid 1366×768 키보드 · 844×390 터치');
}catch(e){console.error(e.stack,errors);process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await server.close();}
