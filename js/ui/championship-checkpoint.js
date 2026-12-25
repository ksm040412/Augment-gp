// Browser-local 5-6 save. A checkpoint is private to a saved branch and the next
// unscored round. Only checkpoints produced and replay-validated by the game
// can advance the fresh admitted race.
import { upcomingChampionshipRace } from '../sim/championship.js';
import { lapsField } from '../sim/race-format.js';
import { findGarageHelmet } from '../sim/garage-helmets.js';
import { validCareerAdmission } from './career-storage.js?v=helmet4';

export const CHAMPIONSHIP_CHECKPOINT_VERSION=1;
const CHECKPOINT_KEY_PREFIX='augment-gp.championship.checkpoint.v1.';
const RULES='ag07-fixed-10x10-60hz-checkpoint-v1';
const MAX_BYTES=1_350_000;
const helmetForCheckpoint=id=>typeof id==='string'&&findGarageHelmet(id)?.id===id?id:'helmet-original';
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const failure=(code,message)=>({ok:false,code,message});
const unavailable=()=>failure('unavailable','랩 체크포인트를 저장하지 못했습니다. 이전에 저장된 지점은 변경하지 않았습니다.');
const unreadable=()=>failure('read-failed','랩 저장소를 읽지 못했습니다. 기존 기록은 그대로입니다. 저장 권한을 확인하고 다시 시도하세요.');
function stores(){
  let durable=null,temporary=null;
  try{durable=globalThis.localStorage;}catch{}
  try{temporary=globalThis.sessionStorage;}catch{}
  return {durable,temporary};
}
function bindingOf(snapshot){
  if(snapshot?.ok===false||!snapshot?.state||!(/^[a-zA-Z0-9_.:-]{1,160}$/).test(snapshot.branchId??''))return null;
  const r=upcomingChampionshipRace(snapshot.state);
  return r?{branch:snapshot.branchId,id:snapshot.state.id,round:r.round,track:r.trackId,...lapsField(r.laps),
    difficulty:r.difficulty,seasonSeed:r.seasonSeed,launchSeed:r.launchSeed,raceSeed:r.raceSeed}:null;
}
const bindingKey=b=>CHECKPOINT_KEY_PREFIX+encodeURIComponent(b.branch)+'.'+b.round;
const bindingEqual=(a,b)=>plain(a)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
function decode(raw,binding){
  if(raw===null)return null;
  if(typeof raw!=='string'||raw.length>MAX_BYTES)throw Error('invalid size');
  const x=JSON.parse(raw);
  if(!plain(x)||!Number.isSafeInteger(x.sequence)||x.sequence<1||x.sequence>=Number.MAX_SAFE_INTEGER-1)
    throw Error('invalid revision');
  if(x.version!==CHAMPIONSHIP_CHECKPOINT_VERSION||x.rules!==RULES)throw Error('unsupported version');
  if(!bindingEqual(x.binding,binding)||(!plain(x.payload)&&x.payload!==null)||
    (Object.hasOwn(x,'careerAdmission')&&!validCareerAdmission(x.careerAdmission)))throw Error('invalid context');
  return x;
}
// Compact equality witness for optimistic storage reconciliation, not a
// security boundary. Legacy checkpoint envelopes do not carry a revision ID.
function fingerprint(raw){
  if(raw===null)return 'empty';
  let a=0x811c9dc5,b=0x9e3779b9;
  for(let i=0;i<raw.length;i++){
    const c=raw.charCodeAt(i);
    a=Math.imul(a^c,0x01000193);
    b=Math.imul((b+c)^i,0x85ebca6b);
  }
  return raw.length+':'+(a>>>0)+':'+(b>>>0);
}
function from(store,key,binding){
  let raw;
  try{if(!store)throw Error('unavailable');raw=store.getItem(key);}
  catch{return {store,readFailed:true};}
  try{return {store,raw,value:decode(raw,binding)};}
  catch{return {store,raw,value:null,invalid:true};}
}
function best(binding,access,volatile){
  const key=bindingKey(binding);
  const durable=from(access.durable,key,binding),temporary=from(access.temporary,key,binding);
  const records=volatile?[temporary,durable]:[durable,temporary];
  const valid=records.filter(x=>x.value).sort((a,b)=>b.value.sequence-a.value.sequence);
  // Incomparable histories with the same revision (e.g. concurrent writes) are
  // never resolved by overwriting either one or choosing arbitrarily.
  const sameRevision=valid.length>1&&valid[0].value.sequence===valid[1].value.sequence&&valid[0].raw!==valid[1].raw;
  const fallback=temporary.value?.durableBase;
  const unknownPredecessor=!durable.readFailed&&typeof fallback==='string'&&durable.raw!==temporary.raw&&
    (durable.value?.sequence??0)<temporary.value.sequence&&fingerprint(durable.raw)!==fallback;
  const conflict=sameRevision||unknownPredecessor;
  return {records,key,conflict,current:conflict?null:valid[0]??null,
    invalid:records.some(x=>x.invalid), readFailed:records.some(x=>x.readFailed)};
}
function asRead(seen,access){
  if(seen.readFailed)return unreadable();
  if(seen.conflict)return failure('conflict','두 랩 저장본이 서로 달라 자동으로 이어가지 않았습니다.');
  if(seen.invalid)return failure('invalid','랩 저장본이 손상되었거나 이 버전에서 열 수 없습니다.');
  const current=seen.current;
  if(!current)return {ok:true,kind:'none'};
  const temporary=current.store!==access.durable&&
    seen.records.every(r=>r.store!==access.durable||r.raw!==current.raw);
  return current.value.payload?{ok:true,kind:'checkpoint',payload:current.value.payload,temporary,...(current.value.careerAdmission?{careerAdmission:current.value.careerAdmission}:{}),...(typeof current.value.liveryId==='string'?{liveryId:current.value.liveryId}:{}),...(Object.hasOwn(current.value,'helmetId')?{helmetId:helmetForCheckpoint(current.value.helmetId)}:{})}:
    {ok:true,kind:'none',temporary};
}
export function readChampionshipCheckpoint(snapshot,access=stores()){
  const binding=bindingOf(snapshot);
  return binding?asRead(best(binding,access,!!snapshot.volatile),access):{ok:true,kind:'none'};
}
export function hasChampionshipCheckpoint(snapshot){
  return readChampionshipCheckpoint(snapshot).kind==='checkpoint';
}

