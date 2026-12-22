// 단계표 수업(2026-12-22 보강)의 화면 없는 60Hz 검사. 입력만 넣는다: 차 위치·기록·통과를 고치지 않는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stagedRig} from './helpers/academy-rig.mjs';
import {damageOf} from '../js/sim/damage.js';
import {readRepair} from '../js/sim/damage-recovery.js';
import {SCRIPTS} from '../js/ui/academy-script.js';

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
