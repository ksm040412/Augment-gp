import test from 'node:test';
import assert from 'node:assert/strict';
import {GARAGE_HELMETS} from '../js/sim/garage-helmets.js';
import {GARAGE_LIVERIES} from '../js/sim/garage-liveries.js';
import {ACHIEVEMENTS} from '../js/sim/career-achievements.js';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';
import {careerView} from '../js/sim/career.js';
import {claimGarageNotice,readGarage,equipGarageHelmet,equipGarageLivery} from '../js/ui/garage-storage.js?v=helmet4';
import {readCareer,CAREER_KEY,exportCareerCode,previewCareerImport,commitCareerImport,resetCareer,mergeCareerReceipts,
 acknowledgeCareerAwards,refreshCareerAchievements} from '../js/ui/career-storage.js?v=helmet4';
const mem=()=>{
 const m=new Map();return {fail:false,getItem:k=>m.get(k)??null,setItem(k,v){if(this.fail)throw Error('quota');m.set(k,v);}};
};
const season=Array.from({length:10},(_,i)=>({epoch:'initial-v1',verified:true,event:{
 runId:'helmet-hard',branchId:'lineage-1',round:i+1,trackId:CHAMPIONSHIP_SCHEDULE[i],difficulty:'hard',rank:1,points:10,
 elapsedMs:398000,bestLapMs:37900,fastestLap:true,augments:['C01','C03','C06','L02'],overtakes:12,recordVersion:'helmet-test',
 final:i===9?{rank:1,points:100,wins:10,podiums:10,rounds:CHAMPIONSHIP_SCHEDULE.map(trackId=>({trackId,rank:1}))}:null}}));
