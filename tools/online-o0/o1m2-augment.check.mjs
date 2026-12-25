// M2-1 확인: 브라우저 2개로 8대 증강 전체 흐름. 출발 전 선택 → 상세·리롤 → 상대 대기 → 주행 중 카드·발동·상대 카드 → 3랩 선택(시간 초과·끊김) → 완주 → 결과의 조합 → 다시 경기.
// 1366×768 키보드(PC) + 844×390 터치(태블릿). 로컬 Chromium(소프트웨어 렌더링) 결과이고 실기기·실제 인터넷·FPS 결과가 아니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {setDriver} from '../../js/sim/race.js';
import {augmentationView} from '../../js/sim/augment.js';
import {applyDamage,damageOf} from '../../js/sim/damage.js';
import {startO0Server} from './server.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const until=async(f,what,ms=40000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(50);}throw Error('기다림 초과: '+what);};
const server=await startO0Server({seed:73}),base=server.url.replace('ws:','http:').replace(/\/$/,''),browsers=[],errors=[],shots=process.env.AGP_CAPTURES;
if(shots)await mkdir(shots,{recursive:true});
const step=m=>console.log('통과: '+m),O='#race-augment-overlay ';
try{
  const make=async(options,touch)=>{
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const context=await b.newContext(options),p=await context.newPage();p.setDefaultTimeout(40000);
    p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))errors.push('외부 요청 '+r.url());});
    const d={p,touch,name:touch?'pad':'pc',shot:()=>p.evaluate(()=>window.__agpO1?.snapshot()),press:s=>touch?p.locator(s).tap():p.locator(s).click(),open:()=>p.locator('#race-augment-overlay').isVisible(),
      cards:()=>p.locator(O+'.card').evaluateAll(n=>n.map(e=>e.dataset.cardId)),status:()=>p.locator(O+'.status').innerText(),notice:()=>p.locator(O+'#notice').innerText()};
    await p.goto(base+'/online-o1.html?check=1');await p.locator('#o1-create-grid').waitFor();return d;
  };
  const [pc,pad]=await Promise.all([make({viewport:{width:1366,height:768}},false),make({viewport:{width:844,height:390},hasTouch:true,isMobile:true},true)]),both=[pc,pad],all=f=>Promise.all(both.map(f));
  const photo=async(d,n)=>{if(shots)await d.p.screenshot({path:join(shots,n+'-'+d.name+'.png'),timeout:60000});};
  const hide=(d,v)=>d.p.evaluate(v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)dispatchEvent(new Event('pageshow'));},v);
  await pad.press('#o1-create-grid');const code=await until(async()=>(await pad.p.locator('#o1-room-code').innerText()).match(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/)?.[0].replace('-',''),'방 코드'),room=server.rooms.get(code);
  await pc.p.locator('#o1-code').fill(code);await pc.press('#o1-join');await until(()=>room.seats.length===2,'두 번째 사람');
  await pad.press('#o1-laps [data-laps="10"]');await all(d=>until(async()=>/10랩/.test(await d.p.locator('#o1-mode').innerText()),'10랩'));
  await all(async d=>{assert.match(await d.p.locator('#o1-mode').innerText(),/2명 \+ AI 6대 · 하버 링 · 10랩 · 증강 4장/);assert.doesNotMatch(await d.p.locator('body').innerText(),/증강 없는/);});
  await all(d=>until(async()=>!await d.p.locator('#o1-ready').isDisabled(),'준비 버튼'));await all(d=>d.press('#o1-ready'));
  // 1. 출발 전 선택
  await all(d=>until(d.open,'선택 창'));assert.equal(room.phase,'PICK');await all(async d=>{assert.equal(await d.p.locator('#o1-lobby').isVisible(),false);assert.match(await d.status(),/남은 \d+초 · 상대 선택 중/);});
  const seat=d=>room.seats.find(s=>s.carId===(d===pad?'car-0':'car-1')),offer=d=>room.deck.cars[seat(d).carId].offer.candidates;
  await all(async d=>assert.deepEqual(await d.cards(),[...offer(d)]));await sleep(600);await photo(pc,'pick');await photo(pad,'pick');
  await all(async d=>{const box=await d.p.locator(O+'.app button').evaluateAll(n=>n.filter(e=>e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();return [e.id||e.className,r.left,r.top,r.right,r.bottom];})),v=d.p.viewportSize();
    for(const [id,l,t,r,b] of box)assert.ok(l>=-1&&t>=-1&&r<=v.width+1&&b<=v.height+1,d.name+' '+id+' 화면 밖 '+[l,t,r,b]);});
  // 그리드 계약 문구: 두 사람 모두 자기 출발 순위(태블릿 8위, PC 7위)로 보인다. 카드 앞면·상세·읽어 주는 이름 모두
  const deck=room.deck;for(const [d,id,rank] of [[pad,'car-0',8],[pc,'car-1',7]]){
    const c=room.deck.cars[id];room.deck={...room.deck,cars:{...room.deck.cars,[id]:{...c,offer:{...c.offer,candidates:['L03',...c.offer.candidates.filter(x=>x!=='L03')].slice(0,3)}}}};room.sendOffer(seat(d));
    await until(async()=>(await d.cards())[0]==='L03','그리드 계약 후보');const card=d.p.locator(O+'[data-card-id=L03]');
    assert.match(await card.innerText(),new RegExp('출발 전 '+rank+'위 → 3위'));assert.match(await card.getAttribute('aria-label'),new RegExp('출발 전 '+rank+'위에서 3위로'));
    await d.press(O+'[data-pick="0"]');await d.press(O+'#detail');assert.match(await d.p.locator(O+'#dialog').innerText(),new RegExp('출발 전 '+rank+'위에서 3위로[^]*먼저 확정한 사람이 3위'));await photo(d,'grid-contract');
    await d.p.keyboard.press('Escape');room.deck={...room.deck,cars:{...room.deck.cars,[id]:deck.cars[id]}};room.sendOffer(seat(d));await until(async()=>JSON.stringify(await d.cards())===JSON.stringify(offer(d)),'원래 후보');
  }
  // 태블릿: 리롤 연타. 한 번 누를 때마다 서버가 확정한 카드로 바뀐다
  const first=await pad.cards();await pad.press(O+'[data-roll="0"]');await until(async()=>(await pad.cards())[0]!==first[0],'리롤 반영');assert.deepEqual(await pad.cards(),[...offer(pad)]);
  const rollBox=await pad.p.locator(O+'[data-roll="1"]').boundingBox();for(let i=0;i<5;i++)await pad.p.touchscreen.tap(rollBox.x+rollBox.width/2,rollBox.y+rollBox.height/2);
  await until(async()=>JSON.stringify(await pad.cards())===JSON.stringify(offer(pad))&&/^\d/.test(await pad.p.locator(O+'#remaining').innerText()),'연타 뒤 일치');await sleep(500);
  assert.equal(Number((await pad.p.locator(O+'#remaining').innerText())[0]),room.deck.cars['car-0'].remainingRerolls);assert.ok(room.deck.cars['car-0'].remainingRerolls>=0);assert.equal(room.deck.cars['car-1'].remainingRerolls,4);
  // PC: 키보드로 고르고 상세를 본 뒤 확정
  await pc.p.keyboard.press('Digit2');await pc.press(O+'#detail');await pc.p.locator(O+'#detail-title').waitFor();await photo(pc,'detail');await pc.p.keyboard.press('Escape');
  const mine=offer(pc)[1];await pc.press(O+'#confirm');await until(()=>room.decisions.has('car-1'),'PC 선택');
  await until(async()=>/상대를 기다리고/.test(await pc.p.locator(O+'#preview').innerText()),'대기 안내');await until(async()=>/상대 선택 완료/.test(await pad.status()),'상대 완료 표시');
  assert.ok(await pc.p.locator(O+'#confirm').isDisabled());assert.ok(await pc.p.locator(O+'[data-roll="0"]').isDisabled());await photo(pc,'waiting');
  assert.equal(JSON.stringify(await pad.shot()).includes('"rivalCards":[]'),true,'상대가 무엇을 골랐는지는 아직 모른다');
  const chosen=offer(pad)[2];await pad.press(O+'[data-pick="2"]');await pad.press(O+'#confirm');await until(()=>room.phase==='RACING','출발 신호');
  await all(d=>until(async()=>!await d.open(),'선택 창 닫힘'));
  await all(d=>until(async()=>(await d.shot()).cards.length===1,'보유 카드'));assert.equal((await pad.shot()).cards[0].id,chosen);assert.equal((await pc.shot()).cards[0].id,mine);
  assert.deepEqual((await pad.shot()).rivalCards,[mine]);assert.deepEqual((await pc.shot()).rivalCards,[chosen]);
  step('출발 전 선택: 카드 모양·상세·리롤 연타·상대 완료 표시·대기, 재개 뒤 상대 카드 공개');
  // 2. 주행 중 표시. 카드를 정해 두고(효과가 자주 켜지는 카드) 실제 확정 절차를 거친다
  await all(d=>until(async()=>{const s=await d.shot();return s.authority?.go&&s.view?.rendered;},'출발 신호'));
  const auto=()=>{for(const s of room.seats)if(s.send)setDriver(room.race,s.carId,room.ais.get(s.carId),{log:false});};auto();
  const forward=async(done,what)=>{for(;!done()&&!['FINISHED','ABANDONED'].includes(room.phase);await sleep(5))for(let i=0;i<120&&!done()&&room.phase==='RACING';i++)room.step(performance.now());assert.ok(done(),what);};
  await sleep(1500);await all(async d=>{assert.equal(await d.p.locator('.ag06-owned-badge').count(),1);assert.match(await d.p.locator('#o1-rival-cards').getAttribute('aria-label'),/상대가 장착한 증강/);});await photo(pc,'race1');await photo(pad,'race1');
  // 3. 3랩: 태블릿은 끊기고 PC는 시간을 넘긴다
  await forward(()=>room.phase==='PICK','3랩 선택');assert.equal(room.seq,2);await all(d=>until(d.open,'두 번째 선택 창'));
  const force=(id,card)=>{const c=room.deck.cars[id],s=room.seats.find(x=>x.carId===id);room.deck={...room.deck,cars:{...room.deck.cars,[id]:{...c,offer:{...c.offer,candidates:[card,...c.offer.candidates.filter(x=>x!==card)].slice(0,3)}}}};if(s.send)room.sendOffer(s);};
  // 긴급 정비: 앞날개를 부순 상태로 만들고(검사용) 화면에서 리롤 1회로 고친다. 후보는 그대로다
  applyDamage(room.race,'car-1','frontWing',50);room.sendOffer(room.seats.find(s=>s.carId==='car-1'));await pc.p.locator(O+'#repair-offer').waitFor();
  const hurt=damageOf(room.race,'car-1').parts.frontWing,rolls=room.deck.cars['car-1'].remainingRerolls,kept=await pc.cards();
  await pc.press(O+'#repair-offer');await pc.press(O+'#repair-apply');await until(()=>damageOf(room.race,'car-1').parts.frontWing<hurt,'정비 반영');
  await until(async()=>Number((await pc.p.locator(O+'#remaining').innerText())[0])===rolls-1,'리롤 1회 차감');assert.deepEqual(await pc.cards(),kept);await photo(pc,'repair');
  const tick=room.race.tick,want=offer(pad)[0];await hide(pad,true);await until(()=>!room.seats[0].send,'끊김');await until(async()=>/상대 연결 끊김/.test(await pc.status()),'상대 끊김 표시');
  await sleep(1500);await hide(pad,false);await until(()=>room.seats[0].send,'돌아옴');await until(pad.open,'돌아와도 선택 창');assert.deepEqual(await pad.cards(),[...offer(pad)]);
  await until(()=>room.phase==='RESUME','시간 초과로 확정',26000);assert.equal(room.race.tick,tick,'멈춘 동안 계산이 흐르지 않는다');assert.equal(augmentationView(room.race,'car-0').cards[1].id,want);
  await until(async()=>/재개 \d/.test(await pc.p.locator('#o1-message').innerText()),'3초 카운트다운');await photo(pc,'resume');await until(()=>room.phase==='RACING','재개');
  await all(d=>until(async()=>(await d.shot()).cards.length===2,'카드 두 장'));auto();step('3랩: 모두 멈춤, 끊겼다 돌아와도 같은 후보, 시간 초과는 첫 카드, 3초 뒤 재개');
  // 4. 5랩: 발동이 잦은 카드로 알림을 본다. 7랩: 시너지 완성
  const seen={pc:'',pad:''};
  for(const [seq,a,b] of [[3,'C09','L02'],[4,'C07','C16']]){
    await forward(()=>room.phase==='PICK'&&room.seq===seq,seq+'번째 선택');await all(d=>until(d.open,'선택 창'));
    for(const [id,c] of [['car-0',a],['car-1',b]])if(!room.deck.cars[id].owned.includes(c))force(id,c);
    await all(d=>until(async()=>JSON.stringify(await d.cards())===JSON.stringify(offer(d)),'후보 일치'));
    await pad.press(O+'[data-pick="0"]');await pc.p.keyboard.press('Digit1');await pad.press(O+'#confirm');await pc.press(O+'#confirm');await until(()=>room.phase==='RACING','재개');auto();
    for(let i=0;i<24;i++){await all(async d=>{seen[d.name]+=await d.p.locator('.ag07-augment-notice').innerText().catch(()=>'')+'|';});await sleep(200);if(i===8){await photo(pc,'race'+seq);await photo(pad,'race'+seq);}}
  }
  console.log('알림',JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k,v])=>[k,[...new Set(v.split('|').map(x=>x.replace(/\s+/g,' ').replace(/[\d.]+초/,'n초')).filter(Boolean))].slice(0,8)]))));
  assert.ok(Object.values(seen).some(v=>v.replace(/\|/g,'').length>3),'발동 알림이 보였다');
  await all(async d=>{const s=await d.shot(),view=augmentationView(room.race,s.carId);assert.deepEqual(s.cards.map(c=>c.id),view.cards.map(c=>c.id));assert.equal(await d.p.locator('.ag06-owned-badge').count(),4);
    const over=await d.p.evaluate(()=>{const r=e=>e.getBoundingClientRect(),hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1,dock=r(document.querySelector('.ag06-owned-dock'));
      return [...document.querySelectorAll('#o1-controls button')].filter(b=>hit(r(b),dock)).map(b=>b.dataset.control).concat(hit(r(document.querySelector('.instruments')),r(document.querySelector('.strip')))?['위쪽 줄']:[]);});assert.deepEqual(over,[],d.name+' 겹침');});
  step('5·7랩: 보유 카드 네 장, 발동 알림, 서버와 같은 카드');
  // 5. 완주·결과·다시 경기
  await forward(()=>room.phase==='FINISHED','완주');await all(d=>until(()=>d.p.locator('#race-results').isVisible(),'결과'));
  await all(async d=>{await d.press('.race-results-switch');const rows=await d.p.locator('.race-results-augment-car').evaluateAll(n=>n.map(e=>[e.dataset.carId,[...e.querySelectorAll('.race-results-augment-chip')].map(c=>c.dataset.cardId)]));
    assert.deepEqual(rows,room.result.entries.map(e=>[e.carId,[...e.augments]]));});await photo(pc,'result');await photo(pad,'result');
  assert.equal(room.result.entries.reduce((n,e)=>n+e.points,0),39);
  await all(d=>d.press('#race-results-retry'));await until(()=>room.phase==='LOBBY','대기실');await all(d=>until(async()=>!await d.p.locator('#o1-ready').isDisabled(),'다시 준비'));await all(d=>d.press('#o1-ready'));await until(()=>room.phase==='PICK','다시 경기 선택');await all(d=>until(d.open,'새 선택 창'));
  await all(async d=>{const s=await d.shot();assert.deepEqual(s.cards,[]);assert.deepEqual(s.rivalCards,[]);assert.match(await d.p.locator(O+'#remaining').innerText(),/^4/);});
  // 선택 중 나가기 안내
  await pad.press(O+'#leave');assert.match(await pad.p.locator(O+'#dialog').innerText(),/기권/);await pad.p.getByRole('button',{name:'방 나가기'}).tap();await pad.p.getByText('방에서 나왔습니다').waitFor();assert.equal(await pad.open(),false);
  await pc.p.keyboard.press('Digit1');await pc.press(O+'#confirm');await until(()=>room.phase==='RACING','남은 사람은 기다리지 않는다');
  step('완주, 8대 조합 표시, 다시 경기는 처음부터, 선택 중 나가기');
  assert.deepEqual(errors,[]);console.log('PASS o1m2-augment 1366×768 키보드 · 844×390 터치');
}catch(e){console.error(e.stack,errors);process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await server.close();}
