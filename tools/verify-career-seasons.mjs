// Opt-in QA: 30 normal 8-car championship races, production fixed-tick physics, save and settlement.
// Run from repo root: node tools/verify-career-seasons.mjs > career-evidence.ndjson
// car-0 is AI-piloted only after normal control ownership has qualified for the official season.
// No position, finish, clock, award, lap or card is injected. No local/device data or network used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createChampionship,championshipStandings,upcomingChampionshipRace} from '../js/sim/championship.js';
import {admitChampionshipRace,championshipFinisher,championshipRaceHref} from '../js/ui/championship-race.js';
import {readChampionship,saveChampionshipLocked} from '../js/ui/championship-storage.js';
import {courseTrack} from './find-synergy-seeds.mjs';
import {parseRaceSetup,raceGridSettings,raceCardSeed,racePaces,raceStyles} from '../js/ui/race-setup.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';
import {ag07OfficialLegendaryPreset,ag07LegendaryOverrides,ag07StartReactionEnabled} from '../js/ui/ag07-race-options.js';
import {ag07DamagePlan} from '../js/ui/ag07-repair-route.js';
import {ag07LaunchPlan} from '../js/ui/ag07-launch.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRaceFinish} from '../js/sim/race-results.js';
import {setDriver} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {enableSynergies,synergyRaceView} from '../js/sim/synergy-runtime.js';
import {enableDamage,damageTrialOptions,damageOf} from '../js/sim/damage.js';
import {enableDamageRecovery,readRepair} from '../js/sim/damage-recovery.js';
import {augmentationView} from '../js/sim/augment.js';
import {opponentAugmentReport} from '../js/sim/opponent-augments.js';

import {readCareer,mergeCareerReceipts} from '../js/ui/career-storage.js';
import {CAREER_RECORD_VERSION,careerView,careerRaceId} from '../js/sim/career.js';

