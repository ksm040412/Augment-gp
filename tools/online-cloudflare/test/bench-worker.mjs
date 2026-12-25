// 측정 전용 묶음. 배포판과 같은 객체를 쓰되 8대 시험방을 열 수 있게 하고, 완주를 위해 두 사람 차에 기본 AI를 태운다.
// 배포 묶음(wrangler.jsonc)에는 들어가지 않는다.
import worker from '../src/worker.mjs';
import { OnlineRoom as Base } from '../src/room-object.mjs';
import { setDriver } from '../../../js/sim/race.js';
export { OnlineLobby } from '../src/lobby-object.mjs';
export default worker;
export class OnlineRoom extends Base{
  settings(){return {...super.settings(),driveOnly:false,seed:73};}
  onRoom(room){this.bench=room;}
  async tick(){
    const r=this.bench;
    // 재접속하면 방이 사람에게 돌려주므로 그때마다 다시 AI를 태운다
    if(r?.phase==='RACING')for(const s of r.seats)if(r.race.byId[s.carId].driver.type!=='ai')setDriver(r.race,s.carId,r.ais.get(s.carId),{log:false});
    return super.tick();
  }
  stats(){const h=this.host?.health;return h&&{...h,phase:this.bench?.phase,tick:this.bench?.race.tick,spent:(Date.now()-this.started)/1000};}
}
