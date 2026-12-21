// The URL is a replayable description, never the authority for season membership or scoring.
import { upcomingChampionshipRace, recordChampionshipResult } from '../sim/championship.js';
import { readChampionship, saveChampionshipLocked, exportChampionshipCode } from './championship-storage.js?v=4';
import { tireState, tireView } from '../sim/tires.js';
import { getRaceResult } from '../sim/race-results.js';

export const CHAMPIONSHIP_RACE_VERSION = 4;
const HUB = './season.html';
const hubFor = trial => HUB+(trial?'?tires=1':'');
const routeFields = Object.freeze(['view','race','season','seasonRound','round','diff','track','seasonSeed','launchSeed']);
const allowed = new Set([...routeFields, 'cam','branch','tires']);

function paramsFor(id, round) {
  return new URLSearchParams({view:'3d', race:'1', season:id, seasonRound:String(round.round),
    round:String(round.round), diff:round.difficulty, track:round.trackId,
    seasonSeed:String(round.seasonSeed), launchSeed:String(round.launchSeed)});
}
export function championshipRaceHref(state, branchId,{tiresTrial=false}={}) {
  const round = upcomingChampionshipRace(state);
  if(!round)return null;
  const params=paramsFor(state.id,round);
  if(branchId)params.set('branch',branchId);
  if(tiresTrial)params.set('tires','1');
  return './?' + params;
}
const savedHref = (state, round, branchId,tiresTrial) => HUB + '?' + new URLSearchParams({result:String(round),id:state.id,
  ...(branchId?{branch:branchId}:{}),...(tiresTrial?{tires:'1'}:{})});
export function isCurrentChampionshipAdmission(admission) {
  const latest=readChampionship(admission.storage,admission);
  return latest.ok && latest.branchId===admission.branchId &&
    JSON.stringify(latest.state)===JSON.stringify(admission.state);
}
export function admitChampionshipRace(params, { storage } = {}) {
  if (!params.has('season') && !params.has('seasonRound')) return {kind:'single'};
  if ([...params.keys()].some(k=>!allowed.has(k)||params.getAll(k).length!==1) ||
      (params.has('tires')&&params.get('tires')!=='1') || routeFields.some(k=>!params.has(k)) || (params.has('cam')&&!['cockpit','tcam'].includes(params.get('cam'))))
    return {kind:'rejected',reason:'정규 시즌 주소가 아닙니다. 시즌 일정에서 다시 입장해 주세요.'};
  const tiresTrial=params.get('tires')==='1';
  const loaded = readChampionship(storage,{tiresTrial});
  if (!loaded.ok || !loaded.state || params.get('season')!==loaded.state.id)
    return {kind:'rejected',reason:'이 브라우저에서 해당 시즌 저장을 찾을 수 없습니다.'};
  const state = loaded.state;
  if(params.has('branch') ? params.get('branch')!==loaded.branchId :
      loaded.records?.some(c=>c.state.id===state.id&&c.branchId!==loaded.branchId))
    return {kind:'rejected',reason:'이 주소는 현재 선택한 시즌 저장본에 속하지 않습니다. 시즌 일정에서 다시 입장해 주세요.'};
  const number = Number(params.get('seasonRound'));
  if (Number.isInteger(number) && number>=1 && number<=state.results.length)
    return {kind:'archived',href:savedHref(state,number,loaded.branchId,tiresTrial)};
  const round = upcomingChampionshipRace(state);
  if (!round || [...paramsFor(state.id,round)].some(([k,v])=>params.get(k)!==v))
    return {kind:'rejected',reason:'저장된 다음 경기와 주소가 다릅니다. 시즌 일정에서 다시 입장해 주세요.'};
  return {kind:'race',state,round,storage,tiresTrial,branchId:loaded.branchId,volatile:loaded.volatile};
}

