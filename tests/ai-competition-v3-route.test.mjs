// Public trial admission and actual race entry, not a browser or balance benchmark.
// Optional: AGP_AI_PREVIOUS=/path/to/pristine/ffaa08c node --test <this file>
import assert from 'node:assert/strict';
import test from 'node:test';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {resolveAg07AiPolicy} from '../js/ui/ag07-ai-route.js';
import {TRIAL_AI_POLICIES} from '../js/sim/ai-policy.js';
import {CHAMPIONSHIP_SCHEDULE,createChampionship} from '../js/sim/championship.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref} from '../js/ui/championship-race.js';

const oldModes=['legacy','competition-v1','competition-v2','competition-v2-personality','competition-v2-blend'];
const trialV3=['competition-v3-release','competition-v3-hold'];
const harbor='harbor-ring';
const canonical=x=>JSON.parse(JSON.stringify(x,(k,v)=>['raceId','offerId'].includes(k)?undefined:v));
const search=(track=harbor,ai='legacy')=>new URLSearchParams({view:'3d',race:'1',art:'ag07',track,ai,diff:'normal',
  round:'3',seasonSeed:'43921',launchSeed:'59'});
const admit=(q,flags={})=>resolveAg07AiPolicy(q,{ag07Ready:true,...flags});
const here=new URL('../',import.meta.url);
const load=async root=>Object.assign({},...await Promise.all([
  'tools/find-synergy-seeds.mjs','js/ui/race-setup.js','js/ui/ag07-launch.js','js/ui/ag07-catalog-route.js','js/ui/ag07-race-options.js',
  'js/sim/race-loop.js','js/sim/race.js','js/sim/ai.js','js/sim/contact.js','js/sim/session.js','js/sim/opponent-augments.js',
  'js/sim/synergy-runtime.js','js/sim/damage.js','js/sim/damage-recovery.js',
].map(p=>import(new URL(p,root)))));
const current=await load(here);
function build(m,course,policy){
  const params=search(course,policy),track=m.courseTrack(course),grid=m.raceGridSettings(params),setup=m.parseRaceSetup(params),launch=m.ag07LaunchPlan(params,null);
  const flags=m.ag07CatalogRoute({params,track,course,ag07Ready:true,ag07Route:true});
  const preset=m.ag07OfficialLegendaryPreset(params,flags.catalog30);
  assert.ok(flags.catalog30,course);
  assert.equal(flags.practice,false,course);
  const drive=m.createRaceLoop(track,{carId:'car-0',aiPolicy:policy,aiDifficulty:setup.difficulty,seed:1,
    order:grid.order,paces:m.racePaces(setup),styles:m.raceStyles(),lights:launch.lights,
    selectAugments:true,selectOpponentAugments:true,catalog30:flags.catalog30,stage4:flags.stage4,
    selectionSeed:m.raceCardSeed(grid.seasonSeed,setup.round,launch.seed),legendaryTrial:'candidate',
    legendaryOverrides:m.ag07LegendaryOverrides(params,'candidate',preset),evolution:flags.evolution,
    extendedEvolution:flags.extendedEvolution,enableSynergy:m.enableSynergies,
    startReaction:{seed:launch.seed,difficulty:setup.difficulty}});
  const {race}=drive;
  assert.ok(m.enableDamage(race,m.damageTrialOptions('guard')));
  assert.ok(m.enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  return {m,track,drive,race};
}
function intro({drive,race,m}){
  const s=drive.selection.snapshot();
  assert.equal(s.offer.lap,1);assert.equal(new Set(s.offer.candidates).size,3);
  const ai=m.opponentAugmentReport(race);
  assert.deepEqual(ai.errors,[]);assert.equal(ai.receipts.length,7);
  return canonical({offer:s.offer.candidates,ai,cars:m.raceView(race).cars,lights:race.lights,hasStartReaction:!!race.launchReaction,
    rng:race.aiRng.state,launch:race.launchReaction.view(drive.carId),damage:m.serializeDamage(race),recovery:m.serializeRepair(race)});
}
function equip({drive}){
  const s=drive.selection.snapshot();
  assert.ok(drive.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
  drive.frame(0,true,true);
}
test('only exact, nonduplicate v3 aliases can select a new driver in an eligible AG07 race',()=>{
  assert.deepEqual(TRIAL_AI_POLICIES.filter(x=>x.startsWith('competition-v3')),trialV3);
  for(const policy of trialV3){
    assert.equal(admit(search(harbor,policy)),policy);
    for(const flags of [{ag07Ready:false},{practice:true},{seasonRoute:true}]){
      assert.equal(admit(search(harbor,policy),flags),'legacy');
    }
    for(const duplicate of [...oldModes,...trialV3,'','bad']){
      const params=search(harbor,policy);params.append('ai',duplicate);
      assert.equal(admit(params),'legacy');
    }
  }
  const normal=search();normal.delete('ai');assert.equal(admit(normal),'legacy');
  for(const x of [...oldModes,'competition-v3','competition-v3-prep','competition-v99','Competition-v3','competition-v3-release ','__proto__']){
    assert.equal(admit(search(harbor,x)),oldModes.includes(x)?x:'legacy',x);
  }
});
test('v3 query cannot enter, read or mutate a real season save or create a season checkpoint',()=>{
  let accesses=0;const raw=new Map(),store={
    getItem(k){++accesses;return raw.get(k)??null;},setItem(k,v){++accesses;raw.set(k,String(v));},removeItem(k){++accesses;raw.delete(k);},
  };
  const season=createChampionship({seed:43921,difficulty:'normal',id:'v3-route-check'});
  assert.ok(saveChampionship(season,{storage:store,expectedState:null}).ok);
  const p=new URL(championshipRaceHref(season,readChampionship(store).branchId),'https://fixture.invalid/Augment-gp/').searchParams;
  assert.equal(admit(p),'legacy');assert.equal(admitChampionshipRace(p,{storage:store}).kind,'race');
  const before=[...raw],beforeAccess=accesses;
  for(const policy of trialV3){
    const q=new URLSearchParams(p);q.set('ai',policy);
    assert.equal(admit(q),'legacy');assert.equal(admitChampionshipRace(q,{storage:store}).kind,'rejected');
    const x=build(current,harbor,policy);
    assert.throws(()=>x.drive.enableLapCheckpoints({onCheckpoint(){throw Error('must not write any checkpoint');}}),/checkpoint/i);
  }
  assert.equal(accesses,beforeAccess);assert.deepEqual([...raw],before);
});
test('every v3 trial arms only seven rival drivers and keeps the actual starting grid, cards, signal and rules on all ten courses',()=>{
  assert.equal(new Set(CHAMPIONSHIP_SCHEDULE).size,10);
  for(const course of CHAMPIONSHIP_SCHEDULE){
    const stock=build(current,course,'legacy'),start=intro(stock);
    for(const policy of trialV3){
      const x=build(current,course,admit(search(course,policy)));
      assert.equal(x.drive.aiPolicy,policy,course);
      assert.equal(x.race.cars.filter(c=>c.driver.type==='ai'&&c.driver.policy===policy).length,7,course);
      assert.equal(x.race.byId[x.drive.carId].driver.type,'human',course);
      assert.deepEqual(intro(x),start,course+' '+policy);
      equip(x);x.drive.frame(1000/60,true,true);
      assert.equal(x.race.tick,1,course);
      assert.equal(x.drive.selection.snapshot().owned.length,1,course);
      assert.ok(x.m.raceView(x.race).cars.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.y)),course);
    }
  }
});
if(process.env.AGP_AI_PREVIOUS){
  const reference=pathToFileURL(resolve(process.env.AGP_AI_PREVIOUS)+sep);
  assert.notEqual(reference.href,here.href,'use a pristine checkout before v3');
  for(const mode of oldModes)test('ffaa08c '+mode+' matches the v3 branch past actual GO and 600 physics ticks',async()=>{
    const previous=await load(reference),a=build(previous,harbor,mode),b=build(current,harbor,mode);
    assert.deepEqual(intro(a),intro(b));
    if(mode==='legacy'){
      const initial=a.drive.enableLapCheckpoints().snapshot(),ctl=b.drive.enableLapCheckpoints();
      assert.deepEqual(ctl.snapshot(),initial);await ctl.restore(initial);
    }
    for(const x of [a,b])equip(x);
    const go=previous.goTickOf(a.race.lights);assert.equal(go,current.goTickOf(b.race.lights));
    const pilot=previous.createAiDriver(a.drive.carId,a.track,{pace:1});
    for(let i=1;i<=go+600;i++){
      const c=a.race.byId[a.drive.carId];
      const f=pilot.next({carId:c.id,tick:i,state:previous.sessionView(c.session),lead:previous.carAhead(a.race,c),
        traffic:previous.nearbyTraffic(a.race,c)});
      const frame=i<=go+11?{...f,throttle:0}:f;
      for(const x of [a,b]){x.drive.setInput(frame);x.drive.frame(i*1000/60,true,true);assert.equal(x.race.tick,i);}
      assert.deepEqual(current.raceView(b.race),previous.raceView(a.race),'motion tick '+i);
      assert.deepEqual(b.race.cars.map(c=>c.driver.plan),a.race.cars.map(c=>c.driver.plan),'plans tick '+i);
      assert.equal(b.race.aiRng.state,a.race.aiRng.state);
    }
    assert.ok(current.raceView(b.race).cars.some(c=>!c.isPlayer&&c.speed>1));
  });
}
