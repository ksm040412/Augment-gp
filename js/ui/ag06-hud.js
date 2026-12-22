// AG06 optional experiment. This is a projection of authoritative race data;
// no game callbacks, input listeners, timing sources, or renderer are installed.
const FLAG_STATES=new Set(['standby','reverse','wrongWay','spin','recover','finished','paused']);
const stateLabels=Object.freeze({standby:'출발 대기',reverse:'후진',wrongWay:'역주행',spin:'스핀',recover:'복구 완료',finished:'완주',paused:'일시정지'});
const TRACK_LABELS=new Map([['하버 링','HARBOR RING'],['Harbor Ring','HARBOR RING']]);
const num=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const txt=(node,v)=>{if(node.textContent!==v)node.textContent=v;};
const shown=(node,v)=>{if(node.hidden===v)node.hidden=!v;};
const attr=(node,k,value)=>{
  if(value==null){if(node.hasAttribute(k))node.removeAttribute(k);}
  else if(node.getAttribute(k)!==String(value))node.setAttribute(k,String(value));
};
const el=(name,cn,content)=>{
  const n=document.createElement(name);
  if(cn)n.className=cn;
  if(content!=null)n.textContent=content;
  return n;
};
const append=(n,...kids)=>{n.append(...kids);return n;};
const pad2=n=>String(n).padStart(2,'0');

