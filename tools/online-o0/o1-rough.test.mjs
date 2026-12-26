// 흔들리는 통신, 잠깐 막혔다 몰려오는 통신에서 상대 차 그림. 로컬 재현이고 실제 인터넷 결과가 아니다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CASES,measure} from './o1m-rough.mjs';
const of=(name,seconds)=>measure({...CASES.find(c=>c.name===name).o,...(seconds?{seconds}:{})});
const near=(v,want,msg)=>assert.ok(Math.abs(v-want)<=.011,msg+' '+v+' ≠ '+want);
// 각 줄: 최대 튐, 늦음 p50, 간격 오차 p50. 뒤의 셋은 v0.2.87~0.2.89의 값이다. 새 값은 그보다 나빠지지 않아야 한다(늦음은 0.5ms까지).
test('통신이 좋을 때의 튐, 늦음, 간격, 겹침이 정해 둔 값이고 v0.2.89보다 나쁘지 않다',()=>{
  for(const [name,hopMax,late,gap,oldHop,oldLate,oldGap] of [['흔들림 60~0',.147,93.1,.38,.254,92.95,.37],['흔들림 120~0',.233,130.21,.6,.368,130.06,.6],['충돌 좋음',.125,96.98,0,.124,96.65,0],['급정지 좋음',.207,97.02,0,.218,96.72,0],['부딪히며 달리기 좋음',.191,90.36,.19,.209,90.66,.22]]){
    const m=of(name);near(m.hopMax,hopMax,name+' 튐');near(m.lateP50,late,name+' 늦음');near(m.gapP50,gap,name+' 간격');assert.equal(m.overlapFrames,0);assert.equal(m.stops,0);
    assert.ok(m.hopMax<=oldHop+.011&&m.lateP50<=oldLate+.5&&m.gapP50<=oldGap+.011,name+JSON.stringify(m));
  }
});
test('흔들림이 큰 통신: 30cm 넘는 튐이 전의 1/10 아래이고 2m를 넘지 않는다',()=>{
  const bad=of('흔들림 100~130'),mid=of('흔들림 80~70');
  assert.ok(bad.hop30<320&&bad.hopMax<2,JSON.stringify(bad));assert.ok(mid.hop30<=20&&mid.hopMax<.5,JSON.stringify(mid)); // 전: 3192장 14.15m, 170장 1.35m
  assert.ok(bad.lateP50<260,'상대가 보이는 시각은 0.26초보다 늦지 않다'); // 전: 205ms
});
test('나쁜 통신의 충돌·급정지: 겹쳐 보이지 않고 앞뒤가 바뀌지 않는다',()=>{
  for(const name of ['충돌 나쁨','급정지 나쁨']){const m=of(name);assert.ok(m.overlapMax<.1&&m.wrong===0&&m.hop30===0,name+JSON.stringify(m));}
});
test('0.3~1초 막혔다 몰려온다: 0.3초는 크게 튀지 않고, 길어도 전보다 덜 튄다',()=>{
  const a=of('막힘 300ms'),b=of('막힘 500ms'),c=of('막힘 1000ms');
  assert.ok(a.hop30<120&&a.hopMax<2,JSON.stringify(a)); // 전: 1066장 20.45m
  assert.ok(b.hop30<2000&&b.hopMax<20,JSON.stringify(b)); // 전: 2504장 32.60m
  assert.ok(c.hop30<5000&&c.hopMax<65,JSON.stringify(c)); // 전: 5751장 78.20m
  for(const m of [a,b,c])assert.equal(m.overlapFrames,0);
});
