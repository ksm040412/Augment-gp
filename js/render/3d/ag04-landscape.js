// AG04-D is geometry-only above the AG03 Blender Harbor Ring. No replacement
// of the physics road, curb, wall, brake boards or finish line. Place the
// heavier detail in the 320 m approach corridor; distance work is GPU culling.
import * as THREE from '../../../vendor/three/three.module.js';
import { poseAt, project } from '../../sim/track.js';
import { gridSlotStart } from '../../sim/race.js';
import { offsetPointAt } from './track-geometry.js';

const OPEN={start:-98,end:227};
const GUARD={rail:1.10,fence:1.56}; // offsets beyond true inside wall face
const retirable=/^(ag03-detail-(rail|gantry|pit|crowd|palm|city):|ag03-opening-(catch-fence|gantry-sign)$|ag03-pit-banner-|ag03-asphalt-rubber$)/;
const randFor=(seed)=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const clamp=THREE.MathUtils.clamp;
const range=(r,min,max)=>min+(max-min)*r();

function material(roughness,metalness=0,params={}){
  return new THREE.MeshStandardMaterial({color:0xffffff,roughness,metalness,...params});
}
function canvasTexture(renderer,w,h,draw,{srgb=true}={}){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const tex=new THREE.CanvasTexture(c);
  if(srgb)tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=Math.max(1,Math.min(8,renderer.capabilities.getMaxAnisotropy()));
  return tex;
}
function position(track,s,o,h=0){
  const p=offsetPointAt(track,s,o);
  return new THREE.Vector3(p.x,h,p.y);
}
function aroundWall(track,s,side,extra,y=0){
  const p=poseAt(track,s);
  return position(track,s,side*(p.halfWidth+track.grass+extra),y);
}
function linePoint(track,s0,s1,side,delta,height){
  const p=aroundWall(track,s0,side,delta,height);
  const q=aroundWall(track,s1,side,delta,height);
  const heading=Math.atan2(q.z-p.z,q.x-p.x);
  return {at:p.clone().lerp(q,.5),angle:-heading,len:p.distanceTo(q)};
}
function geometryOf(positions,uv,idx){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  if(uv?.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(idx?.length)g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
function geometryTriangles(g){return (g.index?.count??g.attributes.position.count)/3;}

// Three continuously ribbed steel strips cut from one extruded section.
function railGeometry(){
  const sec=[[-.100,-.078],[-.100,.078],[-.030,.078],[-.010,.035],[.069,.035],[.115,.059],[.124,.027],[.073,.000],[.124,-.027],[.115,-.059],[.069,-.035],[-.010,-.035],[-.030,-.078]];
  const xyz=[];
  for(let i=0;i<sec.length;i++){
    const [z,y]=sec[i],[zz,yy]=sec[(i+1)%sec.length];
    // Continuous, overlapping spans don't re-draw hidden end caps.
    xyz.push(-.5,y,z,-.5,yy,zz,.5,y,z,-.5,yy,zz,.5,yy,zz,.5,y,z);
  }
  const g=geometryOf(xyz);
  g.computeVertexNormals();
  return g;
}
function batcher(group){
  const unit={
    box:new THREE.BoxGeometry(1,1,1),
    pole:new THREE.CylinderGeometry(.5,.5,1,7),
    dome:new THREE.IcosahedronGeometry(1,1),
    faceted:new THREE.IcosahedronGeometry(1,0),
    rail:railGeometry(),
  };
  const mats={
    dull:material(.83,.06), coat:material(.57,.08), glass:material(.29,.27),
    paintedSteel:material(.53,.39), rail:material(.57,.49),
    trunk:material(.95,.0), leafy:material(.88,.0),
  };
  const bins=new Map(), dummy=new THREE.Object3D();
  const stats={pieces:0,batches:0,instancedTriangles:0,dropped:0};
  function add(label,key,mat,x,y,z,w,h,d,color,rx=0,ry=0,rz=0){
    const bkey=[key,mat,Math.floor((x+97)/130),Math.floor((z+62)/140)].join('/');
    let bin=bins.get(bkey);
    if(!bin){bin={key,mat,entries:[],kinds:new Set()};bins.set(bkey,bin);}
    bin.kinds.add(label);
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);
    dummy.rotation.set(rx,ry,rz);dummy.updateMatrix();
    bin.entries.push([dummy.matrix.clone(),new THREE.Color(color)]);
  }
  function commit(){
    for(const [label,{key,mat,entries,kinds}] of bins){
      const im=new THREE.InstancedMesh(unit[key],mats[mat],entries.length);
      for(let i=0;i<entries.length;i++){
        im.setMatrixAt(i,entries[i][0]);im.setColorAt(i,entries[i][1]);
      }
      im.name='ag04-'+[...kinds].join('-')+'/'+label;im.computeBoundingSphere();group.add(im);
      stats.batches++;stats.pieces+=entries.length;
      stats.instancedTriangles+=geometryTriangles(unit[key])*entries.length;
    }
    return stats;
  }
  return {add,commit,stats};
}
function outside(track,x,z,r){
  const p=project(track,x,z);
  return Math.abs(p.lateral)-p.halfWidth-track.grass>=r;
}
function fenceTex(renderer){
  const t=canvasTexture(renderer,96,96,(c,w,h)=>{
    c.lineCap='round';
    for(const [color,width,shift] of [['#546e7a',5,0],['#879aa4',1,2]]){
      c.strokeStyle=color;c.lineWidth=width;c.beginPath();
      c.moveTo(-shift,-2);c.lineTo(w-shift,h+2);
      c.moveTo(w+shift,-2);c.lineTo(shift,h+2);
      c.stroke();
    }
  });
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  return t;
}
function barriers(renderer,track,group,batch){
  const steel=[0x8c9ca4,0x81949e,0x9caeb5,0x768895,0x93a6ae];
  const m=new THREE.MeshBasicMaterial({map:fenceTex(renderer),alphaTest:.41,side:THREE.DoubleSide,depthWrite:true});
  for(const side of [-1,1]){
    const h=side<0?3.63:2.45;
    for(const s of [OPEN.start,OPEN.end]){
      const {x,z}=aroundWall(track,s,side,GUARD.rail);
      for(const y of [1.11,1.34,1.58])batch.add('rail','box','rail',x,y,z,.15,.14,.24,0x7d919e,0,-poseAt(track,s).heading);
    }
    for(let s=OPEN.start;s<OPEN.end;s+=4){
      const next=Math.min(OPEN.end,s+4);
      const q=linePoint(track,s,next,side,GUARD.rail,0);
      const {x,z}=q.at;
      const color=steel[Math.floor((s+100)/4)%steel.length];
      // Canonical wall remains exposed as the base. New rail faces sit beyond
      // its front edge, not where a player still has legal runoff space.
      for(const y of [1.11,1.34,1.58]){
        batch.add('rail','rail','rail',x,y,z,q.len+.045,1,1,color,0,q.angle);
      }
      const r=aroundWall(track,s,side,GUARD.fence);
      const dir=-poseAt(track,s).heading;
      batch.add('rail','box','paintedSteel',r.x,1.33,r.z,.16,.82,.15,0x405561,0,dir);
      const f=aroundWall(track,s,side,GUARD.fence+.02);
      batch.add('rail','box','paintedSteel',f.x,(1.53+h)/2,f.z,.063,h-1.53,.071,0x7d919e,0,dir);
      if(side<0){
        const top=aroundWall(track,s,side,GUARD.fence-.18);
        batch.add('rail','box','paintedSteel',top.x,h+.23,top.z,.064,.53,.062,0x7d919e,-.54,dir);
      }
    }
    for(let beg=OPEN.start;beg<OPEN.end;beg+=109){
      const end=Math.min(OPEN.end,beg+109);
      const p=[],uv=[],ids=[];
      for(let k=0;k<=Math.ceil((end-beg)/2);k++){
        const s=Math.min(end,beg+2*k);
        const q=aroundWall(track,s,side,GUARD.fence);
        p.push(q.x,1.57,q.z,q.x,h+.01,q.z);
        const u=(s-OPEN.start)/.67;
        uv.push(u,0,u,(h-1.53)/.52);
        if(k){const v=2*k;ids.push(v-2,v-1,v,v-1,v+1,v);}
      }
      const net=new THREE.Mesh(geometryOf(p,uv,ids),m);
      net.name='ag04-harbor-wire-fence';group.add(net);
    }
  }
}
function iconBoards(renderer,group){
  const size=256;
  const titles=[
    ['AUGMENT GP','#142332','#44dbce'],
    ['HARBOR RING','#173747','#97e0e3'],
    ['RACE CONTROL','#1b303d','#dbe3df'],
    ['PIT SERVICE','#173741','#45d3cf'],
    ['AUGMENT GP','#263444','#49d9cc'],
    ['HARBOR WORKS','#324251','#ffd492'],
    ['MARINA CLUB','#1e4c5a','#abedee'],
    ['AG RACING','#173747','#75d4d7'],
  ];
  const tex=canvasTexture(renderer,1024,512,(c)=>{
    for(let i=0;i<titles.length;i++){
      const [title,bg,ink]=titles[i],x=(i%4)*size,y=Math.floor(i/4)*size;
      c.fillStyle=bg;c.fillRect(x,y,size,size);
      c.fillStyle='rgba(255,255,255,.11)';
      c.fillRect(x+4,y+9,size-8,3);c.fillRect(x+4,y+244,size-8,3);
      c.fillStyle=ink;
      for(let j=0;j<6;j++)for(const xx of [x+12,x+198])c.fillRect(xx+8*(j%3),y+94+23*Math.floor(j/3)+(j%2)*10,8,23);
      c.fillStyle='#ebf3f3';c.textAlign='center';c.textBaseline='middle';
      if(i===1){
        // The 19.80 × 2.13 m Harbor plate stretches its square atlas tile.
        // Precompensate the letters, not the panel, to preserve natural shape.
        const plateAspect=19.80/2.13;
        c.save();c.translate(x+size/2,y+size/2);
        c.font='900 144px system-ui, sans-serif';c.textBaseline='alphabetic';
        const m=c.measureText(title);
        const ascent=m.actualBoundingBoxAscent??103,descent=m.actualBoundingBoxDescent??0;
        const scaleY=size*.48/Math.max(1,ascent+descent);
        const scaleX=scaleY/plateAspect;
        c.scale(scaleX,scaleY);
        c.fillText(title,0,(ascent-descent)/2,(size*.5)/scaleX);
        c.restore();
      }else{
        c.font='italic 900 '+(i<2?25:19)+'px system-ui, sans-serif';
        c.fillText(title,x+size/2,y+127,i<2?169:153);
      }
    }
  });
  const mat=new THREE.MeshBasicMaterial({map:tex,side:THREE.FrontSide});
  const p=[],uv=[],ids=[];
  const d=new THREE.Vector3(),q=new THREE.Quaternion(),norm=new THREE.Euler();
  function board(index,center,yaw,w,h){
    const ax=(index%4)*.25,ay=.5-Math.floor(index/4)*.5, pad=.002;
    const base=p.length/3;
    q.setFromEuler(norm.set(0,yaw,0));
    for(const [i,j] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
      d.set(i*w/2,j*h/2,0).applyQuaternion(q).add(center);
      p.push(d.x,d.y,d.z);
      uv.push(i<0?ax+pad:ax+.25-pad,j<0?ay+pad:ay+.5-pad);
    }
    ids.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  function commit(){
    const mesh=new THREE.Mesh(geometryOf(p,uv,ids),mat);
    mesh.name='ag04-harbor-gantry-and-banner-atlas';group.add(mesh);
  }
  return {board,commit};
}
function bridges(track,group,batch,signs){
  const mat=0x425560, strong=0x293e4b;
  for(const [which,s,span,plate,height] of [[0,41,25.2,3.44,6.32],[1,152,20.0,2.25,5.68]]){
    const p=poseAt(track,s), yaw=-p.heading;
    const mid=position(track,s,0,height);
    const edgeBy=1.97;
    for(const side of [-1,1]){
      const post=aroundWall(track,s,side,edgeBy);
      for(let k=0;k<3;k++){
        const tex=[.61,.49,.34][k];
        batch.add('bridge','box','paintedSteel',post.x,1.40+1.65*k,post.z,tex,2.60,tex,k===0?mat:strong,0,yaw);
      }
      batch.add('bridge','box','paintedSteel',post.x,.29,post.z,.92,.53,.89,0x7b8384,0,yaw);
    }
    const half=p.halfWidth+track.grass+edgeBy;
    for(const hh of [height+.47,height-.39]){
      batch.add('bridge','box','paintedSteel',p.x,hh,p.y,.56,.23,half*2+.65,mat,0,yaw);
    }
    for(let x=-half+2;x<half;x+=2.7){
      const pos=position(track,s,x,height+.05);
      batch.add('bridge','box','paintedSteel',pos.x,pos.y,pos.z,.21,1.23,.20,strong,x<0?.72:-.72,yaw);
    }
    batch.add('bridge','box','coat',mid.x,height,mid.z,.56,plate,span,0x1b2e3a,0,yaw);
    signs.board(which,position(track,s-.30,0,height),yaw-Math.PI/2,span-.20,plate-.12);
    if(which===0){
      // An unlit signal housing is scenery: HUD's authoritative red/GO signal
      // still controls the race. Never block cars or add a fake light state.
      const lower=height-plate/2-.39;
      batch.add('bridge','box','paintedSteel',mid.x,lower,mid.z,.46,.49,4.2,0x172934,0,yaw);
      for(let i=-2;i<=2;i++){
        const t=position(track,s-.251,.75*i,lower);
        batch.add('bridge','box','glass',t.x,t.y,t.z,.055,.27,.39,0x263742,0,yaw);
      }
    }
  }
  void group;
}
function pit(track,batch,signs){
  const r=randFor(310728);
  const metals=[0x607889,0x5d7390,0x72818b,0x4e6274,0x7e8b8e];
  const brush=[0xb9c8ce,0xc7d3d4,0xa8bac1,0x98abb7];
  const canopy=[
    0x718493,0x9aacb6,0x87949d,0xafb8b9,0x778d9a,
  ];
  for(let k=0;k<17;k++){
    const x=21+10*k,z=25.54;
    if(!outside(track,x,z,6.1)){batch.stats.dropped++;continue;}
    const color=metals[k%metals.length],light=brush[(k+2)%brush.length];
    const open=[0,4,9,13].includes(k);
    // Existing Blender paddock remains. These are purpose-built shutters,
    // trims and glazing in front of its measured z=25.85 exterior frame.
    batch.add('pit','box','dull',x,1.79,z,7.6,3.34,.28,open?0x28343a:color);
    if(!open){
      for(let i=0;i<19;i++){
        const y=.27+i*.168;
        batch.add('pit','box','dull',x,y,z-.18,7.30,.034,.031,i%4===0?0x879ba7:0x536776);
      }
      for(const j of [-3.62,3.62])batch.add('pit','box','paintedSteel',x+j,1.83,z-.20,.075,3.15,.065,0x98a5ae);
      for(let i=-1;i<=1;i++)batch.add('pit','box','coat',x+i*.86,2.86,z-.202,.57,.18,.042,0x424e58);
    }else{
      for(let i=0;i<3;i++){
        const ex=x-2.70+i*.55,eh=range(r,.63,1.15);
        batch.add('pit','box','coat',ex,eh/2,z-.46,.34,eh,.43,i===0?0xb16f4c:i===1?0x566d86:0x9d4243);
      }
      batch.add('pit','box','dull',x,3.44,z-.21,7.6,.29,.23,0x677986);
    }
    batch.add('pit','box','paintedSteel',x+4.48,2.38,z-.13,.64,4.75,.66,light);
    batch.add('pit','box','coat',x,4.14,z-.42,9.8,.66,.32,k%8===0?0x357681:0x435768);
    if(k%3!==2)signs.board(3+k%5,new THREE.Vector3(x,4.19,z-.601),Math.PI,8.91,.54);
    const frame=23.38, upper=6.89;
    batch.add('pit','box','coat',x,upper,frame,9.85,2.11,.24,0x526673);
    for(let j=0;j<4;j++){
      const xx=x-3.56+j*2.36;
      batch.add('pit','box','glass',xx,upper,frame-.145,2.14,1.68,.075,0x263e4e+0x010101*((j+k)%6));
      batch.add('pit','box','paintedSteel',xx,upper-1.02,frame-.11,2.24,.063,.10,0x98a8b0);
    }
    batch.add('pit','box','coat',x,8.13,frame-.52,9.94,.29,1.8,canopy[k%canopy.length]);
    batch.add('pit','box','paintedSteel',x,5.55,frame-.48,9.95,.24,2.07,k%3===0?0x6e868d:0x88949b);
    for(let d=0;d<3;d++){
      const ff=x-2.95+d*2.95;
      batch.add('pit','box','dull',ff,5.408,frame-.47,.093,.047,1.97,0x465b63);
    }
    for(const j of [-1,0,1]){
      if(r()<.4)continue;
      const zx=21.33+range(r,-.25,1.25),xx=x+j*.71+range(r,-1.9,1.9);
      batch.add('pit','box','coat',xx,.49,zx,.11,.96,.12,j===0?0xc6984d:0xa95a49);
    }
  }
  for(const x of [17,137]){
    if(outside(track,x,27.40,5.7)){
      batch.add('pit','box','coat',x,9.07,27.4,10.7,.88,1.54,0x37525d);
      signs.board(2,new THREE.Vector3(x,9.08,26.61),Math.PI,9.9,.72);
    }
  }
}
function stands(track,batch){
  const r=randFor(41398);
  const clothes=[0xf1ebd6,0xd7bc83,0x2c8998,0x54adab,0x7b9aae,0x266277,0x934141,0xd36252,0x244769,0x8f6659,0xc18151,0x596075,0x9ba3aa,0x454b52];
  const skin=[0xe2ad85,0xc79171,0xa37464,0xd8aa83];
  for(const min of [-13,28,69]){
    for(let row=0;row<7;row++){
      for(let j=0;j<48;j++){
        if((j+3)%12===0||r()<.13+(row===0?.08:0))continue;
        const x=min+j*.70+range(r,.19,.45);
        const z=-31.55-row*.84+range(r,-.12,.14);
        const y=1.44+row*.53;
        if(!outside(track,x,z,1.1)){batch.stats.dropped++;continue;}
        const h=range(r,.45,.75),w=range(r,.28,.43),rot=range(r,-.3,.3);
        const selected=clothes[Math.floor(r()*clothes.length)];
        batch.add('crowd','box','dull',x,y+h/2,z,w,h,.30,selected,0,rot);
        batch.add('crowd','faceted','dull',x+range(r,-.035,.035),y+h+.092,z,.112,.129,.106,skin[(j+row)%skin.length],0,rot);
        if(r()<.34)batch.add('crowd','box','coat',x,y+h+.204,z,.219,.041,.218,clothes[(j*7+row)%clothes.length],0,rot);
        if(r()<.09&&row<5)batch.add('crowd','box','dull',x+w*.43,y+h*.86,z-.035,.071,.32,.095,selected,0,rot,.46);
      }
    }
    for(const x of [min-1,min+11.2,min+22.5,min+33.5]){
      if(!outside(track,x,-34.1,2.4))continue;
      batch.add('stand','box','paintedSteel',x,2.12,-34.1,.10,2.51,.105,0x9caaad,-.95);
      batch.add('stand','box','paintedSteel',x,2.35,-34.04,.05,2.48,.055,0x748799,-.95);
    }
  }
}
function coast(track,batch,signs){
  const rr=randFor(91102);
  for(const [k,s] of [-72,-20,21,37,61,88,113,145,178,216].entries()){
    const side=k%7===5?1:-1;
    const q=aroundWall(track,s,side,k%3===0?7.1:6.25);
    if(!outside(track,q.x,q.z,4.25)){batch.stats.dropped++;continue;}
    const h=range(rr,5.0,9.0),x=q.x,z=q.z;
    if(k%5===0){ // faceted coastal broadleaf, as in the owner's target
      batch.add('tree','pole','trunk',x,h*.38,z,.48,h*.77,.46,0x65574a,.06,0,-.11);
      for(let j=0;j<8;j++){
        const a=j*2.4,spread=range(rr,.5,2.1);
        batch.add('tree','dome','leafy',x+Math.cos(a)*spread,h*.76+range(rr,-.4,1.8),z+Math.sin(a)*spread,range(rr,1.04,1.8),range(rr,1.1,1.95),range(rr,1.13,1.80),[0x5f753c,0x78984c,0x8ba65c,0x4a6337][(k+j)%4],0,a);
      }
      continue;
    }
    const bend=range(rr,-.7,.7);
    for(let j=0;j<5;j++){
      const u=j/5;
      batch.add('palm','pole','trunk',x+bend*u*u,h*(u+.10),z+u*u*.24,.23-u*.11,h/5+.10,.23-u*.115,[0x746450,0x967c58,0x78664c][(k+j)%3],.06,0,-bend*.08);
    }
    for(let j=0;j<10;j++){
      const a=j*2.4+k*.13,r=range(rr,2.45,3.65);
      for(let f=0;f<4;f++){
        const u=(f+.5)/4;
        batch.add('palm','box','leafy',x+bend+r*u*Math.cos(a),h+1.8*u-2.15*u*u,z+.24-r*u*Math.sin(a),r/3.7,.065,.69*(1-u*.75),[0x55723a,0x718c3b,0x84994a][(j+f)%3],0,a,Math.atan((1.8-4.3*u)/r));
      }
    }
  }
  for(let i=0;i<13;i++){
    const x=281+i*31+range(rr,-10,11),z=-131-range(rr,0,56);
    const h=range(rr,22,71),w=range(rr,11,22),d=range(rr,11,19);
    if(!outside(track,x,z,48)){batch.stats.dropped++;continue;}
    const palettes=[0x779299,0x8ea6ae,0x728996,0x96a4a6,0x81949f,0x91a5b1];
    const col=palettes[i%palettes.length], trim=[0x567785,0x688896,0x728e97][i%3];
    batch.add('city','box','dull',x,h*.48,z,w,h*.96,d,col);
    if(i%3===0)batch.add('city','box','coat',x,h-1.6,z,w*.68,6,d*.73,0x768d9a);
    if(i%4===1)batch.add('city','box','coat',x,h*.96+2.6,z,w*.79,4.35,d*.80,0xa0b1b8);
    for(let j=4;j<h*.88;j+=range(rr,2.9,4.3)){
      batch.add('city','box','dull',x,j,z,w+0.08,i%3===0?1.09:.46,d+.09,trim);
    }
  }
  for(const s of [18,113,188]){
    const q=aroundWall(track,s,-1,1.67,1.85), p=poseAt(track,s);
    if(!outside(track,q.x,q.z,.40))continue;
    signs.board(s===113?5:6,q,Math.PI/-2-p.heading,4.4,.63);
  }
}
function paintedTrack(renderer,track,group){
  const g=[],id=[];
  function rect(s0,s1,o0,o1){
    const i=g.length/3;
    for(const [ds,dx] of [[s0,o0],[s0,o1],[s1,o0],[s1,o1]]){
      const world=position(track,ds,dx,.008);
      g.push(world.x,world.y,world.z);
    }
    id.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  for(let slot=1;slot<=8;slot++){
    const {s,lateral:l}=gridSlotStart(track,slot);
    const a=s-2.22,b=s+2.36,w=1.39,gap=.14;
    // White U and smaller line ahead of the stopping box. No duplicate finish grid.
    rect(a,b,l-w,l-w+gap);rect(a,b,l+w-gap,l+w);
    rect(b-gap,b,l-w,l+w);
    rect(b+.44,b+.59,l-.32,l+.32);
  }
  const m=new THREE.Mesh(geometryOf(g,null,id),new THREE.MeshBasicMaterial({
    color:0xd9d6cc,transparent:true,opacity:.84,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  }));
  m.name='ag04-official-grid-painted-boxes';group.add(m);
  const tex=canvasTexture(renderer,64,64,(ctx,w,h)=>{
    const im=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const u=x/(w-1),v=y/(h-1),p=(y*w+x)*4;
      const eased=Math.pow(Math.sin(v*Math.PI),.6)*Math.pow(Math.sin(u*Math.PI),1.8);
      im.data[p]=19;im.data[p+1]=18;im.data[p+2]=21;
      im.data[p+3]=Math.round(eased*153);
    }
    ctx.putImageData(im,0,0);
  });
  const rp=[],ru=[],ri=[], random=randFor(70013);
  function deposit(start,len,o,w,shift){
    const n=Math.ceil(len/4),j=rp.length/3;
    for(let i=0;i<=n;i++){
      const f=i/n,s=start+f*len,p=poseAt(track,s);
      const a=clamp(o+shift*Math.sin(f*Math.PI)+.15*Math.sin(3.8*f),-p.halfWidth+1.00,p.halfWidth-1.00);
      for(const side of [-1,1]){
        const q=position(track,s,a+w*(.65+.35*Math.sin(Math.PI*f))*side,.005);
        rp.push(q.x,q.y,q.z);ru.push(side>0?1:0,f);
      }
      if(i!==n){const k=j+i*2;ri.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
  }
  for(let i=0;i<22;i++){
    const begin=[-110,-59,4,59,139,716,835,1049,1330,1776,2066][i%11]+range(random,-24,24);
    deposit(begin,range(random,17,68),range(random,-3.45,3.45),range(random,.115,.29),range(random,-1.25,1.25));
  }
  deposit(-105,274,-1.45,.38,.85);
  deposit(-98,268,1.22,.43,-.66);
  const rubber=new THREE.Mesh(geometryOf(rp,ru,ri),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:.62}));
  rubber.name='ag04-course-aligned-skid-ghosts';group.add(rubber);
  return {gridBoxes:8,paintTriangles:id.length/3,skidTriangles:ri.length/3};
}
function fixedShadows(renderer,track,group){
  // Static geometry shadow approximated by a soft, pre-tinted surface decal.
  // Context-restorable, no additional render target or depth/shadow pass.
  const tex=canvasTexture(renderer,128,8,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,0);
    [[0,0],[.18,.30],[.29,.49],[.54,.37],[.79,.17],[1,0]].forEach(([u,a])=>g.addColorStop(u,'rgba(26,38,51,'+a+')'));
    c.fillStyle=g;c.fillRect(0,0,w,h);
  });
  const p=[],uv=[],idx=[];
  for(const [s,w] of [[49.0,3.8],[159.2,3.15]]){
    const h=poseAt(track,s).halfWidth;
    const base=p.length/3;
    for(const [sd,off,u] of [[s-w,-h+.45,0],[s-w,h-.45,0],[s+w,-h+.45,1],[s+w,h-.45,1]]){
      const v=position(track,sd+off*.38,off,.004);
      p.push(v.x,v.y,v.z);uv.push(u,0);
    }
    idx.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  const m=new THREE.Mesh(geometryOf(p,uv,idx),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:.52}));
  m.name='ag04-static-gantry-shade';group.add(m);
}
export function installAG04Landscape({renderer,scene,track,meshes}){
  if(!meshes?.asphalt?.geometry||!meshes?.wall?.geometry)throw new Error('AG04-D requires canonical roadway geometry');
  const group=new THREE.Group();
  group.name='ag04-waterfront-details';
  const batches=batcher(group);
  const signs=iconBoards(renderer,group);
  barriers(renderer,track,group,batches);
  bridges(track,group,batches,signs);
  pit(track,batches,signs);
  stands(track,batches);
  coast(track,batches,signs);
  signs.commit();
  const paint=paintedTrack(renderer,track,group);
  fixedShadows(renderer,track,group);
  const batch=batches.commit();
  const mats=new Set();let triangles=0,calls=0;
  group.traverse(o=>{
    if(!o.isMesh)return;
    triangles+=geometryTriangles(o.geometry)*(o.isInstancedMesh?o.count:1);
    calls++;mats.add(o.material);
  });
  const retired=[];
  scene.traverse(o=>{
    if(retirable.test(o.name)){o.visible=false;retired.push(o.name);}
  });
  scene.add(group);
  const stats=Object.freeze({legacyPropsRetired:retired.length,maximumInstances:batch.pieces,
    culledBatches:batch.batches,maxDetailsTriangles:triangles,maxDrawCalls:calls,sharedMaterials:mats.size,
    exteriorClearanceExcluded:batch.dropped,...paint});
  return {group,stats};
}
