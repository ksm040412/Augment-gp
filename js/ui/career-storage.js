import {sets} from '../sim/garage-sets.js';
// Career persists compact official settlement receipts, not XP counters or replays.
// The season outbox is the authority for admission. Never infer results by scanning old saves.
import {
  CAREER_VERSION, DEFAULT_CAREER_NICKNAME, careerEvent, careerRaceId,
  careerNickname, validateCareerHistory, careerView,
} from '../sim/career.js?v=helmet4';

import { mergeTrackRecords, trackRecordChange } from '../sim/track-records.js';
import { ACHIEVEMENTS, CAREER_TITLES, achievementProgress } from '../sim/career-achievements.js?v=helmet4';

import { GARAGE_HELMETS } from '../sim/garage-helmets.js?v=helmet4';
import { GARAGE_LIVERIES } from '../sim/garage-liveries.js?v=helmet4';

export const CAREER_INITIAL_EPOCH = 'initial-v1';
export const CAREER_KEY = 'augment-gp.career.v1';
export const PREVIEW_CAREER_KEY = 'augment-gp.preview.career.v1';
const official = {scope:'official',key:CAREER_KEY,prefix:'AGPC1.'};
const preview = {scope:'preview',key:PREVIEW_CAREER_KEY,prefix:'AGPC1P.'};
const MAX_CHARS = 4 * 1024 * 1024; // before parsing an import, never silently evict old results
const pending = new WeakMap();
const messages = {
  unavailable:'커리어 저장소를 읽지 못했습니다. 기존 기록을 변경하지 않았습니다.',
  corrupt:'손상되었거나 호환되지 않는 커리어 기록입니다. 기존 기록을 유지합니다.',
  conflict:'다른 화면에서 커리어가 변경됐습니다. 최신 기록을 열고 다시 시도하세요.',
  invalid:'유효한 커리어 정산 또는 입력이 아닙니다.',
  'invalid-code':'올바른 커리어 백업 코드가 아닙니다. 시즌 코드와는 별개입니다.',
  scope:'시험판과 공식 커리어 백업은 서로 가져올 수 없습니다.',
  unconfirmed:'확인을 마친 뒤 다시 시도하세요.',
  'write-failed':'커리어를 저장하지 못했습니다. 저장 공간과 권한을 확인하세요. 기존 기록은 유지합니다.',
  'no-lock':'다른 탭의 기록을 보호하기 위해 이 환경에서는 커리어를 기록하지 않습니다. HTTPS 최신 브라우저에서 다시 시도하세요.',
};
const fail = (code, raw = null) => ({ok:false,code,error:messages[code],data:null,raw});
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const sameEvent=(a,b)=>{
  // Pre-existing receipts lacked provenance; matching replays do not rewrite
  // historical evidence. Two explicit distinct branches are not interchangeable.
  if(a.branchId!==undefined&&b.branchId!==undefined)return equal(a,b);
  const {branchId:ab,...aa}=a,{branchId:bb,...ba}=b;
  return equal(aa,ba);
};
const achievementById = new Map(ACHIEVEMENTS.map(a=>[a.id,a]));
const titleById = new Map(CAREER_TITLES.map(t=>[t.id,t]));
const blankAwards=()=>({earned:[],recent:[],title:'rookie',badges:[],seen:[],retro:[]});
// Preserve syntactically stable IDs from future catalogs, but only display
// and equip the definitions this release understands.
const awardId=id=>typeof id==='string'&&/^a[0-9]{2,5}$/.test(id);
const titleId=id=>id===null||id==='rookie'||typeof id==='string'&&/^title-a[0-9]{2,5}$/.test(id);
function checkedAwards(x){
  if(x===undefined)return blankAwards();
  const good=(list,max)=>Array.isArray(list)&&list.length<=max&&list.every(awardId)&&new Set(list).size===list.length;
  if(!x||!good(x.earned,1024)||!good(x.recent,1024)||!good(x.seen,1024)||!good(x.badges,3)||!good(x.retro??[],1024)||
    !titleId(x.title))throw Error('awards');
  const earned=new Set(x.earned), allowed=id=>earned.has(id);
  if(![...x.recent,...x.seen,...x.badges,...(x.retro??[])].every(allowed)||
    (x.title&&x.title!=='rookie'&&!allowed(x.title.slice('title-'.length))))throw Error('locked awards');
  return {earned:[...x.earned],recent:[...x.recent],title:x.title,badges:[...x.badges],seen:[...x.seen],retro:[...(x.retro??[])]};
}
function projectAwards(events, awards){
  const prior=new Set(awards.earned);
  const ids=achievementProgress(events,awards.earned).filter(a=>a.achieved&&!prior.has(a.id)).map(a=>a.id);
  return ids.length?{...awards,earned:[...awards.earned,...ids],recent:ids}:awards;
}
// The two collections share only unlock rules. Each has its own choice, earned IDs and acknowledgements.
const pairedIds=new Set(sets.flatMap(([id])=>[id,'helmet-'+id]));
const garageCatalog=new Map(GARAGE_LIVERIES.map(l=>[l.id,l]));
const helmetCatalog=new Map(GARAGE_HELMETS.map(l=>[l.id,l]));
const GARAGE_ORIGINAL='original', HELMET_ORIGINAL='helmet-original';
const blankPaint=(fallback)=>({equipped:fallback,unlocked:[],seen:[]});
function cleanPaint(x,index,fallback){
  const ids=list=>Array.isArray(list)?[...new Set(list.filter(id=>index.has(id)&&index.get(id).condition.type!=='free'))]:[];
  const unlocked=ids(x?.unlocked),seen=ids(x?.seen).filter(id=>unlocked.includes(id));
  // Older page components also read the normalized ledger directly. Never expose
  // a locked selection there, not just through the projected garage screen.
  const selected=index.get(x?.equipped);
  return {equipped:selected&&(selected.condition.type==='free'||unlocked.includes(selected.id))?selected.id:fallback,unlocked,seen};
}
function projectPaint(catalog,existing,level,awardProgress){
  const permanent=new Set(existing.unlocked);
  const rows=catalog.map(l=>{
    const condition=l.condition, award=condition.type==='achievement'?awardProgress.get(condition.achievementId):null;
    const free=condition.type==='free', target=award?.target??condition.target??1;
    const value=free?target:condition.type==='level'?level:award?.value??0;
    const available=permanent.has(l.id)||free||!!award?.achieved||condition.type==='level'&&value>=target;
    return {...l,available,target,progress:available?target:Math.min(value,target)};
  });
  const available=rows.filter(l=>l.available).map(l=>l.id),unlocked=rows.filter(l=>l.available&&l.condition.type!=='free').map(l=>l.id);
  return {rows,available,state:{equipped:available.includes(existing.equipped)?existing.equipped:catalog[0].id,unlocked,seen:existing.seen}};
}
function garageProjection(data){
  const {progress,nickname}=careerView(data.events,data.nickname);
  const awards=new Map(achievementProgress(data.events,data.achievements.earned).map(a=>[a.id,a]));
  const car=projectPaint(GARAGE_LIVERIES,data.garage,progress.level,awards);
  const head=projectPaint(GARAGE_HELMETS,data.helmets,progress.level,awards);
  return {nickname,level:progress.level,equipped:car.state.equipped,liveries:car.rows,unlocked:car.available,garage:car.state,
    helmetEquipped:head.state.equipped,helmets:head.rows,unlockedHelmets:head.available,helmetState:head.state};
}
export function garageViewFromCareer(state){
  return state.ok?{...state,...garageProjection(state.data)}:{...state,...garageProjection(fresh())};
}
async function equipCosmetic(collection,id,options){
  const state=await writeLocked(options,(old,write)=>{
    if(!Object.hasOwn(options,'expectedRaw')||options.expectedRaw!==old.raw)return fail('conflict',old.raw);
    const view=garageProjection(old.data), helmet=collection==='helmets';
    if(!(helmet?view.unlockedHelmets:view.unlocked).includes(id))return fail('invalid',old.raw);
    const updated={...old.data,garage:view.garage,helmets:view.helmetState};
    updated[collection]={...updated[collection],equipped:id};
    return equal(old.data.garage,updated.garage)&&equal(old.data.helmets,updated.helmets)?old:write(updated);
  });
  return garageViewFromCareer(state);
}
export const equipLiveryInCareer=(id,options={})=>equipCosmetic('garage',id,options);
export const equipHelmetInCareer=(id,options={})=>equipCosmetic('helmets',id,options);
const validEpoch = v => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,160}$/.test(v);
function policy() {
  const host = globalThis.location?.hostname || '';
  return (host === 'chatgpt.site' || host.endsWith('.chatgpt.site')) ? preview : official;
}
function local() { try { return globalThis.localStorage; } catch { return null; } }
function fresh(epoch = CAREER_INITIAL_EPOCH) {
  return {version:CAREER_VERSION,epoch,nickname:DEFAULT_CAREER_NICKNAME,events:[],achievements:blankAwards(),garage:blankPaint(GARAGE_ORIGINAL),helmets:blankPaint(HELMET_ORIGINAL)};
}
const recordsField=rows=>rows.length?{trackRecords:rows}:{};
function parseLedger(raw) {
  if(typeof raw !== 'string' || !raw.length || raw.length > MAX_CHARS) throw Error('size');
  const x = JSON.parse(raw);
  if(!x || ![1,2,3,CAREER_VERSION].includes(x.version) || !validEpoch(x.epoch) || !Array.isArray(x.events) || (x.version>=2 && !Object.hasOwn(x,'achievements'))) throw Error('format');
  const nickname = careerNickname(x.nickname);
  if(typeof x.nickname !== 'string' || nickname !== x.nickname) throw Error('nickname');
  const events = x.events.map(careerEvent);
  if(new Set(events.map(careerRaceId)).size !== events.length) throw Error('duplicate');
  validateCareerHistory(events);
  // 단일 경기 기록은 있을 때만 칸이 생긴다. 망가진 줄은 버리고 시즌 기록은 그대로 연다
  return {version:CAREER_VERSION,epoch:x.epoch,nickname,events,...recordsField(mergeTrackRecords(x.trackRecords)),achievements:checkedAwards(x.achievements),garage:cleanPaint(x.version>=3?x.garage:null,garageCatalog,GARAGE_ORIGINAL),helmets:cleanPaint(x.version>=4?x.helmets:null,helmetCatalog,HELMET_ORIGINAL)};
}
function read(store, p) {
  let raw;
  try {
    if(!store) return fail('unavailable');
    raw = store.getItem(p.key);
  } catch { return fail('unavailable'); }
  try {
    return {ok:true,code:null,error:null,scope:p.scope,raw,data:raw === null ? fresh() : parseLedger(raw)};
  } catch { return fail('corrupt', raw); }
}
export function readCareer(storage = local()) { return read(storage,policy()); }
// A small independent marker can remain readable when the larger ledger is
// inaccessible. Only a completed reset publishes a confirmed generation.
const fencePolicy = p => ({key:p.key+'.reset-fence'});
function readFence(store,p){
  const {key}=fencePolicy(p);
  try {
    const marker=store.getItem(key);
    if(marker===null)return CAREER_INITIAL_EPOCH;
    const match=/^confirmed:([A-Za-z0-9_.:-]{1,96})$/.exec(marker);
    return match?.[1]??null;
  } catch { return null; }
}
function writeFence(store,p,value){
  const {key}=fencePolicy(p);
  try{store.setItem(key,value);return true;}catch{return false;}
}
export function captureCareerAdmission(storage=local()){
  const p=policy(),ledger=read(storage,p);
  return ledger.ok?{epoch:ledger.data.epoch,verified:true}:{epoch:null,witness:readFence(storage,p)};
}
export function validCareerAdmission(v){
  return !!v && (validEpoch(v.epoch) && !Object.hasOwn(v,'witness') && (v.verified===undefined||v.verified===true) ||
    v.epoch===null && v.verified===undefined && (v.witness===null || validEpoch(v.witness)));
}
export const careerReceiptEpoch = r => r.epoch??r.witness??null;
// Drafts before this fix also used initial-v1 for failed reads. On a mismatch
// those receipts are ambiguous, not proof of a pre-reset result.
export const ambiguousCareerReceipt = r => r.epoch===null || r.epoch===CAREER_INITIAL_EPOCH&&r.verified!==true;
export async function repairCareerFence(options={}){
  return writeLocked(options,(old,write,p)=>{
    const store=options.storage===undefined?local():options.storage;
    if(readFence(store,p)===old.data.epoch)return old;
    return writeFence(store,p,'confirmed:'+old.data.epoch)?old:fail('write-failed',old.raw);
  });
}


