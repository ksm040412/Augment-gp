// Menus read only official round receipts. Settlement belongs to the race adapter, never this screen.
import { CHAMPIONSHIP_SCHEDULE, championshipStandings, createChampionship, upcomingChampionshipRace } from '../sim/championship.js';
import { DIFFICULTY_NAMES, teamOf } from '../sim/teams.js';
import { trialCatalog } from '../sim/augment-catalog.js';
import { buildTrack } from '../sim/track.js';
import { ag07CourseFor } from './ag07-courses.js';
import { readAG07Preferences, resolveAG07Preferences, saveAG07Preference } from './ag07-preferences.js';
import { readChampionship, chooseChampionshipCopy, saveChampionshipLocked, exportChampionshipCode, importChampionshipCode, flushCareerReceipts } from './championship-storage.js?v=helmet4';
import { championshipRaceHref } from './championship-race.js?v=helmet4';

import { readChampionshipCheckpoint, promoteChampionshipCheckpoint } from './championship-checkpoint.js?v=helmet4';
import { VERSION } from '../version.js';
import { careerView, careerRoundView } from '../sim/career.js?v=helmet4';
import { readCareer } from './career-storage.js?v=helmet4';
import { makeCareerStrip, makeCareerReward, makeCareerIdentity } from './career-reward-view.js?v=helmet4';

import { academyInvite } from './academy-invite.js';
import { openPatchNotes } from './patch-notes.js';

