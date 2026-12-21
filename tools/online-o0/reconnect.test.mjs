// Real loopback WebSockets + manual server wall clock. No external service, game
// saves or changes to the shipping selection rules. Timeout is not a real sleep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startO0Server } from './server.mjs';
import { connectProbe,joinPair,readyPair } from './probe-client.mjs';

const after = p=>({after:p.messages.length});
async function setup(t,aiCount=0) {
  const clock={now:100_000};
  const server=await startO0Server({manual:true,now:()=>clock.now,seed:41,aiCount});
  t.after(()=>server.close());
  const pair=await joinPair(server,{aiCount});
  t.after(()=>Promise.all([pair.host.close(),pair.guest.close()]));
  const [a,b]=await readyPair(pair.host,pair.guest);
  const resume=async welcome=>{
    const p=await connectProbe(server.url); t.after(()=>p.close());
    p.send({type:'resume',code:welcome.code,token:welcome.token});
    const w=await p.wait(m=>m.type==='welcome');
    assert.equal(w.carId,welcome.carId);assert.equal(w.runId,welcome.runId);
    assert.equal(w.participantId,welcome.participantId);
    return [p,await p.wait(m=>m.type==='selectionState')];
  };
  return {...pair,clock,resume,a,b};
}
function ownState(state,room,seat) {
  const car=room.deck.cars[seat.carId];
  assert.equal(state.runId,room.runId);assert.equal(state.carId,seat.carId);
  assert.equal(state.receiptOnly,true);assert.equal(state.phase,room.phase);
  assert.equal(state.seq,room.seq);assert.equal(state.rolls,car.remainingRerolls);
  assert.deepEqual(state.owned,car.owned);
  assert.deepEqual(state.committed.map(r=>[r.lap,r.card]),car.history.map(r=>[r.lap,r.cardId]));
  assert.deepEqual(state.committed.map(r=>r.seq),Array.from({length:car.history.length},(_,i)=>i+1));
  assert.deepEqual(state.committed.map(r=>r.stage),['START_PICK','LAP_3_PICK','LAP_5_PICK','LAP_7_PICK'].slice(0,car.history.length));
}
function pick(p,stage,slot) {p.send({type:'pick',seq:stage.seq,slot,revision:stage.revision});}
async function reroll(p,stage,slot) {
  const from=after(p);
  p.send({type:'reroll',seq:stage.seq,slot,op:1,revision:stage.revision});
  const next=await p.wait(m=>m.type==='stage'&&m.seq===stage.seq&&m.revision===stage.revision+1,from);
  assert.notEqual(next.offers[slot],stage.offers[slot]);assert.equal(next.rolls,stage.rolls-1);
  return next;
}

test('disconnect during PICK after own lock; peer commits; resume restores private paid card and rolls exactly once',async t=>{
  const {host,guest,w1,w2,room,a,b,resume}=await setup(t,6);
  const rolled=await reroll(guest,b,1);
  // Stay away from the fallback slot, and choose the replacement rather than the discarded card.
  pick(guest,rolled,1);
  await guest.wait(m=>m.type==='selectionState'&&m.active?.lockedCard===rolled.offers[1]);
  await guest.close();await host.barrier(801);
  assert.equal(room.phase,'PICK');assert.equal(room.receipts.length,0);
  const selected=await host.wait(m=>m.type==='selected'&&m.participantId===w2.participantId);
  assert.deepEqual(Object.keys(selected).sort(),['participantId','seq','type']);
  const from=after(host);
  pick(host,a,0);
  const publicBatch=await host.wait(m=>m.type==='applied',from);
  const hostView=await host.wait(m=>m.type==='selectionState'&&m.active===null,from);
  ownState(hostView,room,w1);
  assert.equal(publicBatch.cards.find(c=>c.carId===w2.carId).card,rolled.offers[1]);
  const ledger=room.receipts.slice(),deck=room.deck;
  assert.equal(ledger.length,8);
  const [back,view]=await resume(w2);
  ownState(view,room,w2);
  assert.deepEqual(view.owned,[rolled.offers[1]]);assert.equal(view.rolls,rolled.rolls);
  assert.equal(view.active,null);
  assert.ok(!back.messages.some(r=>r.msg.type==='applied'||r.msg.type==='stage'));
  const stale=after(back);
  pick(back,rolled,1);back.send({type:'reroll',seq:rolled.seq,slot:1,op:1,revision:rolled.revision});
  await back.barrier(802);
  assert.deepEqual(back.messages.slice(stale.after).filter(r=>r.msg.type==='error').map(r=>r.msg.reason),
    ['stale-stage','stale-stage']);
  await back.close();await host.barrier(803);
  const [,again]=await resume(w2);assert.deepEqual(again,view);
  assert.strictEqual(room.deck,deck);assert.deepEqual(room.receipts,ledger);
});

