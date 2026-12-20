import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,isCatalog30Track,isStage4Harbor,powerZonesForTrack} from '../js/sim/track.js';
import {isExtendedEvolutionRace} from '../js/sim/augment.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {ag07StartReactionEnabled,carryAG07RaceOptions} from '../js/ui/ag07-race-options.js';

const data=file=>JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url))).tracks;
const practice=data('ag07-courses.json'),harbor=buildTrack(data('tracks.json')['harbor-ring']);
const expected=(catalog30,stage4,practice,catalogSize,evolution=catalog30,extendedEvolution=evolution,synergy=catalog30)=>({catalog30,stage4,practice,catalogSize,evolution,extendedEvolution,synergy});
function route(course,track,query='',ag07Ready=true,ag07Route=true){
  return ag07CatalogRoute({params:new URLSearchParams(query),track,course,ag07Ready,ag07Route});
}
test('Harbor defaults to 30, keeps older links, and fails closed through supported fallbacks',()=>{
  assert.ok(isStage4Harbor(harbor));
  assert.ok(isCatalog30Track(harbor));
  for(const query of ['','catalog=30','catalog=30&stage4=1','cam=tcam&rear=0&sound=0&stewards=trial']){
    assert.deepEqual(route('harbor-ring',harbor,query),expected(true,false,false,30));
  }
  assert.deepEqual(route('harbor-ring',harbor,'evolution=0'),expected(true,false,false,30,false));
  assert.deepEqual(route('harbor-ring',harbor,'evolution=1'),expected(true,false,false,30,true,false));
  for(const query of ['catalog=20','stage4=1','catalog=20&stage4=1','catalog=unknown','catalog=20&evolution=1']){
    assert.deepEqual(route('harbor-ring',harbor,query),expected(false,true,false,20));
  }
  for(const query of ['stage4=0','catalog=20&stage4=0','catalog=30&stage4=0','catalog=30&stage4=no']){
    assert.deepEqual(route('harbor-ring',harbor,query),expected(false,false,false,17));
  }
  assert.deepEqual(route('harbor-ring',harbor,'',false),expected(false,false,false,17));
  assert.deepEqual(route('harbor-ring',harbor,'catalog=30',true,false),expected(false,false,false,17));
});
test('all nine exact courses default to 29 without L05; comparison/failure stays practice',()=>{
  assert.equal(Object.keys(practice).length,9);
  for(const [id,def] of Object.entries(practice)){
    const track=buildTrack(def);
    assert.ok(isCatalog30Track(track),id);
    assert.equal(isStage4Harbor(track),false,id);
    assert.equal(powerZonesForTrack(track),null,id);
    for(const query of ['','catalog=30','catalog=30&stage4=1']){
      assert.deepEqual(route(id,track,query),expected(true,false,false,29),id);
    }
    assert.deepEqual(route(id,track,'evolution=0'),expected(true,false,false,29,false),id);
    assert.deepEqual(route(id,track,'evolution=1'),expected(true,false,false,29,true,false),id);
    for(const query of ['catalog=20','stage4=1','stage4=0','catalog=30&stage4=0','catalog=unknown','catalog=20&evolution=1']){
      assert.deepEqual(route(id,track,query),expected(false,false,true,0),id);
    }
    assert.deepEqual(route(id,track,'',false),expected(false,false,true,0),id);
    assert.deepEqual(route('different-route',track),expected(false,false,true,0),id);
    const injected=buildTrack({...def,l05PowerZones:[{id:'not-approved',brakeStart:100,brakeEnd:200,exitS:300}]});
    assert.deepEqual(route(id,injected),expected(false,false,true,0),id);
    const points=structuredClone(def.controlPoints);points[2][0]+=0.002;
    assert.deepEqual(route(id,buildTrack({...def,controlPoints:points})),expected(false,false,true,0),id);
  }
});
test('default route starts the eight-car engine with real 3-card player offers and 7 AI receipts',()=>{
  const tracks=[['harbor-ring',harbor],...Object.entries(practice).map(([id,def])=>[id,buildTrack(def)])];
  let harborL05=false;
  for(const [id,track] of tracks){
    for(const selectionSeed of [1,2,3,7,9,19,59,79,2718,33333]){
      const {catalog30,stage4,evolution,extendedEvolution,synergy,practice:ordinaryPractice}=route(id,track);
      const drive=createRaceLoop(track,{selectionSeed,catalog30,stage4,evolution,extendedEvolution,enableSynergy:synergy?enableSynergies:null,
        selectAugments:!ordinaryPractice,selectOpponentAugments:!ordinaryPractice});
      const player=drive.selection.snapshot(),ai=opponentAugmentReport(drive.race);
      assert.equal(drive.race.cars.length,8);
      assert.equal(isExtendedEvolutionRace(drive.race),true,id);
      assert.ok(drive.race.cars.every(car=>synergyRaceView(drive.race,car.id)?.finished===false),id);
      assert.equal(drive.race.tick,0);
      assert.equal(player.offer.lap,1);
      assert.equal(new Set(player.offer.candidates).size,3,id);
      assert.equal(ai.receipts.length,7);
      assert.deepEqual(player.tierOrder,ai.tierOrder);
      const l05=player.offer.candidates.includes('L05')||ai.receipts.some(x=>x.cardId==='L05');
      if(id==='harbor-ring')harborL05||=l05;
      else assert.equal(l05,false,id);
    }
  }
  assert.equal(harborL05,true,'harbor legal L05 remains available');
});