const memory = () => {
  const rows = new Map();
  return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v)),removeItem:k=>rows.delete(k)};
};
const storage=memory(), careerStorage=memory(), driver='car-0';
const suites=[[68143,'normal'],[68143,'normal'],[104729,'hard']];
const smoke=process.argv.includes('--one-race');
const all=[], seasons=[], start=performance.now();
const out=(kind,payload)=>console.log(JSON.stringify({kind,...payload}));
// Optional size envelope for the current receipt schema, without re-running finished races.
// Reuse measured first-season times/awards; distinguish modeled best-lap fields from observations.
if(process.argv.includes('--size-from-evidence')){
  const rows=readFileSync(new URL('../docs/evidence/career-seasons-3.ndjson',import.meta.url),'utf8')
    .trim().split(/\r?\n/).map(x=>JSON.parse(x)).filter(x=>x.season===1);
  const rounds=rows.filter(x=>x.kind==='race'), s=rows.find(x=>x.kind==='season');
  assert.equal(rounds.length,10); assert.ok(s);
  for(const n of [1,10]){
    const template=rounds.map(r=>({runId:r.runId,round:r.round,trackId:r.track,difficulty:r.difficulty,
      rank:r.playerRank,points:r.playerPoints,elapsedMs:r.elapsedMs,bestLapMs:r.lapMs,fastestLap:r.fastestLap,
      overtakes:r.playerOvertakes,augments:r.augments,recordVersion:CAREER_RECORD_VERSION,
      bestLapRound:n,bestLapAugments:r.augments.slice(0,n===1?1:4),final:r.round!==10?null:{
        rank:s.playerRank,points:s.playerPoints,wins:s.playerWins,podiums:s.playerPodiums,
        rounds:rounds.map(x=>({trackId:x.track,rank:x.playerRank}))}}));
    await capacity(template,{modeledFastestLap:n});
  }
  process.exit(0);
}
assert.equal(readCareer(careerStorage).data.events.length,0);
for(const [index,[seed,difficulty]] of suites.entries()){
const season=createChampionship({seed,difficulty,id:'career-qa-'+(index+1)});
const old=readChampionship(storage).state;
assert.ok((await saveChampionshipLocked(season,{storage,expectedState:old,overwrite:!!old})).ok);
assert.equal(readCareer(careerStorage).data.events.length,index*10);

const checks=[], raceSeeds=new Set(), launchSeeds=new Set();
for(let round=1;round<=10;round++){
  const state=readChampionship(storage).state;
  assert.equal(state.results.length,round-1);
  const entry=new URL(championshipRaceHref(state),'https://example.invalid/subpath/');
  const params=entry.searchParams;
  const admission=admitChampionshipRace(params,{storage});
  assert.equal(admission.kind,'race');assert.equal(admission.round.round,round);
  const r=admission.round, track=courseTrack(r.trackId);
  const grid=raceGridSettings(params), setup=parseRaceSetup(params), launch=ag07LaunchPlan(params,null);
  assert.equal(grid.seasonSeed,seed);
  assert.equal(launch.seed,r.launchSeed);
  raceSeeds.add(r.raceSeed);launchSeeds.add(r.launchSeed);
  const flags=ag07CatalogRoute({params,track,course:r.trackId,ag07Ready:true,ag07Route:true});
  const preset=ag07OfficialLegendaryPreset(params,flags.catalog30);
  const mode='candidate', mods=ag07LegendaryOverrides(params,mode,preset);
  assert.equal(preset,'integrated');assert.ok(flags.extendedEvolution);
  assert.ok(ag07StartReactionEnabled(params,{ag07Ready:true,catalog30:flags.catalog30}));
  const damage=ag07DamagePlan(params,{race:true,ag07Ready:true,catalog30:flags.catalog30});
  assert.deepEqual(damage,{enabled:true,profile:'guard',recovery:'both',fixture:null});
  const drive=createRaceLoop(track,{carId:driver,seed:r.raceSeed,order:grid.order,paces:racePaces(setup),styles:raceStyles(),
    lights:launch.lights,selectAugments:true,selectOpponentAugments:true,stage4:flags.stage4,catalog30:flags.catalog30,
    selectionSeed:raceCardSeed(seed,round,r.launchSeed),legendaryTrial:mode,legendaryOverrides:mods,evolution:flags.evolution,extendedEvolution:flags.extendedEvolution,
    enableSynergy:enableSynergies,startReaction:{seed:r.launchSeed,difficulty:setup.difficulty}});
  const race=drive.race;
  assert.deepEqual(race.cars.map(c=>c.id),[...grid.order,driver]);
  assert.ok(enableDamage(race,damageTrialOptions(damage.profile)));
  assert.ok(enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}}));
  const finisher=championshipFinisher(admission,{careerStorage,ag07:true,trackId:r.trackId,fullCatalog:flags.catalog30,cardCount:flags.catalogSize+2,
    legendary:preset,synergy:true,extendedEvolution:true,damage:damage.profile,recovery:damage.recovery,stewarding:false,
    launchSeed:launch.seed,race,selection:true,opponentSelection:true});
  assert.equal(race.tick,0);assert.equal(race.finishOrder.length,0);
  assert.equal(drive.selection.snapshot().remainingRerolls,4);
  assert.deepEqual(drive.selection.snapshot().owned,[]);
  assert.equal(opponentAugmentReport(race).receipts.length,7); // each AI owns only its legitimate lap-one pick
  for(const c of race.cars){
    assert.equal(c.session.lap,0);assert.deepEqual(c.session.lapTimes,[]);assert.equal(c.spin.count,0);
    assert.equal(augmentationView(race,c.id).finishedEvolutions?.length??0,0);
    assert.deepEqual(synergyRaceView(race,c.id).completed,[]);
    assert.ok(Object.values(damageOf(race,c.id).parts).every(x=>x===0));
    assert.equal(readRepair(race,c.id).emergencyUses,0);
    assert.equal(readRepair(race,c.id).fraction,0);
  }
  setDriver(race,driver,createAiDriver(driver,track,{pace:1}),{log:false});
  const pickLaps=[],confirmedBuilds=[];let frame=0, frames=0;
  const reset=()=>{drive.hide();drive.show();frame=0;drive.frame(0,true,true);};
  reset();
  while(!race.byId[driver].finished&&race.tick<63000&&++frames<64000){
    if(drive.selection.held){
      const s=drive.selection.snapshot(),o=s.offer;
      assert.ok(o&&!s.error,r.trackId+JSON.stringify(s));
      assert.equal(new Set(o.candidates).size,3);
      pickLaps.push(o.lap);
      assert.ok(drive.confirmSelection({offerId:o.id,cardId:o.candidates[0],actionToken:s.actionToken}).ok);
      confirmedBuilds.push({lap:o.lap,card:o.candidates[0]});
      reset();
    }
    drive.frame(++frame*1000/60,true,true);
  }
  assert.ok(race.byId[driver].finished,r.trackId+': no player finish at tick '+race.tick);
  assert.deepEqual(pickLaps,[1,3,5,7]);
  const end=createRaceFinish(race);
  for(let j=0;j<751&&end.snapshot().phase==='settling';j++) assert.ok(end.advance()>0);
  const outcome=end.snapshot();
  assert.equal(outcome.phase,'complete',r.trackId);
  const report=opponentAugmentReport(race);
  assert.equal(report.receipts.length,28);assert.deepEqual(report.errors,[]);
  for(const [carId,count] of Object.entries(Object.groupBy(report.receipts,x=>x.carId))) assert.equal(count.length,4,carId);
  const result=outcome.result;
  assert.equal(result.pointsTotal,39);assert.ok(result.entries.every(e=>e.augments.length===4));
  const [a,b]=await Promise.all([finisher(result),finisher(result)]);
  assert.ok(a.ok&&b.ok,r.trackId+JSON.stringify([a,b]));
  assert.equal(admitChampionshipRace(params,{storage}).kind,'archived');
  const saved=readChampionship(storage).state;
  assert.equal(saved.results.length,round);
  assert.equal(championshipStandings(saved).reduce((n,row)=>n+row.points,0),39*round);
  checks.push({round,course:r.trackId,grid:[...grid.order,driver],finishers:8,laps:80,points:39,player:result.entries.find(e=>e.carId===driver),seed:r.raceSeed,launch:launch.seed});
  const p=checks.at(-1).player;
  const c=readCareer(careerStorage); assert.equal(c.ok,true);
  const evt=c.data.events.find(e=>e.runId===season.id&&e.round===round); assert.ok(evt);
  assert.equal(c.data.events.length,index*10+round);
  const officialPasses=race.overtakes.log.filter(e=>e.passerId===driver).length;
  assert.equal(evt.overtakes,officialPasses);
  assert.equal(evt.rank,p.rank); assert.equal(evt.points,p.points); assert.equal(evt.elapsedMs,Math.round(p.elapsedTime*1000));
  assert.equal(evt.bestLapMs,Math.round(p.bestLap*1000));assert.deepEqual(evt.augments,p.augments);
  const bestLapRound=race.byId[driver].session.lapTimes.findIndex(lap=>lap===p.bestLap)+1;
  assert.ok(bestLapRound>=1);
  const bestLapAugments=confirmedBuilds.filter(x=>x.lap<=bestLapRound).map(x=>x.card);
  assert.equal(evt.bestLapRound,bestLapRound);assert.deepEqual(evt.bestLapAugments,bestLapAugments);
  const times=result.entries.map(e=>e.bestLap).sort((a,b)=>a-b);
  const soleFastest=times[0]+1e-7<times[1] && Math.abs(times[0]-p.bestLap)<1e-7;
  assert.equal(evt.fastestLap,soleFastest);
  assert.ok(a.career && !a.careerPending);
  const priorInTrack=all.filter(x=>x.track===r.trackId);
  for(const [newRecord,ms,field] of [[a.career.lapRecord,evt.bestLapMs,'lapMs'],[a.career.finishRecord,evt.elapsedMs,'elapsedMs']]){
    const prev=priorInTrack.length?Math.min(...priorInTrack.map(e=>e[field])):null;
    assert.equal(newRecord.previousMs,prev);
    assert.equal(newRecord.kind,prev===null?'first':ms<prev?'improved':'none');
    assert.equal(newRecord.deltaMs,prev!==null&&ms<prev?prev-ms:null);
  }
  assert.deepEqual(await finisher(result),a);assert.equal(readCareer(careerStorage).raw,c.raw);
  const record={season:index+1,runId:season.id,seasonSeed:seed,difficulty,round,track:r.trackId,raceSeed:r.raceSeed,
    launchSeed:r.launchSeed,physicsTicks:race.tick,playerRank:p.rank,playerPoints:p.points,
    lapMs:evt.bestLapMs,bestLapRound,bestLapAugments,elapsedMs:evt.elapsedMs,fastestLap:soleFastest,augments:p.augments,
    playerOvertakes:officialPasses,finishers:race.cars.filter(c=>c.finished).length,
    vehicleLaps:race.cars.reduce((n,c)=>n+c.session.lap,0),totalPoints:result.pointsTotal,
    playerChoices:pickLaps.length,aiChoices:report.receipts.length,careerLedgerBytes:Buffer.byteLength(c.raw)};
  all.push(record); out('race',record);
  if(smoke){
    const t=careerView(c.data.events,c.data.nickname).tracks.find(t=>t.trackId===r.trackId);
    assert.deepEqual(t.bestLap.augments,bestLapAugments);assert.deepEqual(t.bestFinish.augments,p.augments);
    out('metadata-smoke',{bestLapRound,bestLapAugments,finishAugments:p.augments,ok:true});
    process.exit(0);
  }
}
const done=readChampionship(storage).state, standings=championshipStandings(done);
assert.equal(upcomingChampionshipRace(done),null);assert.equal(championshipRaceHref(done),null);
assert.equal(raceSeeds.size,10);assert.equal(launchSeeds.size,10);
assert.equal(standings.reduce((n,row)=>n+row.points,0),390);
assert.ok(standings.every(e=>e.points<=100));
assert.deepEqual(checks.map(x=>x.course),done.schedule);
const c=readCareer(careerStorage), v=careerView(c.data.events,c.data.nickname);
const self=standings.find(e=>e.carId===driver), h=v.seasons.find(e=>e.runId===season.id);
assert.equal(v.stats.races,all.length);assert.equal(v.stats.championships,seasons.filter(s=>s.playerRank===1).length+(self.rank===1?1:0));
assert.equal(v.seasons.length,index+1);assert.equal(h.rank,self.rank);assert.equal(h.points,self.points);
assert.equal(h.wins,self.wins);assert.equal(h.podiums,self.podiums);assert.equal(h.rounds.length,10);
assert.equal(v.stats.points,all.reduce((n,e)=>n+e.playerPoints,0));assert.equal(v.stats.laps,all.length*10);
assert.equal(v.stats.overtakes,all.reduce((n,e)=>n+e.playerOvertakes,0));
assert.equal(v.progress.totalXp, all.reduce((n,row)=>{
  const place=[100,75,60,45,35,25,15,10][row.playerRank-1], pct={easy:100,normal:115,hard:130}[row.difficulty];
  return n+Math.floor(((100+place+(row.fastestLap?20:0))*pct+50)/100);
},0) + v.seasons.reduce((n,h)=>n+300+(h.champion?500:0),0));
const summary={season:index+1,seed,difficulty,playerRank:self.rank,playerPoints:self.points,playerWins:self.wins,playerPodiums:self.podiums,
  totalPoints:390,ledgerBytes:Buffer.byteLength(c.raw),level:v.progress.level,xp:v.progress.totalXp};
