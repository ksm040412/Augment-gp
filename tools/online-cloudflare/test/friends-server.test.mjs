// M3-2 온라인 ID와 친구(서버). 배포 묶음과 같은 코드를 workerd에서 띄우고 바깥에서 두드린다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ORIGIN, bundle, dial, door, pair, someone, startOnline } from './helpers.mjs';
import { GAME_ORIGIN } from '../src/access.mjs';
import { FREE, FRIENDS, LIMITS } from '../src/limits.mjs';
import { readFriends } from '../src/friends-door.mjs';
import { friendLink, friendOfHash, readBackupCode, readFriendCode, showBackupCode, showFriendCode } from '../../../js/online/o1-friend-code.js';
const objects={FRIENDS:{className:'OnlineFriends',useSQLite:true}};
const lab=(limits={},extra='')=>bundle({contents:`import worker from '../src/worker.mjs';import {OnlineFriends as F} from '../src/friends-object.mjs';import {FRIENDS} from '../src/limits.mjs';
  export default worker;export {OnlineRoom,OnlineLobby} from '../src/worker.mjs';
  export class OnlineFriends extends F{limits(){return {...FRIENDS,...${JSON.stringify(limits)}};} now(){return Date.now()+(this.ahead??0);} skip(ms){this.ahead=(this.ahead??0)+ms;}
    used(){return this.usage();} raw(){return Object.fromEntries(['people','devices','friends','requests','blocks','tries','usage','daily'].map(n=>[n,this.sql.exec('SELECT * FROM '+n).toArray()]));} ${extra}}`});
const plain=await lab(),mf=await startOnline({entry:{script:plain},objects});after(()=>mf.dispose());
const fresh=async(t,limits={},{extra='',...o}={})=>{const m=await startOnline({entry:{script:Object.keys(limits).length||extra?await lab(limits,extra):plain},objects,...o});t.after(()=>m.dispose());return m;};
const store=async m=>{const ns=await m.getDurableObjectNamespace('FRIENDS');return ns.get(ns.idFromName('friends'));};
const post=(m,body,{origin=ORIGIN,ip=someone(),raw}={})=>m.dispatchFetch(ORIGIN+'/online/friends',{method:'POST',body:raw??JSON.stringify(body),headers:{'CF-Connecting-IP':ip,...(origin?{Origin:origin}:{})}});
const seen=[]; // 서버가 준 모든 응답. 비밀이 섞였는지 마지막에 훑는다
const ask=async(m,body,o)=>{const r=await post(m,body,o),v=await r.json();seen.push({action:body?.action,v});return v;};
// 사람 한 명: 자기 번호표로 말한다
const person=async(m,nickname,o)=>{const made=await ask(m,{action:'create',profile:{nickname,livery:'original',helmet:'helmet-original'}},o);assert.ok(made.token,JSON.stringify(made));
  const p={token:made.token,code:made.me.code,say:(action,more={})=>ask(m,{action,token:p.token,...more}),to:(action,who)=>p.say(action,{code:who.code}),
    see:async()=>{const s=await p.say('state');return Object.fromEntries(['friends','received','sent','blocked'].map(k=>[k,s[k].map(x=>x.nickname)]));}};return p;};
const none={friends:[],received:[],sent:[],blocked:[]};
const befriend=async(a,b)=>{assert.equal((await a.to('request',b)).result,'sent');assert.equal((await b.to('accept',a)).result,'friends');};

