import test from 'node:test';
import assert from 'node:assert/strict';
import {CAREER_KEY,readCareer,mergeCareerReceipts,refreshCareerAchievements,equipCareerAwards,acknowledgeCareerAwards,
 exportCareerCode,previewCareerImport,commitCareerImport,resetCareer} from '../js/ui/career-storage.js?v=helmet4';
import {careerView} from '../js/sim/career.js';
import {ACHIEVEMENTS,CAREER_TITLES} from '../js/sim/career-achievements.js?v=helmet4';
const mem=()=>{
 const m=new Map();
 return {deny:false,getItem:k=>m.get(k)??null,setItem(k,v){if(this.deny)throw Error('quota');m.set(k,v);}};
};
const event=(runId='run-first',rank=1)=>({
 runId,round:1,trackId:'harbor-ring',difficulty:'normal',rank,points:[10,8,6,5,4,3,2,1][rank-1],
 elapsedMs:400000,bestLapMs:39000,fastestLap:true,augments:['C01','C03','C06','L02'],overtakes:10,
 recordVersion:'awards-qa',final:null,branchId:'branch-one',
});
const receipt=(e,epoch='initial-v1')=>({event:e,epoch,verified:true});
const reset=(s)=>resetCareer({storage:s,expectedRaw:readCareer(s).raw,confirmed:true,confirmText:'커리어 초기화'});
const titleFor=id=>CAREER_TITLES.find(t=>t.achievementId===id)?.id;

test('official race classifies and retro projection is idempotent; unchanged XP',async()=>{
 const s=mem(),first=event();
 const out=await mergeCareerReceipts([receipt(first)],{storage:s});
 assert.equal(out.accepted,1);assert.ok(out.newlyEarned.includes('a01'));assert.ok(out.newlyEarned.includes('a18'));
 assert.ok(out.newlyEarned.length>1);
 assert.equal(careerView(out.data.events,out.data.nickname).progress.totalXp,253);
 const again=await mergeCareerReceipts([receipt(first)],{storage:s});
 assert.equal(again.duplicates,1);assert.deepEqual(again.newlyEarned,[]);
 assert.deepEqual((await refreshCareerAchievements({storage:s})).newlyEarned,[]);
 const opts={epoch:out.data.epoch,storage:s};
 const claims=await Promise.all([acknowledgeCareerAwards(out.newlyEarned,opts),acknowledgeCareerAwards(out.newlyEarned,opts)]);
 assert.equal(claims[0].acknowledged.length+claims[1].acknowledged.length,out.newlyEarned.length);
 assert.equal(readCareer(s).data.events.length,1);
});

test('old ledger: one summary for historical data, no new XP, unconfirmed rows do not count',async()=>{
 const s=mem(),future=receipt(event('unconfirmed'),null);
 future.witness=null;delete future.verified;
 s.setItem(CAREER_KEY,JSON.stringify({version:1,epoch:'initial-v1',nickname:'루키 드라이버',events:[event()]}));
 const result=await mergeCareerReceipts([future],{storage:s});
 assert.deepEqual(result.heldIndices,[0]);assert.equal(result.data.events.length,1);
 const backfill=await refreshCareerAchievements({storage:s});
 assert.ok(backfill.newlyEarned.includes('a01'));assert.equal(backfill.data.events.length,1);
 assert.equal(careerView(backfill.data.events).progress.totalXp,253);
 assert.deepEqual((await refreshCareerAchievements({storage:s})).newlyEarned,[]);
});

