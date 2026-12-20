// Single-race trials cannot claim real championship storage, a ledger or a replay journal.
import assert from 'node:assert/strict';
import test from 'node:test';
import {courseTrack} from '../tools/find-synergy-seeds.mjs';
import {createChampionship} from '../js/sim/championship.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {enableSlipstream} from '../js/sim/slipstream.js';
import {readChampionship,saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref,qualifyingChampionshipRuntime} from '../js/ui/championship-race.js';

function admission(){
  const bytes=new Map();let calls=0;
  const storage={getItem(k){calls++;return bytes.get(k)??null;},setItem(k,v){calls++;bytes.set(k,String(v));},removeItem(k){calls++;bytes.delete(k);}};
  const season=createChampionship({id:'slipstream-route-check',seed:43921,difficulty:'normal'});
  assert.ok(saveChampionship(season,{expectedState:null,storage}).ok);
  const q=new URL(championshipRaceHref(season,readChampionship(storage).branchId),'https://fixture.invalid/').searchParams;
  const valid=admitChampionshipRace(q,{storage});
  assert.equal(valid.kind,'race');
  return {valid,q,storage,snapshot:()=>[[...bytes],calls]};
}

test('adding trial flags to a real season URL rejects before reading either ledger or checkpoints',()=>{
  const {q,storage,snapshot}=admission(),before=snapshot();
  for(const field of ['slipstream','trialAuto']){
    for(const val of ['0','1','.15','20','bad']){
      const test=new URLSearchParams(q);test.set(field,val);
      assert.equal(admitChampionshipRace(test,{storage}).kind,'rejected');
    }
  }
  const single=new URLSearchParams('view=3d&race=1&track=harbor-ring&ai=competition-v3-hold&slipstream=1');
  assert.equal(admitChampionshipRace(single,{storage}).kind,'single');
  assert.deepEqual(snapshot(),before);
});

test('ON cannot be journalled; an OFF checkpoint cannot later enable the trial, even at tick zero',()=>{
  const track=courseTrack('harbor-ring');
  const build=slipstream=>createRaceLoop(track,{slipstream,selectAugments:true,selectOpponentAugments:true,catalog30:true});
  for(const strength of [.1,.15,.2]){
    const d=build(strength);assert.equal(d.race.slipstream.strength,strength);
    assert.throws(()=>d.enableLapCheckpoints(),/slipstream/i);
  }
  const d=build(0),cp=d.enableLapCheckpoints(),before=cp.snapshot();
  assert.equal(Object.keys(d.race).includes('slipstream'),false);
  assert.throws(()=>enableSlipstream(d.race,.15),/protected/i);
  assert.deepEqual(cp.snapshot(),before);
});

test('actual trial runtime cannot be passed to a championship scorer, even with a legitimate admission',()=>{
  const {valid,snapshot}=admission(),before=snapshot(),{round}=valid;
  const makeProfile=slipstream=>{
    const {race}=createRaceLoop(courseTrack(round.trackId),{seed:round.raceSeed,slipstream,startReaction:{seed:round.launchSeed,difficulty:'normal'}});
    return {race,ag07:true,trackId:round.trackId,fullCatalog:true,cardCount:32,legendary:'integrated',synergy:true,
      extendedEvolution:true,damage:'guard',recovery:'both',stewarding:false,launchSeed:round.launchSeed,selection:true,opponentSelection:true};
  };
  const control=makeProfile(0);
  assert.equal(qualifyingChampionshipRuntime(valid,control),true);
  const trial=makeProfile(.15);
  assert.equal(qualifyingChampionshipRuntime(valid,trial),false);
  assert.throws(()=>championshipFinisher(valid,trial),/정규 시즌/);
  assert.deepEqual(snapshot(),before);
});
