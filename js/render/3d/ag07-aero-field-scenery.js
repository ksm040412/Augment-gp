// Aero Field only. These original, static cut-metal/paint details dress the
// existing Blender set, not the race. X/Z are scenery metres, Y is elevation.
// No pass, texture, collision object, timer, random draw or runtime download.
import * as THREE from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {installAeroFieldPhase2} from './ag07-aero-field-phase2.js';

const GROUND = -.62; // top of the original airfield terrain; pavement is -.57.
const C = {
  chalk:0xe4e8da, metal:0x879aa0, slate:0x485f68, dark:0x263b46, rubber:0x263138,
  glass:0x476e7d, sky:0x8db6bd, gold:0xe5b35a, amber:0xf0aa54, orange:0xcb683e,
  cream:0xf5e6ba, navy:0x234757, mint:0x65a9a2,
};
const identity=(x,y,z)=>[x,y,z];
function frame(x,z,angle=0){
  const dx=Math.sin(angle),dz=Math.cos(angle);
  return (u,h,v)=>[x+dz*u+dx*v,h,z-dx*u+dz*v];
}

// Two spatial batches, flat shading baked at construction; one opaque material.
// Explicit face winding also keeps thin paint and the fabric open on the right side.
function batch(){
  const vertices=[],colors=[],zoneRanges=[],cache=new Map();
  function tri(a,b,c,tint){
    if(!cache.has(tint))cache.set(tint,new THREE.Color(tint));
    const {r,g,b:blue}=cache.get(tint);
    vertices.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(r,g,blue);
  }
  function quad(a,b,c,d,tint){tri(a,b,c,tint);tri(a,c,d,tint);}
  function box(f,x,y,z,w,h,d,tint){
    const p=[];for(const Y of [y,y+h])for(const [u,v] of [[-1,-1],[-1,1],[1,1],[1,-1]])p.push(f(x+u*w/2,Y,z+v*d/2));
    for(let j=0;j<4;j++){const k=(j+1)%4;quad(p[j],p[k],p[k+4],p[j+4],tint);}
    quad(p[4],p[5],p[6],p[7],tint);
  }
  function rect(f,x,y,z,w,d,tint){quad(f(x,y,z),f(x,y,z+d),f(x+w,y,z+d),f(x+w,y,z),tint);}
  function zone(id,make){const first=vertices.length/3;make();zoneRanges.push({zone:id,first,count:vertices.length/3-first});}
  function mesh(name,mat){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();geo.computeBoundingSphere();
    const m=new THREE.Mesh(geo,mat);m.name='ag07-aero-field-'+name;
    m.userData.zoneRanges=zoneRanges;m.matrixAutoUpdate=false;
    return m;
  }
  return {tri,quad,box,rect,zone,mesh};
}

// A tapered, eight-sided glass lantern already exists in aero-field.glb.
// Highlight panes between its mullions, offset a few cm (not a second tower).
function controlCab(g){
  const pane=(a,u,h,offset=0)=>{
    const n=[Math.cos(a),Math.sin(a)],t=[-n[1],n[0]];
    const radius=7.50+(h-26.9)*.087+offset;
    return [152+n[0]*radius+t[0]*u,h,48+n[1]*radius+t[1]*u];
  };
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4, p=(u,h)=>pane(a,u,h), glint=(u,h)=>pane(a,u,h,.045);
    g.quad(p(-2.84,27.4),p(-2.96,31.92),p(2.96,31.92),p(2.84,27.4),i%3===0?C.sky:C.glass);
    g.quad(glint(-2.8,28.8),glint(-2.9,30.0),glint(.8,31.87),glint(2.7,31.87),C.sky);
  }
  for(const [cx,cz,w,d] of [[-123,55,51,29],[-61,55,49,28],[4,55,55,29],[78,56,64,32]]){
    const z=cz-d/2;
    for(const sign of [-1,1]){ // spaced raised roof seams follow the existing pitch
      for(let i=0;i<4;i++){
        const x=cx-w*.46+i*w*.30;
        g.quad([x,13.99,cz+sign*d/2],[x+.31,13.99,cz+sign*d/2],[x+.31,18.1,cz],[x,18.1,cz],C.metal);
      }
    }
    // Narrow clerestory lights, not a billboard covering the existing hangar doors.
    for(let j=0;j<6;j++){
      const x=cx-w*.43+j*w*.15;
      g.quad([x,11.5,z-.16],[x,12.7,z-.16],[x+w*.11,12.7,z-.16],[x+w*.11,11.5,z-.16],j%3===2?C.sky:C.glass);
    }
  }
}

