import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {ag07OfficialLegendaryPreset,ag07LegendaryPreset,ag07LegendaryTrial,ag07LegendaryOverrides,ag07StartReactionEnabled,carryAG07RaceOptions} from '../js/ui/ag07-race-options.js';
import {ag07DamagePlan} from '../js/ui/ag07-repair-route.js';
import {courseTrack,paramsFor,raceSetup} from '../tools/find-synergy-seeds.mjs';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {enableSynergies,IMPLEMENTED_SYNERGIES,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {trialCatalog,trialCard,CATALOG30_AUGMENTS} from '../js/sim/augment-catalog.js';
import {legendaryTrialOf,legendaryOverridesOf,isExtendedEvolutionRace,AUGMENT_STAT_CAPS,AUGMENT_STAT_FLOOR} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepairMode} from '../js/sim/damage-recovery.js';
const harbor='harbor-ring';
const courses=[harbor,...Object.keys(JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks)];
const pin=Object.freeze({l04:'c',l08:'17',l03:'2'}); // 규칙 2 (v0.2.94까지). 저장을 이어 갈 때 쓰므로 값이 바뀌면 안 된다
const official=Object.freeze({...pin,rules:'3'});

function launchRace({course=harbor,seasonSeed=10,query='',ag07Ready=true}={}){
 const track=courseTrack(course),params=paramsFor(course,seasonSeed);
 for(const [key,value] of new URLSearchParams(query))params.set(key,value);
 const flags=ag07CatalogRoute({params,track,course,ag07Ready,ag07Route:true});
 const preset=ag07OfficialLegendaryPreset(params,flags.catalog30);
 const mode=preset?'candidate':ag07LegendaryTrial(params,flags.catalog30),overrides=ag07LegendaryOverrides(params,mode,preset);
 const {grid,setup,launch,seed}=raceSetup(params);
 const d=createRaceLoop(track,{order:grid.order,lights:launch.lights,selectionSeed:seed,
   selectAugments:!flags.practice,selectOpponentAugments:!flags.practice,stage4:flags.stage4,catalog30:flags.catalog30,
   legendaryTrial:mode,legendaryOverrides:overrides,evolution:flags.evolution,extendedEvolution:flags.extendedEvolution,
   enableSynergy:flags.synergy?enableSynergies:null,
   startReaction:ag07StartReactionEnabled(params,{ag07Ready,catalog30:flags.catalog30})?{seed:launch.seed,difficulty:setup.difficulty}:null});
 const damage=ag07DamagePlan(params,{race:true,ag07Ready,catalog30:flags.catalog30});
 if(damage.enabled){
  assert.ok(enableDamage(d.race,damageTrialOptions(damage.profile)));
  if(damage.recovery!=='off')assert.ok(enableDamageRecovery(d.race,{mode:damage.recovery,trackLength:track.length,balance:{autoAmount:5}}));
 }
 return {d,flags,preset,mode,overrides,seed:launch.seed,damage};
}
const rules=(mode=null,overrides=null)=>[trialCard('L04',mode,overrides).effects[0],trialCard('L08',mode,overrides).effects[0]];
const numbers=(...[l04,l08])=>[l04.stats.engineAccel,l04.stats.grip,l04.durationTicks,l08.stats.brakeDecel];

test('explicit integrated and legacy cached entry retain their original route semantics',()=>{
 for(const q of ['legendary=integrated','legendary=integrated&l04=b&l08=15']){
  const p=new URLSearchParams(q);
  assert.equal(ag07LegendaryPreset(p,true),'integrated');
  // Cached previous views only call the legacy resolver. They must stay official.
  assert.equal(ag07LegendaryTrial(p,true),null);
  assert.deepEqual(ag07LegendaryOverrides(p,'candidate'),official);
  const a=new URLSearchParams(),b=new URLSearchParams();carryAG07RaceOptions(p,a);carryAG07RaceOptions(p,b,{comparison:true});
  assert.equal(String(a),'legendary=integrated');assert.equal(String(b),'');
  assert.equal(ag07LegendaryTrial(p,false),null);
 }
 assert.equal(ag07LegendaryPreset(new URLSearchParams('legendary=integrated&legendary=candidate'),true),null);
 assert.equal(ag07LegendaryTrial(new URLSearchParams('legendary=integrated&legendary=candidate'),true),null);
 for(const query of ['','legendary=candidate','legendary=balance','legendary=reference','l04=c&l08=17'])
  assert.equal(ag07LegendaryPreset(new URLSearchParams(query),true),null);
 assert.equal(launchRace({query:'legendary=integrated&catalog=20'}).mode,null);
 assert.equal(launchRace({query:'legendary=integrated',ag07Ready:false}).mode,null);
});

