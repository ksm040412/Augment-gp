// 방 목록과 하루 사용량. 전체에 하나만 있다. 경기 내용·키·재접속 토큰은 모른다.
import { DurableObject } from 'cloudflare:workers';
import { roomCode } from '../../online-o0/room-host.mjs';
import { LIMITS, dayOf, hasBudget, maxSeconds } from './limits.mjs';

export class OnlineLobby extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,kind TEXT NOT NULL,opened INTEGER NOT NULL,seen INTEGER NOT NULL,seconds REAL NOT NULL,state TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY,seconds REAL NOT NULL,requests REAL NOT NULL,worker INTEGER NOT NULL)`);
  }
  limits(){return LIMITS;}
  now(){return Date.now();}
  add(t,{seconds=0,requests=0,worker=0}){
    this.sql.exec(`INSERT INTO usage VALUES(?,?,?,?) ON CONFLICT(day) DO UPDATE SET seconds=seconds+excluded.seconds,requests=requests+excluded.requests,worker=worker+excluded.worker`,dayOf(t),seconds,requests,worker);
  }
  usage(t=this.now()){return this.sql.exec('SELECT seconds,requests,worker FROM usage WHERE day=?',dayOf(t)).toArray()[0]??{seconds:0,requests:0,worker:0};}
  sweep(t){
    const l=this.limits();
    // 소식이 끊긴 방은 서버 재시작으로 사라진 것으로 본다. 마지막 소식 뒤 한 구간을 쓴 시간으로 더한다.
    for(const r of this.sql.exec(`SELECT code FROM rooms WHERE state='open' AND seen<?`,t-l.staleMs).toArray()){
      this.add(t,{seconds:l.beatMs/1000});this.sql.exec(`UPDATE rooms SET state='restarted',seen=? WHERE code=?`,t,r.code);
    }
    this.sql.exec(`DELETE FROM rooms WHERE state<>'open' AND seen<?`,t-l.tombstoneMs);
  }
  reserve(kind){
    const t=this.now(),l=this.limits();this.sweep(t);
    this.add(t,{requests:2,worker:1}); // 입장 요청 1번 = Worker 1번 + 이 객체와 새 방 객체 호출
    const open=this.sql.exec(`SELECT kind,seconds FROM rooms WHERE state='open'`).toArray();
    if(open.filter(r=>r.kind===kind).length>=(kind==='probe'?l.probes:l.rooms))return {reason:'room-limit'};
    const ahead=open.reduce((s,r)=>s+Math.max(0,maxSeconds(r.kind,l)-r.seconds),0);
    if(!hasBudget(this.usage(t),ahead,kind,l))return {reason:'daily-limit'};
    let code;do{code=roomCode();}while(this.sql.exec('SELECT 1 FROM rooms WHERE code=?',code).toArray().length);
    this.sql.exec(`INSERT INTO rooms VALUES(?,?,?,?,0,'open')`,code,kind,t,t);
    return {code};
  }
  // 방이 실제로 있을 때만 방 객체를 부르게 한다. 없는 코드로는 빈 방이 생기지 않는다.
  lookup(code){
    const t=this.now();this.add(t,{requests:2,worker:1});
    const r=this.sql.exec('SELECT kind,seen,state FROM rooms WHERE code=?',code).toArray()[0];
    if(!r)return {reason:'invalid-room'};
    if(r.state==='open')return t-r.seen<this.limits().staleMs?{kind:r.kind}:{reason:'server-restarted'};
    return {reason:r.state==='restarted'?'server-restarted':'room-ended'};
  }
  beat(code,{seconds,requests}){
    const t=this.now();this.add(t,{seconds,requests:requests+1});
    this.sql.exec(`UPDATE rooms SET seen=?,seconds=seconds+? WHERE code=? AND state='open'`,t,seconds,code);
  }
  close(code,state,{seconds=0,requests=0}={}){
    const t=this.now();this.add(t,{seconds,requests:requests+1});
    this.sql.exec(`UPDATE rooms SET seen=?,seconds=seconds+?,state=? WHERE code=? AND state='open'`,t,seconds,state,code);
  }
}