// The supplied parked aircraft have planar wing/fin art. Keep their positions,
// gear and wings; skin the very thin existing body and carry a small two-tone
// slash onto the fin. f is local to its original trailing edge; +v is its nose.
function airframeTrim(g,f,accent){
  const profile=[[.45,.16,1.57,.30],[3.8,.77,1.57,.59],[7.8,1.00,1.56,.72],
    [12.8,1.04,1.54,.72],[15.0,.89,1.53,.60],[17.9,.14,1.39,.19]];
  function point(r,i){const a=i*Math.PI/3;return f(Math.cos(a)*r[1],r[2]+Math.sin(a)*r[3],r[0]);}
  for(let j=0;j<profile.length-1;j++)for(let i=0;i<6;i++){
    const k=(i+1)%6,a=profile[j],b=profile[j+1];
    const tint=j===3&&i<3?C.glass:(i===0||i===2)&&j<3?accent:i===4?C.slate:C.chalk;
    g.quad(point(a,i),point(a,k),point(b,k),point(b,i),tint);
  }
  for(const side of [-1,1]){
    const p=(v,h)=>f(side*.09,h,v);
    g.quad(p(.64,3.73),p(.75,4.17),p(3.79,3.08),p(3.42,2.74),accent);
    g.quad(p(1.0,3.4),p(1.2,3.62),p(4.0,2.74),p(4.1,2.48),C.chalk);
  }
}
function operationsRow(g){
  controlCab(g);
  // Existing apron airframe facing east-southeast in model coordinates.
  airframeTrim(g,frame(199.76,108.41,2.01),C.orange);
}

// Airport pictograms belong to the infield, not to the race signal system.
// No distance, number, arrow, red/green lamp, texture atlas or copied brand.
function thresholdMarker(g,track){
  const p=poseAt(track,558),lat=43;
  const f=frame(p.x-Math.sin(p.heading)*lat,p.y+Math.cos(p.heading)*lat,Math.PI/2-p.heading);
  for(const u of [-2.95,2.95])g.box(f,u,GROUND,0,.23,2.15,.35,C.slate);
  g.box(f,0,.65,0,7.8,2.33,.35,C.navy);
  g.box(f,0,.86,-.195,7.47,1.94,.08,C.gold);
  const v=(u,h)=>f(u,h,-.26);
  // A stencilled airframe: continuous fuselage, two swept wings, small tail.
  g.quad(v(-1.08,.99),v(-1.06,2.38),v(-.79,2.38),v(-.78,.99),C.navy);
  g.tri(v(-1.06,2.38),v(-.94,2.68),v(-.79,2.38),C.navy);
  for(const d of [-1,1]){
    const w=(x,h)=>v(-.93+x*d,h);
    g.quad(w(.09,1.91),w(.11,2.20),w(1.9,1.49),w(1.82,1.31),C.navy);
    g.quad(w(.1,1.12),w(.12,1.35),w(.72,1.07),w(.66,.99),C.navy);
  }
  // Threshold "piano keys" on a contrasting end panel, not a racing chevron.
  g.quad(v(1.47,1.05),v(1.47,2.58),v(3.53,2.58),v(3.53,1.05),C.navy);
  for(let i=0;i<4;i++){const x=1.64+i*.46;g.quad(v(x,1.23),v(x+.10,2.31),v(x+.32,2.31),v(x+.29,1.23),C.cream);}
}
function approach(g,track){
  thresholdMarker(g,track);
  // Original piano keys run x623..632; keep their paint and frame it instead.
  g.rect(identity,634.1,-.493,129,1.2,38.85,C.chalk);
  for(const z of [136,160]){
    g.quad([619,-.49,z],[619,-.49,z+1.5],[612,-.49,z+5.5],[612,-.49,z+4],C.cream);
    g.quad([619,-.49,z],[612,-.49,z-4],[612,-.49,z-2.5],[619,-.49,z+1.5],C.cream);
  }
  // Compact optical fixtures; the lens is a coloured face, never a real light.
  for(let i=0;i<7;i++){
    const z=131.8+i*5.2;
    g.box(identity,636,-.56,z,1,.22,.68,C.slate);
    g.rect(identity,635.62,-.31,z-.23,.76,.46,C.mint);
  }
  // A graduated low approach bar marks the infield edge, behind both sets
  // of 150/100/50 boards. Highest fitting is 3.8 m above the terrain.
  for(let i=0;i<3;i++){
    const f=frame(599+i*11,110+i),h=[1.5,2.55,3.8][i];
    g.box(f,0,GROUND,0,.42,h-.44,.42,C.metal);
    g.box(f,0,GROUND+h-.53,0,3.15,.22,.46,C.orange);
    for(const u of [-1.22,0,1.22])g.box(f,u,GROUND+h-.31,0,.38,.31,.45,C.cream);
  }
}

