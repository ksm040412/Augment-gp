// Human-readable views of committed evolution data. No second counter, timer or authority.
export function evolutionLabel(e,offer=false){
  if(!e)return offer?'진화 없음':'';
  if(!e.available)return '진화 보류';
  if(e.evolved)return '진화 완료';
  return offer?'진화 가능 · '+e.required+e.unit:'진화 '+progressText(e);
}
export function progressText(e){
  if(!e?.available||!Number.isFinite(e.current)||!Number.isFinite(e.required))return '';
  const n=e.unit==='초'?Math.floor(e.current*10)/10:e.current;
  return n+' / '+e.required+e.unit;
}
export function evolutionDetails(e){
  if(!e)return '';
  if(!e.available)return '진화 보류 · '+e.name+' · '+e.reward;
  return (e.evolved?'진화 완료':('진화 조건 · '+e.description+' '+(progressText(e)||e.required+e.unit)))+
    ' → '+e.name+' · '+e.reward;
}
// Only once per actual receipt, and only while the race is visible/live. A lap that
// opened a selection can notify after GO: no simulation ticks elapsed in the picker.
// Old events observed on a late frame are consumed silently instead of replayed.
export function createEvolutionNotices(){
  const shown=new Set();let lastLiveTick=null;
  return function take(cards,tick,live){
    if(!live||!Number.isInteger(tick)){lastLiveTick=null;return [];}
    const previous=lastLiveTick;lastLiveTick=tick;
    const out=[];
    for(const c of cards??[]){
      const e=c.evolution;
      if(!e?.available||!e.evolved||!Number.isSafeInteger(e.evolvedTick)||e.evolvedTick>tick)continue;
      const key=c.id+':'+e.evolvedTick;
      if(shown.has(key))continue;
      shown.add(key);
      if(tick-e.evolvedTick>10&&(previous===null||e.evolvedTick<=previous))continue;
      out.push({id:c.id,tier:c.tier,name:e.name,detail:e.reward,sound:'evolution',kind:'evolution',sequence:'evo:'+key});
    }
    return out;
  };
}
