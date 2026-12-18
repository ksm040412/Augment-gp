// AG05-A/B, rendering only. Canonical Harbor positions, track widths, indices,
// checker, grids and simulation are not rewritten. All textures are local,
// deterministic, context-restorable RGBA bytes produced once on scene load.
import * as T from '../../../vendor/three/three.module.js';
import {poseAt,deltaS,wrapS} from '../../sim/track.js';
import {curbPlan,roadProfile,offsetPointAt} from './track-geometry.js';

const PI=Math.PI, TAU=2*PI;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const smooth=(a,b,v)=>ease(clamp((v-a)/(b-a)));
const frac=v=>v-Math.floor(v);
const gauss=v=>Math.exp(-v*v);
const hash=(x,y,s=0)=>{
  let n=(Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(s+1,69069))>>>0;
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
};
function noise(x,y,s=0,period=0){
  const i=Math.floor(x),j=Math.floor(y),fx=ease(x-i),fy=ease(y-j);
  const [px,py]=Array.isArray(period)?period:[period,period];
  const h=(u,v)=>px ? hash((u%px+px)%px,(v%py+py)%py,s) : hash(u,v,s);
  return mix(mix(h(i,j),h(i+1,j),fx),mix(h(i,j+1),h(i+1,j+1),fx),fy);
}
const byte=n=>Math.round(clamp(n)*255);
const AS_ATLAS_W=2048, AS_ATLAS_H=128, DETAIL=256;
const ROAD_NORM=8.0; // atlas lateral spans ±8m. Canonical Harbor road halfwidth ≤7.5m.
export const AG05_SURFACE_LAYOUT=Object.freeze({asphaltWidth:AS_ATLAS_W,asphaltHeight:AS_ATLAS_H,detail:DETAIL,roadNorm:ROAD_NORM});

// Packed tile: aggregate R, blade ridges G, cast-concrete pores B, roughness A.
// Multi-scale cellular chips, not uniform per-pixel TV noise. The shorter,
// medium and course-length address spaces are decoupled in the fragment shader.
export function bakeAG05DetailPixels(){
  const out=new Uint8Array(DETAIL*DETAIL*4), P=DETAIL;
  for(let y=0;y<P;y++)for(let x=0;x<P;x++){
    const u=(x+.5)/P,v=(y+.5)/P;
    let d=4,kind=0;
    const cx=Math.floor(u*56),cy=Math.floor(v*56);
    for(let sy=-1;sy<=1;sy++)for(let sx=-1;sx<=1;sx++){
      const i=cx+sx,j=cy+sy,ik=(i+56)%56,jk=(j+56)%56;
      const dx=u*56-(i+.15+.7*hash(ik,jk,8)),dy=v*56-(j+.15+.7*hash(ik,jk,9));
      const dd=(dx+dy*.23)**2+dy*dy*.91;
      if(dd<d){d=dd;kind=hash(ik,jk,10);}
    }
    const stone=(1-smooth(.055,.55,d))*(kind-.37);
    const aggregate=.49+stone*.39+(noise(u*13,v*13,12,13)-.5)*.24+(hash(x,y,13)-.5)*.09;
    const blades=.49+(noise(u*104,v*31,16,[104,31])-.5)*.23+(noise(v*43,u*16,17,[43,16])-.5)*.10
      +(noise(u*11,v*11,19,11)-.5)*.27;
    const cement=.51+(noise(u*10,v*10,21,10)-.5)*.26+(noise(u*39,v*39,22,39)-.5)*.14
      +(hash(x,y,23)<.08?-.17:0);
    const b=(y*P+x)*4;
    out[b]=byte(aggregate);out[b+1]=byte(blades);out[b+2]=byte(cement);
    out[b+3]=byte(.47+d*.055+(noise(u*24,v*24,24,24)-.5)*.48);
  }
  return out;
}