// Short airside-only service spur from the existing southern taxiway end
// (x288..327, z285) to a small clipped hardstand. Never touches the road.
function serviceStand(g,track){
  const p=poseAt(track,1340),lat=51;
  const x=p.x-Math.sin(p.heading)*lat,z=p.y+Math.cos(p.heading)*lat;
  const start=[314,284.6],angle=Math.atan2(x-start[0],z-start[1]),f=frame(x,z,angle);
  const L=Math.hypot(x-start[0],z-start[1]);
  const surf=(u,v)=>f(u,-.54,v);
  g.quad(surf(-3.3,-L),surf(-3.3,-5),surf(3.3,-5),surf(3.3,-L),0x89938b);
  g.rect(f,-.13,-.485,-L,.26,L-7,C.gold);
  const edge=[[-4,-6],[-6.5,-3],[-6.5,4.4],[-4.6,6.2],[4.7,6.2],[6.5,3.8],[6.5,-3.8],[4,-6]];
  for(let j=0;j<edge.length;j++)g.tri(surf(0,0),surf(...edge[j]),surf(...edge[(j+1)%edge.length]),0x949a91);
  // Side-on mobile boarding stairs. The orange stringers, open underside and
  // little top deck distinguish this equipment from roadside furniture.
  const v=frame(x,z,angle+Math.PI*.35);
  g.box(v,0,GROUND+.50,0,2.55,.67,9.7,C.metal);
  for(const l of [-2.98,2.6])for(const side of [-1,1])g.box(v,side*1.22,GROUND+.05,l,.45,.99,1.14,C.rubber);
  g.box(v,0,.43,3.43,1.85,1.23,2.38,C.gold);
  g.box(v,0,1.66,3.65,1.69,.73,1.57,C.glass);
  g.box(v,0,2.38,3.65,1.86,.15,1.74,C.chalk);
  for(const side of [-1,1]){
    const q=(h,l)=>v(side*1.16,h,l);
    g.quad(q(.62,-4.4),q(1.12,-4.4),q(3.85,1.64),q(3.34,1.64),C.orange);
    for(let i=0;i<=4;i++){
      const vPos=-4.32+i*1.48,top=1.05+i*.668;
      g.box(v,side*1.16,top,vPos,.11,1.0,.12,C.chalk);
    }
    g.quad(q(1.96,-4.36),q(2.11,-4.36),q(4.80,1.68),q(4.65,1.68),C.slate);
  }
  for(let i=0;i<10;i++)g.rect(v,-1.14,1.03+i*.291,-4.36+i*.62,2.28,.63,C.chalk);
  g.box(v,0,3.53,2.21,2.5,.31,1.65,C.orange);
  g.box(v,0,4.68,2.26,2.56,.085,1.84,C.chalk);
  for(const side of [-1,1])g.box(v,side*1.13,3.82,2.89,.10,.91,.1,C.slate);
}
function apron(g,track){
  serviceStand(g,track);
  // Rear apron: two different existing low-poly airframes, not new copies.
  airframeTrim(g,frame(319.07,240,-.008),C.orange);
  airframeTrim(g,frame(317,197,.002),C.mint);
  const f=frame(319,260.2,.01);
  g.box(f,0,-.30,0,2.15,.85,3.25,C.gold);
  g.box(f,0,.55,-.65,1.75,.96,1.26,C.glass);
  g.box(f,0,1.50,-.65,1.93,.13,1.48,C.chalk);
  g.box(f,0,GROUND+.16,-2.35,.12,.13,1.48,C.slate); // drawbar to nose gear
  for(const z of [-1.06,1.02])for(const u of [-1,1])g.box(f,u,GROUND,z,.39,.65,.72,C.rubber);
  g.box(f,2.65,GROUND+.20,3.4,1.3,.9,1.88,C.metal);
  g.box(f,2.65,.43,3.4,1.36,.16,2.02,C.gold);
  // Original taxiway x288..327. Short noncontinuous apron lead-in with
  // angled stand markings, kept well away from the racing asphalt.
  g.rect(identity,296.3,-.495,193,.42,73,C.gold);
  for(const z of [214,256]){g.rect(identity,296.7,-.492,z,15.4,.44,C.gold);g.rect(identity,311.9,-.492,z-1.8,.4,4,C.gold);}
}

