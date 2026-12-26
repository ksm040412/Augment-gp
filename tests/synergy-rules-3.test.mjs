// 규칙 3 (v0.2.95, 수치는 제안): 카드 다섯 장·R03 진화·4랩 시너지. 규칙 2 저장은 옛 값과 옛 문구로 끝까지 간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createRace,stepRace,setDriver,goTickOf,raceStandings,PLAYER_ID as P} from '../js/sim/race.js';
import {createHumanDriver} from '../js/sim/drivers.js';
import {enableCatalog30,enableEvolution,grantTrialAugment,prepareAugmentStep,augmentationView} from '../js/sim/augment.js';
import {trialCard,trialCatalog,normalizeLegendaryOverrides} from '../js/sim/augment-catalog.js';
import {evolutionPreview,evolvedProjection} from '../js/sim/evolution.js';
import {enableSynergies,synergyRaceView,previewRaceSynergy,familyNeed,SYNERGY_TUNING as T} from '../js/sim/synergy-runtime.js';
import {validLapCheckpoint} from '../js/sim/lap-checkpoint.js';
import {selectionEffectLines} from '../js/ui/race-augment-selection.js';
import {readAG06Owned} from '../js/ui/ag06-augments.js';
import {choiceNotes,createComboNotices,stageWord} from '../js/ui/ag07-synergy-view.js';
import {raceResultAugmentRows} from '../js/ui/race-result-augments.js';
import {INTEGRATED_FACTORS as NOW,AG07_RULES2_LEGENDARY as OLD,AG07_LEGACY_LEGENDARY,ag07LegendaryOverrides,carryAG07RaceOptions} from '../js/ui/ag07-race-options.js';
import {formatOf} from '../js/sim/race-format.js';
import {poseAt} from '../js/sim/track.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {rulesRig} from '../tools/rules-save-fixture.mjs';

const track=courseTrack('harbor-ring'),A='car-1',near=(a,b,why)=>assert.ok(Math.abs(a-b)<1e-6,(why??'')+' '+a+' ≠ '+b);
const card=(id,rules=NOW,laps)=>trialCard(id,'candidate',rules,laps);
function fixture(cards,{id=P,rules=NOW,laps=10}={}){
  const r=createRace(track,{contacts:false,laps});enableCatalog30(r,'candidate',rules);enableEvolution(r,true);assert.ok(enableSynergies(r));r.synergyTrial.register(id,'fixture');
  for(const c of r.cars)setDriver(r,c.id,createHumanDriver(c.id),{log:false});
  const at=formatOf(laps).selectionLaps,s=r.byId[id].session;
  cards.forEach((c,i)=>{assert.ok(grantTrialAugment(r,id,c),c);s.lap=at[i]-1;r.synergyTrial.receipt({raceId:'fixture',carId:id,lap:at[i],cardId:c,offerId:'o'+i});s.lap=0;});
  return r;
}
function run(r){while(r.tick<goTickOf(r.lights)+1)stepRace(r);for(const c of r.cars)c.session.started=false;return r;}
function place(r,id,kmh){
  const s=r.byId[id].session,p=poseAt(track,300),v=kmh/3.6;
  Object.assign(s.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*v,vy:Math.sin(p.heading)*v,steer:0,yaw:0,reverseHold:0});
  Object.assign(s,{s:300,index:p.index,lateral:0,surface:'asphalt',halfWidth:p.halfWidth,started:true,anchorS:0,anchorDist:0,dist:300,pushAhead:0});
}
function stats(r,id=P){
  const c=r.byId[id],q=prepareAugmentStep(r,r.tick+1,raceStandings,false)?.rows[r.cars.indexOf(c)]?.params??c.session.params;
  return ['vmax','engineAccel','grip','brakeDecel'].map(k=>Math.round((q[k]/c.session.params[k]-1)*1e4));
}