test('candidate defaults and explicit old/full comparisons remain separate across all 10 course links',()=>{
 for(const [id,track] of [['harbor-ring',harbor],...Object.entries(practice).map(([id,x])=>[id,buildTrack(x)])]){
   const base=route(id,track);
   assert.equal(base.synergy,true,id);assert.equal(base.extendedEvolution,true,id);
   const raw=new URLSearchParams('evolution=base&synergy=0&start=1&seasonSeed=19');
   const kept=new URLSearchParams();
   carryAG07RaceOptions(raw,kept);
   assert.equal(String(kept),'evolution=base&synergy=0&start=1');
   const old=route(id,track,String(kept));
   assert.equal(old.catalogSize,base.catalogSize);assert.equal(old.evolution,true);
   assert.equal(old.extendedEvolution,false);assert.equal(old.synergy,false);
   const noEvolution=route(id,track,'evolution=0');
   assert.equal(noEvolution.evolution,false);assert.equal(noEvolution.synergy,true);
   const legacy=new URLSearchParams();
   carryAG07RaceOptions(raw,legacy,{comparison:true});
   assert.equal(String(legacy),'start=1');
 }
});


test('approved ordinary AG07 route enables pure reaction by default across all ten courses',()=>{
  for(const [id,track] of [['harbor-ring',harbor],...Object.entries(practice).map(([id,x])=>[id,buildTrack(x)])]){
    const defaults=route(id,track);
    const options={ag07Ready:true,catalog30:defaults.catalog30};
    assert.equal(ag07StartReactionEnabled(new URLSearchParams(),options),true,id);
    assert.equal(ag07StartReactionEnabled(new URLSearchParams('start=0'),options),false,id);
    assert.equal(ag07StartReactionEnabled(new URLSearchParams('start=1'),options),true,id);
    assert.equal(ag07StartReactionEnabled(new URLSearchParams('start=typo'),options),false,id);
    assert.ok(defaults.synergy&&defaults.extendedEvolution,id);
  }
  assert.equal(ag07StartReactionEnabled(new URLSearchParams(),{ag07Ready:true,catalog30:false}),false);
  assert.equal(ag07StartReactionEnabled(new URLSearchParams('start=1'),{ag07Ready:true,catalog30:false}),true);
  assert.equal(ag07StartReactionEnabled(new URLSearchParams('start=1'),{ag07Ready:false,catalog30:true}),false);
});

