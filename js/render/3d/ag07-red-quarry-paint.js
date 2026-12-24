// Red Quarry only: canyon daylight, blue sky, and the three materials (models,
// ground, verge). Two small pattern sheets made here, no image file, no shadow,
// no extra pass. Rock gets soft strata lines and grain so large faces are not flat.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise,smooth} from './ag07-red-quarry-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const QUARRY_LOOK=Object.freeze({floorHeight:-15,sky:'#3f97e6',haze:'#dfd0dd',sea:'#c18f82',grass:'#c7a57c',curbRed:'#c4161f',asphalt:'#4d4f55',wall:'#e4dccd'});
export const QUARRY_LIGHT=Object.freeze({sun:0xfff0d8,sunPower:2.15,ground:0xd9a58a,fill:1.3,direction:[34,66,-52]});
// Per vertex: gloss, glow, rock (0~255).
export const KIND=Object.freeze({paint:[0,0,0,0],rock:[0,0,255,0],steel:[190,0,0,0],glass:[150,0,0,0],glow:[0,255,0,0],water:[60,70,0,0],fall:[0,200,0,0]});
const SIZE=256,mix=(p,q,t)=>p+(q-p)*t;
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
const put=x=>Math.max(0,Math.min(255,Math.round(x)));
const wrap=(x,y,w,h,kx,ky=kx)=>{const u=x/w*kx,v=y/h*ky,s=u/kx,t=v/ky;return mix(mix(noise(u,v),noise(u-kx,v),s),mix(noise(u,v-ky),noise(u-kx,v-ky),s),t);};
// R strata and cracks on rock walls, G rock tops, B ground grain. 200 = unchanged.
export function patternSheet(){
  const a=new Uint8Array(SIZE*SIZE*4);
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const bend=(wrap(x,y,SIZE,SIZE,5)-.5)*15,row=(y+bend+SIZE)%SIZE,line=hash(Math.floor(row/7),3),thin=row%7<1.4&&line>.45?-26:0;
    const crack=Math.abs(wrap(x,y,SIZE,SIZE,9,3)-.5)<.018?-24:0;
    const strata=200+(line-.5)*24+thin+crack+(wrap(x,y,SIZE,SIZE,28)-.5)*22;
    const flat=200+(wrap(x,y,SIZE,SIZE,7)-.5)*40+(wrap(x,y,SIZE,SIZE,30)-.5)*24;
    const pebble=hash(x>>1,y>>1),grain=200+(wrap(x,y,SIZE,SIZE,11)-.5)*30+(wrap(x,y,SIZE,SIZE,40)-.5)*26+(pebble>.965?34:pebble<.04?-44:0);
    a.set([put(strata),put(flat),put(grain),255],4*(y*SIZE+x));
  }
  return a;
}
// The flat verge, 40 m along by its width across (0 = kerb, 1 = wall): wheel tracks, gravel, dry grass. 200 = unchanged.
export const VERGE_SHEET=Object.freeze({width:512,height:128,metres:40.5});
export function vergeSheet({width:w,height:h}=VERGE_SHEET){
  const a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=(y+.5)/h,wob=(wrap(x,y,w,h,4,1)-.5)*.1,n=wrap(x,y,w,h,26,6),f=wrap(x,y,w,h,90,20);
    let r=200+(n-.5)*56+(f-.5)*44,g=r-1,b=r-3;
    for(const c of [.4,.57]){const d=Math.abs(v+wob-c),rut=smooth(.055,.028,d)*(.55+.6*wrap(x,y,w,h,9,3));const cleat=(x+Math.floor(d*90))%9<4?1:.55;r-=46*rut*cleat;g-=54*rut*cleat;b-=58*rut*cleat;}
    const stones=hash(x>>1,y),near=smooth(.62,.95,v+wob);if(stones>.985-.05*near){r+=30;g+=31;b+=34;}else if(stones<.012+.03*near){r-=48;g-=46;b-=40;}
    const tuft=wrap(x,y,w,h,34,8);if(tuft>.7&&v>.3){const k=smooth(.7,.8,tuft)*smooth(.3,.7,v);r-=46*k;g-=8*k;b-=86*k;}
    a.set([put(r),put(g),put(b),255],4*(y*w+x));
  }
  return a;
}
// Blue sky, white cumulus, a thin rose haze just above the horizon (rows: just below the horizon → zenith).
export const SKY=Object.freeze({width:1024,height:256,clouds:22});
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(QUARRY_LOOK.sky),haze=rgb(QUARRY_LOOK.haze),pale=[190,220,242],a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,low=smooth(0,.1,alt),up=smooth(.03,.38,alt),c=haze.map((v,k)=>mix(mix(v,pale[k],low),sky[k],up)*(1-.18*smooth(.4,1,alt)));
    for(let x=0;x<w;x++)a.set([...c.map(Math.round),255],4*(y*w+x));
  }
  const px=360/w,py=95.4/h;                                  // degrees per texel
  for(let n=0;n<clouds;n++){
    const high=n%3===1,R=(high?3.6:2.3)+2.4*hash(n,171),lon=(n+.75*hash(n,172))*360/clouds,base=(high?21:8)+(high?15:8)*hash(n,173),puffs=[];
    const count=5+Math.floor(4*hash(n,174)),half=R*(1.6+1.4*hash(n,175));
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.48+.62*(1-t*t))*(.8+.45*hash(n*9+i,176));puffs.push([t*half,r*.4,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+4.4)/py)),y1=Math.min(h-1,Math.ceil((base+5.4+R*2.6)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-5.4-base,rough=.55*(noise(x/7+n*31,y/5)-.5)+.3*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.25);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=smooth(-.25,.75,d+rough)*smooth(-.5,.5,v+rough*.6);if(cover<=0)continue;
      const shade=smooth(-.55,.5,lit+.35*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(216,255,shade),mix(218,255,shade),mix(232,253,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.96));
    }
  }
  return a;
}
const sheetTexture=(data,w,h,name,anisotropy,srgb=false)=>{
  const t=new THREE.DataTexture(data,w,h);t.name=name;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=anisotropy;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;
};
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Red Quarry sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
export const vergeTexture=(anisotropy=4)=>sheetTexture(vergeSheet(),VERGE_SHEET.width,VERGE_SHEET.height,'AG07 Red Quarry verge',anisotropy);
export function quarryMaterials(anisotropy=4){
  const sheet=sheetTexture(patternSheet(),SIZE,SIZE,'AG07 Red Quarry patterns',anisotropy);
  const works=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),yard=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:4,polygonOffsetUnits:4});
  works.name='AG07 Red Quarry works';yard.name='AG07 Red Quarry ground';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  const sun=new THREE.Vector3(...QUARRY_LIGHT.direction).normalize(),back=new THREE.Vector3(-sun.x,.15,-sun.z).normalize();
  works.onBeforeCompile=s=>{
    s.uniforms.rqSheet={value:sheet};s.uniforms.rqSun={value:sun};s.uniforms.rqBack={value:back};
    s.vertexShader=swap('attribute vec4 works; attribute vec2 pattern; varying vec4 vWorks; varying vec2 vPattern; varying vec3 vFace;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWorks=works; vPattern=pattern/128.; vFace=normal;');
    // Colours are stored as square roots so that 8 bits keep the dark tones.
    s.fragmentShader=swap('uniform sampler2D rqSheet; uniform vec3 rqSun; uniform vec3 rqBack; varying vec4 vWorks; varying vec2 vPattern; varying vec3 vFace;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      vec2 rqInk=texture2D(rqSheet,vPattern).rg*1.275;
      diffuseColor.rgb*=mix(1.,mix(rqInk.r,rqInk.g,smoothstep(.6,.85,abs(vFace.y))),vWorks.z);`);
    // Warm light thrown back by the opposite canyon wall keeps shaded faces readable.
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*vec3(.30,.235,.20)*max(dot(normalize(vFace),rqBack),0.);
      vec3 rqRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 rqSky=mix(vec3(.86,.84,.88),vec3(.20,.45,.76),smoothstep(.02,.75,rqRay.y));
      vec3 rqEnv=mix(vec3(.42,.26,.18),rqSky,smoothstep(-.12,.06,rqRay.y));
      outgoingLight=mix(outgoingLight,rqEnv*(diffuseColor.rgb*1.05+.10),vWorks.x*.5);
      outgoingLight+=vec3(1.,.95,.86)*(pow(max(dot(rqRay,rqSun),0.),26.)*.5*vWorks.x);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.25,vWorks.y);
      #include <opaque_fragment>`);
  };
  works.customProgramCacheKey=()=>'ag07-red-quarry-1';
  yard.onBeforeCompile=s=>{
    s.uniforms.rqSheet={value:sheet};
    s.vertexShader=swap('varying vec2 vYard;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvYard=position.xz;');
    s.fragmentShader=swap('uniform sampler2D rqSheet; varying vec2 vYard;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*texture2D(rqSheet,vYard/8.).b*1.275*mix(1.,texture2D(rqSheet,vYard/61.).g*1.275,.8);`);
  };
  yard.customProgramCacheKey=()=>'ag07-red-quarry-ground-1';
  return {works,yard,sheet};
}
