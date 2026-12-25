// M2-2 측정: 서킷·길이별 서버 계산량, 전송량, 하루 가능한 경기 수(추정).
// 사용: node tools/online-o0/o1m22-cost.mjs 7        (랩 수. 서킷 10곳을 한 번씩, 시드 73)
// 실제 방 코드로 처음부터 끝까지 계산하고 두 사람에게 보낼 자료를 실제 형식으로 만들어 크기를 센다. 차는 모두 기본 AI가 몬다.
// 계산량은 이 컴퓨터의 Node 값이라 비교용이다. Cloudflare 청구 값도 실기기 값도 아니다.
import {O0Room} from './room.mjs';
import {setDriver} from '../../js/sim/race.js';
import {createSnapshotEncoder} from '../../js/online/o1-wire.js';
import {ONLINE_COURSES} from '../../js/online/o1-settings.js';
import {formatOf} from '../../js/sim/race-format.js';
import {FREE,LIMITS} from '../online-cloudflare/src/limits.mjs';
const T=1000/60,PICK_S=20,RESUME_S=3,LOBBY_S=60,RESULT_S=60; // 대기실 1분, 선택 시간을 다 쓰고, 결과 화면 1분까지 방이 살아 있다고 본다
export function cost(trackId,laps,seed=73){
  let wall=0,bytes=0,messages=0;const room=new O0Room('COST0000',{seed,mode:'o1',aiCount:6,settings:{trackId,laps},now:()=>wall});
  const sender=()=>{let encode=null;return m=>{if(m.type==='welcome')encode=createSnapshotEncoder(m.carId);
    const b=m.type==='snapshot'?encode(m):JSON.stringify(m);bytes+=typeof b==='string'?Buffer.byteLength(b):b.length;messages++;};};
  const seats=[0,1].map(()=>{const s=room.add(sender());room.synchronize(s);return s;});
  for(const s of seats)setDriver(room.race,s.carId,room.ais.get(s.carId),{log:false});
  for(const s of seats){room.handle(s,{type:'loaded',rev:0});room.handle(s,{type:'ready',rev:0});}
  let busy=0,slowest=0;
  while(room.phase!=='FINISHED'){
    if(room.phase==='ABANDONED'||room.race.tick>90000)throw Error('끝나지 않음 '+trackId);
    if(room.phase==='PICK'){for(const [i,s] of seats.entries())room.handle(s,{type:'pick',seq:room.seq,slot:i,revision:0});continue;}
    if(room.phase==='RESUME'){wall=room.deadline;room.step(wall);continue;}
    wall+=T;const t=performance.now();room.step(wall);const d=performance.now()-t;busy+=d;if(room.race.tick>300)slowest=Math.max(slowest,d);
  }
  const {cards}=formatOf(laps),race=room.race.tick/60,alive=LOBBY_S+race+cards*PICK_S+(cards-1)*RESUME_S+RESULT_S;
  const requests=(2*20*race+2*alive/1.5)/FREE.messagesPerRequest+6,gb=alive*FREE.gbPerObject; // 입력은 사람당 많아야 초당 20번, 신호 1.5초마다
  return {trackId,laps,raceSeconds:race,aliveSeconds:alive,cpuPerSecond:busy/race,slowest,mb:bytes/1e6,messages,gb,requests,perDay:Math.floor(Math.min(FREE.gbSecondsPerDay/gb,FREE.requestsPerDay/requests)*LIMITS.dailyShare)};
}
if(process.argv[1]?.endsWith('o1m22-cost.mjs')){cost('crescent-bay',4); // 처음 실행의 준비 시간이 첫 줄에 섞이지 않게 한 번 버린다
 for(const c of ONLINE_COURSES){
  const r=cost(c.id,Number(process.argv[2]??7)),n=(v,d=1)=>v.toFixed(d);
  console.log(`| ${c.ko} | ${r.laps} | ${Math.floor(r.raceSeconds/60)}분 ${String(Math.round(r.raceSeconds%60)).padStart(2,'0')}초 | ${n(r.aliveSeconds/60)}분 | ${n(r.cpuPerSecond)}ms | ${n(r.mb,2)}MB | ${n(r.gb,0)} | ${n(r.requests,0)} | ${r.perDay} |`);
}}
