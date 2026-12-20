// Recalculate matched A–F and L02 comparisons without re-running races.
// Only observation, no simulator imports; unknown historical metrics stay absent.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const file=(name)=>readFileSync(new URL('../docs/'+name,import.meta.url),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const tracks=['glass30871','harbor43921','meridian59371'];
const arms={A:['legacy',0],B:['legacy',.15],C:['competition-v3-hold',0],D:['competition-v3-hold',.15],E:['competition-v4',.15],F:['competition-v4',0]};
const fixtures=['none','one','ai1','playerAi','ai2','hunt','all'];
const rows=new Map();
const key=(c,f,a)=>c+'/'+f+'/'+a;
const keep=(r,source)=>rows.set(key(r.caseId,r.fixture,r.arm),{...r,source});
for(const n of ['AI-V2-A','AI-V3-A','AI-V3-D','AI-V3-D-meridian'])
 for(const r of file(n+'.jsonl'))if(tracks.includes(r.caseId)&&r.cards==='on'){let arm=r.arm==='A'?'A':'C';keep({...r,arm,fixture:'natural',slipstream:0},n);}
const hist=file('SLIPSTREAM-RACES.jsonl');
for(const r of hist)keep(r,'SLIPSTREAM-RACES');
const latest=file('AI-V4-RACES.jsonl');
for(const r of latest){
 assert.ok(arms[r.arm]&&tracks.includes(r.caseId));
 const prev=rows.get(key(r.caseId,r.fixture,r.arm));
 if(prev)for(const k of ['policy','ticks','trainSec','longestFollowSec','confirmed','rapid','contacts','standings','playerPicks'])assert.deepEqual(r[k],prev[k],k);
 keep(r,'AI-V4-RACES');
}
assert.equal(new Set(latest.map(r=>key(r.caseId,r.fixture,r.arm))).size,latest.length,'duplicate new record');
for(const r of [...rows.values()]){
 if(!tracks.includes(r.caseId))continue;
 assert.equal(r.policy,arms[r.arm][0]);assert.equal(r.slipstream,arms[r.arm][1]);
 assert.equal(r.vehicleLaps,80);assert.equal(r.standings.length,8);assert.equal(r.points,39);
 assert.equal(r.aiReceipts,r.fixture==='natural'?28:0);assert.equal(r.playerPicks.length,r.fixture==='natural'?4:0);
 const ref=rows.get(key(r.caseId,r.fixture,'A'));if(!ref)continue;
 for(const k of ['course','seasonSeed','launchSeed','raceSeed','round','playerProxy','difficulty','grid','cards'])assert.deepEqual(ref[k],r[k],k);
 if(r.fixture!=='natural'){const ids=x=>x.grants.map(g=>[g.car,g.id,g.lap].join('/')).sort();assert.deepEqual(ids(ref),ids(r));}
}
const get=(c,f,a)=>rows.get(key(c,f,a));
const n=(x,p=2)=>x==null?'—':Number(x).toFixed(p);
const sum=(ls,k)=>ls.reduce((s,x)=>s+x[k],0),avg=(ls,k)=>sum(ls,k)/ls.length;
const pretty=['무카드','플레이어','AI car-3','플레이어+car-3','AI car-3+car-6','플레이어 L02+R02+R01','8대 전원'];
const line=(...args)=>console.log('|'+args.join('|')+'|');
const print=s=>console.log(s);
print('# AI v4 주행 비교 · 선별 결과');
print('');
print('A 공식 AI/OFF, B 공식/S2, C v3-D/OFF, D v3-D/S2, E v4/S2, F v4/OFF. S2는 #130 항력 완화 시험 설정(15%). 고정 경기 시드 1, 3라운드, 출발 시드 59, 플레이어는 공식 AI pace=1 대행, 같은 차량 ID·그리드·난이도·자연 카드 선택 정책, 고정 60Hz, guard 및 긴급/기본 복구. 자연 경기에서는 매 경기 플레이어 4회와 AI 28회의 실제 장착을 확인했다. 순위 차이 때문에 이후 카드가 달라질 수 있다. 지정 장착 실험은 별도 표에 둔다.');
print('');
print('## 실제 10랩 자연 경기');
print('');
line('코스/시드','군','줄주행/최장 추종 s','시도/클리어','공식/빠른/비빠른','동일 쌍 재등장','순서 유지 평균 s¹','AI 평균/베스트 비행랩 s','접촉/최대 충격','스핀/정차/파손','Node 틱 p50/p95 ms²','원자료');
line('---','---','---:','---:','---:','---:','---:','---:','---:','---:','---:','---');
const natural=[];
for(const c of tracks)for(const a of Object.keys(arms)){
 const r=get(c,'natural',a);assert.ok(r,c+'/'+a);natural.push(r);
 line(c,a,n(r.trainSec,3)+' / '+n(r.longestFollowSec,3),r.attempts+' / '+r.cleared,[r.confirmed,r.rapid,r.notQuicklyReversed].join(' / '),r.repeatedPairPasses,n(r.officialLeadHold?.meanSec),n(r.meanRivalFlyingLap,3)+' / '+n(r.bestRivalLap,3),r.contacts+' / '+n(r.peakContactImpulse,3),[r.spins,r.stops,r.damageEvents].join(' / '),n(r.nodeStepMsP50,3)+' / '+n(r.nodeStepMsP95,3),r.source);
}
print('');
print('¹ 공식 추월 후 두 차의 순서가 다시 뒤집어지거나 먼저 완주한 시점까지의 시간(우측 검열 포함). 선두 유지 시간 또는 전체 순위 유지 시간이 아니다. 기존 원자료에 없는 값은 —. 시도/클리어는 플래너가 pass에 진입/7m 앞선 경우이며, 공식 추월은 경기 판정에서 별도로 얻었다. 빠른=같은 두 차량 반대 방향 300틱 이내. 효과 구간 수를 추월 기회 수로 세지 않는다.');
print('');
print('² Node 물리 16틱마다 한 틱의 벽시계 표본. 후방 카메라나 그래픽 렌더링을 포함하지 않으며 CPU 공유/병렬 부하가 서로 다르다. 과거와 현재의 p95 차이를 AI 알고리즘 CPU 비용 또는 iOS FPS 차이로 단정하지 않는다.');
print('');
print('## 1차 관문: 3개 조건의 동등 가중 평균');
print('');
const totals={};
line('군','줄주행 평균 s (A 대비)','최장 추종 평균 s (A 대비)','공식/빠른/비빠른 합','AI 평균 비행랩 s','접촉/중대/스핀/정차/파손 합');
line('---','---:','---:','---:','---:','---:');
for(const a of Object.keys(arms)){const rs=natural.filter(r=>r.arm===a),t=totals[a]={train:avg(rs,'trainSec'),follow:avg(rs,'longestFollowSec')},d=x=>n((t[x]/totals.A[x]-1)*100,1)+'%';
 line(a,n(t.train)+' ('+d('train')+')',n(t.follow)+' ('+d('follow')+')',['confirmed','rapid','notQuicklyReversed'].map(k=>sum(rs,k)).join(' / '),n(avg(rs,'meanRivalFlyingLap'),3),['contacts','severeContacts','spins','stops','damageEvents'].map(k=>sum(rs,k)).join(' / '));}