// No Web Lock: browser reads/exports still work. Do NOT pretend localStorage has a cross-tab
// compare-and-swap. Leave the season outbox pending. Explicit test-memory stores use a single
// synchronous JS transaction; they do not claim to synchronize real tabs.
async function writeLocked(options, fn) {
  const p = policy(), store = options.storage === undefined ? local() : options.storage;
  const transact = () => {
    const old = read(store,p);
    if(!old.ok) return old;
    const write = (data,meta = {}) => {
      let raw;
      try { raw = JSON.stringify(data); if(raw.length > MAX_CHARS) return fail('write-failed',old.raw); }
      catch { return fail('invalid',old.raw); }
      try { if(store.getItem(p.key) !== old.raw) return fail('conflict',old.raw); }
      catch { return fail('unavailable',old.raw); }
      try { store.setItem(p.key,raw); } catch { return fail('write-failed',old.raw); }
      return {ok:true,code:null,error:null,scope:p.scope,raw,data,...meta};
    };
    return fn(old,write,p);
  };
  try {
    if(globalThis.navigator?.locks?.request) return await globalThis.navigator.locks.request(p.key,transact);
    if(typeof window === 'undefined' && options.storage) return transact();
    return fail('no-lock');
  } catch { return fail('unavailable'); }
}

