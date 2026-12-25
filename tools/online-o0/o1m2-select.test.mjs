// M2-1: 선택 흐름. 멈춤·시간 초과·끊김·연타·늦은 선택·두 사람의 그리드 계약·다시 경기.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {of,rig} from './o1m-rig.mjs';
import {offerCard} from './o1m2-same.mjs';
import {drivePlan} from './drive-plan.mjs';
import {createRoomHost} from './room-host.mjs';
import {augmentationView} from '../../js/sim/augment.js';
import {opponentAugmentReport} from '../../js/sim/opponent-augments.js';
import {patch} from '../../js/online/o1-patch.js';
import {WIRE_VERSION} from '../../js/online/o1-wire.js';
const last=(p,type)=>of(p,type).at(-1);
const both=g=>{for(const p of g.players)g.prepare(p);};
const pick=(g,p,slot=0)=>g.room.handle(p.seat,{type:'pick',seq:g.room.seq,slot,revision:last(p,'stage').revision});
const cards=(g,id)=>augmentationView(g.room.race,id).cards.map(c=>c.id);
// 화면이 받은 조각을 모두 이어 붙인 내 카드 상태
const status=(p,from=0)=>p.got.slice(from).filter(m=>m.type==='augments').reduce((s,m)=>patch(s,m.d),null);
const start=(seed=73)=>{const g=rig(seed),a=g.join(),b=g.join();g.auto=false;both(g);return {g,a,b};};
const toStage=(g,seq)=>{while(g.room.seq<seq){g.run(()=>g.room.phase==='PICK');if(g.room.seq<seq)g.stage();}};
test('출발 전 선택: 멈춰 있고, 둘 다 고르면 바로 출발 신호로 간다. 상대 후보는 보이지 않는다',()=>{
  const {g,a,b}=start();assert.equal(g.room.phase,'PICK');assert.equal(g.room.deadline,20000);
  const mine=last(a,'stage'),yours=last(b,'stage');assert.deepEqual(mine.offers,mine.view.offer.candidates);
  assert.equal(JSON.stringify(a.got).includes(yours.view.offer.id),false,'상대 후보표는 오지 않는다');
  g.room.step(g.pass(3000));assert.equal(g.room.race.tick,0);
  pick(g,a,1);assert.equal(g.room.phase,'PICK');assert.equal(last(b,'selected').participantId,a.seat.id);assert.equal(JSON.stringify(last(b,'selected')).includes(mine.offers[1]),false,'고른 카드 이름은 알리지 않는다');
  assert.deepEqual(cards(g,'car-0'),[],'둘 다 고르기 전에는 장착하지 않는다');
  pick(g,b);assert.equal(g.room.phase,'RACING');assert.deepEqual(cards(g,'car-0'),[mine.offers[1]]);assert.deepEqual(cards(g,'car-1'),[yours.offers[0]]);
  assert.deepEqual(last(a,'loadouts').cars,{'car-0':[mine.offers[1]],'car-1':[yours.offers[0]]});
  assert.equal(status(a).cards[0].id,mine.offers[1]);
});
test('3랩 선택: 앞선 사람 기준으로 모두 멈추고, 멈춘 동안 차·경기 시간·효과 시간이 흐르지 않는다. 고르면 3초 뒤 재개',()=>{
  const {g,a,b}=start();g.stage();toStage(g,2);
  const race=g.room.race,laps=['car-0','car-1'].map(id=>race.byId[id].session.lap);assert.equal(Math.max(...laps),2);
  const frozen=JSON.stringify([race.tick,race.cars.map(c=>[c.session.car,c.session.time]),augmentationView(race,'car-0')]);
  for(let i=0;i<300;i++)g.step();
  assert.equal(JSON.stringify([race.tick,race.cars.map(c=>[c.session.car,c.session.time]),augmentationView(race,'car-0')]),frozen);
  const n=of(a,'loadouts').length;pick(g,a);pick(g,b);assert.equal(g.room.phase,'RESUME');assert.equal(of(a,'loadouts').length,n,'상대 카드는 재개한 뒤에 보인다');
  assert.deepEqual(last(a,'applied').cards.map(c=>c.carId),['car-0']);
  const at=g.room.deadline;g.pass(2900);assert.equal(g.room.phase,'RESUME');assert.equal(race.tick,JSON.parse(frozen)[0]);g.pass(100);assert.equal(g.room.phase,'RACING');assert.ok(at>0);
  assert.equal(last(a,'loadouts').cars['car-1'].length,2);
  for(const id of ['car-0','car-1','car-2','car-7'])assert.equal(cards(g,id).length,2,id+' 도 같은 단계에서 한 장');
});
test('시간 초과와 선택 중 끊김은 첫 카드다. 돌아오면 카드·진화·시너지·남은 시간이 그대로다',()=>{
  const {g,a,b}=start();a.pick=b.pick=null;const first=[a,b].map(p=>last(p,'stage').offers[0]);
  pick(g,a,2);g.room.detach(b.seat);g.pass(12000);assert.equal(g.room.phase,'PICK','끊긴 사람은 마감까지 기다린다');g.pass(8000);
  assert.equal(g.room.phase,'RACING');assert.equal(b.seat.out,true,'20초 동안 돌아오지 않으면 유예 15초가 지나 기권이다');
  assert.equal(cards(g,'car-1')[0],first[1]);assert.notEqual(cards(g,'car-0')[0],first[0]);
  const h=start(5);h.a.pick=()=>0;pick(h.g,h.a);const want=last(h.b,'stage').offers[0];h.g.pass(8000);h.g.room.detach(h.b.seat);h.g.pass(12000);
  assert.equal(h.g.room.phase,'RACING');assert.equal(h.b.seat.out,false);assert.equal(cards(h.g,'car-1')[0],want);
  let n=h.b.got.length;assert.ok(h.g.back(h.b));assert.equal(status(h.b,n).cards[0].id,want);assert.deepEqual(h.b.got.slice(n).findLast(m=>m.type==='loadouts').cars,h.g.room.shownCards);
  h.b.pick=()=>0;toStage(h.g,3);h.g.stage();let k=0;h.g.run(()=>++k>200);
  // AI가 대신 모는 동안에도 카드 효과가 이어진다
  h.g.room.detach(h.b.seat);k=0;h.g.run(()=>++k>120);assert.equal(cards(h.g,'car-1').length,3);assert.ok(h.g.room.race.byId['car-1'].driver.type==='ai');
  n=h.b.got.length;h.g.back(h.b);const view=augmentationView(h.g.room.race,'car-1');assert.deepEqual(status(h.b,n).cards,JSON.parse(JSON.stringify(view.cards)));
  assert.deepEqual(h.b.last.cars.find(c=>c.id==='car-1').plan,JSON.parse(JSON.stringify(drivePlan(h.g.room.race,'car-1'))));
});
test('선택 화면에서 다시 접속하면 같은 후보와 남은 시간이다',()=>{
  const {g,a,b}=start();const before=last(b,'stage');g.pass(5000);g.room.detach(b.seat);g.pass(3000);const n=b.got.length;g.back(b);
  const again=b.got.slice(n).find(m=>m.type==='stage');assert.deepEqual(again.view,before.view);assert.equal(again.deadline-again.serverNow,12000);
  pick(g,b,1);g.room.detach(b.seat);g.back(b);assert.equal(last(b,'stage').locked,true);assert.equal(last(b,'stage').lockedCard,before.offers[1]);pick(g,a);assert.equal(g.room.phase,'RACING');
});
test('리롤은 경기 전체 4회이고, 연타·늦은 선택·두 번 고르기는 거절한다',()=>{
  const {g,a,b}=start();const roll=(p,op,slot=0)=>{const s=last(p,'stage');return g.room.handle(p.seat,{type:'reroll',seq:g.room.seq,slot,revision:s.revision,op});};
  const s=last(a,'stage');
  const same=[0,1,2].map(()=>g.room.handle(a.seat,{type:'reroll',seq:1,slot:0,revision:s.revision,op:0}));
  assert.equal(same[0],undefined);assert.ok(same[1]&&same[2],'같은 요청을 연달아 보내면 한 번만 쓴다');assert.equal(last(a,'stage').rolls,3);
  for(let op=1;op<6;op++)roll(a,op,op%3);assert.equal(last(a,'stage').rolls,0);assert.equal(g.room.deck.cars['car-1'].remainingRerolls,4);
  assert.ok(roll(a,9));assert.equal(new Set(last(a,'stage').offers).size,3);
  assert.ok(g.room.handle(a.seat,{type:'pick',seq:1,slot:0,revision:s.revision}),'리롤 전 화면에서 누른 선택');
  assert.equal(pick(g,a),undefined);assert.ok(pick(g,a,1));assert.ok(roll(a,10));pick(g,b);
  assert.ok(g.room.handle(b.seat,{type:'pick',seq:1,slot:0,revision:0}),'마감 뒤에 온 선택');assert.equal(cards(g,'car-1').length,1);
});
test('화면이 보낸 카드 이름·효과·수치는 쓰지 않는다',()=>{
  const {g,a,b}=start();const want=last(a,'stage').offers[0];
  g.room.handle(a.seat,{type:'pick',seq:1,slot:0,revision:0,card:'L08',cardId:'L08',effects:[{stat:'vmax',bp:9000}],params:{vmax:999}});pick(g,b);
  assert.deepEqual(cards(g,'car-0'),[want]);
  g.room.handle(a.seat,{type:'augments',d:{$:{cards:[{id:'L08'}]}}});g.run(()=>g.room.race.tick>500);assert.deepEqual(cards(g,'car-0'),[want]);assert.ok(!JSON.stringify(a.last).includes('999'));
});
test('그리드 계약: 혼자면 3번 칸, 둘 다면 먼저 확정한 사람이 3번, 나중 사람이 4번 칸이다',()=>{
  const grid=(seed,...ids)=>{const {g}=start(seed);for(const id of ids)offerCard(g.room,id,'L03');for(const p of g.players)p.pick=ids.length===2?null:()=>0;g.stage();
    assert.equal(g.room.phase,'RACING');assert.deepEqual(g.room.race.cars.map(c=>c.slot),[1,2,3,4,5,6,7,8]);return {g,order:g.room.race.cars.map(c=>c.id)};};
  assert.equal(grid(73,'car-0').order[2],'car-0');assert.equal(grid(73,'car-0').order.at(-1),'car-1');
  const one=grid(73,'car-1');assert.equal(one.order[2],'car-1');assert.equal(one.order.at(-1),'car-0');
  // 확정 순서만 다르게 한다. 차 번호나 시드와 관계없이 먼저 확정한 사람이 앞이다. late 는 확정하지 않고 시간이 끝난 사람
  const race=(seed,first,late=false)=>{const {g,a,b}=start(seed),[x,y]=first==='car-0'?[a,b]:[b,a];assert.equal(x.seat.carId,first);
    for(const id of ['car-0','car-1'])offerCard(g.room,id,'L03');assert.equal(pick(g,x),undefined);g.pass(100);
    if(late){y.pick=null;x.pick=null;g.stage();}else assert.equal(pick(g,y),undefined);
    assert.equal(g.room.phase,'RACING');return g.room.race.cars.map(c=>c.id).slice(2,4);};
  for(const seed of [1,2,3,4,73])for(const [first,second] of [['car-0','car-1'],['car-1','car-0']]){
    assert.deepEqual(race(seed,first),[first,second]);assert.deepEqual(race(seed,first,true),[first,second],'자동 선택은 확정한 사람 뒤');}
  // 둘 다 확정하지 않으면 시드로 나눈다. 같은 시드면 늘 같다.
  const heads=new Set();
  for(let seed=1;seed<=12;seed++){const x=grid(seed,'car-0','car-1');assert.deepEqual([...x.order.slice(2,4)].sort(),['car-0','car-1']);assert.deepEqual(grid(seed,'car-0','car-1').order,x.order);heads.add(x.order[2]);
    for(const id of ['car-0','car-1'])assert.equal(x.g.room.deck.cars[id].remainingRerolls,2);
    assert.deepEqual(x.order.filter(id=>!['car-0','car-1'].includes(id)),x.g.room.order.filter(id=>!['car-0','car-1'].includes(id)),'다른 차의 순서는 그대로');}
  assert.equal(heads.size,2,'둘 다 자동 선택이면 시드에 따라 두 사람 모두 앞에 설 수 있다');
  const {g}=grid(2,'car-0','car-1');g.players.forEach(p=>p.pick=()=>0);g.run(()=>g.room.race.tick>2500);const seen=g.players[0].last.cars;assert.equal(seen.length,8);
});
test('카드를 두 번 받지 않는다. 다시 경기에서는 카드·리롤·선택이 모두 처음부터다',()=>{
  const {g,a,b}=start(11);g.auto=true;g.stage();g.run(undefined,60000);assert.equal(g.room.phase,'FINISHED');
  const r=last(a,'result');assert.deepEqual(r,last(b,'result'));assert.equal(r.pointsTotal,39);
  for(const e of r.entries){assert.equal(e.augments.length,4,e.carId);assert.equal(new Set(e.augments).size,4);}
  assert.equal(g.room.receipts.length,8);assert.deepEqual(opponentAugmentReport(g.room.race).errors,[]);
  assert.equal(opponentAugmentReport(g.room.race).receipts.length,24);
  const n=a.got.length;g.room.handle(a.seat,{type:'again'});g.room.handle(b.seat,{type:'again'});assert.equal(g.room.phase,'LOBBY');both(g);assert.equal(g.room.phase,'PICK');assert.equal(g.room.seq,1);
  const s=last(a,'stage');assert.equal(s.rolls,4);assert.deepEqual(s.view.owned,[]);assert.deepEqual(status(a,n).cards,[]);assert.deepEqual(a.got.slice(n).find(m=>m.type==='loadouts').cars,{});
});
test('기권한 사람은 기다리지 않는다. 카드는 AI가 모는 동안에도 이어서 받는다',()=>{
  const {g,a,b}=start(59);g.stage();g.run(()=>g.room.race.tick>900);g.room.leave(b.seat);toStage(g,2);
  assert.equal(g.room.phase,'PICK');pick(g,a);assert.equal(g.room.phase,'RESUME');g.stage();assert.equal(cards(g,'car-1').length,2);
  toStage(g,3);const h=g.room;assert.equal(h.phase,'PICK');h.leave(a.seat);assert.equal(h.phase,'ABANDONED');
});
test('방 처리 전체(이진 형식·버전 3)에서도 선택이 오간다',()=>{
  let now=0;const host=createRoomHost({seed:73,now:()=>now,wireOnly:true,lobbyMs:300000});
  const open=()=>{const got=[];let up=true;const link={isOpen:()=>up,buffered:()=>0,send:v=>typeof v==='string'&&got.push(JSON.parse(v)),close(){up=false;},terminate(){up=false;}};const c=host.connect(link);return {got,say:m=>c.message(JSON.stringify(m)),last:t=>got.findLast(m=>m.type===t)};};
  assert.equal(WIRE_VERSION,4);const a=open(),b=open();a.say({type:'create',mode:'o1',aiCount:6,wire:WIRE_VERSION});b.say({type:'join',mode:'o1',code:a.last('welcome').code,wire:WIRE_VERSION});
  for(const p of [a,b]){p.say({type:'loaded',rev:0});p.say({type:'ready',rev:0});}assert.equal(a.last('stage').view.offer.candidates.length,3);
  a.say({type:'pick',seq:1,slot:0,revision:0});b.say({type:'pick',seq:1,slot:0,revision:0});assert.equal(a.last('applied').phase,'RACING');assert.equal(a.last('loadouts').cars['car-1'].length,1);
});
