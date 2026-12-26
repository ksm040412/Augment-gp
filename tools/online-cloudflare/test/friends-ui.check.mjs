// M3-2 친구 화면. 공식 게임 주소와 다른 주소의 온라인 서버를 로컬에서 흉내 내 여러 화면으로 본다.
// 서버는 로컬 workerd이고 실제 온라인 서버에는 요청하지 않는다. 실기기 결과가 아니다.
//   node test/friends-ui.check.mjs [meet|backup|broken]   (AGP_CAPTURES=폴더 이면 화면을 저장한다)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { bundle, here, startOnline } from './helpers.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(here,'../../..'),SITE='https://ksm040412.github.io/Augment-gp/',PAGE=SITE+'online-o1.html',shots=process.env.AGP_CAPTURES,part=process.argv[2];if(shots)await mkdir(shots,{recursive:true});
const SIZES=[[667,320],[844,390],[1366,768],[1180,820]],KEY='augment-gp.online-id.v1',CODE=/^AGP-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
// 한 컴퓨터에서 여러 사람을 흉내 내므로 같은 곳의 10분 만들기 횟수만 늘린다.
const script=await bundle({contents:`import worker from '../src/worker.mjs';import {OnlineFriends as F} from '../src/friends-object.mjs';import {FRIENDS} from '../src/limits.mjs';
  let off=false;export default {fetch:(r,env,c)=>worker.fetch(r,off?{...env,FRIENDS_ENABLED:'0'}:env,c)};export {OnlineRoom,OnlineLobby} from '../src/worker.mjs';
  export class OnlineFriends extends F{limits(){return {...FRIENDS,creates:50,...this.more};} act(...a){if(this.dead)throw Error('고장');return super.act(...a);}
    set(more){this.more=more;} die(v){this.dead=v;} rest(v){off=v;} counts(){return JSON.stringify({people:this.count('people'),requests:this.count('requests'),friends:this.count('friends')/2,devices:this.count('devices')});}}`});
