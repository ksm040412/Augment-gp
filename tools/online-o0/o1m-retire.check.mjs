// 온라인 30초 리타이어를 브라우저 2개로 본다: 카운트다운 문구와 자리, 끊김·복귀, 두 화면의 결과. 1366×768 + 844×390 터치, 667×320까지.
// 차 자리만 옮겨 완주 직전을 만든다. 판정·메시지·화면은 실제 코드다. 로컬 Chromium 결과이고 실기기 결과가 아니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {startO0Server} from './server.mjs';
import {place} from './o1m-place.mjs';
import {checkResult} from './o1m-result.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),shots=process.env.AGP_CAPTURES;if(shots)await mkdir(shots,{recursive:true});
const until=async(f,what,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(40);}throw Error('기다림 초과: '+what);};
const server=await startO0Server({seed:73}),base=server.url.replace('ws:','http:').replace(/\/$/,''),browsers=[],errors=[],step=m=>console.log('통과: '+m);
try{
  const make=async(options,touch)=>{
    const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});browsers.push(b);
    const c=await b.newContext(options),p=await c.newPage();p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base+'/online-o1.html?check=1&quality=fixed');await p.locator('#o1-create-grid').waitFor();
    return {p,name:touch?'pad':'pc',press:s=>touch?p.locator(s).tap():p.locator(s).click(),clock:()=>p.locator('#o1-finish-clock').evaluate(e=>e.checkVisibility()?[...e.children].map(c=>c.textContent).join('|'):'')};
  };
  const [pc,pad]=await Promise.all([make({viewport:{width:1366,height:768}},false),make({viewport:{width:844,height:390},hasTouch:true,isMobile:true},true)]),both=[pc,pad],all=f=>Promise.all(both.map(f));
  const photo=async(d,n)=>{if(shots)await d.p.screenshot({path:join(shots,n+'-'+d.name+'.png'),timeout:60000});};
  const hide=(d,v)=>d.p.evaluate(v=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));if(!v)dispatchEvent(new Event('pageshow'));},v);
  await pad.press('#o1-create-grid');const room=await until(()=>[...server.rooms.values()][0],'방');
  await pad.press('#o1-laps [data-laps="4"]');await until(()=>room.settings.laps===4,'4랩');await pc.p.locator('#o1-code').fill(room.code);await pc.press('#o1-join');await until(()=>room.seats.length===2,'두 사람');
  await all(d=>until(async()=>await d.p.locator('#o1-ready').isEnabled(),'준비 버튼',90000));await all(d=>d.press('#o1-ready'));await until(()=>room.phase==='PICK','선택');
  // 완주 직전에 세워 둔다. still 이면 계산이 멈춘다(배치 확인용).
  const held=new Set(room.order),real=room.step.bind(room);let still=false;
  room.step=now=>{if(still)return;if(room.phase==='PICK')room.deadline=0;if(room.race.tick>room.goTick+30)for(const id of held)place(room,id,30+12*room.order.indexOf(id));real(now);};
  await until(()=>room.seq===room.laps.length&&room.phase==='RACING','선택 끝');await all(async d=>assert.equal(await d.clock(),'','아직 시계가 없다'));
  const cross=id=>{held.delete(id);place(room,id,.3,35);};
  cross('car-3');await until(()=>room.race.byId['car-3'].finished,'AI 완주');await sleep(500);assert.equal(room.race.finishClock,undefined);await all(async d=>assert.equal(await d.clock(),'','AI 완주로는 시작하지 않는다'));
  cross('car-0');await until(()=>room.race.finishClock,'시계');await all(d=>until(async()=>/\d+초$|^\d+\|/.test(await d.clock()),'카운트다운'));still=true;await sleep(600);
  const left=()=>Math.ceil((room.race.finishClock.until-room.race.tick)/60),seconds=async d=>Number((await d.clock()).match(/(\d+)초$|^(\d+)\|/).slice(1).find(Boolean));
  assert.match(await pc.clock(),/^\d+\|.+ 완주 · 못 들어오면 리타이어$/);assert.match(await pad.clock(),/^완주! 2위\|남은 차 \d+초$/);assert.equal(await pad.p.locator('#o1-message').textContent(),'');
  await all(async d=>assert.ok(Math.abs(await seconds(d)-left())<=1,d.name+' '+await d.clock()+' '+left()));
  const fits=async(d,w,h)=>{await d.p.setViewportSize({width:w,height:h});await sleep(1200);await photo(d,'clock-'+w+'x'+h);assert.deepEqual(await d.p.evaluate(()=>{
    const e=document.getElementById('o1-finish-clock'),r=e.getBoundingClientRect(),out=[];if(!r.width||r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)out.push('화면 밖');if(e.scrollWidth>e.clientWidth+1)out.push('잘림');
    for(const q of document.querySelectorAll('.strip,.instruments,#o1-message,#o1-map,#o1-rear,#pads button,.ag06-timing,.ag06-telemetry')){const b=q.getBoundingClientRect();if(q.checkVisibility()&&b.width&&Math.min(b.right,r.right)-Math.max(b.left,r.left)>1&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1)out.push('겹침 '+(q.id||q.className));}return out;}),[],d.name+' '+w+'×'+h);};
  for(const [w,h] of [[844,390],[667,320]])await fits(pad,w,h);await pad.p.setViewportSize({width:844,height:390});for(const [w,h] of [[1366,768],[1024,768]])await fits(pc,w,h);await pc.p.setViewportSize({width:667,height:320});await sleep(300);for(const [w,h] of [[844,390],[667,320]])await fits(pc,w,h);await pc.p.setViewportSize({width:1366,height:768});
  step('사람이 들어오자 두 화면에 이유와 남은 시간이 나오고, 두 역할 모두 휴대폰과 PC 크기에서 가리거나 잘리지 않는다');
  // 끊김과 복귀
  still=false;await hide(pc,true);await until(()=>!room.seats[1].send,'떠남');await hide(pc,false);await until(()=>room.seats[1].send,'돌아옴');
  await until(async()=>/리타이어/.test(await pc.clock()),'돌아온 뒤 카운트다운');still=true;await sleep(600);assert.ok(Math.abs(await seconds(pc)-left())<=1);assert.ok(left()>0,'아직 30초 전');still=false;
  step('카운트다운 중 끊겼다 돌아와도 같은 시계를 본다');
  for(;room.phase==='RACING';await sleep(5))for(let i=0;i<60&&room.phase==='RACING';i++)room.step(performance.now());
  const truth=checkResult(room);assert.equal(truth.entries.filter(e=>e.retired).length,6);await all(d=>until(()=>d.p.locator('#race-results').isVisible(),'결과'));
  const rows=await all(d=>d.p.locator('#race-results tbody tr').evaluateAll(n=>n.map(r=>[r.dataset.car,...[...r.cells].filter((_,i)=>i!==1).map(c=>c.textContent.replace('YOU',''))])));
  assert.deepEqual(rows[0],rows[1],'두 화면이 같은 결과');assert.deepEqual(rows[0].map(r=>[r[0],Number(r[1]),Number(r[5])]),truth.entries.map(e=>[e.carId,e.rank,e.points]));
  truth.entries.forEach((e,i)=>{const [,,time,gap,best]=rows[0][i];assert.match(best,/^\d+:\d\d\.\d{3}$/);if(e.retired)assert.deepEqual([time,gap],['리타이어','—']);else assert.match(time,/^\d+:\d\d\.\d{3}$/);});
  assert.match(await pc.p.locator('#race-results-summary').innerText(),/^내 차 \d위 · 리타이어 · [1-6]점$/);assert.equal(await pc.p.locator('.result-rank-label').innerText(),'리타이어');assert.doesNotMatch(await pad.p.locator('#race-results-summary').innerText(),/리타이어/);
  assert.match(await pad.p.locator('#race-results-extra').textContent(),/리타이어/);await all(async d=>{assert.equal(await d.clock(),'');await photo(d,'result');
    const wide=await d.p.evaluate(()=>[...document.querySelectorAll('#race-results td,#race-results .result-rank-label,#race-results .result-time')].filter(e=>e.checkVisibility()&&e.scrollWidth>e.clientWidth+1).map(e=>e.className+' '+e.textContent));assert.deepEqual(wide,[],d.name+' 글자 잘림');});
  step('30초가 지나 6대가 리타이어, 두 화면이 서버와 같은 순위·점수·최고 랩을 보인다');
  await all(d=>d.press('#race-results-retry'));await until(()=>room.phase==='LOBBY','대기실');assert.equal(room.race.finishClock,undefined);await all(async d=>assert.equal(await d.clock(),''));
  assert.deepEqual(errors,[]);step('다시 경기에는 시계가 남지 않는다');
}finally{await Promise.allSettled(browsers.map(b=>b.close()));await server.close?.();process.exitCode??=0;}
process.exit(process.exitCode);
