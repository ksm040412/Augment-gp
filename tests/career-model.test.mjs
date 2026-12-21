import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAMPIONSHIP_SCHEDULE as schedule } from '../js/sim/championship.js';
import { RACE_POINTS } from '../js/sim/race-results.js';
import {
  CAREER_RECORD_VERSION,DEFAULT_CAREER_NICKNAME,careerNickname,careerEvent,careerRaceId,
  careerRewardFor,careerProgress,careerView,careerRoundView,validateCareerHistory,
} from '../js/sim/career.js';

function row(i=1,options={}) {
  const {ranks=Array(10).fill(options.rank??4),...patch}=options;
  const rank=ranks[i-1];
  return {runId:'run:1',round:i,trackId:schedule[i-1],difficulty:'normal',rank,
    points:RACE_POINTS[rank-1],elapsedMs:403884,bestLapMs:36821,fastestLap:false,
    augments:['C01','R01','L01','C06'],overtakes:2,recordVersion:CAREER_RECORD_VERSION,
    final:i===10?{rank:4,points:ranks.reduce((n,r)=>n+RACE_POINTS[r-1],0),
      wins:ranks.filter(r=>r===1).length,podiums:ranks.filter(r=>r<=3).length,rounds:ranks.map((v,t)=>({trackId:schedule[t],rank:v}))}:null,...patch};
}
function season(runId,ranks=Array(10).fill(4),rank=4) {
  const list=ranks.map((_,i)=>row(i+1,{runId,ranks}));
  list.at(-1).final.rank=rank; return list;
}

