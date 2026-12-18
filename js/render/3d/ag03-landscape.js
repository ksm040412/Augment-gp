// AG03 visual prototype only. The six Blender scenery groups are preserved in
// spatial tiles. The gameplay mesh positions and indices are never replaced.
import * as THREE from '../../../vendor/three/three.module.js';
import { poseAt, project } from '../../sim/track.js';
import { offsetPointAt } from './track-geometry.js';

const url=(name)=>new URL('../../../art/ag03/'+name,import.meta.url);
async function get(name){
  const response=await fetch(url(name));
  if(!response.ok)throw new Error('AG03 landscape '+name+': '+response.status);
  return response;
}
export async function loadAG03Landscape(){
  const [meta,raw]=await Promise.all([
    get('map-scenery.json').then(r=>r.json()), get('map-scenery.bin').then(r=>r.arrayBuffer()),
  ]);
  if(meta.version!==1||!Array.isArray(meta.tiles)||raw.byteLength!==meta.vertices*24)
    throw new Error('Invalid AG03 scenery package');
  let sum=0;
  for(const [, , first,count] of meta.tiles){
    if(first!==sum||!Number.isInteger(count)||count<=0||count%3!==0)throw new Error('Invalid AG03 scenery tile');
    sum+=count;
  }
  if(sum!==meta.vertices)throw new Error('Incomplete AG03 scenery tiles');
  return {meta,data:new Float32Array(raw)};
}
const makeRandom=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const rgb=(hex)=>new THREE.Color(hex);
function texture(w,h,paint,renderer){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  paint(c.getContext('2d'));
  const t=new THREE.CanvasTexture(c);
  t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
function sky(renderer){
  const t=texture(256,256,c=>{
    const g=c.createLinearGradient(0,0,0,256);
    ['#358acc','#71b9f0','#eaf7ff','#8b949c','#383838','#444'].forEach((v,i)=>g.addColorStop([0,.37,.505,.51,.65,1][i],v));
    c.fillStyle=g;c.fillRect(0,0,256,256);
  },renderer);
  t.mapping=THREE.EquirectangularReflectionMapping;
  return t;
}
function ground(renderer){
  const r=makeRandom(16329);
  const t=texture(512,512,c=>{
    const img=c.createImageData(512,512);
    for(let i=0;i<img.data.length;i+=4){
      const n=84+r()*29-3*Math.cos(i%2048/38);
      img.data[i]=n;img.data[i+1]=n;img.data[i+2]=n+3;img.data[i+3]=255;
    }
    c.putImageData(img,0,0);
  },renderer);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  return t;
}
function uvXZ(geo,span){
  const p=geo.attributes.position, uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i)/span;uv[i*2+1]=p.getZ(i)/span;}
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
function material(color,roughness=.86,metalness=0,rest={}){
  return new THREE.MeshStandardMaterial({color,roughness,metalness,...rest});
}

