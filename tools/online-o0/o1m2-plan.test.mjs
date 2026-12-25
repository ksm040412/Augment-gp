// M2-1: 화면 예측용 수치표가 서버가 실제로 쓰는 수치와 같은가, 그리고 미리보기가 경기를 바꾸지 않는가.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rig} from './o1m-rig.mjs';
import {BUILDS,offerCard} from './o1m2-same.mjs';
import {SPEED_EDGES,HORIZON,drivePlan,paramsAt} from './drive-plan.mjs';
import {planParams} from '../../js/online/o1-drive-plan.js';
import {diff,patch} from '../../js/online/o1-patch.js';
import {DEFAULT_CAR} from '../../js/sim/params.js';
const KEYS=Object.keys(DEFAULT_CAR),same=(a,b)=>KEYS.every(k=>a[k]===b[k]);
export function equip(g,build){
  let at=0;g.auto=false;for(const p of g.players)p.pick=()=>0;
  return ()=>{if(g.room.phase!=='PICK')return;offerCard(g.room,'car-0',build[at]);offerCard(g.room,'car-1',BUILDS[(BUILDS.indexOf(build)+5)%BUILDS.length].filter(id=>id!=='L03'||!at)[at]);at++;g.stage();};
}
test('속도 경계: 0~380km/h 를 1km/h 간격으로 봐도 수치표와 같다',()=>{
  for(const build of [BUILDS[8],BUILDS[2],BUILDS[10],BUILDS[1]]){
    const g=rig(73);g.join();g.join();const pick=equip(g,build);for(const p of g.players)g.room.handle(p.seat,{type:'ready'});pick();
    for(const T of [900,5600,10500,15500]){
      while(g.room.race.tick<T){g.run(()=>g.room.phase==='PICK'||g.room.race.tick>=T);pick();}
      const race=g.room.race,plan=drivePlan(race,'car-0');
      for(const n of [1,HORIZON])for(let v=n===1?0:4;v<380;v+=n===1?1:5)
        assert.ok(same(planParams(plan,race.tick+n,(v+.5)/3.6),paramsAt(race,'car-0',race.tick+n,(v+.5)/3.6)),`${build} ${T}+${n} ${v}km/h`);
    }
  }
  assert.deepEqual([...SPEED_EDGES].sort((a,b)=>a-b),[...SPEED_EDGES]);
});
test('시간: 0.4초 앞의 어느 계산을 봐도 하나씩 구한 값과 같다. 미리보기는 경기를 바꾸지 않는다',()=>{
  const g=rig(73);g.join();g.join();const pick=equip(g,BUILDS[1]);for(const p of g.players)g.room.handle(p.seat,{type:'ready'});pick();
  let seen=0,edges=0;
  while(g.room.race.tick<9000&&g.room.phase!=='FINISHED'){
    const to=g.room.race.tick+7;g.run(()=>g.room.phase==='PICK'||g.room.race.tick>=to);pick();
    const race=g.room.race,before=JSON.stringify(g.room.snapshot());
    const plan=drivePlan(race,'car-0'),v=Math.hypot(race.byId['car-0'].session.car.vx,race.byId['car-0'].session.car.vy);
    if(plan.length>1)edges++;
    for(let n=1;n<=HORIZON;n++){assert.ok(same(planParams(plan,race.tick+n,v),paramsAt(race,'car-0',race.tick+n)),'tick '+race.tick+'+'+n);seen++;}
    assert.equal(JSON.stringify(g.room.snapshot()),before);
  }
  assert.ok(seen>10000);assert.ok(edges>5,'켜지고 꺼지는 순간을 여러 번 지났다 '+edges);
});
test('바뀐 칸만 보내고 되돌리면 같은 값이다',()=>{
  const a={x:1,l:[1,{b:2}],n:null},b={x:1,l:[1,{b:3}],n:{q:[]}},c={x:1,l:[1],n:null,z:'새'};
  assert.equal(diff(a,structuredClone(a)),undefined);assert.deepEqual(diff(a,b),{l:{1:{b:{$:3}}},n:{$:{q:[]}}});
  for(const [p,q] of [[a,b],[b,c],[c,a],[null,a],[a,null],[a,{}]])assert.deepEqual(patch(p,JSON.parse(JSON.stringify(diff(p,q)))),q);
});
