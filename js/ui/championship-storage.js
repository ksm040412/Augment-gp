// All rounds and past completed seasons are replaced in ONE setItem, after validation.
import { restoreChampionship, validateChampionship } from '../sim/championship.js';

export const CHAMPIONSHIP_KEY='augment-gp.championship.v1';
const FORMAT=1, MULTI_SLOT_FORMAT=2;
const messages={
  unavailable:'시즌 저장소에 접근할 수 없습니다. 저장 코드를 내보내세요.', corrupt:'호환되지 않거나 손상된 시즌입니다. 기존 기록은 변경하지 않았습니다.',
  invalid:'시즌 기록을 확인할 수 없습니다.', conflict:'다른 탭 또는 이전 화면에서 시즌이 변경됐습니다. 이어하기로 최신 기록을 여세요.',
  'write-failed':'저장하지 못했습니다. 공간과 저장 권한을 확인하거나 저장 코드를 내보내세요.',
};
const fail=code=>({ok:false,state:null,archive:[],code,error:messages[code]});
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const empty=()=>({version:FORMAT,state:null,archive:[],retained:[]});
const allStates=x=>[x?.state,...(x?.archive??[]),...(x?.retained??[])].filter(Boolean);
const covered=(a,b)=>allStates(b).every(s=>allStates(a).some(t=>eq(s,t)));
const success=(x,volatile=false)=>({ok:true,state:x.state,error:null,
  archive:x.state?.results.length===10?[...x.archive,x.state]:x.archive,
  volatile, ...(volatile?{warning:'이 탭에서만 유지됩니다. 닫기 전에 저장 코드를 내보내세요.'}:{})});
function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}
function tabStorage(){try{return globalThis.sessionStorage;}catch{return null;}}
function contents(store) {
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
    const data={version:x.version,state:restoreChampionship(x.state),archive:x.archive.map(restoreChampionship),promoted:typeof x.promoted==='string'?x.promoted:null,retained:(x.retained??[]).map(restoreChampionship)};
    return {ok:true,raw,data,base:x.durableBase,prefer:x.prefer,revision:typeof x.revision==='string'?x.revision:null};
  } catch {return fail('corrupt');}
}
// A tab copy is selected automatically only against the durable snapshot it branched from.
// On divergence both snapshots remain addressable. An explicit per-tab choice never changes
// another tab's active season. Promoting/switching retained records uses the same Web Lock as scoring.
function source(explicit) {
  if(explicit!==undefined){const r=contents(explicit);return {...r,store:explicit,volatile:false};}
  const durable=browserStorage(), tab=tabStorage(), main=contents(durable), tmp=contents(tab);
  const transferred=!!tmp.revision && main.data?.promoted===tmp.revision;
  const hasTmp=!!tmp.data?.state && !transferred && (!main.ok || !covered(main.data,tmp.data));
  const selectTmp=hasTmp && (main.code==='unavailable' || (main.ok && (tmp.prefer===true || (tmp.prefer!==false && tmp.base===main.raw))) || (main.code==='corrupt' && tmp.prefer===true));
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
    const put=(state,slot,active=false)=>choices.push({key:which+':'+slot,which,state,active});
    put(src.data.state,'current',(which==='temporary')===r.volatile);
    src.data.retained.forEach((s,i)=>put(s,'retained-'+i));
    src.data.archive.forEach((s,i)=>put(s,'archive-'+i));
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
  return result;
}
function write(store,data,volatile,base,prefer){
  try{
    const payload={version:data.retained?.length?MULTI_SLOT_FORMAT:FORMAT,state:data.state,archive:data.archive};
    if(data.retained?.length)payload.retained=data.retained;
    if(data.promoted)payload.promoted=data.promoted;
    if(volatile){if(typeof globalThis.crypto?.randomUUID==='function')payload.revision=globalThis.crypto.randomUUID();payload.durableBase=base??null;if(typeof prefer==='boolean')payload.prefer=prefer;}
    store.setItem(CHAMPIONSHIP_KEY,JSON.stringify(payload));
    return success(data,volatile);
  } catch{return fail('write-failed');}
}
// Merge complete, canonical snapshots without silently choosing between divergent histories
// sharing a season ID. Completed histories retain their normal archive entry where unambiguous.
function gather(active,sources){
  const data={version:FORMAT,state:active,archive:[],retained:[]};
  for(const s of sources.flatMap(allStates)){
    if(allStates(data).some(v=>eq(v,s)))continue;
    if(s.results.length===10 && s.id!==active.id && !data.archive.some(a=>a.id===s.id))data.archive.push(s);
    else data.retained.push(s);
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
      const data=gather(choice.state,[r.main.data,r.tmp.data]);data.promoted=r.tmp.revision;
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
    const data=gather(choice.state,[from.data]);data.promoted=from.data.promoted;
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
  }else if(current.seed!==next.seed || current.difficulty!==next.difficulty ||
    next.results.length!==current.results.length+1 || !eq(next.results.slice(0,-1),current.results))return fail('conflict');

  const archive=[...prev.archive];
  if(current && current.results.length===10 && current.id!==next.id)archive.push(current);
  const data={version:FORMAT,state:next,archive,retained:prev.retained??[],promoted:prev.promoted}, result=write(r.store,data,r.volatile,r.base,
    r.main?.code==='unavailable'?true:r.prefer);
  if(result.ok || r.volatile || options.storage!==undefined || !r.tab)return result;
  // Do not shadow corrupt contents or silently discard any previous tab-only finals.
  const tab=contents(r.tab);
  if(!tab.ok || (tab.data.state && !covered(r.data,tab.data)))return result;
  return write(r.tab,data,true,r.raw);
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
