import test from 'node:test';
import assert from 'node:assert/strict';
import {GARAGE_LIVERIES} from '../js/sim/garage-liveries.js';
import {CHAMPIONSHIP_SCHEDULE,createChampionship} from '../js/sim/championship.js';
import {careerView} from '../js/sim/career.js';
import {readGarage,equipGarageLivery} from '../js/ui/garage-storage.js';
import {CAREER_KEY,readCareer,mergeCareerReceipts,acknowledgeCareerAwards,exportCareerCode,previewCareerImport,commitCareerImport,resetCareer} from '../js/ui/career-storage.js?v=helmet4';
import {saveChampionship,readChampionship} from '../js/ui/championship-storage.js?v=helmet4';
import {openChampionshipCheckpoint} from '../js/ui/championship-checkpoint.js?v=helmet4';

function memory(){
 const map=new Map();
 return {blocked:false,denied:false,getItem(k){if(this.denied)throw Error('blocked');return map.get(k)??null;},setItem(k,v){if(this.blocked)throw Error('quota');map.set(k,String(v));},removeItem(k){map.delete(k);}};
}
const clean=ids=>ids.filter(x=>GARAGE_LIVERIES.some(l=>l.id===x));
const e=(i=1,rank=1)=>({epoch:'initial-v1',verified:true,event:{
 runId:'garage-fixture',branchId:'garage-branch',round:i,trackId:CHAMPIONSHIP_SCHEDULE[i-1],difficulty:'hard',rank,
 points:[10,8,6,5,4,3,2,1][rank-1],elapsedMs:395000,bestLapMs:37000,fastestLap:true,
 augments:['C01','C03','C06','L02'],overtakes:12,recordVersion:'test-garage-v3',
 final:i===10?{rank:1,points:100,wins:10,podiums:10,rounds:CHAMPIONSHIP_SCHEDULE.map(trackId=>({trackId,rank:1}))}:null,
}});
const ids = s=>readGarage({storage:s}).unlocked;
const equip=(s,id,expectedRaw=readGarage({storage:s}).raw)=>equipGarageLivery(id,{storage:s,expectedRaw});

test('20 official livery IDs and only 5 are initially usable; locked or unknown never persist',async()=>{
 assert.equal(GARAGE_LIVERIES.length,20);assert.equal(new Set(GARAGE_LIVERIES.map(l=>l.id)).size,20);
 const s=memory();
 assert.deepEqual(ids(s),['original','arctic-white','carbon-black','bubblegum','retro-sunset']);
 const old=readGarage({storage:s});
 assert.equal((await equip(s,'world-champion')).ok,false);
 assert.equal((await equip(s,'legendary!')).ok,false);assert.equal(readGarage({storage:s}).raw,old.raw);
 assert.ok((await equip(s,'arctic-white')).ok);assert.equal(readGarage({storage:s}).equipped,'arctic-white');
 assert.equal((await equip(s,'carbon-black',old.raw)).code,'conflict');
 s.denied=true;assert.equal(readGarage({storage:s}).equipped,'original');
});

test('verified career progress unlocks 18 in one season without changing XP; one claim, no auto-equip',async()=>{
 const s=memory();
 const one=await mergeCareerReceipts([e()],{storage:s});
 assert.ok(one.ok);assert.ok(one.newLiveries.includes('solar-flare')&&one.newLiveries.includes('ghost'));
 assert.equal(readGarage({storage:s}).equipped,'original');
 const a=await acknowledgeCareerAwards(one.newlyEarned,{storage:s,epoch:'initial-v1',liveryIds:one.newLiveries});
 assert.deepEqual(a.acknowledgedLiveries,one.newLiveries);
 assert.deepEqual((await acknowledgeCareerAwards(one.newlyEarned,{storage:s,epoch:'initial-v1',liveryIds:one.newLiveries})).acknowledgedLiveries,[]);
 const events=Array.from({length:10},(_,i)=>e(i+1));const applied=await mergeCareerReceipts(events,{storage:s});
 assert.ok(applied.ok);assert.equal(applied.accepted,9);
 assert.equal(readGarage({storage:s}).unlocked.length,18);
 assert.equal(careerView(readCareer(s).data.events).progress.totalXp,careerView(events.map(r=>r.event)).progress.totalXp);
 assert.equal((await mergeCareerReceipts(events,{storage:s})).newLiveries.length,0);
 assert.equal(readGarage({storage:s}).equipped,'original');
});

