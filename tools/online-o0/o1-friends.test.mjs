// M3-1: 방 코드·초대 링크, 서버 주소, 보여 주는 세 칸, 결과에 실리는 이름과 랩 기록.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CODE_CHARS,codeOfHash,inviteLink,isRoomCode,readCode,showCode} from '../../js/online/o1-code.js';
import {cleanPerson,DEFAULT_PERSON} from '../../js/online/o1-people.js';
import {serverFor} from '../../js/online/o1-server.js';
import {roomCode} from './room-host.mjs';
import {of,rig} from './o1m-rig.mjs';
test('방 코드: 30글자 8자리, 치우치지 않고, 겹치지 않는다',()=>{
  const seen=new Set(),count={};for(let i=0;i<6000;i++){const c=roomCode();assert.ok(isRoomCode(c),c);seen.add(c);for(const x of c)count[x]=(count[x]??0)+1;}
  assert.equal(seen.size,6000);assert.equal(Object.keys(count).length,CODE_CHARS.length);
  assert.ok(Object.values(count).every(n=>Math.abs(n-1600)<240),JSON.stringify(count)); // 평균 1600, 표준편차 약 39의 6배
});
test('코드와 초대 링크 읽기: 소문자·띄어쓰기·링크 통째로는 되고, 잘린 것은 안 된다',()=>{
  const code='ABCD2345',link=inviteLink('https://ksm040412.github.io/Augment-gp/online-o1.html?check=1#room=OLD',code);
  assert.equal(link,'https://ksm040412.github.io/Augment-gp/online-o1.html#room=ABCD2345');
  for(const v of [code,'abcd-2345',' ab cd-23 45 ',link,'같이 하자 '+link+' 얼른'])assert.equal(readCode(v),code,v);
  for(const v of ['','ABCD234','ABCD23456','ABCD234O','ABCD2341',null,7,'x'.repeat(500),'#room='])assert.equal(readCode(v),null,String(v));
  assert.equal(codeOfHash(''),undefined);assert.equal(codeOfHash('#other'),undefined);assert.equal(codeOfHash('#room=abcd2345'),code);assert.equal(codeOfHash('#room=abc'),null);assert.equal(readCode(showCode(code)),code);
});
test('서버 주소: 공식 주소에서는 설정한 서버로, 비어 있으면 없음, 서버가 준 화면은 그 주소로',()=>{
  const page='https://ksm040412.github.io/Augment-gp/online-o1.html',server='https://augment-gp-online.example.workers.dev';
  assert.equal(serverFor(page,server),'wss://augment-gp-online.example.workers.dev/');assert.equal(serverFor(page,''),'');
  assert.equal(serverFor(server+'/online-o1.html',''),'wss://augment-gp-online.example.workers.dev/');
  assert.equal(serverFor('http://127.0.0.1:8787/online-o1.html',''),'ws://127.0.0.1:8787/');assert.equal(serverFor('http://example.test/x',server),'');
});
test('닉네임·스킨·헬멧: 틀린 칸만 기본값, 모르는 칸은 버린다',()=>{
  const ok={nickname:'가'.repeat(24),livery:'electric-blue',helmet:'helmet-dragon'};
  assert.deepEqual(cleanPerson({...ok,email:'x',records:[1]}),ok);assert.equal(cleanPerson({...ok,nickname:'👨‍👩‍👧'.repeat(24)}).nickname.length,24*8);
  for(const nickname of ['가'.repeat(25),'<b>x</b>','a&b','','   ','\u202Eabc','a\nb',7,null,undefined,{},'x'.repeat(300)])assert.deepEqual(cleanPerson({...ok,nickname}),{...ok,nickname:DEFAULT_PERSON.nickname},String(nickname));
  for(const bad of ['none','__proto__','constructor','',7,null,['electric-blue'],'ELECTRIC-BLUE'])assert.deepEqual(cleanPerson({...ok,livery:bad,helmet:bad}),{...DEFAULT_PERSON,nickname:ok.nickname});
  for(const raw of [null,undefined,7,'x',[]])assert.deepEqual(cleanPerson(raw),DEFAULT_PERSON);
});
test('결과: 두 사람의 이름표, 랩 기록, 출발 칸이 실리고 순위·점수는 그대로다',()=>{
  const g=rig(73),a=g.join(),b=g.join();g.ready();g.run();const [r]=of(a,'result');assert.deepEqual(r,of(b,'result')[0]);
  assert.deepEqual(r.people,{'car-0':DEFAULT_PERSON,'car-1':DEFAULT_PERSON});assert.deepEqual(r.slots,{'car-0':g.room.race.byId['car-0'].slot,'car-1':g.room.race.byId['car-1'].slot});
  assert.deepEqual(Object.keys(r.lapTimes),['car-0','car-1'],'결과 화면이 쓰는 두 사람의 것만 보낸다');
  for(const e of r.entries.filter(e=>r.people[e.carId])){const laps=r.lapTimes[e.carId];assert.equal(laps.length,g.room.race.laps);assert.equal(Math.min(...laps),e.bestLap);}
});
