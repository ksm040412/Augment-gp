// Generate the human-readable measurements from the per-car raw data, no inference about new seeds.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHAMPIONSHIP_SCHEDULE as courses} from '../js/sim/championship.js';
const data=readFileSync(process.argv[2]??new URL('../docs/AG07-TIRE-RACES.jsonl',import.meta.url),'utf8').trim().split('\n').map(s=>JSON.parse(s));
const seen=new Set(),maps=new Map(),P='car-0';
for(const r of data){
 const key=[r.course,r.seasonSeed,r.augmentation,r.profile,r.compound,r.proxyPace??1].join(':');assert.ok(!seen.has(key),key);seen.add(key);
 assert.equal(r.points,39);assert.equal(r.laps,80);
 assert.equal(Object.keys(r.cars).length,8);
 for(const c of Object.values(r.cars)){assert.equal(c.lapTimes.length,10);assert.equal(c.remaining.length,r.compound==='off'?0:10);}
 if(r.augmentation==='natural')assert.equal(r.picks.length,4);
 if(r.compound!=='off'){
   const rivals=Object.entries(r.cars).filter(([id])=>id!==P).sort().map(([id,c])=>[id,c.compound]);
   const k=[r.course,r.seasonSeed].join(':');if(maps.has(k))assert.deepEqual(rivals,maps.get(k));else maps.set(k,rivals);
 }
}
const reps=['harbor-ring','aero-field','lumen-city'], modes=['off','soft','medium','hard'];
const all=data.filter(r=>(r.proxyPace??1)===1&&r.profile==='balanced');
const name={off:'OFF',soft:'S',medium:'M',hard:'H'},f=(x,n=3)=>Number(x).toFixed(n);
const print=console.log;
print('# AG07 타이어 1차: 실제 경기 측정표');
print('\n[전체 원자료 (JSONL)](AG07-TIRE-RACES.jsonl) · 생성: `node tools/tire-report.mjs`');
print('\n차량 제어는 사람 없이 공식 AI를 사용했다. 고정 60Hz, 8대×10랩, 3라운드 보통, 시즌 시드 86161, 경기 1, 출발 59. 플레이어 차량 car-0는 8번 그리드·페이스 1. 선택 정책은 실제 제시 카드 중 L03을 제외한 첫 카드, 리롤 0회. AI 7대는 원래 카드 선택·리롤·정비 정책을 유지했다. 무증강은 모든 차량 카드 없음. 모두 guard 파손·자동/긴급 복구·반응 출발, 기존 AI, 슬립스트림 OFF. 주행 도중 시간·좌표·성능·순위를 주입하지 않았다.');
print('\nON은 8대 모두 타이어가 있다. 같은 서킷의 S/M/H 비교에서 바뀌는 선택은 플레이어 1대뿐이며 나머지 7대 종류의 일치도 검사한다. OFF 대비는 전체 타이어 기능 차이이다. profile 비교는 **차량 전체**에 프로필이 적용되므로 단독 타이어 계수의 인과효과가 아니다. 각 시드의 교통·추월은 실제 결과다. 랩 평균은 공식 체크포인트 랩타임, 완주시간은 GO부터 공식 결승선까지로 같은 지표가 아니다.');
print('\n**실행 규모:** '+data.length+'경기 · '+data.length*8+'대 완주 · '+data.length*80+'차량랩 · 전 경기 39점. 한 차량·시드 표본으로 승률·절대 성능·모바일 FPS는 판정하지 않는다.');
for(const tier of ['none','natural']){
 print('\n## '+(tier==='none'?'무증강':'실제 증강')+' / balanced 프로필');
 print('\n각 셀은 **플레이어 완주 초 (최종 순위)**. 빈칸은 미실행, OFF는 타이어 시스템 미적용.\n');
 print('|코스|OFF|소프트|미디엄|하드|\n|---|---:|---:|---:|---:|');
 for(const course of courses){
   const rows=all.filter(r=>r.augmentation===tier&&r.course===course);
   print('|'+course+'|'+modes.map(m=>{const c=rows.find(r=>r.compound===m)?.cars[P];return c?f(c.elapsed)+' ('+c.rank+')':'—';}).join('|')+'|');
 }
 print('\n### 대표 코스 구간 및 교통\n');
 print('|코스|종류|1~3랩 평균|4~7랩 평균|8~10랩 평균|잔량 %(3/7/10랩)|줄주행 초|최장 추종 초|확정 추월 / 5초 반대 재추월|\n|---|---|---:|---:|---:|---:|---:|---:|---:|');
 for(const course of reps)for(const mode of modes){const r=all.find(r=>r.augmentation===tier&&r.course===course&&r.compound===mode);if(!r)continue;
   const c=r.cars[P],t=r.traffic;print('|'+[course,name[mode],...c.split.map(x=>f(x)),c.remaining.length?[2,6,9].map(i=>f(c.remaining[i],1)).join(' / '):'—',f(t.trainSec),f(t.longestFollowSec),t.confirmed+' / '+t.quickRecross].join('|')+'|');}
}
print('\n## 초안과 대안 (무증강, 동일 시드, 8대 공통 프로필)\n');
print('|코스|타이어|초안 완주 초|대안 완주 초|차이 (대안−초안)|8~10랩 평균 차이|\n|---|---|---:|---:|---:|---:|');
for(const course of reps)for(const mode of ['medium','hard']){
 const x=data.find(r=>r.augmentation==='none'&&r.profile==='draft'&&r.compound===mode&&r.course===course);
 const y=all.find(r=>r.augmentation==='none'&&r.compound===mode&&r.course===course);
 if(x&&y)print('|'+[course,name[mode],x.cars[P].elapsed,y.cars[P].elapsed,f(y.cars[P].elapsed-x.cars[P].elapsed),f(y.cars[P].split[2]-x.cars[P].split[2])].join('|')+'|');
}
print('\n## 안전과 경기 진행\n');
print('|실험·종류|경기|접촉|최대 충격량|스핀|정차|잔디 진입 (AI만)|위치 복구|파손|클린 / 긴급 정비|\n|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for(const aug of ['none','natural'])for(const mode of modes){const xs=all.filter(r=>r.augmentation===aug&&r.compound===mode);
 if(!xs.length)continue;const sum=k=>xs.reduce((s,r)=>s+r.traffic[k],0);
 print('|'+[aug+' '+name[mode],xs.length,sum('contacts'),Math.max(...xs.map(r=>r.traffic.maxContactImpulse)),sum('spins'),sum('stops'),sum('grassEntries')+' ('+sum('aiGrassEntries')+')',sum('recoveries'),sum('damageHits'),sum('cleanRepairs')+' / '+sum('emergencyRepairs')].join('|')+'|');}
