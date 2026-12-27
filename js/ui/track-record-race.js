// 정식 규칙으로 달린 경기인지 보고, 단일 경기의 개인 기록을 저장한다. 시즌 입장 검사도 같은 조건을 쓴다.
import { trackRecordOf } from '../sim/track-records.js';
import { captureCareerAdmission, saveTrackRecord } from './career-storage.js?v=helmet4';

/** 시험 주소·20종 비교·연습·파손 시험이 아닌 8대 정식 경기 (출발 전에 부른다) */
export function officialAG07Race(profile){
  const {race}=profile;
  return profile.ag07===true && profile.fullCatalog===true &&
    profile.cardCount===(profile.trackId==='harbor-ring'?32:31) && profile.legendary==='integrated' &&
    profile.synergy===true && profile.extendedEvolution===true &&
    profile.damage==='guard' && profile.recovery==='both' && profile.stewarding===false &&
    Boolean(race?.launchReaction) && race.tick===0 && profile.selection===true && profile.opponentSelection===true &&
    race.cars.length===8 && race.byId['car-0']?.isPlayer===true && race.byId['car-0'].driver.type==='human' &&
    race.cars.filter(car=>!car.isPlayer&&car.driver.type==='ai').length===7;
}
/** 정식 단일 경기면 완주 뒤 한 번 부를 저장 함수를 돌려준다. 아니면 null */
export function trackRecorder(profile,{storage}={}){
  if(profile.fixture||!officialAG07Race(profile))return null;
  const {epoch}=captureCareerAdmission(storage),{race,trackId,difficulty}=profile;
  let saving=null;
  return ()=>saving??=(async()=>{
    const row=trackRecordOf(race,trackId,difficulty);
    if(!row)return {ok:false};
    const saved=await saveTrackRecord(row,{...(storage?{storage}:{}),epoch});
    return saved.ok?{ok:true,row,...saved.change}:{ok:false,error:saved.error};
  })().catch(()=>({ok:false}));
}