test('rejoin before commit restores locked private slot and exact rolled offer without exposing it to the opponent',async t=>{
  const {host,guest,w1,w2,room,a,b,resume}=await setup(t);
  const rolled=await reroll(guest,b,2);
  pick(guest,rolled,2);await guest.barrier(810);
  await guest.close();await host.barrier(811);
  const [back,view]=await resume(w2);
  const restored=await back.wait(m=>m.type==='stage');
  ownState(view,room,w2);
  assert.deepEqual(view.owned,[]);assert.deepEqual(view.committed,[]);
  assert.deepEqual(view.active,{seq:1,stage:'START_PICK',revision:rolled.revision,lockedCard:rolled.offers[2]});
  assert.equal(restored.locked,true);assert.equal(restored.lockedCard,rolled.offers[2]);
  assert.equal(restored.op,rolled.op);assert.equal(restored.deadline,rolled.deadline);
  assert.deepEqual(restored.offers,rolled.offers);
  const denied=after(back);
  pick(back,restored,0);back.send({type:'reroll',seq:1,slot:0,op:2,revision:restored.revision});
  await back.barrier(812);
  assert.deepEqual(back.messages.slice(denied.after).filter(r=>r.msg.type==='error').map(r=>r.msg.reason),
    ['choice-locked','choice-locked']);
  assert.equal(room.receipts.length,0);
  assert.ok(host.messages.filter(r=>r.msg.type==='selectionState').every(({msg:m})=>
    m.carId===w1.carId&&(!m.active||m.active.lockedCard===null)&&!m.committed.length));
  assert.ok(host.messages.filter(r=>r.msg.type==='stage').every(({msg:m})=>
    m.lockedCard===null&&JSON.stringify(m.offers)===JSON.stringify(a.offers)));
  pick(host,a,0);
  const paid=await back.wait(m=>m.type==='selectionState'&&m.active===null&&m.committed.length===1);
  ownState(paid,room,w2);assert.deepEqual(paid.owned,[rolled.offers[2]]);
});

test('resume at LAP_3_PICK deadline commits the CURRENT timeout slot once, preserves earlier picks, then survives RESUME and GO',async t=>{
  const {host,guest,w2,room,a,b,clock,resume}=await setup(t);
  pick(guest,b,1);pick(host,a,2);
  await guest.wait(m=>m.type==='applied'&&m.seq===1);
  // This regression isolates the disconnect boundary, not lap detection. Open the same canonical
  // round-3 offer transition driven by the human leader in the separate real 10-lap lifecycle test.
  const from=after(guest);room.open(clock.now);
  const mid=await guest.wait(m=>m.type==='stage'&&m.seq===2,from);
  const rolled=await reroll(guest,mid,0);assert.equal(room.receipts.length,2);
  clock.now=mid.deadline-500;
  await guest.close();await host.barrier(820);
  clock.now=mid.deadline;
  // No poll before resume: reconnect() itself crosses the authoritative deadline.
  const [back,view]=await resume(w2);
  ownState(view,room,w2);assert.equal(view.phase,'RESUME');assert.equal(view.active,null);
  assert.deepEqual(view.owned,[b.offers[1],rolled.offers[0]]);assert.equal(view.rolls,rolled.rolls);
  const snap=await back.wait(m=>m.type==='snapshot');assert.equal(snap.deadline,clock.now+3000);
  assert.equal(room.receipts.length,4);assert.equal(room.race.tick,0);
  const ledger=room.receipts.slice(),deck=room.deck;
  clock.now=snap.deadline;room.step(clock.now);await back.wait(m=>m.type==='go');
  await back.close();await host.barrier(821);
  const [again,afterGo]=await resume(w2);ownState(afterGo,room,w2);
  assert.equal(afterGo.phase,'RACING');assert.deepEqual(afterGo.committed,view.committed);
  pick(again,mid,1);await again.barrier(822);
  assert.strictEqual(room.deck,deck);assert.deepEqual(room.receipts,ledger);
});
