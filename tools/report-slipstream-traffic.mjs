// Fails on duplicated or unmatched arms. OFF controls are read-only historical
// records: preserve evidence provenance; never infer telemetry they did not collect.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../docs/',import.meta.url));
const read=name=>readFileSync(path.join(root,name),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const names=['AI-V2-A.jsonl','AI-V3-A-controls.jsonl','AI-V3-A.jsonl','AI-V3-D.jsonl','AI-V3-D-meridian.jsonl','AI-V3-D-salt-aero.jsonl','AI-V3-D-lumen-ridge.jsonl'];
const base=new Map(), rows=new Map(), known=['harbor43921','meridian59371','aero90613','salt81729','lumen288713009','copper68143','aero328751'];
const fixtureOrder=['natural','none','one','hunt','all','packhunt'];
const key=(c,f,a)=>[c,f,a].join('/');
const lock=['caseId','course','seasonSeed','launchSeed','raceSeed','round','difficulty','cards','playerProxy','grid','vehicleLaps','points','aiReceipts'];
const match=(a,b)=>{for(const k of lock)assert.deepEqual(a[k],b[k],'mismatched '+a.caseId+' '+k);};
for(const file of names)for(const r of read(file)){
 if(!known.includes(r.caseId)||!['A','D'].includes(r.arm)||r.cards!=='on')continue;
 const arm=r.arm==='A'?'A':'C'; assert.equal(r.policy,arm==='A'?'legacy':'competition-v3-hold');
 base.set(key(r.caseId,'natural',arm),{...r,arm,fixture:'natural',source:file});
}
for(const name of process.argv.slice(2))for(const r of read(name)){
 assert.ok(known.includes(r.caseId)&&fixtureOrder.includes(r.fixture));assert.equal(r.vehicleLaps,80);assert.equal(r.points,39);
 const k=key(r.caseId,r.fixture,r.arm);assert.ok(!rows.has(k),'duplicate '+k);rows.set(k,{...r,source:'new'});
 if(base.has(k)){const prev=base.get(k);match(prev,r);for(const m of ['ticks','standings','confirmed','rapid','attempts','trainSec','longestFollowSec','offRoadEntries','spins','stops','damageEvents','emergencyRepairs','playerPicks'])assert.deepEqual(prev[m],r[m],'OFF drift '+r.caseId+' '+m);}
}
let reused=0, natural=[];
for(const c of known){
 if(!['B','D'].some(a=>rows.has(key(c,'natural',a))))continue;
 for(const a of 'ABCD'){const k=key(c,'natural',a);if(!rows.has(k)&&base.has(k)){rows.set(k,base.get(k));reused++;}}
 const group=[...'ABCD'].map(a=>rows.get(key(c,'natural',a))).filter(Boolean);
 for(const r of group)match(group[0],r);
 natural.push(...group);
}
const all=[...rows.values()],newRaces=all.filter(x=>x.source==='new'), total=(r,field)=>r.reduce((a,x)=>a+x[field],0);
const q=(n,d=3)=>n==null?'—':Number(n).toFixed(d);
const print=s=>console.log(s);
print('# 6단계 슬립스트림: 실제 8대 경기 측정');
print('');
print('공식 반영이 아닌 단일 경기 시험 결과. A 기존 OFF, B 기존 ON, C v3-D OFF, D v3-D ON. ON은 직선 실험에서 선별한 S2(0.15). AI 판단·카드·충돌 규칙은 바꾸지 않았다.');
print('');
print('## 경기 조건과 검증 범위');
print('');
print('직접 실행 '+newRaces.length+'경기, '+newRaces.length*8+'대, '+total(newRaces,'vehicleLaps')+' 차량 랩, 경기당 39점. 동일 조건 회귀 자료 '+reused+'경기 재사용(기타 #129 과거 기록 전체를 합산하지 않음). 새 경기 접촉 '+total(newRaces,'contacts')+'·중대 접촉 '+total(newRaces,'severeContacts')+'·스핀 '+total(newRaces,'spins')+'·주행 중 정차 '+total(newRaces,'stops')+'·코스 복구 '+total(newRaces,'recoveries')+'·잔디 진입 '+total(newRaces,'offRoadEntries')+'·파손 '+total(newRaces,'damageEvents')+'.');
print('');
print('모두 경기 시드 1 / 출발 시드 59 / 3라운드 / 플레이어 8번부터 기존 AI 페이스 1 대행 / 실제 guard 파손·반랩 5 수리. 자연 경기에는 32·31장 통합과 같은 전설 수치·진화·시너지, 플레이어 비-L03 첫 후보 4회와 AI 선택 28회를 사용했다. 같은 선택 정책이지 강제 동일 카드가 아니다. 지정 장착은 아래 표에 따로 둔다. 모든 물리 틱과 정상 완주 정산(8×10랩)을 실행했다. 사전 고정 미사용 시드는 에어로 328751 hard.');
print('');
print('## 동일 증강 경기 A/B/C/D');
print('');
print('|코스·시드|군|줄주행/최장 추종(s)|시도/7m 클리어|확정/5초 역방향/그 차이|동일 쌍 재등장|AI 비행랩 평균/최고(s)|속도 최고(km/h)|양의 효과(차량·s)|추월 연관/대상 노출|접촉/최대 충격|');
print('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for(const r of natural){const w=r.wake;print('|'+[r.caseId,r.arm+(r.source==='new'?'':'¹'),q(r.trainSec)+' / '+q(r.longestFollowSec),r.attempts+' / '+r.cleared,r.confirmed+' / '+r.rapid+' / '+r.notQuicklyReversed,r.repeatedPairPasses,q(r.meanRivalFlyingLap)+' / '+q(r.bestRivalLap),q(r.maxSpeedKph,1),r.arm==='A'||r.arm==='C'?'0':q(w?.appliedCarSec,1),w?.positiveEpisodes?w.linkedPassEpisodes+' / '+w.positiveEpisodes:'—',r.contacts+' / '+q(r.peakContactImpulse)].join('|')+'|');}
print('');
print('¹ 같은 시드·그리드·난이도·AI·선택 정책의 #128/#129 보관 대조군. 측정하지 않은 상세 속도/순위 유지 시간은 —. 새 OFF 경기와 겹치는 경우 순위·카드·틱·추월·안전 결과도 기존 기록과 비교한다.');
print('');
print('## 차간 양의 효과와 그 이후의 행동');
print('');
print('|조건|군|바람/양의 효과(차량·s)|3대 동시 연결(차량·s)|상대속도 평균(m/s)|제동/낮은 가속/추월 계획(차량·s)|공식 추월 뒤 둘의 순서 유지 평균(s)|역전 관측/완주 검열|car-5→6 최장/실제 양의 효과(s)|');
print('|---|---|---:|---:|---:|---:|---:|---:|---:|');
for(const r of natural.filter(x=>x.wake)){const w=r.wake,h=r.officialLeadHold;print('|'+[r.caseId,r.arm,q(w.envelopeCarSec,1)+' / '+q(w.appliedCarSec,1),q(w.tripleLinkedCarSec,1),q(w.meanClosingMps),[w.brakeCarSec,w.lowThrottleCarSec,w.passModeCarSec].map(x=>q(x,1)).join(' / '),q(h.meanSec,1),h.reverseObserved+' / '+h.censoredAtFinish,q(r.focus56LongestSeconds)+' / '+q(r.focus56BoostSec)].join('|')+'|');}
print('');
print('## 하버 43921 지정 장착: L02와 추월 되돌림');
print('');
print('|장착|군|플레이어 순위/완주(s)|플레이어/전체 최고속도(km/h)|줄주행/최장 추종(s)|확정/빠른/비빠른|플레이어 바람(s)|누적 연속 대열 바람(차량·s)|');
print('|---|---|---:|---:|---:|---:|---:|---:|');
for(const fix of fixtureOrder.slice(1))for(const a of 'AB'){const r=rows.get(key('harbor43921',fix,a));if(!r)continue;const b=rows.get(key('harbor43921',fix,'A'));if(b){match(b,r);assert.deepEqual(r.grants.map(x=>[x.car,x.id,x.lap].join(':')).sort(),b.grants.map(x=>[x.car,x.id,x.lap].join(':')).sort());}print('|'+[fix,a,r.subjectRank+' / '+q(r.subjectFinishSec),q(r.wake.perCar['car-0'].peakKph,1)+' / '+q(r.maxSpeedKph,1),q(r.trainSec)+' / '+q(r.longestFollowSec),[r.confirmed,r.rapid,r.notQuicklyReversed].join(' / '),q(r.wake.perCar['car-0'].wakeSec,1),q(r.wake.tripleLinkedCarSec,1)].join('|')+'|');}
print('');
print('none=무카드, one=플레이어만 L02, hunt=플레이어 L02(1랩)·R02(3랩)·R01(5랩), all=8대 모두 L02 1장, packhunt=같은 8대 각각 L02·R02·R01을 1·3·5랩에 장착(조건부 효과의 추가 기회 스트레스, 자연 분포 아님). 정상 카드 장착 함수·랩 시점·실제 효과를 쓰고, 임의 속도·위치·결과를 주입하지 않는다. hunt는 타 카드도 함께 있어 전체 효과를 단일 시너지 기여로 해석해서는 안 된다.');
print('');
print('## 지표 해석');
print('');
print('- 줄주행: 기존의 동일 틱 3대 연결 여부(경기 초). 최장 추종: 기존의 같은 앞차를 가까이 따라간 연속 시간. 시도/클리어는 7m 물리 간격의 AI 플래너 지표이며 공식 추월과 다르다. 비빠른=확정에서 같은 차량 쌍의 반대 방향 300틱 이내 재추월을 뺀 값. 동일 쌍 재등장은 전체 확정 건수−서로 다른 무순서 쌍의 수.');
print('- 바람=양의 항력 감소 요청이 있는 시간, 실제 양의 효과=추가 종방향 가속이 발생한 시간. 수치는 여러 차량 합계다. 제동 중 항력 완화로 제동력을 높이거나 깎지 않는다. 낮은 가속은 요청 스로틀 <0.5(제동과 중복 가능), 추월 계획은 실제 plan.mode=pass이다. 위 시간만으로 낮은 가속이 반드시 선행 감속 코드 탓이라고 결론 내릴 수 없다.');
print('- 대상 노출은 실제 양의 힘 AND 같은 유효한 선행차의 연속 틱이다. 그 차량을 노출 중 또는 종료 뒤 5초 안에 물리적으로 앞선 후 30틱 공식 확인된 경우를 최대 한 번 귀속한다(현재/마지막 동일 쌍 노출). 비율은 관측 연관이지 슬립스트림이 그 추월을 유발했다는 인과 추정이 아니다.');
print('- 3대 연결은 뒤차와 그 바로 앞의 효과 대상이 동시에 각자의 앞차에서 양의 힘을 얻은 차량·초다. 상대속도는 대상이 실제 잡히고 양의 효과가 적용된 틱의 물리 속력 차(뒤−앞). 추월 유지 시간은 두 차량의 공식 순서를 다시 뒤집은 기록까지이며 그렇지 않으면 먼저 완주한 차 시점으로 우측 검열. 전체 순위 유지 시간/최종 순위 유지 약속이 아니다.');
print('- 원자료는 SLIPSTREAM-RACES.jsonl(직접 실행) 및 AI-V2-A.jsonl, AI-V3-{A,A-controls,D,D-meridian,D-salt-aero,D-lumen-ridge}.jsonl(보관 OFF). 각 파일의 ticks·선택·정산·차량별 성능·사고·복구·표본 시간을 재확인할 수 있다. Node 벽시계에는 공용 실행환경의 다른 작업이 섞이므로 물리기기 FPS나 성능 합격으로 바꾸지 않았다.');
