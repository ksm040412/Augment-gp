// All rounds and past completed seasons are replaced in ONE setItem, after validation.
import { restoreChampionship, validateChampionship } from '../sim/championship.js';

export const CHAMPIONSHIP_KEY='augment-gp.championship.v1';
const FORMAT=1;
const messages={
  unavailable:'시즌 저장소에 접근할 수 없습니다. 저장 코드를 내보내세요.', corrupt:'호환되지 않거나 손상된 시즌입니다. 기존 기록은 변경하지 않았습니다.',
  invalid:'시즌 기록을 확인할 수 없습니다.', conflict:'다른 탭 또는 이전 화면에서 시즌이 변경됐습니다. 이어하기로 최신 기록을 여세요.',
  'write-failed':'저장하지 못했습니다. 공간과 저장 권한을 확인하거나 저장 코드를 내보내세요.',
};
const fail=code=>({ok:false,state:null,archive:[],code,error:messages[code]});
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const empty=()=>({version:FORMAT,state:null,archive:[]});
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
    if(x?.version!==FORMAT || !validateChampionship(x.state) || !Array.isArray(x.archive) ||
       !x.archive.every(a=>validateChampionship(a)&&a.results.length===10) ||
       new Set([x.state.id,...x.archive.map(a=>a.id)]).size!==x.archive.length+1 ||
       ('durableBase' in x && typeof x.durableBase!=='string' && x.durableBase!==null)) return fail('corrupt');
    const data={version:FORMAT,state:restoreChampionship(x.state),archive:x.archive.map(restoreChampionship)};
    return {ok:true,raw,data,base:x.durableBase};
  } catch {return fail('corrupt');}
}
// A failed durable write may leave an older, still readable record. A tab fallback is tied
// to exactly that durable snapshot; after another tab writes a newer season, it takes precedence.
function source(explicit) {
  if(explicit!==undefined){const r=contents(explicit);return {...r,store:explicit,volatile:false};}
  const durable=browserStorage(), tab=tabStorage(), main=contents(durable), tmp=contents(tab);
  if(main.code==='corrupt')return {...main,store:durable,volatile:false};
  if(!main.ok){
    if(!tmp.ok)return tmp.code==='corrupt'?{...tmp,store:tab,volatile:true}:fail('unavailable');
    return {...tmp,store:tab,volatile:true,base:tmp.base??null};
  }
  if(tmp.ok && tmp.data.state && tmp.base===main.raw)return {...tmp,store:tab,volatile:true};
  return {...main,store:durable,volatile:false,tab};
}
export function readChampionship(storage) {
  const r=source(storage);
  return r.ok?success(r.data,r.volatile):r;
}
function write(store,data,volatile,base){
  try{
    store.setItem(CHAMPIONSHIP_KEY,JSON.stringify(volatile?{...data,durableBase:base??null}:data));
    return success(data,volatile);
  } catch{return fail('write-failed');}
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
  const data={version:FORMAT,state:next,archive}, result=write(r.store,data,r.volatile,r.base);
  if(result.ok || r.volatile || options.storage!==undefined || !r.tab)return result;
  // Do not shadow corrupt contents or silently discard any previous tab-only finals.
  const tab=contents(r.tab);
  if(!tab.ok)return result;
  return write(r.tab,data,true,r.raw);
}
// Cooperating tabs serialize both the optimistic check and the write where Web Locks exist.
// Otherwise same-round replay remains harmless; cross-tab simultaneous overwrite isn't guaranteed.
export async function saveChampionshipLocked(state,options={}) {
  const locks=globalThis.navigator?.locks;
  if(!locks?.request)return saveChampionship(state,options);
  try{return await locks.request(CHAMPIONSHIP_KEY,()=>saveChampionship(state,options));}
  catch{return fail('unavailable');}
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
