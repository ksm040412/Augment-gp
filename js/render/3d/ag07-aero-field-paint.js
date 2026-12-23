// Aero Field only: clear-day colours, the sky picture and the two materials of the
// air-show airfield. One small pattern sheet made here, no image file, no reflection
// map, no extra pass. Glossy paint and glass get a cheap painted sky glint.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise,FLOOR} from './ag07-aero-field-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const AERO_LOOK=Object.freeze({floorHeight:FLOOR,sky:'#1f7fe0',haze:'#bfe0f6',sea:'#6d9f45',grass:'#6fa832',curbRed:'#e0341f',asphalt:'#3f4a5b',wall:'#e6ebee'});
export const AERO_LIGHT=Object.freeze({sun:0xfff3dc,sunPower:2.1,ground:0xa9b98a,fill:1.24,direction:[48,72,-30],fog:[320,3600]});
// Per vertex: gloss, glow, corrugated sheet, unused (0~255).
export const KIND=Object.freeze({paint:[0,0,0,0],accent:[0,0,0,0],sheet:[25,0,255,0],gloss:[95,0,0,0],trim:[95,0,0,0],glass:[185,0,0,0],steel:[215,0,0,0],glow:[0,255,0,0]});
export const TINTED=new Set(['accent','trim']);      // these take the second colour of a site
const SIZE=256;
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
const mix=(p,q,t)=>p+(q-p)*t,step=(p,q,x)=>{const t=Math.max(0,Math.min(1,(x-p)/(q-p)));return t*t*(3-2*t);};
// R corrugation, G ground speckle, B slab joints. 200 = unchanged.
export function patternSheet(){
  const a=new Uint8Array(SIZE*SIZE*4),put=x=>Math.max(0,Math.min(255,Math.round(x)));
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const wrap=k=>{const u=x/SIZE*k,v=y/SIZE*k,s=u/k,t=v/k;return mix(mix(noise(u,v),noise(u-k,v),s),mix(noise(u,v-k),noise(u-k,v-k),s),t);};
    const joint=(x%128<2||y%128<2)?138:x%128<4||y%128<4?184:200+(hash(x>>7,(y>>7)+40)-.5)*20;
    a.set([put(200+26*Math.sin(x/SIZE*Math.PI*2*8)),put(200+34*(wrap(9)-.5)+34*(wrap(30)-.5)+26*(hash(x+300,y)-.5)),put(joint),255],4*(y*SIZE+x));
  }
  return a;
}
// Deep blue sky with separate white cumulus, for the existing sky dome (rows: just below the horizon → zenith).
export const SKY=Object.freeze({width:1024,height:256,clouds:24});
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(AERO_LOOK.sky),haze=rgb(AERO_LOOK.haze),a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=step(-.02,.3,alt),c=haze.map((v,k)=>mix(v,sky[k],up)*(1-.2*step(.35,1,alt)));
    for(let x=0;x<w;x++)a.set([...c.map(Math.round),255],4*(y*w+x));
  }
  const px=360/w,py=95.4/h;                                  // degrees per texel
  for(let n=0;n<clouds;n++){
    const high=n%3===1,R=(high?3.6:2.3)+2.7*hash(n,171),lon=(n+.7*hash(n,172))*360/clouds,base=(high?20:7)+(high?15:7)*hash(n,173),puffs=[];
    const count=5+Math.floor(4*hash(n,174)),half=R*(1.6+1.4*hash(n,175));
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.5+.62*(1-t*t))*(.8+.45*hash(n*9+i,176));puffs.push([t*half,r*.42,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+4.4)/py)),y1=Math.min(h-1,Math.ceil((base+5.4+R*2.6)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-5.4-base,rough=.5*(noise(x/7+n*31,y/5)-.5)+.28*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.25);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=step(-.2,.65,d+rough)*step(-.5,.5,v+rough*.6);if(cover<=0)continue;
      const shade=step(-.55,.5,lit+.35*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(198,255,shade),mix(217,255,shade),mix(236,255,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.97));
    }
  }
  return a;
}
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Aero Field sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
export function aeroMaterials(anisotropy=4){
  const sheet=new THREE.DataTexture(patternSheet(),SIZE,SIZE);sheet.name='AG07 Aero Field patterns';
  sheet.wrapS=sheet.wrapT=THREE.RepeatWrapping;sheet.magFilter=THREE.LinearFilter;sheet.minFilter=THREE.LinearMipmapLinearFilter;sheet.generateMipmaps=true;sheet.anisotropy=anisotropy;sheet.needsUpdate=true;
  const field=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),turf=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:4});
  const distant=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  const sun=new THREE.Vector3(...AERO_LIGHT.direction).normalize();
  const objects=s=>{
    s.uniforms.afSheet={value:sheet};s.uniforms.afSun={value:sun};
    s.vertexShader=swap('attribute vec4 finish; attribute vec2 pattern; varying vec4 vFinish; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvFinish=finish; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones.
    s.fragmentShader=swap('uniform sampler2D afSheet; uniform vec3 afSun; varying vec4 vFinish; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      diffuseColor.rgb*=mix(1.,texture2D(afSheet,vPattern).r*1.275,vFinish.z);`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      vec3 afRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 afSky=mix(vec3(.78,.88,.95),vec3(.12,.38,.78),smoothstep(.02,.75,afRay.y));
      vec3 afEnv=mix(vec3(.20,.27,.13),afSky,smoothstep(-.12,.06,afRay.y));
      outgoingLight=mix(outgoingLight,afEnv*(diffuseColor.rgb*1.05+.10),vFinish.x*.5);
      outgoingLight+=vec3(1.,.95,.86)*(pow(max(dot(afRay,afSun),0.),28.)*.5*vFinish.x);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.2,vFinish.y);
      #include <opaque_fragment>`);
  };
  field.name='AG07 Aero field';field.onBeforeCompile=objects;field.customProgramCacheKey=()=>'ag07-aero-field-1';
  distant.name='AG07 Aero distance';distant.fog=false;distant.onBeforeCompile=objects;distant.customProgramCacheKey=()=>'ag07-aero-field-1';
  turf.name='AG07 Aero turf';
  // Alpha: 0 paint, up to .5 mown grass, 1 paving. The mowing bands follow the runways.
  turf.onBeforeCompile=s=>{
    s.uniforms.afSheet={value:sheet};
    s.vertexShader=swap('varying vec2 vLand;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvLand=position.xz;');
    s.fragmentShader=swap('uniform sampler2D afSheet; varying vec2 vLand;\n'+s.fragmentShader,'#include <color_fragment>',`
      float afMow=min(vColor.a*2.,1.)*(1.-step(.75,vColor.a)),afPave=step(.75,vColor.a);
      float afBand=dot(vLand,vec2(-.099,.995))*.224,afSoft=max(fwidth(afBand),.04);
      diffuseColor.rgb*=vColor.rgb*texture2D(afSheet,vLand/9.).g*1.275;
      diffuseColor.rgb*=1.+afMow*.15*clamp(sin(afBand)/afSoft*.5,-1.,1.)*(1.-smoothstep(.5,1.6,afSoft));
      diffuseColor.rgb*=mix(1.,texture2D(afSheet,vLand/14.).b*1.275,afPave);`);
  };
  turf.customProgramCacheKey=()=>'ag07-aero-turf-1';
  return {field,distant,turf,sheet};
}