function buildTiles(scene,pack){
  const mat=material(0xffffff,.86,0,{vertexColors:true,side:THREE.DoubleSide});
  const layer=new THREE.Group();
  layer.name='ag03-blender-scenery';
  for(const [x,z,first,count] of pack.meta.tiles){
    const geometry=new THREE.BufferGeometry();
    const data=new THREE.InterleavedBuffer(pack.data.subarray(first*6,(first+count)*6),6);
    geometry.setAttribute('position',new THREE.InterleavedBufferAttribute(data,3,0));
    geometry.setAttribute('color',new THREE.InterleavedBufferAttribute(data,3,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.name='ag03-map-tile-'+x+'-'+z;
    layer.add(mesh);
  }
  scene.add(layer);
  return layer;
}
const FENCE_END=206;
function edgeAt(track,s,side,clearance){
  const p=poseAt(track,s);
  const w=(p.halfWidth+track.grass+clearance)*side;
  const q=offsetPointAt(track,s,w);
  return [q.x,q.y,p.heading];
}
function chainLink(renderer,track,scene){
  const tex=texture(128,128,c=>{
    c.strokeStyle='#263746';c.lineWidth=6;
    c.beginPath();c.moveTo(0,0);c.lineTo(128,128);c.moveTo(128,0);c.lineTo(0,128);c.stroke();
  },renderer);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  const data=[],uv=[], index=[];
  // Only outside the left crash wall, not on the inside of the grass runoff.
  for(let s=-32,k=0;s<=FENCE_END;s+=2,k++){
    const [x,z]=edgeAt(track,s,-1,1.12);
    data.push(x,1.05,z,x,3.60,z);
    uv.push(k*2.8,0,k*2.8,9);
    if(k){const v=2*k;index.push(v-2,v-1,v,v-1,v+1,v);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeBoundingSphere();
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:tex,alphaTest:.25,side:THREE.DoubleSide}));
  m.name='ag03-opening-catch-fence';scene.add(m);
}
function rubber(renderer,track,scene){
  const map=texture(128,8,c=>{
    const g=c.createLinearGradient(0,0,128,0);
    [[0,0],[.12,.025],[.30,.33],[.40,.11],[.54,.14],[.65,.30],[.84,.05],[1,0]].forEach(([i,a])=>g.addColorStop(i,'rgba(22,19,21,'+a+')'));
    c.fillStyle=g;c.fillRect(0,0,128,8);
  },renderer);
  const sections=[],uv=[],ids=[], n=Math.ceil(track.length/7);
  const w=s=>4.0+.35*Math.sin(s*.012);
  for(let i=0;i<=n;i++){
    const s=track.length*i/n, q=poseAt(track,s);
    const wear=THREE.MathUtils.clamp(-q.halfWidth*.20*Math.sin(s*.015)+.35,-1.4,1.4);
    for(const o of [-w(s)/2,w(s)/2]){
      const p=offsetPointAt(track,s,wear+o);sections.push(p.x,.004,p.y);
    }
    uv.push(0,0,1,0);
    if(i){const j=2*i;ids.push(j-2,j-1,j,j-1,j+1,j);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(sections,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ids);g.computeBoundingSphere();
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.56,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  m.name='ag03-asphalt-rubber';scene.add(m);
}
function branding(renderer,text,bg,width,height){
  const t=texture(1024,128,c=>{
    c.fillStyle=bg;c.fillRect(0,0,1024,128);c.fillStyle='#fff';
    c.font='italic 900 88px sans-serif';c.textAlign='center';c.fillText(text,512,96);
    c.fillStyle='#00d2cc';
    for(const first of [0,800])for(let i=0;i<4;i++)c.fillRect(first+i*56,(i%2)*64,56,64);
  },renderer);
  return new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:t,side:THREE.FrontSide}));
}
function extras(renderer,track,scene){
  const groups=new Map(), t=new THREE.Object3D(), rand=makeRandom(752);
  const mat=material(0xffffff,.82,.03), box=new THREE.BoxGeometry(1,1,1);
  const audit={railMinClearance:Infinity,skippedPalms:0};
  const steel=0x84939b, black=0x1c2935, rail=0xc1cad1;
  function put(kind,x,y,z,w,h,d,c,rx=0,ry=0,rz=0){
    const key=kind+':'+Math.floor(x/50)+':'+Math.floor(z/130);
    let a=groups.get(key);
    if(!a){a=[];groups.set(key,a);}
    t.position.set(x,y,z);t.scale.set(w,h,d);t.rotation.set(rx,ry,rz);t.updateMatrix();
    a.push([t.matrix.clone(),rgb(c)]);
  }
  for(const side of [-1,1]){
    for(let s=-32;s<FENCE_END;s+=3){
      const [x,z,a]=edgeAt(track,s,side,1.12);
      put('rail',x,.58,z,.14,1.16,.16,black,0,-a);
      if(side===-1){
        put('rail',x,2.08,z,.07,2.9,.07,steel,0,-a);
        put('rail',x,3.66,z,.075,.56,.075,steel,.39,-a);
      }
    }
    for(let from=-32;from<FENCE_END;from+=5){
      const to=Math.min(from+5,FENCE_END), [ax,az]=edgeAt(track,from,side,.90),[bx,bz]=edgeAt(track,to,side,.90);
      const x=(ax+bx)/2,z=(az+bz)/2, ang=Math.atan2(bz-az,bx-ax), len=Math.hypot(bx-ax,bz-az);
      const p=project(track,x,z);
      audit.railMinClearance=Math.min(audit.railMinClearance,Math.abs(p.lateral)-p.halfWidth-track.grass-.12);
      for(const h of [.25,.51,.77])put('rail',x,h,z,len,.05,.13,black,0,-ang);
      for(const h of [.33,.59,.85])put('rail',x,h,z,len,.056,.13,rail,0,-ang);
      if(side===-1)for(const h of [1.08,2.32,3.55])put('rail',x,h,z,len,.027,.028,steel,0,-ang);
    }
  }
  // Preserve plausible collision silhouettes: gantry uprights behind both
  // canonical barriers, and its sign well above the race surface.
  const s=48.6,g=poseAt(track,s), barrier=g.halfWidth+track.grass;
  for(const side of [-1,1]){
    const [x,z,a]=edgeAt(track,s,side,1.42);
    put('gantry',x,3.0,z,.48,6,.48,0x425668,0,-a);
  }
  put('gantry',g.x,5.64,g.y,.55,.30,2*(barrier+1.65),black,0,-g.heading);
  const gate=branding(renderer,'AUGMENT GP','#102839',23.4,2.05);
  gate.rotation.y=-Math.PI/2-g.heading;
  gate.position.set(g.x-Math.cos(g.heading)*.28,6,g.y-Math.sin(g.heading)*.28);
  gate.name='ag03-opening-gantry-sign';scene.add(gate);
  chainLink(renderer,track,scene);
  const colors=[0xf6ebd4,0x22879a,0xc43a31,0xffb32d,0x184771,0xfcf1e5,0x242d3e];
  // Coordinates here align to the existing Blender seating treads.
  for(const a of [-14,26,66])for(let row=0;row<7;row++)for(let j=0;j<52;j++){
    if(rand()<.13)continue;
    const x=a+j*.68+.35,y=1.44+row*.53,z=-31.52-row*.84,h=.55+rand()*.32;
    put('crowd',x,y+h/2,z,.42,h,.34,colors[Math.floor(rand()*7)]);
    put('crowd',x,y+h+.125,z,.24,.27,.23,rand()<.4?0x905b45:0xe5ae81);
    put('crowd',x,y+h+.27,z,.27,.11,.28,colors[Math.floor(rand()*7)]);
  }
  const bannerGroups=new Map([['HARBOR',[]],['AG RACING',[]]]);
  for(let x=9;x<165;x+=12){
    put('pit',x,5.9,22.09,11.9,1.42,.26,black);
    put('pit',x,7.5,22.23,11.9,1.6,.23,0x375262);
    for(let j=-5;j<=5;j+=2)put('pit',x+j,7.48,22,.09,1.6,.16,steel);
    put('pit',x,8.4,21.5,12,.18,2,0xe9eae1);
    bannerGroups.get(x%24===9?'HARBOR':'AG RACING').push(x);
  }
  for(const [title,positions] of bannerGroups){
    const art=branding(renderer,title,title==='HARBOR'?'#162e45':'#c83c29',11.6,1.32);
    const signage=new THREE.InstancedMesh(art.geometry,art.material,positions.length);
    t.rotation.set(0,Math.PI,0);t.scale.set(1,1,1);
    for(let i=0;i<positions.length;i++){
      t.position.set(positions[i],5.92,21.89);t.updateMatrix();signage.setMatrixAt(i,t.matrix);
    }
    signage.name='ag03-pit-banner-'+title.toLowerCase();signage.computeBoundingSphere();scene.add(signage);
  }
  for(const s of [25,39,61,87,102,134,157]){
    const [x,z]=edgeAt(track,s,-1,5.9), h=6+rand()*4;
    const p=project(track,x,z);
    if(Math.abs(p.lateral)-p.halfWidth-track.grass<4.5){audit.skippedPalms++;continue;}
    put('palm',x,h/2,z,.29,h,.28,0x77563d);
    for(let j=0;j<12;j++){
      const t=j*2.4,r=2+rand()*1.7;
      for(let l=0;l<5;l++){
        const u=(l+.5)/5;
        put('palm',x+u*r*Math.cos(t),h+u*2.7-u*u*3+rand()*.15,z-u*r*Math.sin(t),r/4.6,.11,.72*(1-u*.72),[0x617e28,0x85a52b,0x3c682f][j%3],0,t,Math.atan((2.7-6*u)/r));
      }
    }
  }
  for(let x=250;x<650;x+=24){
    const h=12+rand()*46,z=-70-rand()*65;
    const p=project(track,x,z);
    if(Math.abs(p.lateral)-p.halfWidth-track.grass<18)continue;
    put('city',x,h/2,z,16,h,18,0x849cb1);
    for(let j=4;j<h;j+=3)put('city',x,j,z,16.1,.62,18.1,0x536c81);
    put('city',x,h+1,z,9,2,11,steel);
  }
  for(const [name,list] of groups){
    const m=new THREE.InstancedMesh(box,mat,list.length);
    for(let i=0;i<list.length;i++){
      m.setMatrixAt(i,list[i][0]);m.setColorAt(i,list[i][1]);
    }
    m.name='ag03-detail-'+name;m.computeBoundingSphere();scene.add(m);
  }
  return {...audit,batches:groups.size,pieces:[...groups.values()].reduce((n,rs)=>n+rs.length,0)};
}
export function installAG03Landscape(pack,{renderer,scene,track,meshes,ambient,sun,sea}){
  const env=sky(renderer);
  scene.background=env;scene.environment=env;scene.environmentIntensity=.48;
  scene.fog=new THREE.FogExp2(0xc9e1ef,.0026);
  ambient.color.set(0xffffff);ambient.groundColor.set(0xa3afbd);ambient.intensity=.86;
  sun.color.set(0xfff2dc);sun.intensity=2.24;sun.position.set(-20,29,-21);
  // Soft car/contact shadows are handled by vehicle art. No additional
  // scene-wide shadow pass (also avoids doubling rear-view drawing).
  const asphalt=material(0xffffff,.86,0,{map:ground(renderer),polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
  uvXZ(meshes.asphalt.geometry,14);
  meshes.asphalt.material=asphalt;
  meshes.grass.material=material(0x6e963c,.94,0);
  meshes.wall.material=material(0xaebac2,.72,.08);
  meshes.markings.material=material(0xffffff,.81,0,{vertexColors:true});
  sea.material=material(0x288da4,.70,.04,{polygonOffset:true,polygonOffsetFactor:6,polygonOffsetUnits:6});
  const map=buildTiles(scene,pack);
  rubber(renderer,track,scene);
  const detail=extras(renderer,track,scene);
  return Object.freeze({tiles:map.children.length,sceneryTriangles:pack.meta.vertices/3,...detail});
}
