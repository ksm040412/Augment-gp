// 레이싱카 전후 사진·성능 재기 (개발용). 실제 8대 경기 화면에서 차를 정해진 자리에 세운다.
//   node tools/race-car-models/shoot.mjs photo 폴더 [--base 커밋] [--track 코스] [--only 이름,이름] [--size 1194x834] [--s 40] [--helmets]
//   node tools/race-car-models/shoot.mjs lap 파일.json [--base 커밋] [--track copper-works] [--step 10]
//   node tools/race-car-models/shoot.mjs sight 파일.json [--base 커밋] [--track 코스] [--step 200]
// lap 은 GPU 그리기만 건너뛰고 three.js 가 센 삼각형·그리기 횟수를, sight 는 내 차가 가리는 화면 픽셀 수를 적는다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {openSite,deployedVersion,browserArgs} from '../../tests/helpers/app-site.mjs';
import {ROOT} from '../app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [mode,out,...rest]=process.argv.slice(2),opt=n=>{const i=rest.indexOf('--'+n);return i<0?null:rest[i+1]??'';},has=n=>rest.includes('--'+n);
const L=4.94,PARK=[-300,-320,-340,-360,-380,-400,-420];              // 앞뒤 길이, 화면 밖 자리
const ahead=(gap,side=0)=>({others:[[gap+L,side]],far:true});
// cam: 내 차 기준 [앞, 위, 오른쪽] 두 점(눈, 보는 곳)과 화각. to 가 있으면 그 상대 차 기준.
export const SHOTS={
  tcam:{k:'t'},'tcam-steer':{k:'t',steer:1},cockpit:{k:'c'},'cockpit-steer':{k:'c',steer:-.8},
  'gap-3':{k:'c',...ahead(3)},'gap-8':{k:'c',...ahead(8)},'gap-20':{k:'c',...ahead(20)},'gap-50':{k:'c',...ahead(50)},
  'gap-3t':{k:'t',...ahead(3)},'gap-8t':{k:'t',...ahead(8)},'gap-20t':{k:'t',...ahead(20)},
  'rival-rear':{k:'t',...ahead(3),cam:[-5.2,1.15,-.9,-1.7,.5,0,38],to:0},
  'rival-3q':{k:'t',...ahead(3),cam:[-4.6,1.3,2.6,-1.2,.45,0,38],to:0},
  'rival-side':{k:'t',...ahead(3),cam:[.2,.9,5,0,.45,0,50],to:0},
  'own-3q':{k:'t',...ahead(400),cam:[4.1,1.5,3.2,.2,.45,0,40]},'own-rear':{k:'t',...ahead(400),cam:[-4.3,1.5,2.4,-.6,.45,0,40]},
  'own-side':{k:'t',...ahead(400),cam:[.1,.9,4.6,0,.45,0,50]},
  'helmet-rear':{k:'t',...ahead(400),cam:[-.75,1.42,.0,-.02,1.03,0,30]},'helmet-3q':{k:'t',...ahead(400),cam:[-.6,1.35,.55,-.02,1.03,0,30]},
  wheel:{k:'t',...ahead(400),cam:[2.05,.75,2.1,1.5,.32,.8,32]},'wheel-rear':{k:'t',...ahead(400),cam:[-2.1,.75,2.1,-1.5,.32,.8,32]},
  // 약 300km/h 로 도는 바퀴 두 프레임 연속: 두 장이 거의 같아야 깜빡이지 않는다.
  'wheel-mid':{k:'t',...ahead(400),cam:[2.05,.75,2.1,1.5,.32,.8,32],spin:4},'wheel-fast':{k:'t',...ahead(400),cam:[2.05,.75,2.1,1.5,.32,.8,32],spin:16},'wheel-fast2':{k:'t',...ahead(400),cam:[2.05,.75,2.1,1.5,.32,.8,32],spin:17},
  grid:{k:'t',others:[[8,-3],[16,3],[24,-3],[32,3],[40,-3],[48,3],[56,-3]]},
  teams:{k:'t',others:[[10,-5.4],[10,-1.8],[10,1.8],[10,5.4],[17,-3.6],[17,0],[17,3.6]],cam:[-1.5,4.2,0,12,.3,0,50]},
  'teams-far':{k:'t',others:[[60,-5.4],[60,-1.8],[60,1.8],[60,5.4],[70,-3.6],[70,0],[70,3.6]],cam:[4,2.2,0,60,.5,0,18]},
};
const api=`
  window.__fx={freeze:false,async at(q){
    this.freeze=true;const {poseAt}=await import('../sim/track.js'),p=poseAt(track,q.s);
    const put=(d,u)=>{const o=poseAt(track,((q.s+d)%track.length+track.length)%track.length);return {x:o.x-Math.sin(o.heading)*u,y:o.y+Math.cos(o.heading)*u,heading:o.heading};};
    this.own={x:p.x,y:p.y,heading:p.heading};this.steer=q.steer??0;this.roll=(q.roll??0);
    const row=q.others??[];this.others=drive.others().map((o,i)=>({id:o.id,...put(...(row[i]??[${JSON.stringify(PARK)}[i],0])),steer:0,roll:this.roll,ghost:false}));
    scene.setView(q.k==='c'?'cockpit':'tcam');scene.setWheelSteer(q.k==='c'?this.steer:null);
    const r=scene.renderer,gl=r.getContext();
    if(q.dry&&!this.dry){this.dry=1;for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{};}
    if(!this.hook){this.hook=1;const o=r.render;r.render=function(sc,c){const v=window.__fx.cam;
      if(sc.isScene&&c.far>200&&v){const h=v.at.heading,w=(f,u,z)=>[v.at.x+f*Math.cos(h)-z*Math.sin(h),u,v.at.y+f*Math.sin(h)+z*Math.cos(h)],m=v.cam;
        c.fov=m[6];c.near=.05;c.updateProjectionMatrix();c.position.set(...w(m[0],m[1],m[2]));c.lookAt(...w(m[3],m[4],m[5]));}
      return o.call(this,sc,c);};}
    this.cam=q.cam?{cam:q.cam,at:q.to===undefined?this.own:this.others[q.to]}:null;
    const slot={fps:20,now:this.t=(this.t??1e4)+1000,box:{x:13,y:innerHeight-63,width:145,height:48}};
    if(q.hide!==undefined)scene.setTestHide({car:q.hide,wheel:q.hide});
    scene.frame(0,slot);
    for(let i=0;i<(q.spin??0);i++){this.roll+=1.39;for(const o of this.others)o.roll=this.roll;slot.now+=16.7;scene.frame(.0167,slot);}
    if(!q.spin){slot.now+=100;scene.frame(0,slot);}const n=scene.stats(),m=n.rearMirror;
    let pixels=null;
    if(q.pixels){const W=gl.drawingBufferWidth,H=gl.drawingBufferHeight;pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);this.last=pixels;}
    return {calls:n.calls+m.extraCalls,tris:n.triangles+m.extraTriangles,mc:m.extraCalls,mt:m.extraTriangles,cars:n.artDetail.vehicles.mounted,close:n.artDetail.vehicles.closeCars??0,first:Math.round(st.firstFrameMs),
      shot:q.shot?canvas.toDataURL('image/png'):null};
  }};
`;
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const version=opt('base')?deployedVersion(opt('base')):{root:ROOT},site=await openSite(version),id=opt('track')??(mode==='lap'?'copper-works':'harbor-ring');
const [width,height]=(opt('size')??(mode==='lap'?'640x360':'1194x834')).split('x').map(Number);
const browser=await chromium.launch(browserArgs);
async function open(helmet='',livery=''){
  const page=await (await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block'})).newPage(),errors=[];page.setDefaultTimeout(240000);
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|unavailable|INVALID|art pack|keeping|failed/.test(m.text()))errors.push(m.text());});
  await page.route('**/js/ui/view3d.js*',async route=>{
    const response=await route.fetch();let s=await response.text();
    s=once(s,'  const resize = () => {',api+'\n  const resize = () => {');
    s=once(s,'const a = drive.poses().alpha;\n          //','if(window.__fx?.others)return window.__fx.others;\n          const a = drive.poses().alpha;\n          //');
    s=once(s,'const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);','if(window.__fx?.own)return window.__fx.own;\n          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);');
    s=once(s,'steer: () => { const q','steer: () => { if(window.__fx?.own)return window.__fx.steer; const q');
    s=once(s,'roll: () => { const q','roll: () => { if(window.__fx?.own)return window.__fx.roll; const q');
    s=once(s,"playerLivery=garage.equipped;playerHelmet=garage.helmetEquipped??'helmet-original';",`playerLivery=${JSON.stringify(livery)}||garage.equipped;playerHelmet=${JSON.stringify(helmet)}||'helmet-original';`);
    s=once(s,'  function loop(now) {','  function loop(now) {\n    if(window.__fx&&(window.__fx.freeze||st.firstFrameMs!==null)){raf=0;return;}');
    await route.fulfill({response,body:s});
  });
  await page.goto(site.url+'?view=3d&race=1&art=ag07&track='+id+'&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!=null&&window.__fx||window.__agp3d?.snapshot().status==='failed');
  if(errors.length)throw new Error(errors.join('\n'));
  const go=async q=>{const r=await page.evaluate(q=>window.__fx.at(q),q);assert.equal(r.cars,q.hide?7:8);return r;};
  return {page,go,done:()=>{assert.deepEqual(errors,[]);return page.context().close();}};
}
const save=(name,r)=>writeFileSync(out+'/'+name+'.png',Buffer.from(r.shot.split(',')[1],'base64'));
try{
  if(mode==='photo'){
    mkdirSync(out,{recursive:true});const s=+(opt('s')??40),rows={},pick=opt('only')?.split(',');
    if(has('helmets')||has('liveries')){
      const {GARAGE_HELMETS}=await import('../../js/sim/garage-helmets.js'),{GARAGE_LIVERIES}=await import('../../js/sim/garage-liveries.js');
      const ids=opt('ids')?.split(','),todo=(has('helmets')?GARAGE_HELMETS:GARAGE_LIVERIES).filter(r=>!ids||ids.includes(r.id));
      await Promise.all([0,1,2].map(async()=>{for(let row;row=todo.shift();){const v=has('helmets')?await open(row.id):await open('',row.id);
        for(const n of pick??(has('helmets')?['tcam','helmet-rear','helmet-3q']:['own-3q','own-rear']))save(n+'-'+row.id,await v.go({...SHOTS[n],s,shot:true}));await v.done();}}));
    }else{
      const v=await open();
      for(const [n,q] of Object.entries(SHOTS)){if(pick&&!pick.includes(n))continue;const r=await v.go({...q,s,shot:true,...(has('hide')?{hide:true}:{})});save(n,r);delete r.shot;rows[n]=r;}
      console.log(Object.entries(rows).map(([k,r])=>k+' '+r.tris+'/'+r.calls).join('  '));await v.done();
    }
  }else if(mode==='lap'){
    const v=await open(),length=await v.page.evaluate(()=>__agp3d.snapshot().track.length),rows={};
    // near: 앞뒤로 붙은 대열(모델이 가장 많이 정밀해지는 경우), spread: 보통 간격
    const packs={near:[[7,-.8],[14,1],[21,-.8],[28,1],[-7,-.8],[-14,1],[-21,-.8]],spread:[[19,-.8],[45,1],[79,-.8],[120,1],[-18,-.8],[-41,1],[-79,-.8]]};
    for(const [p,others] of Object.entries(packs))for(const k of 'tc')for(let s=0;s<length;s+=+(opt('step')??10))rows[p+'-'+k+s]=await v.go({k,s,others,dry:true});
    writeFileSync(out,JSON.stringify(rows));const e=Object.entries(rows),top=f=>e.reduce((a,b)=>b[1][f]>a[1][f]?b:a);
    console.log(id,'최대 삼각형',top('tris')[0],top('tris')[1].tris,'최대 그리기',top('calls')[0],top('calls')[1].calls,'첫 화면',e[0][1].first+'ms');await v.done();
  }else if(mode==='sight'){
    // 앞차 자리마다 '내 차 없음'과 '앞차도 없음'을 비교해 보이는 앞차 픽셀을 찾고, 그중 내 차가 가리는 수를 센다. 나머지 장면도 같다.
    const v=await open(),length=await v.page.evaluate(()=>__agp3d.snapshot().track.length),rows={};
    for(const k of 'tc')for(let s=0;s<length;s+=+(opt('step')??200))for(const steer of [-1,0,1]){
      const near=[[8+L,0],[25,3],[50,-3]],q={k,s,steer,pixels:true};
      rows[k+s+'/'+steer]=await v.page.evaluate(async([a,b])=>{
        const f=window.__fx,copy=async q=>{await f.at(q);return f.last;};
        const all=await copy(a),bare=await copy({...a,hide:true}),empty=await copy({...b,hide:true});
        const d=(p,q,i)=>Math.abs(p[i]-q[i])+Math.abs(p[i+1]-q[i+1])+Math.abs(p[i+2]-q[i+2])>12;let car=0,hidden=0,cover=0;
        for(let i=0;i<all.length;i+=4){const own=d(all,bare,i);if(own)cover++;if(d(bare,empty,i)){car++;if(own)hidden++;}}
        await f.at({...a,hide:false});return {car,hidden,cover};
      },[{...q,others:near},{...q,others:[]}]);
    }
    writeFileSync(out,JSON.stringify(rows));const sum=(k,f)=>Object.entries(rows).filter(([n])=>n[0]===k).reduce((n,[,r])=>n+r[f],0);
    for(const k of 'tc')console.log(k,'앞차 픽셀',sum(k,'car'),'가림',sum(k,'hidden'),'내 차가 덮는 픽셀',sum(k,'cover'));await v.done();
  }
}finally{await browser.close();site.close();version.remove?.();}
