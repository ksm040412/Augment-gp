import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAMPIONSHIP_SCHEDULE } from '../js/sim/championship.js';
import { CAREER_RECORD_VERSION, DEFAULT_CAREER_NICKNAME } from '../js/sim/career.js';
import {
  CAREER_KEY as KEY, PREVIEW_CAREER_KEY, CAREER_INITIAL_EPOCH as initial,
  readCareer, mergeCareerReceipts, changeCareerNickname, exportCareerCode,
  previewCareerImport, commitCareerImport, resetCareer,
} from '../js/ui/career-storage.js';

function memory() {
  const bytes=new Map();
  return {writes:0,reads:0,blockedRead:false,blockedWrite:false,
    getItem(k){this.reads++;if(this.blockedRead)throw Error('blocked read');return bytes.get(k)??null;},
    setItem(k,v){if(this.blockedWrite)throw Error('quota');bytes.set(k,String(v));this.writes++;},
  };
}
function event(runId='run:1',round=1,extra={}) {
  const rank=4;
  return {runId,round,trackId:CHAMPIONSHIP_SCHEDULE[round-1],difficulty:'normal',rank,points:5,
    elapsedMs:407000,bestLapMs:36615,fastestLap:false,augments:['C01','C02','R01','L01'],
    overtakes:2,recordVersion:CAREER_RECORD_VERSION,
    final:round===10?{rank,points:50,wins:0,podiums:0,rounds:CHAMPIONSHIP_SCHEDULE.map(trackId=>({trackId,rank}))}:null,
    ...extra};
}
const receipt=(event,epoch=initial)=>({epoch,verified:true,event});
const merge=(storage,...events)=>mergeCareerReceipts(events.map(e=>receipt(e)),{storage});
function setGlobal(t,key,value){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
}
const approved=(token,storage)=>commitCareerImport(token,{storage,confirmed:true});
const reset=(storage,expectedRaw)=>resetCareer({storage,expectedRaw,confirmed:true,confirmText:'커리어 초기화'});

