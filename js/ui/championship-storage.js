// All rounds and past completed seasons are replaced in ONE setItem, after validation.
import { restoreChampionship, validateChampionship } from '../sim/championship.js';
import { careerEvent } from '../sim/career.js';
import { mergeCareerReceipts, validCareerAdmission, ambiguousCareerReceipt } from './career-storage.js?v=helmet4';

export const CHAMPIONSHIP_KEY='augment-gp.championship.v1';
const FORMAT=1, MULTI_SLOT_FORMAT=2;
const messages={
  unavailable:'시즌 저장소에 접근할 수 없습니다. 저장 코드를 내보내세요.', corrupt:'호환되지 않거나 손상된 시즌입니다. 기존 기록은 변경하지 않았습니다.',
  invalid:'시즌 기록을 확인할 수 없습니다.', conflict:'다른 탭 또는 이전 화면에서 시즌이 변경됐습니다. 이어하기로 최신 기록을 여세요.',
  'write-failed':'저장하지 못했습니다. 공간과 저장 권한을 확인하거나 저장 코드를 내보내세요.',
};
const fail=code=>({ok:false,state:null,archive:[],code,error:messages[code]});
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const MAX_OUTBOX=4096;
// Only local season envelopes carry provenance. AGP5-1 codes cannot carry it.
function inboxEntry(x){
  if(!validCareerAdmission(x))throw Error('career epoch');
  return {epoch:x.epoch,...(x.epoch===null?{witness:x.witness}:x.verified?{verified:true}:{}),event:careerEvent(x.event)};
}
function readOutbox(x){
  if(!Object.hasOwn(x,'careerOutbox'))return [];
  if(!Array.isArray(x.careerOutbox)||x.careerOutbox.length>MAX_OUTBOX)throw Error('career outbox');
  return x.careerOutbox.map(inboxEntry);
}
function combineOutboxes(sources){
  const rows=new Map();
  for(const src of sources)for(const row of src.careerOutbox??[])rows.set(JSON.stringify(row),row);
  if(rows.size>MAX_OUTBOX)throw Error('career outbox full');
  return [...rows.values()];
}
// Lineage is envelope metadata: portable AGP5-1 season codes and official results stay unchanged.
// V1/V2 saves with no metadata get distinct stable labels per source + slot. Migration is read-only
// until the next normal write, which persists the labels before any slot is reordered.
const branchShape=()=>({state:null,archive:[],retained:[]});
const empty=()=>({version:FORMAT,state:null,archive:[],retained:[],branches:branchShape(),careerOutbox:[]});
const newBranch=()=>'b-'+(globalThis.crypto?.randomUUID?.()??(Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)));
const validBranch=b=>typeof b==='string'&&/^[A-Za-z0-9_.:-]{1,160}$/.test(b);
function normalizeBranches(x,loc){
  if(!Object.hasOwn(x,'branches')){
    const legacy=(state,slot)=>'old-'+loc+'-'+slot+'-'+state.id;
    return {state:legacy(x.state,'s'),archive:x.archive.map((v,i)=>legacy(v,'a'+i)),retained:(x.retained??[]).map((v,i)=>legacy(v,'r'+i))};
  }
  const b=x.branches;
  if(!b||!validBranch(b.state)||!Array.isArray(b.archive)||!Array.isArray(b.retained)||
    b.archive.length!==x.archive.length||b.retained.length!==(x.retained?.length??0))throw Error('branch metadata');
  const ids=[b.state,...b.archive,...b.retained];if(!ids.every(validBranch)||new Set(ids).size!==ids.length)throw Error('branch metadata');
  return {state:b.state,archive:[...b.archive],retained:[...b.retained]};
}
function records(x){
  if(!x?.state)return [];
  return [{state:x.state,branchId:x.branches.state},...['archive','retained'].flatMap(k=>x[k].map((state,i)=>({state,branchId:x.branches[k][i]})))];
}
const sameRecord=(a,b)=>a.branchId===b.branchId&&eq(a.state,b.state);
const covered=(a,b)=>records(b).every(s=>records(a).some(t=>sameRecord(s,t)));
const success=(x,volatile=false)=>({ok:true,state:x.state,branchId:x.branches.state,error:null,
  archive:x.state?.results.length===10?[...x.archive,x.state]:x.archive,
  volatile, ...(volatile?{warning:'이 탭에서만 유지됩니다. 닫기 전에 저장 코드를 내보내세요.'}:{})});
