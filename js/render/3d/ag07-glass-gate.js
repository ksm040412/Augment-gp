// Glass Gate only: a lap through a glasshouse garden in six parts (glass entrance and
// fountain court, tropical glasshouse over the road, flower garden, lily ponds, desert
// house and forest, glass gallery). Blender models (tools/glass-models) at the baked
// stations of ag07-glass-gate-sites.js. Pictures only: no collision, shadow, extra
// pass, timer or random draw. If the model file is missing, silent or damaged the
// previous scenery and colours stay as they were.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPoint,offsetPointAt,WALL} from './track-geometry.js';
import {SOURCE,GROUND,HOUSE,houseSteps,buildYard,shellPoint,vergeTone} from './ag07-glass-gate-land.js';
import {GLASS_LIGHT,GLASS_LOOK,KIND,glassMaterials,shadeRoad} from './ag07-glass-gate-paint.js';
import {skyTexture} from './ag07-copper-works-paint.js';
import {MODELS,PETALS,SITES,FAR,FENCES,BANK} from './ag07-glass-gate-sites.js';
export {GLASS_LOOK};

const ART=new URL('../../../art/ag07/',import.meta.url);
const IDLE_MS=8000,STEP_MS=500;            // give up after this long without new data (제안)
export const DISTRICTS=30,NEAR_MARGIN=90;  // slices of the lap; metres beyond a slice's own radius (제안)

