import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAutoQuality,createNetWatch,troubleText,QUALITY} from '../../js/online/o1-auto-quality.js';
import {createCadence,qualityReport,timing} from '../../js/online/o1-diagnostics.js';
import {createRaceTelemetry} from './telemetry.mjs';
// seconds초 동안 그리고 [몇 초, 무엇, 해상도 상한, 거울]을 모은다. fps는 숫자이거나 (지금 해상도, 거울 켬, 초) → FPS인 기기다.
function draw(q,clock,fps,seconds,opt={dpr:3}){
  const out=[],end=clock.t+seconds*1000,from=clock.t;
  while(clock.t<end){
    const s=q.state(),f=typeof fps==='number'?fps:fps(Math.min(opt.dpr,s.cap),!s.mirrorOff,(clock.t-from)/1000);clock.t+=1000/f;
    const c=q.frame(clock.t,opt);if(c)out.push([Math.round((clock.t-from)/1000),c,q.cap,!q.state().mirrorOff]);
  }
  return out;
}
const caps=rows=>rows.map(r=>r[2]);
// 한 장에 걸리는 시간 = 고정 몫 + 해상도 넓이 몫 + 거울 몫 (ms)
const gpu=(fixed,area,rear=0)=>(cap,mirror)=>1000/(fixed+area*cap*cap+(mirror?rear:0));
// 화면 주사율에 맞춰 60·30·20으로만 그리는 기기
const vsync=f=>(...a)=>60/Math.ceil(60/f(...a)-1e-9);

