import {PLAN} from './plan.js';
import {VERSION} from '../version.js';
import {TRI_TARGETS,DRAW_TARGETS,DPR_TARGETS,searchStage,bracketMid,recommendations,stable,targetMet,heatPassed} from './metrics.js';
const $=id=>document.getElementById(id),hub=$('hub'),run=$('run'),host=$('stage-host'),intro=$('intro'),result=$('results');
const STORAGE='augment-gp.gpu-test.v1',SCHEMA=2;
const GROUPS=['base-first','tri','draw','resolution','combined','base-last'];
const groupOf=stage=>GROUPS.indexOf(stage.kind==='base'?stage.id:stage.kind);
const resumable=()=>Number.isInteger(nextGroup)&&nextGroup>=0&&nextGroup<GROUPS.length;
const interruption=row=>['error','interrupted','stopped'].includes(row.status);
const provisional=kind=>rows.some(r=>r.kind===kind&&interruption(r))?' (임시)':'';
let rows=[],heatRow=null,running=false,stopRequested=false,active=null,mode='standard',invalidations=0,needsFocus=false,lowPowerHint=false,latestRecommendation=null,interrupted=null,graphicsFault=false,storageFailed=false,wakeLock=null,lockPending=false,leaving=false,nextGroup=null;
const mobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const orientationOK=()=>innerWidth>innerHeight&&!document.hidden,delay=ms=>new Promise(r=>setTimeout(r,ms));
const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—',num=n=>Number.isFinite(n)?Math.round(n).toLocaleString('ko-KR'):'—';
const compact=n=>Number.isFinite(n)?(n/10000).toFixed(1).replace(/\.0$/,'')+'만':'—';
const eligible=()=>mobile&&rows.some(r=>r.gpu&&!r.software)&&!rows.some(r=>r.software);
$('venue').textContent=PLAN.name+' · 동일 8대 경기 · 기존 실제 배경 8종 혼합';
const checkpointRow=row=>{if(!row)return row;const {rawFrames,...small}=row;return small;};
function persist(current=null){
  try{localStorage.setItem(STORAGE,JSON.stringify({schema:SCHEMA,appVersion:VERSION,rows:rows.map(checkpointRow),heatRow:checkpointRow(heatRow),current,mode,invalidations,graphicsFault,nextGroup,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio}));}
  catch{storageFailed=true;}
}
function restore(){
  try{
    const s=JSON.parse(localStorage.getItem(STORAGE)||'null');
    if(s?.schema!==SCHEMA||s.appVersion!==VERSION||!Array.isArray(s.rows)||s.rows.length>45||s.rows.some(r=>!r||typeof r.label!=='string'||typeof r.kind!=='string'))return;
    rows=s.rows;heatRow=s.heatRow??null;invalidations=s.invalidations||0;graphicsFault=!!s.graphicsFault;mode=s.mode==='heat'?'heat':'standard';
    nextGroup=Number.isInteger(s.nextGroup)&&s.nextGroup>=0&&s.nextGroup<=GROUPS.length?s.nextGroup:null;
    // Restore older schema-2 checkpoints written before continuation existed.
    if(nextGroup===null){const last=rows.at(-1);if(last&&interruption(last)&&groupOf(last)>=0)nextGroup=groupOf(last)+1;}
    if(s.current){interrupted=s.current;const row={...s.current,requested:{...s.current},status:'interrupted',reason:'이전 실행 중 페이지가 다시 열림 (메모리/OS 종료 가능; 원인 미확정)'};
      if(s.current.kind==='heat')heatRow={...heatRow,...row};else {rows.push(row);const at=groupOf(s.current);if(at>=0)nextGroup=at+1;}persist();}
    if(rows.length||heatRow||resumable())display(mode==='heat');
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
  if(d.type==='minute'){$('run-status').textContent=d.minutes.length+'분 기록 완료';heatRow={...a.stage,requested:{...a.stage},minutes:d.minutes,status:'running'};persist(a.stage);}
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
  persist(stage);estimate(stage.label,(stage.kind==='heat'?603:23)+tail);$('run-status').textContent='실제 경기 장면 준비 중';
  const frame=document.createElement('iframe');frame.title='AG07 실제 경기 시험';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  const url=new URL('./gpu-test-frame.html',location.href);
  url.search=new URLSearchParams({view:'3d',race:'1',track:PLAN.course,cam:'tcam',rear:'1',sound:'0',launchSeed:'59',seasonSeed:'9',tick:String(PLAN.tick),stage:stage.id,kind:stage.kind,...(stage.tris?{tris:String(stage.tris)}:{}),...(stage.calls?{calls:String(stage.calls)}:{}),...(stage.dpr?{scale:String(stage.dpr)}:{})});
  return new Promise(resolve=>{
    active={frame,resolve,stage,tail,started:false};
    active.watch=setTimeout(()=>{if(active?.frame===frame)closeFrame({status:'error',reason:'장면 준비 또는 측정 응답 없음'});},180000+(stage.kind==='heat'?600000:20000));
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
  if(stage.kind==='heat')heatRow=row;else rows.push(row);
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
async function combined(){
  const limits=recommendations(rows,[],true);
  if(!limits.triangle||!limits.draw||!limits.resolution)return;
  const scales=[...new Set([1.5,limits.resolution].filter(n=>n<=devicePixelRatio))];
  for(const dpr of scales){
    for(const ratio of [.7,.6,.5]){
      if(stopRequested)return;
      const stage={id:'combined-'+dpr+'-'+ratio,kind:'combined',label:'종합 ×'+dpr+' / '+Math.round(ratio*100)+'%',dpr,ratio,tris:Math.floor(limits.triangle*ratio),calls:Math.floor(limits.draw*ratio)};
      const r=await perform(stage,23);
      if(stable(r,r))break;
      if(!performanceFailure(r)&&!(r.status==='complete'&&!r.targetMet)&&r.status!=='unreachable')break;
    }
  }
}
function display(heat=false){
  hub.hidden=false;run.hidden=true;intro.hidden=true;result.hidden=false;
  const rec=latestRecommendation=recommendations(rows,[],eligible(),heatRow);
  $('summary').replaceChildren(...[
    ['삼각형 한계',(rec.ceiling?'800만 이상':compact(rec.triangle))+provisional('tri')],
    ['그리기 한계',(rec.drawCeiling?'1,300회 이상':num(rec.draw)+'회')+provisional('draw')],
    ['최고 해상도',rec.resolution?'×'+fmt(rec.resolution)+(rec.resolutionCeiling?' 이상':rec.resolution===Math.max(...DPR_TARGETS.filter(d=>d<=devicePixelRatio))?' (기기 최대)':'')+provisional('resolution'):'—'+provisional('resolution')],
    ['10분 통과 예산',rec.validated?compact(rec.validated.tris)+' / '+num(rec.validated.calls)+'회 ×'+fmt(rec.validated.dpr):rec.eligible&&rec.combined?'임시 '+compact(rec.triBudget)+' / '+num(rec.drawBudget)+'회':'미확정']
  ].map(([label,value])=>{const box=document.createElement('div'),small=document.createElement('span'),b=document.createElement('b');small.textContent=label;b.textContent=value;box.append(small,b);return box;}));
  const body=$('result-table').tBodies[0];body.replaceChildren();
  const shown=heat&&heatRow?.minutes?.length?heatRow.minutes.map(x=>({...x,label:x.minute+'분',status:'complete',resolution:heatRow.resolution})):rows;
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
  $('result-note').textContent=(heat?(heatRow?.reason||('발열 '+(heatPassed(heatRow??{})?'통과':'미통과')+' · 마지막 3분 기준.')):'평균 ≥58FPS, >20ms ≤5%.')+compare+slow+mixture+(interrupted?' 이전 실행 중 종료: '+interrupted.label+' (원인 미확정).':'')+(interruptedRows.length?' 중단 기록: '+interruptedRows.map(x=>x.label+' '+(x.reason??statusText(x))).join(' / ')+'.':'')+(graphicsFault&&heatRow?.status==='error'?' 발열 오류: '+heatRow.reason:'')+(storageFailed?' 시험 저장 불가.':'')+(!rec.eligible?' 실기기 확인 전 예산 미추천.':'');
  $('resume').hidden=!resumable();$('heat-result').disabled=!rec.eligible||!rec.combined;$('heat').disabled=$('heat-result').disabled;
}
async function begin(thermal=false,resume=false){
  if(running||thermal&&(!latestRecommendation?.combined||!latestRecommendation.eligible)||resume&&!resumable())return;
  if(!orientationOK()){$('intro-status').textContent='먼저 기기를 가로로 돌려 주세요.';return;}
  const from=resume?nextGroup:0;
  mode=thermal?'heat':'standard';running=true;stopRequested=false;needsFocus=false;
  if(!thermal&&!resume){rows=[];heatRow=null;invalidations=0;lowPowerHint=false;interrupted=null;graphicsFault=false;nextGroup=0;}
  if(resume)heatRow=null;
  hub.hidden=true;run.hidden=false;keepAwake();
  try{
    if(thermal){
      const c=latestRecommendation.combined.requested??latestRecommendation.combined;
      await perform({...c,id:'heat',kind:'heat',label:'10분 발열 시험'});
    }else{
      // A group not yet started remains next. stageOnce advances the cursor
      // when its first actual stage starts, so a crash within that kind never
      // repeats it, while a reload between kinds does not skip an unstarted one.
      for(let i=from;i<GROUPS.length&&!stopRequested;i++){
        const kind=GROUPS[i];
        nextGroup=i;persist();
        if(kind==='base-first'){
          const first=await perform({id:kind,kind:'base',label:'기본 (처음)'},391);
          if(first.fps>=27&&first.fps<=34)lowPowerHint=true;
          if(first.status==='cut'){i=GROUPS.length-2;nextGroup=i+1;persist();}
        }else if(kind==='tri')await sweep(kind,TRI_TARGETS,230);
        else if(kind==='draw')await sweep(kind,DRAW_TARGETS,138);
        else if(kind==='resolution')await sweep(kind,DPR_TARGETS.filter(n=>n<=devicePixelRatio),69);
        else if(kind==='combined')await combined();
        else await perform({id:kind,kind:'base',label:'기본 (끝)'});
        if(!leaving){nextGroup=i+1;persist();}
      }
    }
  }finally{closeFrame({status:'stopped'});running=false;releaseWake();if(!leaving){persist();display(thermal);}}
}
function summaryText(){
  const r=latestRecommendation??recommendations(rows,[],eligible(),heatRow),lines=[
    'Augment GP GPU TEST 2 · '+VERSION,'기기 '+navigator.platform+' / DPR '+devicePixelRatio+' / '+innerWidth+'×'+innerHeight,
    '삼각형 '+(r.ceiling?'800만 이상':compact(r.triangle))+provisional('tri'),'그리기 '+(r.drawCeiling?'1300 이상':num(r.draw))+provisional('draw'),'최고 배율 '+fmt(r.resolution)+provisional('resolution'),
    '예산 '+(r.validated?'10분 통과 '+compact(r.validated.tris)+' / '+num(r.validated.calls)+' ×'+fmt(r.validated.dpr):r.eligible&&r.combined?'임시 '+compact(r.triBudget)+' / '+num(r.drawBudget):'미확정'),
    '단계: 실제 삼각형 / 호출 / 평균·1% FPS / >20ms·>34ms / 계산 평균·상위1% ms'
  ];
  for(const x of rows)lines.push(x.label+' '+statusText(x)+' | '+compact(x.tris)+' / '+num(x.calls)+' / '+fmt(x.fps)+'·'+fmt(x.low1)+' / '+fmt(x.over20)+'·'+fmt(x.over34)+'% / '+fmt(x.computeMs)+'·'+fmt(x.computeTop1Ms));
  const mix=(r.combined?.mixture??rows.findLast(x=>x.mixture)?.mixture);if(mix)lines.push('부하 형상: 고유 '+mix.unique+' / 반복 '+mix.repeated+' (마지막 제출 프레임), '+Object.keys(mix.mix??{}).length+'종');
  if(heatRow)lines.push('발열 '+(heatPassed(heatRow)?'통과':'미통과')+' · '+(heatRow.minutes??[]).map(x=>x.minute+'분 '+fmt(x.fps)+'/'+fmt(x.low1)).join(', '));
  const halted=rows.filter(interruption);if(halted.length)lines.push('중단 단계: '+halted.map(x=>x.label+' ('+statusText(x)+')').join(', '));
  if(interrupted)lines.push('페이지 재열림: '+interrupted.label+' (원인 미확정)');
  // When all refinements and retries exist, keep last important summary lines
  // and earliest 21 stage rows; detailed report contains every row.
  if(lines.length<=30)return lines.join('\n');
  const important=lines.filter(x=>/^(중단 단계:|페이지 재열림:|발열 |부하 형상:)/.test(x));
  return [...lines.filter(x=>!important.includes(x)).slice(0,29-important.length),'… 나머지 단계는 원자료 참조',...important].join('\n');
}
async function copy(data,button){
  try{await navigator.clipboard.writeText(data);button.textContent='복사 완료';}
  catch{const t=$('copy-fallback');t.hidden=false;t.value=data;t.focus();t.select();try{if(document.execCommand('copy')){button.textContent='복사 완료';t.hidden=true;}}catch{}}
}
$('start').addEventListener('click',()=>begin());$('again').addEventListener('click',()=>begin());$('heat').addEventListener('click',()=>begin(true));$('heat-result').addEventListener('click',()=>begin(true));$('resume').addEventListener('click',()=>begin(false,true));
$('stop').addEventListener('click',()=>{stopRequested=true;closeFrame({status:'stopped',reason:'사용자 중지'});});
$('copy').addEventListener('click',()=>copy(summaryText(),$('copy')));
$('raw').addEventListener('click',()=>copy(JSON.stringify({appVersion:VERSION,plan:PLAN,device:{ua:navigator.userAgent,platform:navigator.platform,touch:navigator.maxTouchPoints,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight]},mode,invalidations,rows,heat:heatRow,recommendation:latestRecommendation,rawFrameNote:'프레임별 간격/계산 원자료는 현재 실행에서만 보존; 재열림 후는 단계별 통계만 보존'},null,2),$('raw')));
restore();
