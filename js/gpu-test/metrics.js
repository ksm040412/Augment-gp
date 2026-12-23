// All numbers are actual RAF intervals and submitted renderer statistics.
// Full (rear-refresh) frames are distinguished from cached mirror blits.
export const TRI_TARGETS=[350000,500000,700000,1000000,1500000];
export const DRAW_TARGETS=[150,250,400];
export function stages(drawTris=700000){return [{id:'base-first',kind:'base',label:'기본 (처음)'},...TRI_TARGETS.map(tris=>({id:'tri-'+tris,kind:'tri',label:'삼각형 '+tris/10000+'만',tris})),...DRAW_TARGETS.map(calls=>({id:'draw-'+calls,kind:'draw',label:'그리기 '+calls+'회',calls,tris:drawTris})),{id:'base-last',kind:'base',label:'기본 (끝)'}];}
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const round=v=>v===null?null:Math.round(v*10)/10;
export function summarize(samples,full,all,seconds){
  const sorted=[...samples].sort((a,b)=>b-a),slow=sorted.slice(0,Math.max(1,Math.ceil(sorted.length*.01)));
  const avg=mean(samples),ms=mean(slow),over=n=>samples.length?samples.filter(v=>v>n).length/samples.length*100:null;
  return {seconds:round(seconds),frames:samples.length,fps:avg?1000/avg:null,low1:ms?1000/ms:null,over20:over(20),over34:over(34),
    tris:mean(full.map(x=>x.tris)),calls:mean(full.map(x=>x.calls)),allTris:mean(all.map(x=>x.tris)),allCalls:mean(all.map(x=>x.calls)),mirrorFrames:full.length};
}
export const within=(value,target)=>Number.isFinite(value)&&Number.isFinite(target)&&Math.abs(value-target)<=target*.05;
export function targetMet(row,target){
  if(target.kind==='tri')return within(row.tris,target.tris);
  if(target.kind==='draw')return within(row.calls,target.calls)&&within(row.tris,target.tris);
  if(target.kind==='heat')return within(row.tris,target.tris);
  return true;
}
export function stable(row,target){return row.status==='complete'&&row.fps>=58&&row.over20<=5&&row.mirrorFrames>0&&targetMet(row,target);}
export function rollingLow(timestamps,now){
  if(timestamps.length<2||now-timestamps[0]<5000)return false;
  let i=0;while(i+1<timestamps.length&&timestamps[i+1]<=now-5000)i++;
  return (timestamps.length-1-i)*1000/(now-timestamps[i])<30;
}
export function recommendations(rows,targets,eligible){
  const triangle=targets.filter(t=>t.kind==='tri').filter(t=>stable(rows.find(r=>r.id===t.id)??{},t)).at(-1);
  const draw=targets.filter(t=>t.kind==='draw').filter(t=>stable(rows.find(r=>r.id===t.id)??{},t)).at(-1);
  const tr=triangle&&rows.find(x=>x.id===triangle.id),dr=draw&&rows.find(x=>x.id===draw.id);
  return {eligible,triangle:tr?.tris??null,draw:dr?.calls??null,
    triBudget:eligible&&tr?Math.floor(tr.tris*.7):null,drawBudget:eligible&&dr?Math.floor(dr.calls*.7):null,ceiling:triangle?.tris===1500000,drawCeiling:draw?.calls===400};
}