test('사용자가 정한 값 그대로다. 나머지 카드와 추첨 순서는 규칙 2와 같은 객체·같은 순서다',()=>{
  const e=id=>card(id).effects[0];
  assert.deepEqual(e('L07').active,{vmax:700,grip:700,brakeDecel:700,engineAccel:800});assert.deepEqual(e('L07').failed,{engineAccel:-1000});
  assert.deepEqual(e('L08').stats,{vmax:1000,engineAccel:1200,brakeDecel:-1700});
  assert.deepEqual(e('L03').stats,{vmax:300,engineAccel:300});assert.deepEqual([e('L03').holdPlace,e('L03').maxSpend,e('L03').destinationSlot],[3,2,3]);
  assert.deepEqual([e('C09').belowKmh,e('C09').stats],[180,{engineAccel:1300}]);
  assert.deepEqual([e('C06').belowKmh,e('C06').engineAccel,e('C06').durationTicks],[140,2000,240]);
  const now=trialCatalog(false,true,'candidate',NOW),old=trialCatalog(false,true,'candidate',OLD);
  assert.deepEqual(Object.keys(now),Object.keys(old));
  assert.deepEqual(Object.keys(now).filter(id=>now[id]!==old[id]),['C06','C09','L03','L07','L08'],'R08·C04·C05·C01·C03은 그대로');
  for(const id in now)assert.deepEqual([now[id].tier,now[id].tags,now[id].name],[old[id].tier,old[id].tags,old[id].name]);
  // 규칙 2 카드의 값도 고정한다
  assert.deepEqual(old.L07.effects[0].active,{vmax:1000,grip:1000,brakeDecel:1000,engineAccel:1200});assert.deepEqual(old.L08.effects[0].stats,{vmax:1500,engineAccel:1800,brakeDecel:-1700});
  assert.deepEqual(old.L03.effects[0].stats,{vmax:600,engineAccel:600,grip:300});assert.equal(old.C09.effects[0].belowKmh,120);assert.equal(old.C06.effects[0].belowKmh,undefined);
  // 규칙 3은 정식 묶음 하나뿐이고 주소로 예전 비교값과 섞을 수 없다
  for(const bad of [{rules:'3'},{...NOW,l08:'20'},{...NOW,l04:'a'},{...NOW,rules:'2'},{...NOW,rules:3}])assert.throws(()=>normalizeLegendaryOverrides('candidate',bad),RangeError);
  assert.equal(ag07LegendaryOverrides(new URLSearchParams('rules=3'),'candidate'),null);
  const q=new URLSearchParams();carryAG07RaceOptions(new URLSearchParams('legendary=integrated'),q);assert.equal(String(q),'legendary=integrated');
});
test('실제 차 수치: 사람과 AI가 같은 값을 받고 규칙 2 경기는 옛 값을 받는다',()=>{
  const at=(id,cards,kmh,rules,dirty)=>{const r=run(fixture(cards,{id,rules}));place(r,id,kmh);
    if(dirty)prepareAugmentStep(r,r.tick+1,raceStandings,false).runtime.cars.get(id)[0].progress[0].special.dirty=true;return stats(r,id);};
  for(const [cards,kmh,now,old,dirty] of [
    [['L07'],200,[700,800,700,700],[1000,1200,1000,1000]],[['L07'],200,[0,-1000,0,0],[0,-1000,0,0],true],
    [['L08'],200,[1000,1200,0,-1700],[1500,1800,0,-1700]],
    [['C09'],150,[0,1300,0,0],[0,0,0,0]],[['C09'],110,[0,1300,0,0],[0,1300,0,0]],[['C09'],181,[0,0,0,0],[0,0,0,0]],
  ])for(const id of [P,A]){
    assert.deepEqual(at(id,cards,kmh,NOW,dirty),now,id+' '+cards+' '+kmh);assert.deepEqual(at(id,cards,kmh,OLD,dirty),old,'규칙 2 '+id+' '+cards+' '+kmh);
  }
});
test('C06은 140km/h를 아래로 지나 제동할 때 준비되고, 규칙 2에서는 100km/h 그대로다',()=>{
  const armed=(rules,from,id)=>{
    const r=run(fixture(['C06'],{id,rules}));place(r,id,from);const human=createHumanDriver(id);setDriver(r,id,human,{log:false});
    human.setInput({steer:0,throttle:0,brake:1});for(let i=0;i<12;i++)stepRace(r);human.setInput({steer:0,throttle:1,brake:0});for(let i=0;i<6;i++)stepRace(r);
    return augmentationView(r,id).cards[0].progress[0].active;
  };
  for(const id of [P,A]){assert.equal(armed(NOW,145,id),true,'145 → 140 아래');assert.equal(armed(OLD,145,id),false);assert.equal(armed(OLD,105,id),true);assert.equal(armed(NOW,105,id),false,'이미 140 아래면 새로 지나지 않는다');}
});
test('R03 진화는 최고속도 +5% · 그립 +6%, 규칙 2 경기는 +8% · +10%. 문구와 수치가 같은 규칙을 읽는다',()=>{
  for(const [rules,v,g,text] of [[NOW,500,600,'최고속도 +5% · 그립 +6%'],[OLD,800,1000,'최고속도 +8% · 그립 +10%']])for(const id of [P,A]){
    const r=run(fixture(['R03'],{id,rules}));place(r,id,200);const live=prepareAugmentStep(r,r.tick+1,raceStandings,false).runtime.cars.get(id)[0];
    assert.equal(live.evolution.reward,text);assert.equal(evolutionPreview('R03',1,{overrides:rules}).reward,text);
    live.evolution.evolvedTick=r.tick;assert.deepEqual(stats(r,id),[v,0,g,0]);
    assert.deepEqual(evolvedProjection('R03',null,0,null,live.evolution).map(x=>x[1]),[v,g]);
  }
  assert.equal(evolutionPreview('C06',1,{overrides:NOW}).reward,evolutionPreview('C06',1,{overrides:OLD}).reward,'다른 진화는 그대로');
});
test('4랩 경기만 계열 2장이 완성이다. 7·10랩과 규칙 2의 4랩은 1단계 그대로다',()=>{
  assert.deepEqual([10,7,4].map(n=>[familyNeed(3,n),familyNeed(2,n)]),[[3,3],[3,3],[2,3]]);
  const fam=(r,id=P)=>synergyRaceView(r,id).completed.find(x=>x.type==='family');
  for(const [laps,rules,stage] of [[4,NOW,2],[7,NOW,1],[10,NOW,1],[4,OLD,1]])for(const id of [P,A]){
    const r=fixture(['C01','R04'],{laps,rules,id}),f=fam(r,id);assert.deepEqual([f.id,f.stage,f.ingredients],['engine',stage,['C01','R04']]);
    run(r);place(r,id,200);
    // C01 +4%, R04는 마지막 랩에만. 나머지는 시너지 몫이다
    const t=T.engine.stats[stage-1];assert.deepEqual(stats(r,id),[400+t.vmax,t.engineAccel,0,0],laps+'랩');
  }
  assert.equal(fam(fixture(['C01','R04','L08'],{laps:7})).stage,2,'7랩은 3장이 완성');
});
test('4랩 화면: 카드 선택·HUD·결과·알림이 모두 완성이라고 말하고, 첫 카드 뒤에는 1/2로 센다',()=>{
  const r=createRace(track,{laps:4});enableCatalog30(r,'candidate',NOW);enableSynergies(r);r.synergyTrial.register(P,'fixture');
  const first=choiceNotes(previewRaceSynergy(r,P,'C01',[['R04','L08']]));assert.ok(first.rows.some(x=>x.title.includes('엔진')&&x.title.includes('1/2')));
  assert.ok(grantTrialAugment(r,P,'C01'));r.synergyTrial.receipt({raceId:'fixture',carId:P,lap:1,cardId:'C01',offerId:'o0'});
  const two=choiceNotes(previewRaceSynergy(r,P,'R04',[]));assert.equal(two.compact,'엔진 완성');assert.equal(two.stage,2);assert.match(two.brief,/가속 \+20%/);assert.doesNotMatch(JSON.stringify(two),/1단계|\/3/);
  const s=r.byId[P].session;assert.ok(grantTrialAugment(r,P,'R04'));s.lap=2;r.synergyTrial.receipt({raceId:'fixture',carId:P,lap:3,cardId:'R04',offerId:'o1'});s.lap=0;
  const v=synergyRaceView(r,P);assert.equal(stageWord(v.completed[0]),'완성');
  const notices=createComboNotices();notices(v,0,true);assert.deepEqual(notices(v,12,true).map(x=>x.stage),[2]);
  const row=(laps,cards)=>{const x=fixture(cards,{laps}),combos=synergyRaceView(x,P).completed;
    return raceResultAugmentRows({entries:[{carId:P,rank:1,augments:cards}]},P,false,true,()=>({combos}),'candidate',NOW,laps,{includePlayerOnly:true})[0].combos[0].label;};
  assert.doesNotMatch(row(4,['C01','R04']),/1단계/);assert.match(row(7,['C01','R04']),/1단계$/);
});
test('카드 문구의 숫자는 그 경기의 카드 자료와 같다(선택 화면·보유 카드·상세)',()=>{
  const line=(id,rules)=>selectionEffectLines(card(id,rules),'candidate').join(' | ');
  assert.equal(line('C09',NOW),'180km/h 미만 | 가속 +13%');assert.equal(line('C09',OLD),'120km/h 미만 | 가속 +13%');
  assert.match(line('C06',NOW),/^140km\/h 미만.*4초 가속 \+20%$/);assert.match(line('C06',OLD),/^100km\/h/);
  assert.equal(line('L07',NOW),'벽 접촉·이탈 랩 가속 −10% | 정상 가속 +8% 외 3종');assert.match(line('L07',OLD),/\+12%/);
  assert.equal(line('L08',NOW),'제동력 −17% | 가속 +12% · 속도 +10%');assert.match(line('L03',NOW),/속도·가속 \+3%$/);assert.match(line('L03',OLD),/\+6% 외 1종$/);
  const pct=n=>(n<0?'−':'+')+Math.abs(n)/100+'%';
  for(const [id,values] of [['L07',Object.values(card('L07').effects[0].active)],['L08',Object.values(card('L08').effects[0].stats)],['L03',Object.values(card('L03').effects[0].stats)]])
    for(const v of values)assert.ok(card(id).desc.includes(pct(v)),id+' '+card(id).desc);
  for(const [rules,c6,c9] of [[NOW,'140km/h','180km/h'],[OLD,'100km/h','120km/h']]){
    const own=readAG06Owned({drive:{race:run(fixture(['C06','C09'],{rules})),carId:P},authoritative:true});
    for(const [id,text] of [['C06',c6],['C09',c9]]){const x=own.find(k=>k.id===id);assert.ok(x.trigger.includes(text)&&x.description.includes(text),x.trigger+' / '+x.description);}
  }
});

