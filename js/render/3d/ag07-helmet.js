import {pearl} from './ag07-set-ink.js';
// A new full-face AG07 shell, modelled in metres. Y up, face +Z; origin is the
// underside of the neck seal. The near and race rigs use identical profile stations.
import * as T from '../../../vendor/three/three.module.js';
import {HELMET_FINISH,makeHelmetCanvas,safeHelmetInk} from './ag07-helmet-ink.js';

const TAU=2*Math.PI,H=.309,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,p)=>a+(b-a)*p;
const profile=[
 // y, half breadth, front radius, rear radius, small fore-aft sweep
 [.014,.089,.126,.110,-.005],[.026,.111,.145,.133,-.006],
 [.058,.122,.164,.145,-.005],[.088,.128,.171,.155,-.004],
 [.113,.132,.164,.161,-.004],[.143,.134,.148,.165,-.003],
 [.163,.134,.144,.166,-.003],[.198,.134,.149,.163,-.003],
 [.224,.131,.150,.159,-.004],[.243,.126,.143,.152,-.005],
 [.261,.117,.132,.142,-.006],[.279,.101,.116,.125,-.008],
 [.293,.077,.086,.101,-.010],[.303,.046,.053,.063,-.012],
 [H,.001,.001,.001,-.014]
];
// The stations are only control points: a rounded curve runs through them, so the
// crown and nape carry one soft highlight instead of a facet at every station.
const curve=(()=>{
 const out=[],n=profile.length,STEPS=8;
 for(let k=0;k<n-1;k++){
   const [z,a,b,c]=[-1,0,1,2].map(i=>profile[clamp(k+i,0,n-1)]),near=Math.hypot(b[0]-a[0],b[3]-a[3]);
   const slope=(p,q)=>p.map((_,i)=>(q[i]-p[i])/Math.max(1e-6,Math.hypot(q[0]-p[0],q[3]-p[3]))*near),m=slope(z,b),e=slope(a,c);
   for(let j=0;j<STEPS;j++){const t=j/STEPS,u=t*t,w=u*t;
     out.push(a.map((v,i)=>(2*w-3*u+1)*v+(w-2*u+t)*m[i]+(3*u-2*w)*b[i]+(w-u)*e[i]));}
 }
 out.push(profile[n-1]);
 for(let i=1;i<out.length;i++)out[i][0]=Math.max(out[i][0],out[i-1][0]+1e-6);
 return out;
})();
function sample(y){
 const ys=clamp(y,curve[0][0],H);let k=1;while(k<curve.length-1&&curve[k][0]<ys)k++;
 const a=curve[k-1],b=curve[k],t=clamp((ys-a[0])/(b[0]-a[0]),0,1);return a.slice(1).map((v,i)=>mix(v,b[i+1],t));
}
function lowerContour(theta,y){
 const back=(1-Math.cos(theta))*.5,under=clamp((.124-y)/.112,0,1);
 return back*Math.pow(under,1.45)*.041;
}
function surface(theta,y,gap=0){
 const [w,f,r,offset]=sample(y),s=Math.sin(theta),c=Math.cos(theta);
 // Slightly squared plan section for a flat eye port and sculpted cheek plane.
 const p=.90,front=c>=0,x=(w+gap)*Math.sign(s)*Math.pow(Math.abs(s),p);
 const z=offset+((front?f:r)+gap)*Math.sign(c)*Math.pow(Math.abs(c),p);
 // The neck rolls up toward the rear. In profile the chin juts forward while the
 // occipital edge tucks under: a jawguard and neck cutout, not a spheroid.
 const rear=(1-c)*.5,under=clamp((.13-y)/.114,0,1),chin=Math.max(0,1-Math.abs(y-.070)/.067);
 return [x*(1-.045*rear*under),y+lowerContour(theta,y),z+.018*chin*Math.max(0,c)*Math.max(0,c)+.013*under*rear];
}
function eye(theta,top){
 const q=clamp(Math.abs(theta)/1.45,0,1),p=Math.pow(q,1.65);
 return top? .218-.020*p+.005*Math.cos(q*Math.PI*.5):.129+.045*p+.002*Math.cos(q*Math.PI);
}
function builder(){
 const pos=[],uv=[],colors=[],idx=[];
 const vert=(p,u,v,c)=>{pos.push(...p);uv.push(u,v);if(c)colors.push(c.r,c.g,c.b);return pos.length/3-1;};
 function patch(n,m,fn,rev=false){
   const start=pos.length/3;
   for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){const [p,u,v,c]=fn(i/n,j/m);vert(p,u,v,c);}
   for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=start+j*(n+1)+i,b=a+1,d=a+n+1,e=d+1;
     if(rev)idx.push(a,e,b,a,d,e);else idx.push(a,b,e,a,e,d);}
 }
 function make(weld=false){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  if(colors.length)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();if(weld)joinNormals(g);g.computeBoundingSphere();return g;
 }
 return {patch,make};
}
// The paint atlas needs a doubled column down the rear and a ring at the crown.
// They are one surface, so they must share one shading normal: no line on the head.
function joinNormals(g){
 const p=g.attributes.position,n=g.attributes.normal,at=new Map(),v=new T.Vector3();
 for(let i=0;i<p.count;i++){const key=[p.getX(i),p.getY(i),p.getZ(i)].map(x=>Math.round(x*2e3)).join();(at.get(key)??at.set(key,[]).get(key)).push(i);}
 for(const ids of at.values()){if(ids.length<2)continue;v.set(0,0,0);for(const i of ids)v.add(new T.Vector3().fromBufferAttribute(n,i));
   if(v.lengthSq()>1e-8){v.normalize();for(const i of ids)n.setXYZ(i,v.x,v.y,v.z);}}
}
const rgb=(hex)=>new T.Color(hex);
function makeGeometry(high){
 const shell=builder(),hardware=builder(),film=builder(),n=high?72:44;
 const stations=curve.filter((_,i)=>i===curve.length-1||i%(high?4:6)===0||i>curve.length-10&&i%2===0).map(x=>x[0]);
 const tx=(a,y,p)=>[p,.5+a/TAU,y/H];
 shell.patch(n,stations.length-1,(u,v)=>{const y=stations[Math.round(v*(stations.length-1))],a=(u-.5)*TAU;return tx(a,y,surface(a,y));});
 // Crown cap closes the narrow top bore; aero foil is deep at the sides and thin at center.
 shell.patch(n,1,(u,v)=>{const a=(u-.5)*TAU;return tx(a,H,[Math.sin(a)*.001*(1-v),H,-.014+Math.cos(a)*.001*(1-v)]);});
 // Duck-tail spoiler round the nape: it grows out of the shell and carries its paint.
 const TAIL=[[.0004,.034],[.0085,.024],[.0225,.0125],[.0262,.0075],[.0245,.0038],[.0100,.0010],[.0004,-.0020]];
 // Two halves: the paint atlas is split down the rear.
 for(const s of [-1,1])for(let k=0;k<TAIL.length-1;k++)shell.patch(high?22:15,1,(u,v)=>{
   const q=s<0?1-u:u,a=Math.PI+s*q*1.12,b=Math.pow(Math.max(0,1-q*q),1.15),y=.203-.012*q*q;
   const [d,dy]=TAIL[k].map((e,i)=>mix(e,TAIL[k+1][i],v)),P=surface(a,y+dy,.0002+d*b);
   return [P,s<0?.5+a/TAU:a/TAU-.5,(y+dy)/H];
 },true);
 // Bottom rubber gasket, separate leather neck opening and carbon reveal.
 const neck=[[.002,.091,.106,-.005],[.008,.101,.122,-.004],[.017,.110,.137,-.006],[.024,.111,.143,-.006]];
 for(let k=0;k<3;k++)hardware.patch(n,1,(u,v)=>{
   const a=(u-.5)*TAU,lev=neck[k].map((e,i)=>mix(e,neck[k+1][i],v));
   return [[Math.sin(a)*lev[1]*(1-.045*(1-Math.cos(a))*.5),lev[0]+lowerContour(a,lev[0]),lev[3]+Math.cos(a)*lev[2]+.013*(1-Math.cos(a))*.5],u,v,rgb(['#181d21','#252b30','#3a4043'][k])];
 });
 hardware.patch(n,1,(u,v)=>{const a=(u-.5)*TAU,w=mix(.094,.072,v),d=mix(.109,.084,v);
    return [[Math.sin(a)*w*(1-.045*(1-Math.cos(a))*.5),.002+v*.005+lowerContour(a,.002),-.006+Math.cos(a)*d+.013*(1-Math.cos(a))*.5],u,v,rgb('#14171b')];},true);
 // Visor sits proud of the face and wraps both temples, not a band round the head.
 const frameColor=rgb('#11171e'),frameEdge=rgb('#38434b'),shieldLimit=1.43;
 hardware.patch(high?36:14,high?4:2,(u,v)=>{const a=mix(-1.54,1.54,u),y=mix(eye(a,false)-.0065,eye(a,true)+.0065,v);
    return [surface(a,y,.0026),u,v,v===0||v===1?frameEdge:frameColor];});
 const levels=high?[0,.045,.12,.3,.43,.52,.59,.65,.69,.76,.88,.97,1]:[0,.11,.42,.62,.73,.91,1];
 const stops=[[0,'#364552'],[.12,'#70929c'],[.3,'#607980'],[.45,'#36445b'],[.55,'#364357'],[.63,'#7193a7'],[.69,'#adc3d4'],[.78,'#aab9c4'],[.90,'#d8e6ed'],[1,'#8b9aa8']];
 function reflection(v,a){const h=clamp(v+.09*Math.cos(a*2-.5)+.035*Math.cos(a*4.3),0,1);let k=1;while(k<stops.length-1&&h>stops[k][0])k++;
    const c=rgb(stops[k-1][1]).lerp(rgb(stops[k][1]),(h-stops[k-1][0])/(stops[k][0]-stops[k-1][0]));return c.multiplyScalar(.81+.17*Math.cos(a*1.6));}
 film.patch(high?42:14,levels.length-1,(u,v)=>{const a=mix(-shieldLimit,shieldLimit,u),h=levels[Math.round(v*(levels.length-1))],y=mix(eye(a,false),eye(a,true),h);
   return [surface(a,y,.0048+.004*Math.sin(h*Math.PI)*(.4+.6*Math.cos(a))),u,h,reflection(h,a)];});
 // Visor pivots have genuine concentric bezels, even though their metal shares one draw.
 function pivot(a,y){
   const p=surface(a,y,.003),X=new T.Vector3(Math.sin(a),0,Math.cos(a)),Z=new T.Vector3(Math.cos(a),0,-Math.sin(a)),up=new T.Vector3(0,1,0);
   const o=new T.Vector3(...p);const profile=[[.014,0,'#232c34'],[.013,.002,'#59656a'],[.011,.0035,'#87969a'],[.007,.004,'#2b3338'],[.005,.0045,'#556572'],[.001,.0045,'#252b30']];
   for(let k=0;k<profile.length-1;k++){hardware.patch(high?18:6,1,(u,v)=>{const t=u*TAU,rad=mix(profile[k][0],profile[k+1][0],v),dep=mix(profile[k][1],profile[k+1][1],v);
      const pt=o.clone().addScaledVector(Z,Math.cos(t)*rad).addScaledVector(up,Math.sin(t)*rad).addScaledVector(X,dep);return [pt.toArray(),u,v,rgb(profile[k][2])];});}
 }
 for(const sign of [-1,1])pivot(sign*1.49,.186);
 // Panels follow the actual surface, with subtle embossed upper lips and dark intakes.
 function surfacePanel(a, y, da, dy, color, opts={}){
   const {tilt=0,hood=false}=opts;
   hardware.patch(high?6:3,high?2:1,(u,v)=>{const ly=(v-.5)*dy,shape=1-.28*Math.pow(2*v-1,2),theta=a+(u-.5)*da*shape;
    const yy=y+ly+tilt*(u-.5);
    const lip=hood? .0034*(1-v)*(1-Math.pow(2*u-1,4)):0;
    return [surface(theta,yy,.0021+lip),u,v,rgb(hood&&v<.1?'#555f65':color)];});
 }
 // Steel post where the neck-protector tether clips on.
 function post(a,y){
   const X=new T.Vector3(Math.sin(a),0,Math.cos(a)),Z=new T.Vector3(Math.cos(a),0,-Math.sin(a)),o=new T.Vector3(...surface(a,y,.0004));
   const rows=[[.0088,0,'#171d21'],[.0080,.0030,'#4b575e'],[.0046,.0038,'#7f8c93'],[.0042,.0082,'#a2adb2'],[.0003,.0090,'#59656b']];
   for(let k=0;k<rows.length-1;k++)hardware.patch(high?14:8,1,(u,v)=>{const t=u*TAU,r=mix(rows[k][0],rows[k+1][0],v),d=mix(rows[k][1],rows[k+1][1],v);
     return [o.clone().addScaledVector(Z,Math.cos(t)*r).add(new T.Vector3(0,Math.sin(t)*r,0)).addScaledVector(X,d).toArray(),u,v,rgb(rows[k+(v?1:0)][2])];});
 }
 for(const s of [-1,1]){
   surfacePanel(s*.40,.242,.39,.013,'#1d2933',{tilt:s*.006,hood:true}); // brow air scoops
   surfacePanel(s*.55,.266,.27,.009,'#19252c',{tilt:s*.008,hood:true});
   for(let i=0;i<3;i++)surfacePanel(s*(.99+i*.105),.099+i*.001,.058,.017,'#1c2830',{tilt:s*.009,hood:true});
   // Exhaust gills sit far round the sides, swept with the airflow; the back stays plain.
   for(let i=0;i<3;i++)surfacePanel(s*(1.86+i*.125),.243-i*.0045,.085,.0042,'#1a242b',{tilt:-s*.012,hood:true});
   post(s*2.12,.079);
 }
 surfacePanel(0,.081,.63,.019,'#1c2930',{hood:true}); // recessed chin intake & two grille blades
 for(const y of [.078,.084])surfacePanel(0,y,.45,.0018,'#48585e');
 // Visor strap: one woven band from pivot to pivot, low under the spoiler, with a flat clasp.
 const strap=a=>{const q=clamp((Math.abs(a)-1.52)/1.05,0,1);return .184-.070*q*q*(3-2*q);};
 for(const [y0,y1,g0,g1,c0,c1] of [[-.0068,-.0058,.0004,.0026,'#0f1418','#2a333a'],[-.0058,.0058,.0026,.0026,'#20282e','#20282e'],[.0058,.0068,.0026,.0004,'#39454d','#12181c']])
   hardware.patch(high?64:36,1,(u,v)=>{const a=mix(1.52,TAU-1.52,u),t=a>Math.PI?a-TAU:a;return [surface(a,strap(t)+mix(y0,y1,v),mix(g0,g1,v)),u,v,rgb(v?c1:c0)];});
 for(const [w,h,g,c] of [[.105,.0098,.0030,'#5e6b73'],[.080,.0066,.0044,'#2a3239']])
   hardware.patch(6,1,(u,v)=>[surface(Math.PI+(u-.5)*w*2,strap(Math.PI)+(v-.5)*h*2,g),u,v,rgb(c)]);
 // Pigment strip across upper seal (subtle identifier and optical cutoff).
 hardware.patch(high?32:12,1,(u,v)=>{const a=mix(-1.34,1.34,u),y=eye(a,true)-.005+v*.003;
   return [surface(a,y,.0069),u,v,frameColor];});
 return {shell:shell.make(true),hardware:hardware.make(),film:film.make()};
}
const rigs=new Map();
function acquire(detail){const k=detail==='race'?'race':'display';let x=rigs.get(k);if(!x){x={refs:0,geo:makeGeometry(k==='display')};rigs.set(k,x);}x.refs++;
 return {geo:x.geo,release(){if(--x.refs===0){Object.values(x.geo).forEach(g=>g.dispose());rigs.delete(k);}}};}
