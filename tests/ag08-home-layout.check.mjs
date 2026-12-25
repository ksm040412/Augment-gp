// Real Pages-subpath home; no replacement car, camera, renderer or fixture.
// Read only the scene/camera which Three has just rendered, in an isolated
// browser context. Chrome SwiftShader + emulated touch is not physical Safari.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {ROOT} from '../tools/app-files.mjs';
import {openSite,browserArgs} from './helpers/app-site.mjs';
import { waitUntil } from './helpers/wait-until.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const out=process.env.AGP_AG08_SHOTS,site=await openSite({root:ROOT}),browser=await chromium.launch(browserArgs);
const rows=[];
function measure() {
  const all=s=>[...document.querySelectorAll(s)];
  const bounds=e=>e.getBoundingClientRect();
  const drawn=e=>{if(!e||!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false;
    const r=bounds(e);return r.width>0&&r.height>0;};
  const nav=all('[data-hub-menu]'),rail=document.querySelector('.hub-rail'),detail=document.querySelector('.hub-detail');
  const phone=innerWidth<900&&Math.min(innerWidth,innerHeight)<600;
  const xy=r=>({l:r.left,r:r.right,t:r.top,b:r.bottom});
  const zone=e=>({key:e.dataset.hubMenu||e.dataset.hubPreview||e.id||e.className,...xy(bounds(e))});
  const hit=(a,b)=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>.5&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>.5;
  const targets=all('.hub-system button,.hub-system a,.menu-route,.menu-inspect,#hub-enter').filter(drawn);
  const badTargets=targets.filter(e=>{const r=bounds(e),hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
    return r.left<-.1||r.right>innerWidth+.1||r.top<-.1||r.bottom>innerHeight+.1||r.width<43.99||r.height<43.99||!e.contains(hit);
  }).map(zone);
  const targetBoxes=targets.map(zone),targetOverlaps=targetBoxes.flatMap((b,i)=>targetBoxes.slice(i+1).filter(q=>hit(b,q)).map(q=>[b.key,q.key]));
  const small=[], clippedText=[], sizes=[];
  const walk=document.createTreeWalker(document.querySelector('main.hub'),NodeFilter.SHOW_TEXT);
  while(walk.nextNode()){
    const n=walk.currentNode, e=n.parentElement, text=n.textContent.trim();
    if(!text||!drawn(e))continue;
    const range=document.createRange();range.selectNodeContents(n);
    const rect=range.getBoundingClientRect(),fs=Number.parseFloat(getComputedStyle(e).fontSize);
    if(!rect.width||!rect.height)continue;
    sizes.push(fs);if(fs<11)small.push({text,fs});
    // Menus must remain fully legible, not just have a large CSS font with clipped glyphs.
    const link=e.closest('[data-hub-menu]');
    if(link){
      const r=bounds(link);
      if(rect.left<r.left-.6||rect.right>r.right+.6||rect.top<r.top-1||rect.bottom>r.bottom+1)clippedText.push(text);
    }
  }
  const korean=nav.map(e=>{
    const ko=e.querySelector('.name-ko'),en=e.querySelector('.name-en'),kr=bounds(ko),er=bounds(en);
    const first=ko.compareDocumentPosition(en)&Node.DOCUMENT_POSITION_FOLLOWING;
    return {key:e.dataset.hubMenu,ko:ko.textContent.trim(),shown:drawn(ko),px:parseFloat(getComputedStyle(ko).fontSize),
      enPx:drawn(en)?parseFloat(getComputedStyle(en).fontSize):null,first:!drawn(en)||!!first||kr.top<er.top-1||kr.right<=er.left+1,
      height:bounds(e).height};
  });
  const groups=all('.hub-system,.hub-header .ag-brand,.hub-rail .menu-route,.menu-inspect,.hub-detail,.hub-footer').filter(drawn).map(zone);
  const {scene,camera,T}=window.__ag08Rendered;
  const canvas=bounds(document.querySelector('#ag08-showroom canvas')), carRoot=scene.getObjectByName('ag04-car-car-0')?.parent;
  if(!carRoot)throw Error('Actual AG07 chassis not found in rendered scene');
  const wheels=[],parts=[];carRoot.traverseVisible(o=>{if(o.isMesh)parts.push(o);});
  scene.traverseVisible(o=>{if(o.isInstancedMesh&&/^ag04-(front|rear)/.test(o.name)&&o.count>0)wheels.push(o);});
  if(!parts.length||!wheels.length)throw Error('Missing rendered car/wheels');
  const m=new T.Matrix4(),inst=new T.Matrix4(),vec=new T.Vector3(),boundsCar={l:Infinity,r:-Infinity,t:Infinity,b:-Infinity};
  const touched=new Set();let triCount=0;
  function overlaps(a,b,c,box){
    const x1=Math.min(a.x,b.x,c.x),x2=Math.max(a.x,b.x,c.x),y1=Math.min(a.y,b.y,c.y),y2=Math.max(a.y,b.y,c.y);
    if(x2<box.l+.1||x1>box.r-.1||y2<box.t+.1||y1>box.b-.1)return false;
    // Separating-axis test on the three triangle edges. The X/Y axes of the
    // UI rectangle were already checked above. A car's bounding box by itself
    // includes much empty sky between the rear wing and the nose.
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      const dx=q.y-p.y,dy=p.x-q.x;
      if(!dx&&!dy)continue;
      const v=a.x*dx+a.y*dy,w=b.x*dx+b.y*dy,z=c.x*dx+c.y*dy;
      const lo=(dx<0?box.r:box.l)*dx+(dy<0?box.b:box.t)*dy, hi=(dx<0?box.l:box.r)*dx+(dy<0?box.t:box.b)*dy;
      if(Math.max(v,w,z)<lo||Math.min(v,w,z)>hi)return false;
    }
    return true;
  }
  function mesh(o,matrix){
    const g=o.geometry,pos=g.getAttribute('position'),idx=g.getIndex(),p=[];
    for(let i=0;i<pos.count;i++){
      vec.fromBufferAttribute(pos,i).applyMatrix4(matrix).project(camera);
      const x=canvas.left+(.5+.5*vec.x)*canvas.width,y=canvas.top+(.5-.5*vec.y)*canvas.height;
      p.push({x,y});boundsCar.l=Math.min(boundsCar.l,x);boundsCar.r=Math.max(boundsCar.r,x);
      boundsCar.t=Math.min(boundsCar.t,y);boundsCar.b=Math.max(boundsCar.b,y);
    }
    const end=idx?idx.count:pos.count;
    for(let i=0;i<end;i+=3){
      const a=p[idx?idx.getX(i):i],b=p[idx?idx.getX(i+1):i+1],c=p[idx?idx.getX(i+2):i+2];
      triCount++;
      for(const box of groups)if(!touched.has(box.key)&&overlaps(a,b,c,box))touched.add(box.key);
    }
  }
  for(const o of parts)mesh(o,o.matrixWorld);
  for(const o of wheels)for(let i=0;i<o.count;i++){o.getMatrixAt(i,inst);mesh(o,m.multiplyMatrices(o.matrixWorld,inst));}
  const board=bounds(document.querySelector('.hub-board')),dr=bounds(detail);
  // Count visible occurrences, not hidden responsive alternatives, in each
  // location. Fresh save always resolves to Harbor in the official schedule.
  const trackCopies=all('.hub-rail,.hub-detail,.hub-footer').filter(drawn).map(e=>e.innerText).filter(t=>/하버 링|HARBOR RING/i.test(t)).length;
  return {w:innerWidth,h:innerHeight,phone,keys:nav.map(e=>e.dataset.hubMenu),korean,minFont:Math.min(...sizes),small,clippedText,
    spill:document.documentElement.scrollWidth-innerWidth,badTargets,targetOverlaps,
    scroll:{nav:rail.scrollHeight-rail.clientHeight,page:document.documentElement.scrollHeight-innerHeight},
    gearCount:all('a[href="./season.html#settings"]').filter(drawn).length,infoKeys:all('.menu-inspect').filter(drawn).length,trackCopies,
    detailShown:drawn(detail),detailInBody:!drawn(detail)||dr.top>=board.top-1&&dr.bottom<=board.bottom+1,
    chassis:{bounds:boundsCar,widthFraction:(boundsCar.r-boundsCar.l)/innerWidth,parts:parts.length,wheelBatches:wheels.length,
      triangles:triCount,overlays:[...touched]},size:document.querySelector('#hub-offline-size').textContent};
}
try{
  if(out)await mkdir(out,{recursive:true});
  for(const [mobile,sizes] of [[true,[[667,320],[844,390],[390,844],[1194,834]]],[false,[[1280,720],[1366,768],[1536,709],[1920,1080]]]]){
    const c=await browser.newContext({hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',deviceScaleFactor:1,
      viewport:{width:sizes[0][0]+1,height:sizes[0][1]}});
    const p=await c.newPage();p.setDefaultTimeout(90000);await p.goto(site.url+'app.html');
    await p.waitForSelector('[data-scene-status=ready]',{state:'attached'});
    await p.evaluate(async()=>{
      const T=await import('./vendor/three/three.module.js'),old=T.Scene.prototype.onAfterRender;
      T.Scene.prototype.onAfterRender=function(renderer,scene,camera){
        old.call(this,renderer,scene,camera);
        if(scene.getObjectByName('ag04-car-car-0'))window.__ag08Rendered={T,scene,camera};
      };
    });
    await p.waitForFunction(()=>document.querySelector('#hub-version').textContent.startsWith('v'));
    assert.equal(await p.locator('#intro').isVisible(),false);
    for(const [w,h] of sizes){
      await p.setViewportSize({width:w,height:h});
      await waitUntil(p, async()=>{
        const box=document.querySelector('#ag08-showroom');
        const m=(await import('./js/render/3d/ag08-home-scene.js')).readAG08HomeSceneMetrics(box);
        return window.__ag08Rendered&&box.dataset.sceneStatus==='ready'&&m?.width===box.clientWidth&&m?.height===box.clientHeight&&!m?.scheduled;
      },null,{timeout:120000});
      const r=await p.evaluate(measure);rows.push(r);console.log(JSON.stringify(r));
      if(out){await p.screenshot({path:join(out,`home-${w}x${h}.jpg`),type:'jpeg',quality:86});await writeFile(join(out,'layout.json'),JSON.stringify(rows,null,2));}
      assert.deepEqual(r.keys,['season','quick','multi','academy','garage','career']);
      assert.equal(r.gearCount,1);assert.equal(r.spill,0);assert.deepEqual(r.badTargets,[]);assert.deepEqual(r.targetOverlaps,[]);
      assert.deepEqual(r.small,[]);assert.deepEqual(r.clippedText,[]);assert.equal(r.trackCopies,1);
      for(const k of r.korean){assert.ok(k.shown&&k.first&&k.px>=(r.phone?15:18)&&(!k.enPx||k.px>k.enPx),JSON.stringify(k));}
      assert.ok(r.korean.slice(1).every(k=>k.height<r.korean[0].height&&k.px<r.korean[0].px),'Season prominence');
      if(r.phone){assert.equal(r.infoKeys,0);assert.equal(r.detailShown,false);assert.equal(r.scroll.nav,0);}
      if(w>h)assert.ok(r.scroll.page<=1);
      assert.equal(r.detailInBody,true);assert.deepEqual(r.chassis.overlays,[],'UI covering actual vehicle');
      const b=r.chassis.bounds;
      assert.ok(b.l>=0&&b.t>=0&&b.r<=w&&b.b<=h&&r.chassis.widthFraction>=.48,'entire and prominent car: '+JSON.stringify(b));
    }
    if(mobile){await p.setViewportSize({width:667,height:320});
      await p.locator('.settings-link').tap();await p.waitForURL('**/season.html#settings');}
    else{await p.locator('[data-hub-menu=garage]').focus();assert.equal(await p.locator('#hub-title').textContent(),'장착한 외형');
      await p.keyboard.press('Enter');await p.waitForURL('**/garage.html');}
    await c.close();
  }
  console.log('PASS · eight actual showroom layouts (six requested), typography, full car silhouette, targets, rotation, native entry and reduced motion.');
}finally{await browser.close();site.close();}
