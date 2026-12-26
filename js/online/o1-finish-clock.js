// 온라인 30초 리타이어 안내 문구(순수). 시계는 서버가 켜고 끝낸다. 화면은 서버가 알린 계산 순번으로 남은 시간만 적는다.
const TICKS=60;
export const cleanFinishClock=m=>m&&/^car-[0-7]$/.test(m.carId)&&Number.isSafeInteger(m.from)&&Number.isSafeInteger(m.until)&&m.from>0&&m.until>m.from
  ?Object.freeze({carId:m.carId,from:m.from,until:m.until}):null;
export function finishClockText(clock,{tick,done=false,name='상대'}={}){
  if(!clock||!Number.isFinite(tick))return '';
  const left=Math.min(Math.ceil((clock.until-clock.from)/TICKS),Math.max(0,Math.ceil((clock.until-tick)/TICKS)));
  return done?left+'초 뒤 결과 · 그때까지 못 들어온 차는 리타이어':name+' 완주! '+left+'초 안에 못 들어오면 리타이어';
}
