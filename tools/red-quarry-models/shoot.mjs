// 레드 쿼리 전후 사진·성능 재기 (개발용). 실제 경기 화면에서 차 8대와 후방 미러를 켠 채 정해진 자리에 세운다.
//   node tools/red-quarry-models/shoot.mjs photo 폴더 [--base 커밋] [--at t0010,c0600] [--size 960x540] [--no-models]
//   node tools/red-quarry-models/shoot.mjs pop 자리.json   →   pop 결과.json --list "$(cat 자리.json)"   # 구역 모델이 바뀔 때 튀는 정도
//   node tools/red-quarry-models/shoot.mjs lap 파일.json [--base 커밋] [--step 10] [--near] [--no-trim] [--track 코스]
// t = T-Cam, c = 콕핏, 뒤 숫자 = 출발선부터 m. lap 은 GPU 그리기만 건너뛰고 three.js 가 센 삼각형·그리기 횟수를 적는다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {openSite,deployedVersion,browserArgs} from '../../tests/helpers/app-site.mjs';
import {ROOT} from '../app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [mode,out,...rest]=process.argv.slice(2),opt=n=>{const i=rest.indexOf('--'+n);return i<0?null:rest[i+1]??'';},has=n=>rest.includes('--'+n);
export const PHOTOS=['t0010','t0120','t0220','t0330','t0430','t0530','t0620','t0720','t0820','t0920','t1020','t1120','t1220','t1320','t1420','t1520','t1620','t1690','t1820','t1920','t2020','t2120','t2220','t2320','t2420','t2500','c0060','c0560','c0950','c1350','c1700','c2350'];
const api=`
  window.__fx={freeze:false,async at(s,kind,near,draw,noTrim){
    this.freeze=true;const {poseAt}=await import('../sim/track.js'),p=poseAt(track,s);this.own={x:p.x,y:p.y,heading:p.heading};
    const L=near?[7,14,21,28,-7,-14,-21]:[19,45,79,120,-18,-41,-79],U=[-.13,.16,-.12,.15,-.11,.15,-.12];
    this.others=drive.others().map((o,i)=>{const q=poseAt(track,s+L[i]),u=q.halfWidth*U[i];return {id:o.id,x:q.x-Math.sin(q.heading)*u,y:q.y+Math.cos(q.heading)*u,heading:q.heading,steer:0,roll:0,ghost:false};});
    scene.setView(kind);const r=scene.renderer,gl=r.getContext();
    if(!draw&&!this.dry){this.dry=1;for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{};}
    if(!this.world){const o=r.render;r.render=function(sc,c){if(sc.isScene&&c.far>200)window.__fx.world=sc;return o.call(this,sc,c);};}
    const slot={fps:20,now:this.t=(this.t??1e4)+1000,box:{x:13,y:innerHeight-63,width:145,height:48}};
    scene.frame(0,slot);if(noTrim)this.world.traverse(o=>{if(/quarry-trim/.test(o.name))o.visible=false;});
    slot.now+=100;scene.frame(0,slot);const q=scene.stats(),m=q.rearMirror;
    return {calls:q.calls+m.extraCalls,tris:q.triangles+m.extraTriangles,mc:m.extraCalls,mt:m.extraTriangles,tex:q.memory.textures,geo:q.memory.geometries,lods:draw?null:this.lods().map(l=>l.getCurrentLevel()),cars:q.artDetail.vehicles.mounted,first:Math.round(st.firstFrameMs),shot:draw?canvas.toDataURL('image/jpeg',.92):null};
  },
  lods(){const a=[];this.world.traverse(o=>{if(o.isLOD&&/quarry/.test(o.name))a.push(o);});return a;},
  // 같은 자리에서 바뀌는 구역만 가까운 모델·먼 모델로 번갈아 그려, 눈에 띄게 달라진 화면 비율(%)과 평균 차이를 잰다
  async pop(s,kind,list){
    const pics=[];await this.at(s,kind,false,true,false);const L=this.lods();
    for(const n of [0,1]){
      for(const i of list){const l=L[i];l.autoUpdate=false;l.levels.forEach((x,k)=>x.object.visible=k===n);}
      scene.frame(0,{fps:20,now:this.t+=1000,box:{x:13,y:innerHeight-63,width:145,height:48}});
      const c=document.createElement('canvas');c.width=canvas.width;c.height=canvas.height;const g=c.getContext('2d');g.drawImage(canvas,0,0);pics.push(g.getImageData(0,0,c.width,c.height).data);
    }
    for(const i of list)L[i].autoUpdate=true;
    let big=0,sum=0;const [a,b]=pics;for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));sum+=d;if(d>40)big++;}
    return [+(big/a.length*400).toFixed(3),+(sum/a.length*4).toFixed(3)];
  }};
`;
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const version=opt('base')?deployedVersion(opt('base')):{root:ROOT},site=await openSite(version),id=opt('track')??'red-quarry';
const [width,height]=(opt('size')??(mode==='photo'?'960x540':'640x360')).split('x').map(Number);
const browser=await chromium.launch(browserArgs);
try{
  const page=await (await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block'})).newPage(),errors=[];page.setDefaultTimeout(120000);
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|unavailable/.test(m.text()))errors.push(m.text());});
  await page.route('**/js/ui/view3d.js*',async route=>{
    const response=await route.fetch();let s=await response.text();
    s=once(s,'  const resize = () => {',api+'\n  const resize = () => {');
    s=once(s,'const a = drive.poses().alpha;\n          //','if(window.__fx?.others)return window.__fx.others;\n          const a = drive.poses().alpha;\n          //');
    s=once(s,'const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);','if(window.__fx?.own)return window.__fx.own;\n          const q = drive.poses(), pose = lerpPose(q.prev, q.cur, q.alpha);');
    s=once(s,'  function loop(now) {','  function loop(now) {\n    if(window.__fx&&(window.__fx.freeze||st.firstFrameMs!==null)){raf=0;return;}');
    await route.fulfill({response,body:s});
  });
  if(has('no-models'))await page.route('**/red-quarry-models.glb',r=>r.abort());
  await page.goto(site.url+'?view=3d&race=1&art=ag07&track='+id+'&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!=null&&window.__fx||window.__agp3d?.snapshot().status==='failed');
  const go=async(tag,draw)=>{const r=await page.evaluate(([s,k,n,d,t])=>window.__fx.at(s,k,n,d,t),[+tag.slice(1),tag[0]==='t'?'tcam':'cockpit',has('near'),draw,has('no-trim')]);assert.equal(r.cars,8);return r;};
  const length=await page.evaluate(()=>__agp3d.snapshot().track.length),rows={};
  if(mode==='photo'){
    mkdirSync(out,{recursive:true});
    for(const tag of (opt('at')?.split(',')??PHOTOS)){const {shot,...r}=await go(tag,true);rows[tag]=r;writeFileSync(out+'/'+tag+'.jpg',Buffer.from(shot.split(',')[1],'base64'));}
    writeFileSync(out+'/metrics.json',JSON.stringify(rows));console.log(Object.entries(rows).map(([k,r])=>k+' '+r.tris+'/'+r.calls).join('  '));
  }else if(mode==='pop'){
    // 2m 간격으로 구역 모델이 바뀌는 자리를 찾고(그리기 없이), 새 화면에서 그 자리마다 전후를 비교한다
    const change=JSON.parse(rest.includes('--list')?opt('list'):'null');
    if(!change){const found=[];let old=null;for(let s=0;s<length;s+=2){const now=(await go('t'+s,false)).lods;if(old){const list=now.flatMap((v,i)=>v!==old[i]?[i]:[]);if(list.length)found.push([s,list]);}old=now;}writeFileSync(out,JSON.stringify(found));console.log('바뀌는 자리',found.length);}
    else{const r=[];for(const [s,list] of change)r.push([s,list,...await page.evaluate(([s,l])=>window.__fx.pop(s,'tcam',l),[s,list])]);writeFileSync(out,JSON.stringify(r));r.sort((a,b)=>b[2]-a[2]);console.log('비교',r.length,'곳, 크게 달라진 화면 비율 최대',JSON.stringify(r.slice(0,4)),'평균',(r.reduce((a,x)=>a+x[2],0)/r.length).toFixed(3)+'%');}
  }else{
    for(const k of 'tc')for(let s=0;s<length;s+=+(opt('step')??10)){const tag=k+String(s).padStart(4,'0'),{shot,...r}=await go(tag,false);rows[tag]=r;}
    writeFileSync(out,JSON.stringify(rows));const v=Object.entries(rows),top=f=>v.reduce((a,b)=>b[1][f]>a[1][f]?b:a);
    console.log('최대 삼각형',top('tris')[0],top('tris')[1].tris,'최대 그리기',top('calls')[0],top('calls')[1].calls,'첫 화면',v[0][1].first+'ms');
  }
  if(!has('no-models'))assert.deepEqual(errors,[]);else console.log(errors.length,'경고');
}finally{await browser.close();site.close();version.remove?.();}
