// PRD §§2,7,11. The ledger is authoritative. Points/standings are derived, never incremented on load.
import { RACE_POINTS } from './race-results.js';
import { TEAMS, DIFFICULTY_NAMES } from './teams.js';
import { streamSeed } from './rng.js';
import { DEFAULT_LAPS, raceFormat, savedFormat, lapsField } from './race-format.js';
import { trialCatalog } from './augment-catalog.js';

export const CHAMPIONSHIP_SCHEDULE = Object.freeze([
  'harbor-ring','aero-field','ridge-park','copper-works','salt-run',
  'crescent-bay','red-quarry','lumen-city','glass-gate','meridian-gp',
]);
export const CHAMPIONSHIP_VERSION = 1;
export const CHAMPIONSHIP_RULES = 'ag07-fixed-10x10-v1';
// 7·4랩 시즌은 규칙 이름도 다르다 → 길이를 모르는 이전 화면이 10랩 시즌으로 잘못 이어가지 않는다.
// 10랩 시즌은 이전 저장본과 글자까지 같게 laps 칸을 두지 않는다(규칙 이름의 뒤쪽 10 이 랩 수).
const rulesFor = laps => laps===DEFAULT_LAPS ? CHAMPIONSHIP_RULES : 'ag07-fixed-10x'+laps+'-v1';
export const championshipLaps = s => savedFormat(s?.laps)?.laps ?? null;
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
  return plain(s) && s.version === CHAMPIONSHIP_VERSION && savedFormat(s.laps) && s.rulesVersion === rulesFor(championshipLaps(s)) &&
    typeof s.id === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(s.id) &&
    Number.isSafeInteger(s.seed) && s.seed >= 0 && s.seed <= 0xffffffff &&
    typeof s.difficulty === 'string' && owns(DIFFICULTY_NAMES,s.difficulty) &&
    exactArray(s.schedule,10) && s.schedule.every((t,i)=>t===CHAMPIONSHIP_SCHEDULE[i]) &&
    exactArray(s.participants,8) && s.participants.every((p,i)=>plain(p) && p.carId===participants[i].carId &&
      p.teamId===participants[i].teamId && p.style===participants[i].style);
}
export function createChampionship({seed,difficulty='normal',id='season-'+seed,laps=DEFAULT_LAPS}={}) {
  check(raceFormat(laps),'경기 길이를 확인하세요.');
  const state = {version:CHAMPIONSHIP_VERSION,rulesVersion:rulesFor(laps),id,seed,difficulty,...lapsField(laps),
    participants,schedule:CHAMPIONSHIP_SCHEDULE,results:freeze([])};
  check(validHeader(state),'시즌 ID·시드·난이도를 확인하세요.');
  return freeze(state);
}
export function upcomingChampionshipRace(s) {
  const round=s.results.length+1;
  if(round>10) return null;
  // AI grid stays fixed. Three independent streams: launch, driving and round-specific card draw.
  return freeze({round,trackId:s.schedule[round-1],difficulty:s.difficulty,laps:championshipLaps(s),seasonSeed:s.seed,
    launchSeed:streamSeed(s.seed,'championship-v1:launch:'+round),raceSeed:streamSeed(s.seed,'championship-v1:race:'+round)});
}

const cardList=(v,n,trackId)=>exactArray(v,n) && v.every(id=>typeof id==='string' && owns(cards,id) &&
  (id!=='L05'||trackId==='harbor-ring')) && new Set(v).size===n;