function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}
function tabStorage(){try{return globalThis.sessionStorage;}catch{return null;}}
function contents(store,loc='device') {
  if (!store) return fail('unavailable');
  let raw;
  try {raw=store.getItem(CHAMPIONSHIP_KEY);}catch{return fail('unavailable');}
  if(raw===null)return {ok:true,raw:null,data:empty()};
  try {
    const x=JSON.parse(raw);
    if(x?.version===FORMAT&&x.released===true&&Object.keys(x).length===2)return {ok:true,raw,data:empty()};
    if(![FORMAT,MULTI_SLOT_FORMAT].includes(x?.version) || !validateChampionship(x.state) || !Array.isArray(x.archive) ||
       !x.archive.every(a=>validateChampionship(a)&&a.results.length===10) ||
       new Set([x.state.id,...x.archive.map(a=>a.id)]).size!==x.archive.length+1 ||
       (x.version===MULTI_SLOT_FORMAT && (!Array.isArray(x.retained)||!x.retained.every(validateChampionship))) ||
       (x.version===FORMAT && 'retained' in x) ||
       ('durableBase' in x && typeof x.durableBase!=='string' && x.durableBase!==null)) return fail('corrupt');
    const data={careerOutbox:readOutbox(x),version:x.version,branches:normalizeBranches(x,loc),state:restoreChampionship(x.state),archive:x.archive.map(restoreChampionship),promoted:typeof x.promoted==='string'?x.promoted:null,retained:(x.retained??[]).map(restoreChampionship)};
    return {ok:true,raw,data,base:x.durableBase,prefer:x.prefer,revision:typeof x.revision==='string'?x.revision:null};
  } catch {return fail('corrupt');}
}
// Career acknowledgement only removes the outbox. Treat that exact rewrite as the
// same branch base, but keep full raw comparisons for write/promotion safety.
function sameDurableBase(base, raw){
  if(base===raw)return true;
  if(typeof base!=='string'||typeof raw!=='string')return false;
  try{
    const snapshot=JSON.parse(base), current=JSON.parse(raw);
    const older=snapshot?.careerOutbox, rest=current?.careerOutbox;
    if(!Array.isArray(older)||!older.length)return false;
    // Acknowledgement can also leave a strict subset of held receipts.
    let i=0;
    for(const row of rest??[]){
      while(i<older.length&&!eq(older[i],row))i++;
      if(i===older.length)return false;
      i++;
    }
    delete snapshot.careerOutbox;delete current.careerOutbox;
    return eq(snapshot,current);
  }catch{return false;}
}
// A tab copy is selected automatically only against the durable snapshot it branched from.
// On divergence both snapshots remain addressable. An explicit per-tab choice never changes
// another tab's active season. Promoting/switching retained records uses the same Web Lock as scoring.
function source(explicit) {
  if(explicit!==undefined){const r=contents(explicit,explicit&&explicit===tabStorage()?'tab':'device');return {...r,store:explicit,volatile:false};}
  const durable=browserStorage(), tab=tabStorage(), main=contents(durable), tmp=contents(tab,'tab');
  const transferred=!!tmp.revision && main.data?.promoted===tmp.revision;
  const hasTmp=!!tmp.data?.state && !transferred && (!main.ok || !covered(main.data,tmp.data));
  const selectTmp=hasTmp && (main.code==='unavailable' || (main.ok && (tmp.prefer===true || (tmp.prefer!==false && sameDurableBase(tmp.base,main.raw)))) || (main.code==='corrupt' && tmp.prefer===true));
  const both={durable,tab,main,tmp,hasTmp};
  if(selectTmp || (!main.ok&&main.code!=='corrupt'&&tmp.ok))return {...both,...tmp,store:tab,volatile:true};
  if(!main.ok && main.code!=='corrupt' && !tmp.ok)return tmp.code==='corrupt'?{...both,...tmp,store:tab,volatile:true}:fail('unavailable');
  return {...both,...main,store:durable,volatile:false};
}
function copies(r){
  if(!r.main || (!r.hasTmp && !r.main.data?.retained?.length))return null;
  const choices=[];
  function add(src,which){
    if(!src.ok||!src.data.state)return;
    const put=(state,branchId,slot,active=false)=>choices.push({key:which+':'+slot,which,state,branchId,active});
    put(src.data.state,src.data.branches.state,'current',(which==='temporary')===r.volatile);
    src.data.retained.forEach((s,i)=>put(s,src.data.branches.retained[i],'retained-'+i));
    src.data.archive.forEach((s,i)=>put(s,src.data.branches.archive[i],'archive-'+i));
  }
  add(r.main,'durable');if(r.hasTmp)add(r.tmp,'temporary');
  return {choices,hasTemporary:r.hasTmp,canPromote:r.hasTmp&&r.main.ok,
    // Compare full raw envelopes, including archived/retained seasons, inside the lock.
    token:[r.main.ok?r.main.raw:r.main.code,r.tmp.ok?r.tmp.raw:r.tmp.code]};
}
export function readChampionship(storage) {
  const r=source(storage), options=copies(r);
  const result=r.ok?success(r.data,r.volatile):r;
  if(options)result.recovery=options;
  // Include retained and tab-only records without changing which branch is active.
  result.records=r.ok?records(r.data):[];
  for(const item of options?.choices??[])if(!result.records.some(v=>sameRecord(v,item)))result.records.push({state:item.state,branchId:item.branchId});
  return result;
}
function write(store,data,volatile,base,prefer){
  try{
    const payload={version:data.retained?.length?MULTI_SLOT_FORMAT:FORMAT,state:data.state,archive:data.archive,branches:data.branches};
    if(data.careerOutbox?.length) payload.careerOutbox=data.careerOutbox;
    if(data.retained?.length)payload.retained=data.retained;
    if(data.promoted)payload.promoted=data.promoted;
    if(volatile){if(typeof globalThis.crypto?.randomUUID==='function')payload.revision=globalThis.crypto.randomUUID();payload.durableBase=base??null;if(typeof prefer==='boolean')payload.prefer=prefer;}
    store.setItem(CHAMPIONSHIP_KEY,JSON.stringify(payload));
    return success(data,volatile);
  } catch{return fail('write-failed');}
}
// Merge complete, canonical snapshots without silently choosing between divergent histories
// sharing a season ID. Completed histories retain their normal archive entry where unambiguous.
function gather(choice,sources){
  let careerOutbox;try{careerOutbox=combineOutboxes(sources);}catch{return null;}
  const data={version:FORMAT,state:choice.state,archive:[],retained:[],branches:{...branchShape(),state:choice.branchId},careerOutbox};
  for(const item of sources.flatMap(records)){
    if(records(data).some(v=>sameRecord(v,item)))continue;
    // A current writer creates a distinct branch for every quota fork before it is written.
    // Never silently relabel already published URLs/checkpoints in a malformed collection.
    if(records(data).some(v=>v.branchId===item.branchId))return null;
    const s=item.state,k=s.results.length===10&&s.id!==choice.state.id&&!data.archive.some(a=>a.id===s.id)?'archive':'retained';
    data[k].push(s);data.branches[k].push(item.branchId);
  }
  return data;
}
export async function chooseChampionshipCopy(key,token,{promote=false}={}){
  const change=()=>{
    const r=source(), options=copies(r);
    if(!options||!eq(options.token,token))return fail('conflict');
    const choice=options.choices.find(c=>c.key===key);
    if(!choice)return fail('invalid');
    const temporary=choice.which==='temporary', from=temporary?r.tmp:r.main;
    if(promote){
      if(!temporary||!r.main.ok||!r.tmp.ok)return fail('unavailable');
      const data=gather(choice,[r.main.data,r.tmp.data]);if(!data)return fail('conflict');data.promoted=r.tmp.revision;
      const result=write(r.durable,data,false);
      if(result.ok){
        // Removal is optional: a matching tab copy is already covered by the durable record.
        try{if(r.tab.getItem(CHAMPIONSHIP_KEY)===r.tmp.raw)r.tab.setItem(CHAMPIONSHIP_KEY,JSON.stringify({version:FORMAT,released:true}));}catch{}
      }
      return result;
    }
    // A simple active-slot selection changes only the tab preference; no durable slot writes.
    if(choice.key.endsWith(':current')){
      if(r.hasTmp){
        const set=write(r.tab,r.tmp.data,true,temporary&&r.main.ok?r.main.raw:r.tmp.base,temporary);
        if(!set.ok)return set;
      }
      return readChampionship();
    }
    const data=gather(choice,[from.data]);if(!data)return fail('conflict');data.promoted=from.data.promoted;
    const selected=write(temporary?r.tab:r.durable,data,temporary,temporary&&r.main.ok?r.main.raw:from.base,temporary);
    if(selected.ok&&!temporary&&r.hasTmp&&r.volatile){
      const flag=write(r.tab,r.tmp.data,true,r.tmp.base,false);if(!flag.ok)return flag;
    }
    return selected;
  };
  return withLock(change);
}
export function saveChampionship(proposal,options={}) {
  if(!validateChampionship(proposal))return fail('invalid');
  const next=restoreChampionship(proposal), r=source(options.storage);
  if(!r.ok && !(r.code==='corrupt' && options.overwriteCorrupt===true && options.overwrite===true))return r;
  const prev=r.ok?r.data:empty(), current=prev.state;
  if(Object.hasOwn(options,'expectedBranchId')&&options.expectedBranchId!==prev.branches.state)return fail('conflict');
  if(current && eq(current,next))return success(prev,r.volatile);
  if(Object.hasOwn(options,'expectedState')){
    const e=options.expectedState;
    if(e===null ? current!==null : !validateChampionship(e)||!eq(current,restoreChampionship(e)))return fail('conflict');
  }
  const importSave=options.importCheckpoint===true && options.overwrite===true && Object.hasOwn(options,'expectedState');
  if(!current){
    if(next.results.length && !importSave)return fail('conflict');
  }else if(current.id!==next.id || importSave){
    if(!options.overwrite || !Object.hasOwn(options,'expectedState') || (next.results.length && !importSave))return fail('conflict');
    if(prev.archive.some(x=>x.id===next.id))return fail('conflict');
    // Do not replace a completed history with a conflicting/partial copy under the same identity.
    if(current.id===next.id && current.results.length===10)return fail('conflict');
  }else if(current.seed!==next.seed || current.difficulty!==next.difficulty || current.laps!==next.laps ||
    next.results.length!==current.results.length+1 || !eq(next.results.slice(0,-1),current.results))return fail('conflict');

  const archive=[...prev.archive],branches={state:current&&current.id===next.id&&!importSave?prev.branches.state:newBranch(),
    retained:[...prev.branches.retained],archive:[...prev.branches.archive]};
  if(current && current.results.length===10 && current.id!==next.id){archive.push(current);branches.archive.push(prev.branches.state);}
  let careerOutbox=prev.careerOutbox??[];
  if(Object.hasOwn(options,'careerReceipt')){
    try{
      const row=inboxEntry(options.careerReceipt), e=row.event, round=next.results.at(-1);
      if(!current||current.id!==next.id||importSave||options.overwrite||!round||e.runId!==next.id||e.round!==round.round||
         e.trackId!==round.trackId||e.difficulty!==next.difficulty||e.laps!==next.laps||careerOutbox.length>=MAX_OUTBOX)return fail('invalid');
      const own=round.result.entries.find(r=>r.carId==='car-0');
      if(!own||own.rank!==e.rank||own.points!==e.points||Math.round(own.elapsedTime*1000)!==e.elapsedMs||
         (own.bestLap===null?null:Math.round(own.bestLap*1000))!==e.bestLapMs||!eq(own.augments,e.augments))return fail('invalid');
      careerOutbox=[...careerOutbox,row];
    }catch{return fail('invalid');}
  }
  const data={version:FORMAT,state:next,archive,retained:prev.retained??[],promoted:prev.promoted,branches,careerOutbox}, result=write(r.store,data,r.volatile,r.base,
    r.main?.code==='unavailable'?true:r.prefer);
  if(result.ok || r.volatile || options.storage!==undefined || !r.tab)return result;
  // Do not shadow corrupt contents or silently discard any previous tab-only finals.
  const tab=contents(r.tab,'tab');
  if(!tab.ok || (tab.data.state && !covered(r.data,tab.data)))return result;
  // Durable history is still present and can advance independently. A fork must not share its checkpoint/settlement ownership.
  return write(r.tab,{...data,branches:{...data.branches,state:newBranch()}},true,r.raw);
}
// Cooperating tabs serialize both the optimistic check and the write where Web Locks exist.
// Otherwise same-round replay remains harmless; cross-tab simultaneous overwrite isn't guaranteed.
async function withLock(fn){
  const locks=globalThis.navigator?.locks;
  if(!locks?.request)return fn();
  try{return await locks.request(CHAMPIONSHIP_KEY,fn);}
  catch{return fail('unavailable');}
}
export function saveChampionshipLocked(state,options={}) {return withLock(()=>saveChampionship(state,options));}
// Recover after close between two localStorage writes. Apply receipts durably first,
// then acknowledge the exact envelope under the championship lock. If cleanup fails,
// the authoritative receipt ID makes the next drain idempotent. Never drain a tab fork
// until the existing explicit save promotion is confirmed by the user.
export function readHeldCareerReceipts(storage=browserStorage()){
  const saved=contents(storage);
  if(!saved.ok)return saved;
  // Diagnostic export only. No import path can mint XP from this report.
  return {ok:true,records:saved.data.careerOutbox.filter(ambiguousCareerReceipt)};
}
export function flushCareerReceipts({storage,careerStorage}={}){
  return withLock(async()=>{
    const store=storage===undefined?browserStorage():storage;
    const saved=contents(store);
    if(!saved.ok)return {ok:false,code:saved.code,error:saved.error};
    const receipts=saved.data.careerOutbox;
    if(!receipts.length)return {ok:true,pending:0,held:0};
    const applied=await mergeCareerReceipts(receipts,{storage:careerStorage});
    if(!applied.ok)return {...applied,pending:receipts.length};
    const held=applied.heldIndices.map(i=>receipts[i]);
    let pending=receipts.length;
    try{
      if(held.length===receipts.length)pending=held.length;
      else if(store.getItem(CHAMPIONSHIP_KEY)===saved.raw){
        const next=JSON.parse(saved.raw);
        if(held.length)next.careerOutbox=held;else delete next.careerOutbox;
        store.setItem(CHAMPIONSHIP_KEY,JSON.stringify(next));pending=held.length;
      }
    }catch{} // Applied data remains authoritative; later cleanup replays identical IDs.
    return {...applied,pending,held:held.length};
  });
}
export function createChampionshipMemoryStorage(){
  let raw=null;
  return {getItem:key=>key===CHAMPIONSHIP_KEY?raw:null,setItem:(key,v)=>{if(key===CHAMPIONSHIP_KEY)raw=String(v);}};
}
// Portable round-boundary checkpoint (PRD UTF-8 + Base64); not a mid-race simulation snapshot.
// Import only parses and validates. The caller must preview the season and confirm before a write.
export function exportChampionshipCode(state) {
  const bytes=new TextEncoder().encode(JSON.stringify(restoreChampionship(state)));
  let binary=''; for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return 'AGP5-1.'+btoa(binary);
}
export function importChampionshipCode(value) {
  try{
    if(typeof value!=='string' || value.length>524288)throw 0;
    const s=value.trim(), prefix='AGP5-1.';
    if(!s.startsWith(prefix))throw 0;
    const binary=atob(s.slice(prefix.length));
    const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    return restoreChampionship(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  }catch{throw new Error(messages.corrupt);}
}
