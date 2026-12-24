// 결과 표에 쓰는 시간 글자. 분:초.밀리초.
export function formatTime(seconds){
  if(!Number.isFinite(seconds)||seconds<0)return '—';
  const ms=Math.round(seconds*1000),m=Math.floor(ms/60000);
  return m+':'+String(Math.floor(ms%60000/1000)).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
