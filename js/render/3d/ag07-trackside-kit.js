// Static, impassive scenery: all kit is outside the outer wall. Scalar station
// records are baked against the original district/terrain; world transforms
// still come only from the current buildTrack. No per-frame JS or mirror layer.
import * as T from '../../../vendor/three/three.module.js';
import {poseAt} from '../../sim/track.js';
import {offsetPointAt} from './track-geometry.js';
import {KITS,SITES} from './ag07-trackside-sites.js';
const steel='#455963',pale='#d8ded9',ink='#24323a',white='#eef0e8',teal='#008b89',amber='#f9a453';
const tile=(w,h,paint,name,repeats=false)=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'));
  const tex=new T.CanvasTexture(c);tex.name=name;tex.colorSpace=T.SRGBColorSpace;
  if(repeats)tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.anisotropy=4;return tex;
};
function signage(){
  return tile(512,256,g=>{
    const labels=[['AUGMENT GP','CIRCUIT SERIES'],['AG  /  WORKS','TRACK ENGINEERING'],['START  /  FINISH','RACE CONTROL'],['MARSHAL','TRACK SERVICES']];
    for(let i=0;i<4;i++){
      const y=i*64;g.fillStyle=i===1?'#047976':'#233741';g.fillRect(0,y,512,64);
      g.fillStyle='#00c6bb';g.fillRect(0,y,7,64);
      g.fillStyle=white;for(let x=14;x<=38;x+=12){g.beginPath();g.moveTo(x,y+48);g.lineTo(x+12,y+16);g.lineTo(x+19,y+16);g.lineTo(x+7,y+48);g.fill();}
      g.font='bold italic 32px sans-serif';g.textAlign='left';g.fillText(labels[i][0],66,y+33,420);
      g.fillStyle='#b4dbd4';g.font='bold 13px sans-serif';g.fillText(labels[i][1],68,y+53);
      g.fillStyle='#67818a';g.fillRect(388,y+47,111,1);
    }
  },'AG07 fictional raceway wordmarks');
}
function meshWire(){
  return tile(64,64,g=>{
    g.strokeStyle='#859399';g.lineWidth=2.5;
    for(let i=-64;i<=64;i+=32)for(const dir of [-1,1]){
      g.beginPath();g.moveTo(i,0);g.lineTo(i+dir*64,64);g.stroke();
    }
  },'AG07 open catch mesh',true);
}
function faces(job,root,material,name){
  if(!job.length)return null;
  const verts=[],uv=[],ix=[];
  for(const {points,tiling,region} of job){
    const b=verts.length/3;
    for(const v of points)verts.push(v.x,v.y,v.z);
    const [u,v]=tiling||[1,1],lo=region===undefined?0:(3-region+.025)/4,hi=region===undefined?v:(4-region-.025)/4;
    uv.push(0,lo,u,lo,u,hi,0,hi);ix.push(b,b+1,b+2,b,b+2,b+3);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ix);geo.computeVertexNormals();geo.computeBoundingSphere();
  const m=new T.Mesh(geo,material);m.name=name;root.add(m);return m;
}
// Two spatial splits on each course's actual principal extents. Nearby legs
// may share one sector; distant sections never share a circuit-wide batch.
function sectors(sites,depth=0){
  if(depth===2||sites.length<2)return [sites];
  const coords=['x','z'].map(k=>sites.map(r=>r[k]));
  const axis=Math.max(...coords[0])-Math.min(...coords[0])>=Math.max(...coords[1])-Math.min(...coords[1])?'x':'z';
  const sorted=[...sites].sort((a,b)=>a[axis]-b[axis]),mid=(sorted.at(-1)[axis]+sorted[0][axis])/2;
  const i=sorted.findIndex(r=>r[axis]>mid),split=i>0?i:Math.ceil(sites.length/2);
  return [...sectors(sorted.slice(0,split),depth+1),...sectors(sorted.slice(split),depth+1)];
}
function printedMat(t,wire){
  return new T.MeshBasicMaterial({map:t,side:T.DoubleSide,forceSinglePass:true,
    ...(wire?{alphaTest:.29,alphaToCoverage:true,depthWrite:true,color:0xbac8ce}:{color:0xeef4ee})});
}
export function installTracksideKit({scene,track},course){
  const spec=SITES[course.id],root=new T.Group();root.name='ag07-common-trackside';
  const resources=[],mat=new T.MeshLambertMaterial();resources.push(mat);
  const block=new T.BoxGeometry(1,1,1),wheel=new T.CylinderGeometry(.5,.5,1,10,1,false);
  // A real shoulder, dished sidewall, bead and dark open centre in profile,
  // unlike flat black cylinders. The tyre sections lie horizontally in stacks.
  const profile=[[.475,.015],[.51,.05],[.51,.235],[.479,.265],[.51,.296],
    [.51,.495],[.479,.531],[.51,.562],[.51,.752],[.47,.79],[.32,.79],[.28,.75],[.28,.67]];
  const tyreGeo=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),8);
  resources.push(block,wheel,tyreGeo);
  const rows=[];
  const build=(r,id,{boxes,round,tyres,prints,nets})=>{
    const {heading:a,x,z,side}=r,angle=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-a);
    const local=(f,h,l)=>new T.Vector3(f,h,l*side).applyQuaternion(angle).add(new T.Vector3(x,r.base,z));
    const prim=(list,f,h,l,dx,dy,dz,color)=>list.push({m:new T.Matrix4().compose(local(f,h,l),angle,new T.Vector3(dx,dy,dz)),color});
    const box=(f,h,l,dx,dy,dz,color)=>prim(boxes,f,h,l,dx,dy,dz,color);
    const tube=(f,h,l,d,dy,color)=>prim(round,f,h,l,d,dy,d,color);
    const bar=(a,b,w,color)=>{
      const v1=local(...a),v2=local(...b),d=v2.clone().sub(v1);
      boxes.push({color,m:new T.Matrix4().compose(v1.add(v2).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize()),new T.Vector3(w,d.length(),w))});
    };
    const face=(list,f,h,l,w,height,options)=>{
      const left=side===1?1:-1;
      const points=[local(f+left*w/2,h,l),local(f-left*w/2,h,l),local(f-left*w/2,h+height,l),local(f+left*w/2,h+height,l)];
      list.push({points,...options});
    };
    // Occasional sections are on the level below the road. Modest real piers
    // reach the surveyed substrate, not a floating set at world height zero.
    const slab=Math.max(.12,-r.base+.045);
    const deck=(w,d)=>box(0,slab/2,0,w,slab,d,'#808881');
    if(r.kind==='fence'){
      for(let j=0;j<=4;j++){
        const f=-9.8+j*4.9;box(f,1.6,0,.106,3.4,.11,steel);
        bar([f,3.21,0],[f,3.4,-.34],.075,steel);
      }
      box(0,2.73,0,19.7,.06,.07,steel);box(0,.49,0,19.7,.06,.07,steel);
      face(nets,0,.32,-.015,19.6,2.96,{tiling:[20,3]});
    }else if(r.kind==='ad'){
      for(const f of [-3.2,3.2])box(f,.80,0,.15,1.70,.17,steel);
      box(0,1.66,0,8.62,1.27,.13,ink);face(prints,0,1.057,-.078,8.48,1.19,{region:id%2});
    }else if(r.kind==='tyres'){
      deck(8.7,2.05);
      for(let row=0;row<2;row++)for(let j=0;j<8;j++)
        prim(tyres,-3.59+j*1.02,slab,-.48+row*.95,1,1,1,j<2?'#919894':j%3?'#333a3c':'#272d31');
      box(0,slab+.38,-.99,8.2,.17,.045,'#414e54');
    }else if(r.kind==='marshal'){
      deck(3.32,3.1);const y=slab;
      box(0,y+.74,0,3.12,1.46,2.8,'#c9cbba');box(0,y+1.99,0,2.92,1.05,2.65,'#587e89');
      for(const f of [-1.48,0,1.48])box(f,y+1.98,-1.34,.10,1.10,.09,white);
      box(0,y+2.64,0,3.32,.19,3.15,steel);box(0,y+1.27,-1.41,3.11,.16,.04,amber);
      face(prints,0,y+.48,-1.425,2.68,.61,{region:3});
    }else if(r.kind==='lamp'){
      const y=slab;
      tube(0,y/2,0,.69,y,'#7d8580');tube(0,y+4.8,0,.20,9.6,steel);
      bar([0,y+8.85,0],[0,y+9.65,-.78],.13,steel);
      box(0,y+9.59,-.78,1.66,.20,.57,'#454e52');box(0,y+9.48,-.78,1.54,.06,.47,'#e7e2c9');
    }else if(r.kind==='stand'){
      const y=slab;deck(15.85,7.75);
      for(let j=0;j<4;j++){
        const h=.44+j*.52,l=-2.75+j*1.42;
        box(0,y+h*.5,l,15.35,h,1.4,'#717e80');
        for(let block=0;block<3;block++)box(-5.15+5.12*block,y+h+.14,l+.14,4.5,.25,.80,(j+block)%3?'#7e9e9d':'#94a6a7');
      }
      for(const f of [-7.12,-2.38,2.38,7.12]){
        box(f,y+2.8,3.01,.14,5.6,.14,steel);bar([f,y+3.55,3.01],[f,y+5.52,-1.54],.11,steel);
      }
      box(0,y+5.56,.59,15.85,.18,5.9,'#a1afb0');
      // Fixed spectator silhouettes, no animation or per-person materials.
      for(let j=0;j<11;j++){
        const f=-6.9+((j*7)%14),row=(j*13+id)%4;
        const h=y+.69+row*.52,l=-2.61+row*1.42;
        box(f,h+.32,l,.38,.59,.35,[steel,teal,'#a76551','#b6c6bb'][j%4]);tube(f,h+.74,l,.24,.25,'#a38b78');
      }
    }else if(r.kind==='start'){
      const y=slab;deck(6.16,1.32);
      for(const f of [-2.68,2.68])box(f,y+2.5,0,.25,5,.32,steel);
      box(0,y+4.39,0,6.10,1.38,.4,ink);
      face(prints,0,y+3.75,-.213,5.98,1.24,{region:2});
      box(0,y+5.12,0,6.12,.09,.44,teal);
    }
  };
  if(spec&&Math.abs(track.length-spec.length)<.01){
    for(const [i,s,side,offset,base] of spec.rows){
      const p=poseAt(track,s),q=offsetPointAt(track,s,side*offset);
      const r={kind:KITS[i],s,side,offset,base,x:q.x,z:q.y,heading:p.heading};
      r.index=rows.length;rows.push(r);
    }
  }
  const printed=signage(),net=meshWire(),printMat=printedMat(printed,false),netMat=printedMat(net,true);
  resources.push(printed,net,printMat,netMat);
  const summary=[];
  for(const [si,group] of sectors(rows).entries()){
    if(!group.length)continue;
    const bucket={boxes:[],round:[],tyres:[],prints:[],nets:[]},section=[];
    for(const r of group){r.sector=si;build(r,r.index,bucket);}
    for(const [batch,g,name] of [[bucket.boxes,block,'frames'],[bucket.round,wheel,'hardware'],[bucket.tyres,tyreGeo,'tyre-stacks']]){
      if(!batch.length)continue;
      const o=new T.InstancedMesh(g,mat,batch.length);o.name='ag07-kit-'+name+'-'+si;
      batch.forEach((r,i)=>{o.setMatrixAt(i,r.m);o.setColorAt(i,new T.Color(r.color));});
      // Tight sector box includes all transformed instance geometry. Unioning
      // long-radius spheres incrementally would overestimate this bound.
      o.computeBoundingBox();o.boundingSphere=o.boundingBox.getBoundingSphere(new T.Sphere());
      root.add(o);section.push(o);
    }
    for(const [job,m,n] of [[bucket.prints,printMat,'signboards'],[bucket.nets,netMat,'wire']]){
      if(!job.length)continue;
      const o=faces(job,root,m,'ag07-kit-'+n+'-'+si);resources.push(o.geometry);section.push(o);
    }
    summary.push({sites:group.length,draws:section.length,
      bounds:section.map(m=>+((m.boundingSphere??m.geometry.boundingSphere).radius).toFixed(1))});
  }
  scene.add(root);
  const counts=Object.fromEntries(KITS.map(k=>[k,rows.filter(r=>r.kind===k).length]));
  const triangles=root.children.reduce((sum,m)=>sum+m.geometry.index.count/3*(m.isInstancedMesh?m.count:1),0);
  let disposed=false;
  return {stats:{counts,sites:rows,sectors:summary,draws:root.children.length,triangles,textures:2},
    dispose(){if(disposed)return;disposed=true;root.removeFromParent();
      for(const o of root.children)if(o.isInstancedMesh)o.dispose();root.clear();for(const r of resources)r.dispose();}};
}