function sForSample(track,i){
  const n=track.count,q=Math.floor(i/n);
  return q*track.length+track.cum[i-q*n];
}
function cornersAt(track,plan){
  return plan.corners.map(c=>({
    id:c.id,sign:c.dir==='right'?1:-1,entry:sForSample(track,c.turnIn),last:sForSample(track,c.turnOut),
    a:(sForSample(track,c.apexFrom)+sForSample(track,c.apexTo))/2,
    r:c.minRadius,turn:c.turnDeg,
  }));
}
function tireStreaks(track,corners){
  const shapes=[];
  for(let k=0;k<corners.length;k++){
    const c=corners[k],hard=clamp((c.turn-22)/65)*clamp((88-c.r)/65+.40);
    if(hard<.17)continue;
    for(let j=0;j<(hard>.54?9:5);j++){
      const b=hard*(.30+hash(k,j,74)*.50), start=c.entry-mix(20,71,hard)-hash(k,j,75)*24,
        stop=c.entry+5+hash(k,j,76)*34,
        lane=-c.sign*mix(2.3,3.5,hash(k,j,78))+(hash(j,k,79)-.5)*2.5;
      shapes.push({start,stop,lane,end:lane+c.sign*mix(.7,3.75,hash(k,j,80)),wid:.13+hash(k,j,81)*.15,weight:b,phase:hash(k,j,82)*6});
    }
    for(let j=0;j<4;j++){
      const lag=hash(k,j,83)*9;
      shapes.push({start:c.last-10-lag,stop:c.last+29+hash(k,j,84)*26,lane:c.sign*(.8+hash(k,j,85)*1.5),
        end:-c.sign*(1.7+hash(k,j,86)*1.55),wid:.14+hash(k,j,87)*.19,weight:.15+hard*.22,phase:hash(k,j,88)*6});
    }
  }
  return shapes;
}
// Scenic-only livery for the road. No paint creates a usable pit lane. The
// right-side taper marks the existing service-frontage, not new race geometry.
function pitPaint(s,lat,hw,L){
  if(s<8||s>279)return 0;
  const edge=hw-Math.abs(lat);
  if(lat<0||edge<.26||edge>1.55)return 0;
  const inRamp=1-smooth(0,53,s-8),outRamp=smooth(0,68,s-211);
  const center=.60+.86*Math.max(inRamp,outRamp);
  let mode=0;
  if(Math.abs(edge-center)<.068)mode=(s>61&&s<210)||frac(s/6.5)<.56?1:0;
  if(s>=56&&s<=218&&edge>.28&&edge<.48)mode=.40;
  // Twin small chevrons only across short visual tapers, subordinate to grid.
  if(((s>=19&&s<46)||(s>=225&&s<265))&&edge>center-.63&&edge<center-.12){
    const stagger=frac((s-(center-edge)*4.2)/5.8);
    if(stagger>.69&&stagger<.79)mode=Math.max(mode,.82);
  }
  return mode;
}