test('fresh profile neither reads nor writes the championship key and never creates a record by viewing it',()=>{
  const storage=memory();
  storage.setItem('augment-gp.championship.v1','untouched');
  const before=storage.writes;
  const r=readCareer(storage);
  assert.ok(r.ok); assert.equal(r.raw,null);
  assert.deepEqual(r.data.events,[]);assert.equal(r.data.epoch,initial);assert.equal(r.data.nickname,DEFAULT_CAREER_NICKNAME);
  assert.match(exportCareerCode(storage),/^AGPC1\./);
  assert.equal(storage.writes,before);assert.equal(storage.getItem('augment-gp.championship.v1'),'untouched');
});
test('concurrent same race plus distinct same-seeded runs: stored once for each unique run and round',async()=>{
  const storage=memory();
  const inputs=[event(),event(),event('run:2',1),event('run:1',2),event('run:1',2)];
  const all=await Promise.all(inputs.map(e=>merge(storage,e)));
  assert.ok(all.every(r=>r.ok));assert.equal(all.reduce((n,r)=>n+r.accepted,0),3);
  assert.equal(all.reduce((n,r)=>n+r.duplicates,0),2);assert.equal(storage.writes,3);
  assert.deepEqual(readCareer(storage).data.events.map(e=>[e.runId,e.round]),[['run:1',1],['run:2',1],['run:1',2]]);
  const replay=await merge(storage,event('run:1',1,{elapsedMs:426000}));
  assert.equal(replay.conflicts,1);assert.equal(replay.duplicates,1);assert.equal(replay.data.events[0].elapsedMs,407000);
});
test('nickname keeps XP receipts and waits for expected revision; invalid nickname never advances revision',async()=>{
  const storage=memory();
  const empty=readCareer(storage),one=await merge(storage,event());
  assert.equal((await changeCareerNickname('한글 Driver',{storage,expectedRaw:empty.raw})).code,'conflict');
  const renamed=await changeCareerNickname('한글 Driver',{storage,expectedRaw:one.raw});
  assert.ok(renamed.ok);assert.equal(renamed.data.nickname,'한글 Driver');assert.deepEqual(renamed.data.events,one.data.events);
  assert.equal((await changeCareerNickname({}, {storage})).ok,false);assert.equal(storage.getItem(KEY),renamed.raw);
});
test('read denied and write denied are different: old bytes survive, batch retry does not duplicate a receipt',async()=>{
  const storage=memory();const before=await merge(storage,event());
  storage.blockedRead=true;
  const failed=await merge(storage,event('run:1',2));
  assert.equal(failed.code,'unavailable');assert.equal(storage.writes,1);
  storage.blockedRead=false;storage.blockedWrite=true;
  assert.equal((await merge(storage,event('run:1',2))).code,'write-failed');
  assert.equal(storage.getItem(KEY),before.raw);
  storage.blockedWrite=false;
  const ok=await merge(storage,event(),event('run:1',2));assert.ok(ok.ok);assert.equal(ok.accepted,1);assert.equal(ok.duplicates,1);
});
test('corrupt/unsupported old bytes never become an empty profile or get overwritten by an import/reset/new receipt',async()=>{
  for(const bad of ['','{','null',JSON.stringify({version:5,epoch:initial,nickname:'드라이버',events:[]}),JSON.stringify({version:1,epoch:initial,nickname:'루키',events:[event(),event()]})]){
    const storage=memory();storage.setItem(KEY,bad);
    assert.equal(readCareer(storage).code,'corrupt');
    assert.throws(()=>exportCareerCode(storage));
    assert.equal(previewCareerImport(exportCareerCode(memory()),{storage}).code,'corrupt');
    assert.equal((await merge(storage,event())).code,'corrupt');assert.equal((await reset(storage,bad)).code,'corrupt');
    assert.equal(storage.getItem(KEY),bad);
  }
});
test('all-or-nothing for malformed event after valid; contradictory difficulty never persists',async()=>{
  const storage=memory();const state=await merge(storage,event());
  assert.equal((await merge(storage,event('run:2',1),event('run:1',2,{rank:99}))).code,'invalid');
  const different=await merge(storage,event('run:1',2,{difficulty:'hard'}));
  assert.ok(different.ok);assert.equal(different.skipped,1);assert.equal(different.conflicts,1);
  assert.equal(storage.getItem(KEY),state.raw);
});
test('two explicit confirmations and current snapshot required to reset, stale receipt never revives the career; seasons untouched',async()=>{
  const storage=memory();storage.setItem('augment-gp.championship.v1','keep');
  const before=await merge(storage,event());
  for(const options of [{},{confirmed:true},{confirmed:true,confirmText:'reset'},{confirmText:'커리어 초기화'}])
    assert.equal((await resetCareer({storage,expectedRaw:before.raw,...options})).code,'unconfirmed');
  const next=await changeCareerNickname('나',{storage});assert.equal((await reset(storage,before.raw)).code,'conflict');
  const cleared=await reset(storage,next.raw);assert.ok(cleared.ok);assert.notEqual(cleared.data.epoch,initial);assert.equal(cleared.data.events.length,0);
  const stale=await merge(storage,event());assert.equal(stale.stale,1);assert.equal(stale.raw,cleared.raw);
  const ok=await mergeCareerReceipts([receipt(event('new-season'),cleared.data.epoch)],{storage});
  assert.ok(ok.ok);assert.equal(ok.data.events.length,1);assert.equal(storage.getItem('augment-gp.championship.v1'),'keep');
});
test('valid but branched last round cannot replace known rank or block unrelated new official receipts',async()=>{
  const storage=memory();const old=await merge(storage,event('x',1,{rank:3,points:6}));
  assert.ok(old.ok);
  const fork=event('x',10); // claims round one was fourth, not third
  const r=await merge(storage,fork,event('y',1));
  assert.ok(r.ok);assert.equal(r.accepted,1);assert.equal(r.skipped,1);assert.equal(r.conflicts,1);
  assert.deepEqual(r.data.events.map(e=>[e.runId,e.round,e.rank]),[['x',1,3],['y',1,4]]);
  const replay=await merge(storage,fork,event('y',1));assert.equal(replay.raw,r.raw);
  assert.equal(replay.accepted,0);assert.equal(replay.duplicates,1);assert.equal(replay.conflicts,1);
  // Reversing the order of delivery doesn't allow a late incompatible round to rewrite an archived final.
  const a=memory();assert.ok((await merge(a,fork)).ok);
  const late=await merge(a,event('x',1,{rank:3,points:6}),event('z'));
  assert.equal(late.skipped,1);assert.equal(late.accepted,1);assert.equal(late.data.events[0].final.points,50);
});
test('explicitly confirmed backup after reset restores records and nickname, not an old generation of pending receipts',async()=>{
  const storage=memory();await changeCareerNickname('승모',{storage});const old=await merge(storage,event());
  const code=exportCareerCode(storage),cleared=await reset(storage,old.raw);
  const p=previewCareerImport(code,{storage});assert.equal(p.summary.retainedNickname,'승모');
  const restored=await approved(p.token,storage);assert.ok(restored.ok);
  assert.equal(restored.data.epoch,cleared.data.epoch);assert.equal(restored.data.nickname,'승모');assert.equal(restored.data.events.length,1);
  const stale=await merge(storage,event('lost-previous-generation'));assert.equal(stale.stale,1);assert.equal(stale.raw,restored.raw);
});
test('UTF-8 portable backup preview is read-only; unused receipt recovered once; older backup cannot roll back XP or nickname',async()=>{
  const source=memory(), dest=memory();
  await changeCareerNickname('드라이버 가나다',{storage:source});
  await merge(source,event());const olderCode=exportCareerCode(source);
  await merge(source,event('run:1',2));const code=exportCareerCode(source);
  const p=previewCareerImport(code,{storage:dest});assert.ok(p.ok);
  assert.equal(dest.writes,0);assert.equal(p.summary.relation,'newer');assert.equal(p.summary.added,2);
  assert.equal((await commitCareerImport(p.token,{storage:dest})).code,'unconfirmed');assert.equal(dest.writes,0);
  assert.ok((await approved(p.token,dest)).ok);assert.equal(readCareer(dest).data.nickname,'드라이버 가나다');
  assert.equal((await approved(p.token,dest)).code,'unconfirmed');
  await changeCareerNickname('현재 이름',{storage:dest});
  const old=previewCareerImport(olderCode,{storage:dest});assert.equal(old.summary.relation,'older');assert.equal(old.summary.added,0);
  const before=dest.getItem(KEY);assert.ok((await approved(old.token,dest)).ok);assert.equal(dest.getItem(KEY),before);
  const same=previewCareerImport(code,{storage:dest});assert.equal(same.summary.relation,'same');assert.equal(same.summary.duplicates,2);
  assert.equal(same.summary.retainedNickname,'현재 이름');
});
test('backup preview bound to storage and exact current snapshot; retry after quota error, cannot silently clobber another tab',async()=>{
  const a=memory(),b=memory();await merge(a,event());
  const code=exportCareerCode(a); const p=previewCareerImport(code,{storage:b});
  assert.equal((await approved(p.token,memory())).code,'conflict');
  await changeCareerNickname('다른 탭',{storage:b});assert.equal((await approved(p.token,b)).code,'conflict');
  const p2=previewCareerImport(code,{storage:b});const before=b.getItem(KEY);
  b.blockedWrite=true;assert.equal((await approved(p2.token,b)).code,'write-failed');assert.equal(b.getItem(KEY),before);
  b.blockedWrite=false;assert.ok((await approved(p2.token,b)).ok);assert.equal(readCareer(b).data.nickname,'다른 탭');
});
test('conflicting season branch never spliced into a local final; independent new season may be imported',async()=>{
  const remote=memory(), local=memory();
  await merge(local,event()); await merge(remote,event('run:1',1,{elapsedMs:409000}),event('run:1',2),event('run:2',1));
  const p=previewCareerImport(exportCareerCode(remote),{storage:local});assert.ok(p.ok);
  assert.equal(p.summary.conflicts,1);assert.equal(p.summary.added,1);assert.equal(p.summary.skipped,1);
  const done=await approved(p.token,local);assert.deepEqual(done.data.events.map(e=>[e.runId,e.round,e.elapsedMs]),[['run:1',1,407000],['run:2',1,407000]]);
});
test('backup with a final contradicting a disjoint local round can recover an unrelated season without adding a false trophy',async()=>{
  const a=memory(),b=memory();await merge(b,event('x',1,{rank:3,points:6}));
  await merge(a,event('x',10),event('y',1));
  const p=previewCareerImport(exportCareerCode(a),{storage:b});assert.ok(p.ok);
  assert.equal(p.summary.added,1);assert.equal(p.summary.skipped,1);assert.equal(p.summary.conflicts,1);
  const done=await approved(p.token,b);assert.deepEqual(done.data.events.map(e=>[e.runId,e.round]),[['x',1],['y',1]]);
});
test('recovered earlier round imported before a later round without changing existing order of other runs',async()=>{
  const a=memory(),b=memory();await merge(b,event('run:1',3),event('run:2',1));await merge(a,event('run:1',1),event('run:1',2));
  const p=previewCareerImport(exportCareerCode(a),{storage:b});assert.ok(p.ok);
  const result=await approved(p.token,b);assert.ok(result.ok);
  assert.deepEqual(result.data.events.map(e=>e.runId+'/'+e.round),['run:1/1','run:1/2','run:1/3','run:2/1']);
});
test('wrong-format, season code, malformed base64 and duplicate event inside backup are refused before mutation',()=>{
  const storage=memory();
  for(const code of ['AGP5-1.e30=','AGPC1.====','AGPC1.e30=','AGPC1.'+Buffer.from(JSON.stringify({
    version:1,epoch:initial,nickname:'드라이버',events:[event(),event()]})).toString('base64')]){
    assert.equal(previewCareerImport(code,{storage}).code,'invalid-code');
  }
  assert.equal(storage.writes,0);
});
test('official and hosted trial have separate keys and backup prefixes; a preview backup cannot award official XP',async(t)=>{
  const storage=memory();await merge(storage,event('official'));
  const officialRaw=storage.getItem(KEY), code=exportCareerCode(storage);
  setGlobal(t,'location',{hostname:'agp-preview.example.chatgpt.site'});
  assert.equal(readCareer(storage).raw,null);
  assert.equal(previewCareerImport(code,{storage}).code,'scope');
  assert.ok((await merge(storage,event('trial'))).ok);assert.equal(storage.getItem(KEY),officialRaw);
  assert.ok(storage.getItem(PREVIEW_CAREER_KEY));
  const testCode=exportCareerCode(storage);assert.match(testCode,/^AGPC1P\./);
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hostname:'ksm040412.github.io'}});
  assert.equal(previewCareerImport(testCode,{storage}).code,'scope');
  assert.equal(readCareer(storage).data.events[0].runId,'official');
});
test('Web Locks unavailable: browser mutations fail closed while reads and backup remain available',async t=>{
  setGlobal(t,'window',{});setGlobal(t,'navigator',{});
  const storage=memory();const before=exportCareerCode(storage);
  assert.equal((await merge(storage,event())).code,'no-lock');assert.equal(storage.writes,0);
  assert.equal(exportCareerCode(storage),before);
});
test('Web Lock wraps reads and a single write; fail if another context has altered the reviewed snapshot',async t=>{
  let inLock=false;const names=[];
  setGlobal(t,'navigator',{locks:{async request(name,fn){names.push(name);inLock=true;try{return await fn();}finally{inLock=false;}}}});
  let reads=0,writes=0;
  const store={getItem(){assert.ok(inLock);return reads++===0?null:'CONCURRENT';},setItem(){writes++;}};
  const changed=await merge(store,event());assert.equal(changed.code,'conflict');assert.equal(writes,0);assert.deepEqual(names,[KEY]);
});
test('synthetic long-play persistence and UTF-8 code scale: 30 / 100 / 300 ten-race seasons; no per-tick records',async t=>{
  const storage=memory(), sizes=[];
  let from=0;
  for(const seasons of [30,100,300]){
    const data=[];
    for(let i=from;i<seasons;i++) for(let round=1;round<=10;round++) data.push(receipt(event('measure-career-'+i,round)));
    const r=await mergeCareerReceipts(data,{storage});assert.ok(r.ok,r.error);
    const bytes=Buffer.byteLength(r.raw),codeChars=exportCareerCode(storage).length;
    assert.equal(r.data.events.length,seasons*10);assert.ok(bytes<seasons*5000);
    sizes.push({seasons,races:r.data.events.length,utf8:bytes,utf16Units:r.raw.length,backupChars:codeChars});
    from=seasons;
  }
  t.diagnostic('Synthetic only; no race/replay data: '+JSON.stringify(sizes));
});
