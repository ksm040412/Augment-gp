// The URL is a replayable description, never the authority for season membership or scoring.
import { upcomingChampionshipRace, recordChampionshipResult, championshipStandings } from '../sim/championship.js';
import { readChampionship, saveChampionshipLocked, exportChampionshipCode, flushCareerReceipts } from './championship-storage.js?v=helmet4';
import { raceFormat, lapsField } from '../sim/race-format.js';
import { getRaceResult } from '../sim/race-results.js';
import { CAREER_RECORD_VERSION, careerBestLapLoadout, careerEvent, careerRoundView } from '../sim/career.js?v=helmet4';
import { captureCareerAdmission, careerReceiptEpoch, validCareerAdmission, ambiguousCareerReceipt, readCareer, acknowledgeCareerAwards } from './career-storage.js?v=helmet4';
export { captureCareerAdmission };

export const CHAMPIONSHIP_RACE_VERSION = 7;
const HUB = './season.html';
const routeFields = Object.freeze(['view','race','season','seasonRound','round','diff','track','seasonSeed','launchSeed']);
const allowed = new Set([...routeFields, 'cam','branch','laps']);
// 10랩은 주소에 붙이지 않는다 → 이전에 열어 둔 시즌 주소도 그대로 이어진다
const lapsParam = round => lapsField(round.laps).laps?.toString() ?? null;

function paramsFor(id, round) {
  const laps=lapsParam(round);
  return new URLSearchParams({view:'3d', race:'1', season:id, seasonRound:String(round.round),
    round:String(round.round), diff:round.difficulty, track:round.trackId,
    seasonSeed:String(round.seasonSeed), launchSeed:String(round.launchSeed),...(laps?{laps}:{})});
}
export function championshipRaceHref(state, branchId) {
  const round = upcomingChampionshipRace(state);
  if(!round)return null;
  const params=paramsFor(state.id,round);
  if(branchId)params.set('branch',branchId);
  return './?' + params;
}
const savedHref = (state, round, branchId) => HUB + '?' + new URLSearchParams({result:String(round),id:state.id,
  ...(branchId?{branch:branchId}:{})});
export function isCurrentChampionshipAdmission(admission) {
  const latest=readChampionship(admission.storage);
  return latest.ok && latest.branchId===admission.branchId &&
    JSON.stringify(latest.state)===JSON.stringify(admission.state);
}
export function admitChampionshipRace(params, { storage } = {}) {
  if (!params.has('season') && !params.has('seasonRound')) return {kind:'single'};
  if ([...params.keys()].some(k=>!allowed.has(k)||params.getAll(k).length!==1) ||
      routeFields.some(k=>!params.has(k)) || (params.has('cam')&&!['cockpit','tcam'].includes(params.get('cam'))))
    return {kind:'rejected',reason:'정규 시즌 주소가 아닙니다. 시즌 일정에서 다시 입장해 주세요.'};
  const loaded = readChampionship(storage);
  if (!loaded.ok || !loaded.state || params.get('season')!==loaded.state.id)
    return {kind:'rejected',reason:'이 브라우저에서 해당 시즌 저장을 찾을 수 없습니다.'};
  const state = loaded.state;
  if(params.has('branch') ? params.get('branch')!==loaded.branchId :
      loaded.records?.some(c=>c.state.id===state.id&&c.branchId!==loaded.branchId))
    return {kind:'rejected',reason:'이 주소는 현재 선택한 시즌 저장본에 속하지 않습니다. 시즌 일정에서 다시 입장해 주세요.'};
  const number = Number(params.get('seasonRound'));
  if (Number.isInteger(number) && number>=1 && number<=state.results.length)
    return {kind:'archived',href:savedHref(state,number,loaded.branchId)};
  const round = upcomingChampionshipRace(state);
  if (!round || params.get('laps')!==lapsParam(round) || [...paramsFor(state.id,round)].some(([k,v])=>params.get(k)!==v))
    return {kind:'rejected',reason:'저장된 다음 경기와 주소가 다릅니다. 시즌 일정에서 다시 입장해 주세요.'};
  return {kind:'race',state,round,storage,branchId:loaded.branchId,volatile:loaded.volatile};
}