export function formatAG06Time(value){
  const t=num(value);
  if(t==null||t<0)return '–:––.–––';
  const ms=Math.round(t*1000);
  return pad2(Math.floor(ms/60000))+':'+pad2(Math.floor(ms/1000)%60)+'.'+String(ms%1000).padStart(3,'0');
}
export function formatAG06Gap(rank,seconds){
  if(rank===1)return 'LEADER';
  return num(seconds)==null||seconds<0?'—':'+'+seconds.toFixed(1)+'s';
}
function changeEffect(node,flash,fall){
  const next=(node.dataset.pulse?.endsWith('a')?'b':'a');
  node.dataset.pulse=(fall?'down-':'up-')+next;
  node.dataset.flash=flash;
}
function renameButton(n,description){
  if(n&&!n.hasAttribute('aria-label'))n.setAttribute('aria-label',description);
}
export function createAG06Hud({root,dash,minimapNode,rearSlot,pauseBtn,recoverBtn,viewBtn,autoBtn,rearToggle,camBtn,infoToggle,lightsBox,trackName}){
  const left=minimapNode?.parentElement;
  if(!root||!left||rearSlot?.parentElement!==left)throw new TypeError('AG06 HUD needs the existing minimap/rear stack');
  const addedAria=[];
  const ownLabel=(n,value)=>{if(n&&!n.hasAttribute('aria-label')){renameButton(n,value);addedAria.push(n);}};
  ownLabel(pauseBtn,'일시정지 또는 재개');ownLabel(recoverBtn,'차량 복구');
  ownLabel(viewBtn,'카메라 시점 전환');
  const priorRearText=rearSlot.firstElementChild?.textContent;
  if(rearSlot.firstElementChild?.tagName==='SPAN')txt(rearSlot.firstElementChild,'REAR VIEW');
  const rankMain=el('b','ag06-rank-value','P–');
  const rankField=el('span','ag06-rank-field','/ –');
  const course=el('span','ag06-course',TRACK_LABELS.get(trackName)??trackName??'');
  const gapMain=el('b','ag06-gap-value','—');
  const gapLabel=el('span','ag06-kicker','GAP');
  const trend=el('span','ag06-rank-trend');
  const rank=append(el('div','ag06-rank ag06-panel'),
    append(el('div','ag06-rank-meta'),append(el('div','ag06-rank-line'),rankMain,rankField,trend),course),
    append(el('div','ag06-gap'),gapLabel,gapMain));
  const lapNum=el('b','ag06-lap-value','–');
  const lapMax=el('span','ag06-lap-field','/ –');
  const time=el('b','ag06-current','–:––.–––');
  const best=el('span','ag06-best-value','–:––.–––');
  const timeType=el('span','ag06-record-type','CURRENT');
  const timing=append(el('div','ag06-timing ag06-panel'),
    append(el('div','ag06-lapline'),el('span','ag06-laplabel','LAP'),lapNum,lapMax),
    append(el('div','ag06-timing-data'),timeType,time),
    append(el('div','ag06-best'),el('span','ag06-kicker','BEST'),best));
  const ownedNode=el('div','ag06-owned-dock');
  const speedPanel=el('div','ag06-speed-shell');
  const speedValue=el('b','ag06-speed-value','0');
  const speedBand=append(el('div','ag06-speed-band'),el('i','ag06-speed-fill'));
  const driving=el('span','ag06-driving-state');
  const auto=el('span','ag06-auto','AUTO');
  const condition=append(el('div','ag06-driving-badges'),driving,auto);
  const speed=append(el('div','ag06-speed ag06-panel'),speedBand,
    append(el('div','ag06-speed-read'),speedValue,el('span','ag06-unit','km/h')),condition);
  speedPanel.append(ownedNode,speed);
  const brand=el('span','ag06-corner-brand','A3');
  const node=append(el('div','ag06-live'),timing,speedPanel,brand);
  // Readable on demand during keyboard/AT navigation, never a live timer
  // announcement. Only visual ornaments are omitted from accessibility.
  for(const [group,label] of [[rank,'경기 순위와 격차'],[timing,'랩과 경기 시간'],[speed,'차량 속도']]){
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    group.setAttribute('aria-live','off');
  }
  for(const ornament of [trend,speedBand,brand])ornament.setAttribute('aria-hidden','true');
  driving.hidden=auto.hidden=condition.hidden=true;
  left.prepend(rank);
  root.append(node);
  root.classList.add('ag06');
  if(dash)dash.dataset.ag06Legacy='';
  let lastRank=null,lastBest=null,lastSegments=null,lastRecoveries=null,recoverUntil=-1;
  let lastCourse=trackName;
  function update(s={}){
    const v=s.view==='cockpit'?'cockpit':s.view==='tcam'?'tcam':null;
    attr(root,'data-ag06-view',v);
    const active=s.visible!==false&&(s.view==null||!!v);
    shown(node,active);shown(rank,active);
    if(!active)return;
    const p=Number.isInteger(s.rank)&&s.rank>=1?s.rank:null;
    const n=Number.isInteger(s.total)&&s.total>=1?s.total:null;
    if(p!=null&&lastRank!=null&&p!==lastRank&&!s.finished)changeEffect(rank,'rank',p>lastRank);
    lastRank=p;
    attr(root,'data-free',s.free?'':null);
    txt(rankMain,s.free?'FREE':p!=null?'P'+p:'P–');
    shown(rankField,!s.free);shown(lapMax,!s.free);
    if(s.free)attr(rank,'aria-label','자유주행과 직전 랩');
    txt(rankField,'/ '+(n??'–'));
    const classified=s.finished&&(num(s.finishGap)!=null||s.gapKind==='finish');
    const liveDistance=s.ahead&&!s.grid&&!s.finished;
    const metres=liveDistance&&s.ahead.kind==='distance'?num(s.ahead.metres):null;
    if(s.free){
      txt(gapLabel,'직전 랩');txt(gapMain,formatAG06Time(s.last));attr(gapLabel,'title',null);
    }else if(liveDistance){
      txt(gapLabel,'앞차 거리');
      txt(gapMain,s.ahead.kind==='leader'?'선두':metres==null?'—':metres<1?'<1m':Math.round(metres)+'m');
      attr(gapLabel,'title','바로 앞 순위 차량까지의 코스 진행 거리');
    }else{
      txt(gapLabel,s.grid?'GRID':classified&&p!==1?'FINISH':'GAP');
      txt(gapMain,s.grid?'—':formatAG06Gap(p,classified?(s.finishGap??s.gap):s.finished?null:s.gap));
      attr(gapLabel,'title',null);
    }
    attr(gapMain,'data-leader',p===1&&!s.grid?'':null);
    const tr=s.trackName??lastCourse;
    if(typeof tr==='string'&&tr!==lastCourse){txt(course,TRACK_LABELS.get(tr)??tr);lastCourse=tr;}
    const laps=Number.isInteger(s.maxLaps)&&s.maxLaps>0?s.maxLaps:null;
    const current=Number.isInteger(s.lap)&&s.lap>0?s.lap:null;
    txt(lapNum,String(current??'–'));txt(lapMax,'/ '+(laps??'–'));
    const bestSeconds=num(s.best);
    if(bestSeconds!=null&&lastBest!=null&&bestSeconds<lastBest&&!s.finished)changeEffect(timing,'best',false);
    lastBest=bestSeconds;
    txt(best,formatAG06Time(bestSeconds));
    txt(timeType,s.finished?'TOTAL':'CURRENT');
    txt(time,formatAG06Time(s.finished?s.finishTime:s.elapsed));
    const incoming=typeof s.speed==='string'&&s.speed.trim()!==''?Number(s.speed):s.speed;
    const kmh=Math.max(0,num(incoming)??0);
    txt(speedValue,String(Math.round(kmh)));
    // The gauge is labelled speed. Fixed 320 km/h scale is graphic only and
    // saturates; never reads or invents RPM, a gear, or driving behavior.
    const steps=Math.max(0,Math.min(16,Math.round(kmh/20)));
    if(steps!==lastSegments){speedBand.style.setProperty('--ag06-filled',(steps/16*100)+'%');lastSegments=steps;}
    const tick=Number.isInteger(s.tick)?s.tick:null;
    const recoveries=Number.isInteger(s.recoveries)&&s.recoveries>=0?s.recoveries:null;
    if(tick!=null&&recoveries!=null){
      if(lastRecoveries!=null&&recoveries>lastRecoveries)recoverUntil=tick+48;
      if(recoveries<lastRecoveries)recoverUntil=-1;
      lastRecoveries=recoveries;
    }
    const recentRecovery=s.recovered||(tick!=null&&tick<recoverUntil);
    const primary=(typeof s.status==='string'&&FLAG_STATES.has(s.status)?s.status:
      s.finished?'finished':s.wrongWay?'wrongWay':s.reverse?'reverse':s.spin?'spin':s.paused?'paused':recentRecovery?'recover':s.grid||s.locked?'standby':null);
    const text=stateLabels[primary]??'';
    shown(driving,!!text);txt(driving,text);
    attr(driving,'data-state',primary);
    shown(auto,s.autoAccel===true);
    shown(condition,!!text||s.autoAccel===true);
    attr(root,'data-ag06-auto',s.autoAccel===true?'on':null);
    attr(root,'data-ag06-finish',s.finished?'':null);
  }
  return {
    node,ownedNode,rankNode:rank,timingNode:timing,speedNode:speed,layoutBoxes:[timing,speedPanel],
    update,destroy(){
      node.remove();rank.remove();root.classList.remove('ag06');
      for(const k of ['view','auto','finish'])root.removeAttribute('data-ag06-'+k);
      if(dash)delete dash.dataset.ag06Legacy;
      if(rearSlot.firstElementChild&&priorRearText!=null)txt(rearSlot.firstElementChild,priorRearText);
      for(const n of addedAria)n.removeAttribute('aria-label');
    },
  };
}