// An editorial atlas sampled from the actual centerline/bends. RGB A =
// irregular resurfacing & base value / rubber / gravel & longitudinal joints /
// restrained pit stencil. Columns follow the exact lap and wrap once.
export function bakeAG05AsphaltPixels(track,plan=curbPlan(track)){
  const W=AS_ATLAS_W,H=AS_ATLAS_H,out=new Uint8Array(W*H*4);
  const corners=cornersAt(track,plan), strokes=tireStreaks(track,corners);
  const patches=Array.from({length:29},(_,i)=>({
    s: track.length*(i+.26+.58*hash(i,0,18))/29,
    span:14+61*hash(i,0,19), c:(hash(i,7,20)-.5)*9,
    w:.65+2.55*hash(i,0,21), tone:(hash(i,1,22)-.52)*.31,
  }));
  for(let x=0;x<W;x++){
    const s=(x+.5)*track.length/W, p=poseAt(track,s), theta=s/track.length*TAU;
    const bend=corners.find(c=>deltaS(track,c.entry-78,s)>=0&&deltaS(track,s,c.last+79)>=0);
    const localBends=strokes.filter(q=>deltaS(track,q.start,s)>=0&&deltaS(track,s,q.stop)>=0).map(q=>{
      const u=clamp(deltaS(track,q.start,s)/Math.max(1,q.stop-q.start));
      return {weight:q.weight*(smooth(0,.28,u)*(1-smooth(.60,1,u)))*(.73+.27*Math.sin(s*.83+q.phase)),
        line:mix(q.lane,q.end,ease(u))+.13*Math.sin(u*8+q.phase), wid:q.wid};
    });
    const livePatch=patches.filter(q=>Math.abs(deltaS(track,q.s,s))<q.span*.67);
    let racingCenter=.37*Math.sin(theta*4+.90)+.53*Math.sin(theta*2-.28), racingWidth=1.38, racingWeight=.25;
    if(bend){
      const sq=deltaS(track,bend.entry,s), length=Math.max(1,bend.last-bend.entry);
      racingCenter=bend.sign*(-2.42+4.86*smooth(-78,24,sq)-4.92*smooth(length-24,length+79,sq));
      racingWidth=mix(1.18,.72,clamp(bend.turn/140));
      racingWeight=mix(.32,.62,clamp(bend.turn/150));
    }
    for(let y=0;y<H;y++){
      const lat=mix(-ROAD_NORM,ROAD_NORM,(y+.5)/H), t=theta*60, side=lat/(p.halfWidth||1);
      const edge=p.halfWidth-Math.abs(lat),u=(Math.cos(theta)+1)*17,v=(Math.sin(theta)+1)*17;
      const wavy=noise(u+lat*.23,v,3);
      let base=.50+.084*Math.sin(theta*8+.75)+.048*Math.sin(theta*17+.18)+.20*(wavy-.52)
        +.12*(noise(u*2.75+lat*.50,v*2.75,5)-.5);
      for(const q of livePatch){
        const d=deltaS(track,q.s,s),jog=.21*noise(d*.07,lat*.19,28);
        // Feathered saw-cut edge in the wet mix, asymmetric and discontinuous.
        const su=1-smooth(.43,.56,Math.abs(d)/q.span+jog*.38);
        const lu=1-smooth(.40,.67,Math.abs(lat-q.c-jog)/q.w);
        base+=q.tone*su*lu;
      }
      const narrow=.094+.045*noise(t*.2,2,11);
      const seamAt=.90*Math.sin(theta*3-.20)+.12*Math.sin(theta*23);
      const coldJoin=gauss((lat-seamAt)/narrow)*(.25+.55*smooth(.23,.75,noise(u*.78,v*.78,6)));
      const transverse=gauss(42*Math.sin(theta*21+.19*Math.sin(theta*6)));
      const shoulder=(1-smooth(.03,.56,edge))*(.30+.59*noise(u*4.8,v*4.8+side,3));
      const jitter=(noise(t*2+.33,lat*2.4,29)-.5)*.19;
      let rubber=racingWeight*(.74+.41*noise(u*3.18,v*2.9,28))*gauss((lat-racingCenter-jitter)/racingWidth);
      // Two tire patches with an intentionally imperfect spacing and much
      // narrower, more intermittent lock-ups near the genuine braking ends.
      rubber+=.08*gauss((lat-racingCenter+.74)/.27)+.08*gauss((lat-racingCenter-.74)/.27);
      for(const q of localBends)rubber+=q.weight*gauss((lat-q.line)/q.wid);
      const grain=(noise(t*3.97,lat*5.3,25)-.5)*.09;
      const groove=.27*coldJoin+.08*transverse+.41*shoulder;
      const j=(y*W+x)*4;
      out[j]=byte(base+grain);out[j+1]=byte(rubber);
      out[j+2]=byte(groove);
      const paint=pitPaint(s,lat,p.halfWidth,track.length);
      out[j+3]=paint>.7?255:paint>.01?102:0;
    }
  }
  return {pixels:out,corners,streaks:strokes.length,patches:patches.length};
}

