// 같은 시드와 같은 입력으로 경기를 계산하고 20번에 한 번꼴로 상태를 적는다. Node와 workerd가 같은 파일을 실행한다.
import { O0Room } from '../../online-o0/room.mjs';
import { setDriver } from '../../../js/sim/race.js';
export function parityRun({seed,mode,aiCount=0,settings=aiCount&&mode==='o1'?{trackId:'harbor-ring',laps:10}:null,scripted=false,maxTicks=60000}){
  let wall=0;const room=new O0Room('PARITY00',{seed,mode,aiCount,settings,now:()=>wall}),seats=[0,1].map(()=>room.add(()=>{}));
  if(!scripted)for(const s of seats)setDriver(room.race,s.carId,room.ais.get(s.carId),{log:false});
  for(const s of seats){if(room.grid)room.handle(s,{type:'loaded',rev:0});room.handle(s,{type:'ready',rev:0});}
  const trace=[];let seq=0;
  while(room.phase!=='FINISHED'&&room.phase!=='ABANDONED'&&room.race.tick<maxTicks){
    if(room.phase==='PICK'){const n=room.seq;for(const [i,s] of seats.entries())room.handle(s,{type:'pick',seq:n,slot:i,revision:0});continue;}
    if(room.phase==='RESUME'){wall=room.deadline;room.step(wall);continue;}
    if(scripted&&room.race.tick%7===0){seq++;const k=room.race.tick/7;
      for(const [i,s] of seats.entries())room.handle(s,{type:'input',stageSeq:room.seq,seq,steer:[0,0,-1,0,1,0,0,.35][(k+i*3)%8],throttle:k%23<19?1:0,brake:k%23>20?1:0});}
    wall+=1000/60;room.step(wall);
    if(room.race.tick%20===0)trace.push(room.race.cars.map(c=>[c.session.car.x,c.session.car.y,c.session.car.heading,c.session.car.vx,c.session.car.vy,c.session.lap]));
  }
  return {phase:room.phase,tick:room.race.tick,result:room.result&&{entries:room.result.entries,pointsTotal:room.result.pointsTotal},receipts:room.receipts.map(r=>[r.carId,r.cardId]),trace};
}
export const CASES=[{seed:73,mode:'o1'},{seed:59,mode:'o1'},{seed:1,mode:'o1'},{seed:73,mode:'o1',aiCount:6},{seed:59,mode:'o1',aiCount:6},{seed:1,mode:'o1',aiCount:6},{seed:41,mode:'o1',aiCount:6,scripted:true,maxTicks:7200},{seed:73,mode:'o1',aiCount:6,settings:{trackId:'glass-gate',laps:7}},{seed:59,mode:'o1',aiCount:6,settings:{trackId:'lumen-city',laps:4}},{seed:1,mode:'o1',aiCount:6,settings:{trackId:'crescent-bay',laps:7}},{seed:73,mode:null,aiCount:6},{seed:19,mode:null,aiCount:6},{seed:41,mode:'o1',scripted:true,maxTicks:7200}];
export function compare(a,b){
  let worst=0,first=null;const n=Math.min(a.trace.length,b.trace.length);
  for(let i=0;i<n;i++)a.trace[i].forEach((c,k)=>c.forEach((v,j)=>{const d=Math.abs(v-b.trace[i][k][j]);if(d&&first===null)first=(i+1)*20;if(d>worst)worst=d;}));
  return {samples:n,worst,first};
}