test('pinned values preserve official and earlier comparator definitions, and exact candidate values',()=>{
 assert.deepEqual(numbers(...rules()),[3500,-800,600,-2000]);
 assert.deepEqual(numbers(...rules('candidate')),[3500,-800,720,-1500]);
 assert.deepEqual(numbers(...rules('candidate',{l04:'a',l08:'20'})),[3500,-800,600,-2000]);
 assert.deepEqual(numbers(...rules('candidate',pin)),[4000,-800,600,-1700]);
 const all=trialCatalog(false,true,'candidate',pin);
 const prev=trialCatalog(false,true,'candidate');
 assert.equal(Object.keys(CATALOG30_AUGMENTS).length,30);
 assert.deepEqual(Object.keys(all),Object.keys(prev));assert.equal(Object.keys(all).length,32);
 assert.deepEqual(Object.keys(all).filter(id=>all[id]!==prev[id]),['L03','L04','L08']);
 assert.deepEqual(all.L12.effects[0].vmaxPerRank*7,1400);
 assert.equal(all.L12.effects[0].accelPerRank*7,2800);
 assert.equal(all.L13.effects[0].maxStacks,7);assert.equal(all.L13.effects[0].perStack*7,2100);
 assert.equal(all.L01.effects.find(e=>e.stat==='vmax').bp,1800);
 assert.equal(all.L05.effects[0].durationTicks,270);
 assert.equal(all.L06.effects[0].rewards[9].engineAccel,4000);
 assert.deepEqual([all.L09.effects[0].boostTicks,all.L09.effects[0].penaltyTicks],[1920,780]);
 for(const id of ['L02','L07'])assert.equal(all[id],CATALOG30_AUGMENTS[id]);
 assert.equal(trialCard('L03','candidate',{l04:'c',l08:'17'}),CATALOG30_AUGMENTS.L03);
 assert.deepEqual([all.L03.effects[0].maxSpend,all.L03.effects[0].holdPlace,all.L03.effects[0].stats],[2,3,{vmax:600,engineAccel:600,grip:300}]);
 assert.deepEqual(AUGMENT_STAT_CAPS,{vmax:3000,engineAccel:5000,grip:3000,brakeDecel:3000});
 assert.equal(AUGMENT_STAT_FLOOR,-2000);
});

test('all 10 circuits admit integrated AI selection with default start, damage, recovery and evolution',()=>{
 assert.equal(Object.keys(IMPLEMENTED_SYNERGIES).length,14);
 for(const course of courses){
  const {d,mode,overrides,preset,seed,damage,flags}=launchRace({course});
  assert.equal(seed,59);assert.equal(preset,'integrated');assert.equal(legendaryTrialOf(d.race),mode);
  assert.deepEqual(legendaryOverridesOf(d.race),overrides);
  assert.ok(d.race.launchReaction?.active);assert.ok(isExtendedEvolutionRace(d.race));assert.ok(flags.synergy);
  assert.deepEqual(damage,{enabled:true,profile:'guard',recovery:'both',fixture:null});
  assert.equal(readRepairMode(d.race),'both');assert.ok(d.race.cars.every(c=>synergyRaceView(d.race,c.id)));
  const offer=d.selection.snapshot().offer, receipts=opponentAugmentReport(d.race).receipts;
  assert.equal(new Set(offer.candidates).size,3);assert.equal(receipts.length,7);
  const eligible=Object.keys(trialCatalog(false,true,mode,overrides)).filter(id=>course===harbor||id!=='L05');
  assert.equal(eligible.length,course===harbor?32:31);assert.ok([...offer.candidates,...receipts.map(x=>x.cardId)].every(id=>eligible.includes(id)),course);
  assert.equal(d.confirmSelection({offerId:offer.id,cardId:offer.candidates[0]}).ok,true);
 }
 const {d}=launchRace({query:'legendary=0'});
 assert.equal(legendaryTrialOf(d.race),null);assert.equal(legendaryOverridesOf(d.race),null);
 assert.ok(d.race.launchReaction?.active);assert.equal(readRepairMode(d.race),'both');
});

test('natural Harbor seeds still offer the selected cards, without forcing a deck or re-rolling',()=>{
 for(const [seed,want] of [[10,['L12','L13']],[156,['L04']],[16,['L08']]]){
  for(const cardId of want){
   const {d}=launchRace({seasonSeed:seed});
   const offer=d.selection.snapshot().offer;
   assert.equal(offer.lap,1);
   assert.ok(offer.candidates.includes(cardId),[seed,cardId,offer.candidates].join('/'));
   assert.equal(d.confirmSelection({offerId:offer.id,cardId}).ok,true);
   assert.ok(d.selection.snapshot().owned.includes(cardId));assert.equal(d.selection.snapshot().remainingRerolls,4);
  }
 }
});

test('release defaults and comparisons are isolated, including links through the chooser',()=>{
 for(const [query,expected] of [
  ['', 'integrated'],['l04=b&l08=15','integrated'],['legendary=integrated&l04=b&l08=15','integrated'],
  ['legendary=0',null],['legendary=reference',null],['legendary=balance',null],['legendary=candidate',null],
  ['legendary=typo',null],['legendary=integrated&legendary=0',null],
 ]){
  const p=new URLSearchParams(query);
  assert.equal(ag07OfficialLegendaryPreset(p,true),expected,query);
  assert.equal(ag07OfficialLegendaryPreset(p,false),null,query);
  const a=new URLSearchParams();carryAG07RaceOptions(p,a);
  assert.equal(ag07OfficialLegendaryPreset(a,true),expected,query);
 }
 assert.equal(String((()=>{const a=new URLSearchParams();carryAG07RaceOptions(new URLSearchParams('legendary=0'),a);return a;})()),'legendary=0');
 for(const [query,expect] of [
  ['', [4000,-800,600,-1700]],['legendary=0',[3500,-800,600,-2000]],
  ['legendary=candidate',[3500,-800,720,-1500]],['legendary=candidate&l04=b&l08=20',[3500,-800,720,-2000]],
  ['legendary=integrated&l04=b&l08=15',[4000,-800,600,-1700]],
 ]){
  const {mode,overrides}=launchRace({query});
  assert.deepEqual(numbers(...rules(mode,overrides)),expect,query);
 }
 assert.equal(launchRace({query:'catalog=20'}).mode,null);
 assert.equal(launchRace({query:'stage4=0'}).mode,null);
 assert.equal(launchRace({ag07Ready:false}).mode,null);
});
