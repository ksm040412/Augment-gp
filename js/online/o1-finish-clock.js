// 온라인 완주·30초 카운트다운 표시(순수). 들어온 사람에게는 크게 '완주!', 달리는 사람에게는 크게 남은 초를 보여 준다(사용자 결정 2026-12-26).
// 시계는 서버가 켜고 끝낸다. 화면은 서버가 알린 계산 순번으로 남은 시간만 적는다.
const TICKS=60;
export const cleanFinishClock=m=>m&&/^car-[0-7]$/.test(m.carId)&&Number.isSafeInteger(m.from)&&Number.isSafeInteger(m.until)&&m.from>0&&m.until>m.from
  ?Object.freeze({carId:m.carId,from:m.from,until:m.until}):null;
// 돌려주는 값: kind = 'done'(완주) | 'count'(카운트다운), big = 큰 글자, small = 아래 설명, urgent = 마지막 10초(제안). 보여 줄 것이 없으면 null
export function finishPanel(clock,{tick,done=false,rank=null,name='상대'}={}){
  const left=clock&&Number.isFinite(tick)?Math.min(Math.ceil((clock.until-clock.from)/TICKS),Math.max(0,Math.ceil((clock.until-tick)/TICKS))):null;
  if(done)return {kind:'done',big:'완주!'+(Number.isInteger(rank)?' '+rank+'위':''),small:left===null?'다른 차를 기다리는 중':'남은 차 '+left+'초',urgent:false};
  return left===null?null:{kind:'count',big:String(left),small:name+' 완주 · 못 들어오면 리타이어',urgent:left<=10};
}
