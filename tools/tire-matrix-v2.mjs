// Offline exact-pair screen; no runtime, score or save writes. Stdout is JSONL.
// node tools/tire-matrix-v2.mjs screen [index/count]
// node tools/tire-matrix-v2.mjs extend wear-b|wear-c [index/count]
// Merge sorted shards with the verified e987146 A data once; see accompanying report.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {matchedTireRace} from './tire-race-bench.mjs';
import {courseTrack} from './find-synergy-seeds.mjs';
import {tireSpec} from '../js/sim/tires.js';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';
const A='balanced',B='wear-b',C='wear-c';
const comps=['soft','medium','hard'],augs=['none','natural'];
const reps=['harbor-ring','aero-field','lumen-city','meridian-gp','glass-gate'];
const command=process.argv[2]??'screen';
const extended=command==='extend'||command==='extend-on';
const finalist=extended?process.argv[3]:null;
if(extended) assert.ok([B,C].includes(finalist),'choose finalist from screen before expanding');
const shard=command==='report'?'0/1':process.argv[extended?4:3]??'0/1';
assert.match(shard,/^\d+\/[1-9]\d*$/);const [index,count]=shard.split('/').map(Number);assert.ok(index<count);
const old=readFileSync(new URL('../docs/AG07-TIRE-RACES.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse)
  .filter(r=>r.profile===A&&(r.proxyPace??1)===1);
assert.equal(old.length,80); // official e987146 captured A + OFF, no duplicate of same seed.
const jobs=[];
function add(course,profile,compound,augmentation,seasonSeed=86161,difficulty='normal',tireScope='all'){
  jobs.push({course,profile,compound,augmentation,seasonSeed,difficulty,tireScope});
}
if(command==='report'){
  const file=process.argv[4]??new URL('../docs/AG07-TIRE-V2-RACES.jsonl.gz',import.meta.url);
  const bytes=readFileSync(file);
  const raw=(bytes[0]===31&&bytes[1]===139?gunzipSync(bytes):bytes).toString().trim().split('\n').map(JSON.parse);
  report(old,raw,process.argv[3]);process.exit(0);
}
if(command==='screen'){
  for(const course of reps) for(const profile of [B,C]) for(const augmentation of augs) for(const compound of comps) add(course,profile,compound,augmentation);
  // Four independent Harbor/43921 observations (A and OFF) are rerun, not double-counted.
  for(const profile of [A,B,C])for(const compound of comps)add('harbor-ring',profile,compound,'natural',43921);
  add('harbor-ring',A,'off','natural',43921);
}else if(extended||command==='heldout-controls'){
  if(extended)for(const course of CHAMPIONSHIP_SCHEDULE.filter(c=>!reps.includes(c)))
    for(const augmentation of augs)for(const compound of comps)add(course,finalist,compound,augmentation);
  // Predeclared holdouts: only inspected AFTER a finalist is selected. No retuning.
  for(const [course,seed,diff] of [['glass-gate',67253,'easy'],['meridian-gp',104729,'hard']])
    for(const augmentation of augs){
      // A/OFF can be precomputed blind, independently of which candidate survives.
      const ps=command==='heldout-controls'?[A]:command==='extend-on'?[finalist]:[A,finalist];
      for(const profile of ps)for(const compound of comps)add(course,profile,compound,augmentation,seed,diff);
      if(command!=='extend-on')add(course,A,'off',augmentation,seed,diff);}
}else if(command==='diagnose'){
  for(const tireScope of ['player-only','rivals-only']) add('meridian-gp',A,'hard','natural',86161,'normal',tireScope);
}else if(command==='verify'){
  add('harbor-ring',A,'medium','none');add('meridian-gp',A,'hard','natural');
  add('harbor-ring',A,'off','natural');
}else throw Error('screen, extend <profile>, diagnose or verify');
const key=r=>[r.course,r.seasonSeed,r.difficulty,r.augmentation,r.profile,r.compound,r.tireScope??'all'].join('/');
for(let i=index;i<jobs.length;i+=count){
 const result=await matchedTireRace(jobs[i]);assert.equal(result.points,39);assert.equal(result.laps,80);
 if(command==='verify')assert.deepEqual(result,old.find(r=>key(r)===key(result)),'A source equivalence '+key(result));
 console.log(JSON.stringify(result));
}

function report(old,raw,finalist){
 assert.ok([B,C].includes(finalist));
 const id=r=>[r.course,r.seasonSeed,r.difficulty,r.augmentation,r.profile,r.compound,r.tireScope??'all'].join('/');
 assert.equal(new Set([...old,...raw].map(id)).size,old.length+raw.length,'no duplicate races');
 const rs=[...old,...raw].sort((a,b)=>id(a)<id(b)?-1:id(a)>id(b)?1:0),all=rs.filter(r=>!r.tireScope),base=all.filter(r=>r.seasonSeed===86161&&r.difficulty==='normal');
 const rkey=r=>[r.course,r.seasonSeed,r.difficulty,r.augmentation].join('/');
 const ai=new Map(),grid=new Map();for(const r of rs){
  assert.equal(r.finishers,8);assert.equal(r.laps,80);assert.equal(r.points,39);
  assert.equal(Object.keys(r.cars).length,8);assert.ok(Object.values(r.cars).every(c=>c.lapTimes.length===10));if(r.augmentation==='natural')assert.equal(r.picks.length,4);
  if(r.tireScope)continue;const sig=JSON.stringify([...r.grid]);if(grid.has(rkey(r)))assert.equal(grid.get(rkey(r)),sig);else grid.set(rkey(r),sig);
  if(r.compound==='off')continue;
  const as=Object.entries(r.cars).filter(([key])=>key!=='car-0').sort().map(([id,c])=>[id,c.compound]);
  if(ai.has(rkey(r)))assert.deepEqual(as,ai.get(rkey(r)));else ai.set(rkey(r),as);
 }
 const P=r=>r.cars['car-0'],f=(n,d=3)=>Number(n).toFixed(d),sum=xs=>xs.reduce((s,x)=>s+x,0),avg=xs=>sum(xs)/xs.length;
 const md=xs=>{const a=xs.slice().sort((a,b)=>a-b),m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2;};
 const out=console.log, code={[A]:'A',[B]:'B',[C]:'C'},short={off:'OFF',soft:'S',medium:'M',hard:'H'};
 const compLabel=r=>r.compound==='off'?'OFF':code[r.profile]+'·'+short[r.compound];
 const grouped=(rows,p,c,a)=>rows.filter(r=>r.profile===p&&r.compound===c&&r.augmentation===a);
 const assertion=base.filter(r=>r.profile===finalist);assert.equal(assertion.length,60);
 out('# AG07 타이어 2차 검증 · 8대 × 10랩 실제 경기');
 out('\n[새 경기 원자료](AG07-TIRE-V2-RACES.jsonl.gz) · [재사용 A·OFF 원자료](AG07-TIRE-RACES.jsonl) · [실행기](../tools/tire-matrix-v2.mjs). 완주 초, 낮을수록 유리. 공식 고정 60Hz, 실제 AI 대행 car-0(8번 그리드, 목표 페이스 1), 실제 차량·접촉·파손·복구·추월 판정. 사람의 기록이나 Safari FPS가 아니다.');
 out('\n**표본:** 1차 80경기(A/공식 OFF)를 1번만 집계. 새 '+raw.length+'경기(모두 8대×10랩·39점, 진단 2경기 포함). 직접 재실행한 43921 원자료는 외부 전달 수치와 중복 계수하지 않았다. 재현 확인용 A/OFF 3경기는 원본과 전 차량·랩·카드·교통 측정값이 일치: 집계에서 제외. 3라운드, 경기 시드 1, 출발 59. 매 짝 동일 그리드·기본 성능·AI타이어·증강 정책, 고정 난이도. ON은 8대 전체에 적용. 같은 종류(하드 포함)라도 다른 차들의 마모와 교통이 달라질 수 있다. 미디엄/소프트 차이는 기본 마모율만; 공식 OFF와 기존 초안에는 변화 없음.');
 out('\n**순서:** 86161 보통의 하버·에어로·루멘·메리디언·글라스에서 A/B/C 무증강과 실제 증강 분리. 하버 43921 보통 실제 증강 별도. 미사용 67253(글라스 쉬움)·104729(메리디언 어려움) 및 나머지 5개 코스는 선별 후 검증. 후보는 임계값 검증·시드 독립 검사 전 공식값이 아님.');
 out('\n**선별 근거와 상충 지표:** 5코스의 미디엄은 A에서 모두 최대 마모였고, B에서는 7.33–11.89%, C에서는 2.01–6.74%가 남았다. 이 단계에서 B를 추가 검증 대상으로 정했다. 실제 증강 15짝에서 B의 완주 중앙 차이는 +0.440초, C는 +0.012초로 평균 속도 기준의 일방적 B 승리는 아니다. B에서 평균 줄주행이 29.77초 늘어난 점 역시 공식 기본값을 보류할 근거다. 미사용 시드 결과를 본 후 재선정하거나 계수를 재조정하지 않았다.');
 const lengths=Object.fromEntries(CHAMPIONSHIP_SCHEDULE.map(c=>[c,courseTrack(c).length]));
 // Old archives round distance/load to 1 mm. Prove final saturation using the
 // smallest/largest permitted distances instead of calling a rounded 0.000 exact zero.
 function maxed(r){
  const c=P(r),l=lengths[r.course],rate=tireSpec(c.compound,r.profile).wearPerLap;
  const min=(c.distanceM+c.loadDistanceM-.001001)*rate/l,max=(c.distanceM+c.loadDistanceM+.001001)*rate/l;
  assert.ok(min>=100||max<100,'indeterminate saturation: inspect full precision '+id(r));
  return min>=100;
 }
 const scr=base.filter(r=>reps.includes(r.course));
 for(const aug of augs){
  out('\n## 대표 5개 코스, '+(aug==='none'?'무증강':'실제 증강')+' / 86161·보통');
  out('\n|프로필·종류|경기|완주 평균 / 중앙 (초)|평균 결승 순위 / 8위 대비 상승|1–3 / 4–7 / 8–10랩 평균 (초)|결승 잔량 최소 / 평균 / 최대 (%)|최대 마모|\n|---|---:|---:|---:|---:|---:|---:|');
  for(const p of [A,B,C])for(const c of (p===A?['off',...comps]:comps)){
   const xs=grouped(scr,p,c,aug);assert.equal(xs.length,5);
   const z=xs.map(P),elapsed=z.map(x=>x.elapsed),rank=avg(z.map(x=>x.rank)),left=z.map(x=>x.remaining.at(-1));
   out('|'+[compLabel(xs[0]),xs.length,f(avg(elapsed))+' / '+f(md(elapsed)),f(rank,1)+' / '+f(8-rank,1),[0,1,2].map(i=>f(avg(z.map(x=>x.split[i])))).join(' / '),c==='off'?'—':[Math.min(...left),avg(left),Math.max(...left)].map(v=>f(v,1)).join(' / '),c==='off'?'—':xs.filter(maxed).length+'/'+xs.length].join('|')+'|');
  }
  out('\n|프로필·종류|줄주행/최장 추종 평균 (초)|확정 추월 / 5초 재추월|접촉 / 최대 충격|스핀/정차/잔디(7 AI)/위치 복구|파손 / 자동·긴급 정비|\n|---|---:|---:|---:|---:|---:|');
  for(const p of [A,B,C])for(const c of (p===A?['off',...comps]:comps)){
   const xs=grouped(scr,p,c,aug);const t=xs.map(r=>r.traffic),tot=k=>sum(t.map(y=>y[k]));
   out('|'+[compLabel(xs[0]),f(tot('trainSec')/5)+' / '+f(tot('longestFollowSec')/5),tot('confirmed')+' / '+tot('quickRecross'),tot('contacts')+' / '+f(Math.max(...t.map(y=>y.maxContactImpulse))),tot('spins')+'/'+tot('stops')+'/'+tot('grassEntries')+'('+tot('aiGrassEntries')+')/'+tot('recoveries'),tot('damageHits')+' / '+tot('cleanRepairs')+'·'+tot('emergencyRepairs')].join('|')+'|');
  }
 }
 out('\n## 5코스 동일 경기 짝 비교: 프로필 선택 근거');
 out('\n동일 서킷·증강·선택 타이어의 A 대비 차이(초). 절대 기록 평균 대신 짝 차이의 중앙값과 최악 조건도 병기한다. 부호 −는 단축, +는 증가다. 시드별 결과는 독립 승률이 아니다.');
 out('\n|증강|비교|경기|완주 평균/중앙 차이|가장 큰 지연(코스·종류)|줄주행/최장 추종 평균 차이|미디엄 결승 잔량 범위|\n|---|---|---:|---:|---:|---:|---:|');
 for(const aug of augs)for(const p of [B,C]){
  const xs=scr.filter(r=>r.profile===p&&r.augmentation===aug),xs0=xs.map(r=>scr.find(a=>a.profile===A&&a.course===r.course&&a.augmentation===r.augmentation&&a.compound===r.compound));
  assert.ok(xs.length===15&&xs0.every(Boolean));const d=xs.map((r,i)=>P(r).elapsed-P(xs0[i]).elapsed),w=d.indexOf(Math.max(...d)),m=xs.filter(r=>r.compound==='medium').map(r=>P(r).remaining.at(-1));
  out('|'+[aug,code[p]+'−A',xs.length,f(avg(d))+' / '+f(md(d)),f(d[w])+' ('+xs[w].course+'·'+short[xs[w].compound]+')',['trainSec','longestFollowSec'].map(k=>f(avg(xs.map((r,i)=>r.traffic[k]-xs0[i].traffic[k])))).join(' / '),f(Math.min(...m),2)+'–'+f(Math.max(...m),2)+'%'].join('|')+'|');
 }
 out('\n## 10코스 직접 비교 (86161·보통)\n\n가장 빠른 **ON 타이어**는 해당 시드의 S/M/H 중 최단 완주 기록이다. 이긴 코스 개수는 승률이 아니다. 전 차량 OFF와의 차이에는 상대 타이어·교통까지 포함된다. 원자료에는 매 경기 모든 차량의 랩타임, 순위, 마모, 정비, 증강 기록이 있다.');
 for(const aug of augs){
  out('\n### '+(aug==='none'?'무증강':'실제 증강'));out('\n|코스|OFF 초|A 최단|'+code[finalist]+' S / M / H (초)|'+code[finalist]+' 최단 (최종 순위)|최단−OFF (초)|\n|---|---:|---:|---:|---:|---:|');
  for(const course of CHAMPIONSHIP_SCHEDULE){
   const xs=base.filter(r=>r.course===course&&r.augmentation===aug),off=xs.find(r=>r.compound==='off'),win=p=>xs.filter(r=>r.profile===p&&r.compound!=='off').sort((x,y)=>P(x).elapsed-P(y).elapsed)[0],a=win(A),v=win(finalist),names=(p,w)=>xs.filter(r=>r.profile===p&&r.compound!=='off'&&P(r).elapsed===P(w).elapsed).map(r=>short[r.compound]).join('=');
   out('|'+[course,f(P(off).elapsed),names(A,a)+' '+f(P(a).elapsed),comps.map(c=>f(P(xs.find(r=>r.profile===finalist&&r.compound===c)).elapsed)).join(' / '),names(finalist,v)+' ('+P(v).rank+')',f(P(v).elapsed-P(off).elapsed)].join('|')+'|');
  }
 }
 out('\n### 코스별 최단 선택 횟수');
 out('\n|조건|증강|소프트 / 미디엄 / 하드 최단 코스 수|동률(중복 포함)|가장 느린 ON 최단−OFF 사례|\n|---|---|---:|---:|---:|');
 for(const p of [A,finalist])for(const aug of augs){
  const counts={soft:0,medium:0,hard:0};let tied=0,worst=null;
  for(const course of CHAMPIONSHIP_SCHEDULE){
   const z=base.filter(r=>r.course===course&&r.augmentation===aug),off=z.find(r=>r.compound==='off'),x=z.filter(r=>r.profile===p&&r.compound!=='off'),best=Math.min(...x.map(r=>P(r).elapsed)),wins=x.filter(r=>P(r).elapsed===best);
   if(wins.length>1)tied++;for(const r of wins)counts[r.compound]++;const diff=best-P(off).elapsed;
   if(!worst||diff>worst.diff)worst={course,diff};
  }
  out('|'+[code[p],aug,comps.map(c=>counts[c]).join(' / '),tied,worst.course+' '+f(worst.diff)+'초'].join('|')+'|');
 }
 out('\n## 독립 및 미사용 시드\n\n|코스·시드/난이도|증강|프로필|OFF·S·M·H 초|S/M/H 결승 잔량 %|\n|---|---|---|---:|---:|');
 for(const [course,seed,diff] of [['harbor-ring',43921,'normal'],['glass-gate',67253,'easy'],['meridian-gp',104729,'hard']]){
  for(const aug of (seed===43921?['natural']:augs))for(const p of (seed===43921?[A,B,C]:[A,finalist])){
   const xs=all.filter(r=>r.course===course&&r.seasonSeed===seed&&r.augmentation===aug),r=c=>xs.find(y=>y.profile===(c==='off'?A:p)&&y.compound===c);
   out('|'+[course+' '+seed+' / '+diff,aug,code[p],['off',...comps].map(c=>f(P(r(c)).elapsed)).join(' / '),comps.map(c=>f(P(r(c)).remaining.at(-1),1)).join(' / ')].join('|')+'|');
  }
 }
 out('\n## 전 10코스: 동일 86161 보통, 프로필별 전략 및 교통 통합');
 out('\n|증강|조건|표본|완주 평균 / 중앙 초|초/중/후반 랩 초|최종 평균 순위|확정/5초 재추월 합|줄주행/최장 추종 평균 초|접촉/스핀/정차/잔디/복구/파손/자동·긴급 정비 합|결승 잔량 최소/평균/최대 %; 실제 최대마모 수|\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|');
 for(const aug of augs)for(const p of [A,finalist])for(const c of (p===A?['off',...comps]:comps)){
  const xs=grouped(base,p,c,aug),z=xs.map(P),tf=k=>sum(xs.map(r=>r.traffic[k])),times=z.map(x=>x.elapsed),left=z.map(x=>x.remaining.at(-1));assert.equal(xs.length,10);
  out('|'+[aug,compLabel(xs[0]),10,f(avg(times))+' / '+f(md(times)),[0,1,2].map(i=>f(avg(z.map(x=>x.split[i])))).join(' / '),f(avg(z.map(x=>x.rank)),1),tf('confirmed')+'/'+tf('quickRecross'),f(tf('trainSec')/10)+' / '+f(tf('longestFollowSec')/10),['contacts','spins','stops','grassEntries','recoveries','damageHits','cleanRepairs','emergencyRepairs'].map(tf).join('/'),c==='off'?'—':[Math.min(...left),avg(left),Math.max(...left)].map(v=>f(v,2)).join('/')+'; '+xs.filter(maxed).length+'/10'].join('|')+'|');
 }
 out('\n마모 100% 도달 횟수는 0% 반올림이 아니다. 측정 거리 및 하중 거리가 각각 1mm로 반올림된 오차를 반영해, 거리의 하한으로도 마모식이 100%를 넘는 경우만 최대 마모로 판정했다. 구간 평균은 코스당 동일 가중치이고 선두·교통·드라이버별 접촉까지 동일하다는 뜻은 아니다.\n');
 const mx=rs.filter(r=>r.course==='meridian-gp'&&r.augmentation==='natural'&&r.seasonSeed===86161&&r.profile===A);
 const none=mx.find(r=>r.compound==='off'),both=mx.find(r=>r.compound==='hard'&&!r.tireScope),ego=mx.find(r=>r.tireScope==='player-only'),others=mx.find(r=>r.tireScope==='rivals-only');
 out('\n## 메리디언 +13.219초 원인 분리 · 86161, 보통, 실제 증강');
 out('\n2×2: car-0 하드만, 상대 7대만 A 타이어로 달리는 **오프라인 진단**을 추가했다. 시작 전 타이어 상태에서 제외하므로 제외 차량은 원래 OFF 운전자 예측·물리 계산을 탄다. 이 조합은 실제 경기나 URL에 노출되지 않는다. 모두 같은 시드·카드 선택 규칙·8번 그리드다. 다른 차량의 카드/교통은 고정 주입하지 않는다.');
 out('\n|범위|완주 / OFF 대비 초|순위|초/중/후반 랩 초|앞차 최장추종 / 줄주행 (전체 차량, 초)|카드열이 OFF와 같은 차량|접촉/잔디/스핀/파손/정비|\n|---|---:|---:|---:|---:|---:|---:|');
 for(const [n,r] of [['전원 OFF',none],['플레이어만 하드',ego],['상대 7대만 A',others],['전원 A·플레이어 하드',both]]){
  const decks=Object.keys(r.cars).filter(k=>JSON.stringify(r.cars[k].deck)===JSON.stringify(none.cars[k].deck)).length,t=r.traffic;
  out('|'+[n,f(P(r).elapsed)+' / '+f(P(r).elapsed-P(none).elapsed),P(r).rank,P(r).split.map(x=>f(x)).join(' / '),f(t.longestFollowSec)+' / '+f(t.trainSec),decks+'/8',[t.contacts,t.grassEntries,t.spins,t.damageHits,t.cleanRepairs+t.emergencyRepairs].join('/')].join('|')+'|');
 }
 out('\n플레이어 카드 OFF/전원 A: '+P(none).deck.join('·')+' / '+P(both).deck.join('·')+'. 범위별 독립 효과 합에서 벗어나는 상호작용(전원−플레이어만−상대만+OFF)은 **'+f(P(both).elapsed-P(ego).elapsed-P(others).elapsed+P(none).elapsed)+'초**. 이는 관측된 교통·순위·발동·경로의 비선형 상호작용을 포함하며, “항상 타이어 자체가 13.219초 느림” 또는 “모두 교통 탓”이 아니다. 같은 카드 ID라도 추월·순위·시간에 따른 효과 발동 순간이 달라질 수 있다.');
 out('\n## 재현\n\n```sh\nnode tools/tire-matrix-v2.mjs verify > /tmp/tire-verify.jsonl\nnode tools/tire-matrix-v2.mjs screen > /tmp/tire-screen.jsonl\nnode tools/tire-matrix-v2.mjs diagnose > /tmp/tire-probe.jsonl\nnode tools/tire-matrix-v2.mjs extend '+finalist+' > /tmp/tire-extra.jsonl\ncat /tmp/tire-{screen,probe,extra}.jsonl | gzip -n > /tmp/tire-new.jsonl.gz\nnode tools/tire-matrix-v2.mjs report '+finalist+' /tmp/tire-new.jsonl.gz\n```\n기본 보고서는 `node tools/tire-matrix-v2.mjs report '+finalist+'`. 동일 시드의 A·OFF 상세 80행은 기존 AG07-TIRE-RACES.jsonl에서 읽는다. 짝이 없는 코스·난이도를 다른 시드와 평균내서 프로필 우열로 판정하지 않는다.');
}
