import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcademyStore} from '../js/ui/academy-storage.js';
import {lessonHref,LESSONS} from '../js/ui/academy-lessons.js';
function storage(){const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v))};}
test('academy starts with an optional offer; skipping neither awards graduation nor locks future lessons',()=>{
  const l=storage(), s=createAcademyStore(l);assert.equal(s.snapshot().offered,false);
  s.dismiss();assert.equal(s.snapshot().offered,true);assert.equal(s.snapshot().current,1);
  for(let n=1;n<=8;n++){s.start(n);s.skip(n);}
  assert.equal(s.snapshot().graduated,false);assert.deepEqual(s.snapshot().rows,Array(8).fill('skipped'));
  s.start(8);s.complete(8);assert.equal(s.snapshot().graduated,true);
  s.skip(8);assert.equal(s.snapshot().rows[7],'completed');
});
test('cross-tab completions are monotonic and independent of active lesson and season storage',()=>{
  const l=storage(),a=createAcademyStore(l),b=createAcademyStore(l);l.setItem('official-season','existing');
  a.start(3);assert.equal(b.snapshot().current,3);a.complete(3);b.complete(1);a.skip(1);
  assert.equal(a.snapshot().rows[0],'completed');assert.equal(b.snapshot().rows[2],'completed');
  a.start(5);assert.equal(createAcademyStore(l).snapshot().current,5);assert.equal(l.getItem('official-season'),'existing');
  assert.ok([...l.data.keys()].every(k=>k==='official-season'||k.startsWith('agp:academy:v1:')));
});
test('blocked and partially failing storage never prevents play; session fallback persists a reload',()=>{
  const t=storage(),blocked={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
  const a=createAcademyStore(blocked,t);assert.equal(a.start(4),'tab');assert.equal(a.complete(4),'tab');
  assert.equal(createAcademyStore(blocked,t).snapshot().rows[3],'completed');
  const b=createAcademyStore(blocked,blocked);assert.equal(b.start(1),'memory');assert.equal(b.complete(1),'memory');assert.equal(b.snapshot().rows[0],'completed');
});
test('corrupt markers never confer passes, URL only allows the eight training modules',()=>{
  const l=storage(),s=createAcademyStore(l);l.setItem('agp:academy:v1:pass8','2');assert.equal(s.snapshot().graduated,false);
  assert.equal(LESSONS.length,8);for(const n of [-1,0,1.5,9,'1',NaN]){assert.throws(()=>lessonHref(n));assert.throws(()=>s.complete(n));}
  for(let i=1;i<=8;i++){const u=new URL(lessonHref(i),'http://localhost/Augment-gp/');assert.equal(u.pathname,'/Augment-gp/');assert.deepEqual([...u.searchParams],[['view','3d'],['race','1'],['academy',String(i)]]);}
});

test('retrying a skipped or finished lesson resumes the chosen course after navigating away',()=>{
  const l=storage(),a=createAcademyStore(l);
  a.start(4);a.skip(4);a.start(4);assert.equal(createAcademyStore(l).snapshot().current,4);
  a.complete(4);assert.equal(a.snapshot().current,1);a.start(4);assert.equal(a.snapshot().current,4);
});
test('write-blocked durable store cannot mask newer tab progress after access recovers',()=>{
  const l=storage(),t=storage(),a=createAcademyStore(l,t);
  a.start(2);const set=l.setItem;l.setItem=()=>{throw Error('quota')};a.start(5);
  l.setItem=set;assert.equal(createAcademyStore(l,t).snapshot().current,5);
  a.complete(5);assert.equal(createAcademyStore(l,t).snapshot().current,1);
});