test('v2 retro-claims, current backup, stale tabs, reset, and safe corrupt cosmetic fallback',async()=>{
 const s=memory(),f=memory();
 const old={version:2,epoch:'initial-v1',nickname:'승모',events:[e().event],
  achievements:{earned:['a08'],seen:['a08'],retro:[],recent:['a08'],title:'rookie',badges:['a08']}};
 s.setItem(CAREER_KEY,JSON.stringify(old));
 assert.ok(ids(s).includes('ghost'));assert.equal(readGarage({storage:s}).nickname,'승모');
 const worn=await equip(s,'ghost');assert.ok(worn.ok);assert.equal(JSON.parse(worn.raw).version,4);
 const prior=readCareer(s).data;assert.deepEqual(prior.achievements.badges,['a08']);
 const code=exportCareerCode(s);
 const preview=previewCareerImport(code,{storage:f});assert.ok(preview.ok);
 assert.ok((await commitCareerImport(preview.token,{storage:f,confirmed:true})).ok);
 assert.equal(readGarage({storage:f}).equipped,'ghost');
 const oldRaw=worn.raw;s.blocked=true;assert.equal((await equip(s,'carbon-black')).code,'write-failed');
 assert.equal(readGarage({storage:s}).equipped,'ghost');s.blocked=false;
 const reset=await resetCareer({storage:s,expectedRaw:oldRaw,confirmed:true,confirmText:'커리어 초기화'});assert.ok(reset.ok);
 assert.equal(readGarage({storage:s}).equipped,'original');assert.equal((await equip(s,'ghost',oldRaw)).ok,false);
 assert.equal((await mergeCareerReceipts([e()],{storage:s})).stale,1);
 prior.garage={equipped:'missing-asset',unlocked:['missing-asset'],seen:['missing-asset']};
 s.setItem(CAREER_KEY,JSON.stringify(prior));assert.equal(readGarage({storage:s}).equipped,'original');
 assert.equal(readCareer(s).data.events.length,1);assert.deepEqual(clean(readCareer(s).data.garage.unlocked),[]);
});

test('season lap checkpoints preserve appearance independently of subsequent tab settings',async()=>{
 const championship=memory(),access={durable:memory(),temporary:memory()};
 const s=createChampionship({id:'garage-checkpoint',seed:93,difficulty:'normal'});assert.ok(saveChampionship(s,{storage:championship}).ok);
 const state=readChampionship(championship);
 const first=openChampionshipCheckpoint(state,{access,liveryId:'crimson-edge'});
 assert.ok((await first.save({tick:5})).ok);
 const again=openChampionshipCheckpoint(state,{access,liveryId:'arctic-white'});
 assert.equal(again.initial.liveryId,'crimson-edge');
 assert.ok((await again.save({tick:10})).ok);
 assert.equal(openChampionshipCheckpoint(state,{access,liveryId:'ghost'}).initial.liveryId,'crimson-edge');
 assert.ok((await openChampionshipCheckpoint(state,{access,liveryId:'ghost'}).restart()).ok);
 const fresh=openChampionshipCheckpoint(state,{access,liveryId:'ghost'});
 assert.equal(fresh.initial.kind,'none');
 assert.ok((await fresh.save({tick:10})).ok);
 assert.equal(openChampionshipCheckpoint(state,{access}).initial.liveryId,'ghost');
});
