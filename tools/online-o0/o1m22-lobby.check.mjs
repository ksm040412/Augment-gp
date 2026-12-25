// M2-2 확인: 브라우저 2개로 서킷·길이 선택. 방장 변경 → 상대 화면 → 준비 해제 → 두 기기 불러오기 → 주행 → 선택 중·주행 중 재접속 → 완주 → 대기실에서 다시 바꾸기 → 방장 나가기.
// 1366×768 마우스·키보드(PC, 참가자) + 844×390 터치(태블릿, 방장). 로컬 Chromium(소프트웨어 렌더링) 결과이고 실기기·실제 인터넷·FPS 결과가 아니다.
// 서킷 10곳을 모두 열어 보기: node o1m22-lobby.check.mjs circuits
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {setDriver} from '../../js/sim/race.js';
import {ONLINE_COURSES,courseName} from '../../js/online/o1-settings.js';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const until=async(f,what,ms=90000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const server=await startO0Server({seed:73}),base=server.url.replace('ws:','http:').replace(/\/$/,''),browsers=[],errors=[],shots=process.env.AGP_CAPTURES;
if(shots)await mkdir(shots,{recursive:true});
const step=m=>console.log('통과: '+m),tour=process.argv[2]==='circuits';
try{
  const make=async(options,touch)=>{
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const p=await (await b.newContext(options)).newPage();p.setDefaultTimeout(90000);
    p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    p.on('request',r=>{if(!r.url().startsWith(base)&&!/^(data|blob):/.test(r.url()))errors.push('외부 요청 '+r.url());});
    const d={p,name:touch?'pad':'pc',shot:()=>p.evaluate(()=>window.__agpO1?.snapshot()),press:s=>touch?p.locator(s).tap():p.locator(s).click(),text:s=>p.locator(s).innerText(),off:s=>p.locator(s).isDisabled(),
      on:()=>p.locator('#o1-setup [aria-pressed=true]').evaluateAll(n=>n.map(b=>b.dataset.track??b.dataset.laps).join())};
    await p.goto(base+'/online-o1.html?check=1');await p.locator('#o1-create-grid').waitFor();return d;
  };
  const [pc,pad]=await Promise.all([make({viewport:{width:1366,height:768}},false),make({viewport:{width:844,height:390},hasTouch:true,isMobile:true},true)]),both=[pc,pad],all=f=>Promise.all(both.map(f));
  const photo=async(d,n)=>{if(shots)await d.p.screenshot({path:join(shots,n+'-'+d.name+'.png'),timeout:60000});};
  const hide=(d,v)=>d.p.evaluate(v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)dispatchEvent(new Event('pageshow'));},v);
  const seat=d=>room.seats.find(s=>s.carId===(d===pad?'car-0':'car-1'));
  // 설정·준비·나가기 버튼이 밀지 않아도 화면 안에 있고 서로 겹치지 않는다.
  const fits=async d=>{const v=d.p.viewportSize(),rows=await d.p.locator('#o1-lobby button').evaluateAll(n=>n.filter(e=>e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();return [e.id||e.textContent,r.left,r.top,r.right,r.bottom,e.scrollWidth>e.clientWidth+1];}));
    for(const [i,[id,l,t,r,b,cut]] of rows.entries()){assert.ok(l>=0&&t>=0&&r<=v.width+.5&&b<=v.height+.5,d.name+' '+id+' 화면 밖 '+[l,t,r,b]);assert.equal(cut,false,d.name+' '+id+' 글자 잘림');
      for(const [id2,l2,t2,r2,b2] of rows.slice(i+1))assert.ok(l2>=r-.5||l>=r2-.5||t2>=b-.5||t>=b2-.5,d.name+' 겹침 '+id+' / '+id2);}};
  const loaded=(id,laps)=>until(()=>room.settings.trackId===id&&room.settings.laps===laps&&room.seats.every(s=>s.loaded),id+' 두 기기 불러오기');
  await pad.press('#o1-create-grid');const code=await until(async()=>(await pad.text('#o1-room-code')).match(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/)?.[0].replace('-',''),'방 코드'),room=server.rooms.get(code);
  await pc.p.locator('#o1-code').fill(code);await pc.press('#o1-join');await until(()=>room.seats.length===2,'두 번째 사람');
  await all(async d=>{assert.equal(await d.p.locator('#o1-courses button').count(),10);assert.equal(await d.p.locator('#o1-laps button').count(),3);assert.equal(await d.on(),'harbor-ring,7');});
  assert.equal(await pad.text('#o1-seat'),'방장');assert.equal(await pc.text('#o1-seat'),'참가자');assert.equal(await pc.p.locator('#o1-setup button:enabled').count(),0,'참가자는 누를 수 없다');
  assert.match(await pc.text('#o1-setup'),/방장이 골라요/);
  if(tour){
    // 3D 장면을 열고, 불러온 서킷이 고른 서킷이고, 첫 장면이 그려지는지. 주행은 아래 기본 검사가 본다
    for(const c of ONLINE_COURSES){
      if(c.id!=='harbor-ring')await pad.press('#o1-courses [data-track='+c.id+']');
      await loaded(c.id,7);const s=await Promise.all(both.map(d=>d.shot()));
      for(const [i,d] of both.entries()){assert.ok(s[i].view.rendered);assert.equal(await d.on(),c.id+',7');assert.ok((await d.text('#o1-online-state')).startsWith(c.ko));assert.match(await d.text('#o1-mode'),new RegExp(c.ko));}
      if(shots)await all(async d=>{await d.p.evaluate(()=>{document.getElementById('o1-lobby').style.visibility='hidden';});await photo(d,'circuit-'+c.id);await d.p.evaluate(()=>{document.getElementById('o1-lobby').style.visibility='';});});
      step(c.ko+' 두 화면에서 열림');
    }
  }else{
    // 1. 준비한 뒤 설정이 바뀌면 두 사람의 준비가 풀린다
    await loaded('harbor-ring',7);await until(async()=>!await pc.off('#o1-ready'),'준비 버튼');await photo(pad,'lobby');await photo(pc,'lobby');await all(fits);
    await pc.press('#o1-ready');await until(()=>seat(pc).ready,'PC 준비');await until(async()=>/상대[^]*준비 완료/.test(await pad.text('#o1-seats')),'준비 표시');
    await pad.press('#o1-laps [data-laps="4"]');await until(async()=>await pc.on()==='harbor-ring,4','길이가 바로 보임');assert.equal(seat(pc).ready,false);await until(async()=>/나[^]*준비 전[^]*상대/.test(await pc.text('#o1-seats')),'준비가 풀림');await until(async()=>!await pc.off('#o1-ready'),'다시 준비할 수 있음');
    await pc.press('#o1-ready');await until(()=>seat(pc).ready,'PC 다시 준비');
    // 여러 서킷을 빠르게 넘겨도 마지막 것만 남는다
    for(const id of ['salt-run','red-quarry','crescent-bay'])await pad.press('#o1-courses [data-track='+id+']');
    await until(async()=>await pc.on()==='crescent-bay,4','마지막 서킷이 보임');assert.equal(seat(pc).ready,false);assert.equal(await pc.off('#o1-ready'),true,'불러오는 동안 준비할 수 없다');
    await until(async()=>/불러오는 중/.test(await pc.text('#o1-seats')),'불러오는 중 표시');await photo(pc,'loading');
    await loaded('crescent-bay',4);await all(d=>until(async()=>!await d.off('#o1-ready'),'준비 버튼'));assert.equal(room.phase,'LOBBY');
    await all(async d=>assert.match(await d.text('#o1-mode'),/크레센트 베이 · 4랩 · 증강 2장/));await photo(pad,'chosen');await photo(pc,'chosen');await all(fits);
    step('방장이 바꾸면 바로 보이고 준비가 풀리며, 두 기기가 다 불러온 뒤에만 준비할 수 있다');
    // 2. 출발. 선택 중에 끊겼다 돌아온다
    const O='#race-augment-overlay ',open=d=>d.p.locator('#race-augment-overlay').isVisible();
    const cards=d=>d.p.locator(O+'.card').evaluateAll(n=>n.map(e=>e.dataset.cardId)),offer=d=>[...room.deck.cars[seat(d).carId].offer.candidates];
    const back=async d=>{await hide(d,true);await until(()=>!seat(d).send,'끊김');await sleep(1200);await hide(d,false);await until(()=>seat(d).send,'돌아옴');};
    const take=async()=>{await all(d=>until(()=>open(d),'선택 창'));await all(async d=>{await d.press(O+'[data-pick="0"]');await d.press(O+'#confirm');});};
    await all(d=>d.press('#o1-ready'));await all(d=>until(()=>open(d),'선택 창'));assert.equal(room.phase,'PICK');assert.equal(room.race.laps,4);
    await all(async d=>assert.match(await d.text(O+'#remaining'),/^2/));await back(pc);await until(()=>open(pc),'돌아와도 선택 창');assert.deepEqual(await cards(pc),offer(pc));await photo(pad,'pick');
    await take();await all(d=>until(async()=>{const s=await d.shot();return s.phase==='RACING'&&s.authority?.go&&s.view?.rendered;},'출발'));
    await all(async d=>{assert.match((await d.text('#view3d')).replace(/\s+/g,' '),/1 ?\/ ?4/);assert.equal(await d.p.locator('#o1-map .race-minimap__rival').count(),7);assert.ok((await d.text('#o1-online-state').catch(()=>'크레센트 베이')).startsWith('크레센트 베이'));});
    const auto=()=>{for(const s of room.seats)if(s.send)setDriver(room.race,s.carId,room.ais.get(s.carId),{log:false});};auto();await sleep(4000);await photo(pc,'race');await photo(pad,'race');
    // 3. 주행 중 재접속
    await back(pad);await until(async()=>{const s=await pad.shot();return s.phase==='RACING'&&s.view?.rendered&&s.authority;},'주행 화면으로 돌아옴');assert.equal(room.settings.trackId,'crescent-bay');auto();
    const forward=async(done,what)=>{for(;!done()&&!['FINISHED','ABANDONED'].includes(room.phase);await sleep(5))for(let i=0;i<120&&!done()&&room.phase==='RACING';i++)room.step(performance.now());assert.ok(done(),what);};
    await forward(()=>room.phase==='PICK','3랩 선택');assert.equal(room.seq,2);await all(d=>until(()=>open(d),'두 번째 선택 창'));await back(pad);await until(()=>open(pad),'선택 창');assert.deepEqual(await cards(pad),offer(pad));
    await take();await until(()=>room.phase==='RACING','재개');auto();await forward(()=>room.phase==='FINISHED','완주');step('선택 중과 주행 중에 끊겼다 돌아와도 같은 서킷·4랩, 증강 2장으로 완주');
    await all(d=>until(()=>d.p.locator('#race-results').isVisible(),'결과'));
    await all(async d=>{const rows=await d.p.locator('#race-results tbody tr').evaluateAll(n=>n.map(r=>[r.dataset.car,Number(r.cells[5].textContent)]));assert.deepEqual(rows,room.result.entries.map(e=>[e.carId,e.points]));assert.equal(rows.reduce((n,r)=>n+r[1],0),39);
      assert.ok(room.result.entries.every(e=>e.augments.length===2));});await photo(pc,'result');
    // 4. 다시 경기 → 설정을 유지한 대기실 → 서킷·길이 변경 → 새 경기
    await all(d=>d.press('#race-results-retry'));await until(()=>room.phase==='LOBBY','대기실');await all(d=>until(async()=>await d.on()==='crescent-bay,4','설정 유지'));await loaded('crescent-bay',4);await photo(pad,'rematch');await all(fits);
    await pad.press('#o1-courses [data-track=harbor-ring]');await pad.press('#o1-laps [data-laps="7"]');await loaded('harbor-ring',7);await all(d=>until(async()=>!await d.off('#o1-ready'),'준비 버튼'));await all(d=>d.press('#o1-ready'));
    await all(d=>until(()=>open(d),'새 선택 창'));await all(async d=>{assert.match(await d.text(O+'#remaining'),/^3/);assert.deepEqual(await cards(d),offer(d));assert.deepEqual((await d.shot()).cards,[]);});await take();
    await all(d=>until(async()=>{const s=await d.shot();return s.phase==='RACING'&&s.authority?.go&&s.view?.rendered;},'두 번째 출발'));await all(async d=>assert.match((await d.text('#view3d')).replace(/\s+/g,' '),/1 ?\/ ?7/));
    assert.ok(await pc.p.locator('#race-augment-overlay').count()===1,'옛 선택 창이 남지 않는다');step('다시 경기는 설정을 유지한 대기실로 가고, 바꾼 서킷·길이로 새로 출발한다');
    await all(d=>d.press('#o1-camera'));auto();await forward(()=>room.phase==='PICK','선택');await take();await until(()=>room.phase==='RACING','재개');auto();await forward(()=>room.phase==='PICK','선택');await take();await until(()=>room.phase==='RACING','재개');auto();await forward(()=>room.phase==='FINISHED','완주');
    // 5. 대기실에서 방장이 나가면 남은 사람이 방장
    await all(d=>until(()=>d.p.locator('#race-results').isVisible(),'결과'));await all(d=>d.press('#race-results-retry'));await until(()=>room.phase==='LOBBY','대기실');await until(async()=>await pad.p.locator('#o1-leave').isVisible(),'나가기');await pad.press('#o1-leave');
    await until(async()=>await pc.text('#o1-seat')==='방장','방장 넘겨받음');assert.match(await pc.text('#o1-status'),/내가 방장/);await pc.press('#o1-laps [data-laps="4"]');await until(()=>room.settings.laps===4,'새 방장이 바꿈');await until(async()=>/1 ?\/ ?4/.test((await pc.text('#view3d')).replace(/\s+/g,' ')),'길이만 바꿔도 계기판의 랩 수가 맞음',15000);await photo(pc,'new-host');
    step('방장이 나가면 남은 사람('+courseName(room.settings.trackId)+' 방)이 방장이 되어 바꿀 수 있다');
  }
  assert.deepEqual(errors,[]);console.log('PASS o1m22-lobby 1366×768 · 844×390'+(tour?' 서킷 10곳':''));
}catch(e){console.error(e.stack,errors);if(shots)for(const [i,b] of browsers.entries())await b.contexts()[0]?.pages()[0]?.screenshot({path:join(shots,'fail-'+i+'.png')}).catch(()=>{});process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await server.close();}
