import {PLAN} from './plan.js';
import {VERSION} from '../version.js';
import {stages,recommendations,stable} from './metrics.js';
const $=id=>document.getElementById(id),hub=$('hub'),run=$('run'),host=$('stage-host'),intro=$('intro'),result=$('results');
const targets=stages(PLAN.drawTris);
let rows=[],heatRow=null,running=false,stopRequested=false,active=null,remaining=0,mode='standard',interrupt=false,invalidations=0,needsFocus=false,lowPowerHint=false;
let latestRecommendation=null;
$('venue').textContent=PLAN.name+' · PC 표본에서 선택한 '+Math.round(PLAN.s)+'m 구간 · 기본 DPR 상한 1.5';
const mobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const orientationOK=()=>innerWidth>innerHeight&&!document.hidden;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const fmt=n=>Number.isFinite(n)?n.toFixed(1):'—',num=n=>Number.isFinite(n)?Math.round(n).toLocaleString('ko-KR'):'—';
function estimate(stage,rem){remaining=rem;$('remaining').textContent='남은 약 '+Math.ceil(rem)+'초';$('stage-label').textContent=stage;}
function closeFrame(reason){
  if(!active)return;
  const a=active;active=null;clearTimeout(a.watch);
  try{a.frame.contentWindow.__gpuBenchFrame?.dispose();}catch{}
  a.frame.remove();a.resolve(reason);
}
function invalidate(reason){
  if(!running||stopRequested)return;interrupt=true;invalidations++;
  if(active)closeFrame({status:'invalid',reason});
}
for(const event of ['resize','orientationchange'])window.addEventListener(event,()=>invalidate(event));
window.addEventListener('blur',()=>{if(running){needsFocus=true;invalidate('창 포커스 잃음');}});
window.addEventListener('focus',()=>{needsFocus=false;});
document.addEventListener('visibilitychange',()=>{if(document.hidden)invalidate('탭 숨김');});
window.addEventListener('pagehide',()=>{stopRequested=true;closeFrame({status:'stopped'});});
window.addEventListener('message',event=>{
  const a=active,d=event.data;
  if(!a||event.origin!==location.origin||event.source!==a.frame.contentWindow||!d?.gpuTest||d.id!==a.stage.id)return;
  if(d.type==='progress'){estimate(a.stage.label,d.remaining+a.tail);$('run-status').textContent=d.phase+(lowPowerHint?' · 저전력 모드 확인':'');}
  if(d.type==='ready'){a.meta=d.meta;}
  if(d.type==='measuring'){a.started=true;}
  if(d.type==='minute')$('run-status').textContent=d.minutes.length+'분 기록 완료';
  if(d.type==='done')closeFrame(d.row);
  if(d.type==='error')closeFrame({status:'error',reason:d.reason,...a.meta});
});
async function foreground(){
  while(!stopRequested&&(!orientationOK()||(needsFocus&&!document.hasFocus()))){$('interrupt').hidden=false;await delay(250);}
  $('interrupt').hidden=true;interrupt=false;
}
async function stageOnce(stage,tail){
  await foreground();if(stopRequested)return {status:'stopped'};
  estimate(stage.label,(stage.kind==='heat'?603:23)+tail);$('run-status').textContent='실제 경기 장면 준비 중';
  const frame=document.createElement('iframe');frame.title='AG07 실제 경기 시험';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');
  const url=new URL('./gpu-test-frame.html',location.href);
  url.search=new URLSearchParams({view:'3d',race:'1',track:PLAN.course,cam:'tcam',rear:'1',sound:'0',launchSeed:'59',seasonSeed:'9',tick:String(PLAN.tick),stage:stage.id,kind:stage.kind,...(stage.tris?{tris:String(stage.tris)}:{}),...(stage.calls?{calls:String(stage.calls)}:{})});
  return new Promise(resolve=>{
    active={frame,resolve,stage,tail,started:false};
    active.watch=setTimeout(()=>{if(active?.frame===frame)closeFrame({status:'error',reason:'장면 준비 응답 없음'});},180000+(stage.kind==='heat'?600000:20000));
    frame.src=url.href;host.replaceChildren(frame);
  });
}
function statusText(r){return r.status==='complete'?(r.targetMet===false?'목표 밖':'완료'):({cut:'중단',unreachable:'목표 불가',skipped:'중단(생략)',stopped:'중지',invalid:'무효',error:'오류'})[r.status]??r.status;}
function display(heat=false){
  hub.hidden=false;run.hidden=true;intro.hidden=true;result.hidden=false;
  const body=$('result-table').tBodies[0];body.replaceChildren();
  const shown=heat?(heatRow?.minutes??[]).map(x=>({...x,label:x.minute+'분',status:'complete'})):rows;
  for(const r of shown){
    const tr=document.createElement('tr'),cells=[r.label,statusText(r),num(r.tris),num(r.calls),fmt(r.fps),fmt(r.low1),Number.isFinite(r.over20)?fmt(r.over20)+'%':'—',Number.isFinite(r.over34)?fmt(r.over34)+'%':'—',r.resolution?.join('×')??'—'];
    for(let i=0;i<cells.length;i++){const td=document.createElement('td');td.textContent=cells[i];if(i===1)td.dataset.status=r.status;tr.append(td);}body.append(tr);
  }
  const first=rows.find(r=>r.id==='base-first'),last=rows.find(r=>r.id==='base-last');
  const eligible=mobile&&rows.some(r=>r.gpu&&!r.software)&&!rows.some(r=>r.software);
  latestRecommendation=recommendations(rows,targets,eligible);
  const r=latestRecommendation,stableLabel=r.triangle===null?'없음':r.ceiling?'150만 이상':num(r.triangle);
  $('summary').textContent=heat?'10분 발열 시험 · '+statusText(heatRow??{})+' · 삼각형 '+num(heatRow?.tris)+' / 평균 '+fmt(heatRow?.fps)+'FPS':'안정 최대 '+stableLabel+' 삼각형 / '+(num(r.draw))+'회 · '+(eligible?'추천 '+num(r.triBudget)+' / '+num(r.drawBudget)+'회':'실기기 확인 전 예산 추천 안 함');
  const slow=first&&Number.isFinite(first.fps)&&first.fps>=27&&first.fps<=34?'기본이 30FPS 근처: 저전력 모드를 확인하세요. ':'';
  const compare=Number.isFinite(first?.fps)&&Number.isFinite(last?.fps)?'기본 '+fmt(first.fps)+' → '+fmt(last.fps)+'FPS. ':'';
  $('result-note').textContent=heat?(heatRow?.reason||'1분마다 실제 RAF 기록. '+compare):(rows.find(x=>x.status==='error')?.reason??'')+' '+slow+compare+'안정: 평균 ≥58FPS, >20ms ≤5%. 전체 미러 갱신 프레임 기준.';
  const heatPossible=eligible&&r.triBudget!==null&&!(Number.isFinite(first?.tris)&&r.triBudget<first.tris*.95);
  if(eligible&&r.triBudget!==null&&!heatPossible)$('result-note').textContent+=' 70% 예산이 기본 그래픽보다 낮아 발열 시험은 불가.';
  $('heat-result').disabled=!heatPossible;$('heat').disabled=$('heat-result').disabled;
}
async function begin(thermal=false){
  if(running)return;if(thermal&&!latestRecommendation?.triBudget)return;
  if(!orientationOK()){$('intro-status').textContent='먼저 기기를 가로로 돌려 주세요.';return;}
  mode=thermal?'heat':'standard';running=true;stopRequested=false;interrupt=false;invalidations=0;
  if(!thermal){rows=[];heatRow=null;lowPowerHint=false;}hub.hidden=true;run.hidden=false;needsFocus=false;
  const todo=thermal?[{id:'heat',kind:'heat',label:'10분 발열 시험',tris:latestRecommendation.triBudget}]:targets;
  const cut=new Set();
  try{
    for(let i=0;i<todo.length;i++){
      const stage=todo[i],tail=todo.slice(i+1).filter(x=>!cut.has(x.kind)).length*23;
      if(stopRequested)break;
      if(!thermal&&cut.has(stage.kind)){rows.push({...stage,status:'skipped',targetMet:false,reason:'이전 단계 5초 평균 30 FPS 미만'});continue;}
      let r,tries=0;
      do{
        r=await stageOnce(stage,tail);
        if(r.status==='invalid'&&!stopRequested){
          $('run-status').textContent='무효: '+r.reason+' · 다시 측정';tries++;
          // Documented safety stop for repeated enormous foreground stalls;
          // ordinary rotation/tab interruption retries automatically.
          if(r.reason?.includes('프레임 공백')&&tries>=3){r={...r,status:'cut',reason:'반복 프레임 정체'};break;}
          await foreground();
        }
      }while(r.status==='invalid'&&!stopRequested);
      const row={...stage,...r,invalidRetries:tries};
      if(thermal)heatRow=row;else rows.push(row);
      if(r.status==='cut'&&!thermal){if(stage.id==='base-first'){cut.add('tri');cut.add('draw');}else if(stage.kind!=='base')cut.add(stage.kind);}
      if(r.status==='error'&&stage.id==='base-first')break;
      if(!thermal&&stage.id==='base-first'&&Number.isFinite(row.fps)&&row.fps>=27&&row.fps<=34){lowPowerHint=true;$('run-status').textContent='기본 FPS가 30 근처예요. 저전력 모드를 확인하세요.';}
    }
  }finally{closeFrame({status:'stopped'});running=false;display(thermal);}
}
$('start').addEventListener('click',()=>begin());$('again').addEventListener('click',()=>begin());$('heat').addEventListener('click',()=>begin(true));$('heat-result').addEventListener('click',()=>begin(true));
$('stop').addEventListener('click',()=>{stopRequested=true;closeFrame({status:'stopped',reason:'사용자 중지'});});
$('copy').addEventListener('click',async()=>{
  const data=JSON.stringify({appVersion:VERSION,plan:PLAN,device:{ua:navigator.userAgent,platform:navigator.platform,touch:navigator.maxTouchPoints,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight]},mode,invalidations,rows,heat:heatRow,recommendation:latestRecommendation},null,2);
  try{await navigator.clipboard.writeText(data);$('copy').textContent='복사 완료';}
  catch{const t=$('copy-fallback');t.hidden=false;t.value=data;t.focus();t.select();try{if(document.execCommand('copy')){$('copy').textContent='복사 완료';t.hidden=true;}}catch{}}
});
