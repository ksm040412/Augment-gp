// Trackside placements are decorations. No reference to cars, controls, contacts
// or the racing RNG. Positive offset = driver's right.
import {poseAt,wrapS,deltaS} from '../../js/sim/track.js';
import {findCorners,offsetPointAt,WALL} from '../../js/render/3d/track-geometry.js';
import {AG07_BRAKING_PLAN} from '../../js/render/3d/ag07-board-plan.js';
import {sightlineSurvey} from './sightlines.mjs';
const SPECS=Object.freeze({
  fence:[20,1.2,5],ad:[9,1.4,5.5],tyres:[9,2.4,5.2],marshal:[3.4,3.4,8],
  lamp:[3,2.4,7],stand:[16,8,12],start:[6.2,1.45,4.8],
});
export const FACILITIES=Object.freeze(Object.keys(SPECS));
const gap=(x,lo,hi)=>x<lo?lo-x:x>hi?x-hi:0;
// A low-resolution query over the static drawing, discarded after setup. Stops
// grandstands being planted in oceans, other grandstands or on a hangar roof.
// Large earth triangles get a short separate list rather than thousands of bins.
export function surveyScenery(scenery){
  if(!scenery)return ()=>null;
  const bins=new Map(),broad=[],step=32;
  scenery.updateMatrixWorld(true);
  scenery.traverse(o=>{
    const g=o.geometry;if(!g?.index||!g.attributes.position)return;
    const p=g.attributes.position,ix=g.index,world=o.matrixWorld.elements;
    const positions=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      positions.set([world[0]*x+world[4]*y+world[8]*z+world[12],world[1]*x+world[5]*y+world[9]*z+world[13],
        world[2]*x+world[6]*y+world[10]*z+world[14]],i*3);
    }
    for(let i=0;i<ix.count;i+=3){
      const ia=3*ix.getX(i),ib=3*ix.getX(i+1),ic=3*ix.getX(i+2),x=positions[ia],y=positions[ia+1],z=positions[ia+2];
      const bx=positions[ib]-x,bz=positions[ib+2]-z,cx=positions[ic]-x,cz=positions[ic+2]-z,det=bx*cz-bz*cx;
      if(Math.abs(det)<1e-7)continue;
      const t=[x,y,z,bx,positions[ib+1]-y,bz,cx,positions[ic+1]-y,cz,1/det];
      const x0=Math.floor((x+Math.min(0,bx,cx))/step),x1=Math.floor((x+Math.max(0,bx,cx))/step);
      const z0=Math.floor((z+Math.min(0,bz,cz))/step),z1=Math.floor((z+Math.max(0,bz,cz))/step);
      if((x1-x0+1)*(z1-z0+1)>90){broad.push(t);continue;}
      for(let a=x0;a<=x1;a++)for(let b=z0;b<=z1;b++){
        const k=a+','+b;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(t);
      }
    }
  });
  return (x,z)=>{
    let h=-Infinity;
    function scan(ts){if(!ts)return;for(const t of ts){
      const dx=x-t[0],dz=z-t[2],u=(dx*t[8]-dz*t[6])*t[9],v=(t[3]*dz-t[5]*dx)*t[9];
      if(u>=-.00001&&v>=-.00001&&u+v<=1.00001)h=Math.max(h,t[1]+t[4]*u+t[7]*v);
    }}
    scan(broad);scan(bins.get(Math.floor(x/step)+','+Math.floor(z/step)));
    return Number.isFinite(h)?h:null;
  };
}
// A signed rectangle around the FULL footprint checked against every canonical
// segment, including a different leg of a hairpin. Inflate by a full sample
// length so that a segment passing between samples cannot cut the footprint.
function hasClearance(t,r){
  const c=Math.cos(r.heading),s=Math.sin(r.heading);
  for(let i=0;i<t.count;i++){
    const dx=t.xs[i]-r.x,dz=t.ys[i]-r.z;
    if(Math.abs(dx)>55||Math.abs(dz)>55)continue;
    const f=dx*c+dz*s,b=-dx*s+dz*c;
    const d=Math.hypot(gap(f,-r.length/2,r.length/2),gap(b,-r.width/2,r.width/2));
    if(d<t.hw[i]+t.grass+WALL.thickness+(t.cum[i+1]-t.cum[i])+.25)return false;
  }
  return true;
}
function pad(t,s,side,kind,distance,height,floor,boardPoints,sites){
  const [length,width,normal]=SPECS[kind],p=poseAt(t,s),off=p.halfWidth+t.grass+WALL.thickness+normal+distance;
  const q=offsetPointAt(t,s,side*off),r={s:wrapS(t,s),side,x:q.x,z:q.y,heading:p.heading,length,width,kind};
  // Keep long, shallow boards free along same-side braking sightlines. A
  // structure on a nearby return leg is also excluded by the Euclidean check.
  if(boardPoints.some(b=>(side===b.side&&Math.abs(deltaS(t,s,b.s))<43+length/2)||Math.hypot(q.x-b.x,q.y-b.y)<22))return null;
  if(sites.some(v=>Math.hypot(v.x-r.x,v.z-r.z)<(Math.hypot(v.length,v.width)+Math.hypot(length,width))*.5+2))return null;
  if(!hasClearance(t,r))return null;
  const c=Math.cos(p.heading),sn=Math.sin(p.heading),points=[];
  for(const f of [-length*.46,0,length*.46])for(const l of [-width*.45,0,width*.45]){
    const h=height(q.x+c*f-sn*l,q.y+sn*f+c*l)??floor;points.push(h);
  }
  const lo=Math.min(...points),hi=Math.max(...points);
  if(hi>1.25||lo< -3.3||hi-lo>1.05)return null;
  r.offset=off;r.base=lo-.035;r.heightSpan=hi-lo;return r;
}
export function planTrackside(course,t,height=()=>0,legacyBoards){
  if(!course||course.id==='harbor-ring')return [];
  const boards=(AG07_BRAKING_PLAN[course.id]?.zones??[]).flatMap(z=>z.boards.map(([d,side,extra])=>{
    const s=wrapS(t,z.s-d),p=poseAt(t,s),q=offsetPointAt(t,s,side*(p.halfWidth+t.grass+extra));return {s,side,x:q.x,y:q.y};
  }));
  for(const legacy of (legacyBoards?.distances??[])){
    const s=wrapS(t,legacyBoards.cornerS-legacy),p=poseAt(t,s);
    for(const side of [-1,1]){const q=offsetPointAt(t,s,side*(p.halfWidth+t.grass+2));boards.push({s,side,x:q.x,y:q.y});}
  }
  const sites=[],floor=course.palette.floorHeight,seed=course.order;
  const add=(kind,s,side,shifts=[0,13,-13,28,-28,44,-44],flips=true)=>{
    for(const shift of shifts)for(const sign of flips?[side,-side]:[side])for(const extra of [0,3.2,7,12,18]){
      const r=pad(t,s+shift,sign,kind,extra,height,floor,boards,sites);if(r){sites.push(r);return r;}
    }return null;
  };
  add('start',-8,-1,[0,-6,7,-13,14,-20,23,-30,36,-43,50,-57,64]); // side pylon, never over the grid
  const corners=findCorners(t).filter(q=>q.turnDeg>20).sort((a,b)=>b.turnDeg-a.turnDeg);
  for(const q of corners.slice(0,2+seed%2)){
    const s=t.cum[(q.apexFrom%t.count+t.count)%t.count],side=q.dir==='right'?-1:1;
    add('tyres',s,side);add('marshal',s+39,side);add('stand',s+66,side);add('fence',s+94,side);
  }
  // Restrained runs of rails and lamp masts imply speed on straight sections;
  // no ring of identical props at constant intervals around the whole circuit.
  let best=0;
  for(let sec=0;sec<6;sec++){
    let score=Infinity;
    for(let j=0;j<9;j++){
      const s=(sec+(j+.55)/9)*t.length/6;
      const bend=[-18,0,18].reduce((n,k)=>n+Math.abs(t.curvature[poseAt(t,s+k).index]),0);
      if(bend<score){score=bend;best=s;}
    }
    const side=(sec+seed)%2?1:-1;
    add('ad',best+17,side);add('fence',best+47,side);add('lamp',best-11,side);
  }
  // Some base scenes have cliff/water on a chosen side. Seek a genuine empty
  // site for each absent kit, never force a landmark through the circuit.
  for(const kind of FACILITIES)if(!sites.some(p=>p.kind===kind)){
    if(kind==='start')continue;
    for(let i=0;i<85;i++)if(add(kind,t.length*((i*29+seed)%85)/85,1,[0]))break;
  }
  // Relocate ONLY kits in an audited viewing corridor, after all original
  // reservations are fixed. This does not cascade later unaffected sites.
  const visible=sightlineSurvey(t,course.id);
  for(let i=0;i<sites.length;i++){
    const old=sites[i];if(visible(old))continue;
    const others=sites.filter((_,j)=>j!==i);let replacement;
    for(const shift of [0,12,-12,26,-26,44,-44,70,-70,105,-105,150,-150]){
      choose:for(const sign of [old.side,-old.side])for(const extra of [0,3.2,7,12,18]){
        const r=pad(t,old.s+shift,sign,old.kind,extra,height,floor,boards,others);
        if(r&&visible(r)){replacement=r;break choose;}
      }
      if(replacement)break;
    }
    if(!replacement)throw Error(course.id+': cannot find open sightline for '+old.kind+' at '+old.s);
    sites[i]=replacement;
  }
  return sites;
}
