// M1: 2명 + AI 6대가 하버 링 10랩을 완주한다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {of,rig} from './o1m-rig.mjs';
import {checkResult} from './o1m-result.mjs';
for(const seed of [73,59,1,11,2024])test('8대 10랩, 두 화면 결과 일치, 점수 합 39 · 시드 '+seed,t=>{
  const g=rig(seed),a=g.join(),b=g.join();assert.equal(g.join(),null,'세 번째 사람은 못 들어온다');
  assert.deepEqual([a.seat.carId,b.seat.carId],['car-0','car-1']);assert.equal(a.welcomes[0].aiCount,6);
  g.ready();assert.equal(g.room.phase,'RACING','둘 다 고르면 바로 출발 신호');
  g.run();assert.equal(g.room.phase,'FINISHED');
  const [ra]=of(a,'result'),[rb]=of(b,'result');assert.deepEqual(ra,rb);assert.equal(of(a,'result').length,1);
  assert.equal(ra.entries.length,8);assert.equal(ra.pointsTotal,39);assert.equal(ra.entries.reduce((n,e)=>n+e.points,0),39);assert.deepEqual(ra.forfeits,[]);
  checkResult(g.room,ra); // 완주 순서와 30초 리타이어를 경기 상태에서 따로 다시 계산해 맞춰 본다
  const done=ra.entries.filter(e=>!e.retired);assert.ok(done.length>=6&&['car-0','car-1'].every(id=>done.some(e=>e.carId===id)),'두 사람과 대부분의 차가 완주');
  assert.ok(ra.entries.every(e=>e.bestLap>0)&&done.every(e=>e.elapsedTime>0&&g.room.race.byId[e.carId].session.lap>=10));
  assert.deepEqual(a.last.cars.map(c=>[c.id,c.rank,c.lap,c.done]),b.last.cars.map(c=>[c.id,c.rank,c.lap,c.done]));
  for(const p of [a,b]){assert.equal(of(p,'applied').length,4);assert.deepEqual(of(p,'loadouts').at(-1).cars,of(a,'loadouts').at(-1).cars);}
  for(const e of ra.entries)assert.equal(new Set(e.augments).size,4,e.carId+' 카드 네 장, 중복 없음');
  assert.equal(g.room.receipts.length,8);assert.ok(a.bytes+b.bytes<8e6);
  t.diagnostic(JSON.stringify({tick:g.room.race.tick,twoPlayersMB:(a.bytes+b.bytes)/1e6}));
});
