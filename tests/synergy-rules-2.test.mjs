// 시너지 규칙 2(계열 2단계)와 그리드 계약 개편. 지금 정식 규칙(3)으로 돌리고, 규칙 3에서 달라진 것은 synergy-rules-3.test.mjs 가 본다. 규칙 1은 night-synergy-engine.test.mjs 가 고정한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRace,stepRace,setDriver,goTickOf,raceStandings,raceView} from '../js/sim/race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createAiDriver} from '../js/sim/ai.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,grantTrialGridContract,prepareAugmentStep,augmentationView} from '../js/sim/augment.js';
import {trialCard,planGridContract} from '../js/sim/augment-catalog.js';
import {familyTierView} from '../js/sim/augment-synergy.js';
import {enableSynergies,synergyRaceView,previewRaceSynergy,SYNERGY_TUNING as T,IMPLEMENTED_SYNERGIES} from '../js/sim/synergy-runtime.js';
import {enableSynergiesV1} from '../js/sim/synergy-runtime-v1.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {repairBudgetOf} from '../js/sim/repair-budget.js';
import {enableDamage,damageTrialOptions,applyDamage} from '../js/sim/damage.js';
import {enableDamageRecovery,serializeRepair} from '../js/sim/damage-recovery.js';
import {readAG06Owned} from '../js/ui/ag06-augments.js';
import {choiceNotes,createComboNotices} from '../js/ui/ag07-synergy-view.js';
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';
import {AG07_LEGACY_LEGENDARY,ag07LegendaryOverrides} from '../js/ui/ag07-race-options.js';
import {poseAt} from '../js/sim/track.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';

const P='car-0',A='car-1',LAPS=[1,3,5,7],track=courseTrack('harbor-ring'),NOW=ag07LegendaryOverrides(new URLSearchParams(),'candidate','integrated');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
const rec=ids=>ids.map((cardId,i)=>({cardId,lap:LAPS[i]}));
const fam=(r,id=P)=>synergyRaceView(r,id).completed.find(x=>x.type==='family');
// 카드를 모두 출발 전에 장착하고 재료 장부에는 1·3·5·7랩 순서로 적는다 (도구 synergy-measure.mjs 와 같은 방법)
function fixture(cards,{id=P,on=true,laps}={}){
  const r=createRace(track,{contacts:false,...(laps?{laps}:{})});enableCatalog30(r,'candidate',NOW);enableEvolution(r,true);
  if(on){assert.ok(enableSynergies(r));r.synergyTrial.register(id,'fixture');}
  for(const c of r.cars)setDriver(r,c.id,createHumanDriver(c.id),{log:false});
  cards.forEach((card,i)=>take(r,card,i,id));
  while(r.tick<goTickOf(r.lights)+1)stepRace(r);
  return r;
}
function take(r,card,i,id=P){
  const s=r.byId[id].session;assert.ok(grantTrialAugment(r,id,card),card);
  s.lap=LAPS[i]-1;r.synergyTrial?.receipt({raceId:'fixture',carId:id,lap:LAPS[i],cardId:card,offerId:'o'+i});s.lap=0;
}
function place(r,id,at,mps,lap=0){
  const s=r.byId[id].session,p=poseAt(track,at),h=p.heading,cp=track.checkpoints.findLastIndex(v=>v<=at);
  Object.assign(s.car,{x:p.x,y:p.y,heading:h,vx:Math.cos(h)*mps,vy:Math.sin(h)*mps,steer:0,yaw:0,reverseHold:0});
  Object.assign(s,{s:at,index:p.index,lateral:0,surface:'asphalt',halfWidth:p.halfWidth,started:true,lap,lapTimes:Array(lap).fill(39),
    lastCp:cp,nextCp:(cp+1)%track.checkpoints.length,anchorS:track.checkpoints[cp],anchorDist:lap*track.length+track.checkpoints[cp],dist:lap*track.length+at,pushAhead:0});
}
function stat(r,key,id=P){
  const c=r.byId[id];return ((prepareAugmentStep(r,r.tick+1,raceStandings,false)?.rows[r.cars.indexOf(c)]?.params??c.session.params)[key]/c.session.params[key]-1)*1e4;
}
const clear=r=>{for(const c of r.cars)if(c.id!==P)c.session.started=false;};