test('atomic failure/retry, locked equipment, ordered badges, stale tabs, reset boundary',async()=>{
 const s=mem(),r=receipt(event());
 s.deny=true;assert.equal((await mergeCareerReceipts([r],{storage:s})).ok,false);assert.equal(s.getItem(CAREER_KEY),null);
 s.deny=false;assert.equal((await mergeCareerReceipts([r],{storage:s})).accepted,1);
 const a=readCareer(s),p=(title,badges,expectedRaw=a.raw)=>equipCareerAwards({title,badges},{storage:s,expectedRaw});
 assert.equal((await p(titleFor('a30'),['a01'])).ok,false);assert.equal((await p('rookie',['a01','a01'])).ok,false);
 assert.equal((await p(null,['a30'])).ok,false);assert.equal((await p('rookie',['a01','a07','a08','a13'])).ok,false);
 assert.equal(s.getItem(CAREER_KEY),a.raw);
 const worn=await p(titleFor('a07'),'a18 a01 a13'.split(' '));
 assert.ok(worn.ok);assert.deepEqual(readCareer(s).data.achievements.badges,['a18','a01','a13']);
 assert.equal((await p(null,[])).code,'conflict');
 const cleared=await p(null,['a13','a01'],worn.raw);assert.ok(cleared.ok);assert.equal(cleared.data.achievements.title,null);
 assert.deepEqual(cleared.data.achievements.badges,['a13','a01']);
 const restarted=await reset(s);assert.ok(restarted.ok);assert.deepEqual(restarted.data.achievements,{earned:[],recent:[],title:'rookie',badges:[],seen:[],retro:[]});
 assert.equal((await mergeCareerReceipts([r],{storage:s})).stale,1);
 assert.equal((await acknowledgeCareerAwards(['a01'],{storage:s,epoch:a.data.epoch})).code,'conflict');
});

test('backup round-trip keeps valid badges and title in an empty profile without repeat grants',async()=>{
 const s=mem(),t=mem();
 const r=await mergeCareerReceipts([receipt(event())],{storage:s});
 const p=await equipCareerAwards({title:null,badges:['a18','a13','a01']},{storage:s,expectedRaw:r.raw});assert.ok(p.ok);
 const copy=exportCareerCode(s),preview=previewCareerImport(copy,{storage:t});
 assert.ok(preview.ok);assert.equal(preview.summary.added,1);
 const loaded=await commitCareerImport(preview.token,{storage:t,confirmed:true});
 assert.ok(loaded.ok);assert.deepEqual(loaded.data.achievements.badges,['a18','a13','a01']);assert.equal(loaded.data.achievements.title,null);
 assert.equal((await mergeCareerReceipts([receipt(event())],{storage:t})).duplicates,1);
 assert.equal(careerView(loaded.data.events).progress.totalXp,253);
});

test('future award IDs round-trip without making them wearable in this build',async()=>{
 const s=mem(),old={version:1,epoch:'initial-v1',nickname:'루키 드라이버',events:[event()],
   achievements:{earned:['a199'],recent:['a199'],title:'rookie',badges:[],seen:[],retro:[]}};
 s.setItem(CAREER_KEY,JSON.stringify(old));
 const updated=await refreshCareerAchievements({storage:s});
 assert.ok(updated.data.achievements.earned.includes('a199'));
 assert.equal((await equipCareerAwards({title:'title-a199',badges:[]},{storage:s,expectedRaw:updated.raw})).code,'invalid');
 assert.equal(ACHIEVEMENTS.length,30);
});

test('v1 ledger migrates atomically to the current ledger, retaining the official events and namespace',async()=>{
 const s=mem(),e=event();
 const old={version:1,epoch:'initial-v1',nickname:'루키 드라이버',events:[e]};
 s.setItem(CAREER_KEY,JSON.stringify(old));
 const before=readCareer(s);
 assert.ok(before.ok);assert.equal(JSON.parse(before.raw).version,1);
 const r=await refreshCareerAchievements({storage:s});
 assert.ok(r.ok);assert.equal(JSON.parse(r.raw).version,4);
 assert.deepEqual(r.data.events,before.data.events);assert.ok(r.data.achievements.earned.includes('a01'));
 const oldBackup='AGPC1.'+Buffer.from(JSON.stringify(old)).toString('base64'),t=mem();
 const preview=previewCareerImport(oldBackup,{storage:t});
 assert.ok(preview.ok);
 assert.equal((await commitCareerImport(preview.token,{storage:t,confirmed:true} )).data.version,4);
});
