// PRD §§2,7,11. The ledger is authoritative. Points/standings are derived, never incremented on load.
import { RACE_POINTS } from './race-results.js';
import { TEAMS, DIFFICULTY_NAMES } from './teams.js';
import { streamSeed } from './rng.js';
import { trialCatalog } from './augment-catalog.js';

export const CHAMPIONSHIP_SCHEDULE = Object.freeze([
  'harbor-ring','aero-field','ridge-park','copper-works','salt-run',
  'crescent-bay','red-quarry','lumen-city','glass-gate','meridian-gp',
]);
export const CHAMPIONSHIP_VERSION = 1;
export const CHAMPIONSHIP_RULES = 'ag07-fixed-10x10-v1';
const participants = Object.freeze([
  Object.freeze({carId:'car-0', teamId:null, style:null}),
  ...TEAMS.map(t=>Object.freeze({carId:t.carId,teamId:t.id,style:t.style})),
]);
const carIds = participants.map(p=>p.carId);
const cards = trialCatalog(true,true,'candidate');
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const time = x => Number.isFinite(x) && x >= 0;
const owns = (x,k) => Object.hasOwn(x,k);
const freeze = Object.freeze;
function check(value, message) { if (!value) throw new Error(message); }
function exactArray(v,len) {
  return Array.isArray(v) && v.length === len && Array.from({length:len},(_,i)=>i).every(i=>owns(v,i));
}
function validHeader(s) {
  return plain(s) && s.version === CHAMPIONSHIP_VERSION && s.rulesVersion === CHAMPIONSHIP_RULES &&
    typeof s.id === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(s.id) &&
    Number.isSafeInteger(s.seed) && s.seed >= 0 && s.seed <= 0xffffffff &&
    typeof s.difficulty === 'string' && owns(DIFFICULTY_NAMES,s.difficulty) &&
    exactArray(s.schedule,10) && s.schedule.every((t,i)=>t===CHAMPIONSHIP_SCHEDULE[i]) &&
    exactArray(s.participants,8) && s.participants.every((p,i)=>plain(p) && p.carId===participants[i].carId &&
      p.teamId===participants[i].teamId && p.style===participants[i].style);
}
export function createChampionship({seed,difficulty='normal',id='season-'+seed}={}) {
  const state = {version:CHAMPIONSHIP_VERSION,rulesVersion:CHAMPIONSHIP_RULES,id,seed,difficulty,
    participants,schedule:CHAMPIONSHIP_SCHEDULE,results:freeze([])};
  check(validHeader(state),'시즌 ID·시드·난이도를 확인하세요.');
  return freeze(state);
}
export function upcomingChampionshipRace(s) {
  const round=s.results.length+1;
  if(round>10) return null;
  // AI grid stays fixed. Three independent streams: launch, driving and round-specific card draw.
  return freeze({round,trackId:s.schedule[round-1],difficulty:s.difficulty,seasonSeed:s.seed,
    launchSeed:streamSeed(s.seed,'championship-v1:launch:'+round),raceSeed:streamSeed(s.seed,'championship-v1:race:'+round)});
}

