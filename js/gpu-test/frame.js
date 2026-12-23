// Isolated benchmark frame. The game entry never imports this module.
// Actual view3d renderer/HUD, official race-loop/AI, fixed launch seed. An AI
// pilot drives the player car for repeatability (eight real cars, no mock).
import {startView3d} from '../ui/view3d.js';
import {createAiDriver} from '../sim/ai.js';
import {setDriver} from '../sim/race.js';
import {ag07CourseFor} from '../ui/ag07-courses.js';
import {MIRROR} from '../render/3d/rear-mirror.js';
import {scenerySources,createSceneryLoad} from './load.js';
import {summarize,rollingLow,targetMet} from './metrics.js';
const q=new URLSearchParams(location.search),course=q.get('track'),scan=q.get('scan')==='1';
const kind=q.get('kind')||'base', id=q.get('stage')||'base-first';
const startTick=Math.max(0,Math.min(25000,Number(q.get('tick'))||0));
const heat=kind==='heat',duration=heat?600:kind==='base'&&q.get('short')==='1'?10:20;
const restSeconds=!scan&&kind==='combined'&&q.get('rest')==='10'?10:0;
const target={kind,tris:Math.min(8000000,Math.max(0,+q.get('tris')||0)),calls:Math.min(1300,Math.max(0,+q.get('calls')||0)),dpr:Math.min(3,Math.max(0,+q.get('scale')||0))};
if(!ag07CourseFor(course)||!['base','tri','draw','resolution','combined','heat'].includes(kind)||!Number.isInteger(startTick))throw Error('잘못된 그래픽 시험 주소');
const post=(type,data={})=>{if(parent!==window)parent.postMessage({gpuTest:true,type,id,...data},location.origin);};
let ctx,load,world,base=null,totals,ready=false,mode='prepare',warmAt=null,measureAt=null,lastAt=null,startWitness=null;
let samples=[],full=[],all=[],times=[],compute=[],frameCompute=0,minutes=[],minuteSamples=[],minuteCompute=[],minuteFull=[],minuteAll=[],minuteStart=0,scanResolve=null,scanReject=null,scanTimer=null,scanBusy=false,scanShot=false,stopped=false;
let originalRender=null,virtual=0,loadConfigured=false,uploadPrepared=false,firstDraw=null,verifiedArt=false,baseRefreshes=0,restAt=null,restElapsed=0;
function choose(){
  const d=ctx.drive,s=d.selection?.snapshot();
  if(s?.offer){const result=d.confirmSelection({offerId:s.offer.id,cardId:s.offer.candidates[0]});if(!result.ok)throw Error('시험용 증강 선택 실패');return true;}
  return false;
}
function witness(){const d=ctx.drive;return {tick:d.race.tick,s:+d.session.s.toFixed(3),cars:d.race.cars.map(c=>[c.id,c.session.car.x,c.session.car.y,c.session.car.heading,c.session.car.vx,c.session.car.vy]),speed:Math.hypot(d.session.car.vx,d.session.car.vy)};}
async function advanceUntil(done,maxTick=25000){
  const d=ctx.drive;
  while(!done()){
    if(stopped)throw Error('중지');
    if(d.race.tick>=maxTick)throw Error('시험 위치에 도달하지 못했습니다.');
    // Yield between batches. Reset the frame epoch so foreground RAFs cannot
    // accrue tick debt even while the worker prepares the actual race.
    d.show();d.frame(virtual,true);
    for(let i=0;i<180&&!done();i++){
      if(d.selection?.held){choose();d.show();d.frame(virtual,true);}
      virtual+=1000/60;d.frame(virtual,true);
      if(d.race.tick>=maxTick&&!done())throw Error('시험 위치 시간 초과');
    }
    await new Promise(r=>setTimeout(r,0));
  }
  d.show();
}
function metadata(){
  const s=ctx.scene.stats(),gl=ctx.scene.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=String(gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
  return {course,model:s.artDetail?.vehicles?.model,mounted:s.artDetail?.vehicles?.mounted,art:s.art,scenery:s.artDetail?.landscape?.courseScenery??'harbor',
    resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],actualDpr:Math.min(gl.drawingBufferWidth/innerWidth,gl.drawingBufferHeight/innerHeight),rearResolution:[MIRROR.width,MIRROR.height],cockpitTriangles:s.artDetail?.cockpit?.triangles??null,dpr:s.dpr,gpu,software:/swiftshader|llvmpipe|software raster|softpipe/i.test(gpu),rear:s.rearMirror?.ready===true,mirrorFps:s.rearMirror?.fps??null,view:s.view};
}
function waitScan(){
  return new Promise((resolve,reject)=>{
    scanResolve=resolve;scanReject=reject;scanTimer=setTimeout(()=>{scanResolve=scanReject=null;scanTimer=null;reject(Error('후방 미러 갱신 대기 시간 초과 (화면 높이/후방 미러 확인)'));},60000);
  });
}
function dispose(){
  if(stopped)return;
  stopped=true;
  if(scanTimer!==null)clearTimeout(scanTimer);scanTimer=null;scanReject?.(Error('시험 종료'));scanResolve=scanReject=null;
  if(ctx){ctx.stop();const r=ctx.scene.renderer;
    if(originalRender)r.render=originalRender;
    load?.dispose();ctx.scene.disposeDriverAppearance?.();ctx.scene.disposeCourseArt?.();
    const geos=new Set(),mats=new Set(),textures=new Set();
    world?.traverse(o=>{if(o.geometry)geos.add(o.geometry);if(o.material)for(const m of [].concat(o.material)){mats.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});
    for(const g of geos)g.dispose();for(const m of mats)m.dispose();for(const t of textures)t.dispose();
    r.dispose();r.forceContextLoss(); // also frees offscreen mirror target/context
  }
}
function end(status,reason,now=performance.now()){
  if(stopped)return;
  const row={id,status,reason,...summarize(samples,full,all,measureAt===null?0:(now-measureAt)/1000,compute),...metadata(),requested:{...target},restSeconds:restElapsed,start:startWitness,end:witness(),minutes,mixture:load?.counts(true)??null,rawFrames:{intervalMs:samples.map(n=>+n.toFixed(3)),computeMs:compute.map(n=>+n.toFixed(3))}};
  if(!row.mirrorFrames&&base){row.tris=base.tris;row.calls=base.calls;row.calibrationOnly=true;}
  row.targetMet=targetMet(row,target);
  post('done',{row});window.__gpuBenchFrame.result=row;dispose();
}
const benchmark={
  get stopped(){return stopped;},
  async prepare(c){
    ctx=c;const {drive,track,scene}=ctx;
    ctx.canvas.addEventListener('webglcontextlost',()=>{if(!stopped){post('error',{reason:'WebGL 그래픽 메모리/컨텍스트 손실',graphicsLimit:true});dispose();}});
    setDriver(drive.race,drive.carId,createAiDriver(drive.carId,track,{pace:1}),{log:false});
    if(heat)drive.race.laps=30; // isolated duration fixture, never results/season
    choose();drive.show();
    if(!scan){
      post('progress',{phase:'같은 시작 위치 준비 중',remaining:duration+3});
      await advanceUntil(()=>drive.race.tick>=startTick);
      if(kind!=='base'){post('progress',{phase:'혼합 부하 모델 준비 중',remaining:duration+3});load=createSceneryLoad(await scenerySources(),kind);}
    }
    const r=scene.renderer;
    if(target.dpr){const gl=r.getContext(),v=gl.getParameter(gl.MAX_VIEWPORT_DIMS),max=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE),v[0],v[1]);
      if(target.dpr>devicePixelRatio||innerWidth*target.dpr>max||innerHeight*target.dpr>max){post('done',{row:{id,status:'unsupported',reason:'기기 배율/버퍼 한도',requested:{...target}}});dispose();return;}
      if(!restSeconds){r.setPixelRatio(target.dpr);r.setSize(innerWidth,innerHeight,false);}
    }
    originalRender=r.render;
    r.render=function(w,camera){
      const isMain=w.isScene&&camera.isPerspectiveCamera&&r.getRenderTarget()===null;
      if(isMain){
        world=w;
        if(load&&mode!=='rest'&&load.group.parent!==w)w.add(load.group);
        // Feedback adjusts the test-only burden using the previous full
        // mirror frame's actual base. Do not alter normal renderer settings.
        if(load&&base&&mode!=='rest'){load.group.visible=true;
          load.configure(camera,base,target);loadConfigured=true;
          if(!scan&&!uploadPrepared){load.prepareUpload();uploadPrepared=true;}
        }
        else if(load)load.group.visible=false;
      }
      const ret=originalRender.call(r,w,camera);
      if(isMain)load?.finishUpload();
      totals.calls+=r.info.render.calls;totals.tris+=r.info.render.triangles;
      if(w.isScene&&camera.isPerspectiveCamera&&r.getRenderTarget()!==null)totals.rear=true;
      return ret;
    };
    ready=true;mode=scan?'scan':restSeconds?'rest':'warm';post('ready',{meta:metadata()});
  },
  skipFrame(){return scan&&(!scanResolve||scanBusy);},
  beforeFrame(){
    if(stopped||!ready||scan)return false;
    if(mode==='measure'&&ctx.drive.selection?.held)choose();
    return mode==='measure'||mode==='armed';
  },
  computed(ms){frameCompute=ms;},
  beginRender(){totals={calls:0,tris:0,rear:false};load?.begin();},
  afterFrame(now){
    if(stopped||!ready)return;
    const extra=load?.counts(scan)??{calls:0,tris:0,rocks:0};
    if(totals.rear){baseRefreshes++;base={calls:totals.calls-extra.calls,tris:totals.tris-extra.tris};}
    if(scan){
      if(scanResolve&&totals.rear&&!scanBusy){const resolve=scanResolve;clearTimeout(scanTimer);scanTimer=null;scanResolve=scanReject=null;const shot=scanShot?ctx.canvas.toDataURL('image/jpeg',.85):null;scanShot=false;resolve({...metadata(),...witness(),...totals,base,extra,shot});}
      return;
    }
    firstDraw??=now;
    if(!base){if(now-firstDraw>3000)end('error','후방 미러가 실제 갱신되지 않았습니다.',now);return;}
    if(!verifiedArt){
      const m=metadata();
      if(m.art!=='ag07'||m.model!=='race-car'||m.mounted!==8||m.scenery==='fallback'||!m.rear){end('error','공식 새 AG07 8대 그래픽 또는 미러가 준비되지 않았습니다.',now);return;}
      verifiedArt=true;
    }
    if(mode==='rest'){
      // Actual unburdened original-DPR scene and frozen race state.
      // No added meshes or geometry uploads during the ten-second rest.
      restAt??=now;
      const elapsed=(now-restAt)/1000;
      if(!benchmark.progressAt||now-benchmark.progressAt>=250){benchmark.progressAt=now;post('progress',{phase:'기본 장면 휴식',remaining:Math.max(0,restSeconds-elapsed)+3+duration});}
      if(elapsed>=restSeconds){
        restElapsed=elapsed;
        if(target.dpr){const r=ctx.scene.renderer;r.setPixelRatio(target.dpr);r.setSize(innerWidth,innerHeight,false);}
        ctx.scene.resetRearMirror();base=null;baseRefreshes=0;firstDraw=null;mode='warm';
      }
      return;
    }
    if(mode==='warm'){
      // First complete mirror refresh sets the baseline. The next warm frame
      // has real burden in place. The 3 seconds are measured from that frame.
      if(kind!=='base'&&warmAt===null){
        // Cold first-frame LOD and mirror setup can overstate the steady
        // baseline. Only judge feasibility after actual settled refreshes.
        if(!loadConfigured||baseRefreshes<3)return;
        if(totals.rear&&((target.calls&&base.calls>target.calls*1.05)||base.tris>target.tris*1.05)){end('unreachable','기본 장면이 목표보다 무거움',now);return;}
        if(extra.rocks===0&&!targetMet({...totals,...metadata()},target)){
          if(totals.rear)end('unreachable','기본 장면에서 목표를 올릴 수 없음',now);
          return;
        }
      }
      warmAt??=now;post('progress',{phase:'준비 중',remaining:Math.max(0,3-(now-warmAt)/1000)+duration});
      if(now-warmAt>=3000){
        // All stages warm at exactly the same pre-rolled state; the fixed
        // clock opens a fresh epoch at the start of the measured driving.
        startWitness=witness();load?.lock();ctx.drive.show();mode='armed';
      }
      return;
    }
    if(mode==='armed'){
      // Anchor to the first *actual measured* render, not the final warm
      // frame's RAF. No shader/setup interval leaks into the samples.
      mode='measure';measureAt=lastAt=now;minuteStart=now;times=[now];
      post('measuring',{start:startWitness,meta:metadata()});return;
    }
    const dt=now-lastAt;lastAt=now;
    if(dt>2000){end('invalid','프레임 공백 2초 초과 (전화/탭/그래픽 정체 가능)',now);return;}
    if(dt>0){samples.push(dt);compute.push(frameCompute);minuteSamples.push(dt);minuteCompute.push(frameCompute);times.push(now);while(times.length>2&&times[1]<=now-5000)times.shift();all.push({...totals});minuteAll.push({...totals});if(totals.rear){full.push({...totals});minuteFull.push({...totals});}}
    if(heat&&now-measureAt>=(minutes.length+1)*60000){
      const m=summarize(minuteSamples,minuteFull,minuteAll,(now-minuteStart)/1000,minuteCompute);minutes.push({minute:minutes.length+1,...m});minuteSamples=[];minuteCompute=[];minuteFull=[];minuteAll=[];minuteStart=now;
      post('minute',{minutes});
    }
    if(rollingLow(times,now)){end('cut','5초 평균 30 FPS 미만',now);return;}
    if(now-measureAt>=duration*1000){end('complete','',now);return;}
    // A small, throttled UI update rather than a DOM write per render frame.
    if(!benchmark.progressAt||now-benchmark.progressAt>=500){
      benchmark.progressAt=now;post('progress',{phase:'측정 중',remaining:Math.max(0,duration-(now-measureAt)/1000)});
    }
  },
};
window.__gpuBenchFrame={
  get ready(){return ready;},get phase(){return mode;},get timing(){return {warmAt,measureAt,lastAt,samples:samples.length,base,firstDraw,restAt,restElapsed};},get stopped(){return stopped;},get contextReleased(){return stopped&&!!ctx?.scene.renderer.getContext().isContextLost();},result:null,
  async scanAt(fraction,view='tcam'){
    if(!scan||!ready||scanBusy||scanResolve)throw Error('scan unavailable');
    scanBusy=true;
    try{
      const mark=ctx.track.length*fraction;
      await advanceUntil(()=>ctx.drive.session.started&&ctx.drive.session.lap===0&&ctx.drive.session.s>=mark);
      ctx.scene.setView(view);ctx.scene.resetRearMirror();
    }finally{scanBusy=false;}
    return waitScan();
  },
  async sampleLoad(kind,tri,calls,capture=false){
    if(!scan||!ready)throw Error('scan unavailable');
    if(load){load.dispose();load=null;}
    if(kind!=='base')load=createSceneryLoad(await scenerySources(),kind);
    Object.assign(target,{kind,tris:tri,calls});ctx.scene.resetRearMirror();
    // First frame may be a baseline; then repeat full mirror frame with load
    // after feedback. Used only by PC calibration, not the device timing.
    for(let i=0;i<3;i++){await waitScan();ctx.scene.resetRearMirror();}scanShot=capture;
    return waitScan();
  },
  dispose
};
window.addEventListener('pagehide',dispose,{once:true});
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===parent&&e.data?.gpuTest&&e.data?.type==='stop')dispose();});
window.addEventListener('error',e=>post('error',{reason:String(e.message||'그래픽 시험 오류'),graphicsLimit:/webgl|context lost|gpu|out of memory|shader/i.test(String(e.message))}));
try{
  await startView3d({benchmark,raceLoading:null});
  if(!ready&&!stopped)post('error',{reason:window.__agp3d?.snapshot?.().detail??'경기 준비 실패'});
}catch(e){post('error',{reason:String(e.message??e)});dispose();}