const legacy=JSON.parse(readFileSync(new URL('./helpers/rules-2-saves.json',import.meta.url)));
for(const {laps,payload,end} of legacy.rows)test('v0.2.91 코드가 저장한 '+laps+'랩 경기: 옛 값으로 되살아나고 끝 결과까지 같다. 새 규칙으로는 열리지 않는다',async()=>{
  const save=JSON.parse(gunzipSync(Buffer.from(payload,'base64')));assert.equal(save.synergyRules,2);assert.ok(validLapCheckpoint(save));
  const root=new URL('..',import.meta.url).pathname,seed=legacy.rows.find(r=>r.laps===laps).seed,quiet={yieldTask:async()=>{}};
  const old=await rulesRig(root,OLD),x=old.make(seed,laps);
  assert.equal(await x.control.restore(JSON.parse(JSON.stringify(save)),quiet),true);assert.equal(x.d.race.tick,save.tick);assert.equal(x.d.race.synergyTrial.rules,2);
  // 이어 달리는 동안 다시 저장해도 규칙 2로 남고, 저장·복구를 한 번 더 해도 같다
  old.run(x);const again=Object.values(x.saves).at(-1);if(again){assert.equal(again.synergyRules,2);assert.equal(again.setup,save.setup);}
  assert.deepEqual(old.finish(x),end);
  await assert.rejects((await rulesRig(root,NOW)).make(seed,laps).control.restore(save,quiet));
  await assert.rejects((await rulesRig(root,AG07_LEGACY_LEGENDARY)).make(seed,laps).control.restore(save,quiet));
});
test('새 규칙 저장은 규칙 3을 남기고 같은 규칙에서 같은 결과로 이어진다',async()=>{
  const rig=await rulesRig(new URL('..',import.meta.url).pathname,NOW),a=rig.run(rig.make(3,4)),save=JSON.parse(JSON.stringify(a.saves['3:equip']));
  assert.equal(save.synergyRules,3);assert.ok(validLapCheckpoint(save));assert.equal(validLapCheckpoint({...save,synergyRules:4}),false);
  const b=rig.make(3,4);assert.equal(await b.control.restore(save,{yieldTask:async()=>{}}),true);rig.run(b);assert.deepEqual(rig.finish(b),rig.finish(a));
  await assert.rejects((await rulesRig(new URL('..',import.meta.url).pathname,OLD)).make(3,4).control.restore(save,{yieldTask:async()=>{}}));
});
