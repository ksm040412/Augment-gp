import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { CONTACT, boxesOverlap } from '../js/sim/contact.js';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { buildTrack, poseAt, project } from '../js/sim/track.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { createProximityModel, PROXIMITY as P, sweptCollisionTime } from '../js/ui/proximity-model.js';
import { proximitySlots } from '../js/ui/race-proximity.js';

const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const ZERO = {left:P.off,right:P.off};

function setup({ heading=0, s=400 }={}) {
  const r = createRace(track,{startLights:false}), me=r.byId['car-0'];
  const c=Math.cos(heading), z=Math.sin(heading);
  for(const q of r.cars)q.finished = q !== me;
  const place=(id,f,l,vf=32,vl=0,{ angle=0, arc=s+f }={})=>{
    const q=r.byId[id];
    Object.assign(q.session.car,{ x:100+f*c-l*z,y:200+f*z+l*c,heading:heading+angle,vx:vf*c-vl*z,vy:vf*z+vl*c });
    Object.assign(q.session,{s:arc,locked:false});
    q.finished=false;
    return q;
  };
  place(me.id,0,0);
  const detector=createProximityModel(r);
  return {r,me,place,next(n=1){r.tick+=n;return {...detector.sample()};},detector};
}

test('속력이 아니라 뒤쪽·옆줄·실제 접근을 본다: 좌우 대칭, 나란히, 지나간 앞차 자동 해제',()=>{
  for(const heading of [0,2.1,-3.1])for(const sign of [-1,1]){
    const {place,next}=setup({heading});
    const side=sign<0?'left':'right';
    place('car-1',-13,3*sign,29);
    assert.deepEqual(next(),ZERO);
    place('car-1',-13,3*sign,38,8*sign);
    assert.deepEqual(next(),ZERO,'횡방향으로 멀어져 옆에 닿지 않는다');
    place('car-1',-13,3*sign,38);
    assert.deepEqual(next(),{...ZERO,[side]:P.approach});
    place('car-1',0,3*sign,32);
    assert.deepEqual(next(),{...ZERO,[side]:P.alongside});
    place('car-1',8,3*sign,39);
    assert.deepEqual(next(),ZERO);
  }
});

test('같은 쪽은 최고 단계, 양쪽은 독립: 갑자기 끼어들 때 상대 가속도 없이도 이미 교차를 예측한다',()=>{
  const {place,next}=setup();
  place('car-1',-12,-3,38);
  place('car-2',1,-3,32,4);
  place('car-3',1,3.5,32);
  assert.deepEqual(next(),{left:P.danger,right:P.alongside});
  place('car-2',4,2.2,44,-15); // 중심은 처음 멀어져도 상대 뒷부분이 실제로 들어온다.
  assert.deepEqual(next(),{left:P.approach,right:P.danger});
  place('car-2',8,2.2,44,15);
  assert.deepEqual(next(9),{left:P.approach,right:P.alongside});
  place('car-3',-13,0,58); // 같은 줄 급접근은 방향을 임의로 단정하지 않는다.
  assert.deepEqual(next(),{left:P.danger,right:P.danger});
});

test('충돌 사각형과 기준 정적 교차가 일치하고 최단 시간은 미래 진행으로만 계산한다',()=>{
  assert.equal(sweptCollisionTime(20,0,-50,0,1,0,.45),(20-CONTACT.length)/50);
  assert.equal(sweptCollisionTime(0,2.2,0,0,1,0,.45),Infinity);
  assert.equal(sweptCollisionTime(0,2.2,0,4,1,0,.45),Infinity);
  assert.ok(Math.abs(sweptCollisionTime(4,2.2,12,-15,1,0,.45) - (2.2-CONTACT.width)/15)<1e-8);
  for(let i=0;i<560;i++){
    const f=(i*7919%1000-500)/101,l=(i*413%1000-500)/159,a=(i*97%997-498)/151;
    const expected=boxesOverlap({x:0,y:0,heading:0},{x:f,y:l,heading:a});
    assert.equal(sweptCollisionTime(f,l,0,0,Math.cos(a),Math.sin(a),0)===0,expected,`${f},${l},${a}`);
  }
});

