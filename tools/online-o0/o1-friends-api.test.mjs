// 친구 화면의 요청과 번호표 보관(브라우저 없이). 실제 서버에 요청하지 않는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFriendsApi} from '../../js/online/o1-friends-api.js';
import {ONLINE_ID_KEY,createIdStore} from '../../js/online/o1-id-store.js';
import {FRIEND_WHY} from '../../js/online/o1-friends.js';
import {friendsStatus} from '../online-cloudflare/src/friends-door.mjs';
import {readFile} from 'node:fs/promises';
const T='A'.repeat(43),U='B'.repeat(43);
const box=(o={})=>{const m=new Map(Object.entries(o));return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const make=(storage,answer,o={})=>{const sent=[],store=createIdStore(storage);
  const api=createFriendsApi({endpoint:'wss://online.test/',store,profile:()=>({nickname:'나'}),online:()=>true,locks:null,
    fetcher:async(url,init)=>{sent.push({url,...JSON.parse(init.body)});const v=await answer(sent.at(-1));return {ok:!v.reason,json:async()=>v};},...o});return {api,sent,store};};

test('번호표는 한 열쇠에만 두고 다른 저장은 건드리지 않는다. 모양이 틀린 값은 없는 것으로 본다',()=>{
  const s=box({'augment-gp.career':'x'}),store=createIdStore(s);assert.equal(store.read(),null);assert.equal(store.works(),true);assert.equal(store.save(T),true);
  assert.deepEqual([...s.m.keys()].sort(),['augment-gp.career',ONLINE_ID_KEY]);store.clear(U);assert.equal(store.read(),T,'다른 번호표로 바뀐 뒤의 늦은 지우기');store.clear(T);assert.deepEqual([...s.m.keys()],['augment-gp.career']);
  for(const bad of ['','{','null','{"token":7}','{"token":"짧음"}'])assert.equal(createIdStore(box({[ONLINE_ID_KEY]:bad})).read(),null);
  const shut={getItem(){throw Error();},setItem(){throw Error();},removeItem(){throw Error();}};assert.deepEqual([createIdStore(shut).works(),createIdStore(shut).read(),createIdStore(shut).save(T),createIdStore(null).works()],[false,null,false,false]);
});
test('주소에는 아무것도 붙지 않고, 번호표가 없으면 ID 만들기와 되찾기만 보낸다',async()=>{
  const {api,sent,store}=make(box(),()=>({token:T,me:{}}));
  assert.deepEqual(await api.ask('state'),{reason:'signed-out'});assert.equal(sent.length,0);
  const r=await api.ask('create');assert.equal('token' in r,false,'번호표는 화면으로 넘기지 않는다');assert.equal(store.read(),T);
  await api.ask('request',{code:'AGP-ABCD-2345'});assert.deepEqual(sent,[{url:'https://online.test/online/friends',action:'create',profile:{nickname:'나'}},{url:'https://online.test/online/friends',action:'request',token:T,code:'AGP-ABCD-2345'}]);
});
test('끊긴 번호표와 지운 ID는 이 기기에서도 지운다. 그사이 다른 탭이 바꾼 번호표는 지우지 않는다',async()=>{
  for(const answer of [{reason:'signed-out'},{deleted:true}]){const s=box(),k=make(s,()=>answer);k.store.save(T);await k.api.ask('state');assert.equal(k.store.read(),null);assert.equal(k.api.lost(),!answer.deleted,'끊긴 기기에는 이유를 남긴다');k.store.save(U);assert.equal(k.api.lost(),false);}
  const s=box(),k=make(s,()=>{k.store.save(U);return {reason:'signed-out'};});k.store.save(T);await k.api.ask('state');assert.equal(k.store.read(),U);
});
test('저장이 막힌 브라우저에서는 ID를 만들지 않는다. 오프라인·고장·이상한 답은 이유로 돌려준다',async()=>{
  const shut=make({getItem:()=>null,setItem(){throw Error();},removeItem(){}},()=>({token:T}));assert.deepEqual(await shut.api.ask('create'),{reason:'no-storage'});assert.equal(shut.sent.length,0);
  assert.deepEqual(await make(box(),()=>({}),{online:()=>false}).api.ask('create'),{reason:'offline'});assert.deepEqual(await make(box(),()=>({}),{endpoint:''}).api.ask('create'),{reason:'no-address'});
  assert.deepEqual(await make(box(),()=>{throw Error('끊김');}).api.ask('create'),{reason:'blocked'});
  assert.deepEqual(await make(box(),()=>null,{fetcher:async()=>({ok:true,json:async()=>null})}).api.ask('create'),{reason:'blocked'});
  assert.deepEqual(await make(box(),()=>null,{timeoutMs:5,fetcher:(u,i)=>new Promise((_,no)=>i.signal.addEventListener('abort',()=>no(Error('늦음'))))}).api.ask('create'),{reason:'blocked'});
});
test('두 탭에서 동시에 만들어도 ID는 하나다',async()=>{
  let last=Promise.resolve(),made=0;const locks={request:(_,f)=>last=last.then(f)},s=box();
  const open=()=>make(s,m=>m.token?{me:{}}:(made++,{token:T,me:{}}),{locks}).api;await Promise.all([open().ask('create'),open().ask('create')]);assert.equal(made,1);
});
test('서버가 보내는 모든 거절 이유에 쉬운 안내가 있다',async()=>{
  const src=await Promise.all(['friends-object.mjs','friends-door.mjs'].map(f=>readFile(new URL('../online-cloudflare/src/'+f,import.meta.url),'utf8')));
  const found=new Set(src.flatMap(s=>[...s.matchAll(/no\('([\w-]+)'\)|reason:'([\w-]+)'/g)].map(m=>m[1]??m[2])));
  assert.ok(found.size>20&&found.has('place-new-limit'));
  for(const r of ['invalid-message','confirm-delete','forbidden-origin','confirm-switch'])found.delete(r); // 화면이 정상으로 쓰면 나오지 않거나 따로 처리한다
  for(const r of found){assert.equal(typeof FRIEND_WHY[r],'string',r);assert.ok(friendsStatus(r)>=400);}
});
