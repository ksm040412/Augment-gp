// 글라스 게이트 전후 사진·성능 재기 (개발용). 실제 경기 화면에서 차 8대와 후방 미러를 켠 채 정해진 자리에 세운다.
//   node tools/glass-models/shoot.mjs photo 폴더 [--base 커밋] [--at t0010,c0600] [--size 960x540] [--no-models]
//   node tools/glass-models/shoot.mjs lap 파일.json [--base 커밋] [--step 10] [--near] [--no-trim] [--track 코스]
// t = T-Cam, c = 콕핏, 뒤 숫자 = 출발선부터 m. lap 은 GPU 그리기만 건너뛰고 three.js 가 센 삼각형·그리기 횟수를 적는다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {openSite,deployedVersion,browserArgs} from '../../tests/helpers/app-site.mjs';
import {ROOT} from '../app-files.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [mode,out,...rest]=process.argv.slice(2),opt=n=>{const i=rest.indexOf('--'+n);return i<0?null:rest[i+1]??'';},has=n=>rest.includes('--'+n);
export const PHOTOS=['t0010','t0070','t0150','t0250','t0330','t0400','t0480','t0560','t0660','t0780','t0880','t0960','t1080','t1200','t1300','t1440','t1560','t1700','t1860','t2000','t2150','t2300','t2420','t2560','t2660','t2800','t2940','t3080','t3240','t3400','t3520','c0040','c0420','c0600','c1150','c1780','c2240','c2620','c3100'];
const api=`
  window.__fx={freeze:false,async at(s,kind,near,draw,noTrim){
    this.freeze=true;const {poseAt}=await import('../sim/track.js'),p=poseAt(track,s);this.own={x:p.x,y:p.y,heading:p.heading};
    const L=near?[7,14,21,28,-7,-14,-21]:[19,45,79,120,-18,-41,-79],U=[-.13,.16,-.12,.15,-.11,.15,-.12];
    this.others=drive.others().map((o,i)=>{const q=poseAt(track,s+L[i]),u=q.halfWidth*U[i];return {id:o.id,x:q.x-Math.sin(q.heading)*u,y:q.y+Math.cos(q.heading)*u,heading:q.heading,steer:0,roll:0,ghost:false};});
    scene.setView(kind);const r=scene.renderer,gl=r.getContext();
    if(!draw&&!this.dry){this.dry=1;for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])gl[k]=()=>{};}
    if(noTrim&&!this.world){const o=r.render;r.render=function(sc,c){if(sc.isScene&&c.far>200)window.__fx.world=sc;return o.call(this,sc,c);};}
    const slot={fps:20,now:this.t=(this.t??1e4)+1000,box:{x:13,y:innerHeight-63,width:145,height:48}};
    scene.frame(0,slot);if(this.world)this.world.traverse(o=>{if(/glass-trim/.test(o.name))o.visible=false;});
    slot.now+=100;scene.frame(0,slot);const q=scene.stats(),m=q.rearMirror;
    return {calls:q.calls+m.extraCalls,tris:q.triangles+m.extraTriangles,mc:m.extraCalls,mt:m.extraTriangles,tex:q.memory.textures,geo:q.memory.geometries,cars:q.artDetail.vehicles.mounted,first:Math.round(st.firstFrameMs),shot:draw?canvas.toDataURL('image/jpeg',.92):null};
  }};
`;
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const version=opt('base')?deployedVersion(opt('base')):{root:ROOT},site=await openSite(version),id=opt('track')??'glass-gate';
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
  if(has('no-models'))await page.route('**/glass-gate-models.glb',r=>r.abort());
  await page.goto(site.url+'?view=3d&race=1&art=ag07&track='+id+'&cam=cockpit&rear=1&dpr=1&seasonSeed=9&launchSeed=59',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__agp3d?.snapshot().firstFrameMs!=null&&window.__fx||window.__agp3d?.snapshot().status==='failed');
  const go=async(tag,draw)=>{const r=await page.evaluate(([s,k,n,d,t])=>window.__fx.at(s,k,n,d,t),[+tag.slice(1),tag[0]==='t'?'tcam':'cockpit',has('near'),draw,has('no-trim')]);assert.equal(r.cars,8);return r;};
  const length=await page.evaluate(()=>__agp3d.snapshot().track.length),rows={};
  if(mode==='photo'){
    mkdirSync(out,{recursive:true});
    for(const tag of (opt('at')?.split(',')??PHOTOS)){const {shot,...r}=await go(tag,true);rows[tag]=r;writeFileSync(out+'/'+tag+'.jpg',Buffer.from(shot.split(',')[1],'base64'));}
    writeFileSync(out+'/metrics.json',JSON.stringify(rows));console.log(Object.entries(rows).map(([k,r])=>k+' '+r.tris+'/'+r.calls).join('  '));
  }else{
    for(const k of 'tc')for(let s=0;s<length;s+=+(opt('step')??10)){const tag=k+String(s).padStart(4,'0'),{shot,...r}=await go(tag,false);rows[tag]=r;}
    writeFileSync(out,JSON.stringify(rows));const v=Object.entries(rows),top=f=>v.reduce((a,b)=>b[1][f]>a[1][f]?b:a);
    console.log('최대 삼각형',top('tris')[0],top('tris')[1].tris,'최대 그리기',top('calls')[0],top('calls')[1].calls,'첫 화면',v[0][1].first+'ms');
  }
  if(!has('no-models'))assert.deepEqual(errors,[]);else console.log(errors.length,'경고');
}finally{await browser.close();site.close();version.remove?.();}
