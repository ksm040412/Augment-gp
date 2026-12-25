import test from 'node:test';
import assert from 'node:assert/strict';
import {resultTime,finalTime,resultGap,fastestResultLap,resultLapSeries,gridChange} from '../js/ui/race-results-presentation.js';
test('결과의 시간·차이는 판정 완료된 페널티 포함 값만 읽는다',()=>{
 const a={rank:1,elapsedTime:143.25,adjustedElapsedTime:145.25,bestLap:35.31};
 const b={rank:2,elapsedTime:144,adjustedElapsedTime:146,bestLap:35.01};
 assert.equal(finalTime(a),145.25);assert.equal(resultTime(finalTime(a)),'2:25.250');assert.equal(resultGap(a,a),'선두');
 assert.equal(resultGap(b,a),'+0.750초');assert.equal(resultGap({elapsedTime:null},a),'—');
 assert.equal(resultTime(null),'—');assert.equal(resultTime(undefined),'—');assert.equal(resultTime(NaN),'—');
 assert.equal(fastestResultLap([a,b,{bestLap:null}]),35.01);assert.equal(fastestResultLap([{bestLap:null}]),null);
});
test('실제 랩 배열만 표시하고 4·7·10랩과 누락 및 동률을 처리한다',()=>{
 for(const count of [4,7,10]){
  const times=[40,39,39,42], before=JSON.stringify(times), bars=resultLapSeries(times,count);
  assert.equal(bars.length,count);assert.deepEqual(bars.filter(b=>b.fastest).map(b=>b.lap),[2,3]);
  assert.ok(bars.slice(4).every(b=>b.time===null&&b.height===0&&!b.fastest));
  assert.equal(JSON.stringify(times),before);
 }
 assert.equal(gridChange(8,5),'8 → 5  ▲3');assert.equal(gridChange(3,5),'3 → 5  ▼2');
 assert.equal(gridChange(undefined,5),'—');
});
