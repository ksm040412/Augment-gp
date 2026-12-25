// 입력 묶음(평균 초당 20번 이하)과 짧은 조향 탭 보존
import test from 'node:test';
import assert from 'node:assert/strict';
import {createInputPace,PACE} from '../../js/online/o1-input-pace.js';
import {O0Room} from './room.mjs';
function bench(){
  let t=0,jobs=[],n=0;const wire=[];
  const pace=createInputPace({now:()=>t,send:v=>{wire.push({t,...v});return true;},
    later:(f,ms)=>{jobs.push({id:++n,at:t+ms,f});return n;},cancel:id=>{jobs=jobs.filter(j=>j.id!==id);}});
  const to=end=>{for(;;){jobs.sort((a,b)=>a.at-b.at);if(!jobs.length||jobs[0].at>end)break;const j=jobs.shift();t=j.at;j.f();}t=end;};
  return {pace,wire,to,now:()=>t};
}
const at=(steer,throttle=1)=>({steer,throttle,brake:0});
test('조용할 때는 바로 보내고 같은 값은 다시 보내지 않는다',()=>{
  const {pace,wire,to}=bench();
  to(1000);pace.push(at(0));assert.equal(wire.at(-1).t,1000);
  to(1003);pace.push(at(-1));assert.equal(wire.at(-1).t,1003);
  to(1004);pace.push(at(-1));assert.equal(wire.length,2);
});
test('쉬지 않고 바꿔도 어느 10초를 잘라도 초당 20번 이하이고 마지막 값에 도달한다',()=>{
  const {pace,wire,to}=bench();
  for(let i=0;i<60*120;i++){to(i*1000/120);pace.push({steer:[-1,0,1][i%3],throttle:i%2,brake:0});}
  const last={steer:1,throttle:0,brake:1};pace.push(last);to(61000);
  for(let s=0;s<50000;s+=250){const n=wire.filter(w=>w.t>=s&&w.t<s+10000).length;assert.ok(n<=200,'구간 '+s+': '+n);}
  const {t,...final}=wire.at(-1);assert.deepEqual(final,last);
  assert.ok(wire.length/60<=20);
});
test('한꺼번에 몰린 짧은 탭의 누름과 뗌을 모두 순서대로 보낸다',()=>{
  const {pace,wire,to}=bench();
  // 앞선 페달 변화로 여유분을 다 쓴 직후 탭
  for(let i=0;i<PACE.burst;i++)pace.push(at(0,i%2));
  pace.push(at(-1));to(8);pace.push(at(0));to(20);pace.push(at(1));to(28);pace.push(at(0));to(1000);
  assert.deepEqual(wire.slice(PACE.burst).map(w=>w.steer),[-1,0,1,0]);
});
test('전송이 거절되면 묵은 입력을 쌓아 두지 않는다',()=>{
  let ok=false;const wire=[];const pace=createInputPace({now:()=>0,send:v=>{if(ok)wire.push(v);return ok;}});
  pace.push(at(1));assert.equal(pace.waiting(),0);ok=true;pace.push(at(0));assert.deepEqual(wire,[at(0)]);
  pace.clear();
});
function racing(){
  let wall=0;const room=new O0Room('TAPS0000',{mode:'o1',seed:59,now:()=>wall}),seats=[0,1].map(()=>room.add(()=>{}));
  for(const s of seats)room.handle(s,{type:'ready'});for(const s of seats)room.handle(s,{type:'pick',seq:1,slot:0});
  const step=()=>room.step(wall+=1000/60);
  while(!room.snapshot().go)step();
  let seq=0;const input=(steer,throttle=1)=>room.handle(seats[0],{type:'input',stageSeq:1,seq:++seq,steer,throttle,brake:0});
  const own=()=>room.snapshot().cars.find(c=>c.id===seats[0].carId);
  return {room,seats,step,input,own,seq:()=>seq};
}
test('서버: 같은 계산 전에 함께 도착한 누름과 뗌을 한 계산씩 쓰고 순번도 하나씩 확인한다',()=>{
  const {step,input,own}=racing();
  input(0);step();const base=own().ack;
  input(-1);input(0);
  step();assert.equal(own().input.steer,-1);assert.equal(own().ack,base+1);
  step();assert.equal(own().input.steer,0);assert.equal(own().ack,base+2);
});
test('서버: 페달만 바뀌면 예전처럼 최신 값 하나만 쓴다. 단계가 바뀌면 밀린 입력을 버린다',()=>{
  const {room,seats,step,input,own,seq}=racing();
  input(0,0);input(0,1);step();assert.equal(own().ack,seq());assert.equal(own().input.throttle,1);
  input(-1);input(0);input(1);input(0);input(1);assert.ok(seats[0].queue.length<=3);
  room.detach(seats[0]);assert.equal(seats[0].queue.length,0);
});