export function createAG07Helmet({id='helmet-original',detail='display'}={}){
 const object=new T.Group();object.name='AG07 driver • full-face helmet';
 const res=acquire(detail),mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.34,metalness:.16});
 const hardware=new T.MeshStandardMaterial({vertexColors:true,roughness:.56,metalness:.28});
 const visor=new T.MeshStandardMaterial({vertexColors:true,roughness:.145,metalness:.32});
 const prism={value:0};
    visor.onBeforeCompile=s=>{s.uniforms.agHelmetPrism=prism;
      s.vertexShader='varying float agHelmetX;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n agHelmetX = position.x * 7.5;');
      s.fragmentShader='uniform float agHelmetPrism; varying float agHelmetX;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb *= mix(vec3(1.), vec3(.86,.86,.86) + .65*cos(vec3(.0,2.094,4.189) + agHelmetX*2.9), agHelmetPrism);');};
    visor.customProgramCacheKey=()=>'ag07-visor-v1';
 for(const [part,m] of [['shell',mat],['hardware',hardware],['film',visor]]){
    const mesh=new T.Mesh(res.geo[part],m);mesh.name='helmet-'+part;mesh.castShadow=false;mesh.receiveShadow=false;object.add(mesh);
 }
 let design=null,atlas=null,disposed=false;
 function setDesign(value){
    if(disposed)return design;const validated=safeHelmetInk(value);if(design===validated)return design;
    const d=HELMET_FINISH[validated],c=makeHelmetCanvas(validated,512);
    const next=c?new T.CanvasTexture(c):null;if(next){next.colorSpace=T.SRGBColorSpace;next.anisotropy=4;next.name='helmet paint '+validated;}
    const prev=atlas;atlas=next;mat.map=next;mat.color.set(next?0xffffff:d[0]);mat.roughness=validated==='midnight'?.62:validated==='crown'?.34:.42;
    mat.onBeforeCompile=validated==='helmet-prism'?pearl:T.Material.prototype.onBeforeCompile;
    mat.metalness=validated==='crown'?.34:validated==='phantom'?.29:.16;mat.needsUpdate=true;
    visor.color.set(d[4]);visor.color.lerp(new T.Color(0xffffff),.20);
    // A stable material uniform must also update when the compiled program is reused.
    prism.value=validated==='ascension'?1:validated==='supernova'?.56:0;
    prev?.dispose();design=validated;object.userData.helmetId=design;return design;
 }
 setDesign(id);
 return {object,setDesign,get id(){return design;},stats(){return {id:design,detail:detail==='race'?'race':'display',triangles:disposed?0:Object.values(res.geo).reduce((n,g)=>n+g.index.count/3,0),meshes:object.children.length,textures:!disposed&&atlas?1:0};},dispose(){if(disposed)return;disposed=true;object.removeFromParent();object.clear();atlas?.dispose();mat.dispose();hardware.dispose();visor.dispose();res.release();}};
}