// Existing single races deliberately degrade if legacy scripts are cached. A championship must
// not enter an easier fallback or mint points from a 17/20-card/practice/solo/fixture race.
export function qualifyingChampionshipRuntime(admission, profile) {
  if (admission?.kind!=='race') return false;
  const {round}=admission, {race}=profile;
  const trial=admission.tiresTrial===true;
  if(Boolean(profile.tiresTrial)!==trial || Boolean(race?.tireTrial)!==trial || (!trial && tireState(race)))return false;
  if(trial && (race.tireTrial.profile!=='balanced' || race.tireTrial.round!==round.round ||
    race.tireTrial.seasonSeed!==round.seasonSeed))return false;
  return profile.ag07===true && profile.trackId===round.trackId && profile.fullCatalog===true &&
    profile.cardCount===(round.trackId==='harbor-ring'?32:31) && profile.legendary==='integrated' &&
    profile.synergy===true && profile.extendedEvolution===true &&
    profile.damage==='guard' && profile.recovery==='both' && profile.stewarding===false &&
    profile.launchSeed===round.launchSeed && Boolean(race?.launchReaction) && race.seed===round.raceSeed &&
    race.laps===10 && race.tick===0 && profile.selection===true && profile.opponentSelection===true &&
    race.cars.length===8 && race.byId['car-0']?.isPlayer===true &&
    race.byId['car-0']?.slot===8 && race.byId['car-0'].driver.type==='human' &&
    race.cars.filter(car=>!car.isPlayer&&car.driver.type==='ai').length===7;
}

// Accept only the classification made by this particular admitted race. No DOM rank, player-only
// finish, partial/limited settling, or forged score sheet is a season event.
export function championshipFinisher(admission, profile) {
  if (!qualifyingChampionshipRuntime(admission,profile)) throw new Error('정규 시즌 경기 구성 확인 실패');
  const {race}=profile, {state,round,storage,branchId,tiresTrial}=admission;
  let pending=null, committed=null, inFlight=null;
  async function persist(result) {
    if (!pending) {
      if (Boolean(tireState(race))!==Boolean(tiresTrial) || !result || result!==getRaceResult(race) || !race.cars.every(c=>c.finished && c.session.lap===10 &&
          c.session.lapTimes.length===10) || !result.entries.every(e=>Array.isArray(e.augments)&&e.augments.length===4))
        return {ok:false,retry:false,message:'공식 8대 완주·증강 기록이 완전하지 않아 점수를 부여하지 않았습니다.'};
      try {
        // First authenticate the immutable result above, then attach observations from that exact race.
        const receipt=tiresTrial?{...result,entries:result.entries.map(e=>{
          const {compound,remaining}=tireView(race,e.carId);
          return {...e,tire:{compound,remaining}};
        })}:result;
        pending=recordChampionshipResult(state,{round:round.round,trackId:round.trackId,result:receipt});
      }
      catch { return {ok:false,retry:false,message:'공식 경기 기록을 검증하지 못해 점수를 부여하지 않았습니다.'}; }
    }
    let saved;
    try { saved=await saveChampionshipLocked(pending,{storage,tiresTrial,expectedState:state,...(branchId?{expectedBranchId:branchId}:{})}); } catch { saved={ok:false}; }
    if (saved.ok) {
      committed={ok:true,checkpointSettled:!branchId||saved.branchId===branchId,href:savedHref(state,round.round,saved.branchId??branchId,tiresTrial),message:saved.volatile?'경기 결과가 이 탭에만 저장됐습니다. 탭을 닫기 전에 시즌 화면에서 저장 코드를 내보내세요.':'시즌에 경기 결과를 반영했습니다.'};
      return committed;
    }
    const latest=readChampionship(storage,{tiresTrial});
    if (latest.ok && (!latest.state || latest.state.id!==state.id || latest.branchId!==branchId || latest.state.results.length!==state.results.length)) {
      const same=latest.state?.id===state.id && latest.branchId===branchId && latest.state.results.length>=round.round;
      return {ok:false,retry:false,href:same?savedHref(state,round.round,branchId,tiresTrial):hubFor(tiresTrial),message:same
        ? '다른 탭에서 이 경기를 먼저 저장했습니다. 그 기록을 유지합니다.' : '시즌 저장이 바뀌어 이 결과를 덮어쓰지 않았습니다.'};
    }
    if (saved.code==='conflict' || saved.code==='corrupt' || latest.code==='corrupt')
      return {ok:false,retry:false,href:hubFor(tiresTrial),message:'저장된 시즌과 현재 경기가 일치하지 않습니다. 기존 저장은 변경하지 않았습니다.'};
    return {ok:false,retry:true,code:exportChampionshipCode(pending,{tiresTrial}),
      message:'결과를 저장하지 못했습니다. 다시 시도하거나, 닫기 전에 아래 저장 코드를 복사하세요.'};
  }
  return result=>{
    if (committed) return Promise.resolve(committed);
    if (!inFlight) inFlight=persist(result).finally(()=>{inFlight=null;});
    return inFlight;
  };
}
