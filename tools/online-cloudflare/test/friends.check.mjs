// M3-1: 공식 게임 주소(https://ksm040412.github.io/Augment-gp/)와 다른 주소의 온라인 서버를 그대로 흉내 내 두 화면으로 본다.
// 게임 파일은 저장소에서, 서버는 로컬 workerd에서 준다. 실제 인터넷·iPhone·iPad·사지방 PC 결과가 아니다.
//   node test/friends.check.mjs [play|wait|refuse|closed]   (없으면 모두. closed는 서버를 끄므로 마지막)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { KEY, bundle, here, startOnline } from './helpers.mjs';
import { LIMITS } from '../src/limits.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(here,'../../..'),SITE='https://ksm040412.github.io/Augment-gp/',shots=process.env.AGP_CAPTURES;if(shots)await mkdir(shots,{recursive:true});
const until=async(f,what,ms=40000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(40);}throw Error('기다림 초과: '+what);};
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const script=await bundle({contents:`import worker from '../src/worker.mjs';import {OnlineRoom as R} from '../src/room-object.mjs';import {OnlineLobby as L} from '../src/lobby-object.mjs';import {clock} from '../src/gate.mjs';import {setDriver} from '../../../js/sim/race.js';
  export default worker;
  export class OnlineLobby extends L{now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;clock.now=()=>Date.now()+this.ahead;} raise(v){this.add(this.now(),v);} open(){return this.sql.exec("SELECT code FROM rooms WHERE state='open'").toArray().map(r=>r.code);}}
  export class OnlineRoom extends R{
    now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;} seats(){return this.host?[...this.host.rooms.values()][0]?.seats.map(s=>[s.carId,!!s.send])??[]:[];}
    // 경기 계산은 그대로 두고 기다리는 시간만 줄인다: 기본 AI에게 맡겨 여러 순번을 한꺼번에 계산한다.
    rush(){const r=[...this.host.rooms.values()][0];if(!r)return null;
      if(r.phase==='RACING'){for(const s of r.seats)setDriver(r.race,s.carId,r.ais.get(s.carId),{log:false});for(let i=0;i<900&&r.phase==='RACING';i++)r.step(Date.now());}
      else{if(r.deadline)r.deadline=1;r.timers(Date.now());}
      return r.phase;}
    truth(){const r=[...this.host.rooms.values()][0];return JSON.stringify({result:r.result,people:r.people()});}
  }`});
