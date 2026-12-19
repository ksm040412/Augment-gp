// Experimental sporting comparison only. Never imported by live race code.
// The stopwatch/ranking is evaluated after A has already simulated; no physics or inputs change.
import { pathToFileURL } from 'node:url';
import { RACE_POINTS } from '../js/sim/race-results.js';
import { FIXTURES, runFixture } from './rear-contact-study.mjs';

export const SECONDS = Object.freeze([0, 1, 2, 3]);
export const STRONG_CLOSING = 18; // Proposed trial gate, m/s along impact normal
export const MERGE_TICKS = 120; // 2 logical seconds at 60 Hz
const round = x => +x.toFixed(2);
const clean = x => !!x && x.surface==='asphalt' && x.grassTicks===0 && x.wallTicks===0 && x.recoveries===0;

export function assessIncident(e, {replayAvoidable = false, minimumClosing = 8} = {}) {
  if (!e || !Number.isInteger(e.tick) || e.tick<1 || typeof e.offender!=='string' ||
      typeof e.counterpart!=='string' || e.offender===e.counterpart) return 'unverified';
  if (e.chain!==false) return e.chain===true?'chain':'unverified';
  if (e.line!==true) return 'side-or-ambiguous';
  if (e.leadingEmergency!==false) return e.leadingEmergency===true?'lead-braking':'unverified';
  if (!Number.isFinite(e.normalClosing) || e.normalClosing<8) return 'low-energy';
  if (!Number.isInteger(e.warningTicks) || e.warningTicks<18 || e.room!==true) return 'insufficient-warning';
  if (!replayAvoidable) return 'needs-clean-counterfactual';
  if (e.normalClosing<minimumClosing) return 'warning-only';
  return 'eligible';
}

export function buildLedger(evidence, {replayAvoidable = false, mergeTicks = MERGE_TICKS, minimumClosing = 8} = {}) {
  if (!Number.isFinite(minimumClosing) || minimumClosing<8) throw Error('Invalid sporting closing-speed gate');
  if (!Number.isSafeInteger(mergeTicks) || mergeTicks<1) throw Error('Invalid sporting merge window');
  const ordered=[...evidence].sort((a,b)=>a.tick-b.tick || String(a.offender).localeCompare(String(b.offender)) ||
    String(a.counterpart).localeCompare(String(b.counterpart)));
  const last=new Map(), counted=[];
  const decisions=ordered.map(e=>{
    let reason=assessIncident(e,{replayAvoidable,minimumClosing});
    if(reason==='eligible') {
      // Window anchored on the last charged incident, not extended by every duplicate.
      // A fresh qualifying impact may count after the window; same-impact episodes are not new evidence.
      if(e.tick-(last.get(e.offender)??-Infinity)<mergeTicks) reason='same-window';
      else {last.set(e.offender,e.tick);counted.push(e);}
    }
    return {tick:e.tick,offender:e.offender,counterpart:e.counterpart,reason};
  });
  return {decisions,counted};
}

export function adjustedResult(result, ledger, seconds) {
  if (!SECONDS.includes(seconds)) throw Error('Unknown time-penalty amount');
  // The official game intentionally has no final result if any car is still unclassified.
  if (!result || result.entries.length!==RACE_POINTS.length || result.entries.some(e=>!Number.isFinite(e.finishTime))) return null;
  if (new Set(result.entries.map(e=>e.carId)).size!==RACE_POINTS.length) return null;
  const entries=result.entries.map((entry,n)=>{
    const penaltySeconds=ledger.counted.filter(x=>x.offender===entry.carId).length*seconds;
    return {...entry,rawOrder:n,rawRank:entry.rank,penaltySeconds,
      adjustedFinishTime:entry.finishTime+penaltySeconds,
      adjustedElapsedTime:entry.elapsedTime+penaltySeconds};
  }).sort((a,b)=>Math.abs(a.adjustedFinishTime-b.adjustedFinishTime)<1e-9?
    a.rawOrder-b.rawOrder:a.adjustedFinishTime-b.adjustedFinishTime)
    .map(({rawOrder,...e},n)=>({...e,rank:n+1,points:RACE_POINTS[n]}));
  return {entries,pointsTotal:entries.reduce((n,e)=>n+e.points,0)};
}

export function compareTimeFixture(name, {swapped=false}={}) {
  if(!Object.hasOwn(FIXTURES,name))throw Error('Unknown fixture '+name);
  const o=FIXTURES[name];
  const raw=runFixture(o,{sporting:true,swapped});
  const leadTape=raw.commands.map(f=>f[1]);
  const braking=runFixture(o,{variant:'brake',sporting:true,swapped,leadTape});
  const cleanStock=clean(raw.exit), cleanBraking=clean(braking.exit);
  // To show actual avoidability, the alternate brakes using the same front-car commands,
  // from the exact same starting pose. Both trials still use unmodified engine physics.
  // For the staged official example require an actual finish and zero rear-car contacts
  // on the counterfactual; for the segment require a clean exit and no rear contact.
  const replayAvoidable=!!(braking.end.contacts===0&&braking.end.brakeTicks>0&&
    (cleanBraking||(!!braking.officialResult&&clean(braking.finishDriving))));
  const ledger=buildLedger(raw.evidence,{replayAvoidable});
  const strongLedger=buildLedger(raw.evidence,{replayAvoidable,minimumClosing:STRONG_CLOSING});
  const officialStock=raw.officialResult, officialBraking=braking.officialResult;
  const driver=swapped?'car-1':'car-0';
  return {fixture:name, driver, evidence:raw.evidence, ledger, strongLedger, replayAvoidable,
    segment:{raw:raw.exit,braking:braking.exit,cleanStock,cleanBraking},
    result:officialStock?{raw:officialStock,cleanBraking:officialBraking,rawSurface:raw.finishDriving,brakingSurface:braking.finishDriving}:null,
    sensitivity:SECONDS.map(seconds=>{
      const adjusted=adjustedResult(officialStock,ledger,seconds);
      const strict=adjustedResult(officialStock,strongLedger,seconds);
      const driverResult=adjusted?.entries.find(x=>x.carId===driver)??null;
      const penaltySeconds=ledger.counted.filter(x=>x.offender===driver).length*seconds;
      const cleanExitDelta=cleanStock&&cleanBraking?round(raw.exit.sec+penaltySeconds-braking.exit.sec):null;
      const strongPenaltySeconds=strongLedger.counted.filter(x=>x.offender===driver).length*seconds;
      const strongCleanExitDelta=cleanStock&&cleanBraking?round(raw.exit.sec+strongPenaltySeconds-braking.exit.sec):null;
      return {seconds,penaltySeconds,cleanExitDelta,driverResult,adjustedOrder:adjusted?.entries.map(e=>e.carId)??null,
        strongPenaltySeconds,strongCleanExitDelta,strongDriverResult:strict?.entries.find(x=>x.carId===driver)??null};
    }),
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const wanted=process.argv.slice(2), cases=wanted.length?wanted:Object.keys(FIXTURES);
  for(const name of cases) console.log(JSON.stringify(compareTimeFixture(name)));
}
