// M2-2: 다른 서킷과 7·4랩에서도 온라인의 카드·진화·시너지·주행이 싱글(createRaceLoop)과 비트 단위로 같은지. 비교 방법은 o1m2-same.mjs 설명과 같다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareBuild} from './o1m2-same.mjs';
import {formatOf} from '../../js/sim/race-format.js';
import {ONLINE_COURSES} from '../../js/online/o1-settings.js';
// 길이에 따라 값이 달라지는 카드(R04·R21·R22·L06)와 서킷마다 자격이 다른 진화를 섞는다. L05는 하버 링에만 있다.
// 비교는 car-0 이 먼저 다음 선택 랩에 들어가는 경기에서만 성립한다. L06 은 초반이 느려서 상대(마지막 값, 속도 계수)를 더 늦춘다.
// 글라스 게이트는 규칙 3에서 시드 73의 두 차가 첫 랩부터 나란히 붙어 달려 앞뒤가 우연이 되므로 시드 1로 달린다.
const CASES=[
  ['harbor-ring',7,['L05','L06','R04']],['harbor-ring',4,['L03','R22']],['aero-field',7,['R21','R04','C09']],['ridge-park',4,['L06','R04']],['copper-works',7,['L06','R22','C01'],.6],
  ['salt-run',10,['C06','C07','C09','R04']],['crescent-bay',7,['L03','L09','R04']],['red-quarry',4,['R21','R04']],['lumen-city',7,['C16','C09','R22']],['glass-gate',4,['L04','R04'],undefined,1],
  ['meridian-gp',7,['R06','R21','L06']],['meridian-gp',10,['L01','C16','L04','C05']],
];
assert.deepEqual([...new Set(CASES.map(c=>c[0]))].sort(),ONLINE_COURSES.map(c=>c.id).sort());
for(const [trackId,laps,build,rival,seed] of CASES)test(trackId+' '+laps+'랩 · '+build.join(' '),t=>{
  assert.equal(build.length,formatOf(laps).cards);t.diagnostic(JSON.stringify(compareBuild({build,settings:{trackId,laps},...(rival?{rival}:{}),...(seed?{seed}:{})})));
});