// Copy only official classification, times and confirmed acquisition IDs; no live car/driver/card objects.
// Sporting decisions are already reflected in the official order. Never re-sort by the unadjusted finish time.
function officialSummary(r, trackId) {
  check(plain(r) && r.pointsTotal === 39 && exactArray(r.entries,8),'8대의 공식 결과·39점이 필요합니다.');
  const seen = new Set();
  const withTires=owns(r.entries[0]??{},'tire');
  const entries=r.entries.map((e,i)=>{
    check(plain(e) && carIds.includes(e.carId) && !seen.has(e.carId) &&
      e.rank===i+1 && e.points===RACE_POINTS[i],'참가 차량·공식 순위·배점이 맞지 않습니다.');
    seen.add(e.carId);
    check(time(e.finishTime) && time(e.elapsedTime) && e.elapsedTime<=e.finishTime &&
      (e.bestLap===null || (time(e.bestLap) && e.bestLap>0 && e.bestLap<=e.elapsedTime)),'경기 기록이 올바르지 않습니다.');
    const row={carId:e.carId,rank:e.rank,points:e.points,finishTime:e.finishTime,elapsedTime:e.elapsedTime,bestLap:e.bestLap};
    const adjusted=owns(e,'adjustedElapsedTime');
    if (adjusted || owns(e,'sportingReview') || owns(e,'penaltySeconds')) {
      const seconds=owns(e,'sportingReview')?e.sportingReview?.seconds:e.penaltySeconds;
      check(adjusted && time(seconds) && time(e.adjustedElapsedTime) &&
        Math.abs(e.adjustedElapsedTime-e.elapsedTime-seconds)<1e-7,'가산 시간 기록이 맞지 않습니다.');
      row.adjustedElapsedTime=e.adjustedElapsedTime; row.penaltySeconds=seconds;
    }
    check(exactArray(e.augments,4) && e.augments.every(id=>typeof id==='string' && owns(cards,id) &&
      (id!=='L05'||trackId==='harbor-ring')) && new Set(e.augments).size===4,
      '공식 경기에서 실제 획득한 서로 다른 증강 4장이 필요합니다.');
    check(owns(e,'tire')===withTires,'타이어 결과 일부가 누락되었습니다.');
    if(withTires){
      check(plain(e.tire) && ['soft','medium','hard'].includes(e.tire.compound) &&
        time(e.tire.remaining) && e.tire.remaining<=100,'타이어 결과가 올바르지 않습니다.');
      row.tire=freeze({compound:e.tire.compound,remaining:e.tire.remaining});
    }
    row.augments=freeze([...e.augments]);
    return freeze(row);
  });
  return freeze({entries:freeze(entries),pointsTotal:39});
}
function ledgerRecord(row,i){
  check(plain(row) && row.round===i+1 && row.trackId===CHAMPIONSHIP_SCHEDULE[i],'경기 번호와 고정 코스 순서가 다릅니다.');
  return freeze({round:row.round,trackId:row.trackId,result:officialSummary(row.result,row.trackId)});
}
export function validateChampionship(s){
  try{
    return validHeader(s) && Array.isArray(s.results) && s.results.length<=10 &&
      exactArray(s.results,s.results.length) && s.results.every((r,i)=>!!ledgerRecord(r,i));
  }catch{return false;}
}
// Canonical representation for persistence/replay comparisons, ignoring untrusted extra fields.
export function restoreChampionship(s){
  check(validateChampionship(s),'호환되지 않거나 손상된 시즌입니다.');
  return freeze({...createChampionship(s),results:freeze(s.results.map(ledgerRecord))});
}
export function recordChampionshipResult(s, record) {
  check(validateChampionship(s),'호환되지 않거나 손상된 시즌입니다.');
  const idx=record?.round-1;
  check(Number.isInteger(idx) && idx>=0 && idx<10 && idx<=s.results.length,'이전 경기를 먼저 완료하세요.');
  const row=ledgerRecord(record,idx);
  if (idx<s.results.length) {
    check(JSON.stringify(ledgerRecord(s.results[idx],idx))===JSON.stringify(row),'이미 다른 공식 결과가 기록됐습니다.');
    return s;
  }
  return freeze({...s,results:freeze([...s.results,row])});
}
export function championshipStandings(s) {
  const rows=participants.map(p=>({carId:p.carId,teamId:p.teamId,points:0,finishes:Array(8).fill(0),lastRank:null}));
  const byId=new Map(rows.map(row=>[row.carId,row]));
  for(const race of s.results) for(const e of race.result.entries){
    const v=byId.get(e.carId); v.points+=e.points; v.finishes[e.rank-1]++; v.lastRank=e.rank;
  }
  const complete=s.results.length===10;
  const competitive=(a,b)=>{
    if(a.points!==b.points)return b.points-a.points;
    for(let i=0;i<8;i++)if(a.finishes[i]!==b.finishes[i])return b.finishes[i]-a.finishes[i];
    return complete?a.lastRank-b.lastRank:0;
  };
  rows.sort((a,b)=>competitive(a,b)||carIds.indexOf(a.carId)-carIds.indexOf(b.carId));
  return freeze(rows.map((a,i)=>freeze({...a,rank:i+1,wins:a.finishes[0],podiums:a.finishes[0]+a.finishes[1]+a.finishes[2],
    averageRank:s.results.length?a.finishes.reduce((n,c,j)=>n+c*(j+1),0)/s.results.length:null,finishes:freeze(a.finishes),
    // A display order, NOT a final tiebreak or an advantage in subsequent rounds.
    provisionalTie:!complete && rows.some(b=>b!==a && competitive(a,b)===0),
  })));
}