// Existing single races deliberately degrade if legacy scripts are cached. A championship must
// not enter an easier fallback or mint points from a 17/20-card/practice/solo/fixture race.
export function qualifyingChampionshipRuntime(admission, profile) {
  if (admission?.kind!=='race') return false;
  const {round}=admission, {race}=profile;
  return profile.ag07===true && profile.trackId===round.trackId && profile.fullCatalog===true &&
    profile.cardCount===(round.trackId==='harbor-ring'?32:31) && profile.legendary==='integrated' &&
    profile.synergy===true && profile.extendedEvolution===true &&
    profile.damage==='guard' && profile.recovery==='both' && profile.stewarding===false &&
    profile.launchSeed===round.launchSeed && Boolean(race?.launchReaction) && race.seed===round.raceSeed &&
    race.laps===round.laps && race.tick===0 && profile.selection===true && profile.opponentSelection===true &&
    race.cars.length===8 && race.byId['car-0']?.isPlayer===true &&
    race.byId['car-0']?.slot===8 && race.byId['car-0'].driver.type==='human' &&
    race.cars.filter(car=>!car.isPlayer&&car.driver.type==='ai').length===7;
}

// Observe existing official classification, not DOM, last-rendered timers, or player slot.
// Unique fastest is awarded only with eight trustworthy official lap measurements.
function measuredCareerEvent(race,state,round,cooked,result,branchId){
  const mine=result.entries.find(row=>row.carId==='car-0');
  const bests=result.entries.filter(e=>!(e.retired&&e.bestLap===null)).map(e=>e.bestLap); // 한 랩도 못 끝낸 리타이어는 견줄 기록이 없다
  const fastestLap=bests.every(v=>Number.isFinite(v)&&v>0)
    ? bests.filter(t=>Math.abs(t-Math.min(...bests))<1e-7).length===1 && Math.abs(mine.bestLap-Math.min(...bests))<1e-7
    : null;
  let final=null;
  if(round.round===10){
    const position=championshipStandings(cooked).find(e=>e.carId==='car-0');
    final={rank:position.rank,points:position.points,wins:position.wins,podiums:position.podiums,
      rounds:cooked.results.map(r=>({trackId:r.trackId,rank:r.result.entries.find(e=>e.carId==='car-0').rank}))};
  }
  return careerEvent({runId:state.id,round:round.round,trackId:round.trackId,difficulty:round.difficulty,...lapsField(round.laps),
    rank:mine.rank,points:mine.points,elapsedMs:Math.round(mine.elapsedTime*1000),
    bestLapMs:mine.bestLap===null?null:Math.round(mine.bestLap*1000),fastestLap,
    augments:mine.augments,recordVersion:CAREER_RECORD_VERSION,branchId,
    ...careerBestLapLoadout(race.byId['car-0']?.session?.lapTimes,mine.bestLap,mine.augments,round.laps),
    overtakes:Array.isArray(race.overtakes?.log)?race.overtakes.log.filter(e=>e.passerId==='car-0').length:null,
    final});
}

