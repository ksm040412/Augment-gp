// Meridian GP only: finale daylight and the materials of the venue. One small pattern
// sheet and one sky picture made here; no image file, reflection map or extra pass.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise} from './ag07-meridian-gp-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const MERIDIAN_LOOK=Object.freeze({floorHeight:-.1,sky:'#2f86e4',haze:'#c2e0f6',sea:'#68a546',grass:'#68a546',curbRed:'#d8352a',asphalt:'#4d525a',wall:'#e8ebec'});
export const MERIDIAN_LIGHT=Object.freeze({sun:0xfff4de,sunPower:2.1,ground:0xa9b79a,fill:1.24,direction:[44,70,-33]});
// Per vertex: metal, glow, water, sheet (0~255).
export const KIND=Object.freeze({paint:[0,0,0,0],accent:[0,0,0,0],sheet:[30,0,0,255],steel:[205,0,0,0],glass:[165,0,0,0],glow:[0,255,0,0]});
const SIZE=256,mix=(p,q,t)=>p+(q-p)*t,put=x=>Math.max(0,Math.min(255,Math.round(x)));
const hash=(i,j)=>{let n=Math.imul(i+31,374761393)^Math.imul(j+9,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// R corrugation, G mown stripes, B ground speckle, A paving joints. 200 = unchanged.
export function patternSheet(){
  const a=new Uint8Array(SIZE*SIZE*4);
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const wrap=k=>{const u=x/SIZE*k,v=y/SIZE*k,s=u/k,t=v/k;return mix(mix(noise(u,v),noise(u-k,v),s),mix(noise(u,v-k),noise(u-k,v-k),s),t);};
    const wave=200+30*Math.sin(x/SIZE*Math.PI*16),d=((x+y)%128)/64,mow=d<1?214:186,edge=Math.min(d%1,1-d%1);
    const speck=200+26*(wrap(9)-.5)+26*(wrap(30)-.5)+20*(hash(x+300,y)-.5),jx=x%64,jy=(y+((x>>6)&1)*32)%64;
    a.set([put(wave),put(mix(200,mow,Math.min(1,edge*12))),put(speck),put(jx<2||jy<2?150:200+(hash(x>>6,((y+((x>>6)&1)*32)>>6)+40)-.5)*26)],4*(y*SIZE+x));
  }
  return a;
}
// Vivid blue sky with separate white cumulus, for the existing sky dome (rows: just below the horizon → zenith).
export const SKY=Object.freeze({width:1024,height:256,clouds:20});
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(MERIDIAN_LOOK.sky),haze=rgb(MERIDIAN_LOOK.haze),a=new Uint8Array(w*h*4),step=(p,q,x)=>{const t=Math.max(0,Math.min(1,(x-p)/(q-p)));return t*t*(3-2*t);};
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=step(-.02,.27,alt),c=haze.map((v,k)=>mix(v,sky[k],up)*(1-.2*step(.35,1,alt)));
    for(let x=0;x<w;x++)a.set([...c.map(Math.round),255],4*(y*w+x));
  }
  const px=360/w,py=95.4/h;                                  // degrees per texel
  for(let n=0;n<clouds;n++){
    const high=n%3===1,R=(high?3.2:2.1)+2.4*hash(n,71),lon=(n+.7*hash(n,72))*360/clouds,base=(high?20:6.5)+(high?13:8)*hash(n,73),puffs=[];
    const count=5+Math.floor(4*hash(n,74)),half=R*(1.5+1.4*hash(n,75));
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.5+.62*(1-t*t))*(.8+.45*hash(n*9+i,76));puffs.push([t*half,r*.42,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+4.4)/py)),y1=Math.min(h-1,Math.ceil((base+5.4+R*2.6)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-5.4-base,rough=.55*(noise(x/7+n*31,y/5)-.5)+.3*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.25);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=step(-.25,.75,d+rough)*step(-.5,.5,v+rough*.6);if(cover<=0)continue;
      const shade=step(-.55,.5,lit+.35*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(208,255,shade),mix(224,255,shade),mix(240,255,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.96));
    }
  }
  return a;
}
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Meridian GP sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
export function meridianMaterials(anisotropy=4){
  const sheet=new THREE.DataTexture(patternSheet(),SIZE,SIZE);sheet.name='AG07 Meridian GP patterns';
  sheet.wrapS=sheet.wrapT=THREE.RepeatWrapping;sheet.magFilter=THREE.LinearFilter;sheet.minFilter=THREE.LinearMipmapLinearFilter;sheet.generateMipmaps=true;sheet.anisotropy=anisotropy;sheet.needsUpdate=true;
  const venue=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),yard=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:4,polygonOffsetUnits:4});
  venue.name='AG07 Meridian venue';yard.name='AG07 Meridian yard';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  const sun=new THREE.Vector3(...MERIDIAN_LIGHT.direction).normalize();
  venue.onBeforeCompile=s=>{
    s.uniforms.mdSheet={value:sheet};s.uniforms.mdSun={value:sun};
    s.vertexShader=swap('attribute vec4 finish; attribute vec2 pattern; varying vec4 vFinish; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvFinish=finish; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones.
    s.fragmentShader=swap('uniform sampler2D mdSheet; uniform vec3 mdSun; varying vec4 vFinish; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      diffuseColor.rgb*=mix(1.,texture2D(mdSheet,vPattern).r*1.275,vFinish.w);`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      vec3 mdRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 mdSky=mix(vec3(.86,.92,.96),vec3(.16,.42,.80),smoothstep(.02,.7,mdRay.y));
      vec3 mdEnv=mix(vec3(.22,.24,.18),mdSky,smoothstep(-.12,.06,mdRay.y));
      outgoingLight=mix(outgoingLight,mdEnv*(diffuseColor.rgb*1.25+.06),vFinish.x*.5);
      outgoingLight+=vec3(1.,.95,.84)*(pow(max(dot(mdRay,mdSun),0.),26.)*.55*vFinish.x);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.2,vFinish.y);
      #include <opaque_fragment>`);
  };
  venue.customProgramCacheKey=()=>'ag07-meridian-venue-1';
  yard.onBeforeCompile=s=>{
    s.uniforms.mdSheet={value:sheet};
    s.vertexShader=swap('varying vec2 vYard;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvYard=position.xz;');
    s.fragmentShader=swap('uniform sampler2D mdSheet; varying vec2 vYard;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*texture2D(mdSheet,vYard/9.).b*1.275;
      diffuseColor.rgb*=mix(texture2D(mdSheet,vYard/26.).g,texture2D(mdSheet,vYard/12.).a,vColor.a)*1.275;`);
  };
  yard.customProgramCacheKey=()=>'ag07-meridian-yard-1';
  return {venue,yard,sheet};
}
// White wall with navy and gold (start, stadium) or blue panels and a gold line on top. `mdLap` is the lap angle as
// cos, sin; vertices without it (brake board bodies, the rear mirror's copies of the wall) read 0 and keep the old colour.
export function paintWall(shader,length,height){
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  shader.vertexShader=swap('attribute vec2 mdLap; varying vec3 vWall;\n'+shader.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWall=vec3(mdLap,position.y);');
  shader.fragmentShader=swap('varying vec3 vWall;\n'+shader.fragmentShader,'#include <map_fragment>',`#include <map_fragment>
    if(dot(vWall.xy,vWall.xy)>.5){
      float mdS=fract(atan(vWall.y,vWall.x)*.15915494)*${length.toFixed(3)},mdY=vWall.z/${height.toFixed(3)},mdSoft=fwidth(mdY)+.004,mdN=mod(floor(mdS/9.),4.);
      float mdShow=min(1.,step(2900.,mdS)+step(mdS,400.)+step(950.,mdS)*step(mdS,1500.));
      vec3 mdPanel=mdN<.5?vec3(.030,.075,.20):mdN>1.5&&mdN<2.5?mix(vec3(.06,.25,.62),vec3(.80,.46,.05),mdShow):vec3(.80,.81,.79);
      vec3 mdWall=mix(vec3(.55,.57,.57),mdPanel,smoothstep(.16-mdSoft,.16+mdSoft,mdY));
      mdWall=mix(mdWall,vec3(.80,.47,.06),smoothstep(.88-mdSoft,.88+mdSoft,mdY));
      diffuseColor.rgb=mdWall*(.96+.04*step(.06,fract(mdS/9.)));
    }`);
}
