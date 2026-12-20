import assert from 'node:assert/strict';
import test from 'node:test';
import {noticeQueue} from '../js/ui/ag07-augment-feedback.js';
const e=(id,kind)=>({id,kind});
test('notice deck prioritises evolution and synergy and caps simultaneous cards',()=>{
 const q=noticeQueue(),ev=e('C01','evolution'),syn=e('combo:redzone','synergy'),fx=e('L02','effect');
 let x=q.next([fx,syn,ev],0,2,()=>true);
 assert.deepEqual(x.opened,[ev,syn]);
 x=q.next([],1300,2,()=>true);assert.equal(x.displayed.length,2);
 x=q.next([],2000,2,()=>true);assert.deepEqual(x.displayed.map(s=>s.event),[ev]);
});
test('viewport cap, inactive effects and duplicate events are respected',()=>{
 const q=noticeQueue(),fx=e('L02','effect'),syn=e('combo:redzone','synergy');
 assert.deepEqual(q.next([fx,fx,syn],0,0,()=>true).opened,[]);
 assert.deepEqual(q.next([],250,1,()=>true).opened,[syn]);
 assert.equal(q.next([],2300,1,x=>x!==fx).displayed.length,0);
 q.clear();assert.deepEqual(q.next([],2400,1,()=>true).displayed,[]);
});
