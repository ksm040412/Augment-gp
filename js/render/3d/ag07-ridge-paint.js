// Ridge Park only: high mountain daylight, the ground grain, the glacier lake with a
// painted picture of the snow peaks, falling water, spray and forest light, and the
// timber rail of the canyon wall. Everything is made here: no image file, no mirror
// camera and no extra pass.
import * as THREE from '../../../vendor/three/three.module.js';
import {FALLS,fallsAt,noise,openWall,smooth,zoneAt} from './ag07-ridge-land.js';

// Used in place of the course palette only while the new models are present (제안).
export const RIDGE_LOOK=Object.freeze({floorHeight:-12,sky:'#2a7bd4',haze:'#cfe4f3',sea:'#6f9a86',grass:'#86bd45',curbRed:'#dd3b2b',asphalt:'#51565d',wall:'#d8d3c6'});
export const RIDGE_LIGHT=Object.freeze({sun:0xfff1d6,sunPower:2.25,ground:0xaab59c,fill:1.5,direction:[-46,62,38],fog:[200,2000]});
const mix=(p,q,t)=>p+(q-p)*t,hash=(i,j)=>{let n=Math.imul(i+53,374761393)^Math.imul(j+17,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
export const SKY=Object.freeze({width:1024,height:256,clouds:24});
// Rows: just below the horizon → zenith. Deep blue with long streaks and a few flat-bottomed clouds.
export function skySheet({width:w,height:h,clouds}=SKY){
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),sky=rgb(RIDGE_LOOK.sky),haze=rgb(RIDGE_LOOK.haze),a=new Uint8Array(w*h*4);
  const wrap=(x,y)=>{const t=smooth(w-96,w,x);return t?mix(noise(x/70,y),noise((x-w)/70,y),t):noise(x/70,y);};
  for(let y=0;y<h;y++){
    const alt=(y+.5)/h*1.06-.06,up=smooth(-.02,.36,alt),c=haze.map((v,k)=>mix(v,sky[k],up)*(1-.2*smooth(.4,1,alt)));
    for(let x=0;x<w;x++){const v=smooth(.6,.92,wrap(x,y/7+3)*.7+wrap(x,y/2.6+40)*.3)*smooth(.16,.34,alt)*smooth(.8,.5,alt)*.55;a.set([...c.map(q=>Math.round(mix(q,250,v))),255],4*(y*w+x));}
  }
  const px=360/w,py=95.4/h,edge=5.4;       // degrees per texel, horizon row
  for(let n=0;n<clouds;n++){
    const R=2.4+3*hash(n,71),lon=(n+.8*hash(n,72))*360/clouds,base=7+15*hash(n,73),count=6+Math.floor(4*hash(n,74)),half=R*(1.8+1.6*hash(n,75)),puffs=[];
    for(let i=0;i<count;i++){const t=i/(count-1)*2-1,r=R*(.4+.66*(1-t*t))*(.78+.5*hash(n*9+i,76));puffs.push([t*half,r*.34,r]);}
    const reach=half+R*1.6,x0=Math.floor((lon-reach)/px),x1=Math.ceil((lon+reach)/px),y0=Math.max(0,Math.floor((base+edge-1)/py)),y1=Math.min(h-1,Math.ceil((base+edge+R*2.7)/py));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const u=(x+.5)*px-lon,v=(y+.5)*py-edge-base,rough=.5*(noise(x/8+n*31,y/5)-.5)+.28*(noise(x/3,y/2.4+n)-.5);let d=-9,lit=0;
      for(const [cx,cy,r] of puffs){const q=r-Math.hypot(u-cx,(v-cy)*1.2);if(q>d){d=q;lit=(v-cy)/r;}}
      const cover=smooth(-.2,.6,d+rough)*smooth(-.35,.35,v+rough*.4);if(cover<=0)continue;
      const shade=smooth(-.6,.45,lit+.4*v/R),k=4*(y*w+((x%w)+w)%w),to=[mix(186,255,shade),mix(208,255,shade),mix(232,255,shade)];
      for(let i=0;i<3;i++)a[k+i]=Math.round(mix(a[k+i],to[i],cover*.95));
    }
  }
  return a;
}
const texture=(name,data,w,h,wrapT=true)=>{const t=new THREE.DataTexture(data,w,h);t.name=name;t.wrapS=THREE.RepeatWrapping;t.wrapT=wrapT?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;};
export function skyTexture(){const t=texture('AG07 Ridge sky',skySheet(),SKY.width,SKY.height,false);t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;return t;}
const swap=(s,a,b)=>{if(!s.includes(a))throw new Error('Shader anchor missing: '+a);return s.replace(a,b);};
// Tiling noise. R soft patches, G fine grain, B long streaks, A medium blots.
function grain(){
  const n=128,a=new Uint8Array(n*n*4),wrap=(x,y,k,q,seed)=>{
    const f=(i,j)=>hash(((i%k)+k)%k+seed*97,((j%q)+q)%q),u=x/n*k,v=y/n*q,i=Math.floor(u),j=Math.floor(v),s=(u-i)**2*(3-2*(u-i)),t=(v-j)**2*(3-2*(v-j));
    return mix(mix(f(i,j),f(i+1,j),s),mix(f(i,j+1),f(i+1,j+1),s),t);};
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)a.set([255*(.6*wrap(x,y,5,5,1)+.4*wrap(x,y,11,11,2)),255*(.5*wrap(x,y,24,24,3)+.5*wrap(x,y,52,52,4)),255*(.55*wrap(x,y,28,3,5)+.45*wrap(x,y,60,7,6)),255*(.65*wrap(x,y,12,12,7)+.35*wrap(x,y,30,30,8))],4*(y*n+x));
  return texture('AG07 Ridge grain',a,n,n);
}
// Models: colours are stored as square roots so 8 bits keep the dark tones. Ground: the same plus a soft grain.
export function ridgeMaterials(panorama){
  const tex=grain(),clock={value:0},land=new THREE.MeshLambertMaterial({vertexColors:true}),ground=new THREE.MeshLambertMaterial({vertexColors:true});
  land.name='AG07 Ridge models';ground.name='AG07 Ridge ground';
  land.onBeforeCompile=s=>{                  // bare rock gets fine beds and cracks; every other colour stays plain
    s.uniforms.rpGrain={value:tex};
    s.vertexShader=swap('varying vec3 vRp;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRp=position;');
    s.fragmentShader=swap('uniform sampler2D rpGrain; varying vec3 vRp;\n'+s.fragmentShader,'#include <color_fragment>',`
      vec3 rpV=vColor.rgb; float rpTop=max(rpV.r,max(rpV.g,rpV.b)),rpGrey=1.-smoothstep(.07,.16,(rpTop-min(rpV.r,min(rpV.g,rpV.b)))/max(rpTop,.05));
      vec2 rpQ=vec2(vRp.x*.8+vRp.z*.6,vRp.x*.6-vRp.z*.8);
      float rpK=.5*texture2D(rpGrain,vec2(vRp.y/17.+rpQ.x/90.,rpQ.x/36.)).b+.5*texture2D(rpGrain,vec2(rpQ.y/8.,vRp.y/11.)).a;
      diffuseColor.rgb*=rpV*rpV*mix(1.,.60+.80*rpK,rpGrey*step(rpTop,.965));`);
  };
  land.customProgramCacheKey=()=>'ag07-ridge-models-2';
  ground.onBeforeCompile=s=>{
    s.uniforms.rpGrain={value:tex};
    s.vertexShader=swap('varying vec3 vRp;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRp=position;');
    s.fragmentShader=swap('uniform sampler2D rpGrain; varying vec3 vRp;\n'+s.fragmentShader,'#include <color_fragment>',`
      vec4 rpA=texture2D(rpGrain,vRp.xz/31.),rpB=texture2D(rpGrain,vRp.zx/9.);
      float rpK=.74+.30*rpA.a+.22*rpB.g;
      diffuseColor.rgb*=vColor.rgb*vColor.rgb*rpK;`);
  };
  ground.customProgramCacheKey=()=>'ag07-ridge-ground-1';
  const peaks=new THREE.MeshLambertMaterial({vertexColors:true});peaks.name='AG07 Ridge peaks';peaks.color.setScalar(1.35);   // thin air: no dark faces, no grain
  peaks.onBeforeCompile=s=>{s.fragmentShader=swap(s.fragmentShader,'#include <color_fragment>','diffuseColor.rgb*=vColor.rgb*vColor.rgb;');};
  peaks.customProgramCacheKey=()=>'ag07-ridge-peaks-1';
  const water=new THREE.MeshBasicMaterial();water.name='AG07 Ridge water';
  water.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{rpGrain:{value:tex},rpPano:{value:panorama},rpClock:clock});
    s.vertexShader=swap('attribute vec3 agFlow; varying vec3 vFlow,vRp;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvFlow=agFlow; vRp=position;');
    s.fragmentShader=swap('uniform sampler2D rpGrain,rpPano; uniform float rpClock; varying vec3 vFlow,vRp;\n'+s.fragmentShader,'#include <map_fragment>',`
      vec3 rpC; vec2 rpD=vRp.xz-cameraPosition.xz; float rpL=max(length(rpD),.1);
      if(vFlow.z>1.5&&vFlow.z<2.5){                    // falling water: threads that run down
        float a=texture2D(rpGrain,vec2(vFlow.x/11.,vFlow.y/64.-rpClock*.30)).b,b=texture2D(rpGrain,vec2(vFlow.x/4.3+.3,vFlow.y/38.-rpClock*.46)).b;
        float t=smoothstep(.30,.68,.55*a+.45*b);
        rpC=mix(vec3(.22,.53,.68),vec3(.94,.985,1.),t);
      }else{
        vec3 w=texture2D(rpGrain,vRp.xz/47.+vec2(.010,.006)*rpClock).rga,v=texture2D(rpGrain,vRp.zx/19.-vec2(.013,.009)*rpClock).rga;
        float n=.5*w.x+.5*v.x-.5;
        // The picture of the peaks: a calm painted mirror, taller than a real one so it reads from the road.
        vec2 dir=normalize(rpD); float e=clamp(27./rpL+n*.10*(1.-smoothstep(200.,500.,rpL)),0.,1.), az=atan(dir.y,dir.x)/6.2831853+n*.012;
        vec3 mirror=textureGrad(rpPano,vec2(az,e),vec2(.0008,0.),vec2(0.,.006)).rgb;
        vec3 body=mix(vec3(.020,.300,.330),vec3(.045,.430,.440),w.z);
        rpC=mix(body,mirror*vec3(.80,.97,1.),.62);
        rpC+=vec3(.05,.09,.09)*smoothstep(.56,.70,.5*w.y+.5*v.y)*(1.-smoothstep(60.,220.,rpL));
        if(vFlow.z>.5&&vFlow.z<1.5){                   // river: long bright threads along the bed
          float a=texture2D(rpGrain,vec2(vFlow.x/9.,vFlow.y/52.-rpClock*.055)).b,b=texture2D(rpGrain,vec2(vFlow.x/5.+.4,vFlow.y/27.-rpClock*.10)).b;
          rpC=mix(vec3(.03,.36,.42),vec3(.18,.62,.64),w.z);
          rpC=mix(rpC,vec3(.88,.96,.97),smoothstep(.56,.70,.5*a+.5*b)*.75);
        }
        if(vFlow.z>2.5)rpC=mix(vec3(.90,.97,.98),vec3(.10,.50,.54),smoothstep(.30,1.05,vFlow.x+1.1*n));
      }
      diffuseColor.rgb=rpC;`);
  };
  water.customProgramCacheKey=()=>'ag07-ridge-water-1';
  // Spray at the falls and light between the trees: one soft layer, written after everything else.
  const air=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide});air.name='AG07 Ridge air';
  air.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{rpGrain:{value:tex},rpClock:clock});
    s.vertexShader=swap('attribute vec4 agAir; varying vec4 vAir; varying float vNear;\n'+s.vertexShader,'#include <project_vertex>','#include <project_vertex>\nvAir=agAir; vNear=-mvPosition.z;');
    s.fragmentShader=swap('uniform sampler2D rpGrain; uniform float rpClock; varying vec4 vAir; varying float vNear;\n'+s.fragmentShader,'#include <map_fragment>',`
      vec2 q=vAir.xy*2.-1.; float a;
      if(vAir.z<.5){ float n=texture2D(rpGrain,vAir.xy*.42+vec2(vAir.w,vAir.w*.7-rpClock*.018)).a+texture2D(rpGrain,vAir.xy*.9+vec2(-vAir.w,rpClock*.03)).r-1.;
        a=smoothstep(1.,.12,length(q)+n*.6)*.72; diffuseColor.rgb=vec3(.93,.975,1.); }
      else { a=(1.-q.x*q.x)*smoothstep(0.,.30,vAir.y)*smoothstep(1.,.72,vAir.y)*.17*(.7+.5*texture2D(rpGrain,vec2(vAir.x*.5+vAir.w,.3)).b); diffuseColor.rgb=vec3(1.,.93,.66); }
      diffuseColor.a=a*smoothstep(3.,12.,vNear);`);
  };
  air.customProgramCacheKey=()=>'ag07-ridge-air-1';
  return {land,ground,peaks,water,air,clock,dispose(){for(const m of [land,ground,peaks,water,air])m.dispose();tex.dispose();panorama.dispose();}};
}
// Picture mirrored by the lake: per direction the height of the skyline (tangent, 0..1) measured by the baker.
export function panoramaTexture(skyline){
  const w=skyline.length,h=64,a=new Uint8Array(w*h*4);
  for(let x=0;x<w;x++)for(let y=0;y<h;y++){
    const e=(y+.5)/h,top=skyline[x],t=e/Math.max(.02,top),n=noise(x/2.1,y/3)-.5,m=noise(x/5+40,y/9)-.5;let c;
    if(e>top){const k=smooth(0,.8,e);c=[mix(196,60,k),mix(222,140,k),mix(240,214,k)];}
    else if(t>.46+.3*m+.14*n)c=n>.02?[238,246,252]:[178,204,226];
    else if(t>.24+.18*m)c=n>0?[140,150,156]:[112,124,134];
    else c=n>0?[62,112,76]:[46,90,68];
    a.set([...c.map(v=>Math.round(255*(v/255)**2.2)),255],4*(y*w+x));
  }
  return texture('AG07 Ridge mirrored peaks',a,w,h,false);
}
// Cards {p, a:[x, y, kind, phase]}: spray in front of the falls, light shafts at the given places.
export function buildAir(track,shafts,emit){
  const card=(center,ux,uz,w,h,kind,phase,lean=0)=>{const P=[[-1,0],[1,0],[1,1],[-1,1]].map(([i,j])=>({p:[center[0]+ux*w/2*i+lean*j*h,center[1]+h*j,center[2]+uz*w/2*i],a:[(i+1)/2,j,kind,phase]}));emit(P);};
  for(const f of FALLS){
    const o=fallsAt(track,f),W=f.width,n=f.steps.length;
    for(const [v,h,k,b] of [[f.steps[n-1][0]+1,-3,1.9,.95],[f.steps[n-1][0]+4,-4,2.2,.7],[f.steps[n-3][0]+.6,f.steps[n-3][1]-3,1.35,.62],...(n>5?[[f.steps[n-5][0]+.6,f.steps[n-5][1]-3,1.2,.6]]:[])])card(o.at(0,h,v),Math.sin(o.yaw),-Math.cos(o.yaw),W*k,W*b,0,(v*.37+h*.11)%1);
  }
  shafts.forEach(([x,z,y,yaw,w,h],i)=>card([x,y,z],Math.sin(yaw),-Math.cos(yaw),w,h,1,i*.31%1,.34));
}
// The wall keeps its shape, height and place; only its picture changes. Beside water: timber posts and rails.
export const RAIL=Object.freeze({post:2.6,width:.2,bands:[[0,.12],[.40,.57],[.84,1.1]]});   // metres (제안)
export function wallAttribute(track,vertices){
  const n=track.count,a=new Float32Array(vertices*3),tone={festival:0,forest:.75,canyon:1,lake:.35,larch:.55,village:.15};
  for(let f=0;f<6;f++)for(let i=0;i<n;i++)for(let e=0;e<2;e++){
    const k=f*2*n+2*i+e;if(k>=vertices)break;const s=track.cum[i];a.set([s,openWall(s,f>=3?-1:1)?(zoneAt(s)==='lake'?2:1):0,tone[zoneAt(s)]],k*3);
  }
  return new THREE.BufferAttribute(a,3);
}
export function paintWall(material){
  const old=[material.onBeforeCompile,material.customProgramCacheKey],color=material.color.clone();
  material.color.setHex(0xffffff);
  material.onBeforeCompile=s=>{
    s.vertexShader=swap('attribute vec3 agSurfaceMetric; varying vec3 vRail; varying float vRailY;\n'+s.vertexShader,'#include <begin_vertex>','#include <begin_vertex>\nvRail=agSurfaceMetric; vRailY=position.y;');
    const {post,width,bands}=RAIL;
    s.fragmentShader=swap('varying vec3 vRail; varying float vRailY;\n'+s.fragmentShader,'#include <map_fragment>',`
      float rpY=vRailY,rpS=vRail.x,rpW=fwidth(rpS)/${post.toFixed(1)},rpPost=step(abs(fract(rpS/${post.toFixed(1)})-.5),${(width/post/2).toFixed(4)});
      bool rpBand=${bands.map(([a,b])=>`(rpY>=${a.toFixed(2)}&&rpY<=${b.toFixed(2)})`).join('||')};
      bool rpLow=vRail.y>1.5; if(rpLow)rpBand=rpY<.12||(rpY>.38&&rpY<.54)||(rpY>.93&&rpY<.985);   // by the lake only a thin line above
      if(vRail.y>.5&&(rpLow||rpY<.999)&&!rpBand&&(rpPost<.5||(rpLow&&rpY>.99))&&rpW<.34)discard;
      float rpRow=floor(rpY/.42),rpCell=floor(rpS/1.7+.5*mod(rpRow,2.)),rpTone=fract(sin(dot(vec2(rpCell,rpRow),vec2(12.9,78.2)))*437.);
      rpTone=mix(rpTone,.5,smoothstep(.12,.5,fwidth(rpS)));
      float rpLine=smoothstep(.21-.012,.21-.012-max(.014,fwidth(rpY)*2.),abs(fract(rpY/.42)-.5)*.42);
      vec3 rpStone=mix(vec3(.66,.63,.57),vec3(.36,.39,.41),vRail.z)*(.84+.24*rpTone)*mix(.80,1.,rpLine);
      vec3 rpWood=mix(vec3(.40,.22,.10),vec3(.30,.17,.09),vRail.z);
      rpStone=mix(rpStone,rpWood*1.15,smoothstep(.84,.86,rpY));
      diffuseColor.rgb=vRail.y>.5?(rpY<.13?vec3(.42,.44,.45):rpLow&&rpY>.6&&rpPost<.5?vec3(.62,.66,.68):rpWood*(.9+.3*rpPost)):rpStone;`);
  };
  material.customProgramCacheKey=()=>'ag07-ridge-wall-1';material.needsUpdate=true;
  return ()=>{[material.onBeforeCompile,material.customProgramCacheKey]=old;material.color.copy(color);material.needsUpdate=true;};
}
