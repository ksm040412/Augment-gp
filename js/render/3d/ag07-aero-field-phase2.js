// Aero Field only: authored low-poly airside districts. All models are original,
// vertex-coloured, static decoration. No lights, shadows, collision or timers.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {installAeroModels} from './ag07-aero-field-models.js';

const Y=-.62;
const P={white:0xe3e8e3,cream:0xd0d3c5,grey:0x96a5aa,steel:0x647b83,roof:0x89969b,dark:0x293e47,glass:0x365e70,window:0x7ca6b4,
  mint:0x329ca1,orange:0xd37539,yellow:0xe7b353,blue:0x406d9c,black:0x242d32,asphalt:0x6a7476,concrete:0x9ba19b};
const frame=(x,z,a)=>{const c=Math.cos(a),s=Math.sin(a);return(u,h,v)=>[x+s*u+c*v,Y+h,z-c*u+s*v];};
const world=(x,h,z)=>[x,Y+h,z];
function painter(){
  const pos=[],col=[],cache=new Map(),features=[];
  const raw={pos,col};
  const tri=(a,b,c,t)=>{if(!cache.has(t))cache.set(t,new THREE.Color(t));const {r,g,b:blue}=cache.get(t);pos.push(...a,...b,...c);for(let i=0;i<3;i++)col.push(r,g,blue);};
  const quad=(a,b,c,d,t)=>{tri(a,b,c,t);tri(a,c,d,t);};
  const box=(f,u,h,v,w,H,L,t)=>{const pts=[];for(const y of [h,h+H])for(const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]])pts.push(f(u+a*w/2,y,v+b*L/2));for(let i=0;i<4;i++){const j=(i+1)%4;quad(pts[i],pts[j],pts[j+4],pts[i+4],t);}quad(pts[4],pts[5],pts[6],pts[7],t);quad(pts[3],pts[2],pts[1],pts[0],t);};
  const floor=(f,u,v,w,l,h,t)=>quad(f(u-w/2,h,v-l/2),f(u+w/2,h,v-l/2),f(u+w/2,h,v+l/2),f(u-w/2,h,v+l/2),t);
  const tube=(f,u,h,v,r,H,t,n=10)=>{const at=(i,y)=>f(u+r*Math.cos(i*2*Math.PI/n),y,v+r*Math.sin(i*2*Math.PI/n));for(let i=0;i<n;i++){quad(at(i,h),at(i+1,h),at(i+1,h+H),at(i,h+H),t);tri(f(u,h+H,v),at(i,h+H),at(i+1,h+H),t);}};
  const mark=(kind,s,fn)=>{const first=pos.length/3;fn();features.push({kind,s,first,count:pos.length/3-first});};
  const build=(name,mat)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,mat);m.name='ag07-aero2-'+name;m.matrixAutoUpdate=false;m.userData.features=features;return m;};
  return{tri,quad,box,floor,tube,mark,build,raw};
}
export function station(track,s,lat,turn=0){const p=poseAt(track,s);return frame(p.x-Math.sin(p.heading)*lat,p.y+Math.cos(p.heading)*lat,p.heading+turn);}
function aircraft(g,f,scale=1,accent=P.mint){
  const q=(u,h,v)=>f(u*scale,h*scale,v*scale),b=(...a)=>g.box(q,...a);
  const profile=[[-18,.15,2.6,.3],[-14,1.25,3.1,1.2],[-8,2,3.5,1.75],[4,2,3.5,1.75],[13,1.65,3.3,1.45],[18,.25,3,.3]];
  const ring=(p,i)=>q(Math.cos(i*Math.PI/5)*p[1],p[2]+Math.sin(i*Math.PI/5)*p[3],p[0]);
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<10;i++){
    const k=(i+1)%10;g.quad(ring(profile[j],i),ring(profile[j],k),ring(profile[j+1],k),ring(profile[j+1],i),i===7||i===8?P.grey:j===4&&i<4?P.glass:P.white);
  }
  for(const side of [-1,1]){
    const p=(u,h,v)=>q(u*side,h,v);
    g.quad(p(1.2,3,4),p(19,3.6,-7),p(20,3.5,-10),p(1.3,2.9,-4),P.white);
    g.quad(p(1.3,2.9,-4),p(20,3.5,-10),p(19,3.1,-7),p(1.2,2.64,4),P.steel);
    g.quad(p(1.4,3,-11),p(8.5,4,-16),p(8.5,3.8,-18),p(1,3,-15),P.white);
    // Engine nacelle with intake ring; painted livery band and cabin windows.
    for(let i=0;i<10;i++){
      const k=i+1,point=(a,v,r)=>p(7+Math.cos(a*Math.PI/5)*r,2.4+Math.sin(a*Math.PI/5)*r,v);
      g.quad(point(i,-4,1.45),point(k,-4,1.45),point(k,2,1.45),point(i,2,1.45),accent);
      g.quad(point(i,2,1.45),point(k,2,1.45),point(k,2.08,1.02),point(i,2.08,1.02),P.white);
      g.tri(p(7,2.4,2.0),point(k,2.08,1.02),point(i,2.08,1.02),P.black);
    }
    for(let v=-9;v<=11;v+=2.1)b(side*1.98,3.57,v,.18,.49,.78,P.glass);
    b(side*1.88,2.94,0,.15,.30,25,accent);
    b(side*2.2,.25,-3,.7,1.35,1.1,P.steel);b(side*2.2,0,-3,1,.92,1.55,P.black);
  }
  g.quad(q(0,4,-11),q(0,11,-16),q(0,10.6,-19),q(0,4,-17),accent);
  g.tri(q(.035,5,-13),q(.035,8.8,-16.3),q(.035,5,-18),P.white);
  b(0,.1,13,.66,1.5,1.0,P.black);
}
// trim: the far version of a Blender hangar wears its colours, so the switch does not flash.
function hangar(g,f,w=36,l=26,h=13,open=false,trim=null){
  const b=(...a)=>g.box(f,...a);
  g.floor(f,0,0,w+9,l+12,.07,P.concrete);
  b(-w/2+.45,0,0,.9,h,l,P.steel);b(w/2-.45,0,0,.9,h,l,P.steel);b(0,0,-l/2+.45,w,h,.9,P.dark);
  b(0,h-2,l/2,w,2,.7,trim??P.white);
  // Arched, faceted shell; deep door/shadow and separate sliding leaves.
  const arc=i=>[-w/2*Math.cos(i*Math.PI/8),h+Math.sin(i*Math.PI/8)*5];
  for(let i=0;i<8;i++){const [a,y]=arc(i),[d,z]=arc(i+1);g.quad(f(a,y,-l/2-.7),f(d,z,-l/2-.7),f(d,z,l/2+.7),f(a,y,l/2+.7),i%2?P.roof:P.grey);}
  for(const v of [-l/2,l/2])for(let i=0;i<8;i++){const [a,y]=arc(i),[d,z]=arc(i+1);g.quad(f(a,h,v),f(d,h,v),f(d,z,v),f(a,y,v),trim!==null&&v>0?P.white:P.steel);}
  if(open){const leaf=trim===null?P.roof:P.white;b(-w*.39,0,l/2,w*.22,h-2,1.0,leaf);b(w*.39,0,l/2,w*.22,h-2,1.0,leaf);aircraft(g,(u,y,v)=>f(u,y,v-1),.64,P.orange);}
  else b(0,0,l/2,w-.8,h-2,.7,trim===null?P.dark:P.grey);
  for(let i=0;i<7;i++){const u=-w*.43+i*w*.14;b(u,h-.83,l/2+.44,w*.10,.65,.1,P.glass);}
  for(const side of [-1,1])for(let i=0;i<6;i++){b(side*(w/2+.06),0,-l*.42+i*l*.17,.14,h,.35,P.grey);}
}
function terminal(g,f,w=32,l=20,h=11){
  g.floor(f,0,0,w+8,l+10,.07,P.concrete);g.box(f,0,0,0,w,h,l,P.cream);g.box(f,0,h,0,w+1,.65,l+1,P.steel);
  for(let k=0;k<2;k++)for(let i=0;i<8;i++){const u=-w*.44+i*w*.125;g.box(f,u,2+k*4,l/2+.05,w*.093,2.4,.11,k?P.window:P.glass);}
  for(const side of [-1,1]){
    for(let i=0;i<5;i++)for(let j=0;j<2;j++)g.box(f,side*(w/2+.055),2+j*4,-l*.4+i*l*.2,.11,2.4,l*.14,j?P.window:P.glass);
    g.box(f,side*(w/2+.1),h-.32,0,.35,.38,l,P.mint);
  }
  for(let i=0;i<8;i++)g.box(f,-w*.44+i*w*.125,6,-l/2-.055,w*.093,2.4,.11,P.window);
  g.box(f,0,h-.32,l/2+.1,w,.38,.35,P.mint);
  // Boarding bridge with raised glass corridor, column and wheel carriage.
  g.box(f,0,4,l/2+5,4,3,10,P.grey);g.box(f,0,5,l/2+5,4.12,1.4,9.5,P.glass);
  g.box(f,0,0,l/2+7,1.2,4,1.2,P.steel);g.box(f,0,.25,l/2+7,3,.8,2,P.black);
}
function radar(g,f,h=17){
  g.tube(f,0,0,0,3.2,2,P.concrete);
  for(const u of [-1.9,1.9])for(const v of [-1.9,1.9])g.box(f,u,1,v,.36,h-2,.36,P.steel);
  for(let y=2;y<h-1;y+=3.5){g.box(f,0,y,0,4,.22,4,P.grey);for(const v of [-1.9,1.9])g.quad(f(-1.9,y,v),f(-1.55,y,v),f(1.9,y+3.5,v),f(1.55,y+3.5,v),P.grey);}
  g.box(f,0,h-1,0,7,.85,7,P.dark);g.box(f,0,h,0,7.6,1.5,1.7,P.white);
  for(let i=0;i<8;i++){const u=-5.4+i*1.35,U=u+1.35,depth=x=>x*x*.047;for(let j=0;j<3;j++){const y=h+.9+j*.88;g.quad(f(u,y,depth(u)),f(U,y,depth(U)),f(U,y+.77,depth(U)),f(u,y+.77,depth(u)),j===1?P.orange:P.white);}}
  g.box(f,0,h+2.05,1.95,.44,.44,4,P.steel);g.box(f,0,h+1.82,3.81,.83,.83,.42,P.orange);
}
function controlTower(g,f){
  g.tube(f,0,0,0,2.75,19,P.concrete,8);g.tube(f,0,18,0,4.8,1.6,P.dark,8);
  const ring=(i,r,y)=>f(Math.sin(i*Math.PI/4)*r,y,Math.cos(i*Math.PI/4)*r);
  for(let i=0;i<8;i++){g.quad(ring(i,4.8,19.6),ring(i+1,4.8,19.6),ring(i+1,5.4,23.4),ring(i,5.4,23.4),i%2?P.glass:P.window);}
  g.tube(f,0,23.4,0,5.7,.65,P.white,8);g.tube(f,0,24.05,0,3.5,.4,P.steel,8);g.box(f,0,24.4,0,.18,2.5,.18,P.orange);
}
function tanks(g,f){for(let i=0;i<3;i++){const u=(i-1)*13;g.tube(f,u,0,0,5.5,10.5,P.white,12);g.tube(f,u,3.8,0,5.57,.8,P.mint,12);g.tube(f,u,10.4,0,5.7,.34,P.steel,12);g.box(f,u+5.36,0,0,.38,10.3,.32,P.grey);for(let y=1;y<10;y+=.8)g.box(f,u+5.56,y,0,.4,.10,1.0,P.steel);}}
function truck(g,f,kind=0){
  g.box(f,0,.4,0,2.8,.65,7,P.steel);g.box(f,0,1.05,2.1,2.5,2.1,2.2,P.white);g.box(f,0,2.1,3.23,2.2,.7,.06,P.glass);
  g.box(f,0,1.05,-1.25,2.45,2.0,4.2,kind?P.orange:P.cream);
  for(const x of [-1.3,1.3])for(const z of [-2.1,2.1])g.box(f,x,0,z,.55,1,1.2,P.black);
  g.box(f,0,3.1,-1.25,2.2,.12,3.9,P.yellow);
}
function container(g,f,accent=P.steel){g.box(f,0,0,0,3,3.1,7,accent);for(let i=0;i<8;i++)for(const u of [-1.53,1.53])g.box(f,u,.18,-3.25+i*.9,.10,2.7,.07,P.grey);}
const letters={A:['010','101','111','101','101'],G:['111','100','101','101','111'],P:['110','101','110','100','100']};
function brand(g,f,center){
  for(const x of [-1,1])for(const [i,key] of [...'AGP'].entries())for(const [j,line] of letters[key].entries())for(const [k,on] of [...line].entries())if(on==='1'){const h=1.54-j*.17,v=center-1.14+i*.78+k*.18,u=x*.125;g.quad(f(u,h,v),f(u,h+.13,v),f(u,h+.13,v+.15),f(u,h,v+.15),P.white);}
}
function fence(g,f,L=32,ad=false){
  for(let i=0;i<=Math.ceil(L/6);i++){const v=-L/2+i*L/Math.ceil(L/6);g.box(f,0,0,v,.12,2.7,.12,P.steel);}
  for(const h of [.35,1.2,2.6])g.box(f,0,h,0,.07,.08,L,P.grey);
  // Open wire mesh silhouette; few diagonal strips, not a solid obstruction.
  for(let i=0;i<Math.ceil(L/3);i++){const v=-L/2+i*3;g.quad(f(0,.45,v),f(0,.49,v),f(0,2.58,Math.min(v+2.9,L/2)),f(0,2.54,Math.min(v+2.9,L/2)),P.steel);}
  if(ad){for(let i=0;i<2;i++){const v=(i-.5)*8;g.box(f,0,.45,v,.20,1.45,7.35,i?P.dark:P.mint);brand(g,f,v);}}
}
function approachMast(g,f,h){g.box(f,0,0,0,.42,h-.5,.5,P.orange);for(let j=0;j<3;j++)g.box(f,(j-1)*2,h-.55,0,.72,.45,.54,P.cream);g.box(f,0,h-.75,0,5.7,.18,.3,P.steel);}
function runway(g,f,L,w){
  g.floor(f,0,0,w,L,.075,P.asphalt);
  for(const side of [-1,1]){
    g.floor(f,side*(w/2-1),0,.25,L-2,.083,P.white);
    for(let v=-L/2+6;v<L/2-5;v+=13){g.box(f,side*(w/2+.8),.02,v,.20,1.1,.20,P.steel);g.box(f,side*(w/2+.8),1.1,v,.43,.33,.43,P.cream);}
  }
  for(let v=-L/2+12;v<L/2-8;v+=23)g.floor(f,0,v,.48,12,.083,P.white);
  for(const v of [-L/2+4,L/2-4])for(let i=0;i<8;i++)g.floor(f,(i-3.5)*2,v,.9,5,.083,P.white);
}
// Each chapter has a separate bounded buffer; visual coverage is not a loop
// that creates props every frame. Stations are design proposals in metres.
export const AIRSIDE_STATIONS = [
 ['approach',145,-28],['airliner',345,-54],['radio',440,-49],['approach',560,-32],['tower',676,-49],['approach',790,-30],['terminal',930,-48],
 ['airliner',1080,-48],['airliner',1285,55],['terminal',1420,58],['airliner',1560,55],
 ['tanks',1675,-42],['hangar',1805,-48],['hangar',1935,-53],['radar',2070,-48],['tanks',2200,-42],['workshop',2350,-45],['radio',2480,-39]
];
export const AIRSIDE_FENCES=[[130,-21,40],[218,-22,55],[342,-23,34],[470,-24,34],[610,-25,28],[742,-24,32],[850,-24,35],
 [1045,-24,32],[1145,-23,50],[1305,-24,28],[1460,-24,34],[1580,-23,32],[1750,-23,44],[1855,-23,38],[1990,-26,30],[2118,-24,31],[2280,-24,26],[2470,-23,36],[2550,-22,32]];