async function download(){
  let idle=0,timer;const stop=new AbortController();
  const silent=new Promise((_,no)=>{timer=setInterval(()=>{if((idle+=STEP_MS)>=IDLE_MS)no(new Error('no new data for '+IDLE_MS+' ms'));},STEP_MS);});
  const read=async()=>{
    const response=await fetch(new URL('glass-gate-models.glb',ART),{signal:stop.signal});idle=0;
    if(!response.ok)throw new Error('HTTP '+response.status);
    const parts=[],reader=response.body.getReader();
    for(;;){const {done,value}=await reader.read();if(done)break;idle=0;parts.push(value);}
    return new Blob(parts).arrayBuffer();
  };
  try{return await Promise.race([read(),silent]);}finally{clearInterval(timer);stop.abort();}
}
export async function loadGlassModels(){
  try{
    const [{GLTFLoader},bytes]=await Promise.all([import('../../../vendor/three/loaders/GLTFLoader.js'),download()]);
    return readGlassModels((await new GLTFLoader().parseAsync(bytes,'')).scene);
  }catch(error){
    console.warn('AG07 Glass Gate models unavailable; keeping the previous scenery.',error);
    return null;
  }
}
// {name: {near, far, trim}} in metres. MODELS row: [name, far name | null, trim 0|1].
export function readGlassModels(scene){
  const read=name=>{
    const parts=[],node=scene.getObjectByName(name),k=node?.scale.x??1;
    node?.traverse(o=>{
      if(!o.isMesh)return;
      const {position,normal,color,uv}=o.geometry.attributes,index=o.geometry.index,kind=KIND[o.material.name];
      if(!position||!normal||!color||!index||!kind)throw new Error('Unexpected model part in '+name);
      const n=position.count,p={count:n,pos:new Float32Array(n*3),nor:new Float32Array(n*3),col:new Float32Array(n*3),uv:new Int16Array(n*2),index:index.array,kind,petal:o.material.name==='accent'};
      for(let i=0;i<n;i++){
        p.pos.set([position.getX(i)*k,position.getY(i)*k,position.getZ(i)*k],i*3);p.nor.set([normal.getX(i),normal.getY(i),normal.getZ(i)],i*3);
        p.col.set([Math.sqrt(color.getX(i)),Math.sqrt(color.getY(i)),Math.sqrt(color.getZ(i))],i*3);if(uv)p.uv.set([uv.getX(i),uv.getY(i)],i*2);
      }
      parts.push(p);
    });
    return parts;
  };
  return Object.fromEntries(MODELS.map(([name,far,trim])=>{
    const near=read(name),simple=far===null?[]:read(far);
    if(!near.length||(far!==null&&!simple.length))throw new Error('Missing Glass Gate model '+name);
    return [name,{near,far:simple,trim:!!trim}];
  }));
}
// Model space (u along the wall, h up, v towards the road) → world, for one site row.
export function siteMatrix(track,[,s,lat,base,turn,scale],m=new THREE.Matrix4()){
  const p=poseAt(track,s),q=offsetPointAt(track,s,lat),a=p.heading+turn,k=lat>0?1:-1,dx=k*Math.sin(a),dz=-k*Math.cos(a);
  return m.set(dz*scale,0,dx*scale,q.x,0,scale,0,base,-dx*scale,0,dz*scale,q.y,0,0,0,1);
}
const byte=x=>Math.max(0,Math.min(255,Math.round(x))),root=x=>byte(255*Math.sqrt(Math.max(0,Math.min(1,x))));
// Growing typed buffers: 28 bytes per vertex once they reach the GPU.
function store(V=4096,I=8192){
  let n=0,t=0,pos=new Float32Array(V*3),nor=new Int8Array(V*4),col=new Uint8Array(V*4),mat=new Uint8Array(V*4),uv=new Int16Array(V*2),idx=new Uint32Array(I);
  const grow=(a,size)=>{const b=new a.constructor(size);b.set(a);return b;};
  const room=(v,i)=>{
    if(n+v>V){while(n+v>V)V*=2;pos=grow(pos,V*3);nor=grow(nor,V*4);col=grow(col,V*4);mat=grow(mat,V*4);uv=grow(uv,V*2);}
    if(t+i>I){while(t+i>I)I*=2;idx=grow(idx,I);}
  };
  const paint=new THREE.Color(),vertex=(p,q,c,kind)=>{pos.set(p,n*3);nor.set(q.map(x=>x*127),n*4);col.set([root(c.r),root(c.g),root(c.b),255],n*4);mat.set(KIND[kind],n*4);return n++;};
  return {
    get triangles(){return t/3;},
    // e: site matrix elements. Petals take the site's flower colour, the rest a slight light or dark tone.
    part(e,scale,petal,tone,p){
      room(p.count,p.index.length);if(p.petal)paint.set(petal);else paint.setScalar(tone);const at=n,q=127/scale,R=255*Math.sqrt(paint.r),G=255*Math.sqrt(paint.g),B=255*Math.sqrt(paint.b),[k0,k1,k2,k3]=p.kind;
      for(let i=0;i<p.count;i++,n++){
        const x=p.pos[i*3],y=p.pos[i*3+1],z=p.pos[i*3+2],a=p.nor[i*3],b=p.nor[i*3+1],c=p.nor[i*3+2];
        pos[n*3]=e[0]*x+e[8]*z+e[12];pos[n*3+1]=e[5]*y+e[13];pos[n*3+2]=e[2]*x+e[10]*z+e[14];
        nor[n*4]=(e[0]*a+e[8]*c)*q;nor[n*4+1]=127*b;nor[n*4+2]=(e[2]*a+e[10]*c)*q;
        col[n*4]=Math.min(255,p.col[i*3]*R+.5);col[n*4+1]=Math.min(255,p.col[i*3+1]*G+.5);col[n*4+2]=Math.min(255,p.col[i*3+2]*B+.5);col[n*4+3]=255;
        mat[n*4]=k0;mat[n*4+1]=k1;mat[n*4+2]=k2;mat[n*4+3]=k3;uv[n*2]=p.uv[i*2]*scale;uv[n*2+1]=p.uv[i*2+1]*scale;
      }
      for(let i=0;i<p.index.length;i++)idx[t++]=at+p.index[i];
    },
    face(points,normal,color,kind){        // flat triangle or quad
      room(points.length,6);paint.set(color);const at=n;for(const p of points)vertex(p,normal,paint,kind);
      for(let i=2;i<points.length;i++){idx[t++]=at;idx[t++]=at+i-1;idx[t++]=at+i;}
    },
    bar(a,b,width,color,sides=4){          // straight steel member without end caps
      room(sides*2,sides*6);paint.set(color);
      const d=[0,1,2].map(k=>b[k]-a[k]),l=Math.hypot(...d)||1,D=d.map(v=>v/l),r=Math.abs(D[1])<.9?[0,1,0]:[1,0,0],cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
      let x=cross(D,r);const m=Math.hypot(...x);x=x.map(v=>v/m);const y=cross(D,x),at=n;
      for(let i=0;i<sides;i++){const g=(i+.5)*2*Math.PI/sides,o=x.map((v,k)=>v*Math.cos(g)+y[k]*Math.sin(g));for(const p of [a,b])vertex(p.map((v,k)=>v+o[k]*width*.6),o,paint,'steel');}
      for(let i=0;i<sides;i++){const j=(i+1)%sides,p=at+i*2,q=at+j*2;for(const v of [p,p+1,q+1,p,q+1,q])idx[t++]=v;}
    },
    build(){
      const g=new THREE.BufferGeometry(),A=(name,a,size,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a.slice(0,n*size),size,norm));
      A('position',pos,3,false);A('normal',nor,4,true);A('color',col,4,true);A('works',mat,4,true);A('pattern',uv,2,false);
      g.setIndex(new THREE.BufferAttribute(n>65535?idx.slice(0,t):Uint16Array.from(idx.subarray(0,t)),1));
      const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let i=0;i<n*3;i++){const v=pos[i],k=i%3;if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v;}
      const [x,y,z]=lo.map((v,k)=>n?(v+hi[k])/2:0);let r=0;for(let i=0;i<n*3;i+=3)r=Math.max(r,(pos[i]-x)**2+(pos[i+1]-y)**2+(pos[i+2]-z)**2);
      g.boundingSphere=new THREE.Sphere(new THREE.Vector3(x,y,z),Math.sqrt(r));   // as computeBoundingSphere, without its per-vertex objects
      return g;
    },
  };
}
// Low white railing just behind the course wall: [first track point, last, side].
export const FENCE={gap:.4,rails:[1.36,1.78,2.2],post:2,top:2.3};
function fence(track,[from,to,side],out,simple){
  const at=i=>{const k=i%track.count;return {k,o:side*(track.hw[k]+track.grass+WALL.thickness+FENCE.gap),n:[side*track.ty[k],0,-side*track.tx[k]]};},P=(q,h)=>[q.x,h,q.y];
  for(let i=from,step;i<to;i=Math.min(to,i+step)){
    step=simple&&Math.abs(track.curvature[i%track.count])<.012?4:2;const a=at(i),b=at(Math.min(to,i+step)),p=offsetPoint(track,a.k,a.o),q=offsetPoint(track,b.k,b.o);
    for(const h of simple?FENCE.rails.slice(2):FENCE.rails)out.face([P(p,h-.05),P(q,h-.05),P(q,h+.05),P(p,h+.05)],a.n,0xeef2ec,'paint');
  }
  if(!simple)for(let i=from;i<=to;i+=FENCE.post){
    const a=at(i),c=offsetPoint(track,a.k,a.o),x=track.tx[a.k]*.06,z=track.ty[a.k]*.06;
    out.face([[c.x-x,GROUND.y,c.y-z],[c.x+x,GROUND.y,c.y+z],[c.x+x,FENCE.top,c.y+z],[c.x-x,FENCE.top,c.y-z]],a.n,0xdfe6e0,'paint');
  }
}
const spot=(i,j,k)=>{let n=Math.imul(i+7,374761393)^Math.imul(j+3,668265263)^Math.imul(k+1,69069);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// The glasshouse over the road: white ribs and purlins, mostly open sky. Glass is only
// small opaque corner pieces. The far version keeps the main ribs and every third purlin.
export function buildHouse(track,slice,near,far){
  const H=HOUSE,bays=Math.round((H.to-H.from)/H.main)*2,at=k=>H.from+(H.to-H.from)*k/bays,N=H.steps,P=(k,i,inset=0)=>shellPoint(track,at(k),i/N,inset),white=0xf7faf6;
  for(let k=0;k<=bays;k++){
    const main=k%2===0,d=slice(at(k)),out=near[d],low=far[d],end=houseSteps(at(k));
    for(let i=0;i<end;i++){
      if(main){
        out.bar(P(k,i),P(k,i+1),.48,white);out.bar(P(k,i,1.15),P(k,i+1,1.15),.26,white,3);
        out.bar(P(k,i+(i%2)),P(k,i+1-(i%2),1.15),.11,white,3);
        if(i%2===0)low.bar(P(k,i),P(k,Math.min(end,i+2)),.52,white,3);
      }else out.bar(P(k,i),P(k,i+1),.18,white,3);
    }
    if(k===bays)break;
    if(end<N)for(const o of main?[out,low]:[out])o.bar(P(k,end),P(k+(o===low?2:1),end),.42,white,4);
    for(let i=1;i<end;i++){                // purlins and the glass left in the frame
      if(i%3!==0||main)out.bar(P(k,i),P(k+1,i),i%3?.11:.2,white,3);else out.bar(P(k,i),P(k+1,i),.2,white,3);
      if(main&&i%3===0)low.bar(P(k,i),P(k+2,i),.26,white,3);
    }
    for(let i=0;i<N;i++){
      if(i<3||i>N-4||spot(k,i,1)>.2)continue;            // a pane beside one rib, a third to half of the bay
      const e=.3+.25*spot(k,i,3),flip=spot(k,i,2)<.5,a=flip?k+1:k,b=flip?k:k+1,mix=(p,q)=>p.map((v,j)=>v+(q[j]-v)*e),A=P(a,i),B=P(a,i+1),mid=poseAt(track,at(k)),n=[mid.x-A[0],1-A[1],mid.y-A[2]],l=Math.hypot(...n);
      out.face([A,mix(A,P(b,i)),mix(B,P(b,i+1)),B],n.map(v=>v/l),[0xdcf3fb,0xc2e8f8,0xd6f2ea][Math.floor(spot(k,i,4)*3)],'pane');
    }
  }
  for(const s of [H.from,H.to]){            // open gables: a second arch just outside the walls and a fan of thin bars
    const d=slice(s),O=(i,portal)=>shellPoint(track,s,i/N,0,portal);
    const end=houseSteps(s,true);
    for(let i=0;i<end;i++){
      near[d].bar(O(i,true),O(i+1,true),.42,white);if(i%2===0)far[d].bar(O(i,true),O(Math.min(end,i+2),true),.5,white,3);
      const high=Math.min(O(i,true)[1],O(i+1,true)[1])>4.2;   // nothing but the two arches below eye lines
      if(i&&O(i,true)[1]>4.2){near[d].bar(O(i,true),O(i),.16,white,3);if(i%3===0)far[d].bar(O(i,true),O(i),.24,white,3);}
      const p=O(i,true),q=O(i+1,true),a=O(i),b=O(i+1),up=(u,v,t)=>u.map((x,j)=>x+(v[j]-x)*t),pose=poseAt(track,s),n=[-Math.cos(pose.heading)*(s===H.from?1:-1),0,-Math.sin(pose.heading)*(s===H.from?1:-1)];
      for(const [t,w] of [[.36,.14],[.7,.14]])if(high)near[d].bar(up(p,a,t),up(q,b,t),w,white,3);
      if(i>2&&i<N-3&&spot(i,5,9)<.45)for(const o of [near[d],far[d]])o.face([up(p,a,.7),a,b],n,i%2?0xdaf2fa:0xc4e9f6,'pane');
    }
  }
}
export function installGlassGate({renderer,scene,track,scenery,models}){
  const nothing={stats:()=>({districts:0}),setTrim(){},dispose(){}};
  let source=null;scenery?.traverse(o=>{if(o.isMesh)source=o;});
  if(!models||!source||track?.name!=='글라스 게이트'||source.geometry.index?.count!==SOURCE.triangles*3)return nothing;
  // Everything is built before the old mesh leaves the scene.
  const geometries=[],keep=g=>(geometries.push(g),g),group=name=>{const g=new THREE.Group();g.name=name;return g;};
  const {garden,yard,sheet}=glassMaterials(Math.min(4,renderer?.capabilities?.getMaxAnisotropy?.()??1));
  const slice=s=>Math.min(DISTRICTS-1,Math.floor(s/track.length*DISTRICTS)),stores=(v,i)=>Array.from({length:DISTRICTS},()=>store(v,i)),near=stores(56000,130000),far=stores(16000,30000),trim=stores(8000,16000),m=new THREE.Matrix4();
  SITES.forEach((row,i)=>{
    const kit=models[MODELS[row[0]][0]],d=slice(row[1]),e=siteMatrix(track,row,m).elements,petal=PETALS[row[6]],tone=.9+.2*spot(i,2,7);
    for(const p of kit.near)(kit.trim?trim:near)[d].part(e,row[5],petal,tone,p);
    for(const p of kit.far)far[d].part(e,row[5],petal,tone,p);
  });
  buildHouse(track,slice,near,far);
  for(const r of FENCES)for(let a=r[0];a<r[1];){  // cut where the slices change
    const d=slice(track.cum[a%track.count]);let b=a+1;while(b<r[1]&&slice(track.cum[b%track.count])===d)b++;
    fence(track,[a,b,r[2]],near[d],false);fence(track,[a,b,r[2]],far[d],true);a=b;
  }
  const mesh=(g,material,name)=>{const o=new THREE.Mesh(keep(g),material);o.name=name;o.matrixAutoUpdate=false;return o;};
  const root=group('ag07-glass-gate'),ornaments=[];
  const districts=near.map((s,i)=>{
    const detail=mesh(s.build(),garden,'ag07-glass-near-'+i),simple=mesh(far[i].build(),garden,'ag07-glass-far-'+i),lod=new THREE.LOD(),close=group('ag07-glass-close-'+i),{center,radius}=detail.geometry.boundingSphere;
    lod.name='ag07-glass-district-'+i;lod.position.copy(center);close.add(detail);
    if(trim[i].triangles){const o=mesh(trim[i].build(),garden,'ag07-glass-trim-'+i);close.add(o);ornaments.push(o);}
    for(const o of [close,simple]){o.position.copy(center).negate();o.updateMatrix();o.matrixAutoUpdate=false;}
    lod.addLevel(close,0);lod.addLevel(simple,radius+NEAR_MARGIN);lod.updateMatrix();lod.matrixAutoUpdate=false;root.add(lod);
    return {near:s.triangles,far:far[i].triangles,trim:trim[i].triangles,radius:+radius.toFixed(1)};
  });
  // Far background: hills, woods and distant domes, in eight parts for culling.
  const mid=[(Math.min(...track.xs)+Math.max(...track.xs))/2,(Math.min(...track.ys)+Math.max(...track.ys))/2],back=Array.from({length:8},()=>store(8000,24000));
  for(const [k,x,z,turn,scale,base] of FAR){
    const c=Math.cos(turn)*scale,s=Math.sin(turn)*scale;m.set(c,0,s,x,0,scale,0,base,-s,0,c,z,0,0,0,1);
    const part=back[Math.floor((Math.atan2(z-mid[1],x-mid[0])/Math.PI+1)*4)%8];for(const p of models[MODELS[k][0]].near)part.part(m.elements,scale,0xffffff,1,p);
  }
  const distance=group('ag07-glass-distance');back.forEach((s,i)=>{if(s.triangles)distance.add(mesh(s.build(),garden,'ag07-glass-distance-'+i));});
  const land=group('ag07-glass-yard');
  buildYard(track,DISTRICTS/2,BANK).forEach((c,i)=>{
    if(!c.idx.length)return;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(c.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(c.nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(c.col,4));
    g.setIndex(c.idx);g.computeBoundingSphere();land.add(mesh(g,yard,'ag07-glass-yard-'+i));
  });
  // The GLASS GATE arch, corner arrows and chicane posts are untouched parts of the old file.
  const kept=new THREE.BufferGeometry(),ix=source.geometry.index.array;for(const k of ['position','color'])kept.setAttribute(k,source.geometry.attributes[k]);
  kept.setIndex(new THREE.BufferAttribute(ix.constructor.from(SOURCE.keep.flatMap(([a,b])=>[...ix.subarray(a*3,b*3)])),1));
  const signs=mesh(kept,source.material,'ag07-glass-signs');
  root.add(distance,land);
  // Daylight, verge colours and roof shade; every value is put back on leaving.
  const undo=[],lights=[];scene.traverse(o=>{if(o.isDirectionalLight||o.isHemisphereLight)lights.push(o);});
  for(const o of lights){
    const old=[o.color.clone(),o.intensity,o.position.clone(),o.groundColor?.clone()];
    if(o.isDirectionalLight){o.color.setHex(GLASS_LIGHT.sun);o.intensity=GLASS_LIGHT.sunPower;o.position.set(...GLASS_LIGHT.direction);}
    else{o.groundColor.setHex(GLASS_LIGHT.ground);o.intensity=GLASS_LIGHT.fill;}
    undo.push(()=>{o.color.copy(old[0]);o.intensity=old[1];o.position.copy(old[2]);if(old[3])o.groundColor.copy(old[3]);});
  }
  const verge=scene.getObjectByName('grass');
  if(verge?.geometry.attributes.position.count===track.count*4){
    const g=verge.geometry,M=verge.material,old=[M.color.clone(),M.vertexColors],n=track.count,c=new Float32Array(n*12);
    for(let j=0;j<n*4;j++){const left=j<n*2;c.set(vergeTone(track,(j>>1)%n,left?-1:1,left?j%2===0:j%2===1),j*3);}
    g.setAttribute('color',new THREE.BufferAttribute(c,3));M.color.setHex(0xffffff);M.vertexColors=true;M.needsUpdate=true;
    undo.push(()=>{g.dispose();g.deleteAttribute('color');M.color.copy(old[0]);M.vertexColors=old[1];M.needsUpdate=true;});
  }
  const road=scene.getObjectByName('asphalt');if(road)undo.push(shadeRoad(road,track));
  const dome=scene.getObjectByName('ag07-cloud-dome');
  if(dome?.material.map){const M=dome.material,old=M.map,sky=skyTexture();M.map=sky;undo.push(()=>{M.map=old;sky.dispose();});}
  // The shared kit was surveyed for ground three metres lower and would stand half buried here.
  const shared=scene.getObjectByName('ag07-common-trackside');if(shared){shared.visible=false;undo.push(()=>{shared.visible=true;});}
  const parent=source.parent;parent.remove(source);parent.add(signs);scene.add(root);
  let disposed=false,trimOn=true;
  return {
    stats:()=>({districts:DISTRICTS,sites:SITES.length,fences:FENCES.length,trim:trimOn,distance:back.map(s=>s.triangles),slices:districts}),
    setTrim(on){trimOn=!!on;for(const o of ornaments)o.visible=trimOn;},   // small decorations as one switch
    dispose(){
      if(disposed)return;disposed=true;root.removeFromParent();signs.removeFromParent();parent.add(source);for(const f of undo.reverse())f();
      for(const g of geometries)g.dispose();garden.dispose();yard.dispose();sheet.dispose();
    },
  };
}