test('30FPS로 묶인 기기: 해상도도 거울도 소용없으면 처음 화질과 거울로 되돌리고 더 낮추지 않으며 안내도 지운다',()=>{
  for(const [fps,dpr,want] of [[30,3,[1.25,1,.75,1.5]],[1000/33.3,3,[1.25,1,.75,1.5]],[30,2,[1.25,1,.75,1.5]],[30,1,[.75,1.5]],[20,3,[1.25,1,.75,1.5]]]){
    const q=createAutoQuality(),k={t:0},rows=draw(q,k,fps,40,{dpr});
    assert.deepEqual(rows.map(r=>r.slice(1)),[...want.map(c=>['resolution',c,true]),['mirror',1.5,false],['mirror',1.5,true]],fps+' '+dpr+': 거울은 처음 해상도에서 한 번만 꺼 본다');
    assert.ok(rows.at(-1)[0]<=32,'되돌린 때 '+rows.at(-1)[0]+'초');
    assert.deepEqual([q.state().level,q.state().noGain,q.note(k.t)],[0,true,false]);
    assert.deepEqual(draw(q,k,fps,600,{dpr}),[]);assert.equal(q.note(k.t),false);
    assert.deepEqual(draw(q,k,60,60,{dpr}),[]);assert.deepEqual(draw(q,k,20,60,{dpr}),[],'그 뒤로는 낮추지 않는다');
  }
});
test('묶인 기기가 출발 직후 버벅이다 풀린 것을 화질 덕분으로 보지 않는다',()=>{
  for(const dpr of [1,2,3])for(const hitch of [1,2,3,4,5,6,7,8,9,10,12,15,20,30])for(const low of [15,20,25,28])for(const ramp of [false,true]){
    const q=createAutoQuality(),k={t:0},rows=draw(q,k,(cap,mirror,t)=>t<hitch?ramp?low+(30-low)*t/hitch:low:30,300,{dpr});
    assert.deepEqual([q.cap,q.state().mirrorOff,q.state().level,q.state().noGain,q.note(k.t)],[1.5,false,0,true,false],[dpr,hitch,low,ramp].join(' '));assert.ok(rows.length<=6);
  }
});
test('해상도를 낮추면 빨라지는 기기: 45FPS가 될 때까지만 낮추고 그대로 둔다',()=>{
  // 원래 29.6 → 40.1 → 54.1FPS. 20초 뒤 한 번 올려 보고 느리면 내려온 뒤 멈춘다
  const q=createAutoQuality(),k={t:0},rows=draw(q,k,gpu(6,12.35),600);assert.deepEqual(caps(rows),[1.25,1,1.25,1]);
  assert.deepEqual([q.state().noGain,q.note(k.t)],[false,false]);
  // 47FPS로는 올려 볼 만큼 빠르지 않다
  const p=createAutoQuality(),j={t:0};assert.deepEqual(caps(draw(p,j,cap=>cap>1.25?40:47,300)),[1.25]);
});
test('한 단계로는 티가 안 나는 느린 기기를 일찍 포기하지 않는다',()=>{
  // 30.0 → 31.8 → 33.6 → 35.2FPS: 한 단계마다 10%가 안 되지만 합치면 넘는다
  const slow=gpu(26.8,2.9),q=createAutoQuality(),k={t:0};
  assert.ok(slow(1.25,true)<slow(1.5,true)*1.1&&slow(1,true)<slow(1.25,true)*1.1);
  const rows=draw(q,k,slow,300);assert.deepEqual(rows.map(r=>[r[2],r[3]]),[[1.25,true],[1,true],[.75,true],[1.5,true],[1.5,false],[1,true]],'처음 화질과 한 번 더 견주고 거울도 꺼 본 뒤 얻은 만큼은 남긴다');assert.deepEqual([q.state().noGain,q.note(k.t)],[true,false]);
  // 주사율에 맞춰 30과 60 사이가 없는 기기: 23.0ms → 19.2 → 16.2ms라 두 단계째에 갑자기 60이 된다
  const v=createAutoQuality(),j={t:0},steps=caps(draw(v,j,vsync(gpu(10.5,5.55)),600));assert.deepEqual(steps,[1.25,1,1.25,1]);assert.equal(v.state().noGain,false);
});
test('거울을 꺼도 빨라지지 않으면 다시 켜고, 빨라지면 끈 채로 둔다',()=>{
  const rows=(rear)=>{const q=createAutoQuality(),k={t:0};return [draw(q,k,gpu(18,11,rear),300),q];};
  const [idle,a]=rows(0);assert.deepEqual(idle.map(r=>[r[2],r[3]]),[[1.25,true],[1,true],[.75,true],[.75,false],[1.5,true],[.75,true]]);assert.equal(a.state().noGain,true);
  const [real,b]=rows(8);assert.deepEqual(real.slice(-1).map(r=>[r[1],r[3]]),[['mirror',false]]);assert.deepEqual([b.state().level,b.state().noGain],[4,false]);
});
test('거울만 무거운 기기: 처음 해상도에서 거울만 끄고 둔다',()=>{
  // 검수 재현: 배율 1, 거울을 켜면 28ms(36FPS), 끄면 16.7ms. 20초 빠르면 한 번 켜 보고, 느리면 끈 뒤 다시는 바꾸지 않는다
  for(const dpr of [1,2,3]){
    const q=createAutoQuality(),k={t:0},rear=(cap,mirror)=>mirror?1000/28:60,rows=draw(q,k,rear,90,{dpr});
    assert.deepEqual(rows.slice(dpr===1?1:3).map(r=>r.slice(1)),[['resolution',1.5,true],['mirror',1.5,false],['mirror',1.5,true],['mirror',1.5,false]]);
    assert.deepEqual([q.cap,q.state().mirrorOff,q.state().level,q.state().noGain,q.note(k.t)],[1.5,true,1,false,false]);assert.ok(q.state().recentFps>55);
    assert.deepEqual(draw(q,k,rear,1200,{dpr}),[]);
    q.keepMirror();assert.deepEqual([q.cap,q.state().mirrorOff,q.state().level],[1.5,false,0]);assert.deepEqual(draw(q,k,rear,600,{dpr}),[],'직접 켠 거울은 끄지 않는다');
  }
  // 10%를 넘지 않으면 다시 켠다. 25 → 32FPS처럼 45FPS가 안 돼도 10%를 넘으면 끈 채로 두고 느리다고 알린다
  const a=createAutoQuality(),i={t:0};draw(a,i,(c,m)=>m?30:32.5,200,{dpr:1});assert.deepEqual([a.state().level,a.state().noGain],[0,true]);
  const b=createAutoQuality(),j={t:0};draw(b,j,(c,m)=>m?25:32,200,{dpr:1});assert.deepEqual([b.cap,b.state().mirrorOff,b.state().noGain,b.note(j.t)],[1.5,true,false,true]);
  // 해상도와 거울이 둘 다 도움이 되면 둘 다 낮춘다
  const c=createAutoQuality(),l={t:0};draw(c,l,(cap,m)=>(cap<1.5?30:26)*(m?1:1.2),200);assert.deepEqual([c.cap,c.state().mirrorOff],[1.25,true]);
});
test('거울을 시험하는 동안 사람이 켜면 그대로 두고, 거울이 없는 화면에서는 시험하지 않는다',()=>{
  for(const dpr of [1,3]){const q=createAutoQuality(),k={t:0};while(!q.state().mirrorOff)draw(q,k,(c,m)=>m?30:60,.5,{dpr});q.keepMirror();
    assert.deepEqual([q.cap,q.state().mirrorOff,q.state().noGain],[1.5,false,true]);assert.deepEqual(draw(q,k,(c,m)=>m?30:60,300,{dpr}),[]);}
  const n=createAutoQuality(),i={t:0};assert.deepEqual(draw(n,i,30,300,{dpr:1,hasMirror:false}).map(r=>r[1]),['resolution','resolution']);assert.equal(n.state().mirrorOff,false);
});
test('어떤 기기든 화질을 바꾸는 횟수에 한도가 있다',()=>{
  let seed=1,most=0;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
  for(let n=0;n<200;n++){const q=createAutoQuality(),k={t:0},dpr=1+n%3;let all=0;
    for(let i=0;i<60;i++){const f=15+rnd()*50;all+=draw(q,k,(cap,m)=>f*(1+rnd()*.05)*(m?1:1+rnd()*.4)*(1+(1.5-cap)*rnd()),5+rnd()*30,{dpr}).length;}
    most=Math.max(most,all);assert.deepEqual(draw(q,k,30,60,{dpr}).length+draw(q,k,60,60,{dpr}).length+all<=14,true);}
  assert.ok(most<=12,'가장 많이 바꾼 횟수 '+most);
});
test('잠깐(4~6초) 느린 PC: 20초 빠르면 처음 화질로 돌아오고, 다시 느려진 뒤에는 올리지 않는다',()=>{
  const q=createAutoQuality(),k={t:0};draw(q,k,60,30,{dpr:1});
  assert.equal(draw(q,k,20,6,{dpr:1}).length,1);assert.equal(q.cap,.75);
  const rows=draw(q,k,60,300,{dpr:1});assert.deepEqual(caps(rows),[1.5]);assert.ok(rows[0][0]>=20&&rows[0][0]<=26,'올린 때 '+rows[0][0]+'초');assert.deepEqual([q.state().level,q.note(k.t)],[0,false]);
  draw(q,k,20,6,{dpr:1});assert.equal(q.cap,.75);assert.deepEqual(draw(q,k,60,1200,{dpr:1}),[],'두 번째는 올리지 않는다');
});
test('잠깐 느려지기를 되풀이해도 오르내림이 이어지지 않는다',()=>{
  for(const dpr of [1,2,3]){
    const q=createAutoQuality(),k={t:0};let ups=0,all=0,cap=q.cap;
    for(let i=0;i<60;i++)for(const [fps,sec] of [[30,7],[60,40]])for(const r of draw(q,k,fps,sec,{dpr})){all++;if(r[2]>cap)ups++;cap=r[2];}
    assert.ok(ups<=2&&all<=8,dpr+': 올림 '+ups+', 모두 '+all);
  }
});
test('50·60·120FPS 기기는 처음 화질 그대로다',()=>{
  for(const fps of [46,50,60,120]){const f=createAutoQuality(),c={t:0};assert.deepEqual(draw(f,c,fps,120),[]);assert.deepEqual([f.cap,f.state().level,f.state().noGain,f.note(c.t)],[1.5,0,false,false]);}
  // 평소 50FPS인 기기도 잠깐 느렸다면 돌아온다
  const q=createAutoQuality(),k={t:0};draw(q,k,25,6,{dpr:1});assert.equal(q.cap,.75);assert.deepEqual(caps(draw(q,k,50,120,{dpr:1})),[1.5]);
});
test('잠깐 느린 것, 멈춘 시간, 화면을 숨긴 시간은 세지 않는다',()=>{
  const q=createAutoQuality(),k={t:0};
  for(let i=0;i<20;i++){assert.deepEqual(draw(q,k,60,4.1,{dpr:2}),[]);assert.deepEqual(draw(q,k,30,1.5,{dpr:2}),[]);}
  q.pause();for(let i=0;i<20;i++){draw(q,k,30,2.5,{dpr:2});q.pause();k.t+=9000;}
  for(let i=0;i<5;i++){draw(q,k,60,3,{dpr:2});k.t+=5000;}
  assert.equal(q.cap,1.5);
});
test('이미 끈 거울은 단계로 세지 않는다. 고정 모드는 바꾸지 않는다',()=>{
  const p=createAutoQuality(),j={t:0};assert.deepEqual(caps(draw(p,j,gpu(30,60),40,{dpr:1,hasMirror:false})),[.75,1.5,.75],'다 낮췄는데도 느리면 처음 화질과 한 번 견준다');
  const off=createAutoQuality({enabled:false}),i={t:0};assert.deepEqual(draw(off,i,20,40),[]);assert.equal(off.note(i.t),false);
  assert.deepEqual([QUALITY.caps,QUALITY.gain,QUALITY.raiseMs],[[1.5,1.25,1,.75],1.1,20000]);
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
  const r=qualityReport({endpoint:'online.test',phase:'RACING',connected:true,render:createCadence().read(0),screen:{width:844,height:390,ratio:3,renderWidth:1055,renderHeight:488,mirror:false,level:4,cap:.75,mirrorOff:true,noGain:true,recentFps:41,code:'secret-code',nickname:'secret-name'},
    net:{rttSummary:timing([]),telemetry:tel.sample(0),key:'secret-key'},pred:{rivalSkips:7,rivalMaxSkipM:1.2,rivalJolts:3,rivalJoltFrames:400}});
  assert.deepEqual(r.screen,{widthPx:844,heightPx:390,deviceRatio:3,renderWidth:1055,renderHeight:488,qualityLevel:4,resolutionCap:.75,mirror:false,mirrorAutoOff:true,loweringNoGain:true});
  assert.deepEqual([r.server.droppedMs,r.correction.rivalSkipsOver30cm,r.correction.rivalMaxSkipM,r.correction.rivalJoltOver5cmPercent],[120,7,1.2,.75]);
  assert.equal(JSON.stringify(r).includes('secret'),false);
  const none=qualityReport({render:null,net:{rttSummary:null},phase:'LOBBY'});assert.equal(none.server.droppedMs,null,'옛 서버');assert.equal(none.correction.rivalJoltOver5cmPercent,null,'아직 잰 것이 없다');
});

