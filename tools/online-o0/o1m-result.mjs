// 검사 도우미: 8대 온라인 결과가 '완주 순서 → 30초 리타이어' 규칙과 맞는지 경기 상태에서 따로 다시 계산해 맞춰 본다.
import assert from 'node:assert/strict';
import {validProgress} from '../../js/sim/race.js';
const POINTS=[10,8,6,5,4,3,2,1];
export function checkResult(room,r=room.result){
  const {race}=room,done=race.finishOrder.map(id=>race.byId[id]),late=race.cars.filter(c=>!c.finished),clock=race.finishClock;
  assert.equal(room.counters.results,1);assert.deepEqual(r.entries.map(e=>e.rank),[1,2,3,4,5,6,7,8]);assert.equal(new Set(r.entries.map(e=>e.carId)).size,8);
  assert.equal(done.length+late.length,8);assert.ok(done.length>0);
  for(let i=1;i<done.length;i++)assert.ok(done[i-1].finishTime<=done[i].finishTime);
  assert.deepEqual(r.entries.slice(0,done.length).map(e=>[e.carId,e.points,e.finishTime,e.bestLap,'retired' in e]),done.map((c,i)=>[c.id,POINTS[i],c.finishTime,c.session.bestLap,false]));
  assert.ok(done.every(c=>c.session.lap>=race.laps));
  if(clock){assert.equal(clock.until-clock.from,1800);assert.equal(race.byId[clock.carId].finishTick,clock.from);assert.ok(done.every(c=>c.finishTick<=clock.until));}
  if(late.length){
    assert.ok(clock,'사람이 직접 완주하지 않았는데 리타이어가 나왔다');assert.equal(race.tick,clock.until);
    late.sort((a,b)=>validProgress(race,b)-validProgress(race,a));
    assert.deepEqual(r.entries.slice(done.length).map(e=>[e.carId,e.points,e.finishTime,e.elapsedTime,e.bestLap,e.retired,e.laps]),
      late.map(c=>[c.id,0,null,null,c.session.lapTimes.length?Math.min(...c.session.lapTimes):null,true,c.session.lap]));
  }
  assert.equal(r.pointsTotal,POINTS.slice(0,done.length).reduce((n,p)=>n+p,0));
  return r;
}
