// Academy-only Three.js paint and removable training equipment. This module is
// imported by the academy entry only. It observes an existing session; it cannot
// steer, apply impulses, decide completion, or mutate the track, car or surface.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {forwardSpeed} from '../../sim/car.js';
import {offsetPointAt} from './track-geometry.js';
import {roadPlan,advisoryStoppingDistance} from './academy-road-plan.js';
import {createRoadInk} from './academy-road-ink.js';

const PAINT=.037; // metres over flat asphalt and existing tyre marks
const sharedQuadUV=[[0,0],[1,0],[1,1],[0,1]];
function makeBuffer(){return {p:[],uv:[],co:[],arc:[],idx:[]};}
function quad(out,points,{uv=null,color=null,arc=null}={}){
  const k=out.p.length/3;
  for(let i=0;i<4;i++){
    out.p.push(...points[i]);if(uv)out.uv.push(...uv[i]);
    if(color)out.co.push(color.r,color.g,color.b);
    if(arc!==null)out.arc.push(arc);
  }
  out.idx.push(k,k+1,k+2,k+2,k+3,k);
}
function mesh(group,name,out,material,order=0){
  if(!out.idx.length)return;
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(out.p,3));geo.setIndex(out.idx);
  if(out.uv.length)geo.setAttribute('uv',new THREE.Float32BufferAttribute(out.uv,2));
  if(out.co.length)geo.setAttribute('color',new THREE.Float32BufferAttribute(out.co,3));
  if(out.arc.length)geo.setAttribute('arclength',new THREE.Float32BufferAttribute(out.arc,1));
  geo.computeBoundingSphere();const m=new THREE.Mesh(geo,material);m.renderOrder=order;m.name=name;group.add(m);return m;
}
function atlasUV(slice){
  const [u0,v0,u1,v1]=slice;return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
}
function world(track,s,r,h=0){const p=offsetPointAt(track,s,r);return [p.x,h,p.y];}
function roadQuad(out,track,s0,s1,l0,r0,l1,r1,h,attrs){
  quad(out,[world(track,s0,l0,h),world(track,s0,r0,h),world(track,s1,r1,h),world(track,s1,l1,h)],attrs);
}
function upright(out,track,s,r,width,bottom,height,attrs,across=true){
  const w=width/2;
  if(across)quad(out,[world(track,s,r-w,bottom),world(track,s,r+w,bottom),world(track,s,r+w,bottom+height),world(track,s,r-w,bottom+height)],attrs);
  else { // long fascia parallel to the road, reading from the carriageway
    const sign=r<0?-1:1;
    quad(out,[world(track,s+sign*w,r,bottom),world(track,s-sign*w,r,bottom),world(track,s-sign*w,r,bottom+height),world(track,s+sign*w,r,bottom+height)],attrs);
  }
}
function coneGeometry(){
  // One geometry and one material for ALL pylons, including rubber foot, shadow,
  // orange nose and two reflective bands. Rings face outwards and use baked facet tones.
  const g=makeBuffer(),N=10,profiles=[
    [0,.29,.052,.29,'#343e43'],[.052,.29,.075,.218,'#424943'],[.075,.218,.25,.167,'#ff721e'],
    [.25,.167,.335,.143,'#e6e9da'],[.335,.143,.455,.108,'#f6791b'],
    [.455,.108,.52,.089,'#f8f5ea'],[.52,.089,.738,.027,'#ff7b1a'],[.738,.027,.747,.001,'#b75620']
  ];
  for(const [base,r0,top,r1,ink] of profiles)for(let i=0;i<N;i++){
    const a=i*Math.PI*2/N,b=(i+1)*Math.PI*2/N;
    const tone=new THREE.Color(ink).multiplyScalar(.71+.26*(.5+.5*Math.cos(a+.5)));
    const point=(ang,r,y)=>[Math.cos(ang)*r,y,Math.sin(ang)*r];
    quad(g,[point(b,r0,base),point(a,r0,base),point(a,r1,top),point(b,r1,top)],{color:tone});
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(g.p,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(g.co,3));geometry.setIndex(g.idx);return geometry;
}
function arrowMaterial(track){
  const uniforms={carS:{value:0},lengthM:{value:track.length},brakeStart:{value:0},brakeEnd:{value:0},stopDistance:{value:0},brakeOn:{value:0}};
  return new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,uniforms,
    vertexShader:`attribute float arclength;varying float atS;varying vec2 tex;
    void main(){tex=uv;atS=arclength;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 tex;varying float atS;
    uniform float carS,lengthM,brakeStart,brakeEnd,stopDistance,brakeOn;
    void main(){
      float d=mod(atS-carS+lengthM*1.5,lengthM)-lengthM*.5;
      float fade=smoothstep(2.,6.,d)*(1.-smoothstep(95.,134.,d));
      if(fade<.002)discard;
      vec2 p=tex*2.-1.;float x=abs(p.x);
      // Chevrons with a luminous centre and feathered ink edge, all in one draw.
      float line=abs(p.y-(.49-x*.91));float tip=1.-smoothstep(.79,.95,x);
      float aa=max(fwidth(line),.016);
      float core=(1.-smoothstep(.20,.23+aa,line))*tip;
      float glow=(1.-smoothstep(.21,.58,line))*tip;
      float alpha=fade*(.91*core+.09*glow);
      if(alpha<.01)discard;
      float warning=brakeOn*smoothstep(brakeStart-max(18.,stopDistance),brakeStart+1.0,atS)*(1.-step(brakeEnd,atS));
      vec3 c=mix(vec3(.012,.85,.79),vec3(1.,.50,.055),smoothstep(0.,.67,warning));
      c=mix(c,vec3(1.,.052,.043),smoothstep(.58,1.,warning));
      gl_FragColor=vec4(mix(c,vec3(1.),.20*core),alpha);
      #include <colorspace_fragment>
    }`
  });
}
function installRoad({scene,renderer,track},lesson,drive,academy){
  if(lesson===8)return {update(){},dispose(){},stats:()=>({lesson:8,draws:0,triangles:0,extraPasses:0,atlas:0})};
  const group=new THREE.Group();group.name='Driving Academy • training-only world guides';
  scene.add(group);
  const ink=createRoadInk(renderer);
  const basic=p=>new THREE.MeshBasicMaterial({toneMapped:false,...p});
  const materials={
    arrows:arrowMaterial(track),ink:basic({map:ink.map,side:THREE.DoubleSide,alphaTest:.19,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),
    cones:basic({vertexColors:true}),trim:basic({vertexColors:true,side:THREE.DoubleSide}),
    zones:basic({vertexColors:true,transparent:true,opacity:.32,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  };
  let installedTarget=undefined,installedMarks=undefined,disposed=false,report=null;
  const paint=(value)=>new THREE.Color(value);
  function clearMeshes(){
    for(const o of [...group.children]){group.remove(o);if(o.isInstancedMesh)o.dispose();o.geometry.dispose();}
  }
  function rebuild(target,marks){
    clearMeshes();
    const plan=roadPlan(track,lesson,target,marks),{arrows,boards,banners,cones,patches}=plan;
    const a=makeBuffer(),labels=makeBuffer(),trim=makeBuffer(),zones=makeBuffer();
    for(const {s,l} of arrows)roadQuad(a,track,s-1.45,s+1.45,l-1.07,l+1.07,l-1.07,l+1.07,PAINT+.012,{uv:sharedQuadUV,arc:s});
    mesh(group,'Academy • road guidance arrows',a,materials.arrows,4);
    const uf=materials.arrows.uniforms;
    uf.brakeOn.value=plan.brakeFrom==null?0:1;uf.brakeStart.value=plan.brakeFrom??0;uf.brakeEnd.value=plan.brakeTo??0;
    for(const patch of patches){
      const {start,end,kind}=patch;
      const zoneColor=paint(kind==='stop'?'#fc4246':kind==='brake'?'#ee8f3b':'#19dbcd');
      const edgeColor=paint(kind==='stop'?'#ff9b83':kind==='brake'?'#ffd090':'#82ece5');
      const widths=(s)=>{
        const w=poseAt(track,s).halfWidth;
        // Use the full asphalt width for actual qualifying regions; a narrow tint on corners only
        // suggests a racing line and is NOT itself a lateral completion threshold.
        return [-w,w];
      };
      const n=Math.max(1,Math.ceil((end-start)/3.4));
      for(let i=0;i<n;i++){
        const from=start+(end-start)*i/n,to=start+(end-start)*(i+1)/n;
        const w0=widths(from),w1=widths(to);
        const zLeft=kind==='stop'?w0[0]:kind==='brake'?w0[0]:w0[1]-.55;
        const zRight=kind==='stop'?w0[1]:kind==='brake'?w0[0]+.55:w0[1];
        const nextLeft=kind==='stop'?w1[0]:kind==='brake'?w1[0]:w1[1]-.55;
        const nextRight=kind==='stop'?w1[1]:kind==='brake'?w1[0]+.55:w1[1];
        roadQuad(zones,track,from,to,zLeft,zRight,nextLeft,nextRight,PAINT,{color:zoneColor});
        if(kind==='stop')for(const side of [-1,1]){
          const l0=side===-1?w0[0]:w0[1]-.09,l1=side===-1?w1[0]:w1[1]-.09;
          roadQuad(trim,track,from,to,l0,l0+.09,l1,l1+.09,PAINT+.006,{color:edgeColor});
        }
      }
      // Both boundaries sit at the same canonical arc values used in the lesson.
      for(const s of [start,end]){
        const hw=poseAt(track,s).halfWidth;
        roadQuad(trim,track,s-.10,s+.10,-hw,hw,-hw,hw,PAINT+.008,{color:edgeColor});
      }
      const name={stop:'road-stop',apex:'road-apex',exit:'road-exit'}[kind];
      if(name){
        const span=Math.min(4.2,(end-start)/3),at=start+Math.min(10,(end-start)/3);
        const half=Math.min(5,poseAt(track,at).halfWidth*.7);
        roadQuad(labels,track,at-span/2,at+span/2,-half,half,-half,half,PAINT+.013,{uv:atlasUV(ink.slices[name])});
        if(kind==='stop'&&end-start>38){
          roadQuad(labels,track,end-8,end-8+span,-half,half,-half,half,PAINT+.013,{uv:atlasUV(ink.slices[name])});
        }
      }
    }
    for(const {s,side,ink:id} of boards){
      const half=poseAt(track,s).halfWidth,r=side*(half+.97);
      const w=id==='apex'||id==='exit'?1.14:1.35,h=w*1.65;
      upright(trim,track,s+.015,r,.14,0,.84,{color:paint('#657377')});
      upright(labels,track,s,r,w,.68,h,{uv:atlasUV(ink.slices[id])});
    }
    for(const {s,side} of banners){
      const r=side*(poseAt(track,s).halfWidth+.61);
      upright(labels,track,s,r,8,.42,1.28,{uv:atlasUV(ink.slices.banner)},false);
      for(const d of [-2.9,2.9])upright(trim,track,s+d,r,.13,0,.51,{color:paint('#5c6b71')},false);
    }
    mesh(group,'Academy • signs and tarmac lettering',labels,materials.ink,5);
    mesh(group,'Academy • gate lines and sign posts',trim,materials.trim,3);
    mesh(group,'Academy • marked driving zones',zones,materials.zones,2);
    if(cones.length){
      const m=new THREE.InstancedMesh(coneGeometry(),materials.cones,cones.length),matrix=new THREE.Matrix4();
      cones.forEach(({s,side,l},i)=>{
        const [x,y,z]=world(track,s,l??side*(poseAt(track,s).halfWidth+.34));
        matrix.makeTranslation(x,y+.015,z);m.setMatrixAt(i,matrix);
      });
      m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();m.name='Academy • reflective verge pylons';group.add(m);
    }
    report={lesson,arrows:arrows.length,cones:cones.length,boards:boards.length,banners:banners.length,
      zones:patches.map(({kind,start,end})=>({kind,start,end})),draws:group.children.length,triangles:group.children.reduce((n,m)=>n+m.geometry.index.count/3*(m.isInstancedMesh?m.count:1),0),atlas:1,extraPasses:0};
    installedTarget=target;installedMarks=marks;
  }
  function update(){
    if(disposed)return;
    const snap=academy.snapshot(),target=lesson===1&&snap?.target?snap.target:installedTarget??null;
    const marks=snap?.staged?snap.marks:undefined;
    if(installedTarget===undefined||marks!==installedMarks||target?.start!==installedTarget?.start||target?.end!==installedTarget?.end)rebuild(target,marks);
    const car=drive.session.car,u=materials.arrows.uniforms;
    u.carS.value=drive.session.s;
    u.stopDistance.value=advisoryStoppingDistance(forwardSpeed(car),drive.session.params.brakeDecel);
  }
  update();
  return {update,stats:()=>report,dispose(){if(disposed)return;disposed=true;clearMeshes();scene.remove(group);
    for(const m of Object.values(materials))m.dispose();ink.map.dispose();}};
}
export function createAcademyRoadArt(pack,{lesson,drive,academy}){
  let mounted=null;
  return {artPack:{...pack,landscape(context){
    const result=pack.landscape(context);mounted?.dispose();mounted=installRoad(context,lesson,drive,academy);return result;
  }},update:()=>mounted?.update(),stats:()=>mounted?.stats()??null,dispose(){mounted?.dispose();mounted=null;}};
}