test('계열은 2장이면 1단계, 3장이면 완성이고 하나만 고른다: 장수 → 먼저 도달 → 문서 순서',()=>{
  const v=ids=>{const x=familyTierView(rec(ids));return x&&[x.id,x.stage,x.completedLap];};
  assert.equal(v(['C01']),null);
  assert.deepEqual(v(['C01','R04']),['engine',1,3]);
  assert.deepEqual(v(['C01','R04','L08']),['engine',2,5]);
  assert.deepEqual(v(['C01','C05','R04','C16']),['engine',1,5],'2장끼리는 먼저 채운 계열');
  assert.deepEqual(v(['C01','R04','C05','C16']),['engine',1,3]);
  assert.deepEqual(v(['C03','R06','C05','C16']),['cornering',2,7],'3장이 1단계를 이긴다');
  assert.equal(familyTierView(rec(['C04','C12','R06']),id=>id!=='braking'),null,'효과가 없는 계열은 자리를 차지하지 않는다');
});
test('한 차에 계열은 하나뿐이고 승급·교체 때 이전 단계가 남지 않는다. AI 차도 같은 규칙이다',()=>{
  for(const id of [P,A]){
    const r=createRace(track);enableCatalog30(r,'candidate',NOW);enableSynergies(r);r.synergyTrial.register(id,'fixture');
    const seen=[];['C03','R06','C05','C16'].forEach((c,i)=>{take(r,c,i,id);const f=synergyRaceView(r,id).completed.filter(x=>x.type==='family');assert.ok(f.length<=1);seen.push(f[0]&&f[0].id+f[0].stage);});
    assert.deepEqual(seen,[undefined,'defense1','defense1','cornering2']);
    assert.equal(r.synergyTrial.cars.get(id).mask,4);
  }
});
test('1단계는 완성의 35~45%이고 완성이면 완성 값만 준다',()=>{
  for(const [id,t] of Object.entries(T))for(const key of ['stats','chase','trophy','guard'])if(Array.isArray(t[key]))
    for(const k in t[key][1]){const q=t[key][0][k]/t[key][1][k];assert.ok(q>=.35&&q<=.45,id+' '+key+' '+k+' '+q);}
  assert.ok(T.gambling.relief[0]/T.gambling.relief[1]>=.35&&T.gambling.relief[0]/T.gambling.relief[1]<=.45);
  const one=fixture(['C05','C16']),two=fixture(['C05','C16','R05']);
  for(const r of [one,two]){clear(r);place(r,P,300,60);}
  near(stat(one,'grip'),T.cornering.stats[0].grip);assert.equal(fam(one).stage,1);
  r05(two);near(stat(two,'grip'),T.cornering.stats[1].grip);
  function r05(r){r.tick=goTickOf(r.lights)+1000;for(const c of r.cars)c.session.tick=r.tick;} // 집중 주행 15초가 끝난 뒤
});
test('엔진·가속 문턱은 실제 속력으로 판정하고 상한을 넘지 않는다',()=>{
  const e=fixture(['C01','R04','L08']),off=fixture(['C01','R04','L08'],{on:false}),t=T.engine;
  for(const [kmh,on] of [[t.fromKmh-.1,0],[t.fromKmh+.1,1]]){
    for(const r of [e,off]){clear(r);place(r,P,100,kmh/3.6);}
    near(stat(e,'engineAccel')-stat(off,'engineAccel'),on*t.stats[1].engineAccel);near(stat(e,'vmax')-stat(off,'vmax'),on*t.stats[1].vmax);
  }
  const a=fixture(['C07','C09','L04']);clear(a);place(a,P,100,20);near(stat(a,'engineAccel'),5000);
});
test('수비: 40m 안의 바로 뒤차에만 켜지고, 멀어지면 3초 뒤 꺼지며, 막은 시간이 쌓인다',()=>{
  const r=fixture(['C03','R08','R19']),t=T.defense,base=fixture(['C03','R08','R19'],{on:false});
  const put=(q,gap)=>{clear(q);place(q,P,400,10);place(q,A,400-gap,10);};
  put(r,t.meters+.5);put(base,t.meters+.5);near(stat(r,'brakeDecel'),stat(base,'brakeDecel'));
  put(r,t.meters-.5);near(stat(r,'brakeDecel')-stat(base,'brakeDecel'),t.stats[1].brakeDecel);
  stepRace(r);clear(r);
  assert.ok(stat(r,'brakeDecel')>0);for(let i=0;i<t.keepSeconds*60+1;i++){clear(r);stepRace(r);}clear(r);near(stat(r,'brakeDecel'),stat(base,'brakeDecel'));
  const st=r.synergyTrial.cars.get(P);st.guardTicks=t.guardSeconds*60*99;const v=stat(r,'vmax');st.guardTicks=0;near(v-stat(r,'vmax'),t.guardMax*t.guard[1].vmax);
});
test('추월: 앞차 25m 안에서 약하게, 추월 뒤 8초는 완성 값, 같은 차는 한 번만 쌓인다',()=>{
  const cards=['R01','R07','R22'],r=fixture(cards),off=fixture(cards,{on:false}),t=T.overtaking,st=r.synergyTrial.cars.get(P);
  for(const q of [r,off]){clear(q);place(q,P,400,10);place(q,A,400+t.chaseMeters-1,10);}
  near(stat(r,'vmax')-stat(off,'vmax'),t.chase[1].vmax);
  clear(r);place(r,A,28,8);place(r,P,27.9,8);stepRace(r);const s=r.byId[P].session;s.car.vx=Math.cos(s.car.heading)*12;s.car.vy=Math.sin(s.car.heading)*12;
  for(let i=0;i<90&&!r.overtakes.log.length;i++)stepRace(r);
  assert.equal(r.overtakes.log.length,1);assert.equal(st.passUntil,r.tick+1+t.seconds*60);assert.deepEqual([...st.trophies],[A]);
  st.trophies.add(A);assert.equal(st.trophies.size,1);
});
test('레드존은 한계 돌파의 그립 손실을 모두 없애고 도박이 같은 손실을 두 번 줄이지 않는다',()=>{
  const r=fixture(['L04','R05']),off=fixture(['L04','R05'],{on:false});
  near(stat(r,'grip')-stat(off,'grip'),800+T.redzone.stats.grip);near(stat(r,'vmax')-stat(off,'vmax'),T.redzone.stats.vmax);
  const g=fixture(['L04','R05','L01','L06']);
  near(stat(g,'grip')-stat(r,'grip'),-500+Math.round(500*T.gambling.relief[1]));
});
test('완벽한 머신·역전의 서막·최후의 질주는 정해진 조건에서만 켜진다',()=>{
  const p=fixture(['R03','L07']);clear(p);place(p,P,300,50);const at=augRow(p,'L07');
  const clean=stat(p,'engineAccel');near(clean,trialCard('L07','candidate',NOW).effects[0].active.engineAccel+T['perfect-machine'].stats.engineAccel);at.dirty=true;near(stat(p,'engineAccel'),-1000);
  const c=fixture(['R02','R04']);clear(c);place(c,P,300,50,6);const before=stat(c,'engineAccel');place(c,P,300,50,7);near(stat(c,'engineAccel')-before,500+T.comeback.stats.engineAccel);
  const f=fixture(['L06','R04','L04']);clear(f);f.tick+=700;for(const x of f.cars)x.session.tick=f.tick;place(f,P,300,50,1);
  near(stat(f,'engineAccel'),T['final-sprint'].early.engineAccel);
  function augRow(r,id){return prepareAugmentStep(r,r.tick+1,raceStandings,false).runtime.cars.get(P).find(x=>x.data.id===id).progress[0].special;}
});
test('7·4랩: 랩에 묶인 카드와 시너지가 마지막 랩 기준으로 옮겨지고 문구도 같은 랩을 말한다. 수치는 10랩과 같다',()=>{
  for(const {laps,spurt,hold,texts} of [{laps:7,spurt:6,hold:5,texts:[/^6·7랩/,/^5랩까지.*6·7랩.*7랩은/,'6랩부터']},{laps:4,spurt:4,hold:3,texts:[/^4랩 /,/^3랩까지.*4랩.*4랩은/,'4랩부터']}]){
    const at=(r,lap)=>{clear(r);place(r,P,300,50,lap-1);return r;},row=(r,id)=>prepareAugmentStep(r,r.tick+1,raceStandings,false).runtime.cars.get(P).find(x=>x.data.id===id).progress[0].special;
    // R04 + R02 역전의 서막: 스퍼트 랩에서만
    const c=fixture(['R02','R04'],{laps}),before=stat(at(c,spurt-1),'engineAccel');
    near(before,0);near(stat(at(c,spurt),'engineAccel'),(laps===7?1000:1500)+T.comeback.stats.engineAccel);
    if(laps===7)near(stat(at(c,7),'engineAccel'),1500+T.comeback.stats.engineAccel);
    // L06 + R04 + L04 최후의 질주: 유지 랩까지 페널티가 없고, 보상 랩에 원래 보상, 마지막 랩에는 한계 돌파 대신 시너지
    const f=fixture(['L06','R04'],{laps});near(stat(at(f,hold),'engineAccel'),-500);
    near(stat(at(f,laps),'grip'),1500);assert.equal(row(f,'L06').penalty,-500);
    if(laps===7){ // 3장이 필요하므로 4랩에서는 완성할 수 없다
      const s=fixture(['L06','R04','L04'],{laps});s.tick+=700;for(const x of s.cars)x.session.tick=s.tick;
      near(stat(at(s,2),'engineAccel'),T['final-sprint'].early.engineAccel);near(stat(at(s,6),'grip'),1500+T['final-sprint'].stats.grip);
      assert.match(synergyRaceView(s,P).completed.find(x=>x.id==='final-sprint').effect,texts[1]);
    }
    const v=synergyRaceView(c,P).completed.find(x=>x.id==='comeback');assert.match(v.effect,texts[0]);assert.ok(v.brief.startsWith(texts[2]));
    for(const [id,own] of [['R04',['R04']],['R22',['R22']],['L06',['L06']]]){
      const r=fixture(own,{laps});const o=readAG06Owned({drive:{race:r,carId:P},authoritative:true}).find(x=>x.id===id);
      for(const n of (o.description+' '+o.trigger).match(/\d+(?=·\d|랩)/g))assert.ok(Number(n)<=laps,id+' '+o.trigger);
    }
  }
});
test('시너지도 그리드 계약도 없는 경기는 규칙 1·규칙 2에서 비트 단위로 같다',()=>{
  const go=(enable,overrides)=>{
    const r=createRace(track,{seed:7});enableCatalog30(r,'candidate',overrides);enableEvolution(r,true);enable(r);
    for(const c of r.cars)setDriver(r,c.id,createAiDriver(c.id,track,{pace:.9+.01*c.slot}),{log:false});
    for(const [id,card] of [[P,'C01'],[A,'L04'],['car-2','R02']]){r.synergyTrial.register(id,'fixture');take(r,card,0,id);}
    for(let i=0;i<4000;i++)stepRace(r);
    return JSON.stringify(raceView(r));
  };
  assert.equal(go(enableSynergies,NOW),go(enableSynergiesV1,AG07_LEGACY_LEGENDARY));
});