// Accept only the classification made by this particular admitted race. No DOM rank, player-only
// finish, partial/limited settling, or forged score sheet is a season event.
export function championshipFinisher(admission, profile) {
  if (!qualifyingChampionshipRuntime(admission,profile)) throw new Error('정규 시즌 경기 구성 확인 실패');
  const {race}=profile, {state,round,storage,branchId}=admission;
  const careerEnabled=profile.careerEnabled===true||profile.careerStorage!==undefined;
  const careerStorage=profile.careerStorage;
  // A resumed race keeps its original proof, including an unknown proof.
  // Reading a newly reset ledger at finish never reassigns an older race.
  const opened=Object.hasOwn(profile,'careerAdmission')?
    (validCareerAdmission(profile.careerAdmission)?profile.careerAdmission:{epoch:null,witness:null}):
    (careerEnabled?captureCareerAdmission(careerStorage):null);
  let pending=null, committed=null, inFlight=null, careerReceipt=null, authentic=null;
  async function persist(result) {
    if (!pending) {
      if (!result || result!==getRaceResult(race) || !race.cars.every(c=>race.retired?.includes(c.id) ? !c.finished&&!c.isPlayer : c.finished && c.session.lap===round.laps &&
          c.session.lapTimes.length===round.laps) || !result.entries.every(e=>Array.isArray(e.augments)&&(e.retired||e.augments.length===raceFormat(round.laps).cards)))
        return {ok:false,retry:false,message:'공식 8대 완주·증강 기록이 완전하지 않아 점수를 부여하지 않았습니다.'};
      try { pending=recordChampionshipResult(state,{round:round.round,trackId:round.trackId,result});authentic=result; }
      catch { return {ok:false,retry:false,message:'공식 경기 기록을 검증하지 못해 점수를 부여하지 않았습니다.'}; }
    }
    if(result!==authentic)return {ok:false,retry:false,message:'이 경기의 확정 원본과 다른 결과는 저장하지 않습니다.'};
    if(careerEnabled&&!careerReceipt){
      // The official season still commits if no career generation can be proven.
      try {careerReceipt={...opened,event:measuredCareerEvent(race,state,round,pending,result,branchId)};}
      catch {return {ok:false,retry:false,message:'정규 커리어 기록을 검증하지 못했습니다. 기존 시즌을 변경하지 않았습니다.'};}
    }
    let saved;
    try { saved=await saveChampionshipLocked(pending,{storage,expectedState:state,...(branchId?{expectedBranchId:branchId}:{}),
      ...(careerReceipt?{careerReceipt}:{})}); } catch { saved={ok:false}; }
    if (saved.ok) {
      let career=null, careerPending=false, careerConflict=false, careerHeld=false;
      if(careerReceipt){
        if(saved.volatile)careerPending=true;
        else {
          // Award only after the official write exists. A failure is a recoverable
          // ledger update; the durable outbox survives a hard refresh or quit.
          try{
            const applied=await flushCareerReceipts({storage,careerStorage});
            const c=applied.ok?readCareer(careerStorage):applied;
            if(c.ok){
              const known=careerRoundView(c.data.events,state.id,round.round);
              if(c.data.epoch===careerReceiptEpoch(careerReceipt) && known && JSON.stringify(known.event)===JSON.stringify(careerReceipt.event)){
                // A browser may close or refresh at any stage; claiming this
                // visual summary cannot alter earned badges or add any XP.
                const claim=applied.newlyEarned?.length||applied.newLiveries?.length||applied.newHelmets?.length?
                  await acknowledgeCareerAwards(applied.newlyEarned??[],{liveryIds:applied.newLiveries??[],helmetIds:applied.newHelmets??[],epoch:c.data.epoch,storage:careerStorage}):null;
                career={...known,nickname:c.data.nickname,titleId:c.data.achievements.title,awardIds:claim?.acknowledged??[],newLiveries:claim?.acknowledgedLiveries??[],newHelmets:claim?.acknowledgedHelmets??[]};
              }
              else if(ambiguousCareerReceipt(careerReceipt) && careerReceiptEpoch(careerReceipt)!==c.data.epoch)careerHeld=true;
              else careerConflict=true;
            } else careerPending=true;
          }catch{careerPending=true;}
        }
      }
      committed={ok:true,seasonVolatile:saved.volatile===true,seasonPoints:championshipStandings(saved.state).find(e=>e.carId==='car-0')?.points,checkpointSettled:!branchId||saved.branchId===branchId,href:savedHref(state,round.round,saved.branchId??branchId),
        ...(career?{career}:{}),...(careerPending||careerHeld?{careerPending:true}:{}),
        message:saved.volatile?(careerReceipt?'경기 결과가 이 탭에만 있습니다. 기기에 영구 저장한 뒤 커리어에 반영됩니다.':'경기 결과가 이 탭에만 저장됐습니다. 탭을 닫기 전에 시즌 화면에서 저장 코드를 내보내세요.'):
          careerHeld?'시즌 승점은 저장했습니다. 어느 커리어에 속한 경기인지 확인할 수 없어 XP는 보류했습니다. 커리어 화면에서 기록을 확인하세요.':
          careerPending?'시즌에 결과를 반영했습니다. 커리어 화면에서 XP 저장을 다시 시도할 수 있습니다.':careerConflict?'시즌은 저장했습니다. 이미 확정된 커리어 기록이나 초기화한 커리어에 이 경기의 XP를 더하지 않았습니다.':'시즌에 경기 결과를 반영했습니다.'};
      return committed;
    }
    const latest=readChampionship(storage);
    if (latest.ok && (!latest.state || latest.state.id!==state.id || latest.branchId!==branchId || latest.state.results.length!==state.results.length)) {
      const same=latest.state?.id===state.id && latest.branchId===branchId && latest.state.results.length>=round.round;
      return {ok:false,retry:false,href:same?savedHref(state,round.round,branchId):HUB,message:same
        ? '다른 탭에서 이 경기를 먼저 저장했습니다. 그 기록을 유지합니다.' : '시즌 저장이 바뀌어 이 결과를 덮어쓰지 않았습니다.'};
    }
    if (saved.code==='conflict' || saved.code==='corrupt' || latest.code==='corrupt')
      return {ok:false,retry:false,href:HUB,message:'저장된 시즌과 현재 경기가 일치하지 않습니다. 기존 저장은 변경하지 않았습니다.'};
    return {ok:false,retry:true,code:exportChampionshipCode(pending),
      message:'결과를 저장하지 못했습니다. 다시 시도하거나, 닫기 전에 아래 저장 코드를 복사하세요.'};
  }
  return result=>{
    if (committed) return Promise.resolve(committed);
    if (!inFlight) inFlight=persist(result).finally(()=>{inFlight=null;});
    return inFlight;
  };
}