// Copy only official classification, times and confirmed acquisition IDs; no live car/driver/card objects.
// Sporting decisions are already reflected in the official order. Never re-sort by the unadjusted finish time.
// 30초 리타이어(js/sim/retire.js)한 차는 완주한 차 뒤에만 오고 0점이다. 시즌은 플레이어 완주부터 세므로 플레이어는 리타이어하지 않는다.
// 리타이어가 없는 기록은 이전 저장본과 글자까지 같다.
function officialSummary(r, trackId, {cards:cardCount,laps}) {
  check(plain(r) && exactArray(r.entries,8),'8대의 공식 결과가 필요합니다.');
  let out=0;
  const seen = new Set();
  const entries=r.entries.map((e,i)=>{
    const retired=plain(e) && owns(e,'retired') && e.retired===true;
    check(plain(e) && carIds.includes(e.carId) && !seen.has(e.carId) &&
      e.rank===i+1 && e.points===(retired?0:RACE_POINTS[i]) && (retired||!out),'참가 차량·공식 순위·배점이 맞지 않습니다.');
    seen.add(e.carId);
    if (retired) {
      out++;
      check(e.carId!=='car-0' && e.finishTime===null && e.elapsedTime===null && Number.isSafeInteger(e.laps) && e.laps>=0 && e.laps<laps &&
        (e.bestLap===null || (time(e.bestLap) && e.bestLap>0 && e.laps>0)),'리타이어 기록이 올바르지 않습니다.');
      check(Array.isArray(e.augments) && e.augments.length<=cardCount && cardList(e.augments,e.augments.length,trackId),'리타이어한 차의 증강 기록이 올바르지 않습니다.');
      return freeze({carId:e.carId,rank:e.rank,points:0,finishTime:null,elapsedTime:null,bestLap:e.bestLap,retired:true,laps:e.laps,augments:freeze([...e.augments])});
    }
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
    check(cardList(e.augments,cardCount,trackId),
      '공식 경기에서 실제 획득한 서로 다른 증강 '+cardCount+'장이 필요합니다.');
    row.augments=freeze([...e.augments]);
    return freeze(row);
  });
  const pointsTotal=RACE_POINTS.slice(0,8-out).reduce((n,p)=>n+p,0);
  check(r.pointsTotal===pointsTotal,'8대의 공식 결과·합계 점수가 맞지 않습니다.');
  return freeze({entries:freeze(entries),pointsTotal});
}
function ledgerRecord(row,i,s){
  check(plain(row) && row.round===i+1 && row.trackId===CHAMPIONSHIP_SCHEDULE[i],'경기 번호와 고정 코스 순서가 다릅니다.');
  return freeze({round:row.round,trackId:row.trackId,result:officialSummary(row.result,row.trackId,savedFormat(s.laps))});
}
export function validateChampionship(s){
  try{
    return validHeader(s) && Array.isArray(s.results) && s.results.length<=10 &&
      exactArray(s.results,s.results.length) && s.results.every((r,i)=>!!ledgerRecord(r,i,s));
  }catch{return false;}
}
// Canonical representation for persistence/replay comparisons, ignoring untrusted extra fields.
export function restoreChampionship(s){
  check(validateChampionship(s),'호환되지 않거나 손상된 시즌입니다.');
  return freeze({...createChampionship(s),results:freeze(s.results.map((r,i)=>ledgerRecord(r,i,s)))});
}
export function recordChampionshipResult(s, record) {
  check(validateChampionship(s),'호환되지 않거나 손상된 시즌입니다.');
  const idx=record?.round-1;
  check(Number.isInteger(idx) && idx>=0 && idx<10 && idx<=s.results.length,'이전 경기를 먼저 완료하세요.');
  const row=ledgerRecord(record,idx,s);
  if (idx<s.results.length) {
    check(JSON.stringify(ledgerRecord(s.results[idx],idx,s))===JSON.stringify(row),'이미 다른 공식 결과가 기록됐습니다.');
    return s;
  }
  return freeze({...s,results:freeze([...s.results,row])});
}
export function championshipStandings(s) {
  const rows=participants.map(p=>({carId:p.carId,teamId:p.teamId,points:0,finishes:Array(8).fill(0),lastRank:null}));
  const rankSum=new Map(rows.map(row=>[row.carId,0]));
  const byId=new Map(rows.map(row=>[row.carId,row]));
  for(const race of s.results) for(const e of race.result.entries){
    const v=byId.get(e.carId); v.points+=e.points; v.lastRank=e.rank; rankSum.set(e.carId,rankSum.get(e.carId)+e.rank);
    if(!e.retired)v.finishes[e.rank-1]++; // 리타이어는 우승·포디움·순위 횟수(동점 비교)에 넣지 않는다 (제안)
  }
  const complete=s.results.length===10;
  const competitive=(a,b)=>{
    if(a.points!==b.points)return b.points-a.points;
    for(let i=0;i<8;i++)if(a.finishes[i]!==b.finishes[i])return b.finishes[i]-a.finishes[i];
    return complete?a.lastRank-b.lastRank:0;
  };
  rows.sort((a,b)=>competitive(a,b)||carIds.indexOf(a.carId)-carIds.indexOf(b.carId));
  return freeze(rows.map((a,i)=>freeze({...a,rank:i+1,wins:a.finishes[0],podiums:a.finishes[0]+a.finishes[1]+a.finishes[2],
    averageRank:s.results.length?rankSum.get(a.carId)/s.results.length:null,finishes:freeze(a.finishes),
    // A display order, NOT a final tiebreak or an advantage in subsequent rounds.
    provisionalTie:!complete && rows.some(b=>b!==a && competitive(a,b)===0),
  })));
}