const NS='http://www.w3.org/2000/svg';
const main=document.querySelector('#championship'), feedback=document.querySelector('#feedback');
const el=(tag,cls='',value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
const group=(cls,...children)=>{const n=el('div',cls);n.append(...children);return n;};
const txt=(value,cls='muted')=>el('p',cls,value);
const actions=(...items)=>group('actions',...items);
const button=(label,fn,primary=false)=>{const b=el('button',primary?'primary':'',label);b.type='button';b.addEventListener('click',fn);return b;};
const link=(label,url,primary=false)=>{const a=el('a','btn'+(primary?' primary':''),label);a.href=url;return a;};
const team=id=>id==='car-0'?'플레이어':teamOf(id)?.name??id;
const driver=id=>team(id)+' · 차량 '+id.slice(4);
const course=id=>ag07CourseFor(id);
const catalog=trialCatalog(true,true,'candidate',{l04:'c',l08:'17'});
const pad=v=>String(v).padStart(2,'0');
const lapTime=n=>{if(!Number.isFinite(n)||n<=0)return '기록 없음';const ms=Math.round(n*1000);return Math.floor(ms/60000)+':'+pad(Math.floor(ms/1000)%60)+'.'+String(ms%1000).padStart(3,'0');};
const stat=(label,value)=>{const d=el('dl','stat');d.append(el('dt','',label),el('dd','',value));return d;};
const panel=(title,...nodes)=>{const p=el('section','panel');p.append(el('h2','',title),...nodes);return p;};
const heading=(kicker,title,body)=>group('heading',txt(kicker,'eyebrow'),el('h1','',title),...(body?[txt(body,'lead')]:[]));
const top=(kicker,title,body,map)=>group('hero',heading(kicker,title,body),map);
const radioSelect=(label,options,current,onChange)=>{const l=el('label','field'),s=el('select');l.append(el('span','',label),s);
  for(const [value,name] of options){const o=el('option','',name);o.value=value;s.append(o);}s.value=current;s.addEventListener('change',()=>onChange(s.value));return l;};
const notify=message=>{feedback.textContent=message??'';};
const table=(caption,columns,rows)=>{const t=el('table'),h=el('thead'),tr=el('tr'),b=el('tbody');t.append(el('caption','',caption),h,b);h.append(tr);
  for(const c of columns){const th=el('th','',c);th.scope='col';tr.append(th);}
  for(const {cells,player} of rows){const r=el('tr',player?'player':'');b.append(r);cells.forEach((cell,i)=>{const node=el(i===0?'th':'td');if(i===0)node.scope='row';node.append(cell);r.append(node);});}return group('scroll',t);};

const geometry=new Map();
let definitions;
function courseMap(id,onGeometry){
  const host=group('course-map',txt('코스 지도 불러오는 중'));
  definitions??=Promise.all([fetch('./data/tracks.json').then(r=>{if(!r.ok)throw Error();return r.json();}),fetch('./data/ag07-courses.json').then(r=>{if(!r.ok)throw Error();return r.json();})])
    .then(([harbor,others])=>({...others.tracks,'harbor-ring':harbor.tracks['harbor-ring']})).catch(e=>{definitions=null;throw e;});
  definitions.then(defs=>{
    let geo=geometry.get(id);
    if(!geo){
      const tr=buildTrack(defs[id]);let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(let i=0;i<tr.count;i++){x0=Math.min(x0,tr.xs[i]);x1=Math.max(x1,tr.xs[i]);y0=Math.min(y0,tr.ys[i]);y1=Math.max(y1,tr.ys[i]);}
      const k=Math.min(172/Math.max(1,x1-x0),82/Math.max(1,y1-y0)), coord=i=>[(96+(tr.xs[i]-(x1+x0)/2)*k).toFixed(2),(49+(tr.ys[i]-(y1+y0)/2)*k).toFixed(2)];
      const pts=[];for(let i=0;i<tr.count;i+=5)pts.push(coord(i).join(','));geo={d:'M'+pts.join('L')+'Z',start:coord(0),length:tr.length};geometry.set(id,geo);
    }
    onGeometry?.(geo);
    const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 192 98');svg.setAttribute('role','img');svg.setAttribute('aria-label',course(id).ko+' 서킷 모양과 출발선');
    for(const cls of ['outer','inner']){const p=document.createElementNS(NS,'path');p.setAttribute('class',cls);p.setAttribute('d',geo.d);svg.append(p);}
    const flag=document.createElementNS(NS,'circle');flag.setAttribute('cx',geo.start[0]);flag.setAttribute('cy',geo.start[1]);flag.setAttribute('r','3.8');svg.append(flag);host.replaceChildren(svg);
  }).catch(()=>host.replaceChildren(txt('코스 지도를 불러오지 못했습니다.')));
  return host;
}

let snapshot=readChampionship(),view='home',tab='calendar',round=0,difficulty='normal',archiveView=null,pending=null,busy=false;
const current=()=>archiveView?.state??snapshot.state;
const activeBranch=()=>archiveView?.branchId??snapshot.branchId;
const refresh=()=>{snapshot=readChampionship();};
const go=(next,opts={})=>{view=next;Object.assign(navState,opts);render(true);};
const navState={set round(value){round=value;},set tab(value){tab=value;},set archive(value){archiveView=value;}};
const manageCopies=()=>{archiveView=null;refresh();go('copies');};
const rootHome=()=>{archiveView=null;pending=null;refresh();go('home');};
const shortLandscape=window.matchMedia('(max-width:929px) and (max-height:450px) and (orientation:landscape)');
let arrangeHome=null;
shortLandscape.addEventListener('change',()=>arrangeHome?.());
// Preview state lives only in this menu. No timeline control can advance a round or write a save.
function roundMenu(snapshotState){
  const schedule=CHAMPIONSHIP_SCHEDULE,completed=snapshotState?.results.length??0;
  const rail=el('nav','season-rail'),sheet=el('section','round-sheet');
  rail.setAttribute('aria-label','시즌 10전 서킷 미리보기');
  sheet.id='preview-round';sheet.setAttribute('aria-label','선택한 라운드 정보');sheet.setAttribute('aria-live','polite');
  const buttons=[],stateAt=i=>i<completed?'완료':i===completed?(snapshotState?'다음 경기':'개막전'):'예정';
  const preview=i=>{
    const id=schedule[i],c=course(id),result=snapshotState?.results[i]?.result?.entries.find(e=>e.carId==='car-0');
    buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
    const name=el('h2','sheet-name',c.ko),en=el('span','sheet-en',c.en),topline=group('sheet-kicker',el('b','','ROUND '+pad(i+1)),el('span','sheet-status',stateAt(i)+(result?' · P'+result.rank:'')));
    const metric=el('span','track-length'),facts=group('track-facts',metric,el('span','',c.tag));
    const map=courseMap(id,geo=>{metric.textContent=(geo.length/1000).toFixed(2)+' km';});
    const plate=group('round-plate',topline,name,en,facts);
    const artwork=el('div','round-art');artwork.setAttribute('aria-hidden','true');
    if(id==='harbor-ring'){
      artwork.classList.add('harbor-art');
    }else{
      artwork.classList.add('atlas-art');artwork.style.setProperty('--track-accent',c.accent);
      artwork.append(el('span','atlas-code','AG / '+pad(i+1)),el('i','atlas-cross'));
    }
    sheet.replaceChildren(artwork,plate,map);
  };
  schedule.forEach((id,i)=>{
    const c=course(id),b=button('',()=>preview(i));
    b.className='round-stop'+(i===0?' opener':i===schedule.length-1?' finale':'')+(i<completed?' finished':'');
    b.setAttribute('aria-controls',sheet.id);b.setAttribute('aria-label',pad(i+1)+'전 '+c.ko+' · '+stateAt(i)+' · 미리보기');
    if(snapshotState&&i===completed)b.setAttribute('aria-current','step');
    const node=el('i','stop-dot');node.setAttribute('aria-hidden','true');
    b.append(el('span','stop-number',pad(i+1)),node);
    if(i===0){const route=courseMap(id);route.classList.add('stop-route');route.setAttribute('aria-hidden','true');b.append(route);}
    if(i===0||i===schedule.length-1)b.append(el('span','stop-name',c.en));
    rail.append(b);buttons.push(b);
  });
  preview(Math.min(completed,schedule.length-1));
  return {rail,sheet};
}
function home(){
  const s=snapshot.state,n=s?.results.length??0,archive=snapshot.archive??[],{rail,sheet}=roundMenu(s);
  const cta=button('',()=>go('new'));cta.className='menu-link deck-action primary';
  const cont=button('',()=>go(n===10?'final':'season'));cont.className='menu-link deck-action';cont.disabled=!s;
  const single=link('','./ag07.html');single.className='menu-link deck-action';
  const settingsBtn=button('',()=>go('settings'));settingsBtn.className='menu-link deck-action';
  const label=(control,name,en,desc)=>{
    control.append(el('b','action-title',name),el('span','action-en',en),el('small','action-detail',desc));
  };
  label(cta,'새 시즌','New season','난이도를 정하고 하버 링에서 시작');
  const level=el('span','difficulty-hint','AI · '+DIFFICULTY_NAMES[difficulty]);level.title='새 시즌 기본 난이도 · 시작 전에 변경할 수 있습니다.';cta.append(level);
  label(cont,n===10?'시즌 결산':'이어하기',n===10?'Season results':'Continue',s?(n===10?'10전 공식 기록 보기':(n+1)+'전 · '+course(CHAMPIONSHIP_SCHEDULE[n]).ko):'저장된 시즌 없음');
  label(single,'단일 경기','Single race','서킷 자유 선택 · 시즌 점수 미반영');
  label(settingsBtn,'설정','Settings','시점 · 후방 카메라 · 사운드');
  const first=course(CHAMPIONSHIP_SCHEDULE[0]),last=course(CHAMPIONSHIP_SCHEDULE.at(-1));
  const intro=group('paddock-copy',txt('SINGLE PLAYER　/　01–10 ROUNDS','series-label'),
    el('h1','','시즌 챔피언십'),txt('Season championship','english-title'),
    txt(first.ko+'에서 '+last.ko+'까지, 10전의 승점을 모아 챔피언에 도전하세요.','season-lead'));
  const careerHost=el('div','paddock-career');careerHost.dataset.careerHome='';intro.append(careerHost);
  const currentCareer=readCareer();
  careerHost.append(makeCareerStrip(document,currentCareer.ok?{...careerView(currentCareer.data.events,currentCareer.data.nickname),titleId:currentCareer.data.achievements.title,helmetId:currentCareer.data.helmets?.equipped}:null,currentCareer.scope));
  const garage=el('figure','garage-stage'),img=el('img','garage-image');
  img.src='./art/ag07/ui/championship-garage.webp';img.alt='차고에 대기 중인 청록색과 흰색 포뮬러카';img.decoding='async';img.width=780;img.height=520;
  img.addEventListener('error',()=>{img.hidden=true;garage.classList.add('no-image');},{once:true});
  const caption=el('figcaption','garage-caption');caption.append(el('b','','AUGMENT GP'),el('i','','/'),el('span','','FORMULA GARAGE'));
  garage.append(img,caption);
  const primary=group('paddock-grid',intro,garage), mobileAtlas=group('compact-atlas');
  const deck=group('action-deck',cta,cont,single,settingsBtn);deck.setAttribute('role','group');deck.setAttribute('aria-label','시즌 메뉴');
  const tools=actions(link('드라이빙 아카데미','./academy.html'),link('차고','./garage.html'),button('저장 코드',()=>{refresh();go('codes');}));
  if(snapshot.recovery)tools.append(button('저장본 선택 및 복구',manageCopies));tools.classList.add('save-actions');
  if(archive.length)tools.append(button('완료 시즌 기록 ('+archive.length+')',()=>go('archive')));
  const academy=academyInvite();
  if(academy)main.append(academy);
  arrangeHome=()=>{
    const focused=main.contains(document.activeElement)?document.activeElement:null;
    primary.classList.toggle('compact-hero',shortLandscape.matches);
    if(shortLandscape.matches){
      mobileAtlas.append(rail,sheet);main.append(primary,deck,mobileAtlas,tools);
    }else{
      primary.append(rail,sheet);mobileAtlas.remove();main.append(primary,deck,tools);
    }
    if(academy?.isConnected)main.insertBefore(academy,tools);
    if(focused?.isConnected&&focused!==document.activeElement)focused.focus({preventScroll:true});
  };
  arrangeHome();
}
function newSeason(){
  main.append(heading('NEW SEASON　 /　 DRIVER SETUP','새 시즌','한 시즌은 10경기이며, 매 경기 8대가 10랩을 달립니다.'),
    panel('AI 난이도',radioSelect('시즌 난이도',Object.entries(DIFFICULTY_NAMES),difficulty,v=>{difficulty=v;}),txt('시즌 중 난이도는 바꿀 수 없습니다. 증강과 파손은 경기마다 초기화됩니다.','note')),
    actions(button('시즌 생성',()=>{const x=new Uint32Array(1);crypto.getRandomValues(x);
      pending=createChampionship({seed:x[0],difficulty,id:'s-'+(crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('-'))});
      if(snapshot.state||(!snapshot.ok&&snapshot.code==='corrupt'))go('confirm');else commitNew(false);},true),button('시즌 메뉴',rootHome)));
}
async function commitNew(overwrite,imported=false){
  if(!pending||busy)return;busy=true;
  try{const previous=snapshot.state, target=pending;
    const result=await saveChampionshipLocked(target,{expectedState:previous??null,expectedBranchId:snapshot.branchId??null,overwrite,overwriteCorrupt:overwrite&&snapshot.code==='corrupt',importCheckpoint:imported});
    if(!result.ok){notify(result.error||'시즌을 저장하지 못했습니다.');return;}
    pending=null;archiveView=null;round=0;tab='calendar';refresh();go(snapshot.state?.results.length===10?'final':'season');retryCareer();
  }finally{busy=false;}
}
function confirmReplacement(imported){
  main.append(heading('CONFIRM　 /　 SAVE SLOT',imported?'시즌 코드 가져오기':'현재 시즌을 교체할까요?',imported?'아래 기록을 확인한 뒤 현재 슬롯을 교체하세요.':'현재 진행 중인 시즌의 이어하기 기록을 새 시즌으로 바꿉니다.'),
    panel('교체할 기록',txt(snapshot.state?('현재: '+DIFFICULTY_NAMES[snapshot.state.difficulty]+' · '+snapshot.state.results.length+'/10전 완료'):snapshot.ok?'현재 기록 없음':'현재 저장본을 읽을 수 없습니다.'),
      txt('새 기록: '+DIFFICULTY_NAMES[pending.difficulty]+' · '+pending.results.length+'/10전 완료'),
      txt('취소하면 기존 기록은 바뀌지 않습니다. 진행 중인 기록을 보관하려면 먼저 저장 코드를 복사하세요.','note')),
    actions(button('취소',()=>{pending=null;go(imported?'codes':'new');}),button('확인하고 저장',()=>commitNew(true,imported),true)));
}
function tabs(entries,active,fn){const n=el('nav','nav');n.setAttribute('aria-label','시즌 정보 보기');for(const [k,name] of entries){const b=button(name,()=>fn(k));if(k===active){b.className='current';b.setAttribute('aria-current','page');}n.append(b);}return n;}
function standings(s){return table(s.results.length?'공식 결과 누적 순위 · * 완전 동률인 경우 임시 차량 ID 순':'첫 경기 전 · 동률 차량은 ID 순으로 표시',['순위','차량 / 팀','승점','우승','포디움','평균 순위'],
    championshipStandings(s).map(r=>({player:r.carId==='car-0',cells:['P'+r.rank+(r.provisionalTie?'*':''),driver(r.carId),String(r.points),String(r.wins),String(r.podiums),Number.isFinite(r.averageRank)?r.averageRank.toFixed(1):'—']})));}
function calendar(s){
  const ol=el('ol','schedule');for(const [i,track] of CHAMPIONSHIP_SCHEDULE.entries()){const li=el('li',i===s.results.length?'current':'');
    li.append(el('span','number',pad(i+1)),el('strong','',course(track).ko));
    if(i<s.results.length)li.append(button('완료 · 결과',()=>go('result',{round:i+1})));else li.append(el('small','',i===s.results.length?'다음 경기':'예정'));ol.append(li);}return ol;
}
function season(){
  const s=current(),r=upcomingChampionshipRace(s);
  if(!r){final(s);return;}
  const c=course(r.trackId);
  main.append(top('CHAMPIONSHIP　 /　 ROUND '+pad(r.round)+' OF 10',c.ko,c.en+' · '+c.tag,courseMap(c.id)),
    actions(button(r.round+'전 경기 소개',()=>go('intro'),true),button('시즌 메뉴',rootHome)),
    tabs([['calendar','전체 일정'],['standings','챔피언십 순위']],tab,k=>go('season',{tab:k})),
    panel(tab==='standings'?'챔피언십 순위':'시즌 일정',tab==='standings'?standings(s):calendar(s)),txt('AI '+DIFFICULTY_NAMES[s.difficulty]+' · '+s.results.length+'/10전 완료'));
}
function intro(){
  const s=current(),r=upcomingChampionshipRace(s);if(!r){final(s);return;}const c=course(r.trackId);
  const lap=readChampionshipCheckpoint(snapshot);
  const resume=lap.kind==='checkpoint';
  const controls=actions(button(resume?'경기 이어하기':'경기 시작',()=>launch(s,resume),true),button('시즌 일정',()=>go('season')));
  const note=!lap.ok?lap.message:resume?'저장된 랩 시작 지점에서 경기를 이어갑니다.':'주행 중 종료하면 마지막으로 저장된 랩 시작 지점에서 이어갑니다.';
  if(!lap.ok)controls.append(button('랩 저장 다시 확인',()=>{refresh();go('intro');}));
  if(lap.temporary&&!snapshot.volatile)controls.append(button('랩 저장 기기에 보관',async()=>{
    if(busy)return;busy=true;
    try{
      const result=await promoteChampionshipCheckpoint(snapshot);
      refresh();go('intro');
      notify(result.ok?'랩 상태를 기기에 보관했습니다.':result.message);
    }finally{busy=false;}
  }));
  main.append(top('RACE BRIEFING　 /　 ROUND '+pad(r.round),c.ko,c.hint,courseMap(c.id)),
    panel('경기 정보',group('stats',stat('코스',c.en),stat('레이스', '10랩 · 8대'),stat('난이도',DIFFICULTY_NAMES[r.difficulty])),txt('기본 출발은 8번 그리드입니다. 그리드 증강을 선택하면 출발 위치가 달라집니다.','note')),
    txt(note),controls);
}
async function launch(s,resume=false){
  if(busy)return;busy=true;
  const preview=championshipRaceHref(s,snapshot.branchId);
  const loading=preview?window.__agpRaceLoading?.begin(preview,{waitingSave:true,resume}):null;
  try{
    const result=await saveChampionshipLocked(s,{expectedState:s,expectedBranchId:snapshot.branchId});
    if(loading&&!loading.active())return;
    if(!result.ok){loading?.cancel(false);notify(result.error||'저장에 실패하여 출발하지 않았습니다.');return;}
    const href=championshipRaceHref(s,result.branchId);
    if(href){loading?.navigate();location.assign(href);}else loading?.cancel(false);
  }finally{busy=false;}
}
function cardNames(e){const ids=Array.isArray(e.augments)?e.augments:[];return ids.length?ids.map(id=>catalog[id]?.name??id).join(' · '):'기록 없음';}
function roundResult(s){
  const record=s.results[round-1];if(!record){main.append(heading('RESULTS','해당 경기 결과가 없습니다.','아직 확정되지 않았거나 다른 시즌의 결과입니다.'),actions(button('시즌 메뉴',rootHome,true)));return;}
  const entries=record.result.entries,me=entries.find(e=>e.carId==='car-0'),sub={...s,results:s.results.slice(0,round)},scored=championshipStandings(sub),
    before=championshipStandings({...s,results:s.results.slice(0,round-1)});
  const rows=entries.map(e=>{const a=scored.find(v=>v.carId===e.carId),b=before.find(v=>v.carId===e.carId);const change=b.rank-a.rank;
    return {player:e.carId==='car-0',cells:['P'+e.rank,driver(e.carId),e.retired?'리타이어':lapTime(e.adjustedElapsedTime??e.elapsedTime),lapTime(e.bestLap),'+'+e.points,String(a.points),'P'+a.rank+(round===1?'':change===0?' (=)':change>0?' (↑'+change+')':' (↓'+(-change)+')')]};
  });
  main.append(heading('OFFICIAL RESULTS　 /　 ROUND '+pad(round),course(record.trackId).ko+' 결과','P'+me.rank+' · 플레이어 +'+me.points+'점'),
    tabs([['results','경기 기록'],['cards','획득 증강'],['points','누적 순위']],['results','cards','points'].includes(tab)?tab:'results',k=>go('result',{tab:k})));
  const careerHost=el('div','result-career');careerHost.dataset.careerRun=s.id;careerHost.dataset.careerRound=String(round);
  main.append(careerHost);syncCareerUI(false);
  if(tab==='cards'){
    const list=el('div','build-list');entries.forEach(e=>list.append(group('line',el('b','','P'+e.rank),el('div','',team(e.carId)+(e.retired?' · 리타이어':'')),el('span','',cardNames(e)))));main.append(panel('경기별 증강 조합',list));
  }else if(tab==='points')main.append(panel(round+'전 종료 시 순위',standings(sub)));
  else main.append(panel('공식 분류',table('경기 시간은 정산된 기록입니다.',['순위','차량 / 팀','경기 기록','베스트랩','승점','누적','종합'],rows)));
  const navigation=actions();if(archiveView)navigation.append(s.results.length===10?button('시즌 최종 결산',()=>go('final'),true):button('다른 저장본 보기',manageCopies,true));
  else if(round===10)navigation.append(button('시즌 최종 결산',()=>go('final'),true));
  else if(round===s.results.length)navigation.append(button('다음 경기 소개',()=>go('intro'),true));
  else navigation.append(button((round+1)+'전 결과',()=>go('result',{round:round+1}),true));
  if(!archiveView||s.results.length===10)navigation.append(button('일정 및 순위',()=>go(s.results.length===10?'final':'season',{tab:'calendar'})));navigation.append(button('시즌 메뉴',rootHome));main.append(navigation,txt('이미 저장된 공식 기록입니다. 다시 열어도 승점이 중복되지 않습니다.'));
}
function final(s){
  if(s.results.length!==10){go('season');return;}const standingsRows=championshipStandings(s),winner=standingsRows[0],me=standingsRows.find(v=>v.carId==='car-0');
  main.append(heading('SEASON CLASSIFICATION　 /　 FINAL','시즌 챔피언 · '+team(winner.carId),'플레이어 최종 P'+me.rank+' · '+me.points+'점'),
    group('stats',stat('참가 차량','8대'),stat('우승',me.wins+'회'),stat('포디움',me.podiums+'회'),stat('평균 순위',me.averageRank.toFixed(1))),
    tabs([['points','최종 순위'],['history','10전 종합 기록']],tab==='history'?'history':'points',k=>go('final',{tab:k})));
  const profile=el('div','result-career');profile.dataset.careerFinal='';main.append(profile);syncCareerUI(false);
  if(tab==='history'){
    const byRound=el('div','history');for(const rec of s.results){
      const d=el('details'),p=rec.result.entries.find(e=>e.carId==='car-0');d.append(el('summary','',pad(rec.round)+'　'+course(rec.trackId).ko+'　·　P'+p.rank+'　+'+p.points+'점'),
        table('전 차량 · 공식 순위와 획득 증강',['순위','차량 / 팀','득점','증강 조합'],rec.result.entries.map(e=>({player:e.carId==='car-0',cells:['P'+e.rank,team(e.carId)+(e.retired?' · 리타이어':''),String(e.points),cardNames(e)]}))),button('경기 상세',()=>go('result',{round:rec.round,tab:'results'})));byRound.append(d);
    }main.append(panel('경기별 순위 · 포인트 · 조합',byRound));
  }else main.append(panel('최종 순위표',standings(s)));
  main.append(actions(button('새 시즌',()=>{archiveView=null;go('new');},true),button('시즌 메뉴',rootHome)));
}
function settings(){
  const opts=resolveAG07Preferences(new URLSearchParams(),readAG07Preferences());
  const sel=(label,k,pairs,checked)=>radioSelect(label,pairs,checked,v=>{const val=v==='true'?true:v==='false'?false:v;if(saveAG07Preference(k,val))notify('설정을 저장했습니다.');else{render(false);notify('설정을 저장할 수 없습니다. 이전 설정을 유지합니다.');}});
  main.append(heading('DRIVER SETUP','설정','시즌과 단일 경기에서 같은 운전 설정을 사용합니다.'),panel('화면과 소리',
    sel('기본 시점','camera',[['cockpit','콕핏'],['tcam','T-Cam']],opts.camera),
    sel('후방 화면','rearView',[['true','켜기'],['false','끄기']],String(opts.rearView)),
    sel('경기 사운드','ag07Sound',[['true','켜기'],['false','끄기']],String(opts.ag07Sound)),
    sel('음량','ag07Volume',[['quiet','작게'],['normal','보통'],['loud','크게']],opts.ag07Volume)),
    panel('업데이트',txt('현재 버전 v'+VERSION,'muted'),actions(button('패치노트 보기',openPatchNotes))),
    actions(link('메인 메뉴','./app.html'),button('시즌 메뉴',rootHome)));
}
function archiveList(){
  const list=el('ol','schedule');(snapshot.archive??[]).slice().reverse().forEach(s=>{
    const record=snapshot.records.find(r=>r.state===s);
    const w=championshipStandings(s)[0];const row=el('li');row.append(el('strong','',DIFFICULTY_NAMES[s.difficulty]+' · 챔피언 '+team(w.carId)),el('small','','시드 '+s.seed),button('결산 보기',()=>go('final',{archive:record,tab:'points'})));const codes=el('details');codes.append(el('summary','','저장 코드'),exportPanel(s,'완료 기록 내보내기','완료 시즌 저장 코드'));row.append(codes);list.append(row);
  });main.append(heading('ARCHIVE','완료 시즌 기록'),panel('시즌별 결산',list),actions(button('시즌 메뉴',rootHome)));
}
function exportPanel(state,title,aria){
  const value=exportChampionshipCode(state),out=el('textarea');out.readOnly=true;out.value=value;out.rows=2;out.setAttribute('aria-label',aria);
  return panel(title,out,button('코드 복사',async()=>{try{await navigator.clipboard.writeText(value);notify('시즌 코드를 복사했습니다.');}
    catch{out.focus();out.select();notify('시즌 코드가 선택되었습니다. 기기의 복사 기능을 사용하세요.');}}));
}
function copyManager(){
  const recovery=snapshot.recovery;
  main.append(heading('SAVE MANAGEMENT','저장본 선택 및 복구','원하는 저장본으로 이어하거나 코드로 내보내세요. 영구 저장 시 다른 시즌과 완료 기록도 함께 남습니다.'));
  if(!recovery)main.append(txt(snapshot.ok?'별도로 보관된 다른 저장본이 없습니다.':snapshot.error,'note'));
  const run=async(choice,promote=false)=>{
    if(busy)return;busy=true;
    try{
      const result=await chooseChampionshipCopy(choice.key,recovery.token,{promote});refresh();
      if(!result.ok){go('copies');notify(result.error);return;}
      if(!eqCopy(snapshot.state,choice.state)){go('copies');notify('선택한 기록이 변경되었습니다. 저장본을 다시 확인하세요.');return;}
      const lap=promote?await promoteChampionshipCheckpoint({ok:true,state:choice.state,branchId:choice.branchId}):null;
      archiveView=null;go(promote?'copies':choice.state.results.length===10?'final':'season');
      if(promote)retryCareer();
      if(promote)notify(lap.ok?'영구 저장했습니다. 다른 기록도 그대로 보관했습니다.':'시즌 기록은 영구 저장했지만 랩 저장본은 이전 위치에 남아 있습니다. 이 탭을 닫지 마세요.');
    }finally{busy=false;}
  };
  for(const c of recovery?.choices??[]){
    const src=c.which==='temporary'?'이 탭 임시':'기기 영구',s=c.state;
    const row=panel(src+' · '+DIFFICULTY_NAMES[s.difficulty]+' · '+s.results.length+'/10전 완료',
      txt('시드 '+s.seed+' · '+s.id+(c.active?' · 현재 선택됨':'')));
    const group=actions(button(s.results.length===10?'이 기록의 결산 보기':'이 기록으로 이어하기',()=>{if(s.results.length===10)go('final',{archive:c,tab:'points'});else run(c);}));
    if(c.which==='temporary'){
      const retry=button('기기에 영구 저장',()=>run(c,true));retry.disabled=!recovery.canPromote;group.append(retry);
      if(retry.disabled)row.append(txt('영구 저장소가 차단되어 있습니다. 권한을 복구한 뒤 아래에서 다시 확인하세요.','note'));
    }
    const details=el('details');details.append(el('summary','','이 기록의 저장 코드'),exportPanel(s,'기록 내보내기',src+' 저장 코드'));
    row.append(group,details);main.append(row);
  }
  main.append(actions(button('저장 권한 다시 확인',manageCopies),button('시즌 메뉴',rootHome)));
}
const eqCopy=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function codes(){
  main.append(heading('TRANSFER　 /　 LOCAL SAVE','시즌 저장 코드','경기 사이 기록을 다른 기기로 옮길 수 있습니다. 진행 중인 랩의 위치나 입력은 포함하지 않습니다.'));
  if(snapshot.recovery)main.append(actions(button('다른 저장본 선택·내보내기',manageCopies)));
  if(snapshot.state)main.append(exportPanel(snapshot.state,'현재 시즌 내보내기','내 시즌 저장 코드'));
  const incoming=el('textarea');incoming.rows=2;incoming.autocapitalize='off';incoming.spellcheck=false;incoming.setAttribute('aria-label','가져올 시즌 코드');
  main.append(panel('다른 시즌 가져오기',incoming,button('기록 확인',()=>{try{pending=importChampionshipCode(incoming.value.trim());go('import');}catch{notify('유효한 시즌 코드가 아닙니다. 현재 저장은 바뀌지 않았습니다.');}})),actions(button('시즌 메뉴',rootHome)));
}
function render(focus){
  arrangeHome=null;main.replaceChildren();notify('');const s=current();
  if(!s&&['season','intro','final','result'].includes(view))view='home';
  if(!pending&&(view==='confirm'||view==='import'))view='home';
  document.body.dataset.view=view;
  document.querySelector('#build-number').textContent='v'+VERSION;
  document.querySelector('#mast-rounds').textContent=s?(pad(s.results.length)+' / 10 COMPLETED'):'SINGLE PLAYER';
  document.querySelector('.signal-mark').style.setProperty('--completed',((s?.results.length??0)*10)+'%');
  // Removing stale result queries avoids reopening an old result when refreshing the menu.
  // Use a screen hash only for stable views; never rebuild a confirmation solely from the URL.
  const route=new URL(location.href);
  if(view==='result'&&s){route.searchParams.set('result',String(round));route.searchParams.set('id',s.id);route.hash='';}
  else{route.searchParams.delete('result');if(s&&['season','intro','final'].includes(view))route.searchParams.set('id',s.id);else route.searchParams.delete('id');
    route.hash=['season','intro','settings','codes','copies','final','archive','new'].includes(view)?view:'';}
  if(route.searchParams.has('id')&&activeBranch())route.searchParams.set('branch',activeBranch());else route.searchParams.delete('branch');
  if(route.href!==location.href)history.replaceState(null,'',route);
  if(!snapshot.ok)main.append(txt(snapshot.error||'시즌 저장소를 읽을 수 없습니다.','warning'));
  else if(snapshot.volatile)main.append(txt(snapshot.warning||'이 탭에만 임시 저장됩니다. 종료 전에 저장 코드를 보관하세요.','warning'));
  if(view==='home'&&snapshot.recovery?.hasTemporary&&snapshot.recovery.choices.some(c=>c.which==='durable'))main.append(txt('두 저장본이 있습니다. 이어하기는 '+(snapshot.volatile?'이 탭의 임시 시즌':'기기의 영구 시즌')+'을 엽니다. 저장본 선택 및 복구에서 다른 기록을 열거나 내보내세요.','warning'));
  switch(view){
    case 'new':newSeason();break;case 'confirm':case 'import':confirmReplacement(view==='import');break;case 'season':season();break;case 'intro':intro();break;case 'result':roundResult(s);break;case 'final':final(s);break;case 'settings':settings();break;case 'archive':archiveList();break;case 'copies':copyManager();break;case 'codes':codes();break;default:home();
  }
  if(focus){const title=main.querySelector('h1');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}window.scrollTo(0,0);}
}
// A result link keeps its season identity on a fresh load AND on Safari/Chromium bfcache restore.
// Never substitute the current season for an archived/missing one with the same round number.
function loadRoute(){
  const route=new URL(location.href),id=route.searchParams.get('id');
  round=Number(route.searchParams.get('result'));tab='calendar';pending=null;archiveView=null;
  view=round?'result':['season','intro','settings','codes','copies','final','archive','new'].includes(route.hash.slice(1))?route.hash.slice(1):'home';
  let stale=false,ambiguous=false;
  const branch=route.searchParams.get('branch'), isReadOnly=view==='result'||view==='final';
  if((id||branch)&&['result','final','season','intro'].includes(view)){
    let matches=(snapshot.records??[]).filter(r=>r.state.id===id&&(!branch||r.branchId===branch));
    if(view==='final')matches=matches.filter(r=>r.state.results.length===10);
    if(view==='result')matches=matches.filter(r=>Number.isInteger(round)&&round>0&&r.state.results.length>=round);
    if(!isReadOnly)matches=matches.filter(r=>r.branchId===snapshot.branchId);
    const hit=matches.length===1?matches[0]:null;
    if(hit){
      if(hit.branchId!==snapshot.branchId)archiveView=hit;
    }else{ambiguous=matches.length>1;stale=true;view=ambiguous&&snapshot.recovery?'copies':'home';}
  }
  render(false);
  if(stale)notify(ambiguous?'이전 주소와 일치하는 저장본이 여러 개입니다. 원하는 기록을 선택하세요.':'이 주소에 해당하는 시즌 기록이 없습니다. 현재 시즌을 그대로 유지합니다.');
}
window.addEventListener('pageshow',event=>{if(event.persisted){refresh();loadRoute();}});
loadRoute();

