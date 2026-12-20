// AI-1 trial is a standalone, versioned policy, not a migration of saved seasons.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAg07AiPolicy} from '../js/ui/ag07-ai-route.js';
import {admitChampionshipRace} from '../js/ui/championship-race.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {raceView} from '../js/sim/race.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {enableSynergies} from '../js/sim/synergy-runtime.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
const params=s=>new URLSearchParams(s);
const read=(q,flags={})=>resolveAg07AiPolicy(params(q),{ag07Ready:true,...flags});
const key='ai=competition-v1';
test('only one exact, explicit version in an eligible standalone race changes the AI',()=>{
  assert.equal(read(key),'competition-v1');
  for(const q of ['', 'ai=legacy','ai=1','ai=competition','ai=competition-v99','ai=','ai=COMPETITION-V1',
    key+'&'+key,key+'&ai=legacy','ai=legacy&'+key])assert.equal(read(q),'legacy',q);
  assert.equal(read(key,{ag07Ready:false}),'legacy');
  assert.equal(resolveAg07AiPolicy(params(key)),'legacy');
  assert.equal(read(key,{practice:true}),'legacy');
});
test('season route and malformed/mixed season links cannot opt a saved game into a new policy',()=>{
  assert.equal(read(key,{seasonRoute:true}),'legacy');
  for(const q of ['season=','season=abc','seasonRound=','seasonRound=1','season=abc&seasonRound=1']){
    assert.equal(read(key+'&'+q),'legacy',q);
    assert.equal(admitChampionshipRace(params(key+'&'+q),{
      storage:{getItem(){throw Error('unsupported season link should be rejected before a save is read');}}
    }).kind,'rejected');
  }
});
const course=courseTrack('harbor-ring');
const build=(extra={})=>createRaceLoop(course,{
  seed:91421,selectAugments:true,selectOpponentAugments:true,catalog30:true,...extra
});
test('default and explicit legacy use an identical v1 checkpoint and can restore it',async()=>{
  const a=build(),b=build({aiPolicy:'legacy',aiDifficulty:'hard'});
  assert.equal(a.aiPolicy,'legacy');
  const pa=a.enableLapCheckpoints().snapshot(),other=b.enableLapCheckpoints();
  assert.deepEqual(other.snapshot(),pa);
  assert.ok(await other.restore(JSON.parse(JSON.stringify(pa))));
  assert.deepEqual(raceView(b.race),raceView(a.race));
});
test('standalone competition policy is installed on the seven AI only, without a championship writer',()=>{
  const d=build({aiPolicy:'competition-v1',aiDifficulty:'hard'});
  assert.equal(d.aiPolicy,'competition-v1');
  const rivals=d.race.cars.filter(c=>c.id!==d.carId);
  assert.equal(rivals.length,7);
  assert.ok(rivals.every(c=>c.driver.policy==='competition-v1'));
  assert.equal(d.race.byId[d.carId].driver.type,'human');
  assert.notEqual(d.race.byId[d.carId].driver.policy,'competition-v1');
  let writes=0;assert.throws(()=>d.enableLapCheckpoints({onCheckpoint(){writes++;}}),/checkpoint/i);
  assert.equal(writes,0);
  const legacy=build();assert.notEqual(legacy.race.cars.find(c=>c.id!==d.carId).driver.policy,'competition-v1');
  assert.deepEqual(d.selection.snapshot().offer.candidates,legacy.selection.snapshot().offer.candidates);
  assert.throws(()=>build({aiPolicy:'future-v2'}),RangeError);
});
test('two independent trial races produce the same eight-car tick states from the same player inputs',()=>{
  function start(){
    const d=build({aiPolicy:'competition-v1',aiDifficulty:'normal'});
    const s=d.selection.snapshot();
    assert.ok(d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
    d.frame(0,true,true);return d;
  }
  const a=start(),b=start();
  for(let i=1;i<=600;i++){
    const f={steer:0,throttle:i<250?0:1,brake:0};
    for(const d of [a,b]){d.setInput(f);d.frame(i*1000/60,true,true);}
    assert.equal(a.race.tick,i);
    assert.deepEqual(raceView(a.race),raceView(b.race));
    assert.equal(a.race.aiRng.state,b.race.aiRng.state);
  }
  assert.ok(raceView(a.race).cars.some(c=>!c.isPlayer&&c.speed>1));
});
test('all ten standalone AG07 courses open the existing integrated offer and run the first tick with seven trial AI',()=>{
  assert.equal(new Set(CHAMPIONSHIP_SCHEDULE).size,10);
  for(const course of CHAMPIONSHIP_SCHEDULE){
    const track=courseTrack(course),p=params(key+'&track='+course);
    const flags=ag07CatalogRoute({params:p,course,track,ag07Ready:true,ag07Route:true});
    assert.equal(flags.practice,false,course);assert.ok(flags.catalog30,course);
    const d=createRaceLoop(track,{aiPolicy:resolveAg07AiPolicy(p,{ag07Ready:true,practice:flags.practice}),aiDifficulty:'normal',
      seed:91421,selectAugments:true,selectOpponentAugments:true,catalog30:flags.catalog30,stage4:flags.stage4,
      evolution:flags.evolution,extendedEvolution:flags.extendedEvolution,enableSynergy:enableSynergies,
      legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'}});
    assert.equal(d.race.cars.filter(c=>c.driver.policy==='competition-v1').length,7,course);
    const ai=opponentAugmentReport(d.race),s=d.selection.snapshot();
    assert.deepEqual(ai.errors,[],course);assert.equal(ai.receipts.length,7,course);
    assert.equal(s.offer.lap,1,course);assert.equal(new Set(s.offer.candidates).size,3,course);
    assert.ok(d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok,course);
    d.frame(0,true,true);d.frame(1000/60,true,true);assert.equal(d.race.tick,1,course);
    assert.ok(raceView(d.race).cars.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y)),course);
  }
});
