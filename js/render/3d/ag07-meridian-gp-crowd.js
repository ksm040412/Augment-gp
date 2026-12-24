// Meridian GP only: the full house. One small low-poly figure per seat up close
// (one draw per slice of the lap, 20 bytes per person), and blocks of the same
// colours in the simple far model. Seats come from SEATS; no timer, no random draw.
import * as THREE from '../../../vendor/three/three.module.js';

const hash=(i,j)=>{let n=Math.imul(i+17,374761393)^Math.imul(j+7,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
const rgb=h=>[h>>16&255,h>>8&255,h&255];
const SHIRTS=[0xf6f5ef,0xf6f5ef,0xf2c23c,0xd9402f,0x2f6fd0,0x18a596,0xf08a2c,0xe56a9a,0x24365f,0x8e5bd9,0x8fc4ea,0x59a84c].map(rgb);
// Seats of one site in model space: [u, h, v, facing the road ? 1 : -1, r, g, b, mood, standing, row].
// Mood 0~1: arms up above .68, a small flag above .93. `team` colours part of the shirts.
export function seatsOf(blocks,team,seed){
  const out=[],own=rgb(team);
  blocks.forEach((b,k)=>{
    const pitch=b.pitch??.6,n=Math.floor(b.w/pitch),loose=b.loose??.07,fill=b.fill??.985;
    for(let j=0;j<b.rows;j++)for(let i=0;i<n;i++){
      const id=k*40000+j*400+i,r=q=>hash(id*7+q,seed),u=-b.w/2+(i+.5)*pitch+(r(1)-.5)*2*loose*pitch;
      if(r(2)>fill||b.aisles?.some(a=>Math.abs(a-u)<.62))continue;
      const t=j+(b.loose?(r(3)-.5)*2*loose:0),c=r(4)<.34?own:SHIRTS[Math.floor(r(5)*SHIRTS.length)];
      out.push([u,b.h0+t*b.dh,b.v0+t*b.dv,b.back?-1:1,...c,r(6),b.stand?1:0,k*100+j]);
    }
  });
  return out;
}
// Figure facing +z, feet at 0. `role` = shirt, skin, hair, trousers; `part` = 0 body, 1 raised arms, 2 flag.
function figure(standing){
  const pos=[],nor=[],role=[],part=[],idx=[],ROLE={shirt:[255,0,0,0],skin:[0,255,0,0],hair:[0,0,255,0],legs:[0,0,0,255]};
  const face=(p,n,c,k=0)=>{const at=pos.length/3;p.forEach((q,i)=>{pos.push(...q);nor.push(...n);role.push(...ROLE[Array.isArray(c)?c[i>>1]:c]);part.push(k);});idx.push(at,at+1,at+2,at,at+2,at+3);};
  const block=(w0,w1,d,y0,y1,c,top,back)=>{       // tapered box, no bottom
    const a=w0/2,b=w1/2,e=d/2;
    face([[-a,y0,e],[a,y0,e],[b,y1,e],[-b,y1,e]],[0,0,1],c);face([[a,y0,e],[a,y0,-e],[b,y1,-e],[b,y1,e]],[1,0,0],c);face([[-a,y0,-e],[-a,y0,e],[-b,y1,e],[-b,y1,-e]],[-1,0,0],c);
    if(top)face([[-b,y1,e],[b,y1,e],[b,y1,-e],[-b,y1,-e]],[0,1,0],top);
    if(back)face([[a,y0,-e],[-a,y0,-e],[-b,y1,-e],[b,y1,-e]],[0,0,-1],back);
  };
  const o=standing?.42:0;
  if(standing)block(.3,.34,.24,0,.86,'legs',null,'legs');
  block(.4,.5,.28,standing?.84:.36,.98+o,'shirt','shirt',standing&&'shirt');block(.2,.24,.22,1.0+o,1.28+o,['skin','hair'],'hair',standing&&'hair');   // skin fades into hair or a cap
  for(const s of [-1,1])face([[s*.2,.86+o,.12],[s*.3,.86+o,.12],[s*.45,1.5+o,.16],[s*.34,1.5+o,.16]],[0,0,1],s>0?'skin':'shirt',1);
  face([[.38,1.5+o,.16],[1.0,1.58+o,.1],[1.0,1.98+o,.1],[.38,1.92+o,.16]],[0,0,1],'shirt',2);
  return {pos,nor,role,part,idx};
}
const BODY=[figure(false),figure(true)];
export const FIGURE_TRIANGLES=BODY.map(b=>b.idx.length/3);
export function crowdMaterial(){
  const m=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});m.name='AG07 Meridian crowd';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  m.onBeforeCompile=s=>{
    s.vertexShader=swap('attribute vec4 role; attribute float part; attribute vec4 seat; attribute vec4 shirt; varying vec3 vFan;\n'+s.vertexShader,'#include <beginnormal_vertex>',`
      float mdC=cos(seat.w),mdS=sin(seat.w);
      vec3 objectNormal=vec3(mdC*normal.x+mdS*normal.z,normal.y,mdC*normal.z-mdS*normal.x);`);
    s.vertexShader=swap(s.vertexShader,'#include <begin_vertex>',`
      float mdPick=fract(shirt.a*37.);
      float mdShow=part<.5?1.:step(part<1.5?.68:.93,shirt.a);
      vec3 mdP=position*(.98+.16*mdPick)*mdShow;
      vec3 transformed=seat.xyz+vec3(mdC*mdP.x+mdS*mdP.z,mdP.y,mdC*mdP.z-mdS*mdP.x);
      vec3 mdSkin=mix(vec3(.74,.45,.30),vec3(.26,.13,.075),step(.72,mdPick)*.8);
      vec3 mdHair=mix(vec3(.055,.035,.025),shirt.rgb*shirt.rgb,step(.4,fract(mdPick*13.)));
      vFan=shirt.rgb*shirt.rgb*role.r+mdSkin*role.g+mdHair*role.b+vec3(.035,.05,.10)*role.a;
      if(part>1.5)vFan=vec3(.86,.55,.08);`);
    s.fragmentShader=swap('varying vec3 vFan;\n'+s.fragmentShader,'#include <color_fragment>','diffuseColor.rgb*=vFan;');
  };
  m.customProgramCacheKey=()=>'ag07-meridian-crowd-1';
  return m;
}
// people: [x, y, z, angle, r, g, b, mood] in world space.
export function crowdMesh(people,standing,material,name){
  const b=BODY[standing],g=new THREE.InstancedBufferGeometry(),n=people.length,seat=new Float32Array(n*4),shirt=new Uint8Array(n*4),box=new THREE.Box3(),p=new THREE.Vector3();
  g.setAttribute('position',new THREE.Float32BufferAttribute(b.pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.nor,3));
  g.setAttribute('role',new THREE.BufferAttribute(new Uint8Array(b.role),4,true));g.setAttribute('part',new THREE.Float32BufferAttribute(b.part,1));g.setIndex(b.idx);
  people.forEach((q,i)=>{seat.set(q.slice(0,4),i*4);shirt.set([q[4],q[5],q[6],Math.round(q[7]*255)],i*4);box.expandByPoint(p.set(q[0],q[1],q[2]));});
  g.setAttribute('seat',new THREE.InstancedBufferAttribute(seat,4));g.setAttribute('shirt',new THREE.InstancedBufferAttribute(shirt,4,true));g.instanceCount=n;
  g.boundingSphere=box.getBoundingSphere(new THREE.Sphere());g.boundingSphere.radius+=2.5;
  const o=new THREE.Mesh(g,material);o.name=name;o.matrixAutoUpdate=false;return o;
}
// The same people as blocks of colour: `size` neighbours per block, plus a band of heads.
export function crowdBlocks(seats,size,face){
  for(let i=0;i<seats.length;){
    const a=seats[i];let j=i+1;while(j<seats.length&&j-i<size&&seats[j][9]===a[9]&&Math.abs(seats[j][0]-seats[j-1][0])<1.6)j++;
    const run=seats.slice(i,j),n=run.length,mean=k=>run.reduce((s,q)=>s+q[k],0)/n,lin=k=>run.reduce((s,q)=>s+(q[k]/255)**2,0)/n;
    const u0=a[0]-.27,u1=run.at(-1)[0]+.27,h=mean(1),v=mean(2),d=a[3],lift=a[8]*.42,up=.1*run.filter(q=>q[7]>.68).length/n;
    const low=h+(a[8]?0:.36),mid=h+1.0+lift,top=h+1.27+lift+up;
    face([[u0,low,v+.14*d],[u1,low,v+.14*d],[u1,mid,v+.14*d],[u0,mid,v+.14*d]],d,[4,5,6].map(lin));
    const shirt=[4,5,6].map(lin),head=[.4,.25,.17].map((c,k)=>c*.62+shirt[k]*.38);
    face([[u0+.15,mid,v+.12*d],[u1-.15,mid,v+.12*d],[u1-.15,top,v+.1*d],[u0+.15,top,v+.1*d]],d,head);
    i=j;
  }
}