export const AIRSIDE_TRUCKS=[[1095,-27],[1245,-27],[1360,-29],[1500,-29],[1770,-27],[2075,-27],[2260,-28],[2545,-29]];
// skip(kind) leaves out the pieces a Blender model replaces; without it this
// is the complete original dressing (also the fallback and the far version).
function dress(track,skip=()=>false,parts=8,trim=false){
  const painters=Array.from({length:parts},()=>painter()),at=s=>painters[Math.min(parts-1,Math.floor(s/track.length*parts))];
  runway(at(215),station(track,245,-39),315,31);
  runway(at(620),station(track,625,-60),188,31);
  // Keep unique structures and scales rather than repeating the same prefab.
  for(const [kind,s,lat] of AIRSIDE_STATIONS){
    if(skip(kind))continue;
    const g=at(s),f=station(track,s,lat);
    g.mark(kind,s,()=>{
    if(kind==='airliner'){g.floor(f,0,0,51,50,.07,P.concrete);aircraft(g,station(track,s,lat,s===345?-.3:s===1285?.42:s===1560?-.42:.15),s===345?1.23:1.0,s===1285?P.orange:s===1560?P.blue:P.mint);}
    else if(kind==='terminal')terminal(g,station(track,s,lat,Math.PI),s===930?32:39,22,13);
    else if(kind==='hangar')hangar(g,station(track,s,lat,Math.PI*.86),s===1805?39:34,29,13,s===1805,trim?(s===1805?P.mint:P.orange):null);
    else if(kind==='workshop')hangar(g,station(track,s,lat,Math.PI),26,20,10,false,trim?P.blue:null);
    else if(kind==='tanks')tanks(g,f);
    else if(kind==='tower')controlTower(g,f);
    else if(kind==='radar'||kind==='radio')radar(g,f,kind==='radio'?12:18);
    else for(let i=0;i<3;i++)approachMast(g,station(track,s+i*13,lat+i*3),4.5+i*2);
    });
  }
  for(const [s,lat,L] of AIRSIDE_FENCES)fence(at(s),station(track,s,lat),L,s%3!==0);
  for(const [s,lat] of AIRSIDE_TRUCKS){
    if(!skip('truck'))truck(at(s),station(track,s,lat,Math.PI*.32),s%2);
    container(at(s),station(track,s+10,lat-3),s%3?P.orange:P.blue);
  }
  return painters;
}
export function installAeroFieldPhase2({scene,track,models=null}){
  const root=new THREE.Group();root.name='ag07-aero-field-phase2';
  const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});material.name='Airside enamel';
  if(models)installAeroModels({root,material,track,models,dress});
  else dress(track).forEach((p,i)=>root.add(p.build('district-'+i,material)));
  scene.add(root);let disposed=false;
  return {root,dispose(){if(disposed)return;disposed=true;root.removeFromParent();root.traverse(m=>m.geometry?.dispose());material.dispose();}};
}