// Append in receipt order across runs. If an older backup fills a missing round, put
// it before the next known round of that same run, not after that run's season final.
function addInRoundOrder(existing, added) {
  const byRun = new Map();
  for(const event of added) {
    if(!byRun.has(event.runId)) byRun.set(event.runId,[]);
    byRun.get(event.runId).push(event);
  }
  for(const list of byRun.values()) list.sort((a,b)=>a.round-b.round);
  const out = [];
  const take = (runId,limit) => {
    const list = byRun.get(runId);
    while(list?.length && list[0].round <= limit) out.push(list.shift());
  };
  for(const event of existing) { take(event.runId,event.round-1); out.push(event); }
  for(const event of added) take(event.runId,event.round);
  return out;
}
// Verify independent runs separately: a conflicting final must not block other runs.
// Callers supply runs already known to conflict through a matching but divergent round.
function compatibleAdditions(existing,candidates,forks) {
  const groups=new Map();
  for(const e of candidates) {
    if(!groups.has(e.runId)) groups.set(e.runId,{base:[],incoming:[]});
    groups.get(e.runId).incoming.push(e);
  }
  if(groups.size) for(const e of existing) groups.get(e.runId)?.base.push(e);
  let incompatibleRuns=0;
  for(const [id,group] of groups) if(!forks.has(id)) {
    try { validateCareerHistory(addInRoundOrder(group.base,group.incoming)); }
    catch { forks.add(id); incompatibleRuns++; }
  }
  const add=candidates.filter(e=>!forks.has(e.runId));
  return {add,skipped:candidates.length-add.length,incompatibleRuns};
}
export async function mergeCareerReceipts(receipts, options = {}) {
  if(!Array.isArray(receipts)) return fail('invalid');
  return writeLocked(options,(old,write) => {
    let duplicates=0,conflicts=0,stale=0; const heldIndices=[];
    const prior = new Map(old.data.events.map(e=>[careerRaceId(e),e]));
    const known = new Map(prior), add=[], forked = new Set();
    try {
      for(const [index,r] of receipts.entries()) {
        if(!validCareerAdmission(r)) throw Error('epoch');
        const e = careerEvent(r.event); // a malformed receipt invalidates the batch before any write
        if(careerReceiptEpoch(r) !== old.data.epoch) {
          if(ambiguousCareerReceipt(r)) heldIndices.push(index);
          else stale++;
          continue;
        }
        const k = careerRaceId(e), previous = known.get(k);
        if(previous) {
          duplicates++;
          if(!sameEvent(previous,e)) { conflicts++; if(prior.has(k)) forked.add(e.runId); }
          continue;
        }
        known.set(k,e); add.push(e);
      }
      // A different valid branch may supply a new last round whose ten-race final does
      // not describe the already awarded races. Never overwrite the originals, grant
      // a contradictory trophy, or let that fork starve unrelated official settlements.
      const {add:eligible,skipped}=compatibleAdditions(old.data.events,add,forked);
      const counts={accepted:eligible.length,duplicates,conflicts:conflicts+skipped,skipped,stale,heldIndices};
      if(!eligible.length) return {...old,...counts,newlyEarned:[],newLiveries:[],newHelmets:[]};
      const events=addInRoundOrder(old.data.events,eligible);
      const before=projectAwards(old.data.events,old.data.achievements);
      const oldIds=new Set(old.data.achievements.earned);
      const retro=[...new Set([...before.retro,...before.earned.filter(id=>!oldIds.has(id))])];
      const achievements={...projectAwards(events,before),retro};
      const baseline=new Set(before.earned);
      const previous=garageProjection({...old.data,achievements:before});
      const next=garageProjection({...old.data,events,achievements,garage:previous.garage,helmets:previous.helmetState});
      const newLiveries=next.garage.unlocked.filter(id=>!previous.garage.unlocked.includes(id));
      const newHelmets=next.helmetState.unlocked.filter(id=>!previous.helmetState.unlocked.includes(id));
      return write({...old.data,events,achievements,garage:next.garage,helmets:next.helmetState},
        {...counts,newLiveries,newHelmets,newlyEarned:achievements.earned.filter(id=>!baseline.has(id))});
    } catch { return fail('invalid',old.raw); }
  });
}
/** 단일 경기 기록 저장. 경험치·통계·도전과제는 건드리지 않는다. epoch 는 경기를 시작할 때의 커리어 세대(그 뒤 초기화했으면 저장하지 않음) */
export async function saveTrackRecord(row,options={}){
  return writeLocked(options,(old,write)=>{
    if(options.epoch&&options.epoch!==old.data.epoch)return fail('conflict',old.raw);
    const before=mergeTrackRecords(old.data.trackRecords),next=mergeTrackRecords(before,[row]);
    if(!mergeTrackRecords([row]).length)return fail('invalid',old.raw);
    const change=trackRecordChange(careerView(old.data.events,old.data.nickname).tracks,before,row);
    return equal(before,next)?{...old,change}:write({...old.data,trackRecords:next},{change});
  });
}
export async function refreshCareerAchievements(options={}){
  return writeLocked(options,(old,write)=>{
    const achievements=projectAwards(old.data.events,old.data.achievements);
    const prior=new Set(old.data.achievements.earned);
    const newlyEarned=[...new Set([...achievements.retro,...achievements.earned.filter(id=>!prior.has(id))])];
    const projection=garageProjection({...old.data,achievements});
    // Acknowledged past progress is materialized once, without replaying a finish animation.
    const newL=projection.garage.unlocked.filter(id=>!pairedIds.has(id)&&!old.data.garage.unlocked.includes(id));
    const newH=projection.helmetState.unlocked.filter(id=>!pairedIds.has(id)&&!old.data.helmets.unlocked.includes(id));
    const garage={...projection.garage,seen:[...projection.garage.seen,...newL]};
    const helmets={...projection.helmetState,seen:[...projection.helmetState.seen,...newH]};
    return newlyEarned.length||!equal(garage,old.data.garage)||!equal(helmets,old.data.helmets)
      ?write({...old.data,achievements:{...achievements,retro:[]},garage,helmets},{newlyEarned}):{...old,newlyEarned:[]};
  });
}
export async function equipCareerAwards({title,badges}={},options={}){
  return writeLocked(options,(old,write)=>{
    if(!Object.hasOwn(options,'expectedRaw')||options.expectedRaw!==old.raw)return fail('conflict',old.raw);
    const current=projectAwards(old.data.events,old.data.achievements), unlocked=new Set(current.earned);
    const matched=titleById.get(title);
    if(title!==null&&(!matched||matched.achievementId&&!unlocked.has(matched.achievementId))||
       !Array.isArray(badges)||badges.length>3||new Set(badges).size!==badges.length||
       !badges.every(id=>achievementById.has(id)&&unlocked.has(id)))return fail('invalid',old.raw);
    const achievements={...current,title,badges:[...badges]};
    return equal(old.data.achievements,achievements)?old:write({...old.data,achievements});
  });
}
// Race results claim an animation once under the same lock, not once per view.
// Passing an older generation can never acknowledge newly unlocked rewards.
export async function acknowledgeCareerAwards(ids,options={}){
  if(!Array.isArray(ids))return fail('invalid');
  return writeLocked(options,(old,write)=>{
    if((Object.hasOwn(options,'expectedRaw')&&options.expectedRaw!==old.raw)||
       (Object.hasOwn(options,'epoch')&&options.epoch!==old.data.epoch))return fail('conflict',old.raw);
    const a=old.data.achievements, earned=new Set(a.earned), seen=new Set(a.seen);
    const acknowledged=[...new Set(ids)].filter(id=>earned.has(id)&&!seen.has(id));
    // Materialize already-qualified sets atomically with the first garage notice.
    const view=options.garageNotice?garageProjection(old.data):null;
    const garage=view?.garage??old.data.garage;
    const liverySeen=new Set(garage.seen), unlocked=new Set(garage.unlocked);
    const acknowledgedLiveries=[...new Set(options.liveryIds??[])].filter(id=>unlocked.has(id)&&!liverySeen.has(id));
    const helmets=view?.helmetState??old.data.helmets, seenH=new Set(helmets.seen), hasH=new Set(helmets.unlocked);
    const acknowledgedHelmets=[...new Set(options.helmetIds??[])].filter(id=>hasH.has(id)&&!seenH.has(id));
    const metadata={acknowledged,acknowledgedLiveries,acknowledgedHelmets};
    return acknowledged.length||acknowledgedLiveries.length||acknowledgedHelmets.length
      ?write({...old.data,achievements:{...a,seen:[...a.seen,...acknowledged]},
        garage:{...garage,seen:[...garage.seen,...acknowledgedLiveries]},
        helmets:{...helmets,seen:[...helmets.seen,...acknowledgedHelmets]}},metadata):{...old,...metadata};
  });
}
export async function changeCareerNickname(value,options={}) {
  let nickname; try { nickname=careerNickname(value); } catch { return fail('invalid'); }
  return writeLocked(options,(old,write)=>{
    if(Object.hasOwn(options,'expectedRaw') && options.expectedRaw !== old.raw) return fail('conflict',old.raw);
    return old.data.nickname === nickname ? old : write({...old.data,nickname});
  });
}
export function exportCareerCode(storage = local()) {
  const p=policy(), state=read(storage,p);
  if(!state.ok) throw new Error(state.error);
  const data={...state.data,achievements:projectAwards(state.data.events,state.data.achievements)};
  const projected=garageProjection(data);
  // A read/export must not materialize newly introduced set IDs in an old
  // backup. Its verified receipts unlock them on import; genuinely persisted
  // new items (including an equipped one) remain portable.
  const portable=(projection,stored)=>({...projection,
    unlocked:projection.unlocked.filter(id=>!pairedIds.has(id)||stored.unlocked.includes(id))});
  const bytes=new TextEncoder().encode(JSON.stringify({...data,
    garage:portable(projected.garage,data.garage),helmets:portable(projected.helmetState,data.helmets)}));
  let binary='';
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return p.prefix+btoa(binary);
}
function importLedger(code,p) {
  if(typeof code !== 'string' || code.length > MAX_CHARS*6) return fail('invalid-code');
  const text=code.trim();
  if(text.startsWith((p===preview?official:preview).prefix)) return fail('scope');
  if(!text.startsWith(p.prefix)) return fail('invalid-code');
  try {
    const binary=atob(text.slice(p.prefix.length)), bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
    return {ok:true,data:parseLedger(new TextDecoder('utf-8',{fatal:true}).decode(bytes))};
  } catch { return fail('invalid-code'); }
}
function compareBackup(old,backup) {
  const map=new Map(old.data.events.map(e=>[careerRaceId(e),e]));
  const forks=new Set(); let duplicates=0,conflicts=0;
  for(const e of backup.events) {
    const localEvent=map.get(careerRaceId(e));
    if(!localEvent) continue;
    if(sameEvent(localEvent,e)) duplicates++;
    else { conflicts++; forks.add(e.runId); }
  }
  // Mixing two distinct branches of one season could fabricate an incompatible champion.
  // First local settlement wins; unrelated runs can still be safely recovered.
  const candidates=backup.events.filter(e=>!map.has(careerRaceId(e)));
  const {add,skipped,incompatibleRuns}=compatibleAdditions(old.data.events,candidates,forks);
  conflicts+=incompatibleRuns;
  const relation=(conflicts || (add.length && duplicates<map.size))?'diverged':
    add.length?'newer':duplicates===map.size?'same':'older';
  const events=addInRoundOrder(old.data.events,add);
  validateCareerHistory(events);
  const unnamed=!old.data.events.length && old.data.nickname===DEFAULT_CAREER_NICKNAME;
  const nickname=old.raw===null || unnamed ? backup.nickname : old.data.nickname;
  // Retain portable, permanently earned IDs only from a compatible backup;
  // conflicting branches may still recover unrelated event-derived awards.
  const local=old.data.achievements, remote=backup.achievements;
  const clean=conflicts===0&&skipped===0, union=(a,b)=>[...new Set([...a,...b])];
  const selectRemote=old.raw===null||(!old.data.events.length&&!local.earned.length&&local.title==='rookie'&&!local.badges.length);
  const combined=clean?{...local,earned:union(local.earned,remote.earned),
    seen:union(local.seen,remote.seen),recent:selectRemote?remote.recent:local.recent,
    ...(selectRemote?{title:remote.title,badges:remote.badges}:{})}:local;
  const achievements=projectAwards(events,checkedAwards(combined));
  // Compute the preview from the very object that confirmation will write. Count newly
  // usable colours against the local projection, NOT the unmaterialized legacy lists.
  const before=garageProjection(old.data),derived=garageProjection({...old.data,events,nickname,achievements});
  const mergePaint=(local,remote,projection,free,original)=>{
    const unlocked=clean?union(projection.unlocked,remote.unlocked):projection.unlocked;
    const candidate=selectRemote&&clean&&local.equipped===original?remote.equipped:local.equipped;
    return {equipped:free.includes(candidate)||unlocked.includes(candidate)?candidate:original,unlocked,
      seen:clean?union(local.seen,remote.seen).filter(id=>unlocked.includes(id)):local.seen};
  };
  const garage=mergePaint(before.garage,backup.garage,derived.garage,GARAGE_LIVERIES.filter(x=>x.condition.type==='free').map(x=>x.id),GARAGE_ORIGINAL);
  const helmets=mergePaint(before.helmetState,backup.helmets,derived.helmetState,GARAGE_HELMETS.filter(x=>x.condition.type==='free').map(x=>x.id),HELMET_ORIGINAL);
  const newLiveries=garage.unlocked.filter(id=>!before.unlocked.includes(id)).length,newHelmets=helmets.unlocked.filter(id=>!before.unlockedHelmets.includes(id)).length;
  const records=mergeTrackRecords(old.data.trackRecords,backup.trackRecords), had=new Set((old.data.trackRecords??[]).map(r=>JSON.stringify(r)));
  return {data:{...old.data,events,nickname,...recordsField(records),achievements,garage,helmets},summary:{
    addedRecords:records.filter(r=>!had.has(JSON.stringify(r))).length,
    currentLivery:before.equipped,nextLivery:garage.equipped,currentHelmet:before.helmetEquipped,nextHelmet:helmets.equipped,
    newLiveries,newHelmets,newAppearanceCount:newLiveries+newHelmets,
    current:map.size,backup:backup.events.length,added:add.length,duplicates,conflicts,skipped,relation,
    nickname:backup.nickname,retainedNickname:nickname,
    addedAwards:achievements.earned.filter(id=>!local.earned.includes(id)).length,keepsAppearance:!selectRemote||!clean,
  }};
}
export function previewCareerImport(code, options={}) {
  const p=policy(), store=options.storage===undefined?local():options.storage;
  const old=read(store,p);
  if(!old.ok) return old;
  const backup=importLedger(code,p);
  if(!backup.ok) return backup;
  try {
    const {data,summary}=compareBackup(old,backup.data);
    const token=Object.freeze({});
    pending.set(token,{expectedRaw:old.raw,scope:p.scope,store,data});
    return {ok:true,token,summary};
  } catch { return fail('invalid-code'); }
}
export async function commitCareerImport(token,options={}) {
  if(options.confirmed!==true) return fail('unconfirmed');
  const permit=pending.get(token);
  if(!permit) return fail('unconfirmed');
  return writeLocked(options,(old,write,p)=>{
    if(!pending.has(token) || p.scope!==permit.scope || (options.storage===undefined?local():options.storage)!==permit.store ||
        permit.expectedRaw!==old.raw) return fail('conflict',old.raw);
    const result=equal(old.data,permit.data)?old:write(permit.data);
    if(result.ok) pending.delete(token);
    return result;
  });
}
function newEpoch() {
  return 'reset-'+(globalThis.crypto?.randomUUID?.() || (Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2)));
}
export async function resetCareer(options={}) {
  if(options.confirmed!==true || options.confirmText!=='커리어 초기화' || !Object.hasOwn(options,'expectedRaw')) return fail('unconfirmed');
  return writeLocked(options,(old,write,p)=>{
    if(options.expectedRaw!==old.raw)return fail('conflict',old.raw);
    const store=options.storage===undefined?local():options.storage, epoch=newEpoch();
    // A failed first write leaves the ledger untouched. An interrupted reset
    // leaves a pending marker, never proof that an unknown race is new.
    if(!writeFence(store,p,'pending:'+epoch))return fail('write-failed',old.raw);
    const result=write(fresh(epoch));
    if(result.ok&&!writeFence(store,p,'confirmed:'+epoch))
      return {...result,fenceWarning:true};
    return result;
  });
}
