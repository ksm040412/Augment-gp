// 단일 경기의 서킷 개인 기록 (순수). 최고 기록만 남기고 경험치·통계·도전과제에는 쓰지 않는다.
// 한 줄 = 서킷 + 카드 규칙(기록 버전) + 경기 길이. 시즌 기록은 career.js 가 정산에서 계산하고, 여기서는 둘을 합쳐 보여 줄 값만 만든다.
import { CHAMPIONSHIP_SCHEDULE } from './championship.js';
import { DEFAULT_LAPS, savedFormat, lapsField } from './race-format.js';
import { DT } from './params.js';
import { goTickOf } from './race.js';
import { finishedAugmentIds } from './augment.js';
import { careerBestLapLoadout, careerRecordVersion, isCareerCard, recordChange } from './career.js?v=helmet4';

const DIFFICULTIES=['easy','normal','hard'];
const ms=v=>Number.isSafeInteger(v)&&v>0;
const keyOf=r=>JSON.stringify([r.trackId,r.recordVersion,savedFormat(r.laps).laps]);
const cards=(v,n,trackId)=>Array.isArray(v)&&v.length===n&&new Set(v).size===n&&v.every(id=>isCareerCard(id,trackId));

function cleanRow(v){
  const format=savedFormat(v?.laps);
  if(!v||!format||!CHAMPIONSHIP_SCHEDULE.includes(v.trackId)||typeof v.recordVersion!=='string'||!/^[A-Za-z0-9_.:-]{1,96}$/.test(v.recordVersion))return null;
  const {lap,finish}=v;
  if(!finish||!ms(finish.ms)||!DIFFICULTIES.includes(finish.difficulty)||!cards(finish.augments,format.cards,v.trackId))return null;
  if(!lap||!ms(lap.ms)||!DIFFICULTIES.includes(lap.difficulty)||!(Number.isSafeInteger(lap.lapNumber)&&lap.lapNumber>=1&&lap.lapNumber<=format.laps)||
    !cards(lap.augments,format.selectionLaps.filter(l=>l<=lap.lapNumber).length,v.trackId))return null;
  return {trackId:v.trackId,recordVersion:v.recordVersion,...lapsField(format.laps),
    lap:{ms:lap.ms,lapNumber:lap.lapNumber,difficulty:lap.difficulty,augments:lap.augments.slice()},
    finish:{ms:finish.ms,difficulty:finish.difficulty,augments:finish.augments.slice()}};
}
/** 저장된 목록에 새 기록을 더한다. 더 빠른 쪽만 남고 동률은 먼저 세운 기록을 지킨다. 읽을 수 없는 줄은 버린다 */
export function mergeTrackRecords(...lists){
  const rows=new Map();
  for(const value of lists.flatMap(l=>Array.isArray(l)?l:[])){
    const row=cleanRow(value);if(!row)continue;
    const old=rows.get(keyOf(row));
    rows.set(keyOf(row),old?{...old,lap:row.lap.ms<old.lap.ms?row.lap:old.lap,finish:row.finish.ms<old.finish.ms?row.finish:old.finish}:row);
  }
  return [...rows.values()];
}
/** 플레이어가 완주한 단일 경기의 기록 한 줄. 랩·카드 기록이 온전하지 않으면 null */
export function trackRecordOf(race,trackId,difficulty){
  const car=race.cars.find(c=>c.isPlayer),format=savedFormat(race.laps);
  if(!format||!car?.finished||race.retired?.includes(car.id)||!Number.isFinite(car.finishTime))return null;
  const start=race.lights?goTickOf(race.lights)*DT:0, augments=finishedAugmentIds(race,car.id);
  const loadout=careerBestLapLoadout(car.session.lapTimes,car.session.bestLap,augments,format.laps);
  return cleanRow({trackId,recordVersion:careerRecordVersion(race.synergyTrial?.rules),...lapsField(format.laps),
    lap:{ms:Math.round(car.session.bestLap*1000),lapNumber:loadout.bestLapRound,difficulty,augments:loadout.bestLapAugments},
    finish:{ms:Math.round((car.finishTime-start)*1000),difficulty,augments}});
}

const single=(r,part)=>({ms:part.ms,...lapsField(savedFormat(r.laps).laps),difficulty:part.difficulty,augments:part.augments.slice(),
  recordVersion:r.recordVersion,single:true,...(part.lapNumber?{lapNumber:part.lapNumber,combinationAt:'lap'}:{})});
const faster=(old,next)=>!old||next.ms<old.ms?next:old;
/** 커리어의 서킷 목록(시즌)에 단일 경기 기록을 합친다. 참가·우승 수는 시즌 그대로다. 최고 랩은 길이와 관계없이, 완주는 같은 길이끼리 견준다 */
export function withTrackRecords(tracks,records,current=careerRecordVersion()){
  const rows=mergeTrackRecords(records);
  return tracks.map(track=>{
    const own=rows.filter(r=>r.trackId===track.trackId);if(!own.length)return track;
    const versions=track.versions.map(v=>({...v,...(v.bestFinishes?{bestFinishes:{...v.bestFinishes}}:{})}));
    for(const r of own){
      let v=versions.find(x=>x.recordVersion===r.recordVersion);
      if(!v)versions.push(v={recordVersion:r.recordVersion,bestLap:null,bestFinish:null});
      const laps=savedFormat(r.laps).laps,finish=single(r,r.finish);
      v.bestLap=faster(v.bestLap,single(r,r.lap));
      if(laps===DEFAULT_LAPS)v.bestFinish=faster(v.bestFinish,finish);
      else (v.bestFinishes??={})[laps]=faster(v.bestFinishes[laps],finish);
    }
    const now=versions.find(v=>v.recordVersion===current);
    return {...track,versions,...(now?{bestLap:now.bestLap,bestFinish:now.bestFinish,...(now.bestFinishes?{bestFinishes:now.bestFinishes}:{})}:{})};
  });
}
/** 이번 기록이 지금까지의 개인 최고(시즌 포함, 같은 카드 규칙)보다 빠른지. kind: first·improved·none */
export function trackRecordChange(tracks,records,row){
  const v=withTrackRecords(tracks,records).find(t=>t.trackId===row.trackId)?.versions.find(x=>x.recordVersion===row.recordVersion);
  const laps=savedFormat(row.laps).laps;
  return {laps,lap:recordChange(row.lap.ms,v?.bestLap),finish:recordChange(row.finish.ms,laps===DEFAULT_LAPS?v?.bestFinish:v?.bestFinishes?.[laps])};
}