test('트랙 감김·실제 코너는 허용, 멀리 이어지는 다른 도로 예측은 제외',()=>{
  const {r,place,next,me}=setup({s:2});
  place('car-1',-11,-3,38,0,{arc:track.length-9});
  assert.deepEqual(next(),{left:P.approach,right:0});
  place('car-1',-11,-3,65,4,{arc:track.length/2});
  assert.deepEqual(next(),ZERO,'보여도 코스상 먼 다른 구간은 접근/예측 제외');
  // 코너의 두 실위치에서 안쪽 벡터가 다른 차를 단지 방위각 차이로 놓치지 않는다.
  const c=poseAt(track,1045), d=poseAt(track,1044);
  Object.assign(me.session.car,{x:c.x,y:c.y,heading:c.heading,vx:30*Math.cos(c.heading),vy:30*Math.sin(c.heading)});
  me.session.s=1045;
  const o=r.byId['car-1'], side=3.7;
  Object.assign(o.session.car,{x:d.x-Math.sin(d.heading)*side,y:d.y+Math.cos(d.heading)*side,heading:d.heading,
    vx:30*Math.cos(d.heading),vy:30*Math.sin(d.heading)});
  o.session.s=1044;
  assert.deepEqual(next(),{left:0,right:P.alongside});
});

test('고스트·완주·복구 점프는 제외. 역주행·회전은 일반 표시 없이 실제 교차만 위험',()=>{
  const {r,me,place,next}=setup();
  const rival=place('car-1',1,-3,32);
  assert.equal(next().left,P.alongside);
  rival.ghost={since:r.tick};
  assert.deepEqual(next(),ZERO);
  rival.ghost=null;rival.finished=true;
  assert.deepEqual(next(),ZERO);
  place('car-1',1,-3,32);rival.session.recoveries++;
  assert.deepEqual(next(),ZERO);
  rival.seenRecoveries=rival.session.recoveries;
  place('car-1',1,-3,32);rival.spin.active=true;
  assert.deepEqual(next(),ZERO);
  rival.spin.active=false;
  place('car-1',1,-3,-4);
  assert.deepEqual(next(),ZERO);
  place('car-1',9,1.3,-20,0,{angle:Math.PI});
  assert.deepEqual(next(),{left:0,right:P.danger},'같은 도로의 역방향 실제 정면 위험을 알린다');
  const spun=place('car-1',1,1.1,0,0,{angle:Math.PI/2,arc:track.length/2});
  spun.spin.active=true; 
  assert.deepEqual(next(),{left:0,right:P.danger},'실제 겹친 스핀 차는 경고');
  me.ghost={since:r.tick};
  assert.deepEqual(next(),ZERO);
  me.ghost=null;me.session.locked=true;
  assert.deepEqual(next(),ZERO);
});

test('약해지는 경계는 8게임 틱, 한 프레임 여러번 읽어도 유지. 다른 쪽·분리·리셋은 즉시',()=>{
  const {place,next,r,detector}=setup();
  place('car-1',0,4.2,32);
  assert.deepEqual(next(),{left:0,right:P.alongside});
  place('car-1',0,4.4,32);
  assert.deepEqual(next(),{left:0,right:P.alongside});
  assert.deepEqual({...detector.sample()},{left:0,right:P.alongside});
  assert.deepEqual(next(6),{left:0,right:P.alongside});
  assert.deepEqual(next(),ZERO);
  place('car-1',0,-3,32);
  assert.deepEqual(next(),{left:P.alongside,right:0});
  place('car-1',0,3,32);
  assert.deepEqual(next(),{left:0,right:P.alongside});
  assert.deepEqual({...detector.clear()},ZERO);
  r.tick=0;
  assert.deepEqual({...detector.sample()},{left:0,right:P.alongside});
});

