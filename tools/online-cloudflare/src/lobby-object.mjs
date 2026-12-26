// 방 목록, 하루 사용량, 반복 시도 횟수, 비상 스위치. 전체에 하나만 있다. 경기 내용·닉네임·키·재접속 토큰은 모른다.
import { createHash, randomBytes } from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import { roomCode } from '../../online-o0/room-host.mjs';
import { LIMITS, dayOf, hasBudget, maxSeconds } from './limits.mjs';

export class OnlineLobby extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY,kind TEXT NOT NULL,opened INTEGER NOT NULL,seen INTEGER NOT NULL,seconds REAL NOT NULL,state TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS usage(day TEXT PRIMARY KEY,seconds REAL NOT NULL,requests REAL NOT NULL,worker INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tries(who TEXT NOT NULL,kind TEXT NOT NULL,at INTEGER NOT NULL,code TEXT)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS tries_who ON tries(who,kind,at)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS flags(name TEXT PRIMARY KEY,value TEXT NOT NULL)`);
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
  flag(name){return this.sql.exec('SELECT value FROM flags WHERE name=?',name).toArray()[0]?.value??null;}
  setFlag(name,value){this.sql.exec('INSERT INTO flags VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',name,value);}
  // 인터넷 주소는 저장하지 않는다. 이 서버만 아는 값과 섞어 되돌릴 수 없는 글자로 바꾼 뒤 한 시간 안에 지운다.
  id(who){
    let salt=this.flag('salt');if(!salt)this.setFlag('salt',salt=randomBytes(16).toString('hex'));
    return createHash('sha256').update(salt+'|'+who).digest('hex').slice(0,24);
  }
  tried(who,kind,t){return this.sql.exec('SELECT COUNT(*) AS n FROM tries WHERE who=? AND kind=? AND at>?',who,kind,t-this.limits().tryWindowMs).one().n;}
  note(who,kind,t,code=null){
    this.sql.exec('DELETE FROM tries WHERE at<?',t-this.limits().tryKeepMs);
    this.sql.exec('INSERT INTO tries VALUES(?,?,?,?)',who,kind,t,code);
  }
  // 비상 스위치: 새 방만 막는다. 하고 있는 경기, 참가, 재접속은 그대로다. closed가 없으면 상태만 알려 준다.
  switch(closed){
    const t=this.now();this.add(t,{requests:1,worker:1});this.sweep(t);
    if(typeof closed==='boolean')this.setFlag('closed',closed?'1':'0');
    return {closed:this.flag('closed')==='1',rooms:this.sql.exec(`SELECT COUNT(*) AS n FROM rooms WHERE state='open' AND kind='race'`).one().n};
  }
  // 접속 키를 틀린 횟수. 막혔으면 true.
  keyTried(from,ok){
    const t=this.now(),who=this.id(from);if(this.tried(who,'key',t)>=this.limits().wrongCodes)return true;
    if(!ok)this.note(who,'key',t);
    return false;
  }
  reserve(kind,from='unknown'){
    const t=this.now(),l=this.limits(),race=kind==='race';this.sweep(t);
    this.add(t,{requests:2,worker:1}); // 입장 요청 1번 = Worker 1번 + 이 객체와 새 방 객체 호출
    if(race&&this.flag('closed')==='1')return {reason:'rooms-closed'};
    const who=race?this.id(from):null;
    if(race){
      const mine=this.sql.exec(`SELECT COUNT(*) AS n FROM tries JOIN rooms USING(code) WHERE who=? AND tries.kind='create' AND state='open'`,who).one().n;
      if(this.tried(who,'create',t)>=l.creates||mine>=l.ownRooms)return {reason:'too-many-rooms'};
    }
    const open=this.sql.exec(`SELECT kind,seconds FROM rooms WHERE state='open'`).toArray();
    if(open.filter(r=>r.kind===kind).length>=(kind==='probe'?l.probes:l.rooms))return {reason:'room-limit'};
    const ahead=open.reduce((s,r)=>s+Math.max(0,maxSeconds(r.kind,l)-r.seconds),0);
    if(!hasBudget(this.usage(t),ahead,kind,l))return {reason:'daily-limit'};
    let code;do{code=roomCode();}while(this.sql.exec('SELECT 1 FROM rooms WHERE code=?',code).toArray().length);
    this.sql.exec(`INSERT INTO rooms VALUES(?,?,?,?,0,'open')`,code,kind,t,t);
    if(race)this.note(who,'create',t,code);
    return {code};
  }
  // 방이 실제로 있을 때만 방 객체를 부르게 한다. 없는 코드로는 빈 방이 생기지 않는다.
  // 없는 코드를 되풀이하면 잠시 막는다. 막힌 동안에는 맞는 코드에도 같은 답을 해서 추측에 쓸 수 없다.
  // way(참가·재접속·직접 연결)마다 따로 세어, 코드를 여러 번 틀린 사람도 하던 경기에는 돌아올 수 있다.
  lookup(code,from='unknown',way='join'){
    const t=this.now(),who=this.id(from);this.add(t,{requests:2,worker:1});
    if(this.tried(who,way,t)>=this.limits().wrongCodes){
      // wait: 가장 오래된 기록이 빠져 한 번 더 해 볼 수 있을 때까지 남은 시간. 그동안 worker가 이 객체를 부르지 않는다.
      const first=this.sql.exec('SELECT MIN(at) AS at FROM (SELECT at FROM tries WHERE who=? AND kind=? ORDER BY at DESC LIMIT ?)',who,way,this.limits().wrongCodes).one().at;
      return {reason:'too-many-tries',wait:first+this.limits().tryWindowMs-t};
    }
    const r=this.sql.exec('SELECT kind,seen,state FROM rooms WHERE code=?',code).toArray()[0];
    if(!r||r.kind!=='race'&&way!=='socket'){this.note(who,way,t);return {reason:'invalid-room'};}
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
