// All counts are submitted renderer statistics; full mirror refresh frames
// distinguished from cached mirror blits. No rounding before classification.
export const TRI_TARGETS=[1000000,2000000,3000000,4500000,6000000,8000000];
export const DRAW_TARGETS=[400,600,900,1300];
export const DPR_TARGETS=[1.5,2,2.5,3];
export const DRAW_TRIS=1000000;
export const WARM_SECONDS=3, SAMPLE_SECONDS=20, HEAT_SECONDS=600, REST_SECONDS=10;
export const MAP_TARGETS=Object.freeze([
  {level:'A',tris:800000,calls:300},{level:'B',tris:1000000,calls:350},
  {level:'C',tris:1500000,calls:400},{level:'D',tris:2000000,calls:500},
  {level:'E',tris:3000000,calls:600}
].map(Object.freeze));
export const MAP_DPRS=[1.5,2];
export function mapStage(level,dpr){
  const target=MAP_TARGETS.find(t=>t.level===level);
  if(!target||!MAP_DPRS.includes(dpr))throw Error('unknown map tier');
  return {...target,id:'combined-'+dpr+'-'+level,kind:'combined',dpr,rest:REST_SECONDS,label:'종합 '+level+' ×'+dpr+' ('+target.tris/10000+'만/'+target.calls+'회)'};
}
export function isMapStage(row){
  const t=row?.requested??row;
  if(!t||t.kind!=='combined'||!MAP_DPRS.includes(t.dpr)||!MAP_TARGETS.some(x=>x.level===t.level))return false;
  const expected=mapStage(t.level,t.dpr);
  return t.id===expected.id&&t.tris===expected.tris&&t.calls===expected.calls;
}
export function mapPasses(rows){
  return rows.filter(r=>isMapStage(r)&&r.targetMet!==false&&!r.calibrationOnly&&stable(r,r))
    .sort((a,b)=>MAP_TARGETS.findIndex(x=>x.level===(b.requested??b).level)-MAP_TARGETS.findIndex(x=>x.level===(a.requested??a).level)||(b.requested??b).dpr-(a.requested??a).dpr);
}
export function chooseMapPass(rows,choice){
  const passed=mapPasses(rows);
  return passed.find(r=>r.id===choice)??passed.find(r=>r.id==='combined-1.5-B')??passed[0]??null;
}
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const slowMean=a=>mean([...a].sort((a,b)=>b-a).slice(0,Math.max(1,Math.ceil(a.length*.01))));
export function summarize(samples,full,all,seconds,compute=[]){
  const avg=mean(samples),ms=slowMean(samples),over=n=>samples.length?samples.filter(v=>v>n).length/samples.length*100:null;
  return {seconds,frames:samples.length,fps:avg?1000/avg:null,low1:ms?1000/ms:null,over20:over(20),over34:over(34),
    computeMs:mean(compute),computeTop1Ms:slowMean(compute),tris:mean(full.map(x=>x.tris)),calls:mean(full.map(x=>x.calls)),allTris:mean(all.map(x=>x.tris)),allCalls:mean(all.map(x=>x.calls)),mirrorFrames:full.length};
}
export const within=(value,target)=>Number.isFinite(value)&&Number.isFinite(target)&&Math.abs(value-target)<=target*.05;
export function targetMet(row,target){
  target=target.requested??target;
  if(target.tris&&!within(row.tris,target.tris))return false;
  if(target.calls&&!within(row.calls,target.calls))return false;
  if(target.dpr&&(!within(row.actualDpr,target.dpr)||!row.resolution?.every(x=>x>0)))return false;
  return true;
}
export function stable(row,target=row){return row.status==='complete'&&Number.isFinite(row.fps)&&row.fps>=58&&Number.isFinite(row.over20)&&row.over20<=5&&row.mirrorFrames>0&&targetMet(row,target);}
export function rollingLow(timestamps,now){
  if(timestamps.length<2||now-timestamps[0]<5000)return false;
  let i=0;while(i+1<timestamps.length&&timestamps[i+1]<=now-5000)i++;
  return (timestamps.length-1-i)*1000/(now-timestamps[i])<30;
}
export function heatPassed(row){return !!row&&row.status==='complete'&&targetMet(row,row)&&row.minutes?.length===10&&row.minutes.slice(-3).every(m=>m.seconds>=59&&m.fps>=58&&m.over20<=5&&m.mirrorFrames>0&&within(m.tris,row.requested?.tris??row.tris)&&within(m.calls,row.requested?.calls??row.calls));}
const value=(r,kind)=>kind==='tri'?r.tris:kind==='draw'?r.calls:r.actualDpr;
export function searchStage(kind,n,refine=false){
  const label=kind==='tri'?'삼각형 '+(n/10000)+'만':kind==='draw'?'그리기 '+n+'회':'해상도 ×'+n;
  return {id:kind+'-'+n,kind,label:label+(refine?' (정밀)':''),...(kind==='tri'?{tris:n}:kind==='draw'?{tris:DRAW_TRIS,calls:n}:{tris:DRAW_TRIS,dpr:n})};
}
export function stages(dpr=3){return [{id:'base-first',kind:'base',label:'기본 (처음)'},...TRI_TARGETS.map(n=>searchStage('tri',n)),...DRAW_TARGETS.map(n=>searchStage('draw',n)),...DPR_TARGETS.filter(n=>n<=dpr).map(n=>searchStage('resolution',n)),{id:'base-last',kind:'base',label:'기본 (끝)'}];}
// Scheduler uses explicit requested targets, not measured averages, for bracket
// boundaries. A missed calibration is not evidence of a device limit.
export function bracketMid(kind,low,high){const unit=kind==='tri'?10000:10;return Math.floor((low+high)/2/unit)*unit;}
export function limit(rows,kind){
  const valid=rows.filter(r=>r.kind===kind&&stable(r,r));
  const key=kind==='tri'?'tris':kind==='draw'?'calls':'dpr';
  const best=valid.sort((a,b)=>(b.requested??b)[key]-(a.requested??a)[key])[0];
  const max=kind==='tri'?TRI_TARGETS.at(-1):kind==='draw'?DRAW_TARGETS.at(-1):DPR_TARGETS.at(-1);
  return {best:best??null,measured:best?value(best,kind):null,ceiling:!!best&&(best.requested??best)[key]===max};
}
export function recommendations(rows,_targets,eligible,heat=null,choice=null){
  const triangle=limit(rows,'tri'),draw=limit(rows,'draw'),resolution=limit(rows,'resolution');
  const combined=chooseMapPass(rows,choice);
  const passed=!!heat&&!!combined&&heat.conditionId===combined.id&&heatPassed(heat)&&JSON.stringify(heat.resolution)===JSON.stringify(combined.resolution);
  return {eligible,triangle:triangle.measured,draw:draw.measured,resolution:resolution.measured,ceiling:triangle.ceiling,drawCeiling:draw.ceiling,resolutionCeiling:resolution.ceiling,
    triBudget:eligible&&combined?Math.floor(combined.tris):null,drawBudget:eligible&&combined?Math.floor(combined.calls):null,combined,passed,validated:eligible&&passed?{tris:heat.tris,calls:heat.calls,dpr:heat.actualDpr}:null};
}
