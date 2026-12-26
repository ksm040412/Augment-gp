// 상대 차의 작은 덜컥임. 30cm 넘는 튐으로는 보이지 않아 따로 잰다. 로컬 재현이고 실제 인터넷·실기기 결과가 아니다.
// 목표(제안): 왕복 56~27에서 5cm 초과 0.5% 이하, 속도 변화 p95 1.5cm 이하. 고치기 전 v0.2.89는 6~12%, 5.7~6.9cm였다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jolts,BANDS,DRAWS,line} from './o1m-jolt.mjs';
import {CASES,measure} from './o1m-rough.mjs';
import {INTEGRATED_FACTORS} from '../../js/ui/ag07-race-options.js';
import {createO1Motion,rollStep} from '../../js/online/o1-motion.js';
import {buildTrack} from '../../js/sim/track.js';
import {createSession} from '../../js/sim/session.js';
import {readFileSync} from 'node:fs';

for(const seed of [73,11,29])test('왕복 56~27, 60FPS, 시드 '+seed+': 5cm 초과 0.5% 이하, 내 차 기준 p95 1.5cm 이하, 방향은 서버와 0.05도 안',()=>{
  const m=jolts({seed,seconds:60}),text=line(m);
  for(const k of Object.keys(BANDS)){
    assert.ok(m[k].frames>2000,k+' 표본 '+m[k].frames);assert.ok(m[k].drawn.over5<=.5,k+' '+text);assert.ok(m[k].mine.p95<=1.5,k+' '+text);
    assert.ok(m[k].turn.p95<=m[k].turnTruth.p95+.05,k+' 방향 '+text);
  }
  // 12m 안에서는 상대가 내 차와 함께 움직여 내 차의 보정(p95 약 1.4cm)이 더해진다. 내 차를 따라가는 화면에서는 위의 내 차 기준 값으로 보인다.
  assert.ok(m['12~45m'].drawn.p95<=1.5&&m['45~120m'].drawn.p95<=1.5&&m['0~12m'].drawn.p95<=2,text);
  assert.ok(m.lateP50<=103.5,'늦음 '+m.lateP50);assert.equal(m.hop30,0,text); // 전: 101ms
  // 진단 글에 나가는 비율도 같은 것을 센다.
  for(const k of m.shown)assert.ok(k.rivalJoltFrames>5000&&k.rivalJolts/k.rivalJoltFrames<.005,k.rivalJolts+'/'+k.rivalJoltFrames);
});
for(const fps of Object.keys(DRAWS).filter(k=>k!=='60'))test('왕복 56~27, '+fps+' 화면, 시드 3개: 5cm 초과(초속 3m 변화) 0.5% 이하',()=>{
  for(const seed of [73,11,29]){const m=jolts({seed,fps,seconds:35});for(const k of Object.keys(BANDS))assert.ok(m[k].drawn.over5<=.5,seed+' '+k+' '+line(m));}
});
// 위 검사는 정해 둔 같은 경기다. 지금 카드 수치의 경기는 시드마다 부딪히는 횟수가 달라 한 경기로 정하지 않고 12경기 평균으로 같은 기준을 본다.
test('지금 카드 규칙의 경기 12개: 30·60FPS 평균도 5cm 초과 0.5% 이하',()=>{
  for(const fps of ['30','60']){const sum=Object.fromEntries(Object.keys(BANDS).map(k=>[k,0]));
    for(let seed=1;seed<=12;seed++){const m=jolts({seed,fps,seconds:35,rules:INTEGRATED_FACTORS});for(const k in sum)sum[k]+=m[k].drawn.over5/12;}
    for(const k in sum)assert.ok(sum[k]<=.5,fps+' '+k+' '+sum[k]);}
});
test('부딪히며 달려도 5cm 초과 0.5% 이하이고, 부딪힌 상대가 전보다 제자리에 가깝다',()=>{
  const o=CASES.find(c=>c.name==='부딪히며 달리기 좋음').o;let sum=0;
  for(const seed of [73,29,47,5]){const m=measure({...o,seconds:45,seed});sum+=m.hitP95;assert.ok(m.jolt5<=.5&&m.hop30<=1,seed+JSON.stringify(m));}
  assert.ok(sum/4<.68,'충돌 뒤 오차 p95 평균 '+sum/4); // 전: 0.68m, 지금 0.51m
  const bad=measure(CASES.find(c=>c.name==='급정지 나쁨').o);assert.ok(bad.hitP95<=.05,JSON.stringify(bad)); // 전: 0.68m
  const worst=measure(CASES.find(c=>c.name==='부딪히며 달리기 나쁨').o);assert.ok(worst.hitP95<=9.06&&worst.overlapMax<.1&&worst.relMax<1.35,JSON.stringify(worst)); // 전: 9.06m, 겹침 0.20m, 내 차 기준 튐 1.35m
});
const track=buildTrack(JSON.parse(readFileSync(new URL('../../data/tracks.json',import.meta.url))).tracks['harbor-ring']),ms=1000/60;
const row=(id,more={})=>({id,...createSession(track).car,input:{steer:0,throttle:0,brake:0},speed:0,launched:true,awaitRelease:false,recoveries:0,spinning:false,idx:-1,surface:'asphalt',ack:0,lap:1,rank:1,done:false,...more});
test('충돌로 도는 상대의 방향은 늦추거나 지나치지 않고 바로 보인다',()=>{
  const m=createO1Motion({track,selfId:'h'});m.pong(0,0,0);
  const at=tick=>row('g',{x:0,y:900,heading:tick<6?0:(tick-6)/60*4,yaw:tick<6?0:4,spinning:tick>=6,impactTick:tick<6?0:6});
  for(let tick=0;tick<=30;tick+=3){
    m.snapshot({seq:1,phase:'RACING',go:true,serverNow:tick*ms,tick,cars:[row('h'),at(tick)]},tick*ms);
    for(let k=0;k<3;k++){const now=(tick+k)*ms,h=m.frame(now).others[0].heading,want=Math.max(0,(tick+k-6-60/ms)/60*4);
      if(tick>=12)assert.ok(Math.abs(h-want)<.02,tick+k+': '+h+' ≠ '+want);}
  }
});
test('바퀴는 화면에서 실제로 움직인 만큼 굴러간다. 멈춰 세운 차는 구르지 않고, 복구 순간 이동은 세지 않는다',()=>{
  const a={x:0,y:0,heading:0,vx:30,vy:0,recoveries:0},b={...a,x:.52};
  assert.equal(rollStep(a,b,1/60),.52);assert.equal(rollStep(a,{...a},1/60),0);
  assert.equal(rollStep(a,{...b,x:80,recoveries:1},1/60),.5);assert.equal(rollStep(a,{...b,x:80},1/60),.5);
  assert.ok(Math.abs(rollStep({...a,heading:Math.PI/2},{...a,y:.5,x:0,vx:0,vy:30,heading:Math.PI/2},1/60)-.5)<1e-9);
});
