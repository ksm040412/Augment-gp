// Harbor Ring only: land beside the course (quay concrete, paving, sand, planting,
// boardwalk), painted walls and turf shading. Pictures only: the asphalt, grass and
// wall meshes keep their vertices, and nothing here is read by the race.
import * as THREE from '../../../vendor/three/three.module.js';
import {offsetPoint,WALL} from './track-geometry.js';

export const KINDS=Object.freeze({slab:0,paver:1,soil:2,deck:3});
const SIZE=256,TILE=12;                                    // one pattern tile covers 12 m (제안)
const wave=(x,y,s)=>{let n=Math.imul(x+91,374761393)^Math.imul(y+17,668265263)^Math.imul(s+3,69069);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296;};
function noise(u,v,p,s){const i=Math.floor(u),j=Math.floor(v),e=t=>t*t*(3-2*t),f=e(u-i),g=e(v-j),h=(a,b)=>wave((a%p+p)%p,(b%p+p)%p,s);return (h(i,j)*(1-f)+h(i+1,j)*f)*(1-g)+(h(i,j+1)*(1-f)+h(i+1,j+1)*f)*g;}
// R concrete slabs · G paving stones · B sand and soil · A planks; .5 leaves the colour as it is.
export function patternPixels(){
  const out=new Uint8Array(SIZE*SIZE*4),near=(x,n)=>{const f=x*n-Math.round(x*n);return Math.abs(f)/n*TILE;};
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const u=(x+.5)/SIZE,v=(y+.5)/SIZE,big=noise(u*5,v*5,5,1)-.5,mid=noise(u*19,v*19,19,2)-.5,fine=noise(u*90,v*90,90,3)-.5;
    const joint=Math.min(near(u,2),near(v,2)),slab=wave(Math.floor(u*2),Math.floor(v*2),8)-.5;
    const row=Math.floor(v*20),brick=u*10+(row%2)*.5,gap=Math.min(Math.abs(brick-Math.round(brick))*1.2,near(v,20)),stone=wave(Math.floor(brick)%10,row,9)-.5;
    const plank=Math.floor(u*48),slit=near(u,48);
    const a=(y*SIZE+x)*4;
    [.5+.16*big+.12*mid+.08*fine+.09*slab-(joint<.06?.17:0),.5+.10*big+.26*stone+.10*fine-(gap<.05?.13:0),.5+.24*big+.20*mid+.22*fine,.5+.30*(wave(plank,3,5)-.5)+.12*fine-(slit<.03?.24:0)]
      .forEach((q,k)=>{out[a+k]=Math.round(255*Math.max(0,Math.min(1,q)));});
  }
  return out;
}
function groundMaterial(renderer){
  const map=new THREE.DataTexture(patternPixels(),SIZE,SIZE,THREE.RGBAFormat,THREE.UnsignedByteType);
  map.name='AG07 Harbor ground patterns';map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());map.needsUpdate=true;
  const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.FrontSide});
  m.name='AG07 Harbor ground';
  m.customProgramCacheKey=()=>'ag07-harbor-ground-v1';
  m.onBeforeCompile=s=>{
    s.uniforms.groundPattern={value:map};
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 groundKind;varying vec4 vGroundKind;varying vec2 vGroundAt;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>\nvGroundKind=groundKind;vGroundAt=position.xz/${TILE.toFixed(1)};`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vGroundKind;varying vec2 vGroundAt;uniform sampler2D groundPattern;')
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=.42+1.16*dot(texture2D(groundPattern,vGroundAt),vGroundKind);');
  };
  return {material:m,map};
}
const wrap=(track,s)=>(s%track.length+track.length)%track.length;
export function pointsBetween(track,from,to){              // track points inside [from,to], across the finish line if needed
  const a=wrap(track,from),b=wrap(track,to),out=[];
  let i=track.cum.findIndex(c=>c>=a-1e-6);if(i<0)i=0;
  for(let n=0;n<=track.count;n++){const k=(i+n)%track.count;out.push(k);if(Math.abs(track.cum[k]-b)<1.05&&n>0)break;}
  return out;
}
// BANDS [from, to, side, first metre beyond the wall, last metre, height, kind, colour, skirt depth or 0, outer height?]
// PLATES [height, kind, colour, skirt depth, x, z, x, z, …]
export function buildGround(track,BANDS,PLATES){
  const pos=[],nor=[],col=[],kind=[],idx=[],paint=new THREE.Color();
  const vert=(x,y,z,n,k,c,shade=1)=>{pos.push(x,y,z);nor.push(...n);col.push(c.r*shade,c.g*shade,c.b*shade);for(let q=0;q<4;q++)kind.push(q===k?1:0);return pos.length/3-1;};
  const quad=(a,b,c,d)=>idx.push(a,b,c,a,c,d);
  for(const [from,to,side,w0,w1,h,k,colour,skirt,h1=h] of BANDS){
    paint.set(colour);
    const list=pointsBetween(track,from,to);let last=null;
    const at=(i,w)=>offsetPoint(track,i,side*(track.hw[i]+track.grass+WALL.thickness+w));
    for(const i of list){
      const p=at(i,w0),q=at(i,w1),out=[-track.ty[i]*side,0,track.tx[i]*side];
      const row=[vert(p.x,h,p.y,[0,1,0],k,paint),vert(q.x,h1,q.y,[0,1,0],k,paint)];
      if(skirt)row.push(vert(q.x,h1,q.y,out,0,paint,.8),vert(q.x,h1-skirt,q.y,out,0,paint,.55));
      if(last){
        if(side>0){quad(last[1],row[1],row[0],last[0]);if(skirt)quad(last[3],row[3],row[2],last[2]);}
        else{quad(last[0],row[0],row[1],last[1]);if(skirt)quad(last[2],row[2],row[3],last[3]);}
      }
      last=row;
    }
  }
  for(const [h,k,colour,skirt,...xz] of PLATES){
    paint.set(colour);
    const n=xz.length/2,ring=Array.from({length:n},(_,i)=>[xz[i*2],xz[i*2+1]]);
    let area=0;ring.forEach(([x,z],i)=>{const [a,b]=ring[(i+1)%n];area+=x*b-a*z;});
    if(area>0)ring.reverse();                              // seen from above
    const top=ring.map(([x,z])=>vert(x,h,z,[0,1,0],k,paint));
    for(let i=1;i+1<n;i++)idx.push(top[0],top[i],top[i+1]);
    if(skirt)ring.forEach(([x,z],i)=>{
      const [a,b]=ring[(i+1)%n],L=Math.hypot(a-x,b-z)||1,o=[-(b-z)/L,0,(a-x)/L];
      const e=[vert(x,h,z,o,0,paint,.8),vert(a,h,b,o,0,paint,.8),vert(a,h-skirt,b,o,0,paint,.55),vert(x,h-skirt,z,o,0,paint,.55)];
      quad(e[0],e[3],e[2],e[1]);
    });
  }
  return {pos,nor,col,kind,idx};
}
export function installGround({renderer,track},{BANDS,PLATES}){
  const g=buildGround(track,BANDS,PLATES),geometry=new THREE.BufferGeometry(),{material,map}=groundMaterial(renderer);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(g.pos,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(Int8Array.from(g.nor,x=>Math.round(x*127)),3,true));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(g.col,3));
  geometry.setAttribute('groundKind',new THREE.BufferAttribute(Uint8Array.from(g.kind,x=>x*255),4,true));
  geometry.setIndex(g.pos.length/3>65535?new THREE.Uint32BufferAttribute(g.idx,1):new THREE.Uint16BufferAttribute(g.idx,1));geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,material);mesh.name='ag07-harbor-ground';mesh.matrixAutoUpdate=false;
  return {mesh,dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();map.dispose();}};
}

// The AG05 surface programs stay; one more step repaints turf and wall by district.
// WALLS [lap metre where the colour starts, r, g, b (linear), every other panel white 0|1]
export const WALLS=Object.freeze([[0,.055,.115,.19,0],[470,.05,.24,.30,0],[862,.44,.055,.04,1],[1062,.06,.30,.33,0],[1180,.045,.105,.23,0],[1600,.42,.15,.07,0],[2130,.05,.27,.29,1],[2240,.055,.115,.19,0]]);
// Turf keeps its shape and physics; only the picture changes by district.
// TURF_ZONES [lap metre, dark rgb, light rgb (linear), mowing 0 along | 1 across | 2 checks, dryness, border 0 sand | 1 flowers | 2 shingle]
export const TURF_ZONES=Object.freeze([
  [0,[.108,.178,.066],[.178,.252,.092],1,.18,2],      // port: short service grass, shingle strip at the wall
  [470,[.225,.215,.092],[.330,.300,.135],0,.95,0],    // breakwater: dry coastal grass running into sand
  [865,[.165,.200,.078],[.262,.280,.112],0,.60,0],    // lighthouse: the same grass, greener
  [1130,[.062,.182,.066],[.112,.285,.094],0,0,1],     // marina: lawn mown along the promenade
  [1585,[.058,.140,.046],[.118,.232,.064],2,0,1],     // town: park lawn mown in checks
  [2130,[.108,.178,.066],[.178,.252,.092],1,.18,2],
]);
const v3=c=>'vec3('+c.map(x=>x.toFixed(3)).join(',')+')';
const TURF=`
  float hrLap=agS<0.?agS+agCourseLength:agS,hrWide=fwidth(agEdge);
  vec3 hrDark=${v3(TURF_ZONES[0][1])},hrLight=${v3(TURF_ZONES[0][2])};
  vec4 hrKind=vec4(1.,.18,0.,1.);                                                       // across, dry, flowers, shingle
  float hrCheck=0.,hrZone;
${TURF_ZONES.slice(1).map(([s,dark,light,mow,dry,border])=>`  hrZone=smoothstep(${(s-14).toFixed(1)},${(s+14).toFixed(1)},hrLap+(agBig.r-.5)*26.);hrDark=mix(hrDark,${v3(dark)},hrZone);hrLight=mix(hrLight,${v3(light)},hrZone);hrKind=mix(hrKind,vec4(${mow===1?1:0}.,${dry.toFixed(2)},${border===1?1:0}.,${border===2?1:0}.),hrZone);hrCheck=mix(hrCheck,${mow===2?1:0}.,hrZone);`).join('\n')}
  float hrAlong=smoothstep(-.35,.35,sin(agEdge*1.2566+.25)),hrAcross=smoothstep(-.12,.12,sin(hrLap*.5236));
  float hrMow=mix(mix(hrAlong,hrAcross,hrKind.x),abs(hrAlong-hrAcross),hrCheck);
  hrMow=mix(.5,hrMow,(1.-smoothstep(.10,.55,hrWide))*(1.-.8*hrKind.y));
  vec3 hrTurf=mix(hrDark,hrLight,hrMow)*(.80+.46*agBig.r+.50*(agBlade.g-.5));
  float hrTuft=smoothstep(.46,.66,.6*agBig.b+.4*agBlade.b);
  hrTurf=mix(hrTurf,vec3(.315,.300,.130),hrTuft*(.10+.50*hrKind.y));
  vec4 hrLeaf=texture2D(agDetail,agP/1.3);
  float hrNear=1.-smoothstep(.12,.6,hrWide),hrRagged=(agBig.g-.5)*2.6+(hrLeaf.b-.5)*.8;
  vec3 hrSand=vec3(.500,.400,.235)*(.84+.32*hrLeaf.r);
  hrTurf=mix(hrTurf,hrSand,smoothstep(5.6,8.2,agEdge+hrRagged*1.5)*hrKind.y*.9);          // sand blown in from the wall
  vec3 hrShingle=vec3(.430,.375,.290)*(.68+.62*hrLeaf.r);
  hrTurf=mix(hrTurf,hrShingle,smoothstep(8.25,8.45,agEdge)*hrKind.w);
  vec3 hrFlower=mix(vec3(.72,.10,.16),vec3(.80,.50,.07),step(.5,fract(floor(agS/9.)*.5)));
  vec3 hrHedge=mix(vec3(.050,.125,.040)*(.6+.9*hrLeaf.g),hrFlower,mix(.50,smoothstep(.48,.58,hrLeaf.r),hrNear)*.88);
  hrTurf=mix(hrTurf,hrHedge,smoothstep(7.9,8.1,agEdge)*hrKind.z);
  hrTurf*=1.-.26*smoothstep(9.2,10.,agEdge);
  diffuseColor.rgb=mix(hrTurf,vec3(.21,.18,.115),(1.-smoothstep(.04,.42+.25*agBig.r,agEdge))*.55);
`;
const wallCode=()=>`
  vec4 hrTint=vec4(${WALLS.at(-1).slice(1).map(x=>x.toFixed(3)).join(',')});
  ${[...WALLS].map(([s,...c])=>`if(agS>=${s.toFixed(1)}||agS<0.&&agS+agCourseLength>=${s.toFixed(1)})hrTint=vec4(${c.map(x=>x.toFixed(3)).join(',')});`).join('\n  ')}
  float hrY=vAgWorld.y,hrSoft=fwidth(hrY)+.004;
  float hrStripe=smoothstep(.44-hrSoft,.44+hrSoft,hrY)*(1.-smoothstep(.80-hrSoft,.80+hrSoft,hrY));
  float hrPanel=mod(floor(agS/4.1),2.);
  vec3 hrPaint=mix(hrTint.rgb,vec3(.66,.67,.64),hrPanel*hrTint.a);
  float hrWear=.88+.24*(agMineral.b-.5)+.16*(agWeather.r-.5)-.16*agJoint-.22*agStain;
  vec3 hrStone=vec3(.60,.60,.565)*hrWear;
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(hrStone,hrPaint*(.72+.4*hrWear),hrStripe*.94),agC);
`;
export function repaintSurfaces(meshes){
  const jobs=[[meshes.grass,'turf',TURF],[meshes.wall,'wall',wallCode()]];
  for(const [mesh,key,code] of jobs){
    const m=mesh.material,before=m.onBeforeCompile,name=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>name+'+harbor-'+key+'-v2';
    m.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer);
      if(!shader.fragmentShader.includes('agCourseLength'))return;
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',code+'\n#include <roughnessmap_fragment>');
    };
    m.needsUpdate=true;
  }
}
