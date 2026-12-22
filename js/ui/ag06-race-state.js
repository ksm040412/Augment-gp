// AG06 presentation only. Positions are authoritative, but in-flight gap
// seconds are not available. No fake gap from dist/current speed.
const seconds=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
const DEFAULTS=Object.freeze({camera:'tcam',autoAccel:false,minimap:true,rearView:false,touchControls:true,hudSize:'standard',fps:false});
export const ag06Settings=(camera,fps)=>({...DEFAULTS,camera:camera==='cockpit'?'cockpit':'tcam',fps:fps===true});
export function acceptedAG06Setting(key,value) {
  if(key==='camera')return value==='tcam'||value==='cockpit';
  if(key==='hudSize')return value==='standard'||value==='compact';
  return ['autoAccel','minimap','rearView','touchControls','fps'].includes(key)&&typeof value==='boolean';
}
export function ag06Telemetry({raceInfo,view,car,artView,dash,trackName,paused}) {
  // AI 없는 자유주행: 순위·상대·총 랩 수가 없다. 직전 랩을 대신 보여 준다
  if(raceInfo?.free)return {free:true,rank:null,total:null,trackName,grid:false,locked:false,tick:raceInfo.tick,
    lap:view.started?view.lap+1:null,maxLaps:null,elapsed:view.started?seconds(view.lapTime):null,
    best:seconds(view.bestLap),last:seconds(view.lastLap),gap:null,finishTime:null,
    speed:Number(dash.speed)||0,reverse:!!dash.rev,autoAccel:!!dash.auto,paused:!!paused,
    view:artView,finished:false,spin:false,recoveries:view.recoveries??0,visible:artView==='tcam'||artView==='cockpit'};
  const rank=Number.isInteger(raceInfo?.position)?raceInfo.position:null;
  const total=Number.isInteger(raceInfo?.cars)?raceInfo.cars:null;
  const maxLaps=Number.isInteger(raceInfo?.laps)?raceInfo.laps:null;
  const grid=raceInfo?.lights?.phase!=='go';
  const finished=!!raceInfo?.finished;
  const slot=Number.isInteger(raceInfo?.slot)?raceInfo.slot:null;
  const standings=raceInfo?.standings;
  const own=rank>=1&&standings?.[rank-1];
  const ahead=rank>1&&standings?.[rank-2];
  const finish=seconds(own?.finishTime ?? car?.finishTime);
  const aheadFinish=seconds(ahead?.finishTime);
  // Timing original official results: common race-light offset, only at finish.
  const goTick=raceInfo?.lights?.goTick;
  const finishTime=finished&&finish!==null&&Number.isInteger(goTick)?Math.max(0,finish-goTick/60):null;
  const gap=finished&&finish!==null&&ahead?.finished&&aheadFinish!==null?Math.max(0,finish-aheadFinish):null;
  return {
    rank:grid?(slot??rank):rank,total,trackName,grid,locked:grid,tick:raceInfo?.tick??view.tick,leader:!grid&&rank===1,
    lap:finished?maxLaps:!grid&&maxLaps?Math.min(maxLaps,Math.max(1,view.lap+1)):null,maxLaps,
    elapsed:finished?seconds(view.lastLap):!grid&&view.started?seconds(view.lapTime):null,
    best:seconds(view.bestLap),gap,gapKind:gap!==null?'finish':null,finishTime,
    speed:Number(dash.speed)||0,reverse:!!dash.rev,autoAccel:!!dash.auto,paused:!!paused,
    view:artView,finished,spin:!!car?.spin?.active,recoveries:view.recoveries??0,
    visible:artView==='tcam'||artView==='cockpit',
  };
}
