// 단계표 수업(2026-12-22 보강)의 화면 없는 60Hz 검사. 입력만 넣는다: 차 위치·기록·통과를 고치지 않는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagedRig} from './helpers/academy-rig.mjs';
import {damageOf} from '../js/sim/damage.js';
import {readRepair} from '../js/sim/damage-recovery.js';
import {augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {augmentationView} from '../js/sim/augment.js';
import {synergyRaceView} from '../js/sim/synergy-runtime.js';
import {SCRIPTS} from '../js/ui/academy-script.js';
import {playLesson,playStage} from './helpers/academy-driver.mjs';
import {GATES,GATE_HALF} from '../js/ui/academy-lesson-1.js';
import {cornerAdvice} from '../js/ui/academy-lesson-3.js';

const partsOf=r=>damageOf(r.drive.race,'car-0').parts;
const carOf=r=>{const s=r.drive.session,c=s.car;return {x:c.x,y:c.y,heading:c.heading,vx:c.vx,vy:c.vy,steer:c.steer,yaw:c.yaw,s:s.s,lap:s.lap,tick:r.drive.race.tick,
  parts:partsOf(r),cards:r.drive.selection?.snapshot().owned??null};};
const next=(r,input,max=6000)=>{const p=r.phase;r.run(input,max,()=>r.phase!==p);return r.lesson.snapshot();};
const go=r=>r.drive.raceInfo().lights.phase==='go';
// 실패한 단계만 다시 열리고, 차·속도·파손·카드·시간이 단계를 처음 열었을 때와 같은지
function retryIsClean(r,first,fail){
  const p=r.phase;assert.ok(r.begin());fail();
  const s=r.lesson.snapshot();assert.equal(s.failed,true,JSON.stringify(s));assert.equal(s.phase,p);assert.equal(s.done,false);
  const frozen=carOf(r);r.run({throttle:1},60);assert.deepEqual(carOf(r),frozen,'실패 뒤에는 차와 시간이 멈춘다');
  assert.ok(r.retry());
  assert.equal(r.phase,p,'실패한 단계부터');assert.equal(r.lesson.holding,true);
  assert.deepEqual(carOf(r),first,'단계 시작 상태로 되돌린다');
  assert.deepEqual([r.drive.session.recoveries,r.drive.race.byId['car-0'].contact.count,r.drive.pendingRecover],[0,0,false]);
}

test('안내를 읽는 동안에는 차와 시간이 멈추고, 바로 넘길 수 있다',()=>{
  for(const n of Object.keys(SCRIPTS).map(Number)){
    const r=stagedRig(n);if(!r.lesson.snapshot().canBegin)continue;
    const before=carOf(r);for(let i=0;i<600;i++)r.step({throttle:1,steer:.5});
    assert.deepEqual(carOf(r),before,n+'강');assert.equal(r.lesson.snapshot().stageNo,1);
    assert.ok(r.begin());r.run({throttle:1},3);assert.equal(r.drive.race.tick>0,true);
  }
});
test('모든 수업의 진행 표시와 안내 문구: 단계 번호, 두 줄 이하의 짧은 안내',()=>{
  for(const [n,{stages}] of Object.entries(SCRIPTS))for(const [i,d] of stages.entries()){
    assert.ok(d.goal&&d.hint&&d.name&&['배우기','연습','도전'].includes(d.mode),n+'-'+i);
    if(d.brief){assert.ok(d.brief.length<=2,n+'-'+i);assert.ok(d.brief.join('').length<=75,n+'-'+i+' '+d.brief.join('').length);}
  }
});

// 실제 완주: 처음 하는 사람 흉내(0.6)부터 AI 기준 속도(1)까지
for(const n of Object.keys(SCRIPTS).map(Number))test(n+'강: 입력만으로 모든 단계를 끝낸다 (느린·보통·빠른 운전)',()=>{
  for(const k of [.6,.8,1]){
    const {r,total}=playLesson(n,k),s=r.lesson.snapshot();
    assert.equal(s.done,true,k+' '+JSON.stringify([s.stageNo,s.goal]));assert.ok(s.detail.length>=2);assert.ok(total>15);
  }
});
test('조작 없이, 또는 자동 가속만으로는 어떤 수업의 첫 주행 단계도 통과하지 않는다',()=>{
  for(const n of Object.keys(SCRIPTS).map(Number)){
    const first=SCRIPTS[n].stages.findIndex(d=>!d.frozen&&!d.guard);
    for(const input of [{},{throttle:1,autoAccel:true,manualThrottle:false}]){
      if(input.throttle&&![4,5].includes(n))continue;
      const {r}=playLesson(n,1,first);assert.equal(r.phase,first);r.begin();r.run(input,2400);
      assert.equal(r.phase,first,n+'강');assert.equal(r.lesson.snapshot().done,false);
    }
  }
});

// ── 1강
const L1=(i,k=1)=>{const {r}=playLesson(1,k,i);assert.equal(r.phase,i);return r;};
test('1강: 조향 버튼을 눌러도 차가 실제로 고깔 사이를 지나지 않으면 통과가 아니다',()=>{
  const r=L1(1);r.begin();
  r.run(i=>({throttle:0,steer:i%8<4?-.2:.2}),900);const s=r.lesson.snapshot();
  assert.equal(s.failed,true);assert.match(s.goal,/놓쳤/);assert.equal(r.phase,1);
  assert.ok(Math.abs(r.drive.session.lateral-GATES[0].l)>GATE_HALF);
});
test('1강: 감속은 구역 안의 실제 속도, 정지는 구역 안의 실제 정지만 인정한다',()=>{
  const fast=L1(2);fast.begin();fast.run({throttle:1},900);assert.match(fast.lesson.snapshot().goal,/아직 빨라요/);
  const early=L1(3);early.begin();early.run({brake:1},600);assert.equal(early.phase,3,'구역 앞에서 멈춘 것은 아직 통과가 아니다');assert.equal(early.lesson.snapshot().failed,false);
  early.run(()=>early.drive.view().forward<6?{throttle:.6}:{},2000,()=>early.drive.session.s>565);early.run({brake:1},200);assert.equal(early.phase,4,'다시 움직여 구역 안에 멈추면 통과');
  const over=L1(3);over.begin();over.run({throttle:1},600);assert.match(over.lesson.snapshot().goal,/지나쳤/);
});
test('1강: 단계마다 실패 → 그 단계만 깨끗하게 다시',()=>{
  for(const i of [1,2,3,4]){
    const r=L1(i);retryIsClean(r,carOf(r),()=>r.run({throttle:1,steer:i===1||i===4?1:0},2000));
    playStage(r,1,1);assert.ok(r.phase===i+1,'다시 하면 통과: '+i);
  }
});

// ── 2강
const launch=(r,delay)=>{r.begin();r.run({},2000,()=>go(r));r.run({},delay);return next(r,{throttle:1},600);};
test('2강: 세 번 출발하고 매번 반응 시간, 끝에 최고 기록을 남긴다',()=>{
  const r=stagedRig(2),holds=new Set();
  for(const [i,d] of [20,14,9].entries()){
    holds.add(r.drive.race.lights.holdTicks);assert.equal(r.lesson.snapshot().stageNo,i+1);launch(r,d);
  }
  const s=r.lesson.snapshot();assert.equal(s.done,true);
  assert.deepEqual(s.detail.map(x=>x.split(' ').at(-1)),['0.333s','0.233s','0.150s','0.150s']);
  assert.match(s.detail.at(-1),/최고 기록/);assert.equal(holds.size,3,'소등 시점은 매번 다르다');
});
test('2강: 부정 출발은 이유를 알려 주고 그 회차만 다시 한다. 앞선 기록은 남는다',()=>{
  const r=stagedRig(2);launch(r,20);
  assert.equal(r.phase,1);r.begin();r.run({},100);r.step({throttle:1});r.run({},30);
  const s=r.lesson.snapshot();assert.equal(s.failed,true);assert.match(s.goal,/부정 출발/);assert.equal(s.phase,1);
  assert.ok(r.retry());assert.equal(r.phase,1);assert.equal(r.drive.race.tick,0);
  assert.equal(r.drive.race.launchReaction.jumpStatus('car-0',0).penalized,false);
  launch(r,12);launch(r,12);assert.equal(r.lesson.snapshot().done,true);
  assert.deepEqual(r.lesson.snapshot().detail.slice(0,3).map(x=>x.split(' ').at(-1)),['0.333s','0.200s','0.200s']);
});
test('2강: 무입력, 출발만 하고 놓기, 소등 전부터 누른 가속은 통과하지 않는다',()=>{
  const idle=stagedRig(2);idle.begin();idle.run({},3000);assert.equal(idle.phase,0);assert.equal(idle.lesson.snapshot().done,false);
  const tap=stagedRig(2);tap.begin();tap.run({},2000,()=>go(tap));tap.run({},10);tap.step({throttle:1});tap.run({},1200);assert.equal(tap.phase,0);
  const early=stagedRig(2);early.begin();early.run({throttle:1},3000);assert.equal(early.phase,0);assert.equal(early.lesson.snapshot().failed,true);
});

// ── 3강
test('3강: 브레이크 없이, 또는 재가속 없이 지나가면 이유를 알려 주고 그 단계만 다시',()=>{
  for(const i of [0,1,2]){
    const {r}=playLesson(3,.8,i),first=carOf(r);
    retryIsClean(r,first,()=>r.run({throttle:1},2000));
    r.begin();r.run(()=>({...r.line(.45)(),brake:0}),3000);assert.equal(r.phase,i,'브레이크를 쓰지 않은 통과 없음');
  }
});
test('3강: 진입·탈출 비교와 한 줄 조언은 실제 기록으로 정한다',()=>{
  const a={entry:20,min:19,exit:48};
  assert.match(cornerAdvice(a,{entry:34,min:20,exit:48}),/늦었/);assert.match(cornerAdvice(a,{entry:16,min:14,exit:40}),/너무 많이/);
  assert.match(cornerAdvice(a,{entry:21,min:20,exit:24}),/탈출 가속/);assert.match(cornerAdvice(a,{entry:21,min:20,exit:50}),/빠르게/);
  const s=playLesson(3,.8).r.lesson.snapshot();assert.match(s.detail[0],/진입 속도 · 처음 \d+ → 지금 \d+km\/h/);assert.equal(s.detail.length,3);
});

// ── 4강
const L4=i=>{const {r}=playLesson(4,1,i);assert.equal(r.phase,i);return r;};
const cars=r=>r.drive.race.cars.map(c=>({id:c.id,car:{...c.session.car},s:c.session.s,time:c.session.time}));
test('4강: 시작을 누르기 전에는 여덟 대와 시간이 모두 멈추고, 그림도 실제 위치에 있다',()=>{
  for(const i of [0,1,2,3]){
    const r=L4(i),before=cars(r);
    r.run({throttle:1,autoAccel:true,manualThrottle:false},600);r.run({},600);
    assert.deepEqual(cars(r),before);assert.equal(r.drive.race.tick,0);
    for(const q of r.drive.others()){const c=r.drive.race.byId[q.id].session.car;assert.deepEqual([q.cur.x,q.cur.y],[c.x,c.y]);}
  }
});
test('4강: 추월은 시작 직후 1~2초에 끝나지 않고, 공식 기록과 직접 가속 0.5초가 모두 필요하다',()=>{
  for(const i of [1,2]){
    const r=L4(i);assert.ok(playStage(r,4,1)>4,'추월 연습 시간');assert.equal(r.phase,i+1);
    for(const input of [()=>({}),n=>n<2?{throttle:1}:{},()=>({throttle:1,autoAccel:true,manualThrottle:false}),
      n=>({...(n<20?{throttle:1}:{throttle:1,autoAccel:true,manualThrottle:false})})]){
      const x=L4(i);x.begin();
      x.run(n=>({...x.line(1,i===1?-4:4)(),brake:0,...input(n),throttle:input(n).throttle??0}),3000);
      assert.equal(x.phase,i);assert.equal(x.lesson.snapshot().failed,true);
    }
  }
});
test('4강: 안전거리는 이어서 4초. 앞지르거나 너무 멀어지면 다시',()=>{
  const r=L4(0);r.begin();r.run(()=>({...r.line(1,-5)(),throttle:1,brake:0}),2000);assert.match(r.lesson.snapshot().goal,/앞질렀/);
  const far=L4(0);far.begin();far.run({brake:1},3000);assert.match(far.lesson.snapshot().goal,/멀어졌/);
});
test('4강: 양보는 실제 블루 플래그와 직접 조작 0.2초가 필요하다. 조향·제동은 강요하지 않는다',()=>{
  for(const [name,input,ok] of [['무입력',()=>({}),false],['1틱',n=>n<1?{throttle:1}:{},false],['자동 가속',()=>({throttle:1,autoAccel:true,manualThrottle:false}),false],
    ['가속 놓기',n=>n<15?{throttle:1}:{},true],['약한 가속',()=>({throttle:.2}),true],['깃발 보고 놓기',(n,r)=>r.drive.race.blueFlags.get('car-0')?{}:{throttle:.3},true]]){
    const r=L4(3);r.begin();let seen=false;r.run(n=>{seen||=!!r.drive.race.blueFlags.get('car-0');return input(n,r);},2400);
    assert.equal(r.lesson.snapshot().done,ok,name+JSON.stringify(r.lesson.snapshot().goal));assert.ok(seen||name==='자동 가속',name);
    if(ok)assert.equal(r.drive.race.byId['car-0'].contact.count,0);
  }
});
test('4강: 단계마다 실패 → 여덟 대 모두 그 단계 시작 상태로',()=>{
  for(const i of [0,1,2,3]){
    const r=L4(i),all=cars(r);retryIsClean(r,carOf(r),()=>r.run({throttle:1,steer:-1},3000));assert.deepEqual(cars(r),all);
  }
});

// ── 5강
const at=(n,i,k=.8)=>{const {r}=playLesson(n,k,i);assert.equal(r.phase,i);return r;};
test('5강: 카본 브레이크를 남기고 다른 한 장만 리롤한 뒤에만 장착된다. 거절할 때마다 이유를 알려 준다',()=>{
  const r=at(5,2),sel=r.drive.selection,o=sel.snapshot().offer,c04=o.candidates.indexOf('C04');assert.ok(c04>=0);
  const tick=r.drive.race.tick;r.run({throttle:1},120);assert.equal(r.drive.race.tick,tick);
  const early=r.drive.confirmSelection({offerId:o.id,cardId:'C04'});assert.equal(early.ok,false);assert.match(early.message,/먼저/);
  const keep=sel.reroll({offerId:o.id,index:c04,expectedCardId:'C04'});assert.equal(keep.ok,false);assert.match(keep.message,/다른 카드/);
  assert.equal(sel.snapshot().remainingRerolls,4);
  assert.equal(sel.reroll({offerId:o.id,index:0,expectedCardId:o.candidates[0]}).ok,true);r.lesson.update();assert.equal(r.phase,3);
  const n=sel.snapshot().offer;assert.notEqual(n.candidates[0],o.candidates[0]);assert.deepEqual(n.candidates.slice(1),o.candidates.slice(1));
  const wrong=r.drive.confirmSelection({offerId:n.id,cardId:n.candidates[0]});assert.equal(wrong.ok,false);assert.match(wrong.message,/카본 브레이크/);
  assert.equal(sel.reroll({offerId:n.id,index:0,expectedCardId:n.candidates[0]}).ok,false);assert.equal(r.phase,3);
  assert.equal(r.drive.confirmSelection({offerId:n.id,cardId:'C04'}).ok,true);r.lesson.update();assert.equal(r.phase,4);
  assert.deepEqual(augmentationView(r.drive.race,'car-0').cards.map(c=>c.id),['C04']);
});
test('5강: 장착 전후 제동 거리는 실제 주행으로 재고, 제동력 15%만큼 짧아진다',()=>{
  const d=playLesson(5,1).r.lesson.snapshot().detail.slice(0,2).map(t=>Number(/([\d.]+)m/.exec(t)[1]));
  assert.ok(Math.abs(d[0]/d[1]-1.15)<.01,d.join(' '));
});
test('5강: 200km/h 전에 밟기, 중간에 놓기, 밟지 않기는 다시 잰다',()=>{
  for(const [input,why] of [[r=>()=>r.drive.view().forward<45?{throttle:1}:{brake:1},/200km/],
    [r=>{let hit=false;return i=>{hit||=r.drive.view().forward>=57;return !hit?{throttle:1}:i%20<8?{}:{brake:1};};},/놓으면/],[()=>()=>({throttle:1}),/직선이 끝/]]){
    const r=stagedRig(5);retryIsClean(r,carOf(r),()=>{r.run(input(r),2000);assert.match(r.lesson.snapshot().goal,why);});
  }
});
test('5강: 보유 증강 쪽을 열었다가 닫아야 끝난다',()=>{
  const r=at(5,5);r.run({throttle:1},60);assert.equal(r.lesson.snapshot().done,false);
  for(const page of ['home',null,'settings',null]){r.lesson.showPage(page);r.lesson.update();}assert.equal(r.lesson.snapshot().done,false);
  r.lesson.showPage('owned');r.lesson.update();assert.equal(r.lesson.snapshot().done,false);r.lesson.showPage(null);assert.equal(r.lesson.update().done,true);
});

// ── 6강
const evo=r=>augmentationView(r.drive.race,'car-0').cards.find(c=>c.id==='C01')?.evolution;
test('6강: 완성된 상태로 시작하지 않는다. 마지막 카드는 공식 7랩 선택에서 직접 고른다',()=>{
  const r=at(6,1);assert.deepEqual(r.drive.selection.snapshot().owned,['R04','L01','C04']);
  assert.equal(synergyRaceView(r.drive.race,'car-0').completed.find(x=>x.id==='engine')?.stage,1);
  r.begin();r.run({throttle:1},300,()=>r.drive.selection.held);const sel=r.drive.selection,o=sel.snapshot().offer;
  assert.equal(o.lap,7);assert.ok(o.candidates.includes('C01'));
  const no=r.drive.confirmSelection({offerId:o.id,cardId:o.candidates.find(c=>c!=='C01')});assert.equal(no.ok,false);assert.match(no.message,/고회전 엔진/);
  assert.equal(sel.reroll({offerId:o.id,index:0,expectedCardId:o.candidates[0]}).ok,false);assert.equal(r.phase,1);
  assert.equal(r.drive.confirmSelection({offerId:o.id,cardId:'C01'}).ok,true);
  assert.equal(synergyRaceView(r.drive.race,'car-0').completed.find(x=>x.id==='engine').stage,2);assert.equal(evo(r).evolved,false);assert.equal(evo(r).required,5);
  r.lesson.update();assert.equal(r.phase,2);
});
test('6강: 진화는 코너를 지나며 280km/h 이상 5초를 실제로 채워야 한다. 비교 단계만 진화한 차로 시작한다',()=>{
  const r=at(6,3);assert.equal(evo(r).current,0);assert.equal(evo(r).evolved,false);
  let corner=false,need=0,race=r.drive.race;const d=r.line(1);r.begin();
  r.run(()=>{const s=r.drive.session.s,a=d();if(s>2150&&s<2280)corner=true;return s<760||s>1600&&s<1960?{...a,throttle:1,brake:0}:a;},4000,()=>{if(r.drive.race===race&&r.drive.view().forward>=280/3.6)need++;return r.phase!==3;});
  assert.equal(r.phase,4);assert.equal(corner,true);assert.ok(Math.abs(need-300)<=2,String(need));
  assert.equal(evo(r).evolved,true);assert.equal(r.drive.session.s<30,true);
  const t=/전 ([\d.]+)초 → 진화 후 ([\d.]+)초/.exec(playLesson(6,1).r.lesson.snapshot().detail[2]);assert.ok(Number(t[2])<Number(t[1])-.2);
});
test('6강: 단계마다 실패 → 그 단계만 깨끗하게 다시, 진화 시간도 0으로',()=>{
  for(const i of [2,3,4]){
    const r=at(6,i),before=evo(r)?.current;retryIsClean(r,carOf(r),()=>r.run({throttle:1,steer:.35,brake:0},3000));assert.equal(evo(r)?.current,before);
  }
});

// ── 7강
test('7강: 정상 → 부위 확인 → 파손 주행 → 응급 수리 → 자동 수리 → 비교까지 공식 규칙으로 끝난다',()=>{
  const r=stagedRig(7),k=r.line(.8);
  assert.equal(damageOf(r.drive.race,'car-0').damaged,false);r.begin();next(r,k);
  assert.equal(r.phase,1);assert.equal(partsOf(r).frontWing,74);
  const tick=r.drive.race.tick;r.run({throttle:1},120);assert.equal(r.drive.race.tick,tick,'확인하는 동안 멈춤');
  assert.equal(r.choose('rearWing'),false);assert.match(r.lesson.snapshot().note,/멀쩡/);assert.equal(r.phase,1);
  assert.ok(r.choose('frontWing'));
  r.begin();next(r,k);assert.equal(r.phase,3);
  r.begin();r.run(k,600,()=>r.drive.selection.held);
  const o=r.drive.selection.snapshot();assert.equal(o.offer.lap,3,'공식 3랩 증강 선택이 실제로 열린다');assert.equal(o.emergencyRepair.canUse,true);
  assert.equal(r.drive.confirmSelection({offerId:o.offer.id,cardId:o.offer.candidates[0]}).ok,false);
  assert.equal(r.drive.selection.reroll({offerId:o.offer.id,index:0,expectedCardId:o.offer.candidates[0]}).ok,false);
  assert.equal(r.phase,3);
  assert.equal(r.drive.selection.emergencyRepair({offerId:o.offer.id}).ok,true);assert.equal(r.drive.selection.snapshot().remainingRerolls,o.remainingRerolls-1);
  r.lesson.update();assert.equal(r.phase,4);assert.equal(partsOf(r).frontWing,44);
  assert.equal(readRepair(r.drive.race,'car-0').meters,0,'수리 거리를 미리 채우지 않는다');
  r.begin();const from=r.drive.session.dist;let last=from;const race=r.drive.race;
  r.run(k,4000,()=>{if(r.drive.race===race)last=r.drive.session.dist;return r.phase!==4;});
  assert.ok(last-from>1140&&last-from<1165,'실제로 반 바퀴를 달린다: '+(last-from));
  assert.equal(partsOf(r).frontWing,39);
  r.begin();next(r,k);const s=r.lesson.snapshot();assert.equal(s.done,true);
  const limit=s.detail.slice(0,3).map(t=>Number(/한계 약 (\d+)/.exec(t)[1]));
  assert.ok(limit[1]<limit[2]&&limit[2]<limit[0],'파손 < 수리 뒤 < 정상: '+limit);
});
test('7강: 무입력이나 가속만으로는 통과하지 않는다',()=>{
  for(const input of [{},{throttle:1}]){
    const r=stagedRig(7);r.begin();r.run(input,3000);assert.equal(r.phase,0);assert.equal(r.lesson.snapshot().done,false);
  }
});
test('7강: 단계마다 실패 → 그 단계만 깨끗하게 다시',()=>{
  const r=stagedRig(7),k=r.line(.8),crash=()=>r.run({throttle:1,steer:-1},2000);
  retryIsClean(r,carOf(r),crash);r.begin();next(r,k);r.choose('frontWing');
  retryIsClean(r,carOf(r),crash);r.begin();next(r,k);
  const e=()=>{r.begin();r.run(k,600,()=>r.drive.selection.held);r.drive.selection.emergencyRepair({offerId:r.drive.selection.snapshot().offer.id});r.lesson.update();};
  e();const start=carOf(r);
  retryIsClean(r,start,()=>{r.run(k,700);assert.ok(readRepair(r.drive.race,'car-0').meters>100);crash();});
  assert.equal(readRepair(r.drive.race,'car-0').meters,0);assert.equal(partsOf(r).frontWing,44);
  r.begin();next(r,k);retryIsClean(r,carOf(r),crash);r.begin();next(r,k);assert.equal(r.lesson.snapshot().done,true);
});

// ── 8강
test('8강: 여덟 대 1랩 경기를 실제로 완주하면 항목별 통과가 나온다. 순위는 보지 않는다',()=>{
  const {r}=playLesson(8,.75),s=r.lesson.snapshot();assert.equal(r.drive.race.laps,1);assert.equal(r.drive.race.cars.length,8);
  assert.equal(r.drive.race.byId['car-0'].finished,true);assert.equal(r.drive.session.lapTimes.length,1);assert.equal(s.done,true,s.goal);
  assert.deepEqual(s.detail.slice(0,4),['✓ 정상 출발','✓ 첫 헤어핀 무접촉','✓ 증강 효과 발동','✓ 1랩 완주']);
  assert.ok(augmentFeedbackView(r.drive.race,'car-0'));
});
test('8강: 부정 출발로 완주하면 빠진 항목을 알려 주고, 다시 하면 새 경기다',()=>{
  const r=stagedRig(8),first=carOf(r),o=r.drive.selection.snapshot().offer;
  r.drive.confirmSelection({offerId:o.id,cardId:o.candidates[0]});r.run({},100);r.run({throttle:1},30);r.run(()=>go(r)?r.line(.45,4)():{},12000);
  const s=r.lesson.snapshot();assert.equal(s.failed,true);assert.match(s.goal,/완주.*정상 출발/);assert.doesNotMatch(s.goal,/무접촉/);
  assert.ok(r.retry());assert.deepEqual(carOf(r),first);assert.equal(r.drive.selection.snapshot().offer.lap,1);assert.equal(r.drive.selection.snapshot().remainingRerolls,4);
});
test('8강: 출발하지 않고 기다리면 졸업하지 않는다',()=>{
  const r=stagedRig(8),o=r.drive.selection.snapshot().offer;r.drive.confirmSelection({offerId:o.id,cardId:o.candidates[0]});
  r.run({},6000);assert.equal(r.lesson.snapshot().done,false);
});