const view=storage=>readGarage({storage}), opt=storage=>({storage,expectedRaw:view(storage).raw});
const wear=(s,id)=>equipGarageHelmet(id,opt(s)),paint=(s,id)=>equipGarageLivery(id,opt(s));
test('all 20 helmet definitions use attainable official prerequisites and 20 × 20 independent equipment pairs',async()=>{
 assert.deepEqual(GARAGE_HELMETS.map(x=>x.tier),['basic','basic','basic','rare','rare','rare','rare','epic','epic','epic','legendary','legendary','basic','basic','rare','rare','rare','epic','legendary','legendary']);
 const goals=new Map(ACHIEVEMENTS.map(x=>[x.id,x.target]));for(const {condition:c} of GARAGE_HELMETS)if(c.type==='achievement')assert.equal(goals.get(c.achievementId),c.target);
 assert.equal(new Set(GARAGE_HELMETS.map(x=>x.id)).size,20);
 const s=mem(),starter=view(s);
 assert.deepEqual(starter.unlockedHelmets,['helmet-original','polar','midnight','helmet-bubblegum','helmet-retro-sunset']);
 for(const id of ['crown','ascension','original','bogus','__proto__'])assert.equal((await wear(s,id)).ok,false);
 assert.equal(s.getItem(CAREER_KEY),null);const earned=await mergeCareerReceipts([0,1,2].flatMap(i=>season.map(r=>({...r,event:{...r.event,runId:'helmet-hard-'+i,branchId:'lineage-'+i}}))),{storage:s});assert.equal(earned.accepted,30);
 assert.deepEqual(earned.newHelmets,GARAGE_HELMETS.filter(x=>x.condition.type!=='free').map(x=>x.id));
 const initial=readCareer(s).data,totals=careerView(initial.events);
 for(const car of GARAGE_LIVERIES){assert.ok((await paint(s,car.id)).ok);for(const helmet of GARAGE_HELMETS){
   const equipped=await wear(s,helmet.id);assert.ok(equipped.ok);
   assert.equal(equipped.equipped,car.id);assert.equal(equipped.helmetEquipped,helmet.id);
 }}
 const after=readCareer(s).data;assert.deepEqual(after.events,initial.events);assert.deepEqual(after.achievements,initial.achievements);
 assert.deepEqual(careerView(after.events),totals);
});
test('v1/v2/v3 migrate without side effects; v3 paint intact; retroactive verified helmets quietly materialized once',async()=>{
 for(const version of [1,2,3]){
   const s=mem(),x={version,epoch:'initial-v1',nickname:'기존 이름',events:season.map(x=>x.event)};
   if(version>=2)x.achievements={earned:['a07'],seen:['a07'],recent:['a07'],title:'title-a07',badges:['a07']};
   if(version===3)x.garage={equipped:'world-champion',unlocked:['world-champion'],seen:['world-champion']};
   s.setItem(CAREER_KEY,JSON.stringify(x));const raw=s.getItem(CAREER_KEY),v=view(s);
   assert.equal(s.getItem(CAREER_KEY),raw);assert.equal(v.unlockedHelmets.length,18);assert.equal(v.helmetEquipped,'helmet-original');
   const sync=await refreshCareerAchievements({storage:s});assert.ok(sync.ok);assert.equal(sync.data.version,4);
   assert.deepEqual(sync.data.events,x.events.map(i=>({...i,branchId:i.branchId})));assert.equal(sync.data.nickname,x.nickname);
   if(version>=2){assert.equal(sync.data.achievements.title,'title-a07');assert.deepEqual(sync.data.achievements.badges,['a07']);}
   if(version===3)assert.equal(view(s).equipped,'world-champion');
   assert.deepEqual(sync.data.helmets.seen,GARAGE_HELMETS.slice(3,12).map(x=>x.id));
   const twice=await refreshCareerAchievements({storage:s});assert.equal(twice.raw,sync.raw);
 }
});
test('only new accepted awards: pending, duplicate, seen, locked, reset, another tab, quota and invalid equipped ID',async()=>{
 const s=mem(),u=season[0];
 const held=await mergeCareerReceipts([{...u,epoch:null,witness:null,verified:undefined}],{storage:s});assert.deepEqual(held.heldIndices,[0]);assert.deepEqual(held.newHelmets,[]);assert.equal(view(s).unlockedHelmets.length,5);
 const one=await mergeCareerReceipts([u],{storage:s});assert.deepEqual(one.newHelmets,['redline','inferno','emerald']);assert.equal(view(s).helmetEquipped,'helmet-original');
 const seen=() => acknowledgeCareerAwards([],{storage:s,epoch:u.epoch,helmetIds:[...one.newHelmets,'crown']});
 assert.deepEqual((await seen()).acknowledgedHelmets,one.newHelmets);assert.deepEqual((await seen()).acknowledgedHelmets,[]);assert.deepEqual((await mergeCareerReceipts([u],{storage:s})).newHelmets,[]);
 const old=opt(s);assert.ok((await wear(s,'inferno')).ok);assert.equal((await equipGarageHelmet('polar',old)).code,'conflict');
 s.fail=true;const b=view(s).raw;assert.equal((await wear(s,'polar')).code,'write-failed');assert.equal(view(s).raw,b);s.fail=false;
 const bad=JSON.parse(view(s).raw);
 for(const id of ['crown','missing-helmet']){bad.helmets.equipped=id;s.setItem(CAREER_KEY,JSON.stringify(bad));assert.equal(view(s).helmetEquipped,'helmet-original');assert.equal(readCareer(s).data.helmets.equipped,'helmet-original');assert.deepEqual(view(s).data.events,one.data.events);}
 const before=opt(s);assert.ok((await resetCareer({...before,confirmed:true,confirmText:'커리어 초기화'})).ok);
 assert.equal(view(s).helmetEquipped,'helmet-original');assert.equal(view(s).unlockedHelmets.length,5);assert.equal((await equipGarageHelmet('inferno',before)).code,'conflict');
 assert.deepEqual((await mergeCareerReceipts([u],{storage:s})).newHelmets,[]);assert.deepEqual((await acknowledgeCareerAwards([],{storage:s,epoch:u.epoch,helmetIds:['inferno']})).code,'conflict');
});
test('P3 preview describes exactly the resulting car, helmet and newly available count, not all earned IDs',async()=>{
 const source=mem();await mergeCareerReceipts(season,{storage:source});await paint(source,'world-champion');await wear(source,'crown');const code=exportCareerCode(source);
 for(const [currentCar,currentHead] of [['original','helmet-original'],['carbon-black','helmet-original'],['original','midnight'],['carbon-black','midnight']]){
   const s=mem();await paint(s,currentCar);await wear(s,currentHead);const start=view(s);const p=previewCareerImport(code,{storage:s});assert.ok(p.ok);const m=p.summary;
   assert.equal(m.currentLivery,start.equipped);assert.equal(m.currentHelmet,start.helmetEquipped);
   assert.equal(m.nextLivery,currentCar==='original'?'world-champion':currentCar);assert.equal(m.nextHelmet,currentHead==='helmet-original'?'crown':currentHead);
   assert.deepEqual([m.newLiveries,m.newHelmets,m.newAppearanceCount],[13,13,26]);assert.equal(view(s).raw,start.raw);
   assert.equal((await commitCareerImport(p.token,{storage:s})).code,'unconfirmed');assert.ok((await commitCareerImport(p.token,{storage:s,confirmed:true})).ok);
   assert.deepEqual([view(s).equipped,view(s).helmetEquipped],[m.nextLivery,m.nextHelmet]);
   assert.equal(previewCareerImport(code,{storage:s}).summary.newAppearanceCount,0);
 }
 const old=mem();old.setItem(CAREER_KEY,JSON.stringify({version:1,nickname:'이전',epoch:'initial-v1',events:season.map(r=>r.event)}));
 const p=previewCareerImport(code,{storage:old});assert.equal(p.summary.newAppearanceCount,0);assert.equal(p.summary.nextHelmet,'helmet-original');
 await wear(old,'midnight');assert.equal((await commitCareerImport(p.token,{storage:old,confirmed:true})).code,'conflict');assert.equal(view(old).helmetEquipped,'midnight');
});

