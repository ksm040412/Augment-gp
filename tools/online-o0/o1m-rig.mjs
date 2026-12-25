// M1 검사 도우미: 실제 방 코드에 실제 입력 메시지를 넣는다. 가짜 시계라 실시간 성능 결과가 아니다.
import assert from 'node:assert/strict';
import {O0Room} from './room.mjs';
import {driver} from './o1m-lag.mjs';
import {createSnapshotDecoder,createSnapshotEncoder} from '../../js/online/o1-wire.js';
export const T=1000/60;
export function rig(seed=73){
  let now=0;const room=new O0Room('GRID0001',{seed,mode:'o1',aiCount:6,now:()=>now}),players=[];
  const listen=p=>m=>{
    if(m.type==='welcome'){p.enc=createSnapshotEncoder(m.carId);p.dec=createSnapshotDecoder();p.welcomes.push(m);}
    if(m.type==='snapshot'){const b=p.enc(m);p.bytes+=b.length;p.last=p.dec(b);}
    else{p.bytes+=Buffer.byteLength(JSON.stringify(m));p.got.push(m);}
  };
  function join(){const p={got:[],bytes:0,welcomes:[],seq:-1};p.seat=room.add(listen(p));if(!p.seat)return null;players.push(p);room.synchronize(p.seat);return p;}
  const drive=()=>players.forEach((p,i)=>{if(p.race!==room.runId){p.race=room.runId;p.drive=driver(room,p.seat,seed*7+i);}});
  return {room,players,join,ready(){for(const p of players)room.handle(p.seat,{type:'ready'});},
    // 손으로 넣는 입력. p.rest=true면 이것 말고는 아무 조작도 보내지 않는다.
    press(p,v={}){return room.handle(p.seat,{type:'input',seq:++p.seq,stageSeq:room.seq,steer:0,throttle:0,brake:0,...v});},
    back(p){const s=room.reconnect(p.seat.token,listen(p));if(s){room.synchronize(s);p.seq=Math.max(p.seq,p.welcomes.at(-1).inputSeq);}return s;},
    pass(ms){now+=ms;room.timers(now);},
    run(until,limit=45000){drive();for(let n=0;n<limit&&room.phase==='RACING'&&!until?.();n++){
      now+=T;room.step(now);
      for(const p of players)if(!p.rest&&p.seat.send&&room.phase==='RACING'){const v=p.drive();if(v){p.sent=(p.sent??0)+1;assert.equal(room.handle(p.seat,{type:'input',seq:++p.seq,stageSeq:room.seq,...v}),undefined);}}
    }}};
}
export const of=(p,type)=>p.got.filter(m=>m.type===type);