const mf=await startOnline({entry:{script},https:true,objects:{FRIENDS:{className:'OnlineFriends',useSQLite:true}}});
const server=(await mf.ready).origin,browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks']});
const errors=[],outside=[],logs=[],asked=[];
const ns=await mf.getDurableObjectNamespace('FRIENDS'),store=ns.get(ns.idFromName('friends')),counts=async()=>JSON.parse(await store.counts());
const until=async(f,what,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){const v=await f();if(v)return v;await sleep(40);}throw Error('기다림 초과: '+what);};
const step=m=>console.log('통과: '+m);
async function visitor(name,width,height,{touch=false,person={nickname:name,equipped:'original',helmetEquipped:'helmet-original'},init}={}){
  const c=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,ignoreHTTPSErrors:true,serviceWorkers:'block',permissions:touch?[]:['clipboard-read','clipboard-write']}),p=await c.newPage();p.setDefaultTimeout(20000);
  await c.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===server){if(u.pathname==='/online/friends')asked.push({name,...r.request().postDataJSON()});assert.equal(u.search,'');return r.continue();}
    if(!u.href.startsWith(SITE)){outside.push(u.href);return r.abort();}
    const f=decodeURIComponent(u.pathname.slice('/Augment-gp/'.length))||'index.html';let body;try{body=await readFile(join(root,f));}catch{return r.fulfill({status:404,body:''});}
    if(f==='js/online/o1-server.js'){const text=String(body);body=text.replace(/^export const ONLINE_SERVER='[^']*';$/m,"export const ONLINE_SERVER='"+server+"';");assert.notEqual(body,text,'실제 서버 대신 로컬 서버');}
    if(f==='js/ui/garage-storage.js')body='export const readGarage=()=>('+JSON.stringify({ok:true,...person})+');';
    return r.fulfill({body,contentType:TYPES[extname(f)]??'application/octet-stream'});
  });
  if(touch)await p.addInitScript(()=>{navigator.share=async d=>{window.__shared=d;};});
  if(init)await p.addInitScript(init);
  p.on('pageerror',e=>errors.push(name+' '+e.message));p.on('console',m=>{logs.push(m.text());if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(name+' '+m.text());});
  const at=s=>p.locator(s),tap=l=>touch?l.tap():l.click();
  const d={p,c,name,at,press:s=>tap(at(s)),
    b:(text,scope='#o1-friends')=>at(scope).getByRole('button',{name:text,exact:true}),go:(text,scope)=>tap(d.b(text,scope)),
    tab:async k=>{await tap(at('#o1-friends-tabs [data-tab='+k+']'));},
    idle:()=>until(async()=>await at('#o1-friends[aria-busy=false]').count(),name+' 응답'),
    says:re=>until(async()=>re.test(await at('#o1-friends-say').innerText()),name+' 안내 '+re).catch(async e=>{throw Error(e.message+' / 지금: '+await at('#o1-friends-say').innerText());}),
    body:()=>at('#o1-friends-body').innerText(),sees:(re,what=re)=>until(async()=>re.test(await d.body()),name+' 내용 '+what),
    open:async()=>{await p.goto(PAGE);await tap(at('#o1-friends-open'));await d.idle();},reload:async()=>{await p.reload();await tap(at('#o1-friends-open'));await d.idle();},
    make:async()=>{await d.open();await d.go('온라인 ID 만들기');await d.says(/만들었어요/);const code=await at('#o1-my-code').innerText();assert.match(code,CODE);return code;},
    add:async code=>{await d.tab('friends');await at('#o1-friend-input').fill(code);await d.go('친구 신청');await d.idle();},
    token:()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k))?.token??null,KEY),
    photo:async n=>{if(shots)await p.screenshot({path:join(shots,n+'-'+p.viewportSize().width+'x'+p.viewportSize().height+'.png')});}};
  return d;
}
// 네 화면 크기에서 버튼·입력이 가로로 넘치거나 겹치거나 잘리지 않고, 밀면 모두 눌린다. 위쪽 줄은 늘 보인다.
async function fits(d,shot){
  const old=d.p.viewportSize();
  for(const [width,height] of SIZES){
    await d.p.setViewportSize({width,height});
    const bad=await d.p.evaluate(()=>{const out=[],shown=e=>e.checkVisibility({visibilityProperty:true}),q=s=>[...document.querySelectorAll(s)].filter(shown),body=document.querySelector('#o1-friends-body'),list=q('#o1-lobby :is(button,input,a)');
      const inside=body&&shown(body),box=e=>e.getBoundingClientRect(),name=e=>e.id||e.textContent;
      if(inside)body.scrollTop=0;
      for(const [i,e] of list.entries()){const r=box(e);if(r.left<-.5||r.right>innerWidth+.5)out.push(name(e)+' 가로 밖');if(r.height<32)out.push(name(e)+' 높이 '+r.height);
        if(e.tagName!=='INPUT'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1))out.push(name(e)+' 글자 잘림');
        for(const f of list.slice(i+1)){if(inside&&body.contains(e)!==body.contains(f))continue;const s=box(f);if(Math.min(r.right,s.right)-Math.max(r.left,s.left)>.5&&Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>.5)out.push(name(e)+' 겹침 '+name(f));}}
      for(const e of list){e.scrollIntoView({block:'nearest'});const r=box(e);if(r.top<-.5||r.bottom>innerHeight+.5)out.push(name(e)+' 세로로 닿지 않음');}
      if(inside){body.scrollTop=0;if(body.clientHeight<110)out.push('내용 칸이 너무 낮음 '+body.clientHeight);if(body.scrollWidth>body.clientWidth+1)out.push('내용 가로 넘침');}
      if(document.documentElement.scrollWidth>innerWidth)out.push('가로 넘침');return out;});
    assert.deepEqual(bad,[],shot+' '+width+'x'+height);await d.photo(shot);
  }
  await d.p.setViewportSize(old);
}
const LONG='가나다라마바사아자차카타파하거너더러머버서어저처',MARK='루키 "👨‍👩‍👧" \'; -- ${x}';
async function meet(){
  const a=await visitor(LONG,844,390,{touch:true,person:{nickname:LONG,equipped:'electric-blue',helmetEquipped:'helmet-dragon',email:'secret@example.test'}}),b=await visitor(MARK,1366,768,{person:{nickname:MARK,equipped:'solar-flare',helmetEquipped:'helmet-original'}}),c=await visitor('셋째',844,390,{touch:true});
  // 1. 화면을 열기만 해서는 ID를 만들지도, 서버에 묻지도 않는다
  await a.p.goto(PAGE);await a.at('#o1-friends-open').waitFor();await fits(a,'home');await a.press('#o1-friends-open');await a.sees(/이메일, 전화번호, 이름은 받지 않아요/);await fits(a,'start');
  assert.equal(asked.length,0);assert.equal(await a.token(),null);
  await a.go('온라인 ID 만들기');await a.says(/만들었어요/);const A=await a.at('#o1-my-code').innerText();assert.match(A,CODE);await a.sees(/아직 친구가 없어요\. 내 코드나 링크를/);await a.sees(/백업 코드를 만들어 두세요/);await fits(a,'empty');
  await a.go('공유');const shared=await a.p.evaluate(()=>window.__shared);assert.equal(shared.url,PAGE+'#friend='+A);assert.ok(shared.text.includes(A));
  step('열기만 해서는 ID가 생기지 않는다. 만들면 내 코드와 친구 추가 방법이 보인다');
  // 2. 링크를 여는 것만으로 신청되지 않는다
  const n=asked.length;await b.p.goto(shared.url);await b.sees(/이 친구에게 신청할까요/);assert.ok((await b.body()).includes(A));assert.equal(new URL(b.p.url()).hash,'');await sleep(600);assert.equal(asked.length,n,'요청 없음');assert.equal(await b.token(),null);await fits(b,'link');
  await b.go('취소');assert.equal(asked.length,n);await b.p.goto('about:blank');await b.p.goto(shared.url);await b.go('친구 신청 보내기');await b.says(/신청을 보냈어요/);assert.deepEqual(await counts(),{people:2,requests:1,friends:0,devices:2});
  await b.sees(new RegExp('보낸 신청 1[\\s\\S]*'+LONG));await a.p.goto(PAGE);await until(async()=>/받은 신청 1개/.test(await a.at('#o1-friends-open').innerText()),'첫 화면의 받은 신청 표시');await a.photo('badge');
  for(const bad of ['#friend=','#friend=AGP-1234','#friend=%00']){await c.p.goto('about:blank');await c.p.goto(PAGE+bad);await c.says(/친구 링크가 잘렸거나/);assert.equal(new URL(c.p.url()).hash,'');}
  step('친구 링크는 확인 버튼을 눌러야 신청한다. 잘린 링크는 이유를 알린다');
  // 3. 수락
  await a.press('#o1-friends-open');await a.idle();await a.go('신청 보기');await a.sees(/받은 신청 1/);assert.equal(await a.at('.o1-friend-item .o1-nick').textContent(),MARK,'닉네임은 글자로만');await fits(a,'received');
  await a.go(MARK+' 수락');await a.says(/친구가 됐어요/);await a.tab('friends');await a.sees(/친구 1/);assert.deepEqual(await counts(),{people:2,requests:0,friends:1,devices:2});await fits(a,'friends');
  await b.reload();const row=b.at('.o1-friend-item');assert.equal(await row.locator('.o1-nick').textContent(),LONG);assert.deepEqual(await row.locator('.o1-person').evaluate(e=>[e.dataset.livery,e.dataset.helmet]),['electric-blue','helmet-dragon']);assert.equal(await row.locator('.o1-person-note').textContent(),A);
  assert.equal((await b.p.content()).includes('secret@example.test'),false);step('신청 → 수락: 두 화면에 서로의 닉네임·스킨·헬멧·친구 코드만 보인다');
  // 4. 신청 안내와 취소·거절
  await a.add(A);await a.says(/내 친구 코드예요/);await a.add('AGP-2222-2222');await a.says(/그런 친구 코드가 없어요/);assert.equal(await a.at('#o1-friend-input').inputValue(),'AGP-2222-2222','틀린 코드는 고칠 수 있게 남긴다');await a.add('안녕');await a.says(/코드를 읽을 수 없어요/);
  const B=await b.at('#o1-my-code').innerText(),C=await c.make();await a.add(B);await a.says(/이미 친구예요/);
  await c.add(PAGE+'#friend='+A);await c.says(/신청을 보냈어요/);await c.at('#o1-friends').getByRole('button',{name:LONG+' 신청 취소'}).tap();await c.says(/취소했어요/);await c.add(A);await a.reload();await a.tab('requests');await a.go('셋째 거절');await a.says(/거절했어요/);
  // 5. 차단은 상대에게 삭제와 똑같이 보인다
  await a.tab('friends');await a.go(MARK+' 차단');await a.sees(/상대에게 알리지 않아요/);await fits(a,'block');await a.go('취소');await a.sees(/친구 1/);await a.go(MARK+' 차단');await a.go('차단하기');await a.says(/차단했어요/);await a.tab('blocked');await a.sees(/차단한 사람 1/);await fits(a,'blocked');
  await b.reload();await b.sees(/아직 친구가 없어요/);await b.add(A);await b.says(/신청을 보냈어요/);assert.equal(/차단/.test((await b.at('#o1-friends-say').innerText())),false);await a.reload();await a.tab('requests');await a.sees(/받은 신청이 없어요/);
  await a.add(B);await a.says(/내가 차단한 사람/);await a.tab('blocked');await a.go(MARK+' 차단 해제');await a.says(/풀었어요/);await a.tab('requests');await a.go(MARK+' 수락');await a.says(/친구가 됐어요/);
  // 서로 신청하면 바로 친구, 삭제
  await c.add(A);await a.add(C);await a.says(/바로 친구가 됐어요/);await a.go('셋째 삭제');await a.sees(/삭제할까요/);await a.p.keyboard.press('Escape');await a.sees(/친구 2/);await a.go('셋째 삭제');await a.go('친구 삭제');await a.says(/삭제했어요/);await a.sees(/친구 1/);
  step('취소·거절·차단·해제·삭제, 서로 신청');
  // 방에 들어가면 친구 화면이 닫히고, 방에 있는 동안 친구 링크는 자리를 건드리지 않는다
  await a.press('#o1-friends-close');assert.equal(await a.at('#o1-friends').isVisible(),false);await a.press('#o1-create-grid');await until(async()=>/^[\w]{4}-[\w]{4}$/.test(await a.at('#o1-room-code').textContent()),'방 코드');const hash=new URL(a.p.url()).hash;
  await a.p.evaluate(h=>{location.hash=h;},'friend='+C);await until(async()=>/지금 방에 있어요/.test(await a.at('#o1-status').innerText()),'방 안내');assert.equal(new URL(a.p.url()).hash,hash);await a.press('#o1-leave');
  for(const d of [a,b,c])await d.c.close();
}
async function backup(){
  const a=await visitor('본체',844,390,{touch:true}),b=await visitor('둘째 기기',1366,768),f=await visitor('친구',844,390,{touch:true});const single={'augment-gp.career.v9':'{"내":"기록"}'};
  const A=await a.make(),F=await f.make();await a.add(F);await f.reload();await f.tab('requests');await f.go('본체 수락');await f.says(/친구가 됐어요/);
  await a.tab('friends');await a.go('백업 코드 만들기');const code=await a.at('#o1-backup-code').innerText();assert.match(code,/^AGB(-[2-9A-HJKMNP-TV-Z]{4}){6}$/);await a.sees(/지금 한 번만 보여요/);await fits(a,'backup');await a.p.keyboard.press('Escape');assert.equal(await a.at('#o1-backup-code').isVisible(),true,'실수로 닫히지 않는다');
  await a.go('적어 뒀어요');assert.equal((await a.p.content()).includes(code),false,'다시 보이지 않는다');await a.tab('id');await a.sees(/백업 코드가 있어요/);await fits(a,'id');step('백업 코드는 만들 때 한 번만 보인다');
  // 이미 ID가 있는 기기: 무엇이 바뀌는지 먼저 본다
  const B=await b.make(),old=await b.token();await b.p.evaluate(v=>{for(const k in v)localStorage.setItem(k,v[k]);},single);
  await b.tab('id');await b.at('#o1-backup-input').fill('AGB-2222');await b.go('이 ID 쓰기');await b.says(/읽을 수 없어요/);assert.equal(await b.at('#o1-backup-input').inputValue(),'AGB-2222');
  await b.at('#o1-backup-input').fill('AGB-2222-2222-2222-2222-2222-2222');await b.go('이 ID 쓰기');await b.says(/맞는 백업 코드가 아니에요/);
  await b.at('#o1-backup-input').fill(code.toLowerCase());await b.go('이 ID 쓰기');await b.sees(/다시 돌아올 수 없어요/);assert.deepEqual(await b.at('.o1-switch .o1-person-note').allTextContents(),[B,A]);assert.equal(await b.token(),old,'아직 바뀌지 않았다');await fits(b,'switch');
  await b.go('취소');assert.equal(await b.token(),old);await b.go('이 ID 쓰기');await b.go('바꾸기');await b.says(/이어서 써요/);assert.equal(await b.at('#o1-my-code').innerText(),A);await b.sees(/친구 1/);assert.notEqual(await b.token(),old);
  assert.deepEqual(await b.p.evaluate(k=>Object.fromEntries(Object.entries(localStorage).filter(([n])=>n!==k)),KEY),single,'싱글 기록은 그대로');step('다른 백업 코드는 확인한 뒤에만 바뀌고 싱글 기록은 그대로다');
  // 다른 기기 모두 끊기 → 끊긴 기기는 되찾는 방법을 안내받는다
  await b.tab('id');await b.sees(/연결된 기기 2대/);await b.go('다른 기기 모두 끊기');await b.sees(/새 백업 코드를 먼저/);await fits(b,'cutoff');await b.at('.o1-ask').getByRole('button',{name:'다른 기기 모두 끊기'}).click();await b.says(/모두 끊었어요/);await b.sees(/연결된 기기 1대/);
  await a.reload();await a.sees(/온라인 ID 연결이 끊겼어요/);await a.reload();await a.sees(/백업 코드를 넣으면 되찾을/);await fits(a,'lost');assert.equal(await a.token(),null);await a.at('#o1-backup-input').fill(code);await a.go('이 ID 쓰기');await a.says(/이어서 써요/);await a.sees(/친구 1/);step('다른 기기 모두 끊기와 되찾기');
  // 새 코드를 만들면 전 코드는 무효
  await a.tab('id');await a.go('새 백업 코드 만들기');await a.sees(/전에 만든 코드는/);await a.go('새 코드 만들기');const next=await a.at('#o1-backup-code').innerText();assert.notEqual(next,code);await a.go('적어 뒀어요');
  // 삭제
  await a.tab('id');await a.go('온라인 ID 지우기');await a.sees(/되돌릴 수 없어요/);await fits(a,'delete');await a.go('취소');assert.ok(await a.token());await a.go('온라인 ID 지우기');await a.at('.o1-ask').getByRole('button',{name:'온라인 ID 지우기'}).tap();await a.says(/지웠어요/);assert.equal(await a.token(),null);await a.sees(/온라인 ID가 필요해요/);
  await f.reload();await f.sees(/아직 친구가 없어요/);step('온라인 ID 삭제: 친구 목록에서도 사라진다');for(const d of [a,b,f])await d.c.close();
}
async function broken(){
  const a=await visitor('가',844,390,{touch:true});await a.make();
  const room=async()=>{await a.press('#o1-friends-close');await a.press('#o1-create-grid');await until(async()=>/^[\w]{4}-[\w]{4}$/.test(await a.at('#o1-room-code').textContent()),'방 코드');await a.press('#o1-leave');await a.at('#o1-friends-open').waitFor();};
  await store.rest(true);await a.reload();await a.says(/친구 기능을 쉬고 있어요/);await fits(a,'off');await room();await store.rest(false);
  await store.die(true);await a.reload();await a.says(/요청을 받지 못했어요/);await room();await a.press('#o1-friends-open');await a.says(/요청을 받지 못했어요/);await store.die(false);await a.go('다시 불러오기');await a.sees(/아직 친구가 없어요/);step('친구 서버가 꺼지거나 고장 나도 방은 열리고, 돌아오면 다시 쓴다');
  await store.set({dayNewPerPlace:1});const b=await visitor('나',844,390,{touch:true});await b.open();await b.go('온라인 ID 만들기');await b.says(/이 인터넷에서는 오늘/);await fits(b,'place');assert.equal(await b.token(),null);await store.set({});
  await a.c.setOffline(true);await a.go('새로 고침');await a.says(/인터넷에 연결되어 있지 않아요/);await a.c.setOffline(false);
  // 저장이 막힌 창에서는 되찾을 수 없는 ID를 만들지 않는다
  const s=await visitor('다',1366,768,{init:()=>{Storage.prototype.setItem=()=>{throw Error('막힘');};}}),n=(await counts()).people;await s.open();await s.go('온라인 ID 만들기');await s.says(/저장을 막고 있어서/);assert.equal((await counts()).people,n);
  // 하루 한도는 마지막에 본다(같은 서버 조각이 그날은 다시 묻지 않는다)
  await store.set({dayRequests:1});await a.reload();await a.says(/오늘 친구 기능 사용량이 다 찼어요/);await room();step('한도·오프라인·저장 막힘 안내, 한도에 닿아도 방은 열린다');for(const d of [a,b,s])await d.c.close();
}
try{
  for(const [name,run] of Object.entries({meet,backup,broken}))if(!part||part===name)await run();
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[],'다른 주소 요청 없음');
  const secrets=asked.flatMap(m=>[m.token,m.action==='restore'?m.code:null]).filter(Boolean);assert.ok(secrets.length);for(const text of logs)for(const s of secrets)assert.equal(text.includes(s),false,'기록에 비밀이 없다');
  assert.ok(asked.every(m=>!m.profile||Object.keys(m.profile).sort().join()==='helmet,livery,nickname'),'세 칸만 보낸다');console.log('PASS friends-ui '+(part??'전체'));
}catch(e){console.error(e.stack,errors);if(shots)for(const [i,c] of browser.contexts().entries())await c.pages()[0]?.screenshot({path:join(shots,'fail-'+i+'.png')}).catch(()=>{});process.exitCode=1;}
finally{await browser.close();await mf.dispose();}