// Refresh a small region only; a background save never steals menu focus or
// replays the animation. Returning to a result cannot itself generate receipts.
function syncCareerUI(refreshHome=true){
  const home=refreshHome?main.querySelector('[data-career-home]'):null;
  const record=main.querySelector('[data-career-run]');
  const final=main.querySelector('[data-career-final]');
  if(!home&&!record&&!final)return;
  const c=readCareer();
  if(final)final.replaceChildren(...(c.ok?[makeCareerIdentity(document,c.data.nickname,c.data.achievements.title,c.data.helmets?.equipped)]:[]));
  if(home){
    const focused=home.contains(document.activeElement);
    home.replaceChildren(makeCareerStrip(document,c.ok?{...careerView(c.data.events,c.data.nickname),titleId:c.data.achievements.title,helmetId:c.data.helmets?.equipped}:null,c.scope));
    if(focused)home.querySelector('a')?.focus({preventScroll:true});
  }
  if(record){
    const round=Number(record.dataset.careerRound),detail=c.ok?careerRoundView(c.data.events,record.dataset.careerRun,round):null;
    // A branch with a different classification must not claim the receipt of
    // another branch just because both share a season-run ID.
    const shown=(archiveView?.state??snapshot.state)?.results?.[round-1]?.result?.entries?.find(e=>e.carId==='car-0');
    const same=detail&&shown&&detail.event.rank===shown.rank&&detail.event.elapsedMs===Math.round(shown.elapsedTime*1000)&&
      detail.event.bestLapMs===(shown.bestLap===null?null:Math.round(shown.bestLap*1000))&&
      JSON.stringify(detail.event.augments)===JSON.stringify(shown.augments);
    record.replaceChildren(...(same?[makeCareerReward(document,{...detail,nickname:c.data.nickname,titleId:c.data.achievements.title,helmetId:c.data.helmets?.equipped})]:c.ok?[makeCareerIdentity(document,c.data.nickname,c.data.achievements.title,c.data.helmets?.equipped)]:[]));
  }
}
let careerRefresh=null;
function retryCareer(){
  if(!careerRefresh)careerRefresh=flushCareerReceipts().catch(()=>null).finally(()=>{careerRefresh=null;syncCareerUI();});
}
retryCareer();
window.addEventListener('pageshow',retryCareer);
window.addEventListener('storage',e=>{if(e.key?.includes('career'))syncCareerUI();});