function texture(renderer,pixels,w,h,repeatT,quality){
  const d=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.UnsignedByteType);
  d.wrapS=T.RepeatWrapping;d.wrapT=repeatT?T.RepeatWrapping:T.ClampToEdgeWrapping;
  d.magFilter=T.LinearFilter;d.minFilter=T.LinearMipmapLinearFilter;
  d.anisotropy=Math.min(quality==='high'?8:4,renderer.capabilities.getMaxAnisotropy());
  d.generateMipmaps=true;d.needsUpdate=true;
  return d;
}
// Position/index/normal stay byte-identical. With circular coordinates, the
// final and first lane strips interpolate through angle zero, not across the
// whole atlas. textureGrad uses the analytic circular derivative at the seam.
function courseAttribute(mesh,track,kind,plan){
  const g=mesh.geometry,p=g.attributes.position,n=track.count,b=new Float32Array(p.count*4);
  const limits=kind==='wall'?n*12:kind==='marks'?n*4:p.count;
  const w=kind==='marks' ? (() => {
    const rows=[];
    for(const run of plan.runs)for(let q=0;q<run.length-1;q++){
      const i=(run.from+q)%n,j=(i+1)%n,pi=roadProfile(track,plan,i),pj=roadProfile(track,plan,j);
      const right=run.side==='right',
        a=right?pi.curbR:pi.lineL,b=right?pi.lineR:pi.curbL,
        c=right?pj.curbR:pj.lineL,d=right?pj.lineR:pj.curbL,
        ai=[i,a,right?0:1],bi=[i,b,right?1:0],aj=[j,c,right?0:1],bj=[j,d,right?1:0];
      if(a===b)rows.push(ai,bj,aj);else if(c===d)rows.push(ai,bi,aj);else rows.push(ai,bi,aj,bj);
    }
    return rows;
  })() : null;
  for(let k=0;k<p.count;k++){
    const curb=w?.[k-limits],canonical=k<limits||Boolean(curb);
    const i=curb?.[0]??(Math.floor(k/2)%n);
    const t=track.cum[i]/track.length*TAU;
    const lat=canonical ? (p.getX(k)-track.xs[i])*-track.ty[i]+(p.getZ(k)-track.ys[i])*track.tx[i] : 0;
    const scalar=kind==='asphalt'?lat:kind==='marks'?curb?.[2]??-1:kind==='grass'?Math.abs(lat)-track.hw[i]:canonical?1:0;
    b.set([Math.cos(t),Math.sin(t),scalar,kind==='grass'?Math.sign(lat)||1:(kind==='marks'&&curb?1:0)],k*4);
  }
  g.setAttribute('agSurfaceMetric',new T.BufferAttribute(b,4));
}

