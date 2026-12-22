import {test} from 'node:test';
import assert from 'node:assert/strict';
import {poseAt} from '../js/sim/track.js';
import {SCRIPTS} from '../js/ui/academy-script.js';
import {GATES,GATE_HALF,STOP_ZONE,SLOW_ZONE,LINK} from '../js/ui/academy-lesson-1.js';
import {roadPlan,advisoryStoppingDistance} from '../js/render/3d/academy-road-plan.js';
import {track} from './helpers/academy-rig.mjs';
const plan=(n,i)=>roadPlan(track,n,SCRIPTS[n].stages[i].quiet?null:SCRIPTS[n].stages[i].marks);
test('안내 없는 단계와 졸업 경기는 도로에 아무것도 그리지 않는다',()=>{
  for(const [n,i] of [[2,2],[3,2],[4,2],[6,4],[7,5],[8,0]]){const p=plan(n,i);assert.equal(p.arrows.length+p.boards.length+p.cones.length+p.patches.length+p.banners.length,0,n+'-'+i);}
  assert.equal(roadPlan(track,1).arrows.length,0);
});
test('1강의 그림은 판정과 같은 좌표다: 고깔 간격, 감속 구역, 정지 구역',()=>{
  const cones=plan(1,1).cones;assert.equal(cones.length,GATES.length*2);
  GATES.forEach((g,i)=>assert.deepEqual(cones.slice(i*2,i*2+2).map(c=>[c.s,c.l]),[[g.s,g.l-GATE_HALF],[g.s,g.l+GATE_HALF]]));
  assert.deepEqual(plan(1,2).patches,[{kind:'brake',start:SLOW_ZONE[0],end:SLOW_ZONE[1]}]);
  assert.deepEqual(plan(1,3).patches,[{kind:'stop',start:STOP_ZONE[0],end:STOP_ZONE[1]}]);
  assert.deepEqual(plan(1,4).patches,[{kind:'stop',start:LINK.stop[0],end:LINK.stop[1]}]);assert.equal(plan(1,4).arrows.length,0);
});
test('모든 단계의 화살표·고깔은 아스팔트 안, 구역은 앞에서 뒤로, 그림 이름은 있는 것만',()=>{
  const inks=new Set(['100','50','0','target','end','control','steer','launch','apex','exit','pass','yield','augment','evolve','repair','brake']);
  for(const [n,{stages}] of Object.entries(SCRIPTS))stages.forEach((_,i)=>{
    const p=plan(Number(n),i),where=n+'-'+i;
    assert.ok(p.arrows.every(a=>Math.abs(a.l)+1.07<poseAt(track,a.s).halfWidth),where);
    assert.ok(p.cones.every(c=>c.l===undefined||Math.abs(c.l)<poseAt(track,c.s).halfWidth),where);
    assert.ok(p.boards.every(b=>inks.has(b.ink)),where);for(const z of p.patches)assert.ok(z.start<z.end,where);
  });
});
test('제동 안내 거리는 속도·제동력에 따라 바뀌고, 추월 연습의 화살표는 느린 차 반대쪽이다',()=>{
  assert.ok(advisoryStoppingDistance(40,20)>advisoryStoppingDistance(20,20));
  assert.ok(advisoryStoppingDistance(40,27)<advisoryStoppingDistance(40,19));
  assert.equal(advisoryStoppingDistance(-2,20),0);
  assert.ok(plan(4,1).arrows.every(a=>a.l<0)&&plan(4,3).arrows.every(a=>a.l<0));
});