test('코드 모양: 헷갈리는 글자가 없고, 링크·소문자·띄어쓰기로도 읽는다. 백업 코드와 섞이지 않는다',()=>{
  assert.equal(showFriendCode('ABCD2345'),'AGP-ABCD-2345');
  for(const text of ['AGP-ABCD-2345','abcd 2345','agpabcd2345','https://x.test/a?b=1#friend=AGP-ABCD-2345'])assert.equal(readFriendCode(text),'ABCD2345',text);
  for(const text of ['',null,7,'AGP-ABCD-234','ABCD-2340','ABCD234I','#friend=','x'.repeat(500)])assert.equal(readFriendCode(text),null,String(text));
  const long='AGBC'.repeat(6);assert.equal(readBackupCode(showBackupCode(long)),long);assert.equal(readBackupCode(long.toLowerCase()),long);assert.equal(readBackupCode('AGP-ABCD-2345'),null);assert.equal(readFriendCode(showBackupCode(long)),null);
  const link=friendLink('https://g.test/Augment-gp/online-o1.html?x=1','ABCD2345');assert.equal(link,'https://g.test/Augment-gp/online-o1.html#friend=AGP-ABCD-2345');
  assert.equal(friendOfHash(new URL(link).hash),'ABCD2345');assert.equal(friendOfHash('#room=ABCD2345'),undefined);assert.equal(friendOfHash('#friend=zz'),null);
});
test('ID 만들기: 난수 번호표와 코드, 저장은 해시뿐. 번호표가 있으면 새로 만들지 않는다. 틀린 프로필 칸은 기본값',async t=>{
  const m=await fresh(t),r=await ask(m,{action:'create',profile:{nickname:'<b>하나</b>',livery:'없음',helmet:3,email:'x@example.test'}});
  assert.match(r.me.code,/^AGP-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);assert.match(r.token,/^[\w-]{43}$/);
  assert.deepEqual([r.me.nickname,r.me.livery,r.me.helmet,r.me.backup,r.me.devices],['루키 드라이버','original','helmet-original',false,1]);
  const again=await ask(m,{action:'create',token:r.token});assert.equal(again.me.code,r.me.code);assert.equal(again.token,undefined);
  const backup=(await ask(m,{action:'backup',token:r.token})).backupCode,raw=JSON.stringify(await (await store(m)).raw());
  for(const secret of [r.token,backup,readBackupCode(backup),'example.test'])assert.equal(raw.includes(secret),false);
  assert.equal(JSON.parse(raw).people.length,1);
  const bare=await ask(m,{action:'create'});assert.ok(bare.token);assert.notEqual(bare.me.code,r.me.code);
  assert.equal((await ask(m,{action:'state',token:r.token,profile:{nickname:'둘',livery:'original',helmet:'helmet-original'}})).me.nickname,'둘');
});
test('신청 → 수락 → 삭제. 받은 사람이 수락하기 전에는 친구가 아니다. 취소와 거절은 양쪽에서 사라진다',async()=>{
  const a=await person(mf,'가'),b=await person(mf,'나');
  assert.equal((await a.to('request',b)).result,'sent');assert.deepEqual(await a.see(),{...none,sent:['나']});assert.deepEqual(await b.see(),{...none,received:['가']});
  assert.equal((await a.to('accept',b)).reason,'not-found','보낸 사람이 스스로 수락할 수 없다');
  assert.equal((await a.to('request',b)).reason,'already-sent');
  await a.to('cancel',b);assert.deepEqual([await a.see(),await b.see()],[none,none]);
  await a.to('request',b);await b.to('reject',a);assert.deepEqual([await a.see(),await b.see()],[none,none]);
  await befriend(a,b);assert.deepEqual([await a.see(),await b.see()],[{...none,friends:['나']},{...none,friends:['가']}]);
  assert.equal((await b.to('request',a)).reason,'already-friends');
  const row=(await a.say('state')).friends[0];assert.deepEqual(Object.keys(row).sort(),['code','helmet','livery','nickname'],'네 칸만 보인다');
  await b.to('unfriend',a);assert.deepEqual([await a.see(),await b.see()],[none,none]);assert.equal((await a.to('unfriend',b)).reason,'not-found');
});
test('자기 자신·없는 코드·모양이 틀린 코드. 서로 신청하면 바로 친구, 동시에 여러 번 보내도 한 줄이다',async()=>{
  const a=await person(mf,'다'),b=await person(mf,'라');
  assert.equal((await a.to('request',a)).reason,'own-code');assert.equal((await a.say('request',{code:'AGP-2222-2222'})).reason,'no-such-code');assert.equal((await a.say('request',{code:'nope'})).reason,'bad-code');
  const out=await Promise.all([a.to('request',b),b.to('request',a),a.to('request',b),b.to('request',a)]);
  assert.equal(out.filter(x=>x.result==='sent').length,1);assert.equal(out.filter(x=>x.result==='friends').length,1);
  assert.deepEqual([await a.see(),await b.see()],[{...none,friends:['라']},{...none,friends:['다']}]);
});
test('남의 ID로는 아무것도 할 수 없다: 위조 번호표, 친구 코드, 본문에 넣은 남의 ID, 제삼자의 수락',async()=>{
  const a=await person(mf,'마'),b=await person(mf,'바'),x=await person(mf,'사');await a.to('request',b);
  const actions=['state','backup','cutoff','delete','request','accept','reject','cancel','unfriend','block','unblock'];
  for(const token of [undefined,null,'',a.code,7,{},'A'.repeat(43),a.token.slice(0,42)+(a.token.endsWith('A')?'E':'A')])for(const action of actions)
    assert.deepEqual(await ask(mf,{action,token,code:b.code,confirm:true}),{reason:'signed-out'},action+' '+token);
  for(const action of ['accept','reject','cancel','unfriend','unblock'])for(const who of [a,b])
    assert.deepEqual(await x.say(action,{code:who.code,id:who.code,from:a.code,me:a.code}),{reason:'not-found'},action);
  assert.deepEqual(await a.see(),{...none,sent:['바']});assert.deepEqual(await b.see(),{...none,received:['마']});assert.deepEqual(await x.see(),none);
  // 없는 코드에도 같은 답: 코드가 있는지 알아낼 수 없다
  assert.deepEqual(await x.say('accept',{code:'2222-3333'}),{reason:'not-found'});
});
test('차단: 상대가 알 수 없고, 친구·신청이 끊기고, 보이지 않는다. 풀 때까지 신청할 수 없다',async()=>{
  const a=await person(mf,'아'),b=await person(mf,'자'),c=await person(mf,'차');
  // 비교 대상 c는 차단하지 않고 삭제만 한다. b와 c가 받는 답과 화면이 같아야 한다
  await befriend(a,b);await befriend(a,c);await a.to('block',b);await a.to('unfriend',c);
  const strip=s=>{const {me,...rest}=s;return JSON.stringify(rest);};
  for(const step of [p=>p.say('state'),p=>p.to('request',a),p=>p.to('request',a),p=>p.say('state'),p=>p.to('accept',a),p=>p.to('unfriend',a),p=>p.to('cancel',a),p=>p.to('request',a)])assert.equal(strip(await step(b)),strip(await step(c)));
  assert.deepEqual(await a.see(),{...none,received:['차'],blocked:['자']});
  assert.equal((await a.to('accept',b)).reason,'not-found');assert.equal((await a.to('reject',b)).reason,'not-found');
  assert.equal((await a.to('request',b)).reason,'you-blocked');assert.equal((await a.to('block',b)).reason,'already-blocked');
  await a.to('unblock',b);assert.deepEqual((await a.see()).received.sort(),['자','차'],'풀면 남아 있던 신청이 보인다');
  // 신청 중 차단: 내가 보낸 신청은 거둬지고 상대가 수락해도 친구가 되지 않는다
  const d=await person(mf,'카');await a.to('request',d);const [,late]=await Promise.all([a.to('block',d),d.to('accept',a)]);
  assert.ok(late.reason==='not-found'||late.result==='friends');assert.deepEqual((await d.see()).friends,[]);assert.deepEqual((await a.see()).friends,[]);
});
test('개수 제한: 친구·대기 신청·받은 신청·차단. 차단한 사람의 신청은 받은 칸을 채우지 않는다',async t=>{
  assert.deepEqual([FRIENDS.friends,FRIENDS.pending],[50,20]);
  const m=await fresh(t,{friends:2,pending:2,blocks:1,creates:50}),p=[];for(const n of ['1','2','3','4','5','6'])p.push(await person(m,'P'+n));
  const [a,b,c,d,e,f]=p;
  await a.to('request',b);await a.to('request',c);assert.equal((await a.to('request',d)).reason,'sent-full');
  await d.to('request',b);assert.equal((await e.to('request',b)).reason,'their-inbox-full');
  await b.to('block',d);assert.equal((await e.to('request',b)).result,'sent');assert.equal((await b.to('block',a)).reason,'blocks-full');
  await b.to('accept',a);await c.to('accept',a);
  assert.equal((await a.to('request',f)).reason,'friends-full');
  await f.to('request',a);assert.equal((await a.to('accept',f)).reason,'friends-full');
  await b.to('accept',e);await f.to('cancel',a);await b.to('unblock',d);
  assert.equal((await d.see()).sent.length,1);assert.equal((await b.to('accept',d)).reason,'friends-full');
  // 상대 자리가 꽉 찼을 때의 동시 신청도 한도를 넘지 않는다
  await b.to('reject',d);assert.equal((await b.to('request',d)).reason,'friends-full');
  for(const x of (await (await store(m)).raw()).people){const n=(await (await store(m)).raw()).friends.filter(r=>r.id===x.id).length;assert.ok(n<=2);}
});
test('백업 코드: 다른 기기에서 같은 ID, 새 코드를 만들면 옛 코드는 무효, 다른 기기 모두 끊기',async()=>{
  const a=await person(mf,'타'),b=await person(mf,'파');await befriend(a,b);
  const one=(await a.say('backup')).backupCode;assert.match(one,/^AGB(-[2-9A-HJKMNP-TV-Z]{4}){6}$/);assert.equal((await a.say('state')).backupCode,undefined);
  const tab=await ask(mf,{action:'restore',code:one.toLowerCase()});assert.equal(tab.me.code,a.code);assert.notEqual(tab.token,a.token);assert.equal(tab.me.devices,2);assert.equal(tab.friends[0].nickname,'파');
  // 두 기기가 같은 목록을 본다
  await ask(mf,{action:'unfriend',token:tab.token,code:b.code});assert.deepEqual((await a.see()).friends,[]);
  const two=(await a.say('backup')).backupCode;assert.equal((await ask(mf,{action:'restore',code:one})).reason,'wrong-backup');assert.ok((await ask(mf,{action:'restore',code:two})).token);
  const cut=await a.say('cutoff');assert.equal(cut.me.devices,1);assert.equal((await ask(mf,{action:'state',token:tab.token})).reason,'signed-out');assert.ok((await a.say('state')).me);
  assert.equal((await ask(mf,{action:'restore',code:a.code})).reason,'bad-code','친구 코드로는 들어갈 수 없다');
});
test('이미 ID가 있는 기기: 바뀌는 내용을 먼저 확인받고, 확인하면 이 기기만 옮긴다. 이전 ID는 지우지 않는다',async t=>{
  const m=await fresh(t),a=await person(m,'원래'),b=await person(m,'새것'),code=(await b.say('backup')).backupCode;
  const q=await ask(m,{action:'restore',code,token:a.token});assert.equal(q.reason,'confirm-switch');assert.deepEqual([q.from.nickname,q.to.nickname,q.lost],['원래','새것',true]);assert.equal(q.token,undefined);
  assert.equal((await a.say('state')).me.nickname,'원래','확인 전에는 그대로');
  const keep=(await a.say('backup')).backupCode;assert.equal((await ask(m,{action:'restore',code,token:a.token})).lost,false);
  const same=await ask(m,{action:'restore',code,token:b.token});assert.equal(same.token,undefined);assert.equal(same.me.devices,1,'같은 ID면 기기가 늘지 않는다');
  const moved=await ask(m,{action:'restore',code,token:a.token,confirm:true});assert.equal(moved.me.nickname,'새것');assert.equal((await a.say('state')).reason,'signed-out');
  assert.equal((await ask(m,{action:'restore',code:keep})).me.nickname,'원래','백업 코드로 이전 ID에 돌아갈 수 있다');
});
test('백업 코드 반복 시도: 한도를 넘으면 맞는 코드에도 같은 답. 다른 곳은 그대로, 시간이 지나면 풀린다',async t=>{
  const m=await fresh(t),a=await person(m,'하'),code=(await a.say('backup')).backupCode,me={ip:'203.0.113.9'};
  for(let i=0;i<FRIENDS.wrongBackups;i++)assert.equal((await ask(m,{action:'restore',code:'2'.repeat(23)+'23456789ABCD'[i]},me)).reason,'wrong-backup');
  assert.equal((await ask(m,{action:'restore',code},me)).reason,'too-many-tries');assert.ok((await ask(m,{action:'restore',code})).token);
  assert.equal((await ask(m,{action:'state',token:a.token},me)).me.nickname,'하','이미 쓰던 기기는 막히지 않는다');
  const s=await store(m);assert.equal(JSON.stringify(await s.raw()).includes('203.0.113'),false,'인터넷 주소를 저장하지 않는다');
  await s.skip(FRIENDS.windowMs+1);assert.ok((await ask(m,{action:'restore',code},me)).token);
  for(let i=1;i<FRIENDS.newBackups;i++)await a.say('backup');await a.say('backup');assert.equal((await a.say('backup')).reason,'too-many-tries');
});
test('반복 제한: ID 만들기, 틀린 친구 코드, 신청 되풀이, 1분에 너무 많은 요청',async t=>{
  const m=await fresh(t,{asks:4}),me={ip:'198.51.100.4'};
  for(let i=0;i<FRIENDS.creates;i++)assert.ok((await ask(m,{action:'create'},me)).token);
  assert.equal((await ask(m,{action:'create'},me)).reason,'too-many-tries');
  const a=await person(m,'갸'),b=await person(m,'냐');
  for(let i=0;i<4;i++){assert.equal((await a.to('request',b)).result,'sent');await a.to('cancel',b);}
  assert.equal((await a.to('request',b)).reason,'too-many-tries');
  for(let i=0;i<FRIENDS.wrongCodes;i++)assert.equal((await b.say(i%2?'block':'request',{code:'2222222'+'23456789ABCD'[i]})).reason,'no-such-code');
  for(const action of ['request','block'])assert.equal((await b.to(action,a)).reason,'too-many-tries');
  const slow=await fresh(t,{perMinute:5}),out=[];for(let i=0;i<14;i++)out.push((await ask(slow,{action:'state',token:'A'.repeat(43)},me)).reason);
  assert.ok(out.includes('too-many-tries'));assert.equal((await ask(slow,{action:'state',token:'A'.repeat(43)})).reason,'signed-out','다른 곳은 그대로');
  assert.ok((await (await store(slow)).used()).requests<14,'막힌 요청은 저장소에 적지 않는다');
});
test('번호표 만료: 오래 쓰지 않은 기기만 끊긴다. 기기가 한도를 넘으면 가장 오래 안 쓴 기기를 끊는다',async t=>{
  const m=await fresh(t,{devices:2}),s=await store(m),a=await person(m,'댜'),code=(await a.say('backup')).backupCode,day=86400_000;
  await s.skip(1000);const second=await ask(m,{action:'restore',code});
  await s.skip((FRIENDS.tokenDays-1)*day);assert.ok((await a.say('state')).me);await s.skip(2*day);
  assert.equal((await ask(m,{action:'state',token:second.token})).reason,'signed-out');assert.ok((await a.say('state')).me,'쓰고 있으면 이어진다');
  await s.skip(1000);const three=await ask(m,{action:'restore',code});await s.skip(2*day);await a.say('state');const four=await ask(m,{action:'restore',code});
  assert.equal((await ask(m,{action:'state',token:three.token})).reason,'signed-out');assert.equal(four.me.devices,2);assert.ok((await a.say('state')).me);
});
test('온라인 ID 삭제: 확인이 있어야 하고, 관계·신청·기기·백업이 모두 사라지고 상대 목록에서도 없어진다',async t=>{
  const m=await fresh(t),a=await person(m,'랴'),b=await person(m,'먀'),c=await person(m,'뱌'),d=await person(m,'샤'),e=await person(m,'야');
  await befriend(a,b);await a.to('request',c);await d.to('request',a);await a.to('block',e);await b.to('block',c);await c.to('block',a);await c.to('unblock',a);await a.to('request',c);await e.to('block',a);
  const code=(await a.say('backup')).backupCode;
  assert.equal((await a.say('delete')).reason,'confirm-delete');assert.ok((await a.say('state')).me);
  assert.deepEqual(await a.say('delete',{confirm:true}),{deleted:true});
  assert.equal((await a.say('state')).reason,'signed-out');assert.equal((await ask(m,{action:'restore',code})).reason,'wrong-backup');
  assert.deepEqual(await b.see(),{...none,blocked:['뱌']});for(const x of [c,d,e])assert.deepEqual(await x.see(),none);
  assert.equal((await b.to('request',a)).reason,'no-such-code');
  const raw=await (await store(m)).raw();assert.equal(raw.people.length,4);assert.deepEqual([raw.friends.length,raw.requests.length,raw.blocks.length,raw.devices.length],[0,0,1,4]);
});
test('응답에 비밀이 없다: 번호표는 만들 때와 되찾을 때만, 백업 코드는 만들 때만, 내부 ID와 해시는 어디에도 없다',async()=>{
  const raw=await (await store(mf)).raw();
  assert.ok(seen.length>200);
  for(const {action,v} of seen){
    const text=JSON.stringify(v);
    if(v.token)assert.ok(['create','restore'].includes(action),action);
    if(v.backupCode)assert.equal(action,'backup');
    for(const p of raw.people)assert.ok(!text.includes(p.id)&&!(p.backup&&text.includes(p.backup)));
    for(const d of raw.devices)assert.ok(!text.includes(d.token));
    for(const list of ['friends','received','sent','blocked'])for(const x of v[list]??[])assert.deepEqual(Object.keys(x).sort(),['code','helmet','livery','nickname']);
  }
});
test('문: 허용 출처만, POST만, 큰 본문·깨진 본문 거절. 공식 주소에는 CORS를 준다',async()=>{
  const ok=await post(mf,{action:'state',token:'A'.repeat(43)},{origin:GAME_ORIGIN});assert.equal(ok.status,401);assert.equal(ok.headers.get('access-control-allow-origin'),GAME_ORIGIN);assert.equal(ok.headers.get('cache-control'),'no-store');
  for(const origin of [null,'null','https://other.test',GAME_ORIGIN+'.evil.test']){const r=await post(mf,{action:'create'},{origin});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null);}
  assert.equal((await mf.dispatchFetch(ORIGIN+'/online/friends?token=x',{headers:{Origin:ORIGIN}})).status,405);
  for(const raw of ['','nope','null','[]','7','{"action":"raw"}','{"action":"constructor"}','{"action":"create","x":"'+'y'.repeat(2000)+'"}'])assert.deepEqual(await (await post(mf,null,{raw})).json(),{reason:'invalid-message'},raw.slice(0,40));
  assert.deepEqual(readFriends('{"action":"state","token":"'+'A'.repeat(43)+'","id":"x","code":"y"}'),{action:'state',token:'A'.repeat(43)});
});
test('하루 상한: 요청·읽기·쓰기·새 ID를 따로 세고, 닿으면 친구만 멈춘다. 방은 그대로다. 다음 날 풀린다',async t=>{
  const m=await fresh(t,{dayRequests:6}),a=await person(m,'쟈');for(let i=0;i<5;i++)assert.ok((await a.say('state')).me);
  assert.equal((await a.say('state')).reason,'friends-daily');assert.equal((await ask(m,{action:'create'})).reason,'friends-daily');
  const p=await pair(m);assert.ok(p.w2);p.host.close();p.guest.close();
  const s=await store(m);assert.equal((await s.used()).requests,6);await s.skip(86400_000);assert.equal((await s.used()).requests,0);assert.ok((await s.act({action:'state',token:a.token},'x')).me);
  for(const [limits,n] of [[{dayReads:60},60],[{dayWrites:30},30]]){const k=await fresh(t,limits),b=await person(k,'챠');let i=0;while(!(await b.say('state')).reason)assert.ok(++i<n);assert.equal((await b.say('state')).reason,'friends-daily');}
  // 한 곳이 10시간 넘게 계속 만들어도 30개에서 멈추고, 다른 곳은 그대로 만든다
  const greedy=await fresh(t),hog={ip:'192.0.2.70'},clock=await store(greedy);let made=0,why='';
  for(let turn=0;turn<62;turn++){for(let i=0;i<FRIENDS.creates;i++){const r=await ask(greedy,{action:'create'},hog);if(r.token)made++;else why=r.reason;}if(turn<8||turn%20===0)await clock.skip(FRIENDS.windowMs+1);}
  assert.deepEqual([made,why],[FRIENDS.dayNewPerPlace,'place-new-limit']);assert.ok((await ask(greedy,{action:'create'})).token,'다른 곳');
  await clock.skip(86400_000);assert.ok((await ask(greedy,{action:'create'},hog)).token,'다음 날');assert.equal((await clock.raw()).daily.length,1,'지난날 기록은 지운다');
  const few=await fresh(t,{dayNew:2,dayPerPlace:4}),me={ip:'192.0.2.8'};const one=await ask(few,{action:'create'},me);await ask(few,{action:'create'},me);assert.equal((await ask(few,{action:'create'},me)).reason,'friends-new-limit');
  assert.ok((await ask(few,{action:'state',token:one.token},me)).me);assert.equal((await ask(few,{action:'state',token:one.token},me)).reason,'too-many-tries','한 곳에서 하루에 쓸 수 있는 양');assert.ok((await ask(few,{action:'state',token:one.token})).me);
  // 방(80%)과 친구를 더해도 계정 한도 안이다
  assert.ok(FREE.requestsPerDay*LIMITS.dailyShare+FRIENDS.dayRequests<FREE.requestsPerDay&&FREE.workerRequestsPerDay*LIMITS.dailyShare+FRIENDS.dayRequests<FREE.workerRequestsPerDay);
});
test('친구 저장소가 고장 나거나 꺼져 있거나 없어도 방 만들기·입장·연결은 된다',async t=>{
  const broken=await fresh(t,{},{extra:"act(){throw Error('disk secret detail');}"}),off=await fresh(t,{},{bindings:{FRIENDS_ENABLED:'0'}}),gone=await fresh(t,{},{objects:{}});
  for(const [m,reason] of [[broken,'friends-busy'],[off,'friends-off'],[gone,'friends-off']]){
    const r=await post(m,{action:'create'});assert.equal(r.status,503);assert.deepEqual(await r.json(),{reason});
    const p=await pair(m);p.host.send({type:'ready'});p.guest.send({type:'ready'});assert.ok(await p.guest.wait(x=>x.type==='stage'));p.host.close();p.guest.close();
  }
});
test('서버 재시작 뒤에도 ID·친구·신청·차단이 남는다. 친구 저장소가 없던 옛 서버의 방 기록도 그대로 이어진다',async t=>{
  const persist=await mkdtemp(join(tmpdir(),'agp-friends-'));t.after(()=>rm(persist,{recursive:true,force:true}));
  const old=await startOnline({objects:{},persist});const d=await door(old,{action:'create'});assert.ok(d.code);await old.dispose();
  let m=await startOnline({entry:{script:plain},objects,persist});
  const back=await dial(m,d.path);assert.equal((await back.wait(x=>x.type==='error')).reason,'server-restarted','옛 방은 전과 같은 재시작 안내');back.close();
  const a=await person(m,'캬'),b=await person(m,'탸'),c=await person(m,'퍄');await befriend(a,b);await c.to('request',a);await a.to('block',c);const code=(await a.say('backup')).backupCode;await m.dispose();
  m=await startOnline({entry:{script:plain},objects,persist});t.after(()=>m.dispose());
  const now=await ask(m,{action:'state',token:a.token});assert.deepEqual([now.friends.length,now.received.length,now.blocked.length,now.me.code],[1,0,1,a.code]);
  assert.equal((await ask(m,{action:'restore',code})).me.code,a.code);assert.ok((await door(m,{action:'create'})).code);
});
test('배포 설정: 새 저장소는 새 줄로 더하고 이미 올린 m0 줄은 그대로다',async()=>{
  const text=await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'),v=JSON.parse(text.replace(/^\s*\/\/.*$/gm,''));
  assert.deepEqual(v.migrations,[{tag:'m0',new_sqlite_classes:['OnlineRoom','OnlineLobby']},{tag:'m3-friends',new_sqlite_classes:['OnlineFriends']}]);
  assert.deepEqual(v.durable_objects.bindings.map(b=>b.name),['ROOMS','LOBBY','FRIENDS']);assert.equal(v.observability.enabled,false);
});