const loop=(seed,{legacy=false}={})=>{
  const d=createRaceLoop(track,{seed:59371,selectionSeed:seed,selectAugments:true,selectOpponentAugments:true,catalog30:true,legendaryTrial:'candidate',
    legendaryOverrides:legacy?AG07_LEGACY_LEGENDARY:NOW,evolution:true,extendedEvolution:true,enableSynergy:legacy?enableSynergiesV1:enableSynergies,startReaction:{seed:59,difficulty:'normal'}});
  enableDamage(d.race,damageTrialOptions('guard'));enableDamageRecovery(d.race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
  return d;
};
const seedWithL03=()=>{for(let s=1;s<400;s++)if(loop(s).selection.snapshot().offer.candidates.includes('L03'))return s;throw Error('no L03');};
const equip=(d,id)=>{const v=d.selection.snapshot();return d.confirmSelection({offerId:v.offer.id,cardId:id,actionToken:v.actionToken});};
test('그리드 계약: 8위 → 3위, 리롤은 최대 2개만 쓰고 장부·복구 저장이 맞는다. 예전 규칙은 전부 쓴다',()=>{
  const seed=seedWithL03(),d=loop(seed);assert.equal(equip(d,'L03').ok,true);
  assert.equal(d.race.byId[P].slot,3);assert.equal(d.selection.snapshot().remainingRerolls,2);
  const b=repairBudgetOf(d.race,P);assert.deepEqual([b.remainingRerolls,b.contractSpend,b.cardReplacements],[2,2,0]);
  assert.ok(serializeRepair(d.race));
  const old=loop(seed,{legacy:true});assert.equal(equip(old,'L03').ok,true);assert.equal(old.selection.snapshot().remainingRerolls,0);
  for(const [left,spent] of [[4,2],[2,2],[1,1],[0,0]]){
    const order=Array.from({length:8},(_,i)=>'x'+i),p=planGridContract({initialOrder:order,order,carId:'x7',preStart:true,lap:1,remainingRerolls:left,card:trialCard('L03','candidate',NOW)});
    assert.deepEqual([p.spentRerolls,p.remainingRerolls],[spent,left-spent]);
  }
  // 파는 값을 속인 영수증은 거부한다
  const r=createRace(track);enableCatalog30(r,'candidate',NOW);const order=r.cars.map(c=>c.id);
  assert.equal(grantTrialGridContract(r,P,order,4,planGridContract({initialOrder:order,order,carId:P,preStart:true,lap:1,remainingRerolls:4})),false);
});
test('그리드 계약 능력치는 3위 이내에서만 켜지고 되찾으면 다시 켜진다. HUD 도 같은 값을 읽는다',()=>{
  const d=loop(seedWithL03()),r=d.race;assert.ok(enableAugmentFeedback(r,P));equip(d,'L03');
  while(r.tick<goTickOf(r.lights)+1)stepRace(r);
  const effect=trialCard('L03','candidate',NOW).effects[0].stats;
  const rank=n=>{for(const [i,c] of r.cars.filter(c=>c.id!==P).entries())place(r,c.id,i<n-1?600+20*i:200-20*i,20);place(r,P,400,20);};
  for(const [n,on] of [[3,1],[4,0],[2,1]]){
    rank(n);assert.equal(raceStandings(r).findIndex(x=>x.id===P)+1,n);
    for(const [k,bp] of Object.entries(effect))near(stat(r,k),on*bp);
    stepRace(r);assert.equal(augmentFeedbackView(r,P).states.find(x=>x.id==='L03').active,!!on);
    const card=readAG06Owned({drive:d,authoritative:true}).find(c=>c.id==='L03');assert.equal(card.active,!!on);assert.match(card.stateText,on?/발동 중/:/3위 이내/);
  }
});
test('랩 저장: 새 경기는 synergyRules 3을 남기고, 예전 저장은 예전 규칙으로만 이어진다',async()=>{
  const seed=seedWithL03(),make=legacy=>{const d=loop(seed,{legacy});let last;const c=d.enableLapCheckpoints({onCheckpoint:p=>{last=p;}});return {d,c,get last(){return last;}};};
  const now=make(false),old=make(true);equip(now.d,'L03');equip(old.d,'L03');
  assert.equal(now.last.synergyRules,3);assert.equal(Object.hasOwn(old.last,'synergyRules'),false);
  assert.ok(validLapCheckpoint(now.last));assert.equal(validLapCheckpoint({...now.last,synergyRules:4}),false);
  const again=make(true);assert.equal(await again.c.restore(JSON.parse(JSON.stringify(old.last))),true);
  assert.equal(again.d.selection.snapshot().remainingRerolls,0);assert.equal(again.d.race.synergyTrial.rules,undefined);
  const next=make(false);assert.equal(await next.c.restore(JSON.parse(JSON.stringify(now.last))),true);assert.equal(next.d.selection.snapshot().remainingRerolls,2);
  await assert.rejects(make(false).c.restore(JSON.parse(JSON.stringify(old.last))));
  await assert.rejects(make(true).c.restore(JSON.parse(JSON.stringify(now.last))));
});
test('선택 화면·알림: 1단계와 완성을 따로 알리고 짧은 효과를 붙인다',()=>{
  const r=createRace(track);enableCatalog30(r,'candidate',NOW);enableSynergies(r);r.synergyTrial.register(P,'fixture');take(r,'C01',0);
  const one=choiceNotes(previewRaceSynergy(r,P,'R04',[['L08'],['L01']]));
  assert.equal(one.compact,'엔진 1단계');assert.equal(one.stage,1);assert.match(one.brief,/가속 \+8%/);assert.ok(one.rows.some(x=>x.title.includes('2/3')));
  take(r,'R04',1);const two=choiceNotes(previewRaceSynergy(r,P,'L08',[['L01']]));
  assert.equal(two.compact,'엔진 완성');assert.match(two.brief,/가속 \+20%/);
  assert.equal(choiceNotes(previewRaceSynergy(r,P,'C05',[[]])),null,'달라지는 것이 없으면 표시하지 않는다');
  const notices=createComboNotices(),a=synergyRaceView(r,P);notices(a,0,true);
  assert.deepEqual(notices(a,12,true).map(x=>[x.name.slice(0,2),x.stage]),[['엔진',1]]);assert.equal(notices(a,20,true).length,0);
  take(r,'L08',2);const b=synergyRaceView(r,P);notices(b,1,true);assert.deepEqual(notices(b,13,true).map(x=>x.stage),[2]);
  for(const [id,text] of Object.entries(IMPLEMENTED_SYNERGIES))assert.ok(!/undefined|NaN/.test(text),id);
});
