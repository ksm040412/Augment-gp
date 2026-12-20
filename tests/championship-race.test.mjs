import assert from 'node:assert/strict';
import test from 'node:test';
import {createChampionship,upcomingChampionshipRace,recordChampionshipResult} from '../js/sim/championship.js';
import {saveChampionship} from '../js/ui/championship-storage.js';
import {admitChampionshipRace,championshipRaceHref,qualifyingChampionshipRuntime,championshipFinisher} from '../js/ui/championship-race.js';

const slot=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const points=[10,8,6,5,4,3,2,1];
const fixture=()=>({pointsTotal:39,entries:points.map((points,i)=>({carId:'car-'+i,rank:i+1,points,
  finishTime:400+i,elapsedTime:395+i,bestLap:35,augments:['C01','C03','R01','R02']}))});
const qs=s=>new URL(championshipRaceHref(s),'https://game.invalid/Augment-gp/').searchParams;
function setup(){
  const s=createChampionship({id:'route-test',seed:93,difficulty:'hard'}), storage=slot();
  assert.ok(saveChampionship(s,{storage}).ok); return {s,storage};
}
test('official season description is bound to save, isolated from a free race',()=>{
  const {s,storage}=setup(),p=qs(s),a=admitChampionshipRace(p,{storage});
  assert.equal(a.kind,'race');assert.deepEqual(a.round,upcomingChampionshipRace(s));
  assert.equal(admitChampionshipRace(new URLSearchParams('view=3d&race=1'),{storage:{getItem(){throw Error();}}}).kind,'single');
  for(const [k,v] of Object.entries({season:'different',diff:'easy',round:'2',track:'meridian-gp',seasonSeed:'94',launchSeed:'0',seasonRound:'0',legendary:'0',damage:'0',damagetest:'severe',cam:'tour',mock:'8',art:'classic',start:'0',view:'2d',race:'0'})){
    const b=new URLSearchParams(p);b.set(k,v);
    assert.equal(admitChampionshipRace(b,{storage}).kind,'rejected',k);
  }
  const dupe=new URLSearchParams(p);dupe.append('season',s.id);assert.equal(admitChampionshipRace(dupe,{storage}).kind,'rejected');
  const camera=new URLSearchParams(p);camera.set('cam','cockpit');assert.equal(admitChampionshipRace(camera,{storage}).kind,'race');
  assert.equal(admitChampionshipRace(p,{storage:slot()}).kind,'rejected');
});
test('reload of an archived race returns its saved result, pending next round changes only its round streams',()=>{
  const {s,storage}=setup(),next=recordChampionshipResult(s,{round:1,trackId:'harbor-ring',result:fixture()});
  assert.ok(saveChampionship(next,{storage,expectedState:s}).ok);
  const replay=admitChampionshipRace(qs(s),{storage});assert.equal(replay.kind,'archived');assert.match(replay.href,/result=1/);
  const a=admitChampionshipRace(qs(next),{storage});
  assert.equal(a.kind,'race');assert.equal(a.round.round,2);assert.equal(a.round.trackId,'aero-field');
  assert.equal(a.round.seasonSeed,s.seed);assert.notEqual(a.round.raceSeed,upcomingChampionshipRace(s).raceSeed);
});
test('partial cached gameplay or test controller cannot be classified as an official season race',async()=>{
  const {s,storage}=setup(),a=admitChampionshipRace(qs(s),{storage});
  const cars=Array.from({length:8},(_,i)=>({id:'car-'+i,isPlayer:i===0,slot:i===0?8:i,driver:{type:i===0?'human':'ai'}}));
  const race={cars,byId:Object.fromEntries(cars.map(c=>[c.id,c])),seed:a.round.raceSeed,laps:10,tick:0,launchReaction:{},finishOrder:[]};
  const profile={race,ag07:true,trackId:'harbor-ring',fullCatalog:true,cardCount:32,legendary:'integrated',synergy:true,
    extendedEvolution:true,damage:'guard',recovery:'both',stewarding:false,launchSeed:a.round.launchSeed,selection:true,opponentSelection:true};
  assert.equal(qualifyingChampionshipRuntime(a,profile),true);
  for(const [k,v] of Object.entries({ag07:false,trackId:'aero-field',fullCatalog:false,cardCount:30,legendary:null,
    synergy:false,extendedEvolution:false,damage:'soft',recovery:'off',stewarding:true,launchSeed:0,selection:false,opponentSelection:false})){
    assert.equal(qualifyingChampionshipRuntime(a,{...profile,[k]:v}),false,k);
  }
  for(const drift of [{laps:1},{tick:120},{seed:1},{launchReaction:null}])
    assert.equal(qualifyingChampionshipRuntime(a,{...profile,race:{...race,...drift}}),false);
  const finish=championshipFinisher(a,profile);
  assert.equal((await finish(null)).ok,false);
  assert.equal((await finish(fixture())).ok,false,'a synthetic 8-entry object is not an engine result');
  cars[0].driver={type:'ai'};
  assert.equal(qualifyingChampionshipRuntime(a,profile),false);
});
