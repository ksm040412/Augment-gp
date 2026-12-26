// 온라인 ID와 친구 관계. 전체에 하나만 있고, 방 목록(OnlineLobby)·방(OnlineRoom)과 서로 부르지 않는다.
// 번호표와 백업 코드는 해시로만 저장한다. 내부 ID는 어떤 응답에도 넣지 않는다.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { DurableObject } from 'cloudflare:workers';
import { CODE_CHARS } from '../../../js/online/o1-code.js';
import { BACKUP_LENGTH, FRIEND_LENGTH, showBackupCode, showFriendCode } from '../../../js/online/o1-friend-code.js';
import { cleanPerson } from '../../../js/online/o1-people.js';
import { FRIENDS } from './limits.mjs';

const DAY=86400_000,SCHEMA='1';
const pick=n=>Array.from({length:n},()=>CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
const hash=(kind,secret)=>createHash('sha256').update(kind+'|'+secret).digest('base64url');
const no=reason=>({reason});
const PERSON='p.code,p.nickname,p.livery,p.helmet';
const show=p=>({code:showFriendCode(p.code),nickname:p.nickname,livery:p.livery,helmet:p.helmet}); // 남에게 보이는 것은 이 네 칸뿐이다

export class OnlineFriends extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;this.reads=this.writes=0;this.burst=new Map();
    for(const q of [
      `meta(name TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID`,
      `people(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,nickname TEXT NOT NULL,livery TEXT NOT NULL,helmet TEXT NOT NULL,backup TEXT UNIQUE,made INTEGER NOT NULL) WITHOUT ROWID`,
      `devices(token TEXT PRIMARY KEY,id TEXT NOT NULL,seen INTEGER NOT NULL) WITHOUT ROWID`,
      `friends(id TEXT NOT NULL,other TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(id,other)) WITHOUT ROWID`, // 한 쌍을 양쪽 방향으로 두 줄
      `requests(src TEXT NOT NULL,dst TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(src,dst)) WITHOUT ROWID`,
      `blocks(id TEXT NOT NULL,other TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(id,other)) WITHOUT ROWID`,
      `tries(who TEXT NOT NULL,kind TEXT NOT NULL,at INTEGER NOT NULL)`,
      `usage(day INTEGER PRIMARY KEY,requests INTEGER NOT NULL,reads INTEGER NOT NULL,writes INTEGER NOT NULL,made INTEGER NOT NULL)`,
      `daily(who TEXT PRIMARY KEY,day INTEGER NOT NULL,n INTEGER NOT NULL,made INTEGER NOT NULL) WITHOUT ROWID`,
    ])this.sql.exec('CREATE TABLE IF NOT EXISTS '+q);
    for(const q of ['devices_id ON devices(id)','requests_dst ON requests(dst)','blocks_other ON blocks(other)','tries_who ON tries(who,kind,at)'])this.sql.exec('CREATE INDEX IF NOT EXISTS '+q);
    if(!this.meta('schema'))this.sql.exec('INSERT INTO meta VALUES(?,?)','schema',SCHEMA);
    if(!this.meta('salt'))this.sql.exec('INSERT INTO meta VALUES(?,?)','salt',randomBytes(16).toString('hex'));
    this.salt=this.meta('salt');
  }
  limits(){return FRIENDS;}
  now(){return Date.now();}
  meta(name){return this.sql.exec('SELECT value FROM meta WHERE name=?',name).toArray()[0]?.value??null;}
  // 모든 조회와 기록은 여기를 지난다. 요금 기준인 읽은 행·쓴 행을 그대로 센다.
  q(text,...v){const c=this.sql.exec(text,...v),rows=c.toArray();this.reads+=c.rowsRead;this.writes+=c.rowsWritten;return rows;}
  count(text,...v){return this.q('SELECT COUNT(*) AS n FROM '+text,...v)[0].n;}
  usage(){return this.q('SELECT requests,reads,writes,made FROM usage WHERE day=?',Math.floor(this.now()/DAY))[0]??{requests:0,reads:0,writes:0,made:0};}
  // 문에서 부르는 유일한 함수. 요청 하나는 모두 되거나 모두 안 된다.
  act(want,from='unknown'){
    const t=this.now(),l=this.limits(),day=Math.floor(t/DAY),who=hash('ip',this.salt+'|'+from).slice(0,24);
    if(this.flood(who,t))return no('too-many-tries');       // 기억으로만 센다. 저장소를 건드리지 않는다
    this.reads=this.writes=0;
    const used=this.usage();
    if(used.requests>=l.dayRequests||used.reads>=l.dayReads||used.writes>=l.dayWrites)return no('friends-daily');
    const mine=this.q('SELECT day,n,made FROM daily WHERE who=?',who)[0],today=mine?.day===day,n=today?mine.n:0,madeHere=today?mine.made:0;
    if(n>=l.dayPerPlace)return no('too-many-tries');
    return this.ctx.storage.transactionSync(()=>{
      if(!used.requests){this.q('DELETE FROM usage WHERE day<?',day-7);this.q('DELETE FROM daily WHERE day<?',day);this.q('DELETE FROM tries WHERE at<?',t-l.windowMs);}
      const made=used.made,out=this.run(want,{t,l,who,made,madeHere});
      this.q('INSERT INTO daily VALUES(?,?,1,?) ON CONFLICT(who) DO UPDATE SET n=CASE WHEN day=excluded.day THEN n+1 ELSE 1 END,made=CASE WHEN day=excluded.day THEN made ELSE 0 END+excluded.made,day=excluded.day',who,day,out.created?1:0);
      // 이 줄을 쓰는 일 자체(1행)까지 더한다.
      this.q('INSERT INTO usage VALUES(?,1,?,?,?) ON CONFLICT(day) DO UPDATE SET requests=requests+1,reads=reads+excluded.reads,writes=writes+excluded.writes,made=made+excluded.made',
        day,this.reads+1,this.writes+1,out.created?1:0);
      const {created,...answer}=out;return answer;
    });
  }
  flood(who,t){
    const minute=Math.floor(t/60_000);if(this.minute!==minute){this.minute=minute;this.burst.clear();}
    const n=(this.burst.get(who)??0)+1;this.burst.set(who,n);return n>this.limits().perMinute;
  }
  tried(who,kind,{t,l}){return this.count('tries WHERE who=? AND kind=? AND at>?',who,kind,t-l.windowMs);}
  note(who,kind,{t,l}){this.q('DELETE FROM tries WHERE who=? AND at<?',who,t-l.windowMs);this.q('INSERT INTO tries VALUES(?,?,?)',who,kind,t);}
  // 번호표의 주인. 위조·만료·끊긴 기기·지운 ID는 모두 같은 답을 받는다.
  owner(token,{t,l}){
    const h=hash('device',token),d=this.q('SELECT id,seen FROM devices WHERE token=?',h)[0];
    if(!d)return null;
    if(t-d.seen>l.tokenDays*DAY){this.q('DELETE FROM devices WHERE token=?',h);return null;}
    if(t-d.seen>=DAY)this.q('UPDATE devices SET seen=? WHERE token=?',t,h); // 하루에 한 번만 적는다
    return d.id;
  }
  run(want,c){
    if(want.action==='create')return this.create(want,c);
    if(want.action==='restore')return this.restore(want,c);
    const id=this.owner(want.token,c);if(!id)return no('signed-out');
    const known=want.code?this.q('SELECT id FROM people WHERE code=?',want.code)[0]?.id:null;
    const done=this[want.action](id,known,want,c);
    return done?.reason?done:{...done,...(want.action==='delete'?{}:this.view(id))};
  }
  issue(id,{t,l}){
    // 기기가 한도를 넘으면 가장 오래 쓰지 않은 기기를 끊는다.
    const old=this.q('SELECT token FROM devices WHERE id=? ORDER BY seen DESC',id).slice(l.devices-1);
    for(const d of old)this.q('DELETE FROM devices WHERE token=?',d.token);
    const token=randomBytes(32).toString('base64url');this.q('INSERT INTO devices VALUES(?,?,?)',hash('device',token),id,t);return token;
  }
  create({token,profile},c){
    const old=token&&this.owner(token,c);if(old)return this.view(old); // 두 번 눌러도 새 ID가 생기지 않는다
    if(this.tried(c.who,'create',c)>=c.l.creates)return no('too-many-tries');
    if(c.madeHere>=c.l.dayNewPerPlace)return no('place-new-limit');
    if(c.made>=c.l.dayNew)return no('friends-new-limit');
    const id=randomBytes(16).toString('hex'),p=cleanPerson(profile);
    let code;do{code=pick(FRIEND_LENGTH);}while(this.q('SELECT 1 FROM people WHERE code=?',code).length);
    this.q('INSERT INTO people VALUES(?,?,?,?,?,NULL,?)',id,code,p.nickname,p.livery,p.helmet,c.t);
    this.note(c.who,'create',c);
    return {token:this.issue(id,c),...this.view(id),created:true};
  }
  // 백업 코드로 같은 ID를 이어 쓴다. 이미 다른 ID가 있는 기기에는 무엇이 바뀌는지 먼저 알리고 확인을 받는다.
  restore({token,code,confirm},c){
    if(this.tried(c.who,'backup',c)>=c.l.wrongBackups)return no('too-many-tries'); // 막힌 동안은 맞는 코드에도 같은 답
    const to=this.q('SELECT id FROM people WHERE backup=?',hash('backup',code))[0]?.id;
    if(!to){this.note(c.who,'backup',c);return no('wrong-backup');}
    const from=token?this.owner(token,c):null;
    if(from===to)return this.view(to);
    if(from&&!confirm){
      const row=id=>show(this.q(`SELECT ${PERSON} FROM people p WHERE id=?`,id)[0]),me=this.view(from).me;
      // lost: 이 기기를 떼면 지금 ID로 돌아갈 방법이 없어진다
      return {reason:'confirm-switch',from:row(from),to:row(to),lost:me.devices===1&&!me.backup};
    }
    if(from)this.q('DELETE FROM devices WHERE token=?',hash('device',token));
    return {token:this.issue(to,c),...this.view(to)};
  }
  state(id,_,{profile}){
    if(profile===undefined)return;
    const p=cleanPerson(profile);
    this.q('UPDATE people SET nickname=?,livery=?,helmet=? WHERE id=? AND (nickname<>? OR livery<>? OR helmet<>?)',p.nickname,p.livery,p.helmet,id,p.nickname,p.livery,p.helmet);
  }
  backup(id,_,__,c){
    if(this.tried(id,'new-backup',c)>=c.l.newBackups)return no('too-many-tries');
    const code=pick(BACKUP_LENGTH);this.q('UPDATE people SET backup=? WHERE id=?',hash('backup',code),id);this.note(id,'new-backup',c);
    return {backupCode:showBackupCode(code)}; // 여기서 한 번만 보인다
  }
  cutoff(id,_,{token}){this.q('DELETE FROM devices WHERE id=? AND token<>?',id,hash('device',token));}
  delete(id){
    this.q('DELETE FROM friends WHERE other=? AND id IN (SELECT other FROM friends WHERE id=?)',id,id);
    for(const [table,a,b] of [['friends','id'],['requests','src','dst'],['blocks','id','other'],['devices','id'],['people','id'],['tries','who']])
      for(const col of [a,b])if(col)this.q(`DELETE FROM ${table} WHERE ${col}=?`,id);
    return {deleted:true};
  }
  linked(a,b){return this.q('SELECT 1 FROM friends WHERE id=? AND other=?',a,b).length>0;}
  asked(src,dst){return this.q('SELECT 1 FROM requests WHERE src=? AND dst=?',src,dst).length>0;}
  blocked(id,other){return this.q('SELECT 1 FROM blocks WHERE id=? AND other=?',id,other).length>0;}
  full(id,l){return this.count('friends WHERE id=?',id)>=l.friends;}
  join(a,b,{t,l}){
    if(this.full(a,l))return no('friends-full');
    if(this.full(b,l))return no('their-friends-full');
    this.q('DELETE FROM requests WHERE (src=? AND dst=?) OR (src=? AND dst=?)',a,b,b,a);
    this.q('INSERT INTO friends VALUES(?,?,?),(?,?,?)',a,b,t,b,a,t);
    return {result:'friends'};
  }
  // 상대가 나를 차단했어도 답은 '보냄'으로 같다. 그 신청은 상대에게 보이지 않을 뿐이다.
  request(id,to,_,c){
    if(this.tried(id,'wrong',c)>=c.l.wrongCodes||this.tried(id,'request',c)>=c.l.asks)return no('too-many-tries');
    if(!to){this.note(id,'wrong',c);return no('no-such-code');}
    if(to===id)return no('own-code');
    if(this.linked(id,to))return no('already-friends');
    if(this.blocked(id,to))return no('you-blocked');
    if(this.asked(to,id))return this.join(id,to,c);          // 서로 신청하면 바로 친구
    if(this.asked(id,to))return no('already-sent');
    if(this.full(id,c.l))return no('friends-full');
    if(this.count('requests WHERE src=?',id)>=c.l.pending)return no('sent-full');
    if(this.inbox(to)>=c.l.pending)return no('their-inbox-full');
    this.q('INSERT INTO requests VALUES(?,?,?)',id,to,c.t);this.note(id,'request',c);
    return {result:'sent'};
  }
  inbox(id){return this.count('requests r WHERE dst=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.id=r.dst AND b.other=r.src)',id);}
  // 아래는 관계가 없으면 모두 not-found다. 코드가 실제로 있는지는 알려 주지 않는다.
  accept(id,from,_,c){return from&&this.asked(from,id)&&!this.blocked(id,from)?this.join(id,from,c):no('not-found');}
  reject(id,from){if(!from||!this.asked(from,id)||this.blocked(id,from))return no('not-found');this.q('DELETE FROM requests WHERE src=? AND dst=?',from,id);}
  cancel(id,to){if(!to||!this.asked(id,to))return no('not-found');this.q('DELETE FROM requests WHERE src=? AND dst=?',id,to);}
  unfriend(id,other){if(!other||!this.linked(id,other))return no('not-found');this.part(id,other);}
  part(a,b){this.q('DELETE FROM friends WHERE (id=? AND other=?) OR (id=? AND other=?)',a,b,b,a);}
  // 상대에게는 '친구 삭제'나 '신청 취소'와 똑같이 보인다. 상대가 보낸 신청은 상대 화면에 그대로 남는다.
  block(id,other,_,c){
    if(this.tried(id,'wrong',c)>=c.l.wrongCodes)return no('too-many-tries');
    if(!other){this.note(id,'wrong',c);return no('no-such-code');}
    if(other===id)return no('own-code');
    if(this.blocked(id,other))return no('already-blocked');
    if(this.count('blocks WHERE id=?',id)>=c.l.blocks)return no('blocks-full');
    this.part(id,other);this.q('DELETE FROM requests WHERE src=? AND dst=?',id,other);
    this.q('INSERT INTO blocks VALUES(?,?,?)',id,other,c.t);
  }
  unblock(id,other){if(!other||!this.blocked(id,other))return no('not-found');this.q('DELETE FROM blocks WHERE id=? AND other=?',id,other);}
  // 내 화면에 필요한 전부. 다른 사람은 네 칸만, 나에게도 내부 ID와 해시는 보내지 않는다.
  view(id){
    const me=this.q(`SELECT ${PERSON},p.backup IS NOT NULL AS backup FROM people p WHERE id=?`,id)[0];
    const list=(from,tail='')=>this.q(`SELECT ${PERSON} FROM ${from} ${tail}`,id).map(show);
    return {me:{...show(me),backup:!!me.backup,devices:this.count('devices WHERE id=?',id)},
      friends:list('friends f JOIN people p ON p.id=f.other WHERE f.id=?','ORDER BY p.nickname,p.code'),
      received:list('requests r JOIN people p ON p.id=r.src WHERE r.dst=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE b.id=r.dst AND b.other=r.src)','ORDER BY r.at DESC'),
      sent:list('requests r JOIN people p ON p.id=r.dst WHERE r.src=?','ORDER BY r.at DESC'),
      blocked:list('blocks b JOIN people p ON p.id=b.other WHERE b.id=?','ORDER BY b.at DESC')};
  }
}