test('each of eight official ranks by three difficulties: one half-up rounding, optional unique fastest lap',()=>{
  const expected={easy:[200,175,160,145,135,125,115,110],normal:[230,201,184,167,155,144,132,127],hard:[260,228,208,189,176,163,150,143]};
  for(const [difficulty,table] of Object.entries(expected)) for(let r=1;r<=8;r++) {
    const e=row(1,{rank:r,points:RACE_POINTS[r-1],difficulty,overtakes:128});
    assert.equal(careerRewardFor(e).total,table[r-1]);
    const f=careerRewardFor({...e,fastestLap:true});
    assert.equal(f.fastest,20);assert.equal(f.total,Math.floor(((100+[100,75,60,45,35,25,15,10][r-1]+20)*({easy:100,normal:115,hard:130}[difficulty])+50)/100));
    assert.deepEqual(careerRewardFor({...e,fastestLap:null,overtakes:null}),careerRewardFor({...e,overtakes:0}));
  }
});
test('new profile has no fake ranks, times, rates, race/season awards or lap records',()=>{
  const p=careerView();assert.equal(p.nickname,DEFAULT_CAREER_NICKNAME);assert.equal(p.progress.level,1);
  assert.equal(p.stats.races,0);assert.equal(p.stats.winRate,null);assert.equal(p.stats.averageRank,null);
  assert.equal(p.stats.bestSeasonRank,null);assert.equal(p.seasons.length,0);assert.equal(p.tracks.length,10);
  assert.ok(p.tracks.every(t=>!t.bestLap&&!t.bestFinish&&t.starts===0&&t.finishes===0&&t.bestRank===null));
});
test('nickname NFC, Korean/English length boundaries, control/markup rejection, unchanged driver history',()=>{
  assert.equal(careerNickname('  서킷   Driver 7 '),'서킷 Driver 7');
  assert.equal(careerNickname('가'.normalize('NFD')),'가');
  assert.equal(careerNickname('강'.repeat(24)).length,24);
  for(const s of ['x'.repeat(25),'가'.repeat(25),'','\u200b','\u202eX','<svg>','\nabc','\ud800',42])
    assert.throws(()=>careerNickname(s),TypeError);
  const e=[row()];assert.deepEqual(careerView(e,'Alpha').stats,careerView(e,'강승모').stats);
});
test('race identity is season run + round, never nickname, seed or rank',()=>{
  const e=row();assert.equal(careerRaceId(e),'["run:1",1]');assert.equal(careerRaceId(e),careerRaceId({...e,rank:8}));
  assert.notEqual(careerRaceId(e),careerRaceId({...e,round:2}));
  assert.notEqual(careerRaceId(e),careerRaceId({...e,runId:'independent-same-seed'}));
});
test('canonical receipts are detached, contain no unrequested state and reject malformed data',()=>{
  const v=row(1,{bogus:'ignored'}),e=careerEvent(v);assert.ok(!('bogus'in e));
  v.augments.pop();assert.equal(e.augments.length,4);
  for(const q of [{runId:''},{runId:'<x>'},{round:0},{round:11},{trackId:schedule[1]},{difficulty:'constructor'},
    {rank:'1'},{points:8},{elapsedMs:NaN},{elapsedMs:-1},{bestLapMs:9999999},{bestLapMs:0},
    {fastestLap:'yes'},{fastestLap:true,bestLapMs:null},{overtakes:1.3},{recordVersion:''},
    {augments:['C01','C01','L01','R01']},{augments:['C01','L11','L01','R01']},{augments:Array(4)},
    {final:{}},{final:undefined}]) assert.throws(()=>careerEvent({...e,...q}),TypeError,JSON.stringify(q));
  assert.throws(()=>careerEvent(row(2,{augments:['C01','C02','L01','L05']})),TypeError);
});
test('final season histograms and last round must match the actual source rows',()=>{
  const e=row(10),f=e.final; assert.deepEqual(careerEvent(e).final,f);
  assert.throws(()=>careerEvent({...e,final:null}),TypeError);
  for (const q of [{points:51},{wins:1},{podiums:1},{rank:9},{rounds:f.rounds.slice(1)},{rounds:Array(10)}])
    assert.throws(()=>careerEvent({...e,final:{...f,...q}}),TypeError);
  const final=structuredClone(f);final.rounds[9].rank=2;final.podiums=1;final.points=53;
  assert.throws(()=>careerEvent({...e,final}),TypeError);
});
test('new records vs first records; ties keep first record metadata; later receipts cannot change an earlier reveal',()=>{
  const a=row(),b=row(1,{runId:'b',elapsedMs:405000,bestLapMs:36200}),c=row(1,{runId:'c',bestLapMs:36200,elapsedMs:401000,difficulty:'hard'});
  const history=[a,b,c];
  assert.equal(careerRoundView(history,'no',1),null);
  const first=careerRoundView(history,a.runId,1);
  assert.equal(first.lapRecord.kind,'first');assert.equal(first.lapRecord.deltaMs,null);assert.equal(first.before.totalXp,0);
  assert.deepEqual(first,careerRoundView([a],a.runId,1));
  const second=careerRoundView(history,'b',1);
  assert.deepEqual(second.lapRecord,{kind:'improved',previousMs:36821,currentMs:36200,deltaMs:621});
  assert.equal(second.finishRecord.kind,'none');
  const third=careerRoundView(history,'c',1);assert.equal(third.lapRecord.kind,'none');assert.equal(third.finishRecord.deltaMs,2884);
  const track=careerView(history).tracks[0];
  assert.equal(track.starts,3);assert.equal(track.finishes,3);assert.equal(track.bestLap.runId,'b');
  assert.equal(track.bestFinish.seasonNumber,3);assert.deepEqual(track.bestFinish.augments,c.augments);assert.equal(track.bestFinish.difficulty,'hard');
});
test('record versions never compete; legacy metadata remains available in separate buckets',()=>{
  const o=row(1,{recordVersion:'old-rules',elapsedMs:300000,bestLapMs:20000}),n=row(1,{runId:'modern'});
  assert.equal(careerView([o]).tracks[0].bestLap,null);
  const t=careerView([o,n]).tracks[0];assert.equal(t.bestLap.ms,36821);assert.equal(t.versions[0].bestLap.ms,20000);
  assert.equal(careerRoundView([o,n],'modern',1).lapRecord.kind,'first');
});
test('included laps and overtakes only from settled races; missing official telemetry is not a measured zero',()=>{
  const a=row(1,{bestLapMs:null,fastestLap:null,overtakes:null}),b=row(2,{overtakes:0}),c=row(3,{overtakes:17});
  assert.equal(careerView([a]).stats.overtakes,null);assert.equal(careerView([a]).tracks[0].bestLap,null);
  assert.equal(careerRoundView([a],a.runId,1).lapRecord.kind,'none');
  const s=careerView([a,b,c]).stats;assert.equal(s.laps,30);assert.equal(s.overtakes,17);assert.equal(s.overtakeRaces,2);
});
test('late migration: old season history is authoritative, but no XP/points/best times from uncredited races',()=>{
  const e=season('upgraded',Array(10).fill(1),1).at(-1);
  const r=careerView([e]),last=careerRoundView([e],e.runId,10);
  assert.equal(r.stats.races,1);assert.equal(r.stats.points,10);assert.equal(r.stats.laps,10);
  assert.equal(r.stats.championships,1);assert.equal(last.trophy,true);assert.equal(last.reward.season,0);assert.equal(last.reward.champion,0);
  assert.equal(r.progress.totalXp,230);assert.equal(r.seasons[0].points,100);assert.equal(r.seasons[0].xp,230);
  assert.equal(r.seasons[0].rounds.length,10);assert.equal(r.seasons[0].creditedRounds,1);
  assert.equal(r.tracks[0].bestLap,null);assert.equal(r.tracks[9].bestLap.ms,e.bestLapMs);
});
test('three complete model seasons, season transitions, fixed finish/champion bonus and duplicate settlement',()=>{
  const a=season('one',Array(10).fill(1),1),b=season('two'),c=season('three',Array(10).fill(8),8);
  c.forEach(e=>{e.difficulty='hard';});const hist=[...a,...b,...c],base=careerView(hist);
  assert.equal(base.stats.races,30);assert.equal(base.stats.laps,300);assert.equal(base.stats.points,160);
  assert.equal(base.stats.averageRank,13/3);assert.equal(base.stats.winRate,1/3);assert.equal(base.stats.podiumRate,1/3);
  assert.deepEqual(base.seasons.map(x=>x.seasonNumber),[3,2,1]);assert.equal(base.stats.championships,1);assert.equal(base.stats.bestSeasonRank,1);
  assert.equal(base.progress.totalXp,3100+1970+1730);
  assert.deepEqual(base,careerView([...a,a.at(-1),...b,...c,a[0],c.at(-1)]));
  const firstFinal=careerRoundView(hist,'one',10),secondFinal=careerRoundView(hist,'two',10);
  assert.equal(firstFinal.reward.season,300);assert.equal(firstFinal.reward.champion,500);assert.equal(firstFinal.reward.total,1030);
  assert.equal(secondFinal.reward.season,300);assert.equal(secondFinal.reward.champion,0);
});
test('ledger validator rejects conflicting duplicate, inconsistent difficulty, reversed order and forked final',()=>{
  const e=row();assert.equal(validateCareerHistory([e,e]),true);
  for(const list of [[e,{...e,elapsedMs:404000}],[e,row(2,{difficulty:'easy'})],[row(2),e],[e,...season('run:1',Array(10).fill(1),1).slice(9)]])
    assert.throws(()=>validateCareerHistory(list),TypeError);
});
test('first-race growth, exact level boundaries, multiple levels, cap and lifetime XP',()=>{
  assert.equal(careerProgress(99).toNext,1);assert.equal(careerProgress(100).level,2);
  assert.equal(careerProgress(259).level,2);assert.equal(careerProgress(260).level,3);
  const e=row(1,{rank:1,points:10,fastestLap:true,difficulty:'hard'}),real=careerRoundView([e],e.runId,1);
  assert.equal(real.reward.total,286);assert.equal(real.levelsGained,2);
  assert.equal(careerProgress(92699).level,99);assert.equal(careerProgress(92700).level,100);
  assert.deepEqual(careerProgress(120000),{level:100,totalXp:120000,inLevel:0,levelCost:0,toNext:0,ratio:1,maxLevel:100});
  assert.throws(()=>careerProgress(-1),TypeError);assert.throws(()=>careerProgress(Infinity),TypeError);
});
test('projection table and level-100 race estimates reproduce from per-round XP (not average/rounded season division)',()=>{
  const expectedLevels=['6/15/25/57','7/17/27/62','7/18/29/66','7/18/30/67','8/20/32/73','8/21/35/78','9/25/42/93','10/27/45/100','10/29/49/100'];
  const expectedRaces=[663,591,538,530,471,424,332,300,274];let i=0;
  for(const rank of [8,4,1]) for(const difficulty of ['easy','normal','hard']) {
    const ten=season('estimate',Array(10).fill(rank),rank);ten.forEach(e=>{e.difficulty=difficulty;});
    const each=ten.map((e,j)=>careerRewardFor(e,j===9).total),seasonXp=each.reduce((a,b)=>a+b,0);
    assert.equal([1,5,10,30].map(n=>careerProgress(seasonXp*n).level).join('/'),expectedLevels[i]);
    let n=0,total=0;while(careerProgress(total).level<100) total+=each[n++%10];
    assert.equal(n,expectedRaces[i++]);
  }
});

test('fastest lap records only the card prefix equipped at that official lap, including first tied lap',async()=>{
  const {careerBestLapLoadout}=await import('../js/sim/career.js');
  const ids=['C01','C03','R01','R02'], times=Array(10).fill(40);
  times[3]=times[7]=34.5;
  const loadout=careerBestLapLoadout(times,34.5,ids);
  assert.deepEqual(loadout,{bestLapRound:4,bestLapAugments:ids.slice(0,2)});
  assert.deepEqual(careerBestLapLoadout(times,33,ids),{});
  assert.deepEqual(careerBestLapLoadout(times.slice(1),34.5,ids),{});
});