test('실제 60Hz 주행으로 일반/넓은 왼쪽·오른쪽 추월을 재생해 접근→나란히→해제와 경기 불변을 확인',()=>{
  for (const offset of [3.5, 4.24, 4.26, 4.50, 4.59]) for (const sign of [-1,1]) {
    const a=createRace(track,{startLights:false}), b=createRace(track,{startLights:false});
    const forward=poseAt(track,460), c=Math.cos(forward.heading),s=Math.sin(forward.heading);
    for(const r of [a,b]){
      for(const q of r.cars){
        q.finished=q.id!=='car-0'&&q.id!=='car-1'; // 다른 차량은 이미 끝난 아무 영향 없는 참가자
        if(q.finished)continue;
        const mine=q.isPlayer, f=mine?0:-14,l=mine?0:offset*sign, speed=mine?26:42;
        const x=forward.x+f*c-l*s,y=forward.y+f*s+l*c;
        const pr=project(track,x,y,forward.index);
        Object.assign(q.session,pr,{s:pr.s,dist:pr.s,anchorS:pr.s,anchorDist:pr.s,surface:'asphalt'});
        Object.assign(q.session.car,{x,y,heading:forward.heading,vx:speed*c,vy:speed*s});
        const d=createHumanDriver(q.id);
        setDriver(r,q.id,d);
        d.setInput({steer:0,throttle:0,brake:0});
      }
    }
    const m=createProximityModel(a), changes=[];
    for(let i=0;i<132;i++){
      stepRace(a);stepRace(b);
      const q=m.sample(), active=sign<0?q.left:q.right;
      assert.equal(sign<0?q.right:q.left,P.off);
      if(active!==changes.at(-1))changes.push(active);
    }
    assert.deepEqual(changes,[P.approach,P.alongside,P.off],`실제 ${sign<0?'왼쪽':'오른쪽'} ${offset}m 추월`);
    const summary=r=>r.cars.map(({session,ghost,finished})=>[session,ghost,finished]);
    assert.deepEqual(summary(a),summary(b));assert.deepEqual(a.contact.log,b.contact.log);
    assert.equal(a.contact.log.filter(e=>e.type==='start').length,0);
  }
});

test('P2: 같은 쪽에서 접근이 보인 동일 차만 4.6m까지 이어진다. 일반 4.25m·8틱 유지',()=>{
  for (const sign of [-1,1]) {
    const {place,next}=setup();
    const side=sign<0?'left':'right';
    const expect=(risk,n=1)=>assert.deepEqual(next(n),{...ZERO,[side]:risk});
    place('car-1',0,4.26*sign,32); expect(P.off);
    place('car-1',0,4.24*sign,32); expect(P.alongside);
    place('car-1',0,4.5*sign,32); expect(P.alongside);
    expect(P.alongside,6); expect(P.off);
    // 기하 경계 시험은 세계 좌표 오프셋으로 인한 상쇄 오차 없이 직접 잰다.
    const q=place('car-1',-14,0,42); q.session.car.y=4.6*sign;
    const me=place('car-0',0,0); me.session.car.y=0;
    expect(P.approach);
    const same=place('car-1',-4,0,40); same.session.car.y=4.6*sign;
    expect(P.alongside); expect(P.alongside,12);
    same.session.car.y=4.61*sign;
    expect(P.off);
    same.session.car.y=4.59*sign;
    expect(P.off);
  }
});

