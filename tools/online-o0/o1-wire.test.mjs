import {test} from 'node:test';
import assert from 'node:assert/strict';
import {O0Room} from './room.mjs';
import {WIRE_VERSION,createSnapshotDecoder,createSnapshotEncoder} from '../../js/online/o1-wire.js';
function start(aiCount=6){
  let now=0;const room=new O0Room('WIRE0001',{seed:73,mode:'o1',aiCount,now:()=>now}),seats=[0,1].map(()=>room.add(()=>{}));
  for(const s of seats)room.handle(s,{type:'ready'});
  return {room,seats,step(n){for(let i=0;i<n;i++){now+=1000/60;room.step(now);}}};
}
test('8대 스냅샷: 위치 1cm 이내, 예측 보정에 필요한 값은 하나도 빠지지 않는다',()=>{
  const {room,seats,step}=start(),me=seats[0].carId,enc=createSnapshotEncoder(me),dec=createSnapshotDecoder();let last=0;
  for(let k=0;k<300;k++){
    step(3);if(k%5===0)room.handle(seats[0],{type:'input',seq:k,stageSeq:1,steer:k%2?.35:-1,throttle:k%3?1:0,brake:0});
    const m=JSON.parse(JSON.stringify(room.snapshot())),bytes=enc(m),o=dec(bytes);last=bytes.length;
    for(const key of ['tick','phase','seq','lights','go','deadline','seats'])assert.deepEqual(o[key],m[key],key);
    assert.equal(o.serverNow,m.serverNow);assert.deepEqual(o.cars.map(c=>c.id),m.cars.map(c=>c.id));
    m.cars.forEach((c,i)=>{const q=o.cars[i];
      assert.ok(Math.hypot(q.x-c.x,q.y-c.y)<.01);assert.ok(Math.abs(q.vx-c.vx)<.01&&Math.abs(q.vy-c.vy)<.01);
      assert.ok(Math.abs(Math.sin(q.heading-c.heading))<2e-4);assert.ok(Math.abs(q.steer-c.steer)<1e-3&&Math.abs(q.yaw-c.yaw)<1e-3);
      for(const key of ['lap','rank','done','recoveries','contacts','impactTick','launched','awaitRelease','spinning','surface','damage'])assert.deepEqual(q[key],c[key],key);
      if(c.id===me)for(const key of ['ack','idx','reverseHold','params'])assert.deepEqual(q[key],c[key],key);
      if(seats.some(s=>s.carId===c.id))for(const key of ['steer','throttle','brake'])assert.ok(Math.abs(q.input[key]-c.input[key])<.005,key);
    });
  }
  assert.ok(last<200,last+'바이트');
});
test('바뀐 값만 붙이므로 처음 받은 전체 없이는 읽지 않는다. 다른 버전과 잘린 자료도 거절한다',()=>{
  const {room,seats,step}=start(),enc=createSnapshotEncoder(seats[0].carId);step(3);
  const full=enc(room.snapshot());step(3);const next=enc(room.snapshot());
  assert.ok(next.length<full.length/2);assert.equal(createSnapshotDecoder()(next),null);
  const wrong=full.slice();wrong[0]=WIRE_VERSION+1;assert.equal(createSnapshotDecoder()(wrong),null);
  for(const n of [0,1,14,40,full.length-1])assert.equal(createSnapshotDecoder()(full.slice(0,n)),null,String(n));
  const dec=createSnapshotDecoder();assert.ok(dec(full.buffer.slice(full.byteOffset,full.byteOffset+full.length)));assert.ok(dec(next));
});
