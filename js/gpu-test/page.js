import {PLAN} from './plan.js';
import {VERSION} from '../version.js';
import {TRI_TARGETS,DRAW_TARGETS,DPR_TARGETS,searchStage,bracketMid,recommendations,stable,targetMet,heatPassed,MAP_TARGETS,MAP_DPRS,mapStage,mapPasses,chooseMapPass,isMapStage} from './metrics.js';
const $=id=>document.getElementById(id),hub=$('hub'),run=$('run'),host=$('stage-host'),intro=$('intro'),result=$('results');
const STORAGE='augment-gp.gpu-test.v1',SCHEMA=3;
const groups=()=>runKind==='map'?['base-first','combined-1.5','combined-2','base-last']:['base-first','tri','draw','resolution','combined-1.5','combined-2','base-last'];
const groupOf=stage=>groups().indexOf(stage.kind==='base'?stage.id:stage.kind==='combined'?'combined-'+stage.dpr:stage.kind);
const resumable=()=>Number.isInteger(nextGroup)&&nextGroup>=0&&nextGroup<groups().length;
const interruption=row=>['error','interrupted','stopped'].includes(row.status);
const provisional=kind=>rows.some(r=>r.kind===kind&&interruption(r))?' (임시)':'';
let rows=[],heatRow=null,running=false,stopRequested=false,active=null,mode='standard',invalidations=0,needsFocus=false,lowPowerHint=false,latestRecommendation=null,interrupted=null,graphicsFault=false,storageFailed=false,wakeLock=null,lockPending=false,leaving=false,nextGroup=null,runKind='full',heatHistory=[],selectedId=null;
const mobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const orientationOK=()=>innerWidth>innerHeight&&!document.hidden,delay=ms=>new Promise(r=>setTimeout(r,ms));
const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—',num=n=>Number.isFinite(n)?Math.round(n).toLocaleString('ko-KR'):'—';
const compact=n=>Number.isFinite(n)?(n/10000).toFixed(1).replace(/\.0$/,'')+'만':'—';
const eligible=()=>mobile&&rows.some(r=>r.gpu&&!r.software)&&!rows.some(r=>r.software);
$('venue').textContent=PLAN.name+' · 동일 8대 경기 · 기존 실제 배경 8종 혼합';
const checkpointRow=row=>{if(!row)return row;const {rawFrames,...small}=row;return small;};
function recordHeat(row){
  heatRow=row;
  const key=row.conditionId??row.id;
  heatHistory=heatHistory.filter(h=>(h.conditionId??h.id)!==key);
  heatHistory.push(checkpointRow(row));
}
function chosenHeat(){return heatHistory.find(h=>h.conditionId===selectedId)??null;}