print('');
for(const a of ['B','D','E','F']){
 const ds=tracks.map(c=>{const b=get(c,'natural','A'),x=get(c,'natural',a);return {c,train:x.trainSec-b.trainSec,follow:x.longestFollowSec-b.longestFollowSec,stable:x.notQuicklyReversed-b.notQuicklyReversed};});
 const worst=(k)=>ds.toSorted((x,y)=>k==='stable'?x[k]-y[k]:y[k]-x[k])[0];
 print('- '+a+' 대 A, 최악 코스: 줄주행 '+worst('train').c+' '+n(worst('train').train)+'초, 최장 추종 '+worst('follow').c+' '+n(worst('follow').follow)+'초, 비빠른 추월 '+worst('stable').c+' '+worst('stable').stable+'회(모두 후보−A).');
}
print('');
print('절대 초 평균의 비율은 오래 걸린 글라스에 민감하다. 세 코스별 A 대비 변화율을 같은 비중으로 다시 평균한 값은 E 줄주행 '+n(tracks.reduce((z,c)=>z+100*(get(c,'natural','E').trainSec/get(c,'natural','A').trainSec-1),0)/3,1)+'%, 최장 추종 '+n(tracks.reduce((z,c)=>z+100*(get(c,'natural','E').longestFollowSec/get(c,'natural','A').longestFollowSec-1),0)/3,1)+'%다. 각 코스 한 시드이므로 신뢰구간이나 일반화 근거가 아니다.');
print('');
print('## 기류를 실제 추월에 썼는가');
print('');
line('코스','군','양의 추가 가속 차량·s','pass와 양의 추가 가속의 교집합 차량·s','연관된 공식 추월/분절된 효과 구간','선제 1대 추월 채택 틱³','최장 추종 쌍');
line('---','---','---:','---:','---:','---:','---');
for(const c of tracks)for(const a of ['B','D','E','F']){
 const r=get(c,'natural',a),w=r.wake;
 line(c,a,n(w?.appliedCarSec,2),n(r.actualWakePassCarSec,2),w?.positiveEpisodes?w.linkedPassEpisodes+' / '+w.positiveEpisodes:'—',r.predictiveCounterVersion===1&&'EF'.includes(a)?r.predictiveSingle:'—',r.longestPair?r.longestPair.car+' → '+r.longestPair.front:'—');
}
print('');
print('³ 실제 드라이버가 채택한 predictive-single 플래그가 관측된 틱이다. 기록하지 않은 플래그를 0으로 표시하지 않았다. 효과 분절은 물리 추가 가속이 양수인 동일 대상 연속 틱이며 각각 독립 추월 기회가 아니다. 연관된 추월은 같은 선행차에 대해 효과 중·종료 후 5초 이내 물리 순서가 바뀌고 공식 확정된 경우다. 실제 추월 원인이 슬립스트림이었다는 인과 증거가 아니다.');
print('');
print('## 하버 43921 L02 보유 대수: 슬립스트림 OFF → ON');
print('');
print('번호는 그리드가 아닌 차량 고유 ID. 지정 장착은 나머지 카드를 받지 않고 유효한 랩에 실제 장착 함수를 사용한다. 비교 시 한 차량의 효과·코드·그리드·시드를 변경하지 않았다. 사냥의시간은 1/3/5랩 L02/R02/R01 장착이며 L02 단독 효과와 합산하지 않는다. 전원 보유는 스트레스 조건이지 자연 분포가 아니다.');
print('');
line('보유','OFF→ON','줄주행 s','최장 추종 s','공식/빠른/비빠른','순서 유지 평균 s','접촉/반복/최대 충격','스핀/파손','보유차 완주 시간 변화 s⁴');
line('---','---','---:','---:','---:','---:','---:','---:','---');
for(const [i,f] of fixtures.entries())for(const [off,on] of [['A','B'],['F','E']]){
 const b=get('harbor43921',f,off),x=get('harbor43921',f,on);
 if(off==='A')assert.ok(b&&x,'missing required L02 pair '+f);
 else assert.equal(Boolean(b),Boolean(x),'unpaired v4 L02 '+f);
 if(!b)continue;
 const ids=b.grants.filter(g=>g.id==='L02').map(g=>g.car).sort();
 const delta=ids.map(id=>{const base=b.standings.find(s=>s.id===id),r=x.standings.find(s=>s.id===id);return id.replace('car-','')+':'+n(r.elapsed-base.elapsed,3);}).join(' ');
 const fx=(r)=>[r.confirmed,r.rapid,r.notQuicklyReversed].join('/');
 const contact=r=>[r.contacts,r.contactRepeat,n(r.peakContactImpulse,2)].join('/');
 const attr=k=>n(b[k])+'→'+n(x[k]);
 line(pretty[i],off+'→'+on,attr('trainSec'),attr('longestFollowSec'),fx(b)+'→'+fx(x),n(b.officialLeadHold?.meanSec)+'→'+n(x.officialLeadHold?.meanSec),contact(b)+'→'+contact(x),[b.spins,b.damageEvents].join('/')+'→'+[x.spins,x.damageEvents].join('/'),delta||'—');
}
print('');
print('⁴ 부호는 ON−OFF(초), 음수면 빠름. 평균 랩(첫 랩 포함), 비행랩, 실제 최고 속력, 시도·클리어·확정추월·검열된 순서 유지, 접촉 세기, 스핀과 파손을 신규 원자료의 carMetrics, wake.perCar, standings에서 차량별로 분리했다. 역사 자료에 없는 차량별 지표는 재구성하지 않는다.');
print('');
print('## 결론 및 정지 기준');
print('');
const ba=totals.A;
const stable=a=>natural.filter(r=>r.arm===a).reduce((z,r)=>z+r.notQuicklyReversed,0);
const trialGate=a=>totals[a].train<=ba.train*.85&&totals[a].follow<=ba.follow*.80&&stable(a)>=stable('A');
if(['B','E','F'].some(trialGate))print('대표 조건의 수치상 관문을 넘긴 후보가 있다. 최악 코스와 안전·유지 시간까지 별도 검수하기 전 채택하지 않는다.');
else print('대표 3경기에서 B·E·F 모두 줄주행 −15%, 최장 추종 −20%, 비빠른 추월 유지의 세 요청 지표를 동시에 충족하지 못했다. 추천 ① 기존 AI + 슬립스트림 OFF. v4와 슬립스트림은 단일 경기 비교용으로만 남기고 지역별 예외, 수치 보정, v5, 전체 코스 확대를 진행하지 않는다.');
print('글라스에서 C/F와 D/E는 8대 공식 순위·시간, 줄주행, 최장 추종, 시도/클리어, 공식·빠른 추월이 한 쌍씩 같았다. 즉 이 구간의 안전한 추월 기회를 만들어 내지 못했다. 하버의 E는 A보다 줄주행과 최장 추종이 짧았지만 비빠른 추월 수가 감소했다. 지정 보유 비교는 L02 단일 카드 수치나 슬립스트림 중첩 수치 조정의 승인 근거가 아니다.');
print('');
print('## 재현 및 한계');
print('');
print('- 신규 경기 '+latest.length+'회 / '+latest.length*80+' 차량 랩 / 각 39점. 기존 원자료와 독립 보고를 합산해 직접 돌린 횟수로 적지 않았다. 다중 시드·모든 코스·사람 운전 및 물리 기기 FPS 검사는 이 표의 범위가 아니다.');
print('- JSONL 원자료: AI-V4-RACES.jsonl. #130에 기록된 SLIPSTREAM-RACES.jsonl 및 AI-V2-A, AI-V3-A, AI-V3-D, AI-V3-D-meridian의 동일 조건은 다시 돌리지 않고 출처를 위에 표기했다.');
print('- 재현: node tools/slipstream-traffic.mjs E glass30871 natural .15, node tools/slipstream-traffic.mjs B harbor43921 ai1,playerAi,ai2 .15. 표 재계산: node tools/report-ai-v4-traffic.mjs.');
