// Career projections are read-only consumers of official, settled championship receipts.
// Derive totals from the receipts, never increment totals on load or from an animation.
import { CHAMPIONSHIP_SCHEDULE } from './championship.js';
import { RACE_POINTS } from './race-results.js';
import { DEFAULT_LAPS, savedFormat, lapsField } from './race-format.js';
import { trialCatalog } from './augment-catalog.js';

export const CAREER_VERSION = 4;
// 기록 버전 = 서로 견줘도 되는 카드 규칙. 규칙 1·2(표시 없음 포함)는 한 묶음이고 규칙 3부터 따로 견준다.
// v0.2.95로 달린 시즌 경기는 규칙 3이지만 옛 이름으로 저장돼 있어 옛 묶음에 남는다.
const OLD_RECORD_VERSION = 'ag07-season-21cf414-v1';
export const CAREER_RECORD_VERSION = 'ag07-cards-rules-3';
/** 경기 규칙 번호(race.synergyTrial.rules) → 기록 버전. 인자가 없으면 지금 규칙 */
export const careerRecordVersion = (...rules) => !rules.length || rules[0]===3 ? CAREER_RECORD_VERSION : OLD_RECORD_VERSION;
export const DEFAULT_CAREER_NICKNAME = '루키 드라이버';
const cards = trialCatalog(true, true, 'candidate');
export const isCareerCard=(id,trackId)=>typeof id==='string'&&Object.hasOwn(cards,id)&&(id!=='L05'||trackId==='harbor-ring');
const levels = 100;
// Acquisitions are official start-of-lap decisions, not mid-lap events.
// 길이를 기록하기 전 이벤트에는 laps 가 없다 → 10랩으로 읽고, 다시 쓸 때도 칸을 더하지 않는다.
export const careerEventLaps=e=>savedFormat(e.laps).laps;
export function careerBestLapLoadout(lapTimes,best,owned,laps){
  const {selectionLaps,laps:total}=savedFormat(laps);
  if(!Array.isArray(lapTimes)||lapTimes.length!==total||!Number.isFinite(best)||best<=0||
     !lapTimes.every(t=>Number.isFinite(t)&&t>0)||Math.min(...lapTimes)!==best||
     !Array.isArray(owned)||owned.length!==selectionLaps.length)return {};
  const bestLapRound=lapTimes.indexOf(best)+1;
  return {bestLapRound,bestLapAugments:owned.slice(0,selectionLaps.filter(l=>l<=bestLapRound).length)};
}
const positionXp = Object.freeze([100,75,60,45,35,25,15,10]);
const percent = Object.freeze({easy:100,normal:115,hard:130});
const int = (v,min,max=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const validId = v => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(v);
function need(ok, message) { if (!ok) throw new TypeError(message); }
function dense(v,n) {
  if (!Array.isArray(v) || v.length !== n) return false;
  for (let i=0; i<n; i++) if (!Object.hasOwn(v,i)) return false;
  return true;
}
const names = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ko',{granularity:'grapheme'}) : null;
export function careerNickname(value) {
  need(typeof value === 'string' && value.length <= 256, '닉네임을 확인하세요.');
  // No directional overrides, markup delimiters, invisible-only strings or malformed UTF-16.
  need(!/[\p{Cc}\p{Cs}<>&\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(value), '닉네임에 사용할 수 없는 문자가 있습니다.');
  const normalized = value.normalize('NFC').trim().replace(/\s+/gu,' ');
  need(/[^\p{Cf}\p{Z}\p{M}]/u.test(normalized), '닉네임을 입력하세요.');
  const length = names ? [...names.segment(normalized)].length : Array.from(normalized).length;
  need(length <= 24, '닉네임은 24자 이하로 입력하세요.');
  return normalized;
}
function finalSummary(f, lastRank) {
  need(object(f) && int(f.rank,1,8) && dense(f.rounds,10), '결산 또는 시즌 순위가 올바르지 않습니다.');
  let points=0, wins=0, podiums=0;
  const rounds=f.rounds.map((row,i)=>{
    need(object(row) && row.trackId===CHAMPIONSHIP_SCHEDULE[i] && int(row.rank,1,8), '결산 경기 기록이 맞지 않습니다.');
    points+=RACE_POINTS[row.rank-1]; wins+=Number(row.rank===1); podiums+=Number(row.rank<=3);
    return {trackId:row.trackId,rank:row.rank};
  });
  need(rounds[9].rank===lastRank && f.points===points && f.wins===wins && f.podiums===podiums, '결산 배점·우승·포디움이 경기 기록과 다릅니다.');
  return {rank:f.rank,points,wins,podiums,rounds};
}
export function careerEvent(v) {
  const format=savedFormat(v?.laps);
  need(format,'경기 길이가 올바르지 않습니다.');
  need(object(v) && validId(v.runId) && int(v.round,1,10) &&
    v.trackId===CHAMPIONSHIP_SCHEDULE[v.round-1], '커리어 시즌·라운드·코스가 맞지 않습니다.');
  need(Object.hasOwn(percent,v.difficulty) && typeof v.difficulty==='string' && int(v.rank,1,8) &&
    v.points===RACE_POINTS[v.rank-1], '공식 난이도·순위·배점이 필요합니다.');
  need(int(v.elapsedMs,1) && (v.bestLapMs===null || int(v.bestLapMs,1,v.elapsedMs)) &&
    (v.fastestLap===null || typeof v.fastestLap==='boolean') && !(v.fastestLap && v.bestLapMs===null),
    '공식 경기·랩 기록이 올바르지 않습니다.');
  need(dense(v.augments,format.cards) && v.augments.every(id=>isCareerCard(id,v.trackId)) && new Set(v.augments).size===format.cards,
    '공식 장착 증강 '+format.cards+'장이 필요합니다.');
  need((v.overtakes===null || int(v.overtakes,0,0x7fffffff)) && validId(v.recordVersion), '추월 기록·기록 버전을 확인하세요.');
  need((v.round===10) === object(v.final) && (v.round===10 || v.final===null), '최종전에만 공식 결산을 연결하세요.');
  need(v.branchId===undefined || (typeof v.branchId==='string' && /^[A-Za-z0-9_.:-]{1,160}$/.test(v.branchId)),'시즌 분기를 확인할 수 없습니다.');
  let lapLoadout={};
  if(Object.hasOwn(v,'bestLapRound')||Object.hasOwn(v,'bestLapAugments')){
    need(int(v.bestLapRound,1,format.laps)&&v.bestLapMs!==null,'최속 랩 번호가 올바르지 않습니다.');
    const num=format.selectionLaps.filter(l=>l<=v.bestLapRound).length;
    need(dense(v.bestLapAugments,num)&&v.bestLapAugments.every((id,i)=>id===v.augments[i]),'해당 랩 시점의 장착 카드가 맞지 않습니다.');
    lapLoadout={bestLapRound:v.bestLapRound,bestLapAugments:v.bestLapAugments.slice()};
  }
  return {runId:v.runId,round:v.round,trackId:v.trackId,difficulty:v.difficulty,...lapsField(format.laps),
    rank:v.rank,points:v.points,elapsedMs:v.elapsedMs,bestLapMs:v.bestLapMs,fastestLap:v.fastestLap,
    augments:v.augments.slice(),overtakes:v.overtakes,recordVersion:v.recordVersion,
    final:v.round===10?finalSummary(v.final,v.rank):null,...lapLoadout,...(v.branchId===undefined?{}:{branchId:v.branchId})};
}
export function careerRaceId(event) { return JSON.stringify([event.runId,event.round]); }

const xpFloor=[0,0]; // index = level; reaching L1 requires 0 XP
for (let l=1; l<levels; l++) xpFloor.push(xpFloor[l]+100+60*Math.min(l-1,9)+8*Math.max(l-10,0));
export function careerProgress(totalXp) {
  need(int(totalXp,0),'누적 경험치는 0 이상의 정수여야 합니다.');
  let low=1, high=levels;
  while (low<high) {
    const mid=Math.ceil((low+high)/2);
    if (xpFloor[mid]<=totalXp) low=mid; else high=mid-1;
  }
  const level=low, capped=level===levels, inLevel=capped?0:totalXp-xpFloor[level];
  const levelCost=capped?0:xpFloor[level+1]-xpFloor[level];
  return {level,totalXp,inLevel,levelCost,toNext:levelCost-inLevel,ratio:capped?1:inLevel/levelCost,maxLevel:levels};
}
function rewardFor(e,complete) {
  const finish=100, position=positionXp[e.rank-1], fastest=e.fastestLap===true?20:0;
  const base=finish+position+fastest, pct=percent[e.difficulty], length=savedFormat(e.laps).xpPercent;
  // 길이 비율(100/70/40%, 제안)은 경기·시즌 보너스 모두에 한 번씩. 반올림은 경기당 한 번
  const adjusted=Math.floor((base*pct*length+5000)/10000);
  const season=complete&&e.final?300*length/100:0, champion=season&&e.final.rank===1?500*length/100:0;
  return {finish,position,fastest,base,multiplier:pct/100,...(length===100?{}:{lengthMultiplier:length/100}),adjusted,season,champion,total:adjusted+season+champion};
}
export function careerRewardFor(event,complete=false) { return rewardFor(careerEvent(event),complete===true); }

// Stable first-seen season numbers distinguish new runs, even with the same deterministic game seed.
// Gaps are valid for users who already had a season before Career. Never manufacture those race receipts.
function walk(events,consume) {
  need(Array.isArray(events),'커리어 정산 목록이 필요합니다.');
  const seen=new Map(), runs=new Map();
  for (const value of events) {
    const event=careerEvent(value), id=careerRaceId(event), previous=seen.get(id);
    if (previous) {
      need(JSON.stringify(event)===JSON.stringify(previous),'같은 시즌·라운드에 다른 정산 기록이 있습니다.');
      continue;
    }
    let run=runs.get(event.runId);
    if (!run) {
      run={number:runs.size+1,difficulty:event.difficulty,laps:event.laps,ranks:new Map(),last:0,xp:0};
      runs.set(event.runId,run);
    }
    need(run.difficulty===event.difficulty && run.laps===event.laps && event.round>run.last,'한 시즌의 난이도·경기 길이 또는 정산 순서가 맞지 않습니다.');
    if (event.final) for (const [round,rank] of run.ranks)
      need(event.final.rounds[round-1].rank===rank,'시즌 결산이 이미 기록된 공식 순위와 다릅니다.');
    seen.set(id,event); run.ranks.set(event.round,event.rank); run.last=event.round;
    if (consume) consume(event,run);
  }
}
export function validateCareerHistory(events) { walk(events,null); return true; }
export function recordChange(ms,old) {
  if (ms===null || (old && ms>=old.ms)) return {kind:'none',previousMs:old?.ms??null,currentMs:ms,deltaMs:null};
  return {kind:old?'improved':'first',previousMs:old?.ms??null,currentMs:ms,deltaMs:old?old.ms-ms:null};
}
function emptyTrack(trackId) {
  return {trackId,starts:0,finishes:0,wins:0,podiums:0,bestRank:null,bestLap:null,bestFinish:null,versions:[]};
}
function project(events,nickname,wanted=null) {
  nickname=careerNickname(nickname);
  const tracks=CHAMPIONSHIP_SCHEDULE.map(emptyTrack), seasons=[];
  const records=tracks.map(()=>new Map());
  const stats={races:0,wins:0,podiums:0,championships:0,bestSeasonRank:null,points:0,overtakes:0,overtakeRaces:0,
    laps:0,averageRank:null,winRate:null,podiumRate:null};
  let totalXp=0,rankSum=0,roundView=null;
  walk(events,(e,run)=>{
    const reward=rewardFor(e,run.ranks.size===10), priorXp=totalXp, t=tracks[e.round-1], byVersion=records[e.round-1];
    totalXp+=reward.total; run.xp+=reward.total;
    stats.races++; rankSum+=e.rank; stats.points+=e.points; stats.laps+=careerEventLaps(e);
    stats.wins+=Number(e.rank===1); stats.podiums+=Number(e.rank<=3);
    if (e.overtakes!==null) {stats.overtakes+=e.overtakes; stats.overtakeRaces++;}
    // Participation is only counted from a settled finish, never from an unverified start/abandon.
    t.starts++; t.finishes++; t.wins+=Number(e.rank===1); t.podiums+=Number(e.rank<=3); t.bestRank=Math.min(t.bestRank??8,e.rank);
    let bucket=byVersion.get(e.recordVersion);
    if (!bucket) {bucket={recordVersion:e.recordVersion,bestLap:null,bestFinish:null}; byVersion.set(e.recordVersion,bucket); t.versions.push(bucket);}
    // 최고 랩은 길이와 관계없이 함께, 총 경기 시간은 같은 길이끼리만 비교한다
    const laps=careerEventLaps(e);
    // 10랩은 이전 버전과 같은 칸(bestFinish)만 쓰고, 짧은 경기 기록이 생길 때만 bestFinishes 를 더한다
    const full=laps===DEFAULT_LAPS, lapRecord=recordChange(e.bestLapMs,bucket.bestLap), finishRecord=recordChange(e.elapsedMs,full?bucket.bestFinish:bucket.bestFinishes?.[laps]);
    const result=ms=>({ms,...lapsField(laps),difficulty:e.difficulty,augments:e.augments.slice(),runId:e.runId,seasonNumber:run.number,round:e.round,recordVersion:e.recordVersion});
    if (lapRecord.kind!=='none') bucket.bestLap={...result(e.bestLapMs),augments:(e.bestLapAugments??e.augments).slice(),
      lapNumber:e.bestLapRound??null,combinationAt:e.bestLapRound==null?'finish':'lap'};
    if (finishRecord.kind!=='none') {
      if (full) bucket.bestFinish=result(e.elapsedMs);
      else (bucket.bestFinishes??={})[laps]=result(e.elapsedMs);
    }
    if (e.recordVersion===CAREER_RECORD_VERSION) {t.bestLap=bucket.bestLap; t.bestFinish=bucket.bestFinish; if(bucket.bestFinishes)t.bestFinishes=bucket.bestFinishes;}
    if (e.final) {
      const f=e.final, champion=f.rank===1;
      stats.championships+=Number(champion); stats.bestSeasonRank=Math.min(stats.bestSeasonRank??8,f.rank);
      seasons.push({runId:e.runId,seasonNumber:run.number,difficulty:e.difficulty,...lapsField(careerEventLaps(e)),
        rank:f.rank,points:f.points,wins:f.wins,podiums:f.podiums,champion:champion,xp:run.xp,
        rounds:f.rounds.map(r=>({...r,points:RACE_POINTS[r.rank-1]})),creditedRounds:run.ranks.size});
    }
    if (wanted && e.runId===wanted.runId && e.round===wanted.round) {
      const before=careerProgress(priorXp),after=careerProgress(totalXp);
      roundView={event:e,reward,before,after,levelsGained:after.level-before.level,seasonNumber:run.number,
        lapRecord,finishRecord,trophy:e.final?.rank===1};
    }
  });
  if (stats.races) {
    stats.averageRank=rankSum/stats.races; stats.winRate=stats.wins/stats.races; stats.podiumRate=stats.podiums/stats.races;
    if (!stats.overtakeRaces) stats.overtakes=null;
  }
  return {view:{nickname,progress:careerProgress(totalXp),stats,tracks,seasons:seasons.reverse()},roundView};
}
export function careerView(events=[],nickname=DEFAULT_CAREER_NICKNAME) { return project(events,nickname).view; }
export function careerRoundView(events,runId,round) { return project(events,DEFAULT_CAREER_NICKNAME,{runId,round}).roundView; }
