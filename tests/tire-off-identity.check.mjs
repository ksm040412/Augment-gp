// Compare the unchanged official path with a pristine official source archive.
import assert from 'node:assert/strict';
import {resolve,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
assert.ok(process.argv[2],'Provide a pristine official checkout');
const base=pathToFileURL(resolve(process.argv[2])+sep),now=new URL('../',import.meta.url);
assert.notEqual(base.href,now.href);
const load=async dir=>Object.assign({},...await Promise.all([
 'tools/find-synergy-seeds.mjs','js/sim/race-loop.js','js/sim/race.js','js/sim/session.js',
 'js/sim/ai.js','js/sim/contact.js','js/sim/synergy-runtime.js','js/sim/damage.js','js/sim/damage-recovery.js',
].map(path=>import(new URL(path,dir)))));
const prior=await load(base),current=await load(now);
function make(m){
 const track=m.courseTrack('harbor-ring'),d=m.createRaceLoop(track,{seed:1,selectionSeed:19,
   selectAugments:true,selectOpponentAugments:true,catalog30:true,legendaryTrial:'candidate',
   legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:m.enableSynergies,
   startReaction:{seed:59,difficulty:'normal'}});
 m.enableDamage(d.race,m.damageTrialOptions('guard'));
 m.enableDamageRecovery(d.race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
 const cp=d.enableLapCheckpoints(), pilot=m.createAiDriver(d.carId,track,{pace:1});
 return {track,d,cp,pilot};
}
const a=make(prior),b=make(current);
assert.deepEqual(a.cp.snapshot(),b.cp.snapshot());
for(const x of [a,b]){
 const d=x.d,s=d.selection.snapshot();
 assert.equal(d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0],actionToken:s.actionToken}).ok,true);
 d.frame(0,true,true);
}
assert.deepEqual(a.cp.snapshot(),b.cp.snapshot());
const end=prior.goTickOf(a.d.race.lights)+1800;let peak=0;
for(let tick=1;tick<=end;tick++){
 const r=a.d.race,c=r.byId[a.d.carId],f=a.pilot.next({carId:c.id,tick,state:prior.sessionView(c.session),
   lead:prior.carAhead(r,c),traffic:prior.nearbyTraffic(r,c)});
 const input=tick<=prior.goTickOf(r.lights)+11?{...f,throttle:0}:f;
 for(const x of [a,b]){x.d.setInput(input);x.d.frame(tick*1000/60,true,true);assert.equal(x.d.race.tick,tick);}
 const av=prior.raceView(a.d.race),bv=current.raceView(b.d.race);
 assert.deepEqual(bv,av,'world tick '+tick);
 assert.equal(b.d.race.aiRng.state,a.d.race.aiRng.state,'rng tick '+tick);
 assert.deepEqual(b.d.race.cars.map(c=>c.driver.plan),a.d.race.cars.map(c=>c.driver.plan),'AI plan tick '+tick);
 peak=Math.max(peak,...bv.cars.map(c=>c.speed));
}
assert.ok(peak>120/3.6);
console.log(JSON.stringify({settingsAndOpeningCheckpointIdentical:true,allEightCarsPerTick:end,postGreen:1800,highestKph:peak*3.6,aiPlansAndRngIdentical:true}));