const SHARED_VERT=`
  attribute vec4 agSurfaceMetric;
  varying vec4 vAgSurface;
  varying vec3 vAgWorld;
`;
const SHARED_FRAG=`
  varying vec4 vAgSurface;
  varying vec3 vAgWorld;
  uniform sampler2D agDetail;
  uniform sampler2D agCourse;
  uniform float agCourseLength;
  const float agInvTau=0.15915494309;
  float agLap(){ return atan(vAgSurface.y,vAgSurface.x)*agInvTau; }
  float agSeamGrad(vec2 d){return dot(d,vec2(-vAgSurface.y,vAgSurface.x))*agInvTau; }
`;
function program(m,key,detail,atlas,L,frag,{elevate='',rough=''}={}){
  m.customProgramCacheKey=()=>`ag05-surface-v3-${key}`;
  m.onBeforeCompile=shader=>{
    shader.uniforms.agDetail={value:detail};
    shader.uniforms.agCourse={value:atlas};
    shader.uniforms.agCourseLength={value:L};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+SHARED_VERT)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vAgWorld=position;
        vAgSurface=agSurfaceMetric;
        ${elevate}`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+SHARED_FRAG)
      .replace('#include <color_fragment>','#include <color_fragment>\n'+frag);
    if(rough)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+rough);
  };
}
const ASPHALT=`
  vec2 agP=vAgWorld.xz;
  vec2 agUV=vec2(agLap(),clamp(vAgSurface.z/16.0+0.5,0.0,1.0));
  vec4 agLane=textureGrad(agCourse,agUV,
       vec2(agSeamGrad(dFdx(vAgSurface.xy)),dFdx(agUV.y)),
       vec2(agSeamGrad(dFdy(vAgSurface.xy)),dFdy(agUV.y)));
  vec4 agFine=texture2D(agDetail,agP/2.8);
  vec4 agMeso=texture2D(agDetail,vec2(0.79*agP.x+0.61*agP.y,-0.61*agP.x+0.79*agP.y)/11.9);
  float agSmooth=clamp(1.0-0.36*agLane.g-0.29*agLane.b+0.31*(agLane.r-0.5)
               +0.33*(agFine.r-0.5)+0.31*(agMeso.b-0.5),0.50,1.18);
  diffuseColor.rgb*=agSmooth;
  // The 8 native grid boxes and stock edge/finish marks remain separate.
  // Mip-reduced cyan boundary and thin worn paint never replace finished laps.
  float agWhite=smoothstep(0.52,0.90,agLane.a)*(0.66+0.44*agFine.b);
  float agTeal=smoothstep(0.07,0.32,agLane.a)*(1.0-smoothstep(0.47,0.66,agLane.a));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.045,0.29,0.32),0.51*agTeal);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.52,0.63,0.64),0.77*agWhite);
`;
const GRASS=`
  float agS=agLap()*agCourseLength;
  float agEdge=max(0.0,vAgSurface.z);
  vec2 agP=vAgWorld.xz;
  vec4 agBlade=texture2D(agDetail,agP/4.2);
  vec4 agBig=texture2D(agDetail,agP/41.0+vec2(0.25,0.627));
  float agStripe=0.5+0.5*sin(agS*0.36+agEdge*0.35+1.8*agBig.r);
  float agStripeFade=clamp(1.0-fwidth(agS)*0.40,0.0,1.0);
  float agGreenness=0.91+0.66*(agBig.r-0.5)+0.36*(agBlade.g-0.5)+0.12*agStripe*agStripeFade;
  float agDry=smoothstep(0.43,0.64,agBig.r)*(0.29+0.32*agBlade.b);
  float agDust=(1.0-smoothstep(0.06,0.88+0.32*agBig.r,agEdge))*(0.53+0.39*agBlade.r);
  diffuseColor.rgb*=agGreenness;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.260,0.231,0.076),agDry);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.202,0.151,0.083),agDust);
  diffuseColor.rgb*=1.0-0.28*smoothstep(8.96,10.0,agEdge);
`;
const WALL=`
  vec2 agP=vAgWorld.xz;
  vec4 agMineral=texture2D(agDetail,vec2(agP.x+0.62*agP.y,1.94*vAgWorld.y)/2.2);
  vec4 agWeather=texture2D(agDetail,agP/15.0+vec2(0.1,0.61));
  float agS=agLap()*agCourseLength;
  float agC=vAgSurface.z;
  float agPanel=agS/4.1+0.046*agWeather.b;
  float agDistance=abs(fract(agPanel+0.5)-0.5);
  float agJoint=1.0-smoothstep(0.010,0.021+fwidth(agPanel)*0.38,agDistance);
  agJoint*=1.0-smoothstep(0.062,0.25,fwidth(agPanel));
  float agStain=(1.0-smoothstep(0.02,0.40,vAgWorld.y))*(0.44+0.56*agWeather.b);
  float agRub=(1.0-smoothstep(0.035,0.17,abs(vAgWorld.y-0.31-0.042*agWeather.r)))*smoothstep(0.51,0.64,agWeather.r);
  float agLip=smoothstep(0.84,1.0,vAgWorld.y);
  float agPale=0.83+0.41*(agMineral.b-0.5)+0.31*(agWeather.r-0.5);
  diffuseColor.rgb*=mix(1.0,agPale-0.22*agJoint-0.35*agStain-0.21*agRub+0.11*agLip,agC);
  // Small paint service panels, not an advertising wall.
  float agColorPatch=smoothstep(0.60,0.72,agWeather.g)*smoothstep(0.50,0.64,vAgWorld.y)*(1.0-smoothstep(0.73,0.83,vAgWorld.y));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.092,0.20,0.235),agColorPatch*0.44*agC);
