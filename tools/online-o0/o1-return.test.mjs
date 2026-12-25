import test from 'node:test';
import assert from 'node:assert/strict';
import {createReturn,GRACE_MS,LOBBY_GRACE_MS,WAIT_GRACE_MS,RETURN} from '../../js/online/o1-return.js';
import {LOBBY_GRACE_MS as SERVER_LOBBY,LOBBY_WAIT_MS,RACE_GRACE_MS} from './room.mjs';
function lab(){
  let t=0,lostAt=null,jobs=[],id=0;const s={visible:true,online:true,resumes:[]};
  const r=createReturn({lostFor:()=>lostAt===null?null:t-lostAt,resume:()=>{s.resumes.push(t);r.connecting();},visible:()=>s.visible,online:()=>s.online,
    now:()=>t,later:(f,ms)=>{jobs.push({id:++id,at:t+ms,f});return id;},cancel:i=>{jobs=jobs.filter(j=>j.id!==i);}});
  return {s,r,go(ms){const end=t+ms;for(;;){const j=jobs.filter(j=>j.at<=end).sort((a,b)=>a.at-b.at)[0];if(!j)break;jobs=jobs.filter(x=>x!==j);t=j.at;j.f();}t=end;},
    lose(why,o){lostAt=t;r.lost(why,o);},join(){lostAt=null;r.clear();}};
}
test('화면 숨김: 돌아오면 한 번만 자동 재접속한다. 이벤트가 겹쳐도 중복하지 않는다',()=>{
  const l=lab();l.s.visible=false;l.lose('hidden');l.go(5000);assert.equal(l.s.resumes.length,0,'숨은 동안은 시도하지 않는다');assert.match(l.r.view().text,/돌아오면 같은 차에 자동으로/);
  l.s.visible=true;l.r.comeBack();l.r.comeBack();l.r.comeBack();l.go(10);l.r.comeBack();l.go(500);assert.deepEqual(l.s.resumes,[5000]);
  l.join();assert.equal(l.r.view(),null);l.r.comeBack();l.go(60000);assert.equal(l.s.resumes.length,1);
});
test('인터넷 끊김: online이 올 때까지 기다린다. 끊김 신호보다 소켓이 먼저 닫혀도 인터넷 끊김으로 알린다',()=>{
  const l=lab();l.s.online=false;l.lose('closed');assert.match(l.r.view().text,/인터넷 연결이 끊겼어요.*돌아오면/);
  l.go(4000);assert.equal(l.s.resumes.length,0);l.s.online=true;l.r.comeBack();l.go(1);assert.equal(l.s.resumes.length,1);
});
test('직접 해제: 어떤 이벤트에도 자동 재접속하지 않고 버튼으로만 돌아온다',()=>{
  const l=lab();l.lose('manual');l.r.comeBack();l.go(20000);assert.equal(l.s.resumes.length,0);
  const m=lab();m.lose('manual');m.go(1000);assert.match(m.r.view().text,/직접 연결을 해제/);
  m.r.byUser();m.r.connecting();m.r.failed('blocked');m.go(RETURN.retryMs);assert.equal(m.s.resumes.length,1,'버튼을 누른 뒤의 실패는 다시 시도한다');
});
test('유예: 남은 초를 세고 15초가 지나면 멈추고 알린다',()=>{
  const l=lab();l.s.visible=false;l.lose('hidden');assert.equal(l.r.view().seconds,15);l.go(4100);assert.equal(l.r.view().seconds,11);
  l.go(GRACE_MS-4100);const v=l.r.view();assert.equal(v.seconds,null);assert.equal(v.expired,true);assert.match(v.text,/15초가 지났어요/);
  l.s.visible=true;l.r.comeBack();l.go(60000);assert.equal(l.s.resumes.length,0);
});
test('서버가 아직 끊김을 모를 때의 invalid-seat는 유예 안에서만 다시 시도한다',()=>{
  const l=lab();l.lose('offline');for(let i=0;i<20;i++){l.go(1000);if(l.s.resumes.length&&l.r.view().busy)l.r.failed('invalid-seat');}
  assert.ok(l.s.resumes.length>=4&&l.s.resumes.length<=8,l.s.resumes.join());assert.ok(l.s.resumes.every(t=>t<GRACE_MS));
});
test('소용없는 이유, 3D 준비 실패는 자동으로 되풀이하지 않는다',()=>{
  const l=lab();l.lose('closed');l.go(400);l.r.failed('invalid-access');l.r.comeBack();l.go(9000);assert.equal(l.s.resumes.length,1);
  for(const why of ['webgl','scene']){const m=lab();m.lose(why);m.r.comeBack();m.go(9000);assert.equal(m.s.resumes.length,0,why);}
  const n=lab();n.lose('webgl',{allow:true});n.go(400);assert.equal(n.s.resumes.length,1);
});
test('붙자마자 다시 끊기는 서버에도 1분에 정해진 횟수까지만 시도한다. 한 번의 시도가 멈추면 알려 준다',()=>{
  const l=lab();l.lose('closed');for(let i=0;i<200&&l.s.resumes.length<=RETURN.maxTries;i++){const n=l.s.resumes.length;l.go(RETURN.firstMs);if(l.s.resumes.length===n)break;l.join();l.lose('closed');}
  assert.equal(l.s.resumes.length,RETURN.maxTries);assert.match(l.r.view().text,/아래 버튼/);
  const m=lab();m.lose('closed');m.go(300);assert.equal(m.r.stuck(),false);m.go(RETURN.attemptMs);assert.equal(m.r.stuck(),true);
});
test('대기실에서 떠났으면 2분, 혼자 친구를 기다리다 떠났으면 10분, 경기 중이면 15초다. 서버와 같은 값을 쓴다',()=>{
  assert.deepEqual([GRACE_MS,LOBBY_GRACE_MS,WAIT_GRACE_MS],[RACE_GRACE_MS,SERVER_LOBBY,LOBBY_WAIT_MS]);
  const w=lab();w.s.visible=false;w.lose('hidden',{lobby:true,alone:true});assert.equal(w.r.view().seconds,600);w.go(540000);w.s.visible=true;w.r.comeBack();w.go(10);assert.equal(w.s.resumes.length,1,'9분 뒤 자동으로 돌아온다');
  const x=lab();x.s.visible=false;x.lose('hidden',{lobby:true,alone:true});x.go(WAIT_GRACE_MS+1);assert.match(x.r.view().text,/10분이 지나/);
  const l=lab();l.s.visible=false;l.lose('hidden',{lobby:true});assert.equal(l.r.view().seconds,120);l.go(110000);assert.equal(l.r.view().expired,false);
  l.s.visible=true;l.r.comeBack();l.go(10);assert.deepEqual(l.s.resumes,[110000]);
  const m=lab();m.s.visible=false;m.lose('hidden',{lobby:true});m.go(LOBBY_GRACE_MS+1);assert.match(m.r.view().text,/2분이 지나/);
  m.join();m.lose('hidden');assert.equal(m.r.view().seconds,15);
});
test('8대 경기를 완주한 뒤 끊기면 15초가 지나도 자동으로 돌아가고, 끝났다거나 기권했다고 하지 않는다',()=>{
  const l=lab();l.s.visible=false;l.lose('hidden',{done:true});assert.equal(l.r.view().seconds,null);l.go(90000);
  assert.equal(l.r.view().expired,false);assert.match(l.r.view().text,/완주 기록은 그대로예요/);assert.doesNotMatch(l.r.view().text,/15초|기권/);
  l.s.visible=true;l.r.comeBack();l.go(10);assert.deepEqual(l.s.resumes,[90000]);
  l.join();l.s.visible=false;l.lose('hidden');l.go(GRACE_MS+1);assert.match(l.r.view().text,/15초가 지났어요/);assert.doesNotMatch(l.r.view().text,/완주/);
});
