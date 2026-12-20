// Compare each explicit standalone arm with the unchanged championship path.
// Optional historical parity: AGP_V1_REFERENCE=/path/to/pristine/ac1386e node --test <this file>
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resolveAg07AiPolicy} from '../js/ui/ag07-ai-route.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {CHAMPIONSHIP_SCHEDULE,createChampionship} from '../js/sim/championship.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {goTickOf,raceView} from '../js/sim/race.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {raceStyles} from '../js/ui/race-setup.js';

const modes=['competition-v1','competition-v2','competition-v2-personality','competition-v2-blend'];
const read=(params,flags={})=>resolveAg07AiPolicy(typeof params==='string'?new URLSearchParams(params):params,{ag07Ready:true,...flags});
const canon=x=>JSON.parse(JSON.stringify(x,(k,v)=>['raceId','offerId'].includes(k)?undefined:v));

test('all four versioned IDs opt in individually; ambiguity, unknown IDs or fallbacks never do',()=>{
  for(const policy of modes){
    const q='ai='+policy;
    assert.equal(read(q),policy);
    for(const flags of [{ag07Ready:false},{practice:true},{seasonRoute:true}]){
      assert.equal(read(q,flags),'legacy');
    }
    for(const second of ['legacy','',...modes]){
      assert.equal(read(q+'&ai='+second),'legacy');
      assert.equal(read('ai='+second+'&'+q),'legacy');
    }
  }
  for(const q of ['', 'ai=', 'ai=legacy','ai=2','ai=experimental','ai=competition-v99','ai=COMPETITION-V2',
    'ai=competition-v2%20','ai=constructor','ai=__proto__']){
    assert.equal(read(q),'legacy',q);
  }
});

test('a real saved season remains on legacy; injected trial IDs are rejected without reading or changing it',()=>{
  const data=new Map();let reads=0;
  const storage={getItem(k){reads++;return data.get(k)??null;},setItem(k,v){data.set(k,String(v));},removeItem(k){data.delete(k);}};
  const season=createChampionship({seed:730183,difficulty:'normal',id:'ai-v2-admission-qa'});
  assert.ok(saveChampionship(season,{storage,expectedState:null}).ok);
  const params=new URL(championshipRaceHref(season,readChampionship(storage).branchId),'https://fixture.invalid/Augment-gp/').searchParams;
  assert.equal(read(params),'legacy');
  assert.equal(admitChampionshipRace(params,{storage}).kind,'race');
  const before=[...data],initialReads=reads;
  for(const mode of modes){
    const modified=new URLSearchParams(params);modified.set('ai',mode);
    assert.equal(read(modified),'legacy',mode);
    assert.equal(admitChampionshipRace(modified,{storage}).kind,'rejected',mode);
    for(const field of ['season','seasonRound']){
      assert.equal(read('ai='+mode+'&'+field+'='),'legacy',mode+' '+field);
    }
  }
  assert.deepEqual([...data],before);
  assert.equal(reads,initialReads);
});

