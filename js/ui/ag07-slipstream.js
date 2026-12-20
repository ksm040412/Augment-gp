// Stage 6 comparison only: no trial query may enter season or fallback races.
export function resolveSlipstreamTrial(params,{ag07Ready=false,practice=false,seasonRoute=false}={}){
  if(!ag07Ready||practice||seasonRoute||params.has('season')||params.has('seasonRound'))return 0;
  const values=params.getAll('slipstream');
  return values.length===1&&values[0]==='1' ? .15 : 0;
}

export function slipstreamTrialAuto(params,allowed){
  const trial=params.getAll('slipstream');
  return allowed&&trial.length===1&&['0','1'].includes(trial[0])&&params.getAll('trialAuto').join(',')==='1';
}

// Reads the already-applied simulation effect; never estimates from car geometry.
export function mountSlipstreamHud(speedPanel){
  const box=document.createElement('div');
  box.className='ag07-slipstream';
  box.id='ag07-slipstream';
  box.hidden=true;
  const iconTemplate=document.createElement('template');
  iconTemplate.innerHTML='<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M1 4h14c5 0 5-4 1-3M3 8h18M1 12h11c5 0 5 4 1 3"/></svg>';
  const icon=iconTemplate.content.firstElementChild;
  const label=document.createElement('span');
  label.textContent='SLIPSTREAM';
  const gauge=document.createElement('meter');
  gauge.min=0;gauge.max=100;gauge.value=0;
  gauge.setAttribute('aria-label','슬립스트림 효과 강도');
  box.append(icon,label,gauge);
  speedPanel.append(box);
  let last=0;
  return {update(state,live){
    const value=live&&state?.deltaAccel>0?Math.max(0,Math.min(100,Math.round(state.level*100))):0;
    if(box.hidden!==(value<=0))box.hidden=value<=0;
    if(last!==value){gauge.value=value;gauge.textContent=value+'%';last=value;}
  }};
}