test('P2: 다른 차에게 접근 자격을 넘기지 않으며 다른 차의 빨강이 언제나 우선',()=>{
  const {place,next}=setup();
  place('car-1',-14,4.5,42);
  assert.deepEqual(next(),{left:0,right:P.approach});
  place('car-1',9,4.5,38);
  place('car-2',-2,4.5,36);
  assert.deepEqual(next(),ZERO);
  // 다른 차의 붉은 위험에 가린 접근은 본 적이 없으므로 나중의 옆차 진입을 넓혀 주지 않는다.
  place('car-1',-14,4.5,42);
  const red=place('car-3',0,2.8,32,-5);
  assert.deepEqual(next(),{left:0,right:P.danger});
  red.finished=true;
  place('car-1',-3,4.5,40);
  assert.deepEqual(next(),ZERO);
  place('car-1',-14,4.5,42);
  assert.deepEqual(next(),{left:0,right:P.approach});
  place('car-1',-3,4.5,40);
  assert.deepEqual(next(),{left:0,right:P.alongside});
  place('car-3',0,2.8,32,-5);
  assert.deepEqual(next(),{left:0,right:P.danger});
  red.finished=true;
  assert.deepEqual(next(),{left:0,right:P.alongside},'붉은 위험이 끝나면 계속 옆에 있던 같은 차만 이어진다');
});

test('P2: 후방 이탈·반대편 이동·스핀·복구·고스트/완주는 이어진 옆차 자격을 지운다',()=>{
  const fixtures=[
    ({place},o)=>{place(o.id,-15,4.5,28);},
    ({place},o)=>{place(o.id,-3,-4.5,40);},
    ({place},o)=>{place(o.id,-3,4.7,40);},
    (_,o)=>{o.finished=true;},
    (_,o)=>{o.ghost={since:1};},
    (_,o)=>{o.spin.active=true;},
    (_,o)=>{o.session.recoveries++;o.seenRecoveries=o.session.recoveries;},
    ({me})=>{me.session.recoveries++;me.seenRecoveries=me.session.recoveries;},
  ];
  for(const [k,breakIt] of fixtures.entries()){
    const f=setup(),{place,next}=f;
    const a=place('car-1',-14,4.5,42);
    assert.deepEqual(next(),{left:0,right:P.approach},`입장 ${k}`);
    place(a.id,-3,4.5,40);
    assert.deepEqual(next(),{left:0,right:P.alongside},`바통터치 ${k}`);
    breakIt(f,a);
    assert.deepEqual(next(),ZERO,`해제 ${k}`);
    a.finished=false;a.ghost=null;a.spin.active=false;
    place(a.id,-3,4.5,40);
    assert.deepEqual(next(),ZERO,`다시 옆에 오더라도 이전 자격은 사라짐 ${k}`);
  }
  // 아직 뒤에 있는데 닫히지 않으면 흰색은 원래 짧게 남지만 옆차 확장은 즉시 취소다.
  const {place,next}=setup();
  place('car-1',-14,-4.5,42);
  assert.equal(next().left,P.approach);
  place('car-1',-14,-4.5,30);
  assert.equal(next().left,P.approach);
  place('car-1',-3,-4.5,40);
  assert.equal(next().left,P.approach);
  assert.deepEqual(next(8),ZERO);
});

test('좁은 화면에 실제 패널·페달이 겹치지 않는 좌우 자리만 고르고, 좁으면 가운데로 침범하지 않는다',()=>{
  const bar={x:44,y:10,width:392,height:44};
  const obstacles=[{x:44,y:62,width:90,height:92},{x:140,y:62,width:296,height:44},{x:44,y:164,width:136,height:96},
    {x:380,y:132,width:56,height:128},{x:310,y:164,width:56,height:96}];
  const [left,right]=proximitySlots(480,280,bar,20,obstacles);
  assert.ok(left.x>=139 && left.x+left.w<480*.44);
  assert.ok(right.x>=480*.56 && right.x+right.w<=436);
  for(const q of [left,right])assert.ok(obstacles.every(b=>q.x+q.w<=b.x||b.x+b.width<=q.x||q.y+q.h<=b.y||b.y+b.height<=q.y));
  assert.deepEqual(proximitySlots(480,240,bar,20,[{x:44,y:62,width:390,height:154}]),[null,null]);
});
