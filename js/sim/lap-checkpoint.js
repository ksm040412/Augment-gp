// Championship v1: deterministic input/decision journal. Store no executable data, live
// driver, renderer, performance clock or imported positions. On restore, all seven AI,
// RNG streams and private effect states are reconstructed by the same real simulation.
import { raceView } from './race.js';
import { augmentationView } from './augment.js';
import { serializeDamage } from './damage.js';
import { serializeRepair } from './damage-recovery.js';
import { synergyRaceView } from './synergy-runtime.js';
import { opponentAugmentReport } from './opponent-augments.js';
import { savedFormat, lapsField } from './race-format.js';
import { hashString } from './rng.js';

export const LAP_CHECKPOINT_VERSION=1;
export const LAP_CHECKPOINT_RULES='ag07-championship-5-6-r1';
export const JUMP_CHECKPOINT_RULES='ag07-championship-jump60-v1';
const MAX_TICKS=216000,MAX_ROWS=100000;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const fraction=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const card=v=>typeof v==='string'&&/^[CRL]\d{2}$/.test(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// All include/exclude choices here are for verification; the journal itself is sufficient
// to rebuild private state. Never import these numbers as physics state or as a result.
function proof(drive){
  const {race,selection}=drive, v=selection.snapshot(), ai=opponentAugmentReport(race);
  const state={world:raceView(race),rng:race.aiRng.state,
    selection:[v.owned,v.remainingRerolls,v.nextLap,v.stopTick,v.offer&&[v.offer.lap,v.offer.revision,v.offer.tier,v.offer.candidates,v.offer.rerollLocks]],
    teams:ai&&Object.entries(ai.cars).map(([id,row])=>[id,row.remainingRerolls,row.history.map(h=>[h.lap,h.cardId,h.tick])]),
    cards:race.cars.map(c=>[c.id,augmentationView(race,c.id),synergyRaceView(race,c.id),race.launchReaction?.view(c.id)]),
    damage:serializeDamage(race),repair:serializeRepair(race)};
  // A fresh live offer has a new lifecycle token. Tokens are not portable saved IDs.
  const text=JSON.stringify(state,(k,x)=>['raceId','offerId'].includes(k)?undefined:x);
  return hashString(text);
}
function refusal(){throw new Error('일치하지 않거나 지원되지 않는 랩 체크포인트입니다.');}
export function validLapCheckpoint(p){
  if(!p||p.v!==1||![LAP_CHECKPOINT_RULES,JUMP_CHECKPOINT_RULES].includes(p.rules)||(p.blueFlagsVersion!==undefined&&p.blueFlagsVersion!==1)||(p.synergyRules!==undefined&&p.synergyRules!==2)||!int(p.setup,0,0xffffffff)||
     !int(p.tick,0,MAX_TICKS)||!savedFormat(p.laps)||!int(p.lap,1,savedFormat(p.laps).laps)||!int(p.witness,0,0xffffffff)||
     !Array.isArray(p.rows)||p.rows.length>MAX_ROWS)return false;
  let n=0,transactions=0;
  for(const r of p.rows){
    if(!Array.isArray(r))return false;
    switch(r[0]){
      case 'f':
        if(r.length!==6||!int(r[1],1,MAX_TICKS)||!fraction(r[2],-1,1)||!fraction(r[3],0,1)||!fraction(r[4],0,1)||!int(r[5],0,1))return false;
        n+=r[1];if(n>p.tick)return false;break;
      case 's': if(r.length!==4||!int(r[1],n+1,n+5)||!int(r[2],0,1)||!int(r[3],0,1))return false;break;
      case 'c': if(r.length!==1)return false;break;
      case 'r': if(r.length!==3||!int(r[1],0,2)||!card(r[2]))return false;transactions++;break;
      case 'e': if(r.length!==2||!card(r[1]))return false;transactions++;break;
      case 'm': if(r.length!==1)return false;transactions++;break;
      default:return false;
    }
    if(transactions>10)return false;
  }
  return n===p.tick;
}

export function makeLapCheckpointControl(drive,settings,{onCheckpoint,onError}={},advance,clearLive){
  const blueFlagsVersion=drive.race.blueFlags?.version;
  const setup=hashString(JSON.stringify(blueFlagsVersion ? {...settings,blueFlagsVersion} : settings));
  const rules=settings.jumpStart?JUMP_CHECKPOINT_RULES:LAP_CHECKPOINT_RULES;
  let rows=[],replaying=false,unavailable=false,restoreFailed=false,active=false;
  let down=false,braked=false,lastBoundaryTick=0;
  function push(row){
    if(replaying||unavailable)return;
    if(rows.length>=MAX_ROWS||drive.race.tick>MAX_TICKS){unavailable=true;onError?.(Error('체크포인트 기록 한도 초과'));return;}
    rows.push(row);
  }
  const snapshot=()=>{
    if(unavailable||restoreFailed||drive.race.tick!==lastBoundaryTick||drive.race.finishOrder.length===8||drive.session.lap>=drive.race.laps)refusal();
    return {v:1,rules,setup,...lapsField(drive.race.laps),...(blueFlagsVersion?{blueFlagsVersion}:{}),...(settings.synergyRules?{synergyRules:settings.synergyRules}:{}),tick:drive.race.tick,lap:Math.min(drive.race.laps,drive.session.lap+1),
      rows:rows.map(row=>row.slice()),witness:proof(drive)};
  };
  function boundary(reason){
    lastBoundaryTick=drive.race.tick;
    if(!onCheckpoint||replaying||unavailable||drive.race.byId[drive.carId].finished)return;
    try{onCheckpoint(snapshot(),reason);}catch(e){onError?.(e);}
  }
  function frame(f){
    if(replaying||unavailable)return;
    if(drive.race.tick>=MAX_TICKS){unavailable=true;onError?.(Error('체크포인트 시간 한도 초과'));return;}
    const r=rows.at(-1);
    if(r?.[0]==='f'&&r[2]===f.steer&&r[3]===f.throttle&&r[4]===f.brake&&r[5]===f.recover){r[1]++;return;}
    push(['f',1,f.steer,f.throttle,f.brake,f.recover]);
  }
  function edge(t,d,b){
    d=!!d;b=!!b;if(down===d&&braked===b)return;
    down=d;braked=b;push(['s',t,+d,+b]);
  }
  function clear(){down=false;braked=false;if(rows.at(-1)?.[0]!=='c')push(['c']);}
  function decision(cmd){push(cmd);boundary({r:'reroll',m:'repair',e:'equip'}[cmd[0]]);}
  async function restore(p,{yieldTask=()=>new Promise(r=>setTimeout(r,0))}={}){
    if(active||rows.length||drive.race.tick!==0||restoreFailed||replaying||!validLapCheckpoint(p)||p.rules!==rules||p.setup!==setup||savedFormat(p.laps).laps!==drive.race.laps||p.blueFlagsVersion!==blueFlagsVersion||p.synergyRules!==settings.synergyRules)refusal();
    // Synchronous validation and copy before first yield; the recycler/DOM cannot
    // mutate the supplied journal under a partially replayed deterministic race.
    const saved=p.rows.map(r=>r.slice()), expected=[p.tick,p.lap,p.witness];
    replaying=true;
    try{
      let steps=0;
      for(const r of saved){
        if(r[0]==='f'){
          const [,count,steer,throttle,brake,recover]=r;
          for(let i=0;i<count;i++){
            if(drive.selection.held||drive.race.finishOrder.length===8)refusal();
            advance({steer,throttle,brake,recover});
            if(++steps%480===0)await yieldTask();
          }
        }else if(r[0]==='s'){
          if(!drive.race.launchReaction?.active||drive.selection.held)refusal();
          drive.race.launchReaction.input(drive.carId,r[1],r[2],r[3]);down=!!r[2];braked=!!r[3];
        }else if(r[0]==='c'){
          drive.race.launchReaction?.clear(drive.carId);down=braked=false;
        }else{
          const v=drive.selection.snapshot(),o=v.offer;if(!o)refusal();
          let result;
          if(r[0]==='r')result=drive.selection.reroll({offerId:o.id,index:r[1],expectedCardId:r[2]});
          if(r[0]==='m')result=drive.selection.emergencyRepair({offerId:o.id});
          if(r[0]==='e')result=drive.confirmSelection({offerId:o.id,cardId:r[1],actionToken:v.actionToken});
          if(!result?.ok)refusal();
        }
      }
      if(lastBoundaryTick!==drive.race.tick||!same(expected,[drive.race.tick,drive.session.lap+1,proof(drive)]))refusal();
      rows=saved;active=true;clearLive();
      return true;
    }catch(e){restoreFailed=true;throw e;}finally{replaying=false;}
  }
  return {public:Object.freeze({snapshot,restore}),frame,edge,clear,boundary,decision,
    get replaying(){return replaying;},get failed(){return restoreFailed;}};
}
