// Actual race entry, AG07 renderer and game cameras under a Pages subpath.
// Only in intercepted TEST modules: stop the live clock once a real frame
// exists and feed common presentation poses. Never write race/session state.
// Captures are the real WebGL canvas (inc. rear feed), not a mock or full HUD.
// With existing Playwright Chromium (optionally set AGP_CHROMIUM):
//   AGP_BG_SECTORS=1 node tests/ag07-background-phase1.check.mjs
//   AGP_BG_MODE=fallback node tests/ag07-background-phase1.check.mjs
//   AGP_BG_MODE=cleanup node tests/ag07-background-phase1.check.mjs
//   node tests/ag07-background-phase1-live.check.mjs
//   python3 tools/ag07-background-contact-sheets.py
// Phase 2: AGP_AERO_PHASE2=1 AGP_COMPARE_BASE=dabd557 AGP_BG_OUT=/tmp/aero2 node tests/ag07-background-phase1.check.mjs aero-field
// Blender models: AGP_AERO_MODELS=1 AGP_AERO_PHASE2=1 AGP_COMPARE_BASE=<#159 head> ... aero-field (budget +8 calls, +20000 triangles)
//   AGP_BG_MODE=before-closeup|after-closeup photographs each airport model; no-models blocks only the model file.
// before / after can be split by ID; compare checks both full sets, and
// before-detail / after-detail only recapture Aero's extra B/C/D approaches.
// Raw screenshots and metrics are outside the application/offline bundle.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {ROOT} from '../tools/app-files.mjs';
import {openSite,deployedVersion,browserArgs} from './helpers/app-site.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const BASE=process.env.AGP_COMPARE_BASE||'2fb9cbdf9adfeb5c9ffb183204eb48df8a57bc60';
const ids=['aero-field','ridge-park','copper-works','salt-run','crescent-bay','red-quarry','lumen-city','glass-gate','meridian-gp','harbor-ring'];
const NEW_SCENERY=new Set(['copper-works','ridge-park','crescent-bay','meridian-gp','lumen-city','aero-field','red-quarry','salt-run','glass-gate']);
const LIMIT=id=>id==='ridge-park'?[280,750000]:[300,800000];   // 리지 파크는 사용자 결정으로 더 엄격하다
const out=resolve(process.env.AGP_BG_OUT||'/tmp/ag07-background-phase1'),mode=process.env.AGP_BG_MODE||'both';
const selection=process.argv.slice(2);assert.ok(selection.every(id=>ids.includes(id))&&['both','before','after','compare','fallback','cleanup','before-detail','after-detail','before-approach','after-approach','before-closeup','after-closeup','no-models'].includes(mode));
const tested=selection.length?selection:ids;
const freshJSON=path=>readFile(path,'utf8').then(JSON.parse);
const phase2=process.env.AGP_AERO_PHASE2==='1',aeroModels=process.env.AGP_AERO_MODELS==='1',control=process.env.AGP_AERO_CONTROL==='1';
if(control)assert.ok(!tested.includes('aero-field'),'control courses must exclude Aero');
const frac=control?[0]:phase2?Array.from({length:24},(_,i)=>i/24):[0,1/6,2/6,3/6,4/6,5/6],cams=control?['tcam']:['cockpit','tcam'];
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,'Test interception anchor: '+a);return s.replace(a,b);};
// Compare actual world-space triangle footprints (including instances and thin
// walls) against every canonical track corridor segment, not just its anchor.
function outsideWalls(T,track,roots,thickness) {
  const grid=new Map(),cell=32;
  const box=ps=>[Math.min(...ps.map(p=>p.x)),Math.min(...ps.map(p=>p.y)),Math.max(...ps.map(p=>p.x)),Math.max(...ps.map(p=>p.y))];
  function visit(b,cb){for(let x=Math.floor(b[0]/cell);x<=Math.floor(b[2]/cell);x++)for(let y=Math.floor(b[1]/cell);y<=Math.floor(b[3]/cell);y++)cb(x*100000+y);}
  function edge(i,side){const u=side*(track.hw[i]+track.grass+thickness);return {x:track.xs[i]-track.ty[i]*u,y:track.ys[i]+track.tx[i]*u};}
  for(let i=0;i<track.count;i++){
    const j=(i+1)%track.count,ps=[edge(i,-1),edge(i,1),edge(j,1),edge(j,-1)],b=box(ps);
    const segment={i,b,ps};visit(b,k=>{if(!grid.has(k))grid.set(k,[]);grid.get(k).push(segment);});
  }
  function separated(polygon,a,b){
    for(let i=0;i<polygon.length;i++){
      const p=polygon[i],q=polygon[(i+1)%polygon.length],nx=q.y-p.y,ny=p.x-q.x;
      if(Math.abs(nx)+Math.abs(ny)<1e-7)continue;
      const ap=a.map(v=>v.x*nx+v.y*ny),bp=b.map(v=>v.x*nx+v.y*ny);
      if(Math.max(...ap)<Math.min(...bp)-1e-6||Math.max(...bp)<Math.min(...ap)-1e-6)return true;
    }
    return false;
  }
  let triangles=0,intersections=0,instances=0;const examples=[];
  const v=new T.Vector3(),inst=new T.Matrix4(),matrix=new T.Matrix4();
  for(const root of roots)root.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry,pos=g.getAttribute('position'),idx=g.index,n=idx?idx.count:pos.count;
    for(let j=0;j<(o.isInstancedMesh?o.count:1);j++){
      instances++;
      if(o.isInstancedMesh){o.getMatrixAt(j,inst);matrix.multiplyMatrices(o.matrixWorld,inst);}else matrix.copy(o.matrixWorld);
      const points=[];for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(matrix);points.push({x:v.x,y:v.z});}
      for(let k=0;k<n;k+=3){
        triangles++;const ps=[0,1,2].map(d=>points[idx?idx.getX(k+d):k+d]),b=box(ps),seen=new Set();let into=null;
        visit(b,key=>{for(const s of (grid.get(key)||[])){if(into||seen.has(s))continue;seen.add(s);
          if(s.b[0]>b[2]||b[0]>s.b[2]||s.b[1]>b[3]||b[1]>s.b[3])continue;
          if(!separated(s.ps,s.ps,ps)&&!separated(ps,s.ps,ps)){into=s;break;}
        }});
        if(into){intersections++;if(examples.length<5)examples.push({object:o.name,instance:j,triangle:k/3,metres:+track.cum[into.i].toFixed(1)});}
      }
    }
  });
  return {triangles,instances,intersections,examples};
}
const api=`
  window.__bgPhase2=${phase2};
  // Browser verification only: never shipped to players.
  window.__bgFixture={
    freeze:false,
    async sample(fraction,kind,stamp,zone=null) {
      if(!st.firstFrameMs)throw Error('Actual first frame required');
      this.freeze=true;
      const t0=performance.now(),trace=x=>{if(window.__bgTrace)console.log('bg paint '+x+' '+Math.round(performance.now()-t0)+' ms');};
      const {poseAt}=await import('../sim/track.js'),T=await import('../../vendor/three/three.module.js');
      const s=track.length*fraction,p=poseAt(track,s);
      this.own={x:p.x,y:p.y,heading:p.heading};
      const longitudinal=[19,45,79,120,-18,-41,-79],side=[-.13,.16,-.12,.15,-.11,.15,-.12];
      this.others=drive.others().map((o,i)=>{const q=poseAt(track,s+longitudinal[i]),u=q.halfWidth*side[i];return {id:o.id,x:q.x-Math.sin(q.heading)*u,y:q.y+Math.cos(q.heading)*u,heading:q.heading,steer:0,roll:0,ghost:false};});
      scene.setView(kind);
      const renderer=scene.renderer,original=renderer.render;
      let mainCamera=null,world=null,passes=0;
      renderer.render=function(sc,camera){passes++;if(sc.isScene&&camera.isPerspectiveCamera&&camera.far>200){world=sc;mainCamera=camera;}return original.call(this,sc,camera);};
      const slot={fps:20,now:stamp,box:{x:13,y:innerHeight-63,width:145,height:48}};
      const gl=renderer.getContext();let dur,stats,shot;
      try{
        // First frame settles stock mirror texture/material state. Count and
        // time the next full update, not a cached rear HUD-only frame.
        scene.frame(0,slot);gl.finish();trace('warm');passes=0;slot.now+=100;
        const t=performance.now();scene.frame(0,slot);gl.finish();dur=performance.now()-t;stats=scene.stats();
        shot=canvas.toDataURL('image/png');trace('png');
      }finally{renderer.render=original;}
      if(!world||!mainCamera)throw Error('Real scene/camera not captured');
      const top=['ag07-common-trackside','ag07-aero-field-landmarks',...(window.__bgPhase2?['ag07-aero-field-phase2']:[])].map(n=>world.getObjectByName(n)).filter(Boolean);
      let hiddenZoneShot;
      if(zone) {
        const batches=world.getObjectByName('ag07-aero-field-landmarks').children;
        const batch=batches.find(m=>m.userData.zoneRanges.some(x=>x.zone===zone));
        const other=batch.userData.zoneRanges.filter(x=>x.zone!==zone);
        if(other.length!==1)throw Error('Unexpected landmark batch layout');
        const geo=batch.geometry,range={...geo.drawRange};
        try{
          geo.setDrawRange(other[0].first,other[0].count);slot.now+=100;
          scene.frame(0,slot);gl.finish();hiddenZoneShot=canvas.toDataURL('image/png');
        }finally{geo.setDrawRange(range.start,range.count);}
      }
      const {WALL}=await import('../render/3d/track-geometry.js');
      this.world=world;
      if(top.length&&!this.siteSHA){
        const {SITES}=await import('../render/3d/ag07-trackside-sites.js');
        const source=JSON.stringify(SITES[window.__agp3d.snapshot().ag07.course]);
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source));
        this.siteSHA=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
      }
      const clearance=this.clearance||=(${outsideWalls.toString()})(T,track,top,WALL.thickness);
      trace('corridor');
      const blockers=[],ray=new T.Raycaster(),v=new T.Vector3(),ndc=new T.Vector3();let checked=0;
      const probe=(tag,x,y,z)=>{
        v.set(x,y,z);ndc.copy(v).project(mainCamera);
        if(Math.abs(ndc.x)>1||Math.abs(ndc.y)>1||ndc.z<0||ndc.z>1)return;
        const d=mainCamera.position.distanceTo(v);if(d<=.01||d>245)return;
        checked++;v.sub(mainCamera.position).normalize();ray.set(mainCamera.position,v);ray.near=.06;ray.far=d-.12;
        const hits=ray.intersectObjects(top,true);if(hits.length)blockers.push({tag,occluder:hits[0].object.name,d:+d.toFixed(1)});
      };
      for(const o of this.others)probe('rival:'+o.id,o.x,.66,o.y);
      // Fixed positions at right/left edge and center of the real driving ribbon.
      for(const ahead of [8,15,30,55,80,120]){const q=poseAt(track,s+ahead);for(const u of [-.88,0,.88])probe('road:'+ahead+':'+u,q.x-Math.sin(q.heading)*q.halfWidth*u,.12,q.y+Math.cos(q.heading)*q.halfWidth*u);}
      for(let k=0;k<track.count;k++){
        const curve=track.curvature,prev=(k-1+track.count)%track.count,next=(k+1)%track.count;
        if(Math.abs(curve[k])<.006||Math.abs(curve[k])<Math.abs(curve[prev])||Math.abs(curve[k])<=Math.abs(curve[next]))continue;
        const u=Math.sign(curve[k])*track.hw[k]*.88;probe('apex:'+k,track.xs[k]-track.ty[k]*u,.10,track.ys[k]+track.tx[k]*u);
      }
      const face=world.getObjectByName('ag07-distance-board-numbers');
      if(face){const pos=face.geometry.getAttribute('position'),center=new T.Vector3(),pt=new T.Vector3();
        for(let k=0;k+3<pos.count;k+=4){center.set(0,0,0);for(let j=0;j<4;j++)center.add(pt.fromBufferAttribute(pos,k+j));center.multiplyScalar(.25).applyMatrix4(face.matrixWorld);probe('board:'+k/4,center.x,center.y,center.z);}}
      trace('rays');const rear=stats.rearMirror;
      return {shot,hiddenZoneShot,record:{fraction,s:+s.toFixed(4),cameraKind:kind,camera:stats.camera,art:stats.art,
        readyFirstFrameMs:st.firstFrameMs,scenery:stats.artDetail.landscape.courseScenery??'harbor',
        cars:stats.artDetail.vehicles.mounted,wheels:stats.artDetail.vehicles.highWheels+stats.artDetail.vehicles.nearWheels+stats.artDetail.vehicles.farWheels,
        mainCalls:stats.calls,mainTriangles:stats.triangles,rearUpdated:rear?.updated,rearCalls:rear?.extraCalls,rearTriangles:rear?.extraTriangles,
        calls:stats.calls+rear.extraCalls,triangles:stats.triangles+rear.extraTriangles,passCount:passes,
        textures:stats.memory.textures,geometries:stats.memory.geometries,programs:stats.memory.programs,
        renderFinishMs:+dur.toFixed(2),checked,blockers,clearance,siteSHA:this.siteSHA??null,phaseRoots:top.map(o=>o.name),sky:!!world.getObjectByName('ag07-cloud-dome'),marks:stats.artDetail.landscape.brakingDistance??null}};
    },
    // Model photographs: the live scene and its light, a free camera, no HUD.
    async closeup(s,lat,yaw,pitch,dist,aim) {
      const {poseAt}=await import('../sim/track.js'),T=await import('../../vendor/three/three.module.js'),p=poseAt(track,s),r=scene.renderer;
      const at=new T.Vector3(p.x-Math.sin(p.heading)*lat,aim,p.y+Math.cos(p.heading)*lat),a=p.heading+yaw*Math.PI/180,q=pitch*Math.PI/180;
      const cam=new T.PerspectiveCamera(38,innerWidth/innerHeight,.3,2500);
      cam.position.set(at.x-Math.cos(a)*Math.cos(q)*dist,at.y+Math.sin(q)*dist,at.z-Math.sin(a)*Math.cos(q)*dist);cam.lookAt(at);
      r.setRenderTarget(null);r.setScissorTest(false);r.setViewport(0,0,innerWidth,innerHeight);r.render(this.world,cam);return canvas.toDataURL('image/png');
    },
    async signalProbe() {
      // Render launch tick 3 using the actual race's signal configuration. The
      // frozen pose series never advances/writes the official race state.
      const {lightsAt}=await import('../sim/race.js');
      const race=drive.race,L=race.lights,actual=drive.raceInfo();
      const at=L.firstTick+2*L.gapTicks,lights=lightsAt(race,at);
      updateLights({...actual,tick:at,lights});
      const box=document.querySelector('#view3d-lights'),dots=[...box.querySelectorAll('.dot.on')];
      const original=box.style.pointerEvents;box.style.pointerEvents='auto';
      const visible=dots.map(el=>{
        const rect=el.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
        const stack=document.elementsFromPoint(x,y);
        const ix=stack.findIndex(e=>box.contains(e)),canvasIx=stack.indexOf(canvas);
        return rect.width>0&&rect.height>0&&ix===0&&(canvasIx<0||ix<canvasIx);
      });
      box.style.pointerEvents=original;updateLights(actual);
      return {expected:lights.lit,visible};
    },
    armTeardown() {
      const world=this.world,renderer=scene.renderer,resources=new Set();
      const names=['ag07-common-trackside','ag07-aero-field-landmarks','ag07-cloud-dome',...(window.__bgPhase2?['ag07-aero-field-phase2']:[])];
      for(const key of names){
        const root=world.getObjectByName(key);
        if(!root)throw Error('Missing art while arming teardown: '+key);
        root.traverse(m=>{
          if(!m.isMesh)return;
          if(m.isInstancedMesh)resources.add(m);
          resources.add(m.geometry);
          const mats=Array.isArray(m.material)?m.material:[m.material];
          for(const mat of mats){
            resources.add(mat);
            for(const x of Object.values(mat))if(x?.isTexture)resources.add(x);
          }
        });
      }
      if(window.__bgSurfaceTextures?.length!==4)throw Error('Surface texture audit');
      resources.add(world.background);
      for(const t of window.__bgSurfaceTextures)resources.add(t);
      const counts=new Map([...resources].map(r=>[r,0])),memory=()=>({...renderer.info.memory});
      for(const r of resources)r.addEventListener('dispose',()=>counts.set(r,counts.get(r)+1));
      const before=memory();
      window.addEventListener('pagehide',e=>{
        // Production's earlier pagehide handler must run FIRST. Repeating its
        // public disposal afterward checks idempotence; it cannot mask a miss.
        const first=[...counts.values()],after=memory();
        scene.disposeCourseArt();
        sessionStorage.setItem('__bgCleanupProof',JSON.stringify({trusted:e.isTrusted,persisted:e.persisted,
          namesGone:names.every(k=>!world.getObjectByName(k)),before,after,
          resources:counts.size,missed:first.filter(x=>x===0).length,duplicates:first.filter(x=>x>1).length,
          idempotent:[...counts.values()].every((x,i)=>x===first[i])}));
      },{once:true});
    }
  };
`;
// [name, metres, lateral, camera yaw from the driving direction, pitch, distance, aim height]
const CLOSEUPS=[['airliner',1285,55,20,12,50,3],['airliner-runway',345,-54,-12,9,62,4],['hangar-open',1805,-48,-22,9,62,6],['hangar-closed',1935,-53,-20,10,62,6],
 ['terminal',930,-48,-28,10,62,6],['terminal-bridge',930,-48,-24,7,36,5],['tower',676,-49,-20,3,58,11],['radar',2070,-48,-15,5,44,9],['fuel-truck',1500,-29,-20,14,17,1.2],
 ['apron',1420,55,8,14,130,2],['maintenance',1860,-46,-6,13,130,2]];
