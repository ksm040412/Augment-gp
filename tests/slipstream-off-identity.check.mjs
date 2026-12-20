// node tests/slipstream-off-identity.check.mjs <pristine #129 directory>
// Compare both OFF arms at each actual simulation step past race start and into traffic.
import assert from 'node:assert/strict';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=new URL('../',import.meta.url);
assert.ok(process.argv[2], 'pass an independent #129 checkout');
const reference=pathToFileURL(resolve(process.argv[2])+sep);assert.notEqual(reference.href,root.href);
async function load(dir){
  return Object.assign({},...await Promise.all(['tools/find-synergy-seeds.mjs','js/ui/race-setup.js','js/ui/ag07-launch.js',
    'js/sim/race-loop.js','js/sim/race.js','js/sim/contact.js','js/sim/ai.js','js/sim/session.js','js/sim/augment.js',
    'js/sim/synergy-runtime.js','js/sim/damage.js','js/sim/damage-recovery.js','js/sim/opponent-augments.js',
  ].map(path=>import(new URL(path,dir)))));
}
const old=await load(reference),now=await load(root),carId='car-0';
const player=({race,track},m)=>{const ai=m.createAiDriver(carId,track,{pace:1});return tick=>{
  const c=race.byId[carId],f=ai.next({carId,tick,state:m.sessionView(c.session),lead:m.carAhead(race,c),traffic:m.nearbyTraffic(race,c)});
  return tick<=m.goTickOf(race.lights)+11?{...f,throttle:0}:f;
};};
function build(m,aiPolicy,trial){
  const track=m.courseTrack('harbor-ring');
  const q=new URLSearchParams('view=3d&race=1&round=3&diff=normal&seasonSeed=43921&launchSeed=59');
  const grid=m.raceGridSettings(q),setup=m.parseRaceSetup(q),launch=m.ag07LaunchPlan(q,null);
  const d=m.createRaceLoop(track,{aiPolicy,carId,seed:1,order:grid.order,paces:m.racePaces(setup),styles:m.raceStyles(),lights:launch.lights,
    selectionSeed:m.raceCardSeed(grid.seasonSeed,setup.round,launch.seed),selectAugments:true,selectOpponentAugments:true,
    catalog30:true,legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:m.enableSynergies,
    startReaction:{seed:launch.seed,difficulty:setup.difficulty},...(trial?{slipstream:0}:{})});
  const {race}=d;
  assert.equal(race.slipstream,undefined);
  assert.ok(m.enableDamage(race,m.damageTrialOptions('guard')));
  assert.ok(m.enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  return {track,race,d};
}
function effects(m,{race,d}){
  return JSON.parse(JSON.stringify({human:d.selection.snapshot(),rivals:m.opponentAugmentReport(race).cars,
    cards:race.cars.map(c=>[m.augmentationView(race,c.id),m.synergyRaceView(race,c.id),race.launchReaction.view(c.id)]),
    damage:m.serializeDamage(race),repair:m.serializeRepair(race)},
    (k,v)=>['raceId','offerId','id','actionToken'].includes(k)&&typeof v==='string'&&v.includes(':')?undefined:v));
}
for(const policy of ['legacy','competition-v3-hold']){
  const a=build(old,policy,false),b=build(now,policy,true);
  const pilot=player(a,old);
  for(const x of [a,b]){
    const s=x.d.selection.snapshot();
    assert.ok(x.d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok);
    x.d.frame(0,true,true);
  }
  const end=old.goTickOf(a.race.lights)+1800;
  let top=0;
  for(let tick=1;tick<=end;tick++){
    const f=pilot(tick);
    for(const x of [a,b]){
      x.d.setInput(f);x.d.frame(tick*1000/60,true,true);assert.equal(x.race.tick,tick);
    }
    const expected=old.raceView(a.race),actual=now.raceView(b.race);
    assert.deepEqual(actual,expected,'trajectory at '+policy+' '+tick);
    assert.deepEqual(b.race.cars.map(c=>c.driver.plan),a.race.cars.map(c=>c.driver.plan));
    assert.equal(a.race.aiRng.state,b.race.aiRng.state);
    top=Math.max(top,...actual.cars.map(c=>c.speed));
    if(tick%120===0||tick===end)assert.deepEqual(effects(old,a),effects(now,b));
  }
  assert.ok(top>120/3.6);
  console.log(JSON.stringify({policy,ticks:end,postGoTicks:1800,highestMetresPerSecond:top,AI:7,match:true}));
}