let mf=await startOnline({entry:{script},https:true});
const server=(await mf.ready).origin,browsers=[],errors=[],outside=[];
const stub=async(name,id)=>{const ns=await mf.getDurableObjectNamespace(name);return ns.get(ns.idFromName(id));},lobby=()=>stub('LOBBY','lobby');
async function visitor(width,height,{touch=false,person=null,files={}}={}){
  const b=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks']});browsers.push(b);
  const c=await b.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,ignoreHTTPSErrors:true,serviceWorkers:'block',permissions:touch?[]:['clipboard-read','clipboard-write']}),p=await c.newPage();p.setDefaultTimeout(40000);
  await c.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===server)return r.continue();
    if(!u.href.startsWith(SITE)){outside.push(u.href);return r.abort();}
    const f=decodeURIComponent(u.pathname.slice('/Augment-gp/'.length))||'index.html';
    let body=files[f]??null;
    if(!body)try{body=await readFile(join(root,f));}catch{return r.fulfill({status:404,body:''});}
    if(f==='js/online/o1-server.js'){const text=String(body);body=text.replace(/^export const ONLINE_SERVER='[^']*';$/m,"export const ONLINE_SERVER='"+server+"';");assert.notEqual(body,text,'실제 서버 대신 로컬 서버');}
    if(f==='js/ui/garage-storage.js'&&person)body='export const readGarage=()=>('+JSON.stringify({ok:true,...person})+');';
    return r.fulfill({body,contentType:TYPES[extname(f)]??'application/octet-stream'});
  });
  if(touch)await p.addInitScript(()=>{navigator.share=async d=>{window.__shared=d;};});
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
  const d={p,c,name:width+'x'+height,press:s=>touch?p.locator(s).tap():p.locator(s).click(),text:s=>p.locator(s).innerText(),shot:()=>p.evaluate(()=>window.__agpO1.snapshot()),
    says:async(re,what=String(re))=>until(async()=>re.test(await p.locator('#o1-status').innerText()),d.name+' 안내 '+what),
    photo:async n=>{if(shots)await p.screenshot({path:join(shots,n+'-'+d.name+'.png'),timeout:60000});},
    room:()=>until(async()=>(await p.locator('#o1-room-code').textContent()).match(/^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/)?.[0].replace('-',''),'방 코드')};
  return d;
}
// 보이는 버튼·입력·링크가 화면 안에 있고 서로 겹치지 않으며 글자가 잘리지 않는다. min = 가장 작은 높이
async function fits(d,scope,min){
  const bad=await d.p.evaluate(([scope,min])=>{const v=[innerWidth,innerHeight],rows=[...document.querySelectorAll(scope)].filter(e=>e.checkVisibility({visibilityProperty:true})).map(e=>[e.id||e.textContent,e.getBoundingClientRect(),e]),out=[];
    for(const [i,[n,r,e]] of rows.entries()){if(r.left<-.5||r.top<-.5||r.right>v[0]+.5||r.bottom>v[1]+.5)out.push(n+' 화면 밖 '+[r.left,r.top,r.right,r.bottom].map(Math.round));if(r.height<min-.5)out.push(n+' 높이 '+r.height);if(e.tagName!=='INPUT'&&e.scrollWidth>e.clientWidth+1)out.push(n+' 글자 잘림');
      for(const [n2,q] of rows.slice(i+1))if(Math.min(r.right,q.right)-Math.max(r.left,q.left)>.5&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>.5)out.push(n+' 겹침 '+n2);}
    if(document.documentElement.scrollWidth>innerWidth)out.push('가로 넘침');return out;},[scope,min]);
  assert.deepEqual(bad,[],d.name+' '+scope);
}
const LOBBY='#o1-lobby button, #o1-lobby a, #o1-lobby input',RESULT='#race-results > footer button, #race-results .race-results-switch';
const step=m=>console.log('통과: '+m);
const part=process.argv[2],LONG='가나다라마바사아자차카타파하거너더러머버서어저처',MARK='루키 "👨‍👩‍👧" \'; -- ${x}';
assert.equal(LONG.length,24);
async function play(){
  const a=await visitor(844,390,{touch:true,person:{nickname:LONG,equipped:'electric-blue',helmetEquipped:'helmet-dragon',email:'secret@example.test',raw:'SECRET-CAREER'}});
  const sent=[];a.p.on('request',r=>{if(r.url().startsWith(server))sent.push(r.postData()??'');});a.p.on('websocket',w=>w.on('framesent',f=>sent.push(String(f.payload))));
  // 1. 메인 메뉴 → 멀티플레이 → 방 만들기
  await a.p.goto(SITE+'app.html');await a.press('[data-hub-menu=multi]');await a.p.waitForURL('**/online-o1.html');await a.p.locator('#o1-create-grid').waitFor();
  assert.match(await a.text('#o1-me'),new RegExp(LONG));assert.equal(await a.p.locator('#o1-lab').isVisible(),false,'시험 칸은 숨긴다');
  for(const [w,h] of [[667,320],[844,390],[1366,768]]){await a.p.setViewportSize({width:w,height:h});a.name=w+'x'+h;await fits(a,LOBBY,32);await a.photo('open');}
  await a.p.setViewportSize({width:844,height:390});a.name='844x390';await a.p.goto(SITE+'online-o1.html?check=1');
  await a.press('#o1-create-grid');const code=await a.room();assert.ok(a.p.url().endsWith('#room='+code));
  await a.press('#o1-share');const shared=await a.p.evaluate(()=>window.__shared);assert.equal(shared.url,SITE+'online-o1.html#room='+code,'초대 링크');assert.ok(shared.text.includes(code.slice(0,4)+'-'+code.slice(4)));
  // 2. 받은 링크를 여는 것만으로 같은 방에 들어온다. 새로 고쳐도 자리가 바로 비어 다시 들어온다
  const who={nickname:MARK,equipped:'solar-flare',helmetEquipped:'helmet-original'},b=await visitor(1366,768,{person:who});
  await b.p.goto(SITE+'online-o1.html?check=1#room='+code);assert.equal(await b.room(),code);await b.p.reload();assert.equal(await b.room(),code,'새로 고침 뒤 다시 들어옴');
  const both=[a,b],all=f=>Promise.all(both.map(f));
  const cards=d=>d.p.locator('#o1-seats .o1-person').evaluateAll(n=>n.map(e=>[e.dataset.livery,e.dataset.helmet,e.querySelector('.o1-nick')?.textContent,e.querySelector('i')?.textContent]));
  const A=['electric-blue','helmet-dragon',LONG],B=['solar-flare','helmet-original',MARK];
  await until(async()=>(await cards(a))[1]?.[0],'상대 카드');assert.deepEqual(await cards(a),[[...A,'나'],[...B,'상대']]);assert.deepEqual(await cards(b),[[...B,'나'],[...A,'상대']]);
  assert.equal(await b.p.locator('#o1-seats :is(b,span) b').count(),0,'닉네임은 글자로만');
  await b.press('#o1-link');assert.equal(await b.p.evaluate(()=>navigator.clipboard.readText()),SITE+'online-o1.html#room='+code);await b.press('#o1-copy');assert.equal(await b.p.evaluate(()=>navigator.clipboard.readText()),code.slice(0,4)+'-'+code.slice(4));
  step('메인 메뉴 → 방 만들기 → 공유 링크로 바로 입장, 닉네임 24자·특수문자·스킨·헬멧이 대기실에 보인다');
  // 3. 꽉 찬 방
  const c=await visitor(844,390,{touch:true});await c.p.goto(SITE+'online-o1.html#room='+code);await c.says(/꽉 찼/);await c.photo('full');assert.equal(await c.p.locator('#o1-create-grid').isEnabled(),true);
  await c.c.close();step('꽉 찬 방은 이유를 알리고 첫 화면에 머문다');
  // 4. 4랩으로 준비하고 세 화면 크기 확인
  await a.press('#o1-laps [data-laps="4"]');await all(d=>until(async()=>await d.p.locator('#o1-ready').isEnabled(),'준비 버튼',90000));
  for(const [w,h] of [[667,320],[844,390],[1366,768]]){await a.p.setViewportSize({width:w,height:h});a.name=w+'x'+h;await sleep(200);await fits(a,LOBBY,32);await a.photo('lobby');}
  await a.p.setViewportSize({width:844,height:390});a.name='844x390';await fits(b,LOBBY,40);
  await all(d=>d.press('#o1-ready'));const room=await stub('ROOMS',code);
  const race=async()=>{for(let n=0;n<4000;n++){const p=await room.rush();if(p==='FINISHED')return;await sleep(p==='RACING'?5:30);}throw Error('경기가 끝나지 않음');};
  await all(d=>until(()=>d.p.locator('#race-augment-overlay').isVisible(),'증강 선택'));await room.rush();
  await all(d=>until(async()=>{const s=await d.shot();return s.phase==='RACING'&&s.view?.rendered;},'출발'));
  assert.deepEqual((await a.shot()).view.rivalLook,{livery:B[0],helmet:B[1]});assert.deepEqual((await b.shot()).view.rivalLook,{livery:A[0],helmet:A[1]});
  await all(async(d,i)=>{const s=(await d.shot()).view;assert.deepEqual([s.visualBuild.livery,s.visualBuild.helmet],(d===a?A:B).slice(0,2));assert.equal(await d.p.locator('#o1-rival-name').textContent(),(d===a?B:A)[2]);});
  assert.equal(await a.p.evaluate(()=>{const n=document.querySelector('#o1-rival-input').getBoundingClientRect();return n.right<=innerWidth&&n.left>=0;}),true);
  await sleep(1500);await all(d=>d.photo('race'));step('경기 중 상대 이름·스킨·헬멧이 서로 맞게 보인다');
  // 5. 결과
  await race();await all(d=>until(()=>d.p.locator('#race-results').isVisible(),'결과'));const truth=JSON.parse(await room.truth());
  await all(async d=>{
    const mine=d===a?A:B,friend=d===a?B:A,rows=await d.p.locator('#race-results tbody tr').evaluateAll(n=>n.map(r=>[r.dataset.car,parseInt(r.cells[0].textContent),r.querySelector('.result-driver-name').textContent,Number(r.cells[5].textContent)]));
    assert.deepEqual(rows.map(r=>[r[0],r[1],r[3]]),truth.result.entries.map(e=>[e.carId,e.rank,e.points]));
    for(const [id,p] of Object.entries(truth.people))assert.ok(rows.find(r=>r[0]===id)[2].startsWith(p.nickname),'결과 이름');
    assert.ok((await d.text('.result-rail,#race-results .result-body')).includes(mine[2]));assert.deepEqual(await d.p.locator('#race-results-extra .o1-person').evaluateAll(n=>n.map(e=>[e.dataset.livery,e.dataset.helmet,e.querySelector('.o1-nick').textContent])),[friend]);
    assert.equal(await d.p.evaluate(()=>Object.keys(localStorage).filter(k=>/career|season|championship/i.test(k)).length),0,'커리어·시즌에 저장하지 않는다');});
  for(const [w,h] of [[667,320],[844,390],[1366,768]]){await a.p.setViewportSize({width:w,height:h});a.name=w+'x'+h;await sleep(200);await fits(a,RESULT,40);await a.photo('result');}
  await a.p.setViewportSize({width:844,height:390});a.name='844x390';
  await a.press('.race-results-switch');assert.deepEqual(await a.p.locator('.race-results-augment-car').evaluateAll(n=>n.map(e=>[e.dataset.carId,[...e.querySelectorAll('.race-results-augment-chip')].map(c=>c.dataset.cardId)])),truth.result.entries.map(e=>[e.carId,e.augments]));await a.photo('result-cards');
  await a.press('.race-results-switch');await a.press('#race-results-close');await a.p.locator('#race-results-open').waitFor();await a.photo('result-closed');await a.press('#race-results-open');
  step('두 화면의 결과가 서버와 같고 새 결과 화면이 세 크기에 맞는다');
  // 6. 상대가 메인 메뉴로 나가고, 끝난 방 링크는 이유를 알린다
  await b.press('#race-results-home');await b.p.waitForURL('**/app.html');await until(async()=>/나갔어요/.test(await a.text('#o1-again-state')),'상대가 나감');assert.equal(await a.p.locator('#race-results-retry').isDisabled(),true);
  await a.press('#o1-result-leave');await a.says(/나왔/);assert.equal(new URL(a.p.url()).hash,'');await until(async()=>!(await (await lobby()).open()).includes(code),'방이 닫힘',90000);
  await b.p.goto(SITE+'online-o1.html#room='+code);await b.says(/이미 끝난 방/);assert.equal(new URL(b.p.url()).hash,'');await b.photo('ended');
  assert.ok(sent.length&&sent.every(t=>!/secret@|SECRET-CAREER|email/.test(t)),'다른 저장 데이터를 보내지 않는다');
  const joined=sent.map(t=>{try{return JSON.parse(t);}catch{return {};}}).find(m=>m.type==='create');assert.deepEqual(joined.profile,{nickname:LONG,livery:'electric-blue',helmet:'helmet-dragon'});
  step('끝난 방 안내, 보낸 것은 닉네임·스킨·헬멧뿐');await a.c.close();await b.c.close();
}
// 방장이 링크를 보내러 다른 앱에 다녀온다. 화면 숨김은 브라우저 신호로 흉내 내고, 서버 시계만 앞으로 돌린다.
async function wait(){
  const who=n=>({nickname:n,equipped:'electric-blue',helmetEquipped:'helmet-dragon'}),HOLD=/방장이 돌아오기를 기다리는 중/;
  const a=await visitor(844,390,{touch:true,person:who('방장')}),b=await visitor(1366,768,{person:who('친구')});
  const hide=(d,on)=>d.p.evaluate(on=>{Object.defineProperty(document,'hidden',{value:on,configurable:true});document.dispatchEvent(new Event('visibilitychange'));},on);
  const open=async()=>{await a.p.goto(SITE+'online-o1.html?check=1');await a.press('#o1-create-grid');const code=await a.room();return {code,room:await stub('ROOMS',code)};};
  const live=d=>until(async()=>{const s=await d.shot();return s.connected&&s.authority&&s;},d.name+' 연결'),off=()=>until(async()=>!(await a.shot()).connected,'끊김'),gone=()=>until(async()=>!(await (await lobby()).open()).length,'방 닫힘',4000);
  const {code,room}=await open();await live(a);await a.says(/친구를 기다리고 있어요/);assert.match(await a.text('#o1-seats'),/링크를 보내고 10분 안에 돌아오세요/);
  for(const [w,h] of [[667,320],[844,390],[1366,768]]){await a.p.setViewportSize({width:w,height:h});a.name=w+'x'+h;await fits(a,LOBBY,32);await a.photo('wait-host');}
  await a.p.setViewportSize({width:844,height:390});a.name='844x390';step('방장 화면 안내가 세 크기에 맞는다');
  await hide(a,true);await off();assert.match(await a.text('#o1-grace'),/^돌아올 수 있는 시간 (10분 0|9분 5\d)초$/);await room.skip(9*60_000);await hide(a,false);const s=await live(a);assert.deepEqual([s.carId,s.role],['car-0','host']);step('9분 뒤 방장이 자동으로 같은 자리에 돌아온다');
  await a.p.reload();assert.equal(await a.room(),code);const r=await live(a);assert.deepEqual([r.carId,r.role],['car-0','host']);assert.deepEqual(await room.seats(),[['car-0',true]],'새로 고침이 친구 자리를 차지하지 않는다');step('새로 고침해도 같은 자리의 방장이다');
  assert.equal(await a.p.evaluate(()=>JSON.stringify(history.state)),JSON.stringify({room:code,car:'car-0'}),'화면 이동 기록에 토큰은 없다');
  await hide(a,true);await off();await b.p.goto(SITE+'online-o1.html?check=1#room='+code);await b.says(HOLD);assert.match(await b.text('#o1-seats'),/방장[\s\S]*기다리는 중/);assert.equal((await b.shot()).carId,'car-1');
  for(const [w,h] of [[667,320],[844,390],[1366,768]]){await b.p.setViewportSize({width:w,height:h});b.name=w+'x'+h;await fits(b,LOBBY,32);await b.photo('wait-friend');}
  await room.skip(9*60_000);await until(async()=>JSON.stringify(await room.seats())===JSON.stringify([['car-0',false],['car-1',true]]),'친구는 남고 방장 자리도 남는다');await hide(a,false);assert.equal((await live(a)).carId,'car-0');await b.says(/두 운전자가 준비를 누르면/);await a.says(/두 운전자가 준비를 누르면/);step('방장이 끊긴 동안 친구가 먼저 들어와 기다리고, 방장이 9분 뒤 같은 자리로 온다');
  await b.press('#o1-leave');await a.says(/친구를 기다리고 있어요/);await a.press('#o1-leave');await gone();await b.p.goto(SITE+'online-o1.html#room='+code);await b.p.reload();await b.says(/이미 끝난 방/);step('방 나가기는 바로 닫는다');
  await open();await live(a);await hide(a,true);await off();await a.press('#o1-leave');await gone();await hide(a,false);step('끊긴 채 방 나가기를 눌러도 바로 닫힌다');
  const last=await open();await live(a);await hide(a,true);await off();await last.room.skip(10*60_000+1000);await gone();
  await b.p.goto(SITE+'online-o1.html#room='+last.code);await b.p.reload();await b.says(/이미 끝난 방/);await hide(a,false);await a.says(/끝났|사라졌|새 방/);step('10분이 지나면 닫히고 링크와 복귀 모두 이유를 알린다');
  await a.c.close();await b.c.close();
}
async function refuse(){
  const l=await lobby(),d=await visitor(844,390,{touch:true}),open=h=>d.p.goto('about:blank').then(()=>d.p.goto(SITE+'online-o1.html'+h));
  const type=async v=>{await d.p.locator('#o1-code').fill(v);await d.press('#o1-join');};
  // 잘못된 링크와 코드
  for(const h of ['#room=ABC','#room=','#room=%00%00','#room=ABCDEFGHJ'])  {await open(h);await d.says(/초대 링크가 잘렸거나/);assert.equal(new URL(d.p.url()).hash,'');}
  await d.photo('bad-link');await open('#room=22222222');await d.says(/그런 방이 없어요/);
  await type('O0O0');await d.says(/방 코드는 8글자/);step('잘못된 링크·코드');
  // 틀린 코드 반복 (위의 1번 포함)
  for(let i=1;i<LIMITS.wrongCodes;i++){await type('3333-333'+'23456789ABCDEFGH'[i]);await until(()=>d.p.locator('#o1-join').isEnabled(),'응답');}
  await type('4444-4444');await d.says(/여러 번 넣어서 잠시 막았어요/);await d.photo('too-many-tries');await l.skip(LIMITS.tryWindowMs+1000);await type('4444-4444');await d.says(/그런 방이 없어요/);step('틀린 코드 반복 제한과 풀림');
  // 방 만들기 반복: 같은 곳에서 열린 방 3개까지
  for(let i=0;i<LIMITS.ownRooms;i++){await d.press('#o1-create-grid');await d.room();await d.press('#o1-leave');await until(()=>d.p.locator('#o1-create-grid').isVisible(),'첫 화면');}
  // 나간 방은 곧 닫히므로 열린 방 수가 아니라 10분에 8번 제한에 걸린다
  for(let i=LIMITS.ownRooms;i<LIMITS.creates;i++){await until(async()=>!(await l.open()).length,'앞 방이 닫힘',90000);await d.press('#o1-create-grid');await d.room();await d.press('#o1-leave');await until(()=>d.p.locator('#o1-create-grid').isVisible(),'첫 화면');}
  await until(async()=>!(await l.open()).length,'방이 모두 닫힘',90000);await d.press('#o1-create-grid');await d.says(/방을 많이 만들었어요/);await d.photo('too-many-rooms');await l.skip(LIMITS.tryWindowMs+1000);step('방 만들기 반복 제한');
  await d.c.close();
}
async function closed(){
  const l=await lobby(),d=await visitor(844,390,{touch:true});await d.p.goto(SITE+'online-o1.html');
  // 비상 스위치: 연결 시험 화면에서 켜고 끈다
  const k=await visitor(1366,768);await k.p.goto(SITE+'online-test.html');await k.press('#door summary');await k.press('#door-close');await until(async()=>/접속 키/.test(await k.text('#door-state')),'키 없이는 못 바꿈');
  await k.p.locator('#test-key').fill(KEY);await k.press('#door-close');await until(async()=>/새 방을 막고/.test(await k.text('#door-state')),'막음');await k.photo('switch');
  await d.press('#o1-create-grid');await d.says(/새 방을 잠시 받지 않아요/);await d.photo('closed');await k.press('#door-open');await until(async()=>/새 방을 받고/.test(await k.text('#door-state')),'다시 엶');
  assert.equal(k.p.url().includes(KEY),false);step('비상 스위치');
  // 하루 한도: 새 방만 막힌다
  await d.press('#o1-create-grid');const code=await d.room();await l.raise({seconds:80000});await k.p.goto(SITE+'online-o1.html');await k.press('#o1-create-grid');await k.says(/오전 9시/);await k.photo('daily');
  await k.p.locator('#o1-code').fill(SITE+'online-o1.html#room='+code);await k.press('#o1-join');assert.equal(await k.room(),code,'링크를 통째로 붙여 넣어도 들어간다');step('하루 한도에 닿아도 있던 방에는 들어간다');
  await k.press('#o1-leave');await d.press('#o1-leave');
  // 옛 화면
  const old=await visitor(844,390,{touch:true,files:{'js/online/o1-wire.js':(await readFile(join(root,'js/online/o1-wire.js'),'utf8')).replace(/WIRE_VERSION=\d+/,'WIRE_VERSION=3')}});
  await old.p.goto(SITE+'online-o1.html');await old.press('#o1-create-grid');await old.says(/버전이 달라요/);await old.photo('old');await old.c.close();step('옛 화면 버전 안내');
  // 오프라인: 이유만 알리고 싱글은 그대로
  await d.p.goto(SITE+'app.html');await d.c.setOffline(true);await d.press('[data-hub-menu=multi]');await d.p.locator('#multi-offline').waitFor();assert.ok(d.p.url().endsWith('app.html'));await d.photo('offline-menu');
  await d.p.locator('#multi-offline button').tap();await d.c.setOffline(false);await d.p.goto(SITE+'online-o1.html');await d.p.locator('#o1-create-grid').waitFor();await d.c.setOffline(true);await d.press('#o1-create-grid');await d.says(/인터넷에 연결되어 있지 않아요/);await d.c.setOffline(false);
  // 서버 꺼짐
  await mf.dispose();mf=null;await d.press('#o1-create-grid');await d.says(/서버에 닿지 못했어요/);await d.photo('server-off');
  await d.press('#o1-home');await d.p.waitForURL('**/app.html');await d.press('[data-hub-menu=quick]');await d.p.waitForURL('**/ag07.html');await until(async()=>await d.p.locator('#ag07-course-grid[aria-busy=false] .course').count()===10,'단일 경기 화면');step('오프라인·서버 꺼짐에는 이유만 알리고 싱글은 열린다');
}
try{
  for(const [name,run] of Object.entries({play,wait,refuse,closed}))if(!part||part===name)await run();
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[],'다른 주소 요청 없음');console.log('PASS friends '+(part??'전체'));
}catch(e){console.error(e.stack,errors);if(shots)for(const [i,b] of browsers.entries())await b.contexts()[0]?.pages()[0]?.screenshot({path:join(shots,'fail-'+i+'.png')}).catch(()=>{});process.exitCode=1;}
finally{await Promise.allSettled(browsers.map(b=>b.close()));await mf?.dispose();}
