// M2-2: 서킷 10곳 × 10·7·4랩 완주. 카드 수, 점수 합 39, 순위 중복 없음, 두 화면 결과 일치.
// 길이 하나만 돌리기: AGP_LAPS=7 node --test tools/online-o0/o1m22-circuits.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {of,rig} from './o1m-rig.mjs';
import {ONLINE_COURSES} from '../../js/online/o1-settings.js';
import {RACE_FORMATS} from '../../js/sim/race-format.js';
import {opponentAugmentReport} from '../../js/sim/opponent-augments.js';
import {isStage4Harbor} from '../../js/sim/track.js';
const only=process.env.AGP_LAPS;
for(const f of RACE_FORMATS)if(!only||Number(only)===f.laps)for(const c of ONLINE_COURSES)test(c.id+' '+f.laps+'랩',t=>{
  const g=rig(73+c.order,{settings:null}),a=g.join(),b=g.join();
  assert.equal(g.room.handle(a.seat,{type:'settings',trackId:c.id,laps:f.laps}),undefined);
  g.ready();g.run(undefined,90000);assert.equal(g.room.phase,'FINISHED');
  const [ra]=of(a,'result'),[rb]=of(b,'result');assert.deepEqual(ra,rb);assert.deepEqual(ra.forfeits,[]);
  assert.equal(g.room.race.laps,f.laps);assert.ok(g.room.race.cars.every(x=>x.session.lap>=f.laps));
  assert.deepEqual(ra.entries.map(e=>e.rank),[1,2,3,4,5,6,7,8]);assert.equal(new Set(ra.entries.map(e=>e.carId)).size,8);
  assert.equal(ra.pointsTotal,39);assert.equal(ra.entries.reduce((n,e)=>n+e.points,0),39);
  for(const e of ra.entries){assert.equal(e.augments.length,f.cards,e.carId);assert.equal(new Set(e.augments).size,f.cards);if(!isStage4Harbor(g.room.circuit))assert.ok(!e.augments.includes('L05'),'하버 링 전용 카드');}
  for(const p of [a,b]){
    assert.equal(of(p,'applied').length,f.cards);const offers=of(p,'stage').filter((m,i,all)=>all.findIndex(x=>x.seq===m.seq)===i);
    assert.deepEqual(offers.map(m=>m.view.offer.lap),[...f.selectionLaps]);assert.ok(offers.every(m=>m.view.totalLaps===f.laps));assert.equal(offers[0].view.remainingRerolls,f.rerolls);
  }
  assert.deepEqual(opponentAugmentReport(g.room.race).errors,[]);assert.equal(opponentAugmentReport(g.room.race).receipts.length,6*f.cards);
  t.diagnostic(JSON.stringify({tick:g.room.race.tick,seconds:Math.round(g.room.race.tick/60),twoPlayersMB:Math.round((a.bytes+b.bytes)/1e4)/100}));
});
