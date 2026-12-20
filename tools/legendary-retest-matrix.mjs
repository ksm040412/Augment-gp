// Run without browser or install. Row selections are zero-based and stable for reproducibility.
// `node tools/legendary-retest-matrix.mjs single 0 12` runs rows 0 through 11.
// Split ranges in parallel if resources allow; do not edit the frozen seed list after seeing results.
import {runCase} from './legendary-retest-race.mjs';
import {isMainThread,parentPort,workerData,Worker} from 'node:worker_threads';
import assert from 'node:assert/strict';
const H='harbor-ring',F='aero-field',S='lumen-city';
const seeds=[9,42,314159]; // existing anchor / independent reviewer reproduction / unseen holdout
const courses=[H,F,S];
const l04=['a','b','c'],l08=['20','17','15'];
const list=Object.freeze({
 single:courses.flatMap(course=>seeds.flatMap(seasonSeed=>[
   ...l04.map(arm=>({course,seasonSeed,group:'L04-single',focus:'L04',arm,spec:'L04:3',overrides:{l04:arm,l08:'20'}})),
   ...l08.map(arm=>({course,seasonSeed,group:'L08-single',focus:'L08',arm,spec:'L08:1',overrides:{l04:'a',l08:arm}})),
 ])),
 synergy:seeds.flatMap(seasonSeed=>l04.flatMap(arm=>[
  {course:H,seasonSeed,group:'redzone',focus:'L04',arm,spec:'L04:1,R05:3',overrides:{l04:arm,l08:'20'}},
  {course:H,seasonSeed,group:'final-sprint',focus:'L04',arm,spec:'L04:1,L06:3,R04:5',overrides:{l04:arm,l08:'20'}},
 ])),
 // Pace-only calibration. The accepted rank must be observed before granting any card.
 scout:['normal','hard'].flatMap(difficulty=>[1.09,1.03,1,.982,.967,.953,.937,.92,.895,.87].map(pace=>({
   course:H,seasonSeed:42,difficulty,raceRound:3,pace,scoutLap:3,group:'scout',
 }))),
 scoutLead:['normal','hard'].flatMap(difficulty=>[1,1.1,1.19].map(pace=>({
   course:H,seasonSeed:42,difficulty,raceRound:1,pace,scoutLap:3,group:'scoutLead',
 }))),
 scoutAnchor:['normal','hard'].flatMap(difficulty=>[1,1.14].map(pace=>({
   course:H,seasonSeed:9,difficulty,raceRound:1,pace,scoutLap:3,group:'scoutAnchor',
 }))),
 // These pairs are independent of L04/L08 overrides and use genuine official rank at lap entry.
 ranks:[],
});
// The scout matches deterministic fixed, no-card path before acquisition. If an exact rank
// is unavailable, use a truthful stratum and never patch the driver's position or logged rank.
const roleOf=r=>r===1?'leader':r===2?'front':r<=5?'mid':'back';
function fromScout(p){
 const result=p.trim().split("\n").map(JSON.parse),rows=[];
 for(const difficulty of ['normal','hard'])for(const role of ['leader','mid','back']){
  let scouts=result.filter(x=>x.difficulty===difficulty&&roleOf(x.rank)===role);
  if(!scouts.length&&role==='leader')scouts=result.filter(x=>x.difficulty===difficulty&&x.rank===2);
  assert.ok(scouts.length,'No real '+role+' in '+difficulty+' sample');
  const q=scouts.sort((a,b)=>Math.abs(a.rank-({leader:1,mid:4,back:7}[role]))-Math.abs(b.rank-({leader:1,mid:4,back:7}[role]))||b.raceRound-a.raceRound||Math.abs(a.pace-1)-Math.abs(b.pace-1)||a.seasonSeed-b.seasonSeed||a.rank-b.rank||a.pace-b.pace)[0];
  for(const focus of ['none','L12','L13'])rows.push({...q,rank:undefined,tick:undefined,lap:undefined,group:'rank', role,
   expectedRank:q.rank,arm:focus,focus,spec:focus==='none'?'-':focus+':3',overrides:{l04:'a',l08:'20'}});
 }
 return rows;
}
function dispatch(job){
 const r=runCase(job);
 if(job.expectedRank&&r.acquisition.length)assert.equal(r.acquisition[0].rank,job.expectedRank,'measured acquisition rank drifted before grant');
 return r;
}
if(!isMainThread){
 for(const job of workerData.jobs)parentPort.postMessage(dispatch(job));
}else{
 const [group='single',start='0',end,nproc='1']=process.argv.slice(2);
 assert.ok(list[group]);
 const jobs=group==='ranks'?fromScout((await import('node:fs')).readFileSync(process.env.LEGENDARY_SCOUT_FILE,'utf8')):list[group];
 const selected=jobs.slice(Number(start),end===undefined?undefined:Number(end));
 if(+nproc<=1){for(const job of selected)console.log(JSON.stringify(dispatch(job)));}
 else await Promise.all(Array.from({length:+nproc},(_,n)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{jobs:selected.filter((_,i)=>i%(+nproc)===n)}});
  w.on('message',x=>console.log(JSON.stringify(x)));
  w.on('error',reject);w.on('exit',code=>code===0?resolve():reject(Error('worker exit '+code)));
 })));
}
