// Crescent Bay only: clear daylight, a blue sky with white clouds, the sea with
// turquoise shallows and foam, and the open guard rail of the sea wall. Everything is
// made here: no image file, transparent layer, reflection map or extra pass.
import * as THREE from '../../../vendor/three/three.module.js';
import {DEPTH,SEA,coastAt,noise,openWall,zoneAt} from './ag07-crescent-bay-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const CRESCENT_LOOK=Object.freeze({floorHeight:SEA,sky:'#2f86dd',haze:'#bfe1f4',sea:'#1f77b4',grass:'#86b43c',curbRed:'#dc3a2c',asphalt:'#50545b',wall:'#d9cfba'});
export const CRESCENT_LIGHT=Object.freeze({sun:0xfff4de,sunPower:2.2,ground:0xb4b8a0,fill:1.55,direction:[-34,70,52],fog:[320,2300]});
const mix=(p,q,t)=>p+(q-p)*t,hash=(i,j)=>{let n=Math.imul(i+53,374761393)^Math.imul(j+17,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
export const SKY=Object.freeze({width:1024,height:256,clouds:30});
const HORIZON=[116,176,216];               // colour of the far sea, also just below the sky's edge
// Rows: just below the horizon → zenith. Separate flat-bottomed cumulus, larger towards the horizon ring.
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(CRESCENT_LOOK.sky),haze=rgb(CRESCENT_LOOK.haze),a=new Uint8Array(w*h*4),step=(p,q,x)=>{const t=Math.max(0,Math.min(1,(x-p)/(q-p)));return t*t*(3-2*t);};
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=step(-.02,.3,alt),c=alt<-.003?HORIZON:haze.map((v,k)=>mix(v,sky[k],up)*(1-.14*step(.4,1,alt)));
    for(let x=0;x<w;x++)a.set([...c.map(Math.round),255],4*(y*w+x));
  }
  const px=360/w,py=95.4/h,edge=5.4;       // degrees per texel, horizon row
  for(let n=0;n<clouds;n++){
    const high=n%4===3,R=(high?3.1:2.6)+3.2*hash(n,71)*(high?.6:1),lon=(n+.8*hash(n,72))*360/clouds,base=(high?21:2.2)+(high?14:9)*hash(n,73),puffs=[];
    const count=6+Math.floor(4*hash(n,74)),half=R*(1.7+1.5*hash(n,75));
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.42+.66*(1-t*t))*(.78+.5*hash(n*9+i,76));puffs.push([t*half,r*.36,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+edge-1)/py)),y1=Math.min(h-1,Math.ceil((base+edge+R*2.7)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-edge-base,rough=.5*(noise(x/8+n*31,y/5)-.5)+.28*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.2);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=step(-.2,.6,d+rough)*step(-.35,.35,v+rough*.4);if(cover<=0)continue;
      const shade=step(-.6,.45,lit+.4*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(196,255,shade),mix(216,255,shade),mix(236,255,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.97));
    }
  }
  return a;
}
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Crescent Bay sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
// Rocks, land and models: one material. Colours are stored as square roots so 8 bits keep the dark tones.
export function landMaterial(){
  const m=new THREE.MeshLambertMaterial({vertexColors:true});m.name='AG07 Crescent land';
  m.onBeforeCompile=s=>{s.fragmentShader=swap(s.fragmentShader,'#include <color_fragment>','diffuseColor.rgb*=vColor.rgb*vColor.rgb;');};
  m.customProgramCacheKey=()=>'ag07-crescent-land-1';return m;
}
function rippleSheet(){                     // R long swell, G small chop, B patches
  const n=128,a=new Uint8Array(n*n*4),wrap=(x,y,k,q,seed)=>{
    const f=(i,j)=>hash(((i%k)+k)%k+seed*97,((j%q)+q)%q),u=x/n*k,v=y/n*q,i=Math.floor(u),j=Math.floor(v),s=(u-i)**2*(3-2*(u-i)),t=(v-j)**2*(3-2*(v-j));
    return mix(mix(f(i,j),f(i+1,j),s),mix(f(i,j+1),f(i+1,j+1),s),t);};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)a.set([255*(.65*wrap(x,y,6,14,1)+.35*wrap(x,y,13,30,2)),255*(.6*wrap(x,y,22,40,3)+.4*wrap(x,y,48,64,4)),255*wrap(x,y,5,5,5),255],4*(y*n+x));
  const t=new THREE.DataTexture(a,n,n);t.name='AG07 Crescent Bay ripples';t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
}
// Opaque sea: colour and foam from the distance to the shore. The swell drifts with the picture clock.
export function seaMaterial(depth){
  const {size,span,x,z,reach}=DEPTH,near=new THREE.DataTexture(depth,size,size,THREE.RedFormat),ripple=rippleSheet(),clock={value:0};
  near.name='AG07 Crescent Bay shore';near.magFilter=near.minFilter=THREE.LinearFilter;near.unpackAlignment=1;near.needsUpdate=true;
  const m=new THREE.MeshBasicMaterial({fog:false});m.name='AG07 Crescent sea';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{cbNear:{value:near},cbRipple:{value:ripple},cbClock:clock});
    s.vertexShader=swap('varying vec3 vCb;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvCb=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=swap('uniform sampler2D cbNear; uniform sampler2D cbRipple; uniform float cbClock; varying vec3 vCb;\n'+s.fragmentShader,'#include <map_fragment>',`
      vec2 cbP=vCb.xz; float cbFar=distance(cbP,cameraPosition.xz);
      vec2 cbQ=(cbP-vec2(${x.toFixed(1)},${z.toFixed(1)}))/${span.toFixed(1)}+.5;
      float cbOut=step(.004,min(min(cbQ.x,cbQ.y),min(1.-cbQ.x,1.-cbQ.y)));
      float cbD=mix(1.,texture2D(cbNear,cbQ).r,cbOut)*${reach.toFixed(1)};
      vec3 cbA=texture2D(cbRipple,cbP/210.+vec2(.004,.010)*cbClock).rgb,cbB=texture2D(cbRipple,cbP.yx/64.-vec2(.012,.007)*cbClock).rgb;
      float cbSwell=.6*cbA.r+.4*cbB.r,cbPatch=texture2D(cbRipple,cbP/900.).b;
      vec3 cbDeep=mix(vec3(.010,.115,.300),vec3(.018,.190,.400),cbPatch),cbMid=vec3(.020,.330,.480),cbClear=vec3(.100,.600,.600);
      vec3 cbC=mix(mix(cbClear,cbMid,smoothstep(8.,42.,cbD+18.*(cbPatch-.5))),cbDeep,smoothstep(34.,112.,cbD+40.*(cbPatch-.5)));
      cbC*=.80+.42*cbSwell+.16*(cbB.g-.5);
      cbC=mix(cbC,cbC*1.25+vec3(.05,.10,.12),smoothstep(.60,.72,cbSwell)*.55);
      float cbLace=.6*cbB.g+.4*cbA.g;
      float cbWash=1.-smoothstep(2.5,8.5,cbD+9.*(cbLace-.5)+2.*sin(cbClock*.7+cbP.x*.03+cbP.y*.02));
      float cbRing=(1.-smoothstep(1.4,3.6,abs(cbD-19.-5.*sin(cbClock*.35+cbP.x*.017)+16.*(cbA.g-.5))))*smoothstep(.40,.58,cbLace);
      float cbCap=smoothstep(.735,.79,.55*cbA.r+.45*cbB.g)*(1.-smoothstep(500.,1500.,cbFar));
      cbC=mix(cbC,vec3(.90,.96,.97),clamp(cbWash*.95+cbRing*.7+cbCap*.6,0.,.96));
      cbC=mix(cbC,vec3(${HORIZON.map(v=>((v/255)**2.2).toFixed(3)).join(',')}),smoothstep(350.,2450.,cbFar));
      diffuseColor.rgb=cbC;`);
  };
  m.customProgramCacheKey=()=>'ag07-crescent-sea-1';
  return {material:m,clock,dispose(){m.dispose();near.dispose();ripple.dispose();}};
}
// The wall keeps its shape, height and place. Along open cliffs only its picture becomes a post-and-rail
// guard rail, so the drop and the sea show through; elsewhere it is a pale stone wall.
export const RAIL=Object.freeze({post:2.4,width:.17,bands:[[0,.13],[.42,.58],[.86,1.1]]});   // metres (제안)
export function wallAttribute(track,vertices){
  const n=track.count,a=new Float32Array(vertices*3),tone={plaza:.2,light:.75,bay:.45,village:0,pines:.9,arch:.6};
  for(let f=0;f<6;f++)for(let i=0;i<n;i++)for(let e=0;e<2;e++){
    const k=f*2*n+2*i+e;if(k>=vertices)break;const s=track.cum[i];
    a.set([i===0&&f>=0?0:s,f>=3&&openWall(s,track.length)?1:0,tone[zoneAt(s)]],k*3);
  }
  return new THREE.BufferAttribute(a,3);
}
export function paintWall(material){
  const old=[material.onBeforeCompile,material.customProgramCacheKey,material.color.clone(),material.side];
  material.color.setHex(0xffffff);
  material.onBeforeCompile=s=>{
    s.vertexShader=swap('attribute vec3 agSurfaceMetric; varying vec3 vRail; varying float vRailY;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRail=agSurfaceMetric; vRailY=position.y;');
    const {post,width,bands}=RAIL;
    s.fragmentShader=swap('varying vec3 vRail; varying float vRailY;\n'+s.fragmentShader,'#include <map_fragment>',`
      float cbY=vRailY,cbS=vRail.x,cbW=fwidth(cbS)/${post.toFixed(1)};
      float cbPost=step(abs(fract(cbS/${post.toFixed(1)})-.5),${(width/post/2).toFixed(4)});
      bool cbBand=${bands.map(([a,b])=>`(cbY>=${a.toFixed(2)}&&cbY<=${b.toFixed(2)})`).join('||')};
      bool cbOpen=vRail.y>.5&&cbY<.999;
      if(cbOpen&&!cbBand&&cbPost<.5&&cbW<.34)discard;
      float cbRow=floor(cbY/.34),cbJoint=min(abs(fract(cbY/.34)-.5)*.34,abs(fract(cbS/1.3+.5*mod(cbRow,2.))-.5)*1.3);
      float cbTone=fract(sin(dot(vec2(floor(cbS/1.3+.5*mod(cbRow,2.)),cbRow),vec2(12.9,78.2)))*437.);
      float cbLine=smoothstep(.17-.012,.17-.012-max(.012,fwidth(cbY)*2.),abs(fract(cbY/.34)-.5)*.34);
      vec3 cbStone=mix(vec3(.72,.66,.54),vec3(.50,.47,.41),vRail.z)*(.86+.2*cbTone)*mix(.80,1.,cbLine);
      cbStone=mix(cbStone,vec3(.80,.76,.66),smoothstep(.86,.88,cbY));
      diffuseColor.rgb=vRail.y>.5?(cbY<.14?vec3(.55,.52,.46):vec3(.78,.80,.78)):cbStone;`);
  };
  material.customProgramCacheKey=()=>'ag07-crescent-wall-1';material.needsUpdate=true;
  return ()=>{[material.onBeforeCompile,material.customProgramCacheKey]=old;material.color.copy(old[2]);material.needsUpdate=true;};
}
