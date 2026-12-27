// 사람이 처음부터 끝까지 직접 몬 랩과 경기인지 서버가 남기는 표시. 순위표가 쓸 준비이고 지금은 저장하지도 화면에 보내지도 않는다.
// 운전자와 랩 기록을 읽기만 한다. 물리·AI·난수·순위·결과를 바꾸지 않는다.
import { DT } from '../../js/sim/params.js';

export function createHumanLaps(carIds,goTick){
  const rows=new Map(carIds.map(id=>[id,{now:false,lap:false,race:false,laps:[]}])); // now = 이번 계산, lap·race = 지금까지 한 번이라도 AI가 몰았나
  return {
    // stepRace 바로 앞. humans: 차 번호 → 그 자리 사람의 운전자. 다른 운전자가 붙어 있으면 이유와 관계없이 AI가 몬 계산이다.
    // 출발 신호 전에는 차가 움직이지 않으므로 세지 않는다. 증강을 고르는 동안은 계산 자체가 없다.
    before(race,humans){
      for(const [id,r] of rows){
        const c=race.byId[id];
        r.now=race.tick>=goTick&&!c.finished&&c.driver!==humans.get(id);
        if(r.now)r.lap=r.race=true;
      }
    },
    // stepRace 바로 뒤. 선을 넘은 계산은 끝난 랩과 새 랩 양쪽에 걸친다. 첫 랩에는 출발 칸에서 결승선까지도 넣는다.
    after(race){
      for(const [id,r] of rows){
        const times=race.byId[id].session.lapTimes;
        while(r.laps.length<times.length){r.laps.push(Object.freeze({time:times[r.laps.length],human:!r.lap}));r.lap=r.now;}
      }
    },
    // laps: 끝낸 랩마다 시간과 직접 몰았는지. bestLap: 직접 몬 랩 중 가장 빠른 시간. raceTime: 출발 신호부터 완주까지 모두 직접 몬 경기의 시간.
    // 없으면 null 이다. 완주하지 못한 차(기권·리타이어)도 끝낸 랩은 남는다.
    view(race,id){
      const r=rows.get(id),c=race.byId[id],best=r.laps.filter(l=>l.human).map(l=>l.time);
      return {laps:[...r.laps],bestLap:best.length?Math.min(...best):null,raceTime:c.finished&&!r.race?Math.max(0,c.finishTime-goTick*DT):null};
    },
  };
}