seasons.push(summary);out('season',summary);
}
const c=readCareer(careerStorage),v=careerView(c.data.events,c.data.nickname);
assert.equal(new Set(c.data.events.map(careerRaceId)).size,30);
assert.equal(v.stats.wins,all.filter(x=>x.playerRank===1).length);assert.equal(v.stats.podiums,all.filter(x=>x.playerRank<=3).length);
assert.equal(readChampionship(storage).archive.length,3);
assert.equal(v.seasons.length,3);assert.equal(new Set(all.map(r=>r.track)).size,10);
for(const t of v.tracks){
  const matched=all.filter(r=>r.track===t.trackId);assert.equal(matched.length,3);
  assert.equal(t.starts,3);assert.equal(t.finishes,3);assert.equal(t.wins,matched.filter(r=>r.playerRank===1).length);
  assert.equal(t.podiums,matched.filter(r=>r.playerRank<=3).length);assert.equal(t.bestRank,Math.min(...matched.map(r=>r.playerRank)));
  for(const [best,name] of [[t.bestLap,'lapMs'],[t.bestFinish,'elapsedMs']]){
    const expected=matched.reduce((prev,row)=>row[name]<prev[name]?row:prev);
    assert.equal(best.ms,expected[name]);assert.equal(best.runId,expected.runId);assert.equal(best.round,expected.round);
    assert.equal(best.difficulty,expected.difficulty);assert.deepEqual(best.augments,name==='lapMs'?expected.bestLapAugments:expected.augments);
  }
}
const plain=({runId,season,careerLedgerBytes,...rest})=>rest;
assert.deepEqual(all.slice(0,10).map(plain),all.slice(10,20).map(plain),'identical seed and difficulty must produce identical race outcomes in different career runs');
out('real-total',{races:all.length,finishers:all.reduce((n,r)=>n+r.finishers,0),vehicleLaps:all.reduce((n,r)=>n+r.vehicleLaps,0),
  championshipPoints:seasons.reduce((n,s)=>n+s.totalPoints,0),playerChoices:all.reduce((n,r)=>n+r.playerChoices,0),
  aiChoices:all.reduce((n,r)=>n+r.aiChoices,0),duplicateFinishesIgnored:all.length,uniqueReceiptIds:30,seconds:(performance.now()-start)/1000,
  storedUtf8Bytes:Buffer.byteLength(c.raw),storedUtf16CodeUnits:c.raw.length,profile:v.stats,level:v.progress.level,totalXp:v.progress.totalXp});
// Capacity sample: re-key *one* observed season of receipts in an independent memory store;
// no races are run by this section. Measure real serialized ledger bytes, not a browser quota.
await capacity(c.data.events.filter(e=>e.runId==='career-qa-1'));
async function capacity(template,options={}){
const sample=memory();
for(const horizon of [1,10,30,100]){
  const before=readCareer(sample), rows=[];
  for(let i=before.data.events.length/10;i<horizon;i++){
    for(const event of template)rows.push({epoch:before.data.epoch,event:{...event,runId:'career-size-'+(i+1)}});
  }
  const m=await mergeCareerReceipts(rows,{storage:sample});assert.equal(m.ok,true);
  const stored=readCareer(sample);assert.equal(stored.data.events.length,horizon*10);
  out('synthetic-size',{...options,seasons:horizon,eventCount:stored.data.events.length,utf8Bytes:Buffer.byteLength(stored.raw),utf16CodeUnits:stored.raw.length});
}
}