test('사람이 거울을 켜면 그 뒤로 자동으로 끄지 않는다. 자동으로 끈 상태는 새 화면까지 이어진다',()=>{
  const heavy=gpu(18,11,8),q=createAutoQuality(),k={t:0};draw(q,k,heavy,60);assert.deepEqual([q.state().mirrorOff,q.state().level],[true,4]);
  q.pause();assert.equal(q.state().mirrorOff,true);
  q.keepMirror();assert.deepEqual([q.state().mirrorOff,q.state().level],[false,3]);assert.ok(draw(q,k,heavy,60).every(r=>r[3]));assert.equal(q.state().mirrorOff,false);
  const early=createAutoQuality(),j={t:0};early.keepMirror();assert.ok(draw(early,j,heavy,120).every(r=>r[1]==='resolution'&&r[3]));
  // 거울을 꺼 보는 5초 사이에 켜도 그대로 켜 둔다
  const mid=createAutoQuality(),i={t:0};while(!mid.state().mirrorOff)draw(mid,i,heavy,.5);mid.keepMirror();assert.ok(draw(mid,i,heavy,120).every(r=>r[3]));assert.equal(mid.state().mirrorOff,false);
  // 묶인 기기에서도 직접 켠 거울은 남고 해상도는 돌아온다
  const lock=createAutoQuality(),l={t:0};lock.keepMirror();draw(lock,l,30,60);assert.deepEqual([lock.cap,lock.state().mirrorOff,lock.state().noGain],[1.5,false,true]);
});