print('\n줄주행/추종은 tools/traffic-measure.mjs와 같은 기준(60Hz, 차간 5m~min(40m, 1초 주행거리), 횡오차 <2.4m). 3대 사슬이 하나라도 있던 경기 시간만 세고, 정차는 5m/s 초과로 주행 후 1m/s 미만으로 전환된 사건이다. 5초 재추월은 같은 두 차의 반대 방향 공식 추월만 센다. 잔디 진입은 연속 구간 하나씩이며, 정비와 순간이동 위치 복구는 별도다.');
print('\n## 운전 방식과 마모\n');
print('|코스|AI 대행 목표 페이스|미디엄 실제 주행 m|가중 추가 하중거리 m|추가 하중/실거리|7랩 잔량 %|\n|---|---:|---:|---:|---:|---:|');
for(const r of data.filter(r=>r.course==='harbor-ring'&&r.augmentation==='none'&&r.compound==='medium'&&r.profile==='balanced').sort((a,b)=>(a.proxyPace??1)-(b.proxyPace??1))){
 const c=r.cars[P];print('|'+[r.course,r.proxyPace??1,f(c.distanceM,1),f(c.loadDistanceM,1),f(100*c.loadDistanceM/c.distanceM,2)+'%',f(c.remaining[6],2)].join('|')+'|');
}
print('\n페이스는 공식 AI의 목표 주행 속도 차이이며 사람의 운전 습관 표본이 아니다. 거리와 하중거리로 구분한다. 잔량 0% 이후에도 가중 거리 자체는 진단에 남으며 마모는 더 증가하지 않는다.');
