// Pass complete JSONL from tire-style-v2.mjs on stdin; emits a Markdown report.
// Does not run simulations or claim that duplicate normal controls are new samples.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const raw=readFileSync(0,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
const byGroup=new Map(),names={attack:'공격',normal:'일반',manage:'관리'},pname={balanced:'A','wear-b':'B','wear-c':'C'},cn={soft:'S',medium:'M',hard:'H'};
for(const r of raw){
  const k=[r.course,r.seasonSeed,r.difficulty,r.augmentation,r.compound,r.profile].join('/');
  if(!byGroup.has(k))byGroup.set(k,new Map());
  const g=byGroup.get(k);assert.ok(!g.has(r.style),'duplicate '+k+'/'+r.style);g.set(r.style,r);
  assert.equal(r.points,39);assert.equal(r.finishers,8);assert.equal(r.remaining.length,10);
}
const G=[...byGroup.values()].sort((g,h)=>{const lookup=r=>[r.course,pname[r.profile],['soft','medium','hard'].indexOf(r.compound)].join('/');return lookup(g.values().next().value).localeCompare(lookup(h.values().next().value),'en');});
for(const g of G){assert.deepEqual([...g.keys()].sort(),['attack','manage','normal']);for(const x of g.values())assert.deepEqual(x.gridAndTires,g.get('normal').gridAndTires);}
const rows=G.flatMap(g=>['attack','normal','manage'].map(s=>g.get(s))),print=console.log,f=(n,k=2)=>n.toFixed(k);
const label=r=>[r.course,r.seasonSeed,r.augmentation==='none'?'무증강':r.difficulty+' 자연',pname[r.profile],cn[r.compound]].join(' · ');
print('# 타이어 v2: 실제 입력으로 비교한 주행 습관');
print('\n동일 시드·같은 8번 그리드와 7대 타이어 구성·기존 AI·동일 페이스 **1.00**. 사람이나 실기기 기록이 아니라 player car-0의 조향·스로틀·서비스 제동 프레임을 실제 공식 60 Hz 물리에 입력한 10랩 경기다. 타이어/차량 위치/순위/초기 손상을 주입하지 않았다. 강도의 영향과 교통·추월이 섞일 수 있으므로 시간 변화 전체를 마모만의 인과효과로 보지 않는다.');
print('\n## 입력 통제');
print('\n- 일반은 공식 AI를 그대로 통과시킨다. 공격/관리는 교통이 없는 정상 라인에서만 입력을 바꾼다. 정지·스핀·잔디·위험/경합·추월/복귀·주변 차 65m 전방~15m 후방·앞차 공간 60m 이하에서는 기본 입력이다. 7대 상대 AI와 난수는 수정하지 않는다.');
print('- 선회 조향 목표 거리(기본거리+현재속도×시간)는 일반 8m+0.35초, 공격 7.5m+0.31초, 관리 8.5m+0.42초다. 자유 주행에서 코너 목표 횡그립 비율은 0.85/0.89/0.79, 코너 제동 계획 비율은 0.94/0.97/0.72로 늦거나 이른 제동을 재현한다. 관리형은 제동 입력 0.75, 조향 변화 ±0.075/틱으로 제한하고 공격형은 제동 요구의 110%(최대 1)를 사용한다. 차체나 타이어 능력치를 바꾸지 않으며, 직선 목표 페이스는 같다.');
print('- 조향·제동 표는 GO 이후부터 플레이어 결승까지 최종 적용된 입력이다. 진입 속도 표본은 같은 중심선의 |곡률|이 0.008/m 이상이 되는 진입(0.004/m 이하로 돌아온 뒤 다시 채집)이다. 재진입·교통으로 표본 수가 달라질 수 있다. JSON의 styleTicks만 8대 전체 경기 종료까지 판단기가 활성화된 틱 수며 비율 계산에는 사용하지 않는다.');
print('- 총 소모 분해는 잔여 0%에서 클램프하기 **전** %p다(기본/횡/제동). 남은 %는 실제 물리에서 0–100으로 제한한 값이다. 최대 마모는 최초 정확한 0% 틱이 속한 주행 랩과 GO 이후 초다. 표의 0.00 표기만으로 최대 마모를 추정하지 않았다.');
print('\n**범위:** '+raw.length+'개 입력별 결과, '+G.length+'개 짝지은 조건. 이 중 일반 입력으로 전체 경기 매트릭스와 겹치는 조건은 독립 반복 표본이 아니다.');
print('\n|코스 · 시드 · 조건 · 프로필 · 타이어|입력|거리 m|기본 / 횡 / 제동 %p|3 / 5 / 7 / 9 / 10랩 잔여 %|최대 마모|1–3 / 4–7 / 8–10랩 평균 초|완주 초 (순위)|');
print('|---|---|---:|---|---|---|---|---:|');
for(const r of rows)print('|'+[label(r),names[r.style],f(r.drivenM,1),r.wearPp.map(n=>f(n,3)).join(' / '),[2,4,6,8,9].map(i=>f(r.remaining[i])).join(' / '),r.maxWear?r.maxWear.lap+'랩 '+f(r.maxWear.atSec,2)+'초':'미도달',r.lapGroups.map(t=>f(t,3)).join(' / '),f(r.elapsed,3)+' ('+r.rank+')'].join('|')+'|');
print('\n## 관리와 공격 간 교환: 관리 − 공격 (양의 시간은 관리가 늦음)');
print('\n|조건|초반 3랩 누계 차이 초|후반 3랩 누계 차이 초|완주 차이 초|마모 모델 소모 절약 %p (한도 전)|실제 최종 잔량 이득 %p|');print('|---|---:|---:|---:|---:|---:|');
for(const g of G){const a=g.get('attack'),m=g.get('manage');const sum=x=>x.reduce((s,v)=>s+v,0);print('|'+[label(m),f(sum(m.lapTimes.slice(0,3))-sum(a.lapTimes.slice(0,3)),3),f(sum(m.lapTimes.slice(7))-sum(a.lapTimes.slice(7)),3),f(m.elapsed-a.elapsed,3),f(sum(a.wearPp)-sum(m.wearPp),3),f(m.remaining[9]-a.remaining[9],3)].join('|')+'|');}
print('\n## 관찰한 선택 가치');
const deltas=G.map(g=>{const a=g.get('attack'),m=g.get('manage');const sum=x=>x.reduce((s,v)=>s+v,0);return {t:m.elapsed-a.elapsed,w:sum(a.wearPp)-sum(m.wearPp),late:sum(m.lapTimes.slice(7))-sum(a.lapTimes.slice(7)),final:m.remaining[9]-a.remaining[9]};});
const range=k=>[Math.min(...deltas.map(d=>d[k])),Math.max(...deltas.map(d=>d[k]))].map(v=>f(v,3)).join(' ~ ');
print('\n- 관리 − 공격 완주 시간 '+range('t')+'초; 관리가 전체 결승에서 빨랐던 조건 '+deltas.filter(d=>d.t<0).length+'/'+deltas.length+'개, 후반 **3랩 합계만** 빨랐던 조건 '+deltas.filter(d=>d.late<0).length+'/'+deltas.length+'개다. 전체 플레이어의 승률을 추정한 값은 아니다.');
print('- 공격 대비 관리 운전의 클램프 전 총 소모 절감 범위 '+range('w')+'%p, 결승에서 실제로 남은 잔량 차이 '+range('final')+'%p. 소모율과 페이스·교통·순위가 함께 움직이므로 후반 랩 차이가 전부 관리의 보상이라고 해석하지 않는다.');
const core=G.find(g=>g.get('normal').profile==='wear-b'&&g.get('normal').compound==='medium'&&g.get('normal').course==='harbor-ring');if(core){const a=core.get('attack'),m=core.get('manage');print('- 하버 B 미디엄의 실입력: 심한 제동(≥80%) '+a.controls.hardBrakeTicks+'→'+m.controls.hardBrakeTicks+'틱, 평균 진입 속도 '+f(a.controls.meanEntryKph)+'→'+f(m.controls.meanEntryKph)+'km/h, 1초당 조향 입력 총변화량 '+f(a.controls.steerMovementPerSec,3)+'→'+f(m.controls.steerMovementPerSec,3)+'. 남은 양은 '+f(a.remaining[9])+'→'+f(m.remaining[9])+'%, 완주는 '+f(a.elapsed,3)+'→'+f(m.elapsed,3)+'초였다.');}
print('- 제안(미적용): 관리가 의무가 되도록 모든 주행의 기본 마모를 올리지 말고, 먼저 실기기의 실제 브레이크/조향 입력과 후반 3랩을 수집한다. 후반 차이가 체감되지 않을 경우에만 하중에 의한 추가 마모 비중이 더 큰 별도 시험군을 운영한다. 이번 A/B/C에서는 하중 계수와 보간 곡선을 바꾸지 않았다.');
print('\n## 재현');
print('\n```sh\nfor c in soft medium hard; do for p in balanced wear-b wear-c; do node tools/tire-style-v2.mjs harbor-ring "$c" "$p" none 43921; done; done > /tmp/agp-style-v2.jsonl\nfor p in wear-b wear-c; do node tools/tire-style-v2.mjs lumen-city medium "$p" natural 104729 all hard; done >> /tmp/agp-style-v2.jsonl\nnode tools/tire-style-report-v2.mjs < /tmp/agp-style-v2.jsonl\n```');
print('\n<details><summary>실험 원자료 (JSONL: 입력, 10랩 기록·잔량, 사고·교통, 8대 장착)</summary>\n\n```jsonl');
for(const r of rows)print(JSON.stringify(r));print('```\n\n</details>');
