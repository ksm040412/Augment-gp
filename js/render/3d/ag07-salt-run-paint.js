// Salt Run only: daylight colours, the cracked salt sheet, the sky picture and the one
// material of the new scenery. Everything is computed here: no image file, reflection
// map or extra pass. Brine looks up the same sky picture along the mirrored view ray.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise,smooth,mix} from './ag07-salt-run-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const SALT_LOOK=Object.freeze({floorHeight:-.62,sky:'#2c86e0',haze:'#d9e4ee',sea:'#fff6ec',grass:'#fff6ec',curbRed:'#d8352a',asphalt:'#50545b',wall:'#f1ebe5'});
export const SALT_LIGHT=Object.freeze({sun:0xfff3e0,sunPower:2.35,ground:0xcfc4bd,fill:1.28,direction:[58,64,34],fog:[350,4200]});
// Per vertex: gloss, glow, cracked salt, corrugation (0~255). Both of the last two = brine.
export const KIND=Object.freeze({paint:[0,0,0,0],salt:[14,72,0,0],brick:[0,0,255,0],sheet:[36,0,0,255],steel:[190,0,0,0],glass:[165,0,0,0],glow:[0,255,0,0],water:[0,0,255,255]});
export const SHEET=Object.freeze({size:1024,across:12,down:14});
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// Six-sided salt plates: a jittered honeycomb that repeats, dark thin cracks with a pale raised lip.
export function crackSheet({size,across,down}=SHEET){
  const a=new Uint8Array(size*size*4),px=across/size,W=across,H=down,wrap=(i,n)=>((i%n)+n)%n,row=down/across;
  const seed=[];for(let j=0;j<H;j++)for(let i=0;i<W;i++)seed.push([i+(j&1)*.5+.25+.34*(hash(i,j)-.5),(j+.5+.34*(hash(i+40,j)-.5))/row,hash(i,j+90)]);
  const speck=new Float32Array(128*128);for(let k=0;k<speck.length;k++)speck[k]=hash(k&127,k>>7);
  for(let y=0;y<size;y++){
    const v0=(y+.5)*px,j0=Math.floor(v0*row);
    for(let x=0;x<size;x++){
      const wob=noise(x/19,y/19)-.5,u=(x+.5)*px+wob*.09*edge(x,y,size),v=v0+(noise(x/17+50,y/17)-.5)*.09*edge(x,y,size);
      let d1=9,d2=9,n1=0,ax=0,ay=0,bx=0,by=0;
      for(let j=j0-1;j<=j0+1;j++){const jj=wrap(j,H),i0=Math.floor(u-(jj&1)*.5);for(let i=i0-1;i<=i0+1;i++){
        const p=seed[jj*W+wrap(i,W)],px0=p[0]+i-wrap(i,W)-u,py0=p[1]+(j-jj)/row-v,d=px0*px0+py0*py0;
        if(d<d1){d2=d1;bx=ax;by=ay;d1=d;ax=px0;ay=py0;n1=p[2];}else if(d<d2){d2=d;bx=px0;by=py0;}
      }}
      const dx=bx-ax,dy=by-ay,e=(d2-d1)/2/Math.hypot(dx,dy),crack=1-smooth(.012,.036,e),lip=smooth(.02,.05,e)*(1-smooth(.06,.15,e)),q=speck[(y&127)*128+(x&127)];
      const tone=.925+.05*(n1-.5)+.055*lip+.035*(q-.5),k=4*(y*size+x);
      a[k]=255*Math.min(1,mix(tone,.74,crack));a[k+1]=255*Math.min(1,mix(tone*.995,.69,crack));a[k+2]=255*Math.min(1,mix(tone*.995,.67,crack));a[k+3]=255;
    }
  }
  return a;
}
const edge=(x,y,n)=>Math.min(1,Math.min(x,y,n-1-x,n-1-y)/24);   // the wobble fades at the border so the sheet repeats
// Clear desert sky (rows: just below the horizon → zenith), flat-bottomed white clouds low over the hills.
export const SKY=Object.freeze({width:1024,height:256,clouds:30});
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(SALT_LOOK.sky),haze=rgb('#93c3f0'),a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=smooth(0,.36,alt),c=haze.map((v,k)=>Math.round(mix(v,sky[k],up)*(1-.2*smooth(.35,1,alt))));
    for(let x=0;x<w;x++)a.set([c[0],c[1],c[2],255],4*(y*w+x));
  }
  const dx=360/w,dy=95.4/h;                                       // degrees per texel
  for(let n=0;n<clouds;n++){
    const high=n%4===3,R=(high?3.2:1.5)+2.1*hash(n,171),lon=(n+.8*hash(n,172))*360/clouds,base=(high?20:7.5)+(high?12:6)*hash(n,173),half=R*(1.7+1.9*hash(n,175)),count=7+Math.floor(5*hash(n,174)),puffs=[];
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.3+.62*(1-t*t))*(.6+.7*hash(n*9+i,176));puffs.push([t*half,r*.34,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/dx),x1=Math.ceil((lon+reach)/dx),y0=Math.max(0,Math.floor((base+4.4)/dy)),y1=Math.min(h-1,Math.ceil((base+5.4+R*2.6)/dy));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*dx-lon,v=(y+.5)*dy-5.4-base,rough=1.0*(noise(x/9+n*31,y/6)-.5)+.6*(noise(x/3.4,y/2.6+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.3);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=smooth(-.12,.36,d+rough*.8)*smooth(-.3,.3,v+rough*.3);if(cover<=0)continue;
      const shade=smooth(-.5,.45,lit+.4*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(203,255,shade),mix(214,255,shade),mix(233,255,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.97));
    }
  }
  return a;
}
export function skyTexture(){
  const t=new THREE.DataTexture(skySheet(),SKY.width,SKY.height);t.name='AG07 Salt Run sky';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=THREE.RepeatWrapping;t.magFilter=t.minFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
}
export function crackTexture(anisotropy=4){
  const t=new THREE.DataTexture(crackSheet(),SHEET.size,SHEET.size);t.name='AG07 Salt Run cracked salt';t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=anisotropy;t.needsUpdate=true;return t;
}
export function saltMaterial(cracks,sky){
  const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});m.name='AG07 Salt Run';
  const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);},sun=new THREE.Vector3(...SALT_LIGHT.direction).normalize();
  m.onBeforeCompile=s=>{
    s.uniforms.srCracks={value:cracks};s.uniforms.srSky={value:sky};s.uniforms.srSun={value:sun};
    s.vertexShader=swap('attribute vec4 works; attribute vec2 pattern; varying vec4 vWorks; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWorks=works; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones. Pattern unit: 2 m.
    s.fragmentShader=swap('uniform sampler2D srCracks,srSky; uniform vec3 srSun; varying vec4 vWorks; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      float srWater=vWorks.z*vWorks.w,srWave=vPattern.x*8.;
      diffuseColor.rgb*=mix(vec3(1.),texture2D(srCracks,vPattern/30.).rgb,vWorks.z-srWater);
      diffuseColor.rgb*=1.+.17*sin(6.2832*srWave)*clamp(1.4-2.*fwidth(srWave),0.,1.)*(vWorks.w-srWater);`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      vec3 srRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 srEnv=mix(vec3(.42,.38,.35),mix(vec3(.80,.87,.93),vec3(.16,.40,.76),smoothstep(.02,.7,srRay.y)),smoothstep(-.12,.06,srRay.y));
      outgoingLight=mix(outgoingLight,srEnv*(diffuseColor.rgb*1.05+.10),vWorks.x*.5);
      outgoingLight+=vec3(1.,.95,.86)*(pow(max(dot(srRay,srSun),0.),26.)*.5*vWorks.x);
      if(srWater>.5){
        vec2 srAt=vec2(atan(srRay.z,-srRay.x)/6.2832,(asin(clamp(abs(srRay.y),0.,1.))/1.5708+.06)/1.06);
        outgoingLight=mix(diffuseColor.rgb*.95,texture2D(srSky,srAt).rgb,.42);
      }
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.25,vWorks.y);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>'ag07-salt-run-1';
  return m;
}