function persist(current=null){
  try{localStorage.setItem(STORAGE,JSON.stringify({schema:SCHEMA,appVersion:VERSION,rows:rows.map(checkpointRow),heatRow:checkpointRow(heatRow),heatHistory:heatHistory.map(checkpointRow),selectedId,runKind,current,mode,invalidations,graphicsFault,nextGroup,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio}));}
  catch{storageFailed=true;}
}
function restore(){
  try{
    const s=JSON.parse(localStorage.getItem(STORAGE)||'null');
    if(![2,SCHEMA].includes(s?.schema)||s.appVersion!==VERSION||!Array.isArray(s.rows)||s.rows.length>60||s.rows.some(r=>!r||typeof r.label!=='string'||typeof r.kind!=='string'))return;
    rows=s.rows;heatRow=s.heatRow??null;invalidations=s.invalidations||0;graphicsFault=!!s.graphicsFault;mode=s.mode==='heat'?'heat':'standard';
    runKind=s.schema===SCHEMA&&s.runKind==='map'?'map':'full';
    selectedId=typeof s.selectedId==='string'?s.selectedId:null;
    heatHistory=s.schema===SCHEMA&&Array.isArray(s.heatHistory)?s.heatHistory.filter(h=>h&&typeof h.id==='string'&&h.kind==='heat').slice(-11):[];
    // Keep legacy percentage histories visible but never permit them as
    // fixed-tier heat conditions. Existing game data is never accessed.
    if(s.schema===2&&heatRow)recordHeat({...heatRow,conditionId:'legacy-'+heatRow.id,label:'이전 비율 발열 '+(heatRow.label??'')});
    const oldGroup=s.nextGroup;
    let restored=oldGroup;
    if(s.schema===2&&Number.isInteger(oldGroup)&&oldGroup>=5)restored=oldGroup===5?6:groups().length;
    nextGroup=Number.isInteger(restored)&&restored>=0&&restored<=groups().length?restored:null;
    if(nextGroup===null){const last=rows.at(-1);if(last&&interruption(last)&&groupOf(last)>=0)nextGroup=groupOf(last)+1;}
    if(s.current){
      interrupted=s.current;const row={...s.current,requested:{...s.current},status:'interrupted',reason:'이전 실행 중 페이지가 다시 열림 (메모리/OS 종료 가능; 원인 미확정)'};
      if(s.current.kind==='heat')recordHeat({...heatRow,...row,conditionId:s.current.conditionId??heatRow?.conditionId??'legacy'});
      else {
        rows.push(row);const at=groupOf(s.current);
        if(at>=0)nextGroup=at+1;
        else if(s.current.kind==='combined')nextGroup=groups().indexOf('base-last');
      }
      persist();
    }
    if(rows.length||heatRow||heatHistory.length||resumable())display(mode==='heat');
  }catch{storageFailed=true;}
}
async function keepAwake(){
  if(!running||document.hidden||wakeLock||lockPending)return;
  if(!navigator.wakeLock?.request){$('wake').textContent='화면 켜짐 유지 미지원 · 자동 잠금을 꺼 주세요.';return;}
  lockPending=true;
  try{const lock=await navigator.wakeLock.request('screen');if(!running||document.hidden){await lock.release();return;}wakeLock=lock;$('wake').textContent='화면 켜짐 유지 중';
    lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;if(running)$('wake').textContent='화면 유지 해제 · 자동 잠금 확인';});}
  catch{$('wake').textContent='화면 켜짐 유지 불가 · 자동 잠금을 꺼 주세요.';}
  finally{lockPending=false;}
}
function releaseWake(){const lock=wakeLock;wakeLock=null;lock?.release().catch(()=>{});}
function estimate(stage,rem){$('remaining').textContent='남은 약 '+Math.ceil(rem)+'초';$('stage-label').textContent=stage;}
function closeFrame(reason){
  if(!active)return;const a=active;active=null;clearTimeout(a.watch);
  try{a.frame.contentWindow.__gpuBenchFrame?.dispose();}catch{}
  a.frame.remove();a.resolve(reason);
}
function invalidate(reason){
  if(!running||stopRequested)return;invalidations++;
  if(active)closeFrame({status:'invalid',reason});
}
for(const event of ['resize','orientationchange'])window.addEventListener(event,()=>invalidate(event));
window.addEventListener('blur',()=>{if(running){needsFocus=true;invalidate('창 포커스 잃음');}});
window.addEventListener('focus',()=>{needsFocus=false;keepAwake();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){invalidate('탭 숨김');releaseWake();}else keepAwake();});
window.addEventListener('pagehide',()=>{leaving=true;stopRequested=true;closeFrame({status:'stopped'});releaseWake();});
window.addEventListener('message',event=>{
  const a=active,d=event.data;
  if(!a||event.origin!==location.origin||event.source!==a.frame.contentWindow||!d?.gpuTest||d.id!==a.stage.id)return;
  if(d.type==='progress'){estimate(a.stage.label,d.remaining+a.tail);$('run-status').textContent=d.phase+(lowPowerHint?' · 저전력 모드 확인':'');}
  if(d.type==='ready')a.meta=d.meta;
  if(d.type==='measuring')a.started=true;
  if(d.type==='minute'){$('run-status').textContent=d.minutes.length+'분 기록 완료';recordHeat({...a.stage,requested:{...a.stage},minutes:d.minutes,status:'running'});persist(a.stage);}
  if(d.type==='done')closeFrame(d.row);
  if(d.type==='error')closeFrame({status:'error',reason:d.reason,graphicsLimit:d.graphicsLimit===true,...a.meta});
});
async function foreground(){
  while(!stopRequested&&(!orientationOK()||(needsFocus&&!document.hasFocus()))){$('interrupt').hidden=false;await delay(250);}
  $('interrupt').hidden=true;
}
async function stageOnce(stage,tail){
  await foreground();if(stopRequested)return {status:'stopped'};
  if(mode==='standard'){const at=groupOf(stage);if(at>=0)nextGroup=at+1;}
  persist(stage);estimate(stage.label,(stage.kind==='heat'?603:stage.short?13:23)+(stage.rest??0)+tail);$('run-status').textContent='실제 경기 장면 준비 중';
  const frame=document.createElement('iframe');frame.title='AG07 실제 경기 시험';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  const url=new URL('./gpu-test-frame.html',location.href);
  url.search=new URLSearchParams({view:'3d',race:'1',track:PLAN.course,cam:'tcam',rear:'1',sound:'0',launchSeed:'59',seasonSeed:'9',tick:String(PLAN.tick),stage:stage.id,kind:stage.kind,...(stage.tris?{tris:String(stage.tris)}:{}),...(stage.calls?{calls:String(stage.calls)}:{}),...(stage.dpr?{scale:String(stage.dpr)}:{}),...(stage.rest?{rest:String(stage.rest)}:{}),...(stage.short?{short:'1'}:{})});
  return new Promise(resolve=>{
    active={frame,resolve,stage,tail,started:false};
    active.watch=setTimeout(()=>{if(active?.frame===frame)closeFrame({status:'error',reason:'장면 준비 또는 측정 응답 없음'});},180000+(stage.kind==='heat'?600000:20000)+1000*(stage.rest??0));
    frame.src=url.href;host.replaceChildren(frame);
  });
}
function statusText(r){if(r.graphicsLimit)return '그래픽 한계';return r.status==='complete'?(r.targetMet===false?'목표 밖':stable(r,r)?'안정':'미달'):({cut:'중단',unreachable:'목표 불가',skipped:'생략',stopped:'중지',invalid:'무효',error:'오류',unsupported:'미지원',interrupted:'중단(복구)'})[r.status]??r.status;}
async function perform(stage,tail=0){
  let r,tries=0;
  do{
    r=await stageOnce(stage,tail);
    if(r.status==='invalid'&&!stopRequested){
      $('run-status').textContent='무효: '+r.reason+' · 다시 측정';tries++;
      if(r.reason?.includes('프레임 공백')&&tries>=3){r={...r,status:'cut',reason:'반복 프레임 정체'};break;}
      await foreground();
    }
  }while(r.status==='invalid'&&!stopRequested);
  // Keep requested vs actual fields separate. No invalid/calibration-only
  // result can masquerade as a measured stable value.
  const row={...stage,...r,requested:{...stage},invalidRetries:tries};
  row.targetMet=r.status==='complete'&&!r.calibrationOnly&&r.mirrorFrames>0&&targetMet(row,stage);
  if(leaving)return row;
  if(stage.kind==='heat')recordHeat(row);else rows.push(row);
  if(r.status==='error'){graphicsFault=true;stopRequested=true;}
  persist();return row;
}
function performanceFailure(row){return row.status==='cut'||(row.status==='complete'&&row.targetMet&&!stable(row,row));}
async function sweep(kind,values,tail){
  let low=null,high=null;
  for(let i=0;i<values.length&&!stopRequested;i++){
    const n=values[i],stage=searchStage(kind,n),r=await perform(stage,tail+(values.length-i-1)*23);
    if(stable(r,r))low=n;
    else if(performanceFailure(r)){high=n;break;}
    else if(!['complete','unreachable','unsupported'].includes(r.status)){break;} // target outside is not a device limit: continue with the next target
  }
  if(kind!=='resolution'&&low!==null&&high!==null&&!stopRequested){
    const axis=kind==='tri'?'tris':'calls';
    const tried=new Set(rows.filter(r=>r.kind===kind).map(r=>(r.requested??r)[axis]));
    for(let i=0;i<2&&!stopRequested;i++){
      const middle=bracketMid(kind,low,high);
      // A missed target conveys no performance boundary. Keep the bracket
      // and use an untried quarter if the midpoint was already attempted.
      const mid=[middle,bracketMid(kind,low,middle),bracketMid(kind,middle,high)].find(n=>n>low&&n<high&&!tried.has(n));
      if(mid===undefined)break;tried.add(mid);
      const r=await perform(searchStage(kind,mid,true),tail+(1-i)*23);
      if(stable(r,r))low=mid;else if(performanceFailure(r))high=mid;else if(!['complete','unreachable','unsupported'].includes(r.status))break;
    }
  }
}
async function combined(dpr){
  if(dpr>devicePixelRatio)return;
  for(let i=0;i<MAP_TARGETS.length&&!stopRequested;i++){
    const later=MAP_DPRS.filter(x=>x>dpr&&x<=devicePixelRatio).length*MAP_TARGETS.length*33;
    const stage=mapStage(MAP_TARGETS[i].level,dpr),r=await perform(stage,(MAP_TARGETS.length-i-1)*33+later+(runKind==='map'?13:23));
    if(performanceFailure(r))break; // stop only this DPR at real performance failure
    if(!['complete','unreachable'].includes(r.status))break;
    // A base heavier than the target or an out-of-tolerance calibration is
    // not a measured limit. Higher tiers may still be reachable.
  }
}
function refreshHeatOptions(){
  const options=eligible()?mapPasses(rows).sort((a,b)=>(a.requested??a).dpr-(b.requested??b).dpr||(a.requested??a).level.localeCompare((b.requested??b).level)):[],selected=chooseMapPass(rows,selectedId);
  selectedId=selected?.id??null;
  const select=$('heat-condition');select.replaceChildren(...options.map(r=>{
    const o=document.createElement('option');o.value=r.id;o.textContent=r.label;o.selected=r.id===selectedId;return o;
  }));
  select.disabled=options.length===0;
  $('heat-result').disabled=options.length===0;
  $('heat-reason').textContent=options.length?'통과한 종합 조건만 선택 가능':!eligible()?'실기기에서 안정적인 종합 결과가 필요합니다.':'안정 기준을 통과한 종합 단계가 없어 발열 시험을 시작할 수 없습니다.';
  const history=$('heat-history');history.replaceChildren(...heatHistory.map(h=>{
    const x=document.createElement('span');x.textContent=(h.requested?.level?h.requested.level+' ×'+h.requested.dpr:h.label??'이전 발열')+' '+(heatPassed(h)?'통과':h.status==='running'?'진행 중':h.status==='complete'?'미통과':statusText(h));x.dataset.status=heatPassed(h)?'complete':'other';return x;
  }));
  history.hidden=heatHistory.length===0;
}
function display(heat=false){
  hub.hidden=false;run.hidden=true;intro.hidden=true;result.hidden=false;
  refreshHeatOptions();
  const rec=latestRecommendation=recommendations(rows,[],eligible(),chosenHeat(),selectedId);
  const heatText=rec.validated?compact(rec.validated.tris)+' / '+num(rec.validated.calls)+'회 ×'+fmt(rec.validated.dpr):rec.eligible&&rec.combined?'임시 '+compact(rec.triBudget)+' / '+num(rec.drawBudget)+'회':'미확정';
  const tierAt=dpr=>dpr>devicePixelRatio?'미지원':mapPasses(rows).find(r=>(r.requested??r).dpr===dpr)?.requested?.level??'없음';
  const cards=runKind==='map'?
    [['×1.5 최고 안정 단계',tierAt(1.5)],['×2 최고 안정 단계',tierAt(2)],['발열 통과 조건',num(heatHistory.filter(heatPassed).length)+'개'],['선택 조건 예산',heatText]]:
    [['삼각형 한계',(rec.ceiling?'800만 이상':compact(rec.triangle))+provisional('tri')],['그리기 한계',(rec.drawCeiling?'1,300회 이상':num(rec.draw)+'회')+provisional('draw')],['최고 해상도',rec.resolution?'×'+fmt(rec.resolution)+provisional('resolution'):'—'],['선택 조건 예산',heatText]];
  $('summary').replaceChildren(...cards.map(([label,value])=>{const box=document.createElement('div'),small=document.createElement('span'),b=document.createElement('b');small.textContent=label;b.textContent=value;box.append(small,b);return box;}));
  const body=$('result-table').tBodies[0];body.replaceChildren();
  const selectedHeat=heat?(chosenHeat()??(!selectedId?heatRow:null)):null;
  const shown=selectedHeat?.minutes?.length?selectedHeat.minutes.map(x=>({...x,label:x.minute+'분',status:'complete',resolution:selectedHeat.resolution})):rows;
  for(const r of shown){
    const tr=document.createElement('tr'),cells=[r.label,statusText(r),compact(r.tris),num(r.calls),fmt(r.fps),fmt(r.low1),Number.isFinite(r.over20)?fmt(r.over20)+' / '+fmt(r.over34)+'%':'—',fmt(r.computeMs)+' / '+fmt(r.computeTop1Ms),r.resolution?.join('×')??'—'];
    for(let i=0;i<cells.length;i++){const td=document.createElement('td');td.textContent=cells[i];if(i===1)td.dataset.status=r.status;tr.append(td);}body.append(tr);
  }
  const first=rows.find(r=>r.id==='base-first'),last=rows.find(r=>r.id==='base-last');
  const interruptedRows=rows.filter(interruption);
  const slow=first&&first.fps>=27&&first.fps<=34?' 기본 30FPS 근처: 저전력 모드를 확인하세요.':'';
  const mix=rec.combined?.mixture??rows.findLast(x=>x.mixture)?.mixture;
  const mixture=mix?.objects?' 고유 '+fmt(100*mix.unique/mix.objects)+'% / 반복 '+fmt(100*mix.repeated/mix.objects)+'%.':'';
  const compare=Number.isFinite(first?.fps)&&Number.isFinite(last?.fps)?' 기본 '+fmt(first.fps)+' → '+fmt(last.fps)+'FPS.':'';
  $('result-note').textContent=(selectedHeat?(selectedHeat.label+' · '+(selectedHeat.reason||('발열 '+(heatPassed(selectedHeat)?'통과':'미통과')+' · 마지막 3분 기준.'))):'평균 ≥58FPS, >20ms ≤5%.')+compare+slow+mixture+(interrupted?' 이전 실행 중 종료: '+interrupted.label+' (원인 미확정).':'')+(interruptedRows.length?' 중단 기록: '+interruptedRows.map(x=>x.label+' '+(x.reason??statusText(x))).join(' / ')+'.':'')+(graphicsFault&&heatRow?.status==='error'?' 발열 오류: '+heatRow.reason:'')+(storageFailed?' 시험 저장 불가.':'')+(!rec.eligible?' 실기기 확인 전 예산 미추천.':'');
  $('resume').hidden=!resumable();$('previous').hidden=!(rows.length||heatHistory.length||resumable());
}
function showIntro(){hub.hidden=false;run.hidden=true;result.hidden=true;intro.hidden=false;$('previous').hidden=!(rows.length||heatHistory.length||resumable());}
async function begin(type='full',resume=false){
  const thermal=type==='heat',chosen=thermal?chooseMapPass(rows,selectedId):null;
  if(running||thermal&&(!chosen||!eligible())||resume&&!resumable())return;
  if(!orientationOK()){$('intro-status').textContent='먼저 기기를 가로로 돌려 주세요.';if(!result.hidden)$('result-note').textContent='먼저 기기를 가로로 돌려 주세요.';return;}
  const from=resume?nextGroup:0;
  mode=thermal?'heat':'standard';running=true;stopRequested=false;needsFocus=false;
  if(!thermal&&!resume){runKind=type==='map'?'map':'full';rows=[];heatRow=null;selectedId=null;invalidations=0;lowPowerHint=false;interrupted=null;graphicsFault=false;nextGroup=0;}
  hub.hidden=true;run.hidden=false;keepAwake();
  try{
    if(thermal){
      const c=chosen.requested??chosen;
      const stage={...c,id:'heat-'+chosen.id,conditionId:chosen.id,kind:'heat',rest:0,label:'발열 '+c.level+' ×'+c.dpr};
      recordHeat({...stage,requested:{...stage},status:'running',minutes:[]});
      await perform(stage);
    }else{
      const schedule=groups();
      // Each fixed DPR is a separate recoverable group. On a crash, only
      // that DPR is skipped; completed stable tiers remain selectable.
      for(let i=from;i<schedule.length&&!stopRequested;i++){
        const kind=schedule[i];nextGroup=i;persist();
        if(kind==='base-first'){
          const mapTime=MAP_DPRS.filter(d=>d<=devicePixelRatio).length*MAP_TARGETS.length*33;
          const first=await perform({id:kind,kind:'base',label:'기본 (처음)',short:runKind==='map'},mapTime+(runKind==='map'?13:391));
          if(first.fps>=27&&first.fps<=34)lowPowerHint=true;
          if(first.status==='cut'){i=schedule.length-2;nextGroup=i+1;persist();}
        }else if(kind==='tri')await sweep(kind,TRI_TARGETS,230);
        else if(kind==='draw')await sweep(kind,DRAW_TARGETS,138);
        else if(kind==='resolution')await sweep(kind,DPR_TARGETS.filter(n=>n<=devicePixelRatio),69);
        else if(kind.startsWith('combined-'))await combined(Number(kind.split('-')[1]));
        else await perform({id:kind,kind:'base',label:'기본 (끝)',short:runKind==='map'});
        if(!leaving){nextGroup=i+1;persist();}
      }
    }
  }finally{closeFrame({status:'stopped'});running=false;releaseWake();if(!leaving){persist();display(thermal);}}
}
function summaryText(){
  const r=latestRecommendation??recommendations(rows,[],eligible(),chosenHeat(),selectedId);
  const detail=x=>x.label+' '+statusText(x)+' | '+compact(x.tris)+' / '+num(x.calls)+' / '+fmt(x.fps)+'·'+fmt(x.low1)+' / '+fmt(x.over20)+'·'+fmt(x.over34)+'% / '+fmt(x.computeMs)+'·'+fmt(x.computeTop1Ms)+'ms';
  const lines=[
    'Augment GP GPU TEST · '+VERSION+' · '+(runKind==='map'?'맵 기준':'전체 한계'),
    '기기 '+navigator.platform+' / DPR '+devicePixelRatio+' / '+innerWidth+'×'+innerHeight,
    '단독 한계 삼각형 '+compact(r.triangle)+(r.ceiling?' 이상':'')+provisional('tri')+' / 그리기 '+num(r.draw)+(r.drawCeiling?' 이상':'')+provisional('draw')+' / ×'+fmt(r.resolution)+provisional('resolution'),
    '선택 예산 '+(r.combined?r.combined.label+' · '+(r.validated?'10분 통과':'임시'):'미확정'),
    '단계: 실제 삼각형 / 호출 / 평균·1% FPS / >20ms·>34ms / 계산 평균·상위1% ms'
  ];
  // Reserve every fixed-tier and thermal outcome first. Legacy ratio rows
  // are compacted onto one line, never displacing the new fixed-tier data.
  for(const x of rows.filter(isMapStage))lines.push(detail(x));
  const legacy=rows.filter(x=>x.kind==='combined'&&!isMapStage(x));if(legacy.length)lines.push('이전 비율 종합: '+legacy.map(x=>x.label+' '+statusText(x)).join(' / '));
  for(const h of heatHistory)lines.push('발열 '+(h.requested?.level?h.requested.level+' ×'+h.requested.dpr:h.label)+' '+(heatPassed(h)?'통과':h.status==='complete'?'미통과':statusText(h))+' · '+compact(h.tris)+' / '+num(h.calls)+' · 마지막 3분 '+(h.minutes??[]).slice(-3).map(m=>fmt(m.fps)+'FPS/'+fmt(m.over20)+'%').join(', '));
  const halted=rows.filter(interruption);if(halted.length)lines.push('중단 단계: '+halted.map(x=>x.label+' ('+statusText(x)+')').join(', '));
  const other=rows.filter(x=>x.kind==='base').concat(rows.filter(x=>!['base','combined'].includes(x.kind)));
  const room=Math.max(0,30-lines.length);
  if(other.length>room&&room>0)lines.push(...other.slice(0,room-1).map(detail),'… 단독 상세는 원자료 참조');
  else lines.push(...other.slice(0,room).map(detail));
  return lines.join('\n');
}
async function copy(data,button){
  try{await navigator.clipboard.writeText(data);button.textContent='복사 완료';}
  catch{const t=$('copy-fallback');t.hidden=false;t.value=data;t.focus();t.select();try{if(document.execCommand('copy')){button.textContent='복사 완료';t.hidden=true;}}catch{}}
}
$('map-start').addEventListener('click',()=>begin('map'));$('start').addEventListener('click',()=>begin('full'));
$('again').addEventListener('click',showIntro);$('previous').addEventListener('click',()=>display(mode==='heat'));$('heat-result').addEventListener('click',()=>begin('heat'));$('resume').addEventListener('click',()=>begin(runKind,true));
$('heat-condition').addEventListener('change',e=>{selectedId=e.target.value;persist();display(mode==='heat');});
$('stop').addEventListener('click',()=>{stopRequested=true;closeFrame({status:'stopped',reason:'사용자 중지'});});
$('copy').addEventListener('click',()=>copy(summaryText(),$('copy')));
$('raw').addEventListener('click',()=>copy(JSON.stringify({appVersion:VERSION,plan:PLAN,device:{ua:navigator.userAgent,platform:navigator.platform,touch:navigator.maxTouchPoints,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight]},runKind,mode,invalidations,rows,heat:heatRow,heatHistory,selectedId,recommendation:latestRecommendation,rawFrameNote:'프레임별 간격/계산 원자료는 현재 주행과 마지막 발열만 보존; 이전 발열 조건은 분별 통계, 재열림 후는 단계별 통계만 보존'},null,2),$('raw')));
restore();