`;
const MARKS=`
  vec2 agP=vAgWorld.xz;
  vec4 agPaint=texture2D(agDetail,agP/2.3);
  float agC=vAgSurface.w;
  float agRelief=agC*(0.91+0.11*clamp(vAgSurface.z,0.0,1.0));
  float agJoints=agC*(1.0-smoothstep(0.018,0.037+fwidth(agLap())*agCourseLength,
       abs(fract(agLap()*agCourseLength/2.0021+0.5)-0.5)));
  float agChips=smoothstep(0.55,0.67,agPaint.b);
  diffuseColor.rgb*=0.94+0.16*(agPaint.b-0.5)-0.15*agChips+0.07*agRelief-0.14*agJoints;
`;

function roadsideTufts(scene,track,mirrorLayer=-1){
  // Four thin triangles per clump, placed only in a 0.8m strip next to
  // concrete; deterministic ~4m spacing in select zones, not a grass carpet.
  const base=new T.BufferGeometry();
  base.setAttribute('position',new T.Float32BufferAttribute([
    -.15,0,0, -.015,.24,-.013, .018,0,0, -.015,0,0, .11,.31,.024, .08,0,0,
    0,0,-.128, .03,.23,-.015, 0,0,.034, 0,0,.013, -.025,.18,.127, 0,0,.14,
  ],3));
  base.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({side:T.DoubleSide});
  const dummy=new T.Object3D(), c=new T.Color(), bundles=[];
  let count=0;
  for(let sector=0;sector<16;sector++){
    const r=[];
    const ds=track.length/16,i0=sector*ds;
    for(const side of [-1,1])for(let j=0;j<23;j++){
      const s=i0+ds*((j+.17+.66*hash(sector*2+side,j,63))/23);
      if(hash(sector+side,j,61)<.57||s<35||(s>60&&s<246&&side===1))continue;
      const p=poseAt(track,s),width=track.grass,off=p.halfWidth+width-(.28+.65*hash(sector,j,62));
      const q=offsetPointAt(track,s,side*off);
      r.push({x:q.x,z:q.y,s,fade:hash(sector,j,64),side});
    }
    if(!r.length)continue;
    const m=new T.InstancedMesh(base,mat,r.length);
    m.name='ag05-wall-grass-clumps-'+sector;
    for(let i=0;i<r.length;i++){
      const q=r[i],k=.60+q.fade*.65;
      dummy.position.set(q.x,.008,q.z);dummy.rotation.set(0,q.fade*TAU,0);
      dummy.scale.set(k,.68+q.fade*.65,k);dummy.updateMatrix();
      m.setMatrixAt(i,dummy.matrix);
      c.set(q.fade<.28?0x929651:q.fade<.66?0x748c43:0x56703c);
      m.setColorAt(i,c);
    }
    m.computeBoundingSphere();
    if(mirrorLayer>=0)m.layers.enable(mirrorLayer);
    scene.add(m);bundles.push(m);count+=r.length;
  }
  return {count,bundles,dispose(){for(const m of bundles){m.removeFromParent();m.dispose();}base.dispose();mat.dispose();}};
}

/**
 * Connect after the AG04 scenic install, before mirror creates wall views.
 * Forward the wall's agSurfaceMetric attr to any separately sliced wall
 * geometry sharing its positions (for stock race path, see rearWallSectors).
 */
export function installAG05Surface({renderer,scene,track,meshes,quality='standard'}){
  if(!meshes?.asphalt||!meshes?.grass||!meshes?.wall||!meshes?.markings)throw new Error('AG05 requires canonical surface meshes');
  if(Math.max(...track.hw)>ROAD_NORM)throw new Error('AG05 surface atlas is Harbor-sized');
  const plan=curbPlan(track), baked=bakeAG05AsphaltPixels(track,plan);
  const detail=texture(renderer,bakeAG05DetailPixels(),DETAIL,DETAIL,true,quality);
  const atlas=texture(renderer,baked.pixels,AS_ATLAS_W,AS_ATLAS_H,false,quality);
  detail.name='AG05 aggregate / blades / concrete / roughness';
  atlas.name='AG05 Harbor repairs / rubber / seams / pit stencil';
  const prior=new Map(), newMaterials=[], suppressed=[];
  const assign=(mesh,which,color,roughness,code,opts={},flags={})=>{
    prior.set(mesh,mesh.material);
    courseAttribute(mesh,track,which,plan);
    const mat=new T.MeshStandardMaterial({color,roughness,metalness:0,side:T.FrontSide,...flags});
    program(mat,which,detail,atlas,track.length,code,opts);
    mesh.material=mat;newMaterials.push(mat);
  };
  assign(meshes.asphalt,'asphalt',0x61646a,.91,ASPHALT,
    {rough:'roughnessFactor=clamp(roughnessFactor+0.20*(agFine.a-0.5)-0.06*agLane.g,0.78,0.99);'},
    {polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2,envMapIntensity:.20});
  assign(meshes.grass,'grass',0x7c9550,1,GRASS,{}, {polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2,envMapIntensity:.05});
  assign(meshes.wall,'wall',0xb5b7b3,.93,WALL,{}, {envMapIntensity:.11});
  assign(meshes.markings,'marks',0xffffff,.85,MARKS,
    {elevate:'transformed.y+=0.024*max(0.0,vAgSurface.z)*vAgSurface.w;'}, {vertexColors:true,envMapIntensity:.14});
  const paint=scene.getObjectByName('ag04-official-grid-painted-boxes');
  if(paint){
    prior.set(paint,paint.material);
    const mat=paint.material.clone();
    // The canonical visual slot boxes and the worn white material share no
    // simulation mapping. Only existing geometry is drawn, never duplicated.
    courseAttribute(paint,track,'grid',plan);
    program(mat,'grid',detail,atlas,track.length,MARKS);
    paint.material=mat;newMaterials.push(mat);
  }
  for(const name of ['ag03-asphalt-rubber','ag04-course-aligned-skid-ghosts']){
    const object=scene.getObjectByName(name);
    if(object?.visible){object.visible=false;suppressed.push(object);}
  }
  const weeds=roadsideTufts(scene,track);
  const meta=Object.freeze({
    author:'AG05 exact Harbor geometry, shader materials only',
    textures:2,textureBytesWithMips:Math.round((AS_ATLAS_W*AS_ATLAS_H+DETAIL*DETAIL)*4*4/3),
    anisotropy:detail.anisotropy,textureSize:`${AS_ATLAS_W}x${AS_ATLAS_H}+${DETAIL}x${DETAIL}`,
    corners:baked.corners.map(({id,entry,last,r})=>({id,entry:+entry.toFixed(1),exit:+last.toFixed(1),radius:+r.toFixed(1)})),
    patchSites:baked.patches,brakeAndExitStreaks:baked.streaks,shortGrassClumps:weeds.count,plantBatches:weeds.bundles.length,
    shaderOnlyCurbLift:.024,unchangedCoreMeshVertices:true,gridMeshPreserved:Boolean(paint),disabledSkidLayers:suppressed.map(o=>o.name),
  });
  return {stats:()=>meta, dispose(){
    for(const [m,material] of prior){m.geometry.deleteAttribute('agSurfaceMetric');m.material=material;}
    for(const o of suppressed)o.visible=true;
    for(const m of newMaterials)m.dispose();
    detail.dispose();atlas.dispose();weeds.dispose();
  }};
}
