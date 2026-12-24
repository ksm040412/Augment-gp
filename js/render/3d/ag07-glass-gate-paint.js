// Glass Gate only: colours, the two garden materials and the fixed roof shade on the
// asphalt. One small pattern sheet made here, no image file, no reflection map, no
// extra pass. Glass, water and white steel get a cheap painted sky glint.
import * as THREE from '../../../vendor/three/three.module.js';
import {noise} from './ag07-copper-works-land.js';
import {HOUSE,SHADE} from './ag07-glass-gate-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const GLASS_LOOK=Object.freeze({floorHeight:-.12,sky:'#3f93e2',haze:'#c4dff1',sea:'#7fa957',grass:'#7fa957',curbRed:'#dc3a2c',asphalt:'#4d5158',wall:'#dfe5da'});
export const GLASS_LIGHT=Object.freeze({sun:0xfff4dc,sunPower:2.0,ground:0xb9c79a,fill:1.32,direction:[57,67,-36]});
// Per vertex: gloss, own light, stone pattern, leaf pattern (0~255). Slot names come from the model file.
export const KIND=Object.freeze({paint:[0,0,0,0],accent:[0,70,0,0],brick:[0,0,255,0],sheet:[0,46,0,255],steel:[52,40,0,0],glass:[150,60,0,0],glow:[0,84,0,0],pane:[26,205,0,0]});
const SIZE=256,mix=(p,q,t)=>p+(q-p)*t;
const hash=(i,j)=>{let n=Math.imul(i+11,374761393)^Math.imul(j+5,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
// R worn stone, G leaf clumps, B lawn flecks, A paving. 200 = unchanged.
export function patternSheet(){
  const a=new Uint8Array(SIZE*SIZE*4),put=x=>Math.max(0,Math.min(255,Math.round(x)));
  const wrap=(x,y,k,o)=>{const u=x/SIZE*k,v=y/SIZE*k,s=u/k,t=v/k;return mix(mix(noise(u+o,v),noise(u-k+o,v),s),mix(noise(u+o,v-k),noise(u-k+o,v-k),s),t);};
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const stone=200+58*(wrap(x,y,7,0)-.5)+40*(wrap(x,y,22,40)-.5)+16*(hash(x,y)-.5);
    const clump=wrap(x,y,16,90),leaves=200+92*(Math.abs(clump-.5)*2-.42)+56*(wrap(x,y,34,17)-.5);
    const lawn=200+44*(wrap(x,y,9,60)-.5)+40*(wrap(x,y,36,7)-.5)+22*(hash(x+300,y)-.5);
    const row=y>>5,q=(x+(row&1)*32)%SIZE,slab=q%64<2||y%32<2?142:200+(hash(q>>6,row+40)-.5)*34;
    a.set([put(stone),put(leaves),put(lawn),put(slab)],4*(y*SIZE+x));
  }
  return a;
}
const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
export function glassMaterials(anisotropy=4){
  const sheet=new THREE.DataTexture(patternSheet(),SIZE,SIZE);sheet.name='AG07 Glass Gate patterns';
  sheet.wrapS=sheet.wrapT=THREE.RepeatWrapping;sheet.magFilter=THREE.LinearFilter;sheet.minFilter=THREE.LinearMipmapLinearFilter;sheet.generateMipmaps=true;sheet.anisotropy=anisotropy;sheet.needsUpdate=true;
  const garden=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),yard=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:4,polygonOffsetUnits:4});
  garden.name='AG07 Glass garden';yard.name='AG07 Glass yard';
  const sun=new THREE.Vector3(...GLASS_LIGHT.direction).normalize();
  garden.onBeforeCompile=s=>{
    s.uniforms.ggSheet={value:sheet};s.uniforms.ggSun={value:sun};
    s.vertexShader=swap('attribute vec4 works; attribute vec2 pattern; varying vec4 vWorks; varying vec2 vPattern;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvWorks=works; vPattern=pattern/256.;');
    // Colours are stored as square roots so that 8 bits keep the dark tones.
    s.fragmentShader=swap('uniform sampler2D ggSheet; uniform vec3 ggSun; varying vec4 vWorks; varying vec2 vPattern;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*vColor.rgb;
      vec2 ggInk=texture2D(ggSheet,vPattern*.5).rg*1.275;
      diffuseColor.rgb*=mix(1.,ggInk.r,vWorks.z)*mix(1.,ggInk.g,vWorks.w);`);
    s.fragmentShader=swap(s.fragmentShader,'#include <opaque_fragment>',`
      vec3 ggRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 ggSky=mix(vec3(.84,.92,.96),vec3(.26,.52,.82),smoothstep(.02,.75,ggRay.y));
      vec3 ggEnv=mix(vec3(.22,.30,.17),ggSky,smoothstep(-.10,.08,ggRay.y));
      outgoingLight=mix(outgoingLight,ggEnv*(diffuseColor.rgb*.8+.22),vWorks.x*.55);
      outgoingLight+=vec3(1.,.96,.86)*(pow(max(dot(ggRay,ggSun),0.),30.)*.5*vWorks.x);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.12,vWorks.y);
      #include <opaque_fragment>`);
  };
  garden.customProgramCacheKey=()=>'ag07-glass-garden-1';
  yard.onBeforeCompile=s=>{
    s.uniforms.ggSheet={value:sheet};
    s.vertexShader=swap('varying vec2 vYard;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvYard=position.xz;');
    s.fragmentShader=swap('uniform sampler2D ggSheet; varying vec2 vYard;\n'+s.fragmentShader,'#include <color_fragment>',`
      diffuseColor.rgb*=vColor.rgb*texture2D(ggSheet,vYard/9.).b*1.275;
      diffuseColor.rgb*=mix(1.,texture2D(ggSheet,vYard/8.).a*1.275,vColor.a*.6);`);
  };
  yard.customProgramCacheKey=()=>'ag07-glass-yard-1';
  return {garden,yard,sheet};
}
// Roof shade on the asphalt only: kerbs and painted lines are another mesh and stay clean.
// It is fixed to the road (metres along and across), soft-edged and fades out with distance.
export function shadeRoad(mesh,track){
  const g=mesh.geometry,m=mesh.material,n=track.count;if(g.attributes.position.count!==n*2)return ()=>{};
  const a=new Float32Array(n*4);
  for(let j=0;j<n*2;j++){const i=j>>1;a[j*2]=track.cum[i];a[j*2+1]=(j%2?1:-1)*track.hw[i];}
  const before=m.onBeforeCompile,key=m.customProgramCacheKey,f=x=>Number(x).toFixed(3);
  g.setAttribute('roofAt',new THREE.BufferAttribute(a,2));
  m.onBeforeCompile=function(s,r){
    before.call(this,s,r);
    s.vertexShader=swap('attribute vec2 roofAt; varying vec2 vRoofAt;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRoofAt=roofAt;');
    s.fragmentShader=swap(`varying vec2 vRoofAt;
      float ggLine(float x,float gap,float w){float d=abs(fract(x/gap+.5)-.5)*gap,b=fwidth(x);return (1.-smoothstep(w*.35,w+b,d))*(1.-smoothstep(w,w*5.,b));}
`+s.fragmentShader,'#include <map_fragment>',`#include <map_fragment>
      float ggIn=smoothstep(${f(HOUSE.from-2)},${f(HOUSE.from+6)},vRoofAt.x)*(1.-smoothstep(${f(HOUSE.to-6)},${f(HOUSE.to+2)},vRoofAt.x));
      float ggAt=vRoofAt.x-${f(HOUSE.from)}+vRoofAt.y*${f(SHADE.skew)};
      float ggRoof=max(${f(SHADE.rib)}*ggLine(ggAt,${f(HOUSE.main)},1.1),${f(SHADE.thin)}*ggLine(ggAt+${f(HOUSE.main/2)},${f(HOUSE.main)},.8));
      ggRoof=max(ggRoof,${f(SHADE.bar)}*ggLine(vRoofAt.y+vRoofAt.x*.12,${f(SHADE.gap)},.7));
      diffuseColor.rgb*=1.-ggIn*(${f(SHADE.all)}+ggRoof);`);
  };
  m.customProgramCacheKey=()=>key.call(m)+'+glasshouse-1';m.needsUpdate=true;
  return ()=>{g.dispose();g.deleteAttribute('roofAt');m.onBeforeCompile=before;m.customProgramCacheKey=key;m.needsUpdate=true;};
}
