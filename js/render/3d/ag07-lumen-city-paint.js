// Lumen City only: night colours, the sheets drawn here (windows, sign letters, sky,
// river lights) and three materials. No image file, no reflection pass, no clock:
// lights in the river are painted streaks that follow the view, nothing blinks.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise} from './ag07-copper-works-land.js';
import {RIVER} from './ag07-lumen-city-land.js';

// Used in place of the course palette only while the new models are present (제안).
// Asphalt, kerb and wall are a step lighter than the course palette, never darker.
export const LUMEN_LOOK=Object.freeze({floorHeight:-.1,sky:'#0f1640',haze:'#3a3a72',sea:'#323c5a',grass:'#467a63',curbRed:'#f4588c',asphalt:'#454b66',wall:'#7f89a8'});
export const LUMEN_LIGHT=Object.freeze({sun:0xc6d6ff,sunPower:1.5,sky:0xccd8ff,ground:0x8580a8,fill:1.62,direction:[48,62,-36],fog:[210,1250]});
// Per vertex: gloss, glow, windows (128 office, 255 homes), letters.
export const KIND=Object.freeze({paint:[0,0,0,0],brick:[0,0,128,0],sheet:[0,0,255,0],steel:[200,0,0,0],glass:[0,0,0,255],glow:[0,255,0,0]});
const mix=(p,q,t)=>p+(q-p)*t,step=(p,q,x)=>{const t=Math.max(0,Math.min(1,(x-p)/(q-p)));return t*t*(3-2*t);};
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// 16×16 window bays. R office glazing, G homes: 0 wall, .25 dark pane, above lit. B light colour, A ground speckle and joints.
export const WINDOWS=256;
export function windowSheet(){
  const S=WINDOWS,c=S/16,a=new Uint8Array(S*S*4),byte=x=>Math.max(0,Math.min(255,Math.round(x*255)));
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    const i=x/c|0,j=y/c|0,u=(x%c+.5)/c,v=(y%c+.5)/c,p=hash(i,j),q=hash(i+40,j+9),run=hash(77,j);
    const office=u>.1&&u<.9&&v>.2&&v<.86,on=p<.5||run<.14,A=office?(on?.5+.5*q:.25):0,mull=Math.abs(u-.5)<.05;
    const home=(u>.14&&u<.44||u>.56&&u<.86)&&v>.24&&v<.76,lit=hash(i*2+(u>.5?1:0),j+60),B=home?(lit<.52?.55+.45*hash(i,j+90):.25):0;
    const joint=(x%32<1||y%32<1)?.62:.9+(hash(x>>5,(y>>5)+40)-.5)*.1,speck=(hash(x+300,y)-.5)*.09;
    a.set([byte(mull?A*.55:A),byte(B),byte(hash(i+7,j+31)),byte(joint+speck)],4*(y*S+x));
  }
  return a;
}
// Invented names only. 16 upright signs on the left half, 16 shop signs on the right half.
export const UPRIGHT=['LUMEN','NIGHT','PETAL','ORBIT','VELVET','COMET','STELLA','PRISM','RIPPLE','MOSAIC','NOODLE','TEAROOM','BOOKS','CINEMA','RECORDS','HOTEL'];
export const SHOPS=['LUMEN CITY','NIGHT MARKET','MOON NOODLE','RIVER TEA','STARLIT BOOKS','LUMEN METRO','PETAL TEAHOUSE','ORBIT RECORDS','PARK TOWER','NEON BAKERY','HOT DUMPLING','AURORA CINEMA','PEPPER GRILL','COMET ARCADE','DAWN COFFEE','VELVET TAILOR'];
const INKS=['#ffd48a','#ff8fc4','#9fe8f0','#cdb4ff','#fff1d8','#ff9c86','#a9c8ff','#ffc0dc'],GROUND=['#3a2150','#57203f','#123f55','#33265f','#5a3420','#5b2430','#1d3466','#50244a'];
export function signSheet(){
  const c=document.createElement('canvas');c.width=1024;c.height=512;const g=c.getContext('2d');
  g.textAlign='center';g.textBaseline='middle';
  const plate=(x,y,w,h,i)=>{g.fillStyle=GROUND[i%8];g.fillRect(x,y,w,h);g.strokeStyle=INKS[(i*3+1)%8];g.lineWidth=3;g.strokeRect(x+4,y+4,w-8,h-8);g.fillStyle=INKS[i%8];};
  UPRIGHT.forEach((word,i)=>{
    const x=(i%8)*64,y=(i>>3)*256;plate(x,y,64,256,i);const n=word.length,d=226/n;
    g.font='bold '+Math.min(46,d*1.05)+'px sans-serif';for(let k=0;k<n;k++)g.fillText(word[k],x+32,y+15+d*(k+.52),50);
  });
  SHOPS.forEach((word,i)=>{const x=512+(i%2)*256,y=(i>>1)*64;plate(x,y,256,64,i+3);g.font='bold 34px sans-serif';g.fillText(word,x+128,y+34,232);});
  return c;
}
// Deep blue night with stars, thin clouds and the light of the city along the horizon (rows: just below the horizon → zenith).
export const SKY=Object.freeze({width:1024,height:256,stars:620});
export function skySheet({width:w,height:h,stars}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),top=rgb('#090f2e'),mid=rgb('#18235c'),haze=rgb('#4a4684'),glow=rgb('#8a5d9c'),cloud=[88,84,140],a=new Uint8Array(w*h*4);
  const wrap=(x,y,k,m)=>{const u=x/w;return mix(noise(u*k,y/m),noise(u*k-k,y/m),u);};
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,low=step(-.02,.3,alt),up=step(.2,.95,alt),band=Math.exp(-((Math.max(0,alt)/.075)**2));
    for(let x=0;x<w;x++){
      const city=.35+.35*wrap(x,3,7,9),veil=step(.56,.86,.62*wrap(x,y,26,17)+.38*wrap(x,y,70,8))*step(.05,.16,alt)*step(.75,.4,alt)*.55;
      for(let k=0;k<3;k++)a[4*(y*w+x)+k]=Math.round(mix(mix(mix(mix(haze[k],mid[k],low),top[k],up),glow[k],band*city),cloud[k],veil));a[4*(y*w+x)+3]=255;
    }
  }
  for(let n=0;n<stars;n++){const x=Math.floor(hash(n,201)*w),y=Math.floor(h*(.2+.78*hash(n,202))),k=4*(y*w+x),b=.25+.65*hash(n,203)**3;for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],[214,226,255][i],b));}
  return a;
}
// Colours of the lights along the far bank, one texel per 2 m: [x of the long face | z of the short face].
export const LAMPS=512;
export function riverLights(){
  const a=new Uint8Array(LAMPS*4),tone=[[255,196,120],[96,226,238],[255,130,190],[176,140,255],[255,222,170],[120,170,255]],v=new Float32Array(LAMPS*3);
  for(let n=0;n<150;n++){const at=hash(n,301)*LAMPS,w=.8+2.6*hash(n,302),c=tone[Math.floor(hash(n,303)*6)],p=.35+.65*hash(n,304);
    for(let i=Math.floor(at-3*w);i<=at+3*w;i++){const f=p*Math.exp(-(((i-at)/w)**2)),k=(i+LAMPS)%LAMPS;for(let q=0;q<3;q++)v[k*3+q]+=c[q]*f;}}
  for(let i=0;i<LAMPS;i++)a.set([...[0,1,2].map(q=>Math.min(255,Math.round(v[i*3+q]))),255],i*4);
  return a;
}
function sheet(data,w,h,name,{srgb=false,repeat=true,mips=true,anisotropy=1}={}){
  const t=data.getContext?new THREE.CanvasTexture(data):new THREE.DataTexture(data,w,h);t.name=name;if(srgb)t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.wrapT=repeat?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=mips?THREE.LinearMipmapLinearFilter:THREE.LinearFilter;t.generateMipmaps=mips;t.anisotropy=anisotropy;t.needsUpdate=true;return t;
}
export const skyTexture=()=>sheet(skySheet(),SKY.width,SKY.height,'AG07 Lumen City sky',{srgb:true,repeat:false,mips:false});
export function lumenMaterials(anisotropy=4){
  const windows=sheet(windowSheet(),WINDOWS,WINDOWS,'AG07 Lumen City windows',{anisotropy});
  const letters=typeof document==='undefined'?sheet(new Uint8Array([90,60,120,255]),1,1,'AG07 Lumen City signs'):sheet(signSheet(),0,0,'AG07 Lumen City signs',{srgb:true,anisotropy});
  const lights=sheet(riverLights(),LAMPS,1,'AG07 Lumen City river lights',{srgb:true,mips:false});
  const city=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),yard=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:4,polygonOffsetUnits:4}),water=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  city.name='AG07 Lumen city';yard.name='AG07 Lumen yard';water.name='AG07 Lumen river';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
  city.onBeforeCompile=s=>{
    s.uniforms.lcWindows={value:windows};s.uniforms.lcLetters={value:letters};
    s.vertexShader=swap('attribute vec4 works; attribute vec2 pattern; varying vec4 vWorks; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWorks=works; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones. Alpha carries the part of the lap (0~4 fifths, 1 = far away):
    // about half of the windows take its leading light.
    s.fragmentShader=swap('uniform sampler2D lcWindows; uniform sampler2D lcLetters; varying vec4 vWorks; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      vec3 lcShine=vec3(0.);
      if(vWorks.z>.1){
        vec4 lcPane=texture2D(lcWindows,vPattern);float lcGlass=vWorks.z>.75?lcPane.g:lcPane.r;
        float lcLit=max(0.,lcGlass-.27)*1.37,lcTone=lcPane.b;
        vec3 lcPart=vColor.a>.9?vec3(.85,.86,1.):vColor.a>.7?vec3(.70,.52,1.):vColor.a>.5?vec3(1.,.56,.80):vColor.a>.3?vec3(.45,.88,.92):vColor.a>.1?vec3(1.,.58,.24):vec3(1.,.82,.52);
        vec3 lcLamp=vWorks.z>.75?mix(vec3(1.,.60,.26),vec3(1.,.80,.52),lcTone):mix(mix(vec3(1.,.68,.36),vec3(.62,.80,1.),smoothstep(.38,.62,lcTone)),vec3(.42,.86,.95),smoothstep(.80,.95,lcTone));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035,.055,.11),clamp(lcGlass*4.,0.,1.)*.8);
        lcShine=mix(lcLamp,lcPart,.2+.45*step(.42,fract(lcTone*7.3)))*lcLit*.92;
      }
      if(vWorks.w>.5)diffuseColor.rgb=texture2D(lcLetters,vPattern).rgb;`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      if(vWorks.x>.1){
        vec3 lcRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        vec3 lcSky=mix(vec3(.40,.33,.56),vec3(.05,.08,.24),smoothstep(-.05,.5,lcRay.y));
        outgoingLight=mix(outgoingLight,lcSky*(diffuseColor.rgb+.2),vWorks.x*.4);
      }
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*(vWorks.w>.5?.9:.96),max(vWorks.y,vWorks.w))+lcShine;
      #include <opaque_fragment>`);
  };
  city.customProgramCacheKey=()=>'ag07-lumen-city-1';
  yard.onBeforeCompile=s=>{
    s.uniforms.lcWindows={value:windows};
    s.vertexShader=swap('attribute vec4 band; varying vec4 vBand; varying vec2 vYard;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvYard=position.xz; vBand=band;');
    // Pavement joints, a back street with painted edges, garden paths. Distances are metres beyond the wall.
    s.fragmentShader=swap('uniform sampler2D lcWindows; varying vec4 vBand; varying vec2 vYard;\n'+s.fragmentShader,'#include <color_fragment>',`
      float lcFar=vBand.x*64.;
      vec3 lcFloor=vColor.rgb*mix(1.,texture2D(lcWindows,vYard/12.).a*1.12,vBand.y);
      float lcEdge=fwidth(lcFar)+.04;
      float lcStreet=smoothstep(27.-lcEdge,27.+lcEdge,lcFar)*(1.-smoothstep(34.-lcEdge,34.+lcEdge,lcFar))*step(.55,vBand.w)*step(vBand.z,.6);
      lcFloor=mix(lcFloor,lcFloor*vec3(.44,.46,.56),lcStreet);
      float lcLine=lcStreet*(1.-smoothstep(.12,.12+lcEdge,min(abs(lcFar-27.7),abs(lcFar-33.3))))+lcStreet*(1.-smoothstep(.1,.1+lcEdge,abs(lcFar-30.5)))*.6;
      lcFloor+=vec3(.26,.26,.30)*lcLine;
      float lcPath=abs(lcFar-10.-2.6*sin(vYard.x*.071)-1.8*cos(vYard.y*.093));
      lcFloor=mix(lcFloor,lcFloor*.5+vec3(.24,.19,.24),(1.-smoothstep(1.3,1.3+lcEdge,lcPath))*step(.7,vBand.z));
      diffuseColor.rgb*=lcFloor;`);
  };
  yard.customProgramCacheKey=()=>'ag07-lumen-yard-1';
  water.onBeforeCompile=s=>{
    s.uniforms.lcLights={value:lights};
    s.vertexShader=swap('varying vec3 vRiver;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRiver=position;');
    // Where the look past this point meets the far bank decides the colour: upright streaks under each light, broken by small ripples.
    s.fragmentShader=swap('uniform sampler2D lcLights; varying vec3 vRiver;\n'+s.fragmentShader,'#include <color_fragment>',`
      #include <color_fragment>
      vec2 lcD=normalize(vRiver.xz-cameraPosition.xz);
      float lcNear=distance(vRiver.xz,cameraPosition.xz);
      vec2 lcCell=vec2(dot(vRiver.xz,vec2(.83,.55)),dot(vRiver.xz,vec2(-.55,.83)));
      float lcWave=sin(lcCell.x*1.9+sin(lcCell.y*.7)*1.6)*sin(lcCell.y*2.3+sin(lcCell.x*.53)*2.1);
      vec2 lcTo=(vec2(${RIVER.farX}.,${RIVER.farZ}.)-vRiver.xz)/(lcD+vec2(.0001));
      float lcIn=max(lcD.x>0.?lcTo.x:(vRiver.x>${RIVER.farX}.?0.:1e4),lcD.y>0.?lcTo.y:1e4);
      vec2 lcHit=vRiver.xz+lcD*lcIn;
      float lcAt=(lcD.y>0.&&lcTo.y>=lcTo.x-.01||vRiver.x>${RIVER.farX}.?lcHit.x:lcHit.y+260.)+lcWave*(.35+lcNear*.004);
      vec3 lcRay=texture2D(lcLights,vec2(lcAt/420.,.5)).rgb;
      float lcReach=lcIn>900.?0.:1./(1.+lcIn*.012);
      float lcBreak=.62+.38*lcWave*(1.-smoothstep(60.,220.,lcNear));
      diffuseColor.rgb+=lcRay*lcReach*lcBreak*.85;
      diffuseColor.rgb*=1.+.10*lcWave*(1.-smoothstep(30.,140.,lcNear));`);
  };
  water.customProgramCacheKey=()=>'ag07-lumen-river-1';
  return {city,yard,water,textures:[windows,letters,lights]};
}