test('legacy v4 sees new pairs once across tabs without auto equip, including after a failed save',async()=>{
 const s=mem();
 await mergeCareerReceipts(season,{storage:s});
 await paint(s,'arctic-white');await wear(s,'polar');
 const old=readCareer(s).data;
 for(const key of ['garage','helmets'])old[key].unlocked=old[key].unlocked.slice(0,9);
 s.setItem(CAREER_KEY,JSON.stringify(old));
 const prior=view(s);
 assert.equal(prior.unlocked.length,18);
 s.fail=true;assert.equal((await claimGarageNotice(prior,{storage:s})).ok,false);s.fail=false;
 const claim=await claimGarageNotice(prior,{storage:s});
 assert.deepEqual(claim.acknowledgedLiveries,['citrus','checkered','tidal','prism']);
 assert.deepEqual(claim.acknowledgedHelmets,claim.acknowledgedLiveries.map(x=>'helmet-'+x));
 assert.equal((await claimGarageNotice(prior,{storage:s})).code,'conflict');
 assert.equal(claimGarageNotice(view(s),{storage:s}),null);
 assert.deepEqual([view(s).equipped,view(s).helmetEquipped],['arctic-white','polar']);
});

test('v0.2.83 v4 backup stays byte-identical on read; new pairs are derived on import',async()=>{
 const source=mem();await mergeCareerReceipts(season,{storage:source});await paint(source,'arctic-white');await wear(source,'polar');
 const ledger=readCareer(source).data;
 // Represent a pre-expansion v4 ledger using only the original 12 definitions.
 const originalCar=new Set(GARAGE_LIVERIES.slice(0,12).map(x=>x.id));
 const originalHelmet=new Set(GARAGE_HELMETS.slice(0,12).map(x=>x.id));
 for(const [key,ids] of [['garage',originalCar],['helmets',originalHelmet]]){
   ledger[key].unlocked=ledger[key].unlocked.filter(id=>ids.has(id));
   ledger[key].seen=ledger[key].unlocked.slice();
 }
 const raw=JSON.stringify(ledger);
 source.setItem(CAREER_KEY,raw);
 const previousCode='AGPC1.'+Buffer.from(raw,'utf8').toString('base64');
 assert.equal(exportCareerCode(source),previousCode);
 assert.equal(source.getItem(CAREER_KEY),raw);
 const target=mem(), preview=previewCareerImport(previousCode,{storage:target});assert.ok(preview.ok);
 assert.ok((await commitCareerImport(preview.token,{storage:target,confirmed:true})).ok);
 assert.deepEqual([view(target).equipped,view(target).helmetEquipped],['arctic-white','polar']);
 for(const id of ['citrus','checkered','tidal','prism']){
   assert.ok(view(target).unlocked.includes(id));assert.ok(view(target).unlockedHelmets.includes('helmet-'+id));
 }
 assert.ok((await paint(target,'prism')).ok);assert.ok((await wear(target,'helmet-prism')).ok);
 const equipped=JSON.parse(Buffer.from(exportCareerCode(target).slice(6),'base64').toString('utf8'));
 assert.equal(equipped.garage.equipped,'prism');assert.ok(equipped.garage.unlocked.includes('prism'));
 assert.equal(equipped.helmets.equipped,'helmet-prism');assert.ok(equipped.helmets.unlocked.includes('helmet-prism'));
});