function maintenance(g,track){
  const p=poseAt(track,2140),lateral=-50;
  const f=frame(p.x-Math.sin(p.heading)*lateral,p.y+Math.cos(p.heading)*lateral,-p.heading);
  const box=(...args)=>g.box(f,...args),ground=GROUND;
  // Small service shed and striped windsock form a single silhouette.
  box(-1.65,ground,-.25,6.9,2.55,4.7,C.metal);
  box(-1.65,ground+2.55,-.25,7.25,.22,5.04,C.slate);
  box(-1.65,ground+.16,2.12,4.16,1.9,.17,C.dark);
  for(const y of [.74,1.15,1.56])box(-1.65,ground+y,2.23,4.0,.065,.07,C.metal);
  box(4,ground,-.45,.40,5.65,.40,C.chalk);
  for(const h of [1.15,2.55,3.95])box(4,ground+h,-.45,.42,.63,.42,C.orange);
  // Six-sided coloured fabric tapers along a slightly sagging curve.
  const rings=[[0,.42,5.58],[.69,.38,5.55],[1.35,.30,5.44],[2.00,.24,5.30],[2.61,.17,5.15],[3.14,.11,5.08]];
  function sock(r,i){const a=i*Math.PI/3;return f(4+Math.sin(a)*r[1],ground+r[2]+Math.cos(a)*r[1],-.45+r[0]);}
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<6;i++)g.quad(sock(rings[j],i),sock(rings[j],(i+1)%6),sock(rings[j+1],(i+1)%6),sock(rings[j+1],i),j%2?C.chalk:C.orange);
}

export {loadAeroModels} from './ag07-aero-field-models.js';
export function installAeroFieldScenery({scene,track,scenery,models=null}){
  // Floating windows/paint are worse than a plain fallback if the GLB failed.
  // Each instance owns two buffers and one material; no per-frame bookkeeping.
  if(!scenery||track?.name!=='에어로 필드')return {stats:()=>({batches:0,triangles:0,textures:0,zones:[]}),dispose(){}};
  const west=batch(),east=batch();
  west.zone('A',()=>operationsRow(west));west.zone('D',()=>maintenance(west,track));
  east.zone('B',()=>approach(east,track));east.zone('C',()=>apron(east,track));
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  mat.name='AG07 airfield painted metal';
  const root=new THREE.Group();root.name='ag07-aero-field-landmarks';
  root.add(west.mesh('west',mat),east.mesh('east',mat));scene.add(root);
  const zones=root.children.flatMap(m=>m.userData.zoneRanges.map(r=>({zone:r.zone,triangles:r.count/3}))).sort((a,b)=>a.zone.localeCompare(b.zone));
  const triangles=zones.reduce((n,z)=>n+z.triangles,0);
  const airside=installAeroFieldPhase2({scene,track,models});
  let disposed=false;
  return {
    stats:()=>({batches:2,triangles,textures:0,zones}),
    dispose(){if(disposed)return;disposed=true;airside.dispose();root.removeFromParent();for(const m of root.children)m.geometry.dispose();mat.dispose();},
  };
}
