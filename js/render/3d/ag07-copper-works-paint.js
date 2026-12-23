// Copper Works only: daylight colours and the two materials of the factory yard.
// One small pattern sheet made here (brick, corrugated sheet, ground), no image
// file, no reflection map, no extra pass. Steel gets a cheap painted sky glint.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise} from './ag07-copper-works-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const COPPER_LOOK=Object.freeze({floorHeight:-.1,sky:'#3f93e2',haze:'#c4dff1',sea:'#9c8f77',grass:'#9c8f77',curbRed:'#d8352a',asphalt:'#54575c',wall:'#cfd1cd'});
export const COPPER_LIGHT=Object.freeze({sun:0xfff1dc,sunPower:2.05,ground:0xb7ab9a,fill:1.22,direction:[62,66,-40]});
// Per vertex: gloss, glow, brick, sheet (0~255).
export const KIND=Object.freeze({paint:[0,0,0,0],brick:[0,0,255,0],sheet:[40,0,0,255],steel:[215,0,0,0],glass:[165,0,0,0],glow:[0,255,0,0],smoke:[0,120,0,0]});
const SIZE=256;
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// R brick courses, G corrugation, B ground speckle, A slab joints. 200 = unchanged.
export function patternSheet(){
  const a=new Uint8Array(SIZE*SIZE*4),put=x=>Math.max(0,Math.min(255,Math.round(x)));
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const row=y>>4,q=(x+(row&1)*16)%SIZE,bx=q%32,by=y%16,mortar=bx<2||by<2,tone=hash(q>>5,row);
    const brick=mortar?228:200+34*(tone-.5)*2-(by>13?16:0)+10*(hash(x,y)-.5);
    const wave=200+34*Math.sin(x/SIZE*Math.PI*2*8);
    const wrap=k=>{const u=x/SIZE*k,v=y/SIZE*k,f=(p,r)=>noise(p,r),s=u/k,t=v/k;return mix(mix(f(u,v),f(u-k,v),s),mix(f(u,v-k),f(u-k,v-k),s),t);};
    const speck=200+30*(wrap(9)-.5)+26*(wrap(30)-.5)+22*(hash(x+300,y)-.5);
    const joint=(x%128<2||y%128<2)?128:x%128<4||y%128<4?180:200+(hash(x>>7,(y>>7)+40)-.5)*22;
    a.set([put(brick),put(wave),put(speck),put(joint)],4*(y*SIZE+x));
  }
  return a;
}
const mix=(p,q,t)=>p+(q-p)*t;
// Blue sky with separate white cumulus, for the existing sky dome (rows: just below the horizon → zenith).
export const SKY=Object.freeze({width:1024,height:256,clouds:26});
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(COPPER_LOOK.sky),haze=rgb(COPPER_LOOK.haze),a=new Uint8Array(w*h*4),step=(p,q,x)=>{const t=Math.max(0,Math.min(1,(x-p)/(q-p)));return t*t*(3-2*t);};
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=step(-.01,.34,alt),c=haze.map((v,k)=>mix(v,sky[k],up)*(1-.16*step(.4,1,alt)));
    for(let x=0;x<w;x++)a.set([...c.map(Math.round),255],4*(y*w+x));
  }
  const px=360/w,py=95.4/h;                                  // degrees per texel
  for(let n=0;n<clouds;n++){
    const high=n%3===2,R=(high?3.4:2.2)+2.6*hash(n,71),lon=(n+.7*hash(n,72))*360/clouds,base=(high?19:5.5)+(high?14:8)*hash(n,73),puffs=[];
    const count=5+Math.floor(4*hash(n,74)),half=R*(1.5+1.3*hash(n,75));
    for(let i=0;i<count;i++){const t=count>1?i/(count-1)*2-1:0,r=R*(.5+.62*(1-t*t))*(.8+.45*hash(n*9+i,76));puffs.push([t*half,r*.42,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+5.4-1)/py)),y1=Math.min(h-1,Math.ceil((base+5.4+R*2.6)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-5.4-base,rough=.55*(noise(x/7+n*31,y/5)-.5)+.3*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.25);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=step(-.25,.75,d+rough)*step(-.5,.5,v+rough*.6);if(cover<=0)continue;
      const shade=step(-.55,.5,lit+.35*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(206,255,shade),mix(219,255,shade),mix(232,254,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.96));
    }
  }
  return a;
}
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Copper Works sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
export function copperMaterials(anisotropy=4){
  const sheet=new THREE.DataTexture(patternSheet(),SIZE,SIZE);sheet.name='AG07 Copper Works patterns';
  sheet.wrapS=sheet.wrapT=THREE.RepeatWrapping;sheet.magFilter=THREE.LinearFilter;sheet.minFilter=THREE.LinearMipmapLinearFilter;sheet.generateMipmaps=true;sheet.anisotropy=anisotropy;sheet.needsUpdate=true;
  const works=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),yard=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:4,polygonOffsetUnits:4});
  works.name='AG07 Copper works';yard.name='AG07 Copper yard';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  const sun=new THREE.Vector3(...COPPER_LIGHT.direction).normalize();
  works.onBeforeCompile=s=>{
    s.uniforms.cwSheet={value:sheet};s.uniforms.cwSun={value:sun};
    s.vertexShader=swap('attribute vec4 works; attribute vec2 pattern; varying vec4 vWorks; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWorks=works; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones.
    s.fragmentShader=swap('uniform sampler2D cwSheet; uniform vec3 cwSun; varying vec4 vWorks; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      vec2 cwInk=texture2D(cwSheet,vPattern).rg*1.275;
      diffuseColor.rgb*=mix(1.,cwInk.r,vWorks.z)*mix(1.,cwInk.g,vWorks.w);`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      vec3 cwRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 cwSky=mix(vec3(.80,.86,.90),vec3(.20,.42,.72),smoothstep(.02,.75,cwRay.y));
      vec3 cwEnv=mix(vec3(.24,.21,.18),cwSky,smoothstep(-.12,.06,cwRay.y));
      outgoingLight=mix(outgoingLight,cwEnv*(diffuseColor.rgb*1.05+.10),vWorks.x*.52);
      outgoingLight+=vec3(1.,.95,.86)*(pow(max(dot(cwRay,cwSun),0.),26.)*.55*vWorks.x);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.25,vWorks.y);
      #include <opaque_fragment>`);
  };
  works.customProgramCacheKey=()=>'ag07-copper-works-1';
  yard.onBeforeCompile=s=>{
    s.uniforms.cwSheet={value:sheet};
    s.vertexShader=swap('varying vec2 vYard;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvYard=position.xz;');
    s.fragmentShader=swap('uniform sampler2D cwSheet; varying vec2 vYard;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*texture2D(cwSheet,vYard/9.).b*1.275;
      diffuseColor.rgb*=mix(1.,texture2D(cwSheet,vYard/10.).a*1.275,vColor.a);`);
  };
  yard.customProgramCacheKey=()=>'ag07-copper-yard-1';
  return {works,yard,sheet};
}
