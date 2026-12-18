// AG07 read-only race HUD: metres of course progress to the immediately
// higher-ranked live car, not time, straight-line separation, or nearest radar.
import { deltaS } from '../sim/track.js';

const PROJECTION_TOLERANCE_METRES=1.5; // discard capped/teleported/misaligned data
const REVERSE_METRES_PER_SECOND=.5;    // ignore near-zero contact/settling noise
const None=Object.freeze({kind:'none'});
const Grid=Object.freeze({kind:'grid'});
const Leader=Object.freeze({kind:'leader'});
const Finish=Object.freeze({kind:'finish'});

function comparable(track,row,entry){
  const s=entry?.session;
  const car=s?.car;
  if(!s?.started||!car||entry.finished||entry.ghost||entry.spin?.active||
     !Number.isFinite(row.progress)||!Number.isFinite(s.s)||
     !Number.isInteger(s.index)||!Number.isFinite(track.heading?.[s.index])||
     !Number.isFinite(car.vx)||!Number.isFinite(car.vy))return false;
  const forward=track.heading[s.index];
  if(car.vx*Math.cos(forward)+car.vy*Math.sin(forward)<-REVERSE_METRES_PER_SECOND)return false;
  return Math.abs(deltaS(track,row.progress,s.s))<=PROJECTION_TOLERANCE_METRES;
}

export function ag07Ahead({raceInfo,track,byId,carId}){
  if(!raceInfo||!track||!byId||!carId)return None;
  if(raceInfo.lights?.phase!=='go')return Grid;
  if(raceInfo.finished)return Finish;
  const rank=raceInfo.position;
  const rows=raceInfo.standings;
  const own=rows?.[rank-1];
  if(!Number.isInteger(rank)||rank<1||own?.id!==carId||own.position!==rank||own.finished)return None;
  if(rank===1)return Leader;
  const ahead=rows?.[rank-2];
  if(!ahead||ahead.position!==rank-1||ahead.id===carId||ahead.finished||
     !Number.isFinite(track.length)||track.length<=0)return None;
  const metres=ahead.progress-own.progress;
  if(!Number.isFinite(metres)||metres<0||metres>=track.length||
     !comparable(track,own,byId[carId])||!comparable(track,ahead,byId[ahead.id]))return None;
  return {kind:'distance',metres,id:ahead.id};
}
