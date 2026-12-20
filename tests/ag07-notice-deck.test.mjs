import assert from 'node:assert/strict';
import test from 'node:test';
import {noticeQueue} from '../js/ui/ag07-augment-feedback.js';
const e=(id,kind)=>({id,kind});
test('notice deck prioritises evolution and synergy and caps simultaneous cards',()=>{
 const q=noticeQueue(),ev=e('C01','evolution'),syn=e('combo:redzone','synergy'),fx=e('L02','effect');
 let x=q.next([fx,syn,ev],0,2,()=>true);
 assert.deepEqual(x.opened,[ev,syn]);
 x=q.next([],1300,2,()=>true);assert.equal(x.displayed.length,2);
 x=q.next([],2000,2,()=>true);assert.deepEqual(x.displayed.map(s=>s.event),[ev,fx]);
});
test('viewport cap, inactive effects and duplicate events are respected',()=>{
 const q=noticeQueue(),fx=e('L02','effect'),syn=e('combo:redzone','synergy');
 assert.deepEqual(q.next([fx,fx,syn],0,0,()=>true).opened,[]);
 assert.deepEqual(q.next([],250,1,()=>true).opened,[syn]);
 assert.equal(q.next([],2300,1,x=>x!==fx).displayed.length,0);
 q.clear();assert.deepEqual(q.next([],2400,1,()=>true).displayed,[]);
});

test('one mobile slot does not lose a durable completion behind an evolution or a long start prompt',()=>{
 const q=noticeQueue(),ev=e('C01','evolution'),syn=e('combo:engine','synergy'),fx=e('C01','effect');
 assert.deepEqual(q.next([fx,syn,ev],0,0,()=>true).opened,[]);
 assert.deepEqual(q.next([],9000,1,()=>true).opened,[ev]);
 assert.deepEqual(q.next([],11500,1,()=>true).opened,[syn]);
 assert.deepEqual(q.next([],13500,1,()=>true).opened,[fx]);
});
test('a queued completed receipt survives suspension; shown or ended effects are not replayed',()=>{
 const q=noticeQueue(),ev=e('C01','evolution'),syn=e('combo:engine','synergy'),fx=e('L04','effect');
 q.next([ev,syn,fx],0,1,()=>true);q.suspend();
 assert.deepEqual(q.next([],16000,1,()=>true).opened,[syn]);
 assert.deepEqual(q.next([],19000,2,()=>true).displayed,[]);
});
test('rotating to one slot or a start prompt shelves an occupied row without a second opening',()=>{
 const q=noticeQueue(),ev=e('C01','evolution'),fx=e('C01','effect');
 assert.deepEqual(q.next([ev,fx],0,2,()=>true).opened,[ev,fx]);
 assert.deepEqual(q.next([],300,1,()=>true).displayed.map(x=>x.event),[ev]);
 assert.deepEqual(q.next([],400,0,()=>true).displayed,[]);
 const s=q.next([],6500,2,()=>true);assert.deepEqual(s.opened,[]);
 assert.deepEqual(s.displayed.map(x=>[x.event,x.until]),[[ev,8600],[fx,7700]]);
});
