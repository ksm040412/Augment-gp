// The career page is a reader of validated receipts, never a source of race awards.
import { achievementsPanel, careerAwardIdentity, editCareerAwards } from './career-awards-panel.js?v=helmet4';
import { careerView, careerNickname, CAREER_RECORD_VERSION } from '../sim/career.js?v=helmet4';
import { withTrackRecords } from '../sim/track-records.js';
import { RACE_FORMATS, FULL_FORMAT, savedFormat } from '../sim/race-format.js';
import { DIFFICULTY_NAMES } from '../sim/teams.js';
import { findGarageHelmet } from '../sim/garage-helmets.js?v=helmet4';
import { findGarageLivery } from '../sim/garage-liveries.js?v=helmet4';
import { trialCatalog } from '../sim/augment-catalog.js';
import { ag07CourseFor } from './ag07-courses.js';
import { CAREER_KEY, PREVIEW_CAREER_KEY, readCareer, changeCareerNickname, exportCareerCode, previewCareerImport,
  commitCareerImport, resetCareer, repairCareerFence, refreshCareerAchievements, garageViewFromCareer } from './career-storage.js?v=helmet4';
import { flushCareerReceipts, readHeldCareerReceipts } from './championship-storage.js?v=helmet4';

const $ = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('[role=tab]')];
const el = (tag, cls='', text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const pack = (tag, cls, ...items) => { const n=el(tag,cls); n.append(...items); return n; };
const button = (text, action, cls='') => { const b=el('button',cls,text); b.type='button'; b.addEventListener('click',action); return b; };
const text = (s,cls='hint') => el('p',cls,s);
const metric = (name,value) => pack('dl','',el('dt','',name),el('dd','',value));
const course = id => ag07CourseFor(id);
const title = (s,desc) => pack('div','section-head',el('h2','',s),...(desc?[text(desc)]:[]));
const fmt = n => typeof n==='number' && Number.isFinite(n)?n.toLocaleString('ko-KR'):'—';
const pc = n => n===null||n===undefined?'—':(n*100).toFixed(1)+'%';
const pos = n => n==null?'—':n+'위';
const pad = n => String(n).padStart(2,'0');
const stamp = n => Math.floor(n/60000)+':'+pad(Math.floor(n/1000)%60)+'.'+String(n%1000).padStart(3,'0');
const catalog = trialCatalog(true,true,'candidate',{l04:'c',l08:'17'});
const combos = arr => arr.length?arr.map(id=>catalog[id]?.name??id).join(' · '):'기록된 증강 없음';
const label = s => el('p','label',s);
let snapshot,view,managementRaw,retroEpoch=null,busy=false,pendingCareer=0;
const notice = (n,s) => { n.textContent=s; n.hidden=!s; };
const say = s => {
  const node=$('action-message')??$('feedback'), block=document.activeElement?.closest('.manage-block');
  if(node.id==='action-message' && block && !block.contains(node)) block.append(node);
  node.textContent=s;
};
const setTab = (tab,focus=false) => {
  tabs.forEach(b=>{const selected=b.dataset.tab===tab;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;});
  $('career-panel').setAttribute('aria-labelledby','tab-'+tab);
  if(focus)$('tab-'+tab).focus();
};
const activeTab = () => tabs.find(b=>'#'+b.dataset.tab===location.hash)?.dataset.tab??'overview';
const openTab = name => { if(activeTab()!==name) location.hash=name; else renderPanel(); };
tabs.forEach((b,i)=>{
  b.addEventListener('click',()=>openTab(b.dataset.tab));
  b.addEventListener('keydown',e=>{
    const next={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
    if(next===undefined)return;e.preventDefault();tabs[next].focus();openTab(tabs[next].dataset.tab);
  });
});
function overview(){
  const s=view.stats,p=view.progress;
  const xp=el('progress','xp-track');xp.max=1;xp.value=p.ratio;xp.setAttribute('aria-label','현재 레벨 경험치 진행도');
  xp.setAttribute('aria-valuetext',p.level>=p.maxLevel?'최고 레벨':fmt(p.inLevel)+' / '+fmt(p.levelCost)+' XP');
  const appearance=garageViewFromCareer(snapshot),helm=findGarageHelmet(appearance.helmetEquipped),car=findGarageLivery(appearance.equipped);
  const head=el('img','licence-helmet');head.src='./art/ag07/helmets/'+helm.id+'.webp';head.alt=helm.name+' 헬멧';head.width=104;head.height=86;
  const go=el('a','licence-garage','차고에서 변경 ↗');go.href='./garage.html';
  const gear=pack('div','licence-gear',pack('span','',el('small','','HELMET'),el('b','',helm.name)),pack('span','',el('small','','CAR'),el('b','',car.name)),go);
  const card=pack('section','card license',pack('div','licence-id',head,pack('div','',label('DRIVER LICENCE'),el('h2','',view.nickname))),careerAwardIdentity(snapshot,()=>editCareerAwards(snapshot,awardsSaved)),
    pack('div','level',el('span','','LEVEL'),el('strong','',fmt(p.level))),
    pack('div','prog-label',el('b','',fmt(p.totalXp)+' 누적 XP'),el('span','',p.level>=p.maxLevel?'최고 레벨 · 이후 XP도 누적':fmt(p.inLevel)+' / '+fmt(p.levelCost)+' XP · 다음 레벨까지 '+fmt(p.toNext)+' XP')),xp,gear);
  const trophyImg=el('img');trophyImg.src='./art/career/champion.svg';trophyImg.width=100;trophyImg.height=90;trophyImg.alt='';
  const trophy=pack('section','card trophy'+(s.championships?'':' empty'),
    pack('div','',label('TROPHY CABINET'),el('h3','','시즌 챔피언 트로피'),el('p','count',fmt(s.championships)+'개'),
      text(s.championships?'종합 1위로 마친 시즌입니다.':'10전을 종합 1위로 마치면 획득해요.')),trophyImg);
  const stats=pack('div','stats',...[
    ['공식 완주 경기',fmt(s.races)],['누적 완주 랩',fmt(s.laps)],['챔피언십 포인트',fmt(s.points)],
    ['개인전 우승',fmt(s.wins)],['포디움',fmt(s.podiums)],['최고 시즌 순위',pos(s.bestSeasonRank)],
    ['평균 완주 순위',s.averageRank==null?'—':s.averageRank.toFixed(2)+'위'],['우승률',pc(s.winRate)],
    ['포디움 진입률',pc(s.podiumRate)],['공식 추월',fmt(s.overtakes)],
  ].map(([k,v])=>metric(k,v)));
  const nodes=[pack('div','upper',card,trophy),title('커리어 통계','공식 시즌에서 정산된 경기만 포함'),stats];
  if(!s.races)nodes.push(text('첫 공식 시즌 경기를 마치면 기록이 쌓입니다. 레벨은 차량 성능이나 리롤 횟수에 영향을 주지 않아요.'));
  else if(s.overtakeRaces<s.races)nodes.push(text('공식 추월은 계측 기록이 있는 '+fmt(s.overtakeRaces)+'경기만 포함해요.'));
  return nodes;
}
function recordTile(name,record,prefix=''){
  if(!record)return pack('div','metric',el('small','',name),el('p','time','—'),text('아직 기록이 없어요.'));
  return pack('div','metric',el('small','',name),el('p','time',stamp(record.ms)),
    text(prefix+(record.single?'단일 경기 · ':'시즌 '+fmt(record.seasonNumber)+' · '+record.round+'전 · ')+(DIFFICULTY_NAMES[record.difficulty]??record.difficulty)),
    text((record.combinationAt==='lap'?record.lapNumber+'랩 당시 장착 · ':record.combinationAt==='finish'?'당시 미계측 / 결승 장착 · ':'결승 장착 · ')+combos(record.augments)));
}
// 최고 랩은 함께 비교하되 길이를 보여 주고, 완주 시간은 길이마다 따로 보여 준다(10랩은 기록이 없어도 표시)
function recordTiles(r,when=''){
  const finish=f=>f===FULL_FORMAT?r.bestFinish:r.bestFinishes?.[f.laps];
  const finishes=RACE_FORMATS.filter(f=>f===FULL_FORMAT||finish(f));
  return [recordTile((when||'개인 ')+'베스트 랩',r.bestLap,r.bestLap&&savedFormat(r.bestLap.laps).laps+'랩 경기 · '),
    ...finishes.map(f=>recordTile(when+'최고 '+f.laps+'랩 완주',finish(f)))];
}
function circuits(){
  const list=el('div','record-list');
  withTrackRecords(view.tracks,snapshot.data.trackRecords).forEach((r,i)=>{
    const c=course(r.trackId),summary=pack('summary','',el('b','num',pad(i+1)),
      pack('span','course-title',el('strong','',c?.ko??r.trackId),el('small','',c?.en??'')),
      el('span','record-pill',[r.bestLap&&stamp(r.bestLap.ms),r.bestRank&&'최고 '+pos(r.bestRank)].filter(Boolean).join(' · ')||'기록 없음'));
    const body=pack('div','record-body',pack('div','ribbons',...[
      '참가 '+fmt(r.starts),'완주 '+fmt(r.finishes),'우승 '+fmt(r.wins),'포디움 '+fmt(r.podiums),'최고 '+pos(r.bestRank),
    ].map(v=>el('span','',v))),pack('div','pairs',...recordTiles(r)));
    for(const old of r.versions.filter(v=>v.recordVersion!==CAREER_RECORD_VERSION)){
      body.append(pack('details','list-card',el('summary','','이전 카드 규칙의 기록'),pack('div','pairs',...recordTiles(old,'당시 '))));
    }
    list.append(pack('details','list-card',summary,body));
  });
  return [title('서킷 기록','최고 기록은 시즌과 단일 경기를 함께 견줍니다. 참가·우승·순위는 시즌만 셉니다. 서킷을 펼쳐 당시 증강을 확인하세요.'),list];
}
function historyPanel(){
  if(!view.seasons.length)return [title('시즌 역사'),pack('div','card empty-state',label('SEASON ARCHIVE'),el('h3','','아직 완료한 시즌이 없어요.'),text('10번째 경기 정산을 마치면 최종 순위, 승점과 라운드별 성적을 확인할 수 있어요.'))];
  const list=el('div','season-list');
  for(const s of view.seasons){
    const summary=pack('summary','',el('span','num',pad(s.seasonNumber)),pack('span','course-title',el('strong',s.champion?'trophy-win':'',s.champion?'시즌 챔피언':'시즌 '+s.seasonNumber),
      el('small','',DIFFICULTY_NAMES[s.difficulty]??s.difficulty)),el('span','record-pill','종합 '+pos(s.rank)+' · '+s.points+'점'));
    const body=pack('div','season-body',pack('div','ribbons',...['우승 '+s.wins+'회','포디움 '+s.podiums+'회','획득 '+fmt(s.xp)+' XP'].map(v=>el('span','',v))));
    if(s.creditedRounds<10)body.append(text('업데이트 이후 정산된 '+s.creditedRounds+'경기의 XP만 포함합니다.'));
    s.rounds.forEach((r,i)=>body.append(pack('div','round',el('b','num',pad(i+1)),el('span','',course(r.trackId)?.ko??r.trackId),el('b','',pos(r.rank)),el('small','',fmt(r.points)+'점'))));
    list.append(pack('details','list-card',summary,body));
  }
  return [title('시즌 역사','최근 완료한 시즌부터 표시합니다.'),list];
}
function awardsSaved(){read();recovery();manage();$('feedback').textContent='칭호와 대표 배지를 저장했습니다.';document.querySelector('#career-panel .aw-edit, #career-panel .aw-edit-link')?.focus();}
const linkedAward=new URLSearchParams(location.search).get('achievement');
let openedLinkedAward=false;
function renderPanel(){
  const tab=activeTab();setTab(tab);
  const nodes=view?(tab==='achievements'?achievementsPanel(snapshot,awardsSaved):tab==='circuits'?circuits():tab==='history'?historyPanel():overview()):
    [text('저장 기록을 확인할 수 없습니다. 기존 데이터를 변경하지 않았습니다.'),button('다시 읽기',retry)];
  $('career-panel').replaceChildren(...nodes);
  if(tab==='achievements'&&/^a[0-9]{2}$/.test(linkedAward??'')&&!openedLinkedAward){
    const card=[...$('career-panel').querySelectorAll('[data-award]')].find(n=>n.dataset.award===linkedAward);
    if(card){openedLinkedAward=true;card.tabIndex=-1;card.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});}
  }
}
function read(){
  snapshot=readCareer();
  if(retroEpoch!==null&&snapshot.data?.epoch!==retroEpoch){notice($('career-award-notice'),'');retroEpoch=null;}
  view=snapshot.ok?careerView(snapshot.data.events,snapshot.data.nickname):null;
  notice($('storage-error'),snapshot.ok?'':snapshot.error??'저장 기록을 읽지 못했습니다.');
  notice($('scope'),snapshot.scope==='preview'?'시험판 전용 커리어입니다. 이 기록은 정식 커리어에 반영되지 않습니다.':'');
  renderPanel();
}
function recovery(){
  const host=$('career-recovery'), waiting=readHeldCareerReceipts();
  host.replaceChildren();
  if(!waiting.ok)return;
  if(!waiting.records.length){
    if(pendingCareer)host.append(button('정산 다시 시도',()=>retry(true)));
    return;
  }
  const rows=waiting.records;
  host.append(text('보관 중인 정산 '+fmt(rows.length)+'건. 시즌 승점은 저장되어 있습니다. 아직 받지 않은 XP는 소속을 확인할 때만 반영됩니다.'),
    button('정산 다시 시도',()=>retry(true)),button('미확정 정산 보관',()=>{
      const current=readHeldCareerReceipts();
      if(!current.ok){$('feedback').textContent=current.error;return;}
      const report=el('textarea');
      report.readOnly=true;report.rows=4;
      report.value=JSON.stringify({format:'agp-career-hold-review-v1',scope:snapshot.scope??null,receipts:current.records});
      const note=text('복사해 검수용으로 보관하세요. 이 자료는 커리어 백업이 아니며, 판단할 수 없는 경기의 XP를 강제로 지급하지 않습니다.');
      host.querySelector('.recovery-report')?.remove();
      const wrapper=pack('div','recovery-report',note,field('미확정 정산 원본',report));host.append(wrapper);
      report.focus();report.select();
    }));
}
async function retry(repair=false){
  try{
    const repaired=repair?await repairCareerFence():null;
    // Existing accepted records get one grouped retro notice, even if this
    // visit will also flush later, previously pending race settlements.
    const sync=await refreshCareerAchievements();
    const result=await flushCareerReceipts();
    if(sync.ok&&sync.newlyEarned?.length){retroEpoch=sync.data.epoch;notice($('career-award-notice'),'기존 공식 기록으로 도전과제 '+fmt(sync.newlyEarned.length)+'개를 인정했습니다. 도전과제 탭에서 확인하세요.');}
    read();pendingCareer=result.pending??0;
    $('feedback').textContent=result.ok?(result.held?'소속을 확인할 수 없는 정산은 삭제하지 않고 보류했습니다.':result.pending?'정산은 반영됐지만 대기 목록 정리를 다시 시도할 수 있습니다.':repaired?.error??''):
      result.error??repaired?.error??'정산 대기 기록을 아직 반영하지 못했습니다.';
    if(!sync.ok&&snapshot.ok)$('feedback').textContent=sync.error??'도전과제를 저장하지 못했습니다. 기록은 유지되며 다음에 다시 확인합니다.';
  }
  catch{read();$('feedback').textContent='정산 재시도에 실패했습니다. 기록을 지우지 말고 다시 시도하세요.';}
  recovery();manage();
}
function field(name,input){const l=pack('label','input-label',el('span','',name),input);return l;}
function manage(){
  const host=$('management'),open=!!host.querySelector('details[open]');host.replaceChildren();if(!snapshot.ok)return;
  const card=el('details','manage');card.open=open;
  const fields=el('div','manage-body'),msg=el('p','hint');msg.id='action-message';msg.setAttribute('role','status');
  const name=el('input');name.value=view.nickname;name.autocomplete='off';name.spellcheck=false;
  const nameField=field('드라이버 닉네임 (최대 24자)',name),baseRaw=snapshot.raw;managementRaw=baseRaw;
  const nicknameForm=pack('form','manage-block',el('h3','','프로필 편집'),nameField);
  const saveName=el('button','','닉네임 저장');saveName.type='submit';nicknameForm.append(saveName);
  const commit=async(fn,success)=>{
    if(busy)return;busy=true;
    try{const result=await fn();if(!result?.ok){say(result?.error??'변경하지 않았습니다. 최신 기록을 다시 확인해 주세요.');return;}
      read();recovery();manage();say(result.fenceWarning?'커리어는 초기화했습니다. 저장 오류로 새 세대 확인 표시를 쓰지 못했습니다. 기존 시즌은 그대로입니다.':success);
    }catch(e){say(e.message||'저장하지 못했습니다. 기존 기록을 보존합니다.');}
    finally{busy=false;}
  };
  nicknameForm.addEventListener('submit',e=>{e.preventDefault();try{careerNickname(name.value);}catch(err){say(err.message);name.focus();return;}void commit(()=>changeCareerNickname(name.value,{expectedRaw:baseRaw}),'닉네임을 저장했습니다. 기존 경기 기록은 그대로예요.');});
  const codeArea=el('div'),stage=el('div'),input=el('textarea');input.spellcheck=false;input.rows=3;input.autocomplete='off';
  // Any edit invalidates what the user just reviewed.
  input.addEventListener('input',()=>stage.replaceChildren());
  const showExport=()=>{
    try{const code=exportCareerCode();const out=el('textarea');out.readOnly=true;out.value=code;out.rows=3;
      const copy=button('코드 복사',async()=>{try{await navigator.clipboard.writeText(out.value);say('커리어 백업 코드를 복사했습니다.');}catch{out.focus();out.select();say('선택한 백업 코드를 직접 복사해 주세요.');}});
      codeArea.replaceChildren(field('내 커리어 백업 코드',out),pack('div','actions',copy,button('내보내기 닫기',()=>codeArea.replaceChildren())));out.focus();out.select();
    }catch(e){say(e.message);}
  };
  const confirmImport=()=>{
    stage.replaceChildren();let resolved;
    try{resolved=previewCareerImport(input.value.trim());}catch(e){say(e.message);return;}
    if(!resolved.ok){say(resolved.error??'이 커리어 백업을 읽지 못했습니다.');return;}
    const s=resolved.summary;
    const relationship={same:'같은 기록',older:'현재보다 이전 백업',newer:'새 경기가 있는 백업',diverged:'서로 다른 기록이 있는 백업'}[s.relation]??'비교 결과';
    const box=pack('div','opts',el('h3','','가져오기 전 확인'),text(relationship+' · 백업 닉네임: '+s.nickname),
      text('현재 '+fmt(s.current)+'경기 / 백업 '+fmt(s.backup)+'경기 · 추가 '+fmt(s.added)+' · 중복 '+fmt(s.duplicates)+' · 충돌 '+fmt(s.conflicts)),
      text('적용 후 닉네임: '+s.retainedNickname),
      ...(s.addedRecords?[text('단일 경기 기록 '+fmt(s.addedRecords)+'개를 더하거나 더 빠른 기록으로 바꿉니다.')]:[]),
      text('새 도전과제 '+fmt(s.addedAwards)+'개 · '+(s.keepsAppearance?'현재 장착한 칭호와 대표 배지를 유지합니다.':'백업의 칭호와 대표 배지를 적용합니다.')),
      pack('dl','import-appearance',
        el('dt','','차량 리버리 · 현재 → 적용 후'),el('dd','import-livery',findGarageLivery(s.currentLivery).name+' → '+findGarageLivery(s.nextLivery).name),
        el('dt','','헬멧 · 현재 → 적용 후'),el('dd','import-helmet',findGarageHelmet(s.currentHelmet).name+' → '+findGarageHelmet(s.nextHelmet).name)),
      text('새로 해금되는 외형 '+fmt(s.newAppearanceCount)+'개 · 리버리 '+fmt(s.newLiveries)+'개 / 헬멧 '+fmt(s.newHelmets)+'개','hint import-unlocks'),
      text(s.conflicts?'내용이 다른 동일 경기와 그 시즌의 미확정 기록은 건너뜁니다. 다른 시즌의 새 경기만 추가합니다.':'기존 경기는 유지하고 새 정산만 추가합니다. 같은 경기의 XP는 합산하지 않습니다.'));
    const buttons=pack('div','actions',button('취소',()=>stage.replaceChildren()));
    if(!s.conflicts||s.added>0)buttons.prepend(button('확인하고 가져오기',()=>commit(()=>commitCareerImport(resolved.token,{confirmed:true}),'커리어 백업을 확인하고 반영했습니다.'),'primary'));
    box.append(buttons);stage.append(box);box.querySelector('button').focus();
  };
  const backup=pack('section','manage-block',el('h3','','커리어 백업'),text('이 브라우저에만 저장됩니다. 공유 PC를 떠나기 전 코드를 별도로 보관하세요. 시즌 이어하기 코드와 다릅니다.'),
    pack('div','actions',button('커리어 코드 내보내기',showExport)),codeArea,field('가져올 커리어 코드',input),button('가져올 기록 미리보기',confirmImport),stage);
  const resetStage=el('div'),resetStart=()=>{
    const phrase=el('input');phrase.autocomplete='off';phrase.spellcheck=false;
    const apply=button('커리어 영구 초기화',()=>commit(()=>resetCareer({expectedRaw:baseRaw,confirmed:true,confirmText:phrase.value}),'커리어를 초기화했습니다. 시즌 저장은 변경하지 않았습니다.'),'danger');apply.disabled=true;
    phrase.addEventListener('input',()=>{apply.disabled=phrase.value!=='커리어 초기화';});
    resetStage.replaceChildren(pack('div','opts warning',el('h3','','커리어만 지울까요?'),text('닉네임, 경험치, 개인 기록, 시즌 역사, 도전과제, 칭호, 배지와 해금한 차량 리버리·헬멧이 삭제됩니다. 차량과 헬멧 장착은 기본으로 돌아갑니다. 시즌 진행과 이어하기 기록은 그대로입니다. 먼저 백업 코드를 보관하세요.'),
      field('계속하려면 ‘커리어 초기화’를 입력하세요.',phrase),pack('div','actions',button('취소',()=>resetStage.replaceChildren()),apply)));phrase.focus();
  };
  const reset=pack('section','manage-block',el('h3','','데이터 관리'),button('커리어 초기화 요청',resetStart,'danger'),resetStage);
  fields.append(nicknameForm,backup,reset,msg);card.append(el('summary','','프로필 편집 및 백업 관리'),fields);host.append(card);
}
window.addEventListener('hashchange',renderPanel);
window.addEventListener('storage',event=>{if(event.key!==null&&event.key!==CAREER_KEY&&event.key!==PREVIEW_CAREER_KEY)return;read();if(!$('management').querySelector('details[open]'))manage();
  else say('다른 탭의 변경을 확인했습니다. 저장하려면 프로필과 백업 관리를 닫고 다시 열어 최신 기록을 확인하세요.');});
window.addEventListener('pageshow',e=>{if(e.persisted)void retry();});
// Re-open the manager on a fresh snapshot after cross-tab edits; never replace a draft silently.
$('management').addEventListener('toggle',e=>{
  if(!e.target.open||managementRaw===snapshot?.raw)return;
  const saved=e.target;queueMicrotask(()=>{if(saved.isConnected)manage();});
},true);
void retry();