async function run(label,{fallback=false,cleanup=false,detail=false,approach=false,closeup=false,noModels=false}={}){
 const version=label==='before'?deployedVersion(BASE):{root:ROOT},site=await openSite(version);
 const source=label==='before'?BASE:execFileSync('git',['-C',ROOT,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const H=createHash('sha256');
 for(const file of ['ag07-pack','ag07-course-art','ag07-race-surfaces','ag07-trackside-kit','ag07-trackside-sites','ag07-aero-field-scenery',...(phase2?['ag07-aero-field-phase2','ag07-aero-field-models']:[])]){
   H.update(file+'\n');try{H.update(await readFile(join(version.root,'js/render/3d/'+file+'.js')));}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 const artSHA256=H.digest('hex');
 const browser=await chromium.launch(browserArgs),ctx=await browser.newContext({viewport:closeup?{width:960,height:540}:{width:640,height:360},deviceScaleFactor:1,reducedMotion:'reduce'});
 try{
  const dir=join(out,label);await mkdir(dir,{recursive:true});
  // Preserve a single browser cache and renderer configuration per revision.
  const unload=[];
  for(const id of (cleanup?Array(3).fill('aero-field'):fallback||detail||approach||closeup||noModels?['aero-field']:tested)){
    // Optional lab scheduler: an external job can reserve the *next* GPU slot.
    // Never alters a page wait, measured startup, frame or timeout.
    const stamp=Number(await readFile(join(out,'.next-scene-not-before'),'utf8').catch(()=>0));
    if(stamp>Date.now())await new Promise(r=>setTimeout(r,Math.min(180000,stamp-Date.now())));
    const page=await ctx.newPage(),errs=[];page.setDefaultTimeout(120000);
    let probing=false;const watch=process.env.AGP_BG_TRACE&&setInterval(async()=>{
      if(probing)return;probing=true;
      try{console.log(label,id,'state',await page.evaluate(()=>({state:window.__agp3d?.snapshot().status,first:window.__agp3d?.snapshot().firstFrameMs,fixture:!!window.__bgFixture,url:location.pathname,dom:document.readyState,last:performance.getEntriesByType('resource').at(-1)?.name.split('/').slice(-2).join('/'),txt:document.querySelector('#view3d-msg')?.textContent?.slice(0,210)})));}catch{}finally{probing=false;}
    },5000);
    try{
      page.on('pageerror',e=>{errs.push(e.message);console.error(id,'pageerror:',e.message);});
      page.on('console',m=>{if(process.env.AGP_BG_TRACE&&m.text().startsWith('bg paint'))console.log(id,m.text());if(/THREE.WebGLProgram: Shader Error|VALIDATE_STATUS false/.test(m.text())){errs.push(m.text());console.error(id,m.text());}});
      if(cleanup)await page.route('**/js/render/3d/ag07-race-surfaces.js*',async r=>{
        const response=await r.fetch(),code=await response.text(),anchor='const textures=[grain,ink,groundTab,clouds.texture];';
        await r.fulfill({response,body:once(code,anchor,anchor+'window.__bgSurfaceTextures=textures;')});
      });
      await page.route('**/js/ui/view3d.js*',async route=>{
        const response=await route.fetch();let src=await response.text();
        src=once(src,'  const resize = () => {',api+'\n  const resize = () => {');
        src=once(src,'const a = drive.poses().alpha;\n          //', 'if(window.__bgFixture?.others)return window.__bgFixture.others;\n          const a = drive.poses().alpha;\n          //');
        src=once(src,'const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);','if(window.__bgFixture?.own)return window.__bgFixture.own;\n          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);');
        src=once(src,'  function loop(now) {','  function loop(now) {\n    if(window.__bgFixture&&(window.__bgFixture.freeze||st.firstFrameMs!==null)){raf=0;return;}');
        await route.fulfill({response,body:src});
      });
      if(noModels)await page.route('**/art/ag07/aero-field-models.glb',r=>r.abort());
      if(fallback)await page.route('**/art/ag07/courses/'+id+'.glb',r=>r.abort());
      if(process.env.AGP_BG_TRACE)console.log(label,id,'navigate');
      await page.goto(site.url+'?view=3d&race=1&art=ag07&track='+id+'&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
      if(process.env.AGP_BG_TRACE)console.log(label,id,'document ready');
      await page.waitForFunction(()=>{const s=window.__agp3d?.snapshot();return (s?.firstFrameMs!=null&&window.__bgFixture)||s?.status==='failed';});
      assert.equal(await page.evaluate(()=>__agp3d.snapshot().status),'running',JSON.stringify(errs));
      console.log(label,id,'actual first frame ready');
      if(process.env.AGP_BG_TRACE)await page.evaluate(()=>window.__bgTrace=true);
      const rows=[];
      for(const [i,f] of (detail||approach?[]:fallback||cleanup||closeup||noModels?[0]:frac).entries())for(const [j,kind] of (fallback||cleanup||closeup||noModels?['cockpit']:cams).entries()){
        if(process.env.AGP_BG_TRACE)console.log(label,id,'sample',i,kind);
        const mask=label==='after'&&i===0&&id==='aero-field'&&!!process.env.AGP_BG_SECTORS;
        if(phase2&&id==='aero-field'&&kind==='cockpit'&&i%4!==0)continue;
        const {shot,record,hiddenZoneShot}=await page.evaluate(([f,k,stamp,zone])=>window.__bgFixture.sample(f,k,stamp,zone),[f,kind,10000+(2*i+j)*1000,mask?'A':null]);
        if(hiddenZoneShot)await writeFile(join(dir,'hide-A-'+kind+'.png'),Buffer.from(hiddenZoneShot.split(',')[1],'base64'));
        assert.equal(record.cars,8);assert.equal(record.wheels,32);assert.ok(record.rearUpdated);assert.equal(record.passCount,3);
        assert.ok(record.triangles>1000&&record.mainCalls>0&&record.rearCalls>0&&record.textures>0);
        const tag=id+'-'+i+'-'+kind,buf=Buffer.from(shot.split(',')[1],'base64');
        record.png=createHash('sha256').update(buf).digest('hex');record.name=tag;record.source=source;record.artSHA256=artSHA256;rows.push(record);
        await writeFile(join(dir,tag+'.png'),buf);
      }
      // Supplemental seat-height approach to Aero districts B/C/D. A at 0 m
      // already exists in the canonical comparison. Never replace the six positions.
      if(id==='aero-field'&&(detail||(!cleanup&&!fallback&&process.env.AGP_BG_SECTORS))){
        const sectors=[];const length=await page.evaluate(()=>__agp3d.snapshot().track.length);
        for(const [k,s] of [490,1190,1970].entries())for(const [j,cam] of cams.entries()){
          const zone=['B','C','D'][k],mask=label==='after';
          const {shot,record,hiddenZoneShot}=await page.evaluate(([f,cam,t,z])=>window.__bgFixture.sample(f,cam,t,z),[s/length,cam,30000+k*2000+j*1000,mask?zone:null]);
          if(hiddenZoneShot)await writeFile(join(dir,'hide-'+zone+'-'+cam+'.png'),Buffer.from(hiddenZoneShot.split(',')[1],'base64'));
          assert.equal(record.passCount,3);assert.equal(record.cars,8);
          const name='landmark-'+['B','C','D'][k]+'-'+cam;
          const bytes=Buffer.from(shot.split(',')[1],'base64');
          record.name=name;record.png=createHash('sha256').update(bytes).digest('hex');sectors.push(record);
          await writeFile(join(dir,name+'.png'),bytes);
        }
        await writeFile(join(dir,'landmarks.json'),JSON.stringify(sectors,null,2)+'\n');
      }
      // Added approach series, independent of both the six common sample poses
      // and the original district anchors. Three samples span 40 m; do not call
      // sparse samples continuous visibility or use a hidden/off-axis camera.
      if(approach){
        const metrics=[],length=await page.evaluate(()=>__agp3d.snapshot().track.length);
        for(const gap of [20,0,40])for(const [zone,start] of [['B',450],['C',1220],['D',2035]])for(const cam of cams){
          const s=start+gap,tag='approach-'+zone+'-'+s+'-'+cam,mask=label==='after';
          const {shot,hiddenZoneShot,record}=await page.evaluate(([f,cam,t,z])=>window.__bgFixture.sample(f,cam,t,z),[s/length,cam,80000+metrics.length*1000,mask?zone:null]);
          assert.equal(record.passCount,3);assert.equal(record.cars,8);
          await writeFile(join(dir,tag+'.png'),Buffer.from(shot.split(',')[1],'base64'));
          if(hiddenZoneShot)await writeFile(join(dir,'hide-'+tag+'.png'),Buffer.from(hiddenZoneShot.split(',')[1],'base64'));
          metrics.push({name:tag,zone,metres:s,source,artSHA256,cameraKind:cam,rays:record.checked,blockers:record.blockers});
        }
        await writeFile(join(dir,'approaches.json'),JSON.stringify(metrics,null,2)+'\n');
      }
      if(closeup)for(const [name,...view] of CLOSEUPS)await writeFile(join(dir,'closeup-'+name+'.png'),Buffer.from((await page.evaluate(v=>window.__bgFixture.closeup(...v),view)).split(',')[1],'base64'));
      if(noModels){
        assert.equal(rows[0].scenery,'ready');assert.ok(rows[0].phaseRoots.includes('ag07-aero-field-phase2'));
        assert.deepEqual(await page.evaluate(()=>window.__bgFixture.world.getObjectByName('ag07-aero-field-phase2').children.map(o=>o.name)),Array.from({length:8},(_,i)=>'ag07-aero2-district-'+i));
      }
      if(fallback){
        assert.equal(rows[0].scenery,'fallback');assert.equal(await page.evaluate(()=>__agp3d.snapshot().ag07.course),id);
        assert.deepEqual(rows[0].phaseRoots,[]);assert.equal(rows[0].sky,true);
        const length=await page.evaluate(async()=>{const {buildTrack}=await import('./js/sim/track.js');return buildTrack((await (await fetch('./data/ag07-courses.json')).json()).tracks['aero-field']).length;});
        assert.equal(await page.evaluate(()=>__agp3d.snapshot().track.length),length);
      }
      if(cleanup){
        const overlay=page.locator('#race-augment-overlay');
        if(await overlay.isVisible()){await overlay.locator('.card').first().click();await overlay.locator('#confirm').click();}
        const launch=await page.evaluate(()=>window.__bgFixture.signalProbe());
        assert.deepEqual(launch,{expected:3,visible:[true,true,true]},'all three active start lights paint above the game canvas');
        await page.evaluate(()=>window.__bgFixture.armTeardown());
        await page.goto(site.url+'data/patch-notes.json',{waitUntil:'domcontentloaded'});
        const u=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('__bgCleanupProof')));
        assert.ok(u?.trusted&&!u.persisted&&u.namesGone&&u.idempotent,JSON.stringify(u));
        assert.equal(u.missed,0,JSON.stringify(u));assert.equal(u.duplicates,0,JSON.stringify(u));assert.ok(u.resources>12);
        assert.ok(u.after.textures<u.before.textures&&u.after.geometries<u.before.geometries,JSON.stringify(u));
        unload.push(u);
      }
      assert.deepEqual(errs,[]);if(!detail&&!approach&&!closeup)await writeFile(join(dir,id+'.json'),JSON.stringify(rows,null,2)+'\n');
      console.log(label,id,rows.length,'primary frames, first',rows.length?Math.round(rows[0].readyFirstFrameMs)+'ms':'(detail only)');
    }catch(error){console.error('capture failed:',id,await page.evaluate(()=>({status:window.__agp3d?.snapshot().status,message:document.querySelector('#view3d-msg')?.textContent,fixture:!!window.__bgFixture})).catch(()=>null),errs);throw error;}finally{if(watch)clearInterval(watch);await page.close();}
  }
  if(cleanup){assert.equal(unload.length,3);assert.equal(new Set(unload.map(u=>u.resources)).size,1,'same owned resource set in all three visits');await writeFile(join(dir,'cleanup.json'),JSON.stringify(unload,null,2)+'\n');console.log('PASS 3 real non-BFCache navigations',JSON.stringify(unload));}
 }finally{await browser.close();site.close();version.remove?.();}
}
async function compare(){
 let count=0,nonHarbor=0,unchangedHarbor=0,highestCall=-Infinity,highestTri=-Infinity;const byCourse={};
 for(const id of tested){
  const [a,b]=await Promise.all(['before','after'].map(x=>freshJSON(join(out,x,id+'.json'))));
  const values=[];assert.equal(a.length,12);assert.equal(b.length,12);
  const source=b[0].source;
  assert.match(source,/^[0-9a-f]{40}$/);
  assert.ok(b.every(row=>row.source===source));
  let matchedSites=null;
  if(id!=='harbor-ring'){
    // Unaffected courses may have already been photographed before a different
    // course's placement fix. Keep the true capture revision; prove equivalence
    // rather than relabelling older pixels with the new revision.
    const sitesPath='js/render/3d/ag07-trackside-sites.js';
    const atCapture=execFileSync('git',['-C',ROOT,'show',source+':'+sitesPath],{encoding:'utf8'});
    const live=(await readFile(join(ROOT,sitesPath),'utf8'));
    const line=t=>t.split('\n').find(s=>s.startsWith(" '"+id+"':"));
    assert.ok(line(live));assert.equal(line(atCapture),line(live),'Stale course placement; recapture '+id);
    const rest=execFileSync('git',['-C',ROOT,'diff',source,'--name-only','--','js/render/3d',':!'+sitesPath],{encoding:'utf8'}).trim();
    assert.equal(rest,'','Rendering source changed; recapture '+id);
    const {SITES}=await import('../js/render/3d/ag07-trackside-sites.js');
    matchedSites=createHash('sha256').update(JSON.stringify(SITES[id])).digest('hex');
    if(b.some(r=>r.siteSHA))assert.ok(b.every(r=>r.siteSHA===matchedSites),'Browser used stale layout: '+id);
  }
  for(let i=0;i<12;i++){
   const x=a[i],y=b[i];assert.deepEqual([x.fraction,x.cameraKind,x.camera,x.name],[y.fraction,y.cameraKind,y.camera,y.name]);
   assert.equal(y.clearance.intersections,0,JSON.stringify(y.clearance));assert.deepEqual(x.marks,y.marks);assert.equal(x.passCount,y.passCount);
   const dc=y.calls-x.calls,dt=y.triangles-x.triangles;highestCall=Math.max(highestCall,dc);highestTri=Math.max(highestTri,dt);
   // Courses with new scenery: absolute frame budget set by the user (Copper Works, then the eight of v0.2.81), 8 cars and rear mirror included. Others keep the growth budget.
   assert.ok(NEW_SCENERY.has(id)?y.calls<=LIMIT(id)[0]&&y.triangles<=LIMIT(id)[1]:dc<=25&&dt<=60000,id+' budget '+JSON.stringify({dc,dt,calls:y.calls,triangles:y.triangles}));assert.deepEqual(y.blockers,[],y.name+' visual obstruction');
   if(id==='harbor-ring'){assert.equal(x.png,y.png,'Harbor pixels: '+x.name);assert.equal(dc,0);assert.equal(dt,0);unchangedHarbor++;}
   else {assert.notEqual(y.png,x.png,'unchanged target screenshot: '+y.name);assert.deepEqual(y.phaseRoots,id==='aero-field'?['ag07-common-trackside','ag07-aero-field-landmarks']:['ag07-common-trackside']);assert.equal(y.sky,true);nonHarbor++;}
   values.push({name:x.name,dc,dt,beforeCalls:x.calls,afterCalls:y.calls,beforeTri:x.triangles,afterTri:y.triangles,
     textures:[x.textures,y.textures],finishMs:[x.renderFinishMs,y.renderFinishMs],sightRays:y.checked,paths:['before/'+x.name+'.png','after/'+y.name+'.png'],pngChanged:x.png!==y.png});count++;
  }
  byCourse[id]={actualCaptureCommit:source,matchedSites,firstFrameMs:[a[0].readyFirstFrameMs,b[0].readyFirstFrameMs],views:values};
 }
 const report={base:BASE,viewport:[640,360],fractions:frac,cameras:cams,format:'3D canvas + actual rear mirror; input/physics replay and native HUD screenshots separate',count,nonHarbor,unchangedHarbor,highestCall,highestTri,byCourse};
 await writeFile(join(out,(tested.length===ids.length?'comparison':'comparison-'+tested.join('-'))+'.json'),JSON.stringify(report,null,2)+'\n');console.log('PASS',JSON.stringify({count,nonHarbor,unchangedHarbor,highestCall,highestTri}));
}
if(mode==='both'||mode==='before')await run('before');
if(mode==='both'||mode==='after')await run('after');
if(mode==='fallback')await run('blocked',{fallback:true});
if(mode==='cleanup')await run('cleanup',{cleanup:true});
if(mode==='no-models')await run('no-models',{noModels:true});
if(mode.endsWith('-closeup'))await run(mode.split('-')[0],{closeup:true});
if(mode.endsWith('-detail'))await run(mode.split('-')[0],{detail:true});
if(mode.endsWith('-approach'))await run(mode.split('-')[0],{approach:true});
async function compareAero2(){
  const [a,b]=await Promise.all(['before','after'].map(d=>freshJSON(join(out,d,'aero-field.json'))));
  assert.equal(a.length,30);assert.equal(b.length,30);
  const views=a.map((x,i)=>{const y=b[i];assert.deepEqual([x.fraction,x.cameraKind,x.camera,x.name,x.marks,x.passCount],[y.fraction,y.cameraKind,y.camera,y.name,y.marks,y.passCount]);
    assert.equal(y.clearance.intersections,0,JSON.stringify(y.clearance));assert.deepEqual(y.blockers,[],y.name+' obstruction');
    const dc=y.calls-x.calls,dt=y.triangles-x.triangles;
    assert.ok(aeroModels?dc<=8&&dt<=20000:dc<=15&&dt<=40000,y.name+' drawing budget: '+JSON.stringify({dc,dt}));
    return {name:x.name,metres:x.s,camera:x.cameraKind,beforeCalls:x.calls,afterCalls:y.calls,beforeTriangles:x.triangles,afterTriangles:y.triangles,dc,dt,sightRays:y.checked,changed:x.png!==y.png};
  });
  const report={base:BASE,viewport:[640,360],count:views.length,maxCalls:Math.max(...views.map(v=>v.dc)),maxTriangles:Math.max(...views.map(v=>v.dt)),rays:views.reduce((n,v)=>n+v.sightRays,0),clearance:b[0].clearance,views};
  await writeFile(join(out,'comparison-aero2.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS Aero Phase 2:',JSON.stringify(report));
}
async function compareControl(){
  const proof=[];
  for(const id of tested){const [a,b]=await Promise.all(['before','after'].map(d=>freshJSON(join(out,d,id+'.json'))));
    assert.equal(a.length,1);assert.equal(b.length,1);
    for(const k of ['png','calls','triangles','textures','geometries','camera','marks','phaseRoots'])assert.deepEqual(a[0][k],b[0][k],id+' '+k);
    proof.push({id,png:a[0].png,calls:a[0].calls,triangles:a[0].triangles,textures:a[0].textures});
  }
  await writeFile(join(out,'other-courses.json'),JSON.stringify(proof,null,2)+'\n');
  console.log('PASS other courses byte-identical:',proof.map(p=>p.id).join(', '));
}
if(mode==='both'||mode==='compare')await (control?compareControl():phase2?compareAero2():compare());
