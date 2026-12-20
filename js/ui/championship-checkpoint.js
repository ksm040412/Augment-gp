// Browser-local 5-6 save. A checkpoint is private to a saved branch and the next
// unscored round. Only checkpoints produced and replay-validated by the game
// can advance the fresh admitted race.
import { upcomingChampionshipRace } from '../sim/championship.js';

export const CHAMPIONSHIP_CHECKPOINT_VERSION=1;
const CHECKPOINT_KEY_PREFIX='augment-gp.championship.checkpoint.v1.';
const RULES='ag07-fixed-10x10-60hz-checkpoint-v1';
const MAX_BYTES=1_350_000;
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const failure=(code,message)=>({ok:false,code,message});
const unavailable=()=>failure('unavailable','랩 체크포인트를 저장하지 못했습니다. 이전에 저장된 지점은 변경하지 않았습니다.');
function stores(){
  let durable=null,temporary=null;
  try{durable=globalThis.localStorage;}catch{}
  try{temporary=globalThis.sessionStorage;}catch{}
  return {durable,temporary};
}
function bindingOf(snapshot){
  if(snapshot?.ok===false||!snapshot?.state||!(/^[a-zA-Z0-9_.:-]{1,160}$/).test(snapshot.branchId??''))return null;
  const r=upcomingChampionshipRace(snapshot.state);
  return r?{branch:snapshot.branchId,id:snapshot.state.id,round:r.round,track:r.trackId,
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
  if(!bindingEqual(x.binding,binding)||(!plain(x.payload)&&x.payload!==null))throw Error('invalid context');
  return x;
}
function from(store,key,binding){
  if(!store)return {store,raw:null,value:null};
  let raw;
  try{raw=store.getItem(key);}catch{return {store:null,raw:null,value:null};}
  try{return {store,raw,value:decode(raw,binding)};}
  catch{return {store,raw,value:null,invalid:true};}
}
function best(binding,access,volatile){
  const key=bindingKey(binding);
  const records=[from(access.durable,key,binding),from(access.temporary,key,binding)];
  if(volatile)records.reverse();
  const valid=records.filter(x=>x.value).sort((a,b)=>b.value.sequence-a.value.sequence);
  // Incomparable histories with the same revision (e.g. concurrent writes) are
  // never resolved by overwriting either one or choosing arbitrarily.
  const conflict=valid.length>1&&valid[0].value.sequence===valid[1].value.sequence&&valid[0].raw!==valid[1].raw;
  return {records,key,conflict,current:conflict?null:valid[0]??null,
    invalid:records.some(x=>x.invalid), readable:records.some(x=>x.store)};
}
export function readChampionshipCheckpoint(snapshot,access=stores()){
  const binding=bindingOf(snapshot);
  if(!binding)return {ok:true,kind:'none'};
  const seen=best(binding,access,!!snapshot.volatile);
  if(seen.conflict)return failure('conflict','두 랩 저장본이 서로 달라 자동으로 이어가지 않았습니다.');
  if(seen.invalid)return failure('invalid','랩 저장본이 손상되었거나 이 버전에서 열 수 없습니다.');
  if(!seen.readable)return failure('unavailable','이 브라우저에서 랩 저장소를 열 수 없습니다.');
  if(!seen.current?.value.payload)return {ok:true,kind:'none'};
  return {ok:true,kind:'checkpoint',payload:seen.current.value.payload,
    temporary:seen.current.store!==access.durable&&seen.records.every(r=>r.store!==access.durable||r.raw!==seen.current.raw)};
}
export function hasChampionshipCheckpoint(snapshot){
  return readChampionshipCheckpoint(snapshot).kind==='checkpoint';
}

export function openChampionshipCheckpoint(snapshot,{access=stores(),stillCurrent=()=>true,
    locks=globalThis.navigator?.locks}={}){
  const binding=bindingOf(snapshot);
  if(!binding)return null;
  const volatile=!!snapshot.volatile, key=bindingKey(binding);
  const initial=best(binding,access,volatile);
  let observed=initial.current?.raw??null;
  let queue=Promise.resolve(), closed=false;
  function write(payload,{replaceInvalid=false,close=false}={}){
    const transaction=()=>{
      if(closed||!stillCurrent())return failure('stale','현재 선택한 시즌 또는 라운드가 변경되어 랩 저장을 중단했습니다.');
      const seen=best(binding,access,volatile);
      if(seen.conflict&&!replaceInvalid)return failure('conflict','다른 탭의 랩 저장본을 덮어쓰지 않았습니다.');
      if(seen.invalid&&!replaceInvalid)return failure('invalid','기존 랩 저장본을 확인할 수 없어 덮어쓰지 않았습니다.');
      if(!replaceInvalid&&observed!==(seen.current?.raw??null))return failure('stale','다른 탭이 이 경기의 저장 지점을 바꿨습니다.');
      if(replaceInvalid&&seen.records.some((r,i)=>r.raw!==initial.records[i].raw))
        return failure('stale','다른 탭에서 랩 저장본이 변경되어 덮어쓰지 않았습니다.');
      const sequence=Math.max(0,...seen.records.map(x=>x.value?.sequence??0))+1;
      let raw;
      try{raw=JSON.stringify({version:CHAMPIONSHIP_CHECKPOINT_VERSION,rules:RULES,binding,sequence,payload});}
      catch{return unavailable();}
      if(raw.length>MAX_BYTES)return failure('size','랩 저장 용량 한도를 넘었습니다. 이전 지점을 보존했습니다.');
      const preferred=volatile?[access.temporary]:[access.durable,access.temporary];
      if(replaceInvalid&&seen.invalid){
        // The restart explicitly replaces unusable data, but only where it
        // originated. Do not silently erase another slot on partial failure.
        if(seen.records.filter(r=>r.invalid).length!==1)return failure('conflict','손상된 저장본이 두 곳에 있습니다. 기존 기록을 보존했습니다.');
        preferred.splice(0,preferred.length,seen.records.find(r=>r.invalid).store);
      }
      for(const target of preferred.filter(Boolean)){
        try{
          target.setItem(key,raw);
          observed=raw;
          if(close)closed=true;
          return {ok:true,temporary:target===access.temporary};
        }catch{}
      }
      return unavailable();
    };
    const job=queue.then(async()=>{
      if(!locks?.request)return transaction();
      try{return await locks.request(key,transaction);}catch{return unavailable();}
    });
    queue=job.catch(()=>{});
    return job;
  }
  return {
    initial:readChampionshipCheckpoint(snapshot,access),
    // Copies only boundary snapshots; the engine returns a detached immutable journal.
    save(payload){return plain(payload)?write(payload):Promise.resolve(failure('invalid','랩 저장 형식이 올바르지 않습니다.'));},
    restart(){return write(null,{replaceInvalid:initial.invalid||initial.conflict,close:true});},
    // Called only after the official scorer commits the admitted round. Other
    // branches have different keys; every copy of this scored round is obsolete.
    async finish(){
      closed=true;
      const cleanup=()=>{for(const store of new Set(Object.values(access).filter(Boolean))){
        try{store.removeItem(key);}catch{}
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
    if(seen.conflict||seen.invalid)return failure('conflict','랩 저장본은 기존 위치에 그대로 남았습니다.');
    if(!seen.current?.value.payload)return {ok:true,kind:'none'};
    if(seen.current.store===access.durable)return {ok:true,kind:'checkpoint'};
    if(!access.durable)return unavailable();
    try{access.durable.setItem(key,seen.current.raw);return {ok:true,kind:'checkpoint'};}catch{return unavailable();}
  };
  if(!locks?.request)return transfer();
  try{return await locks.request(key,transfer);}catch{return unavailable();}
}
