import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAutoQuality,createNetWatch,troubleText,QUALITY} from '../../js/online/o1-auto-quality.js';
import {createCadence,qualityReport,timing} from '../../js/online/o1-diagnostics.js';
import {createRaceTelemetry} from './telemetry.mjs';
// fps로 seconds초 동안 그리고 바뀐 것을 모은다
function draw(q,clock,fps,seconds,opt){const out=[];for(let i=0;i<fps*seconds;i++){clock.t+=1000/fps;const c=q.frame(clock.t,opt);if(c)out.push([c,q.cap]);}return out;}
test('느린 기기: 1.5 → 1.25 → 1 → 0.75 → 후방 거울 순으로 한 번씩만 내린다',()=>{
  const q=createAutoQuality(),k={t:0};
  assert.deepEqual(draw(q,k,30,60,{dpr:3}),[['resolution',1.25],['resolution',1],['resolution',.75],['mirror',.75]]);
  assert.equal(q.state().level,4);assert.equal(q.note(k.t),true);
  assert.deepEqual(draw(q,k,60,120,{dpr:3}),[],'빨라져도 다시 올리지 않는다');assert.equal(q.note(k.t),false,'나아지면 안내를 지운다');
});
test('나아지면 거기서 멈춘다. 빠른 기기는 처음 화질 그대로다',()=>{
  const q=createAutoQuality(),k={t:0};assert.equal(draw(q,k,40,8,{dpr:2}).length,1);assert.deepEqual(draw(q,k,55,120,{dpr:2}),[]);assert.equal(q.cap,1.25);
  for(const fps of [46,60,120]){const f=createAutoQuality(),c={t:0};assert.deepEqual(draw(f,c,fps,120,{dpr:3}),[]);assert.deepEqual([f.cap,f.state().level,f.note(c.t)],[1.5,0,false]);}
});
test('잠깐 느린 것, 멈춘 시간, 화면을 숨긴 시간은 세지 않는다',()=>{
  const q=createAutoQuality(),k={t:0};
  for(let i=0;i<20;i++){assert.deepEqual(draw(q,k,60,4.1,{dpr:2}),[]);assert.deepEqual(draw(q,k,30,1.5,{dpr:2}),[]);}
  q.pause();for(let i=0;i<20;i++){draw(q,k,30,2.5,{dpr:2});q.pause();k.t+=9000;}
  for(let i=0;i<5;i++){draw(q,k,60,3,{dpr:2});k.t+=5000;}
  assert.equal(q.cap,1.5);
});
test('배율 1인 PC는 달라지지 않는 단계를 건너뛴다. 이미 끈 거울은 단계로 세지 않는다',()=>{
  const q=createAutoQuality(),k={t:0};assert.deepEqual(draw(q,k,20,40,{dpr:1}),[['resolution',.75],['mirror',.75]]);
  const p=createAutoQuality(),j={t:0};assert.deepEqual(draw(p,j,20,40,{dpr:1,hasMirror:false}),[['resolution',.75]]);
  const off=createAutoQuality({enabled:false}),i={t:0};assert.deepEqual(draw(off,i,20,40,{dpr:3}),[]);assert.equal(off.note(i.t),false);
  assert.deepEqual(QUALITY.caps,[1.5,1.25,1,.75]);
});
// 50ms마다 보낸 자료가 delay(n)만큼 늦게 닿는다. fps로 그린다.
function run(w,{seconds,delay=()=>0,fps=60,serverStall=()=>0,from=0}){
  const due=[];let shown=false,ever=false,made=from,last=0;
  for(let n=0;made<from+seconds*1000;n++){made+=50+serverStall(n);last=Math.max(last,made+delay(n));due.push([last,made]);}
  for(let t=from;t<from+seconds*1000;t+=1000/fps){while(due.length&&due[0][0]<=t){w.snapshot(t,due.shift()[1]);}shown=w.frame(t);ever||=shown;}
  return {shown,ever};
}
test('인터넷 안내: 몇 초마다 막힐 때만 뜨고, 좋아지면 사라진다',()=>{
  const w=createNetWatch();assert.equal(run(w,{seconds:30}).ever,false);
  assert.equal(run(w,{from:30000,seconds:20,delay:n=>n%60<10?500-(n%60)*50:0}).shown,true,'3초마다 0.5초 막힘');
  assert.equal(run(w,{from:50000,seconds:15}).shown,false,'좋아지면 지운다');
  assert.equal(run(createNetWatch(),{seconds:30,delay:n=>n===200?400:0}).ever,false,'한 번 막힌 것은 알리지 않는다');
  assert.equal(run(createNetWatch(),{seconds:30,delay:n=>n%2*40}).ever,false,'작은 흔들림은 알리지 않는다');
});
test('서버가 늦게 만든 자료와 내 기기가 느린 것은 인터넷 탓으로 말하지 않는다',()=>{
  assert.equal(run(createNetWatch(),{seconds:30,serverStall:n=>n%40===0?400:0}).ever,false,'서버 정체');
  assert.equal(run(createNetWatch(),{seconds:30,fps:5}).ever,false,'5FPS 기기');
  const w=createNetWatch();run(w,{seconds:20,delay:n=>n%60<10?500-(n%60)*50:0});w.reset();assert.equal(w.frame(1e6),false);
  assert.deepEqual([troubleText(false,false),troubleText(true,false),troubleText(false,true)],['','인터넷이 불안정해요','기기가 느려 화질을 낮췄어요']);
});
test('진단: 해상도·화질 단계·튐 횟수·화면 크기·서버가 버린 시간이 있고 방 코드·닉네임·키는 없다',()=>{
  let t=0;const tel=createRaceTelemetry({runId:'secret-run',now:()=>t});tel.drop(120.4);tel.drop(-5);tel.drop(NaN);
  const r=qualityReport({endpoint:'online.test',phase:'RACING',connected:true,render:createCadence().read(0),screen:{width:844,height:390,ratio:3,renderWidth:1055,renderHeight:488,mirror:false,level:4,cap:.75,mirrorOff:true,recentFps:41,code:'secret-code',nickname:'secret-name'},
    net:{rttSummary:timing([]),telemetry:tel.sample(0),key:'secret-key'},pred:{rivalSkips:7,rivalMaxSkipM:1.2}});
  assert.deepEqual(r.screen,{widthPx:844,heightPx:390,deviceRatio:3,renderWidth:1055,renderHeight:488,qualityLevel:4,resolutionCap:.75,mirror:false,mirrorAutoOff:true});
  assert.deepEqual([r.server.droppedMs,r.correction.rivalSkipsOver30cm,r.correction.rivalMaxSkipM],[120,7,1.2]);
  assert.equal(JSON.stringify(r).includes('secret'),false);
  assert.equal(qualityReport({render:null,net:{rttSummary:null},phase:'LOBBY'}).server.droppedMs,null,'옛 서버');
});

test('사람이 거울을 켜면 그 뒤로 자동으로 끄지 않고, 자동으로 끈 상태는 새 화면까지 이어진다',()=>{
  const q=createAutoQuality(),k={t:0};draw(q,k,30,60,{dpr:3});assert.deepEqual([q.state().mirrorOff,q.state().level],[true,4]);
  q.pause();assert.equal(q.state().mirrorOff,true);
  q.keepMirror();assert.deepEqual([q.state().mirrorOff,q.state().level],[false,3]);assert.deepEqual(draw(q,k,20,40,{dpr:3}),[]);assert.equal(q.state().mirrorOff,false);
  const early=createAutoQuality(),j={t:0};early.keepMirror();assert.deepEqual(draw(early,j,30,60,{dpr:3}).map(x=>x[0]),['resolution','resolution','resolution']);
});