const options={seed:91421,styles:raceStyles(),selectAugments:true,selectOpponentAugments:true,catalog30:true,
  legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'}};
function equip(d){
  const s=d.selection.snapshot();assert.equal(s.offer.lap,1);
  assert.equal(new Set(s.offer.candidates).size,3);
  assert.ok(d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
}
test('only seven rival drivers change on each arm; first offer, initial AI choices and RNG agree; saves denied',()=>{
  const track=courseTrack('harbor-ring'),stock=createRaceLoop(track,options);
  assert.equal(stock.aiPolicy,'legacy');assert.ok(stock.enableLapCheckpoints().snapshot().rules);
  const offer=stock.selection.snapshot().offer.candidates,ai=canon(opponentAugmentReport(stock.race));
  for(const aiPolicy of modes){
    const d=createRaceLoop(track,{...options,aiPolicy,aiDifficulty:'normal'});
    assert.equal(d.aiPolicy,aiPolicy);
    assert.equal(d.race.cars.filter(c=>c.driver.type==='ai'&&c.driver.policy===aiPolicy).length,7);
    assert.equal(d.race.byId[d.carId].driver.type,'human');
    assert.notEqual(d.race.byId[d.carId].driver.policy,aiPolicy);
    assert.deepEqual(d.selection.snapshot().offer.candidates,offer);
    assert.deepEqual(canon(opponentAugmentReport(d.race)),ai);
    assert.equal(d.race.aiRng.state,stock.race.aiRng.state);
    let writes=0;
    assert.throws(()=>d.enableLapCheckpoints({onCheckpoint(){writes++;}}),/checkpoint/i);
    assert.equal(writes,0);assert.equal(d.race.tick,0);
  }
  for(const aiPolicy of ['','competition-v99','constructor','__proto__']){
    assert.throws(()=>createRaceLoop(track,{...options,aiPolicy}),RangeError);
  }
});

test('all ten roster tracks open an actual first offer and tick on each of the three v2 trial arms',()=>{
  assert.equal(new Set(CHAMPIONSHIP_SCHEDULE).size,10);
  for(const course of CHAMPIONSHIP_SCHEDULE){
    const track=courseTrack(course);
    for(const aiPolicy of modes.slice(1)){
      const params=new URLSearchParams({view:'3d',race:'1',track:course,ai:aiPolicy});
      const flags=ag07CatalogRoute({params,course,track,ag07Ready:true,ag07Route:true});
      assert.equal(flags.practice,false,course);
      assert.ok(flags.catalog30,course);
      const d=createRaceLoop(track,{...options,aiPolicy:read(params,{practice:flags.practice}),aiDifficulty:'normal',
        stage4:flags.stage4,catalog30:flags.catalog30,evolution:flags.evolution,extendedEvolution:flags.extendedEvolution});
      assert.equal(d.race.cars.filter(c=>c.driver.policy===aiPolicy).length,7,course);
      const ai=opponentAugmentReport(d.race);
      assert.deepEqual(ai.errors,[],course);assert.equal(ai.receipts.length,7,course);
      equip(d);
      d.frame(0,true,true);d.frame(1000/60,true,true);assert.equal(d.race.tick,1,course);
      assert.ok(raceView(d.race).cars.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y)),course);
    }
  }
});

if(process.env.AGP_V1_REFERENCE){
  test('competition-v1: actual inputs, plans and positions match the previous v1 checkout',async()=>{
    const root=pathToFileURL(resolve(process.env.AGP_V1_REFERENCE)+sep);
    assert.notEqual(root.href,new URL('../',import.meta.url).href,'reference must be an untouched ac1386e checkout');
    const [oldRace,oldLoop,oldTrack]=await Promise.all(['js/sim/race.js','js/sim/race-loop.js','tools/find-synergy-seeds.mjs']
      .map(p=>import(new URL(p,root))));
    const cfg={...options,aiPolicy:'competition-v1',aiDifficulty:'normal'};
    const a=oldLoop.createRaceLoop(oldTrack.courseTrack('harbor-ring'),cfg),b=createRaceLoop(courseTrack('harbor-ring'),cfg);
    assert.deepEqual(a.selection.snapshot().offer.candidates,b.selection.snapshot().offer.candidates);
    for(const d of [a,b]){equip(d);d.frame(0,true,true);}
    const go=goTickOf(a.race.lights);assert.equal(go,goTickOf(b.race.lights));
    for(let i=1;i<=go+600;i++){
      const f={steer:i>go+320?-0.07:0,throttle:i>go+13?1:0,brake:i>go+400&&i<go+420?1:0};
      for(const d of [a,b]){d.setInput(f);d.frame(i*1000/60,true,true);}
      assert.equal(b.race.tick,i);
      assert.deepEqual(raceView(b.race),oldRace.raceView(a.race),'v1 motion at tick '+i);
      assert.deepEqual(b.race.cars.map(c=>c.driver.plan),a.race.cars.map(c=>c.driver.plan),'v1 driver plans at tick '+i);
      assert.equal(b.race.aiRng.state,a.race.aiRng.state);
    }
    assert.ok(raceView(b.race).cars.some(c=>!c.isPlayer&&c.speed>1));
  });
}
