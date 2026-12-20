// Shared pure label. Importable before either the owned-card or notice UI.
const LABELS=['최고속도','가속','그립','제동'];
const ORDER=[1,2,0,3];
const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
export const describeApplied=delta=>ORDER.filter(i=>delta?.[i]).map(i=>{
  const bp=delta[i]; return LABELS[i]+' '+(bp>0?'+':'−')+number.format(Math.abs(bp)/100)+'%';
}).join(' · ');