export function openChampionshipCheckpoint(snapshot,{access=stores(),stillCurrent=()=>true,liveryId,helmetId,
    locks=globalThis.navigator?.locks,careerAdmission}={}){
  const binding=bindingOf(snapshot);
  if(!binding)return null;
  const volatile=!!snapshot.volatile, key=bindingKey(binding);
  const initial=best(binding,access,volatile);
  // Keep the last verified bytes of each slot (including a verified null).
  // A currently unreadable slot is neither empty nor a write destination.
  const initialResult=asRead(initial,access);
  const pinnedLivery=initialResult.kind==='checkpoint'?(initialResult.liveryId??'original'):liveryId;
  const pinnedHelmet=helmetForCheckpoint(initialResult.kind==='checkpoint'?initialResult.helmetId:helmetId);
  const opening=initialResult.kind==='checkpoint'?
    (initialResult.careerAdmission??{epoch:null,witness:null}):careerAdmission;
  const observed=initial.records.map(r=>r.readFailed?undefined:r.raw);
  const revisions=initial.records.map(r=>r.value?.sequence??0);
  let queue=Promise.resolve(), closed=false;
  function write(payload,{replaceInvalid=false,close=false}={}){
    const transaction=()=>{
      if(closed||!stillCurrent())return failure('stale','현재 선택한 시즌 또는 라운드가 변경되어 랩 저장을 중단했습니다.');
      const seen=best(binding,access,volatile);
      if(seen.conflict&&!replaceInvalid)return failure('conflict','다른 탭의 랩 저장본을 덮어쓰지 않았습니다.');
      if(seen.invalid&&!replaceInvalid)return failure('invalid','기존 랩 저장본을 확인할 수 없어 덮어쓰지 않았습니다.');
      if(initial.readFailed||(replaceInvalid&&seen.readFailed))return unreadable();
      if(seen.records.some((r,i)=>!r.readFailed&&r.raw!==observed[i]))
        return failure('stale','다른 탭이 이 경기의 저장 지점을 바꿨습니다. 기존 기록을 보존했습니다.');
      const sequence=Math.max(0,...revisions)+1;
      if(seen.records.find(r=>r.store===access.temporary)?.readFailed)return unreadable();
      const preferred=volatile?[access.temporary]:[access.durable,access.temporary];
      if(replaceInvalid&&seen.invalid){
        // The restart explicitly replaces unusable data, but only where it
        // originated. Do not silently erase another slot on partial failure.
        if(seen.records.filter(r=>r.invalid).length!==1)return failure('conflict','손상된 저장본이 두 곳에 있습니다. 기존 기록을 보존했습니다.');
        preferred.splice(0,preferred.length,seen.records.find(r=>r.invalid).store);
      }
      for(const target of preferred.filter(Boolean)){
        const slot=seen.records.findIndex(r=>r.store===target&&!r.readFailed);
        if(slot===-1)continue;
        try{
          const envelope={version:CHAMPIONSHIP_CHECKPOINT_VERSION,rules:RULES,binding,sequence,payload};
          if(payload&&validCareerAdmission(opening))envelope.careerAdmission=opening;
          if(payload&&typeof pinnedLivery==='string'&&/^[a-z0-9-]{1,40}$/.test(pinnedLivery))envelope.liveryId=pinnedLivery;
          if(payload&&pinnedHelmet!=='helmet-original')envelope.helmetId=pinnedHelmet;
          if(target===access.temporary)
            envelope.durableBase=fingerprint(observed[volatile?1:0]);
          const raw=JSON.stringify(envelope);
          if(raw.length>MAX_BYTES)return failure('size','랩 저장 용량 한도를 넘었습니다. 이전 지점을 보존했습니다.');
          target.setItem(key,raw);
          observed[slot]=raw;
          revisions[slot]=sequence;
          if(close)closed=true;
          return {ok:true,temporary:target===access.temporary,readFailed:seen.readFailed};
        }catch{}
      }
      return seen.readFailed?unreadable():unavailable();
    };
    const job=queue.then(async()=>{
      if(!locks?.request)return transaction();
      try{return await locks.request(key,transaction);}catch{return unavailable();}
    });
    queue=job.catch(()=>{});
    return job;
  }
  return {
    initial:initialResult,
    // Copies only boundary snapshots; the engine returns a detached immutable journal.
    save(payload){return plain(payload)?write(payload):Promise.resolve(failure('invalid','랩 저장 형식이 올바르지 않습니다.'));},
    restart(){return write(null,{replaceInvalid:initial.invalid||initial.conflict,close:true});},
    // Called only after the official scorer commits the admitted round. Other
    // branches have different keys; every copy of this scored round is obsolete.
    async finish(){
      closed=true;
      const cleanup=()=>{for(const record of best(binding,access,volatile).records){
        if(record.readFailed)continue;
        try{record.store.removeItem(key);}catch{}
      }};
      await queue;
      if(!locks?.request){cleanup();return;}
      try{await locks.request(key,cleanup);}catch{}
    },
  };
}

// Same branch, same key. Used only when the user explicitly promotes the
// championship record. Leave tab bytes intact on failure or success so any
// interruption cannot erase the last copy of the race journal.
export async function promoteChampionshipCheckpoint(snapshot,{access=stores(),locks=globalThis.navigator?.locks}={}){
  const binding=bindingOf(snapshot);
  if(!binding)return {ok:true,kind:'none'};
  const key=bindingKey(binding);
  const transfer=()=>{
    const seen=best(binding,access,false);
    if(seen.readFailed)return unreadable();
    if(seen.conflict||seen.invalid)return failure('conflict','랩 저장본은 기존 위치에 그대로 남았습니다.');
    if(!seen.current)return {ok:true,kind:'none'};
    // A restart marker is as authoritative as a playable lap journal.
    const kind=seen.current.value.payload?'checkpoint':'none';
    if(seen.current.store===access.durable)return {ok:true,kind};
    try{access.durable.setItem(key,seen.current.raw);return {ok:true,kind};}catch{return unavailable();}
  };
  if(!locks?.request)return transfer();
  try{return await locks.request(key,transfer);}catch{return unavailable();}
}