test('Legendary experiment is explicit, scoped to the validated deck and kept only on expanded links',async()=>{
  const {ag07LegendaryTrial}=await import('../js/ui/ag07-race-options.js');
  for(const mode of ['balance','candidate','reference']){
    const params=new URLSearchParams({legendary:mode}),expanded=new URLSearchParams(),old=new URLSearchParams();
    assert.equal(ag07LegendaryTrial(params,true),mode);
    assert.equal(ag07LegendaryTrial(params,false),null);
    carryAG07RaceOptions(params,expanded);
    carryAG07RaceOptions(params,old,{comparison:true});
    assert.equal(expanded.get('legendary'),mode);
    assert.equal(old.has('legendary'),false);
  }
  for(const value of [null,'0','1','Candidate','unknown']){
    const params=value===null?new URLSearchParams():new URLSearchParams({legendary:value});
    assert.equal(ag07LegendaryTrial(params,true),null);
  }
});

test('Both Legendary trial marks are distinct, local and self-contained',()=>{
  const load=id=>readFileSync(new URL('../art/ag07/legendary-trial-icons/augment-'+id+'.svg',import.meta.url),'utf8');
  assert.notEqual(load('l12'),load('l13'));
  for(const id of ['l12','l13']){
    const svg=load(id).replace('xmlns="http://www.w3.org/2000/svg"','');
    assert.match(svg,/viewBox="0 0 32 32"/);
    assert.doesNotMatch(svg,/<script|<foreignObject|https?:|\b(?:href|src)=/i);
  }
});

test('experimental release links admit exactly the same eight-car courses as the default',async()=>{
  const {ag07LegendaryTrial}=await import('../js/ui/ag07-race-options.js');
  for(const [course,track] of [['harbor-ring',harbor],...Object.entries(practice).map(([id,def])=>[id,buildTrack(def)])]){
    for(const mode of ['balance','reference','candidate']){
      const query='legendary='+mode, catalog=route(course,track,query);
      const legendaryTrial=ag07LegendaryTrial(new URLSearchParams(query),catalog.catalog30);
      const d=createRaceLoop(track,{catalog30:catalog.catalog30,legendaryTrial,selectionSeed:10,
        selectAugments:true,selectOpponentAugments:true,evolution:true,extendedEvolution:true,enableSynergy:enableSynergies});
      assert.equal(d.race.legendaryTrial,mode,course);
      assert.equal(d.selection.snapshot().offer.candidates.length,3,course);
      assert.equal(opponentAugmentReport(d.race).receipts.length,7,course);
    }
  }
});

test('factor comparisons are opt-in on the same candidate pool and reach the course chooser',async()=>{
  const {ag07LegendaryTrial,ag07LegendaryOverrides}=await import('../js/ui/ag07-race-options.js');
  const source=new URLSearchParams('legendary=candidate&l04=c&l08=17');
  const mode=ag07LegendaryTrial(source,true);
  assert.deepEqual(ag07LegendaryOverrides(source,mode),{l04:'c',l08:'17'});
  assert.equal(ag07LegendaryOverrides(source,ag07LegendaryTrial(source,false)),null);
  const normal=new URLSearchParams(),legacy=new URLSearchParams();
  carryAG07RaceOptions(source,normal);carryAG07RaceOptions(source,legacy,{comparison:true});
  assert.equal(String(normal),'legendary=candidate&l04=c&l08=17');
  assert.equal(String(legacy),'');
  assert.equal(ag07LegendaryOverrides(new URLSearchParams('l04=b&l04=c&l08=-17'),mode),null);
  assert.deepEqual(ag07LegendaryOverrides(new URLSearchParams('l04=X&l08=20'),mode),{l08:'20'});
  for(const other of ['balance','reference',null])
    assert.equal(ag07LegendaryOverrides(source,other),null);
});
