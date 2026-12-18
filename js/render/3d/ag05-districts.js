// AG05-only Harbor Ring districts. Original Harbor Ring Blender + AG04 remain
// the structural base; no route, surface height, contacts, rules, or timers are edited.
import * as THREE from '../../../vendor/three/three.module.js';
import { poseAt, project } from '../../sim/track.js';
import { offsetPointAt } from './track-geometry.js';
import { AG05_MODELS } from './ag05-district-models.js';

export const AG05_DISTRICTS=Object.freeze([
  {id:'main',s:[-95,105],view:24,name:'Augment Start'},
  {id:'paddock',s:[105,248],view:161,name:'Team Paddock'},
  {id:'terminal',s:[248,520],view:342,name:'Meridian Freight'},
  {id:'port',s:[520,777],view:645,name:'Saltwind Straight'},
  {id:'hairpin',s:[777,1134],view:912,exitView:1038,name:'Lantern Hairpin'},
  {id:'marina',s:[1134,1654],view:1420,name:'Pelago Marina'},
  {id:'city',s:[1654,2207],view:1846,returnView:2134,name:'Belvista / Return'},
].map(r=>Object.freeze({...r,s:Object.freeze(r.s)})));

const COLOR={iron:0x728a94,light:0xa1b5bb,shadow:0x445862,deep:0x2e4248,
  concrete:0x9caba6,deck:0xae9f82,end:0xe0d6bb,ivory:0xf5ece0,blue:0x477d8b,
  glass:0x558d9c,aqua:0x1caeaa,red:0xcd755b,gold:0xc8a057,dark:0x28383f,
  rubber:0x323e42,green:0x5e805d,dry:0x89a060,yellow:0xdfb66f,
};
const C=COLOR, TAU=Math.PI*2, TILE=102;
const corp=[
  ['AUGMENT GP','#142937','#31d6ce','#f0eeec'],
  ['HARBOR RING','#173747','#85d7dc','#f0eee6'],
  ['RACE CONTROL','#263f4e','#57d9ce','#edf7f3'],
  ['TEAM PADDOCK','#203a47','#64d1bf','#faf3e8'],
  ['MERIDIAN FREIGHT','#1d4552','#47b6b7','#f0e9da'],
  ['SALTWIND TERMINAL','#244b50','#eac377','#fbfbef'],
  ['CORSA STRADA','#773e31','#f2b470','#fff4d9'],
  ['VANTA TYRES','#2f344b','#8e91cc','#eeeaf2'],
  ['RIMA ENERGY','#173f3e','#91d2a7','#f6f5df'],
  ['PELAGO MARINA','#225163','#87c3d0','#fbf1dd'],
  ['BELVISTA','#463c45','#e6b58f','#ffefdb'],
  ['LANTERN HAIRPIN','#274751','#ffc170','#fff1d9'],
  ['150','#e9e9dd','#314d52','#253c43'],
  ['50','#e9e9dd','#314d52','#253c43'],
  ['↱','#2a474c','#79d0bf','#f7ead3'],
  ['MARSHAL 02','#3e5254','#deaa62','#f1ead9'],
  ['FAN VILLAGE','#264551','#e0b57b','#f8f4e2'],
  ['T01  /  TORQ','#414964','#919ddb','#f9f2ed'],
  ['T02  /  NEREO','#354c4c','#81bdab','#f9f2ed'],
  ['T03  /  AZUR','#284352','#5eb2ce','#f9f2ed'],
  ['T04  /  SOLARA','#59404c','#eea36c','#f9f2ed'],
  ['T05  /  VIA','#5b5657','#aab7bc','#f9f2ed'],
  ['T06  /  VESPRO','#375751','#c4d28f','#f9f2ed'],
  ['T07  /  VOLTA','#4d4d52','#e0b96c','#f9f2ed'],
  ['AG  /  WORKS','#233b43','#25ccb8','#f9f2ed'],
  ['M area  /  4','#355360','#8fc6bd','#f9f4e2'],
  ['248','#30616a','#c5d7c9','#fbf5e0'],
  ['SAFETY ACCESS','#3b4e54','#e0be85','#f1efe2'],
  ['MARE ALTA HOTEL','#405964','#a1c0c0','#fcf3e0'],
  ['P1','#36515e','#dbc489','#f4f1e0'],
  ['VIA DEL PORTO','#72534b','#d1a477','#fcf0d9'],
  ['AUGMENT GP','#233947','#63d9ce','#eeeade'],
];
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const point=(track,s,u)=>{
  const p=poseAt(track,s),q=offsetPointAt(track,s,u);
  return {x:q.x,z:q.y,a:p.heading,w:p.halfWidth};
};
const rot=(x,z,a)=>[x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)];
const geom=(p,a)=>{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  if(a?.uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(a.uv,2));
  if(a?.color)g.setAttribute('color',new THREE.Float32BufferAttribute(a.color,3));
  g.computeVertexNormals();g.computeBoundingSphere();
  return g;
};
function atlas(renderer){
  const c=document.createElement('canvas');c.width=2048;c.height=1024;
  const ctx=c.getContext('2d');
  for(const [i,[text,bg,edge,ink]] of corp.entries()){
    const x=i%4*512,y=Math.floor(i/4)*128;
    ctx.fillStyle=bg;ctx.fillRect(x,y,512,128);
    ctx.fillStyle=edge;ctx.fillRect(x+12,y+11,16,106);ctx.fillRect(x+37,y+11,457,4);
    ctx.fillStyle=edge;ctx.fillRect(x+37,y+112,457,4);
    for(let j=0;j<4;j++)ctx.fillRect(x+456+9*(j%2),y+43+12*Math.floor(j/2),8,9);
    ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=(i<=1?'italic ':'')+'900 '+(i>=12&&i<=14?91:i===0?65:58)+'px system-ui, sans-serif';
    ctx.fillText(text,x+245,y+66,403);
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}

function meshFabric(renderer){
  const c=document.createElement('canvas');c.width=c.height=64;
  const ctx=c.getContext('2d');
  ctx.strokeStyle='#74909b';ctx.lineWidth=2.65;
  ctx.beginPath();ctx.moveTo(-1,-1);ctx.lineTo(65,65);
  ctx.moveTo(-1,65);ctx.lineTo(65,-1);ctx.stroke();
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.anisotropy=Math.min(6,renderer.capabilities.getMaxAnisotropy());
  const m=new THREE.MeshBasicMaterial({map:t,side:THREE.DoubleSide,depthWrite:false,opacity:.87,transparent:true,forceSinglePass:true});
  m.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying float netDepth;')
      .replace('#include <project_vertex>','#include <project_vertex>\nnetDepth=-mvPosition.z;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float netDepth;')
      .replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.a*=1.0-smoothstep(50.,145.,netDepth);\nif(diffuseColor.a<0.028) discard;');
  };
  // Glass/water stay below the fence layer; the shared 3D HUD remains separate.
  return m;
}
function builder(renderer,track,scene){
  const group=new THREE.Group();group.name='ag05-harbor-seven-districts';
  const primary=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.12,side:THREE.DoubleSide});
  const billboard=new THREE.MeshBasicMaterial({map:atlas(renderer),side:THREE.FrontSide});
  const fabric=meshFabric(renderer);
  const bins=new Map(), cache=new Map(), ctr={primitives:0,tiles:0,triangles:0,excluded:0,minClearance:Infinity};
  const shadeCasters=[],coastPoints=[];
  const tile=(x,z,key='scenery')=>{
    const k=key+':'+Math.floor((x+TILE/2)/TILE)+':'+Math.floor((z+TILE/2)/TILE);
    let b=bins.get(k);if(!b){b={key,p:[],u:[],c:[]};bins.set(k,b);}return b;
  };
  function safe(x,z,pad=.54){
    const id=x.toFixed(3)+':'+z.toFixed(3);
    let clearance=cache.get(id);
    if(clearance===undefined){const p=project(track,x,z);clearance=Math.abs(p.lateral)-p.halfWidth-track.grass;cache.set(id,clearance);}
    return clearance>=pad ? clearance : -1;
  }
  function envelope(x,z,w,d,a,pad=.54){
    let min=Infinity;
    for(let ix=-1;ix<=1;ix++)for(let iz=-1;iz<=1;iz++){
      const q=rot(ix*w*.5,iz*d*.5,a),m=safe(x+q[0],z+q[1],pad);
      if(m<0)return false;min=Math.min(min,m);
    }
    ctr.minClearance=Math.min(ctr.minClearance,min);return true;
  }
  const rgb=new THREE.Color();
  function put(b,v,f,tint,uv){
    for(let i=1;i+1<f.length;i++){
      for(const j of [0,i,i+1]){
        const k=f[j];b.p.push(...v[k]);
        if(uv)b.u.push(...uv[k]);
        else{rgb.setHex(tint);b.c.push(rgb.r,rgb.g,rgb.b);}
      }
    }
  }
  function box(x,y,z,w,h,d,col,a=0,check=true){
    if(check&&!envelope(x,z,w,d,a)){ctr.excluded++;return false;}
    const vv=[];
    for(const [dx,dy,dz] of [[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]){
      const q=rot(dx*w,dz*d,a);vv.push([x+q[0],y+dy*h,z+q[1]]);
    }
    const b=tile(x,z);
    const base=new THREE.Color(col);
    for(const [j,f] of [[0,[0,3,2,1]],[1,[4,5,6,7]],[2,[0,4,7,3]],[3,[1,2,6,5]],[4,[3,7,6,2]],[5,[0,1,5,4]]]){
      // Facet AO/contrast, baked by face; stock artificial ground shadow is not required.
      put(b,vv,f,base.clone().multiplyScalar([.84,.94,.73,.89,1.12,.54][j]).getHex());
    }
    ctr.primitives++;return true;
  }
  function model(kind,x,y,z,a=0,s=[1,1,1],ink,low=false){
    const [v,f,c]=AG05_MODELS[kind];
    let maxX=0,maxZ=0;
    for(const p of v){maxX=Math.max(maxX,Math.abs(p[0]));maxZ=Math.max(maxZ,Math.abs(p[2]));}
    if(!envelope(x,z,maxX*2*s[0],maxZ*2*s[2],a)){ctr.excluded++;return false;}
    const vv=v.map(p=>{const q=rot(p[0]*s[0],p[2]*s[2],a);return [x+q[0],y+p[1]*s[1],z+q[1]];});
    const bin=tile(x,z);
    for(let i=0;i<f.length;i++){
      if(low&&kind.startsWith('stack_')&&i>=6){
        // Preserve the full corrugated silhouette, corner braces and lock bar
        // proximity at foreground locations; bulk-yard stacks farther from the
        // road retain arranged ribs as coloured outward faces, not tiny boxes.
        if(i<156?(i%6!==(i<84?0:1)&&i%6!==4):i%6!==3)continue;
      }
      put(bin,vv,f[i],ink&&c[i]===0xeeeeee?ink:c[i]);
    }
    ctr.primitives++;return true;
  }
  function beam(a,b,w,col){
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],L=Math.hypot(dx,dy,dz);
    if(L<.001)return false;
    const v0=new THREE.Vector3(...a),v1=new THREE.Vector3(...b),up=v1.clone().sub(v0).normalize();
    const u=up.clone().cross(Math.abs(up.y)>.96?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0)).normalize().multiplyScalar(w*.5);
    const v=up.clone().cross(u);
    const vv=[];
    for(const p of [v0,v1])for(const [i,j] of [[-1,-1],[1,-1],[1,1],[-1,1]])vv.push(p.clone().addScaledVector(u,i).addScaledVector(v,j).toArray());
    if(!vv.every(p=>safe(p[0],p[2])>=0)){ctr.excluded++;return false;}
    const t=tile((a[0]+b[0])/2,(a[2]+b[2])/2);
    for(const f of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]])put(t,vv,f,col);
    ctr.primitives++;return true;
  }
  function sign(trackS,u,y,w,h,id,fu=.03){
    const p=point(track,trackS,u),a=p.a+fu;
    const left=rot(0,-w*.5,a),right=rot(0,w*.5,a);
    if(!envelope(p.x,p.z,.16,w,a,.65))return;
    const b=tile(p.x,p.z,'signs');
    const xyz=[[p.x+left[0],y-h/2,p.z+left[1]],[p.x+right[0],y-h/2,p.z+right[1]],[p.x+right[0],y+h/2,p.z+right[1]],[p.x+left[0],y+h/2,p.z+left[1]]];
    const l=id%4/4+.002,r=l+.246,top=1-Math.floor(id/4)/8-.002,bot=top-.121;
    put(b,xyz,[0,1,2,3],null,[[l,bot],[r,bot],[r,top],[l,top]]);
  }
  function signXYZ(x,z,y,w,h,id,a=-Math.PI/2){
    const left=rot(0,-w*.5,a),right=rot(0,w*.5,a);
    if(!envelope(x,z,.13,w,a,.65))return;
    const b=tile(x,z,'signs');
    const xyz=[[x+left[0],y-h/2,z+left[1]],[x+right[0],y-h/2,z+right[1]],[x+right[0],y+h/2,z+right[1]],[x+left[0],y+h/2,z+left[1]]];
    const l=id%4/4+.002,r=l+.246,top=1-Math.floor(id/4)/8-.002,bot=top-.121;
    put(b,xyz,[0,1,2,3],null,[[l,bot],[r,bot],[r,top],[l,top]]);
  }
  function net(vv,s0,s1){
    if(!vv.every(p=>safe(p[0],p[2])>=0))return;
    const b=tile((vv[0][0]+vv[1][0])/2,(vv[0][2]+vv[1][2])/2,'mesh');
    put(b,vv,[0,1,2,3],null,[[s0*.97,0],[s1*.97,0],[s1*.97,2.10],[s0*.97,2.10]]);
  }
  function finish(){
    for(const [id,b] of bins){
      const g=geom(b.p,b.key==='scenery'?{color:b.c}:{uv:b.u});
      const m=new THREE.Mesh(g,b.key==='scenery'?primary:b.key==='signs'?billboard:fabric);
      m.name='ag05-'+id;m.renderOrder=b.key==='mesh'?2:0;group.add(m);
      ctr.triangles+=b.p.length/9;
    }
    ctr.tiles=bins.size;
    scene.add(group);
    return {group,stats:Object.freeze({...ctr,territories:AG05_DISTRICTS.length,shadeCasters:shadeCasters.length,coastPoints:coastPoints.length}),
      shadeCasters,coastPoints};
  }
  return {box,model,beam,sign,signXYZ,net,finish,shadeCasters,coastPoints};
}
function anchors(track,s,side,off=0){
  const p=poseAt(track,s);return side*(p.halfWidth+track.grass+off);
}
function board(track,b,s,side,id,w=4.8,h=1.41,extra=5.5){
  const u=anchors(track,s,side,Math.max(extra,.62+w/2));
  const p=point(track,s,u),a=p.a;
  const back=point(track,s+.113,u);
  b.box(back.x,1.17,back.z,.227,h,w,C.dark,a);
  b.sign(s-.016,u,1.17,w*.94,h*.91,id,0);
  b.box(back.x,-.33,back.z,.23,2.20,.30,C.iron,a);
}
function rails(track,b,from,to,side,fenced=false){
  const extra=1.23;
  for(let s=from;s<to-.1;s+=5.4){
    const end=Math.min(to,s+5.4),m=(s+end)/2;
    const p=point(track,s,anchors(track,s,side,extra)),q=point(track,end,anchors(track,end,side,extra)),v=point(track,m,anchors(track,m,side,extra));
    for(const y of [.42,.73,1.03])b.box(v.x,y,v.z,Math.hypot(p.x-q.x,p.z-q.z)+.07,.138,.118,y>.8?C.light:C.iron,Math.atan2(q.z-p.z,q.x-p.x));
    b.box(p.x,.44,p.z,.12,.98,.23,C.shadow,p.a);
    b.box(p.x,1.031,p.z,.157,.14,.16,C.deep,p.a);
    if(fenced){
      const e=.36;
      const near=point(track,s,anchors(track,s,side,extra+e)),far=point(track,end,anchors(track,end,side,extra+e)),
        topA=point(track,s,anchors(track,s,side,extra-.46)),topB=point(track,end,anchors(track,end,side,extra-.46));
      b.beam([near.x,.04,near.z],[near.x,2.94,near.z],.093,C.iron);
      b.beam([near.x,2.90,near.z],[topA.x,3.43,topA.z],.081,C.light);
      b.net([[near.x,1.08,near.z],[far.x,1.08,far.z],[far.x,2.90,far.z],[near.x,2.90,near.z]],s,end);
      b.net([[near.x,2.90,near.z],[far.x,2.90,far.z],[topB.x,3.43,topB.z],[topA.x,3.43,topA.z]],s,end);
    }
  }
}
function stand(track,b,s,side,length=43,insideOpen=false){
  const u=anchors(track,s,side,insideOpen?15:11.6),p=point(track,s,u),a=p.a;
  function loc(dx,dz){const q=rot(dx,dz*side,a);return [p.x+q[0],p.z+q[1]];}
  function piece(dx,y,dz,w,h,d,c){const q=loc(dx,dz);return b.box(q[0],y,q[1],w,h,d,c,a);}
  piece(0,-.30,-.5,length+8,1.1,16,C.concrete);
  for(let i=0;i<5;i++){
    piece(0,.39+i*.53,-5+1.32*i,length,.84+i*.86,1.33,i%2?C.concrete:C.end);
    piece(0, .83+i*.97,-5+1.32*i,length,.18,.68,i%2?C.blue:C.iron);
  }
  for(const dx of [-length*.46,-length*.15,length*.15,length*.46]){
    piece(dx,2.65,4.6,.25,5.39,.29,C.shadow);
    const at=loc(dx,5),end=loc(dx,-6);
    b.beam([at[0],5.25,at[1]],[end[0],6.75,end[1]],.24,C.iron);
    piece(dx,-.03,4.6,.72,.32,.72,C.concrete);
  }
  piece(0,5.98,.14,length+2,.29,13.63,C.ivory);
  piece(0,6.03,-6.6,length+2,.27,.27,C.aqua);
  piece(0,6.12,-.7,length,.105,.15,C.shadow);
  const r=rng(Math.round(s)*301+97);
  for(let i=0;i<58;i++){
    const row=i%5,dx=(r()-.5)*(length-2.2);
    if(Math.abs(Math.abs(dx)-length*.15)<1.1)continue;
    const q=loc(dx,-5+1.32*row);
    b.model('person',q[0],.91+row*.97,q[1],a-Math.PI/2*side,[1,.83+r()*.22,1],[C.red,C.aqua,C.yellow,C.shadow,0xc7c1b6,0x776588][(r()*6)|0]);
  }
  b.shadeCasters.push({x:p.x,z:p.z,width:length+2,depth:13.53,height:5.94,yaw:-a});
}
function mainAndPit(track,b){
  for(const [s,side] of [[29,-1],[76,-1]]){ // Existing grandstand row, show façade exits/backstage.
    const p=point(track,s,side*42);
    b.box(p.x,1.10,p.z,19,2.52,2.4,C.deep,p.a);
    for(let n=-3;n<=3;n++){const x=p.x+n*2.43;b.box(x,1.41,p.z+.61,1.63,2.79,.08,n%2?C.ivory:C.end);}
    b.signXYZ(p.x,p.z+1.24,2.76,9.2,1.43,16,-Math.PI/2);
  }
  // A lower podium, tall scoreboard and neutral flags stand beyond the runoff.
  const t=point(track,126,-29);
  b.box(t.x,1.2,t.z,9.1,3.1,6.0,C.concrete,t.a);
  b.box(t.x,3.1,t.z,9.7,.26,6.3,C.aqua,t.a);
  b.box(t.x+.05,4.68,t.z,1.58,2.58,10.8,C.deep,t.a);
  b.sign(125.20,-29,4.83,10.2,2.33,2);
  for(let i=0;i<9;i++){
    const x=-16+i*11,z=-27.0-(i%2)*2.7;
    b.model('lamp',x,-.34,z,Math.PI*.9,[.9,.87,.9]);
    const u=x+2.1;
    b.beam([u,-.3,z],[u,6.69,z],.06,C.iron);
    b.box(u+.61,6.04,z,1.25,.81,.065,[C.aqua,C.red,C.yellow][i%3],i%2?.14:-.12);
  }
  // Authentic paddock aprons (north edge of existing original paved piers).
  for(let i=0;i<8;i++){
    const x=156+i*11.4,z=44.0+(i%2)*.19,accent=[C.aqua,C.red,C.aqua,C.red,C.blue,C.gold,C.green,C.shadow][i];
    b.box(x,1.67,z,10.42,4.07,8.8,C.concrete);
    b.box(x,1.31,z-4.422,8.96,3.18,.057,i%3===0?C.dark:C.shadow);
    for(let k=0;k<7;k++)if(i%3!==0)b.box(x,.11+k*.37,z-4.472,8.84,.062,.063,C.iron);
    b.box(x,3.85,z-1.25,10.8,.27,8.1,accent);
    b.box(x,4.56,z+1.56,10.37,1.11,4.25,C.glass);
    for(let k=-3;k<=3;k++)b.box(x+k*1.42,4.58,z-.56,.095,1.10,.12,C.deep);
    b.signXYZ(x,z-4.52,3.36,8.48,1.21,17+i);
    for(let j=0;j<3;j++)b.box(x-3.7+j*.34,.31,z-5.09,.28,1.04,.61,j?C.rubber:accent);
    if(i%2)b.model('person',x+3.45,-.31,z-6.41,0,[1,1,1],accent);
  }
  for(const [kind,x,z,a] of [['medic_van',148,28,.1],['safety_truck',206,29,Math.PI],['port_truck',225,53,.21]])b.model(kind,x,-.31,z,a);
  for(let i=0;i<5;i++)b.box(144+i*18,.07,25.4,10.5,.72,.57,C.concrete);
  b.shadeCasters.push({x:193,z:43,width:88,depth:9,height:5.08,yaw:0});
  board(track,b,132,1,3,4.9,1.35,6.5);
}
function terminal(track,b){
  const r=rng(611703),stacks=['stack_blue','stack_terra','stack_sand','stack_green'];
  // Forward carved faces to contrast the more distant original crane-yard.
  for(const [x,z,n] of [[267,-30,3],[313,-29,4],[371,-33,4],[439,-31,5],[491,-40,3]]){
    for(let i=0;i<n;i++){
      const at=x+(i%2)*13.01,az=z-Math.floor(i/2)*3.09,rows=(r()*2|0)+1;
      for(let j=0;j<rows;j++)b.model(stacks[(r()*4)|0],at,-.35+2.56*j,az,i%5===0?.032:0,[1,1,1],null,az<-31||j>0);
    }
    b.model('lamp',x+7.6,-.35,z+2.5,0,[1,1.42,1]);
  }
  for(const [kind,x,z,a] of [['port_truck',251,-25,.0],['forklift',294,-26,.14],['port_truck',345,-25,Math.PI],['forklift',419,-26,-.2],['port_truck',467,-26,.15],['forklift',504,-30,0]])b.model(kind,x,-.36,z,a);
  for(const s of [253,357,450])board(track,b,s,-1,4,6.7,1.6,5.5);
  for(const [x,z] of [[268,-45],[390,-45],[512,-59]]){
    b.box(x,2.9,z,32,6.51,12,C.deep);
    b.box(x,6.3,z,33,.40,13.3,C.blue);
    for(let i=-3;i<=3;i++){
      b.box(x+i*4.28,2.2,z+6.03,3.26,4.2,.075,C.iron);
      b.box(x+i*4.28,5.44,z+6.04,3.40,.65,.08,C.glass);
    }
    b.signXYZ(x,z+6.10,4.85,9.2,1.16,4,Math.PI/2);
  }
  for(const a of [245,359,478]){
    for(let n=0;n<8;n++)b.box(a+n*1.15,-.351,-22.5,1.04,.017,.064,C.yellow,.57);
  }
}
function port(track,b){
  // Existing left dock ends near x665. Both new extending piers are founded
  // from below sea level; the right shore remains mostly open to the bay.
  for(const [s,L] of [[581,78],[694,86],[761,42]]){
    const p=point(track,s,-24.6);
    b.box(p.x,-.86,p.z,L,1.13,10.30,C.concrete,p.a);
    b.box(p.x,-.27,p.z,L,.23,9.62,C.deck,p.a);
    for(const dx of [-L*.43,-L*.13,L*.18,L*.43]){
      b.model('lamp',p.x+dx,-.17,p.z+1.88,0,[1,1.16,1]);
      b.model('bollard',p.x+dx,-.17,p.z-4.22);
    }
  }
  for(let i=0;i<9;i++){
    const x=649+i*10.2,z=-35.5-i*2.63;
    b.box(x,-.68,z,10.82,1.8,4.96,C.iron,-.246);
    b.box(x,.42,z,10.82,.45,3.50,C.concrete,-.246);
  }
  // Actual separate water north/south of canonical outside-wall envelopes.
  for(const [x,z,a,mul] of [[682,-112,.04,[2.15,2.3,1.75]],[759,-82,-.24,[1.50,1.4,1.42]]]){
    if(b.model('yacht',x,-.30,z,a,mul))b.coastPoints.push({x,z,radius:15*mul[0],longitudinal:a});
  }
  for(const [x,z] of [[706,-76],[740,-91],[787,-104],[777,41],[690,56],[622,46]])b.box(x,-.33,z,.92,1.47,1.04,C.red,.62);
  for(const [s,id] of [[521,5],[566,8],[633,6],[708,7],[744,5]])board(track,b,s,s===633?1:-1,id,5.5,1.48,5.9);
}
function hairpin(track,b){
  // Existing 300 / 200 / 100 official signs are untouched. Supplemental
  // 150 and 50 m signs refer to the same measured s900. No guessed apex datum.
  board(track,b,750,1,12,2.4,1.5,4.7);
  board(track,b,850,1,13,2.4,1.5,4.7);
  board(track,b,857,-1,11,5.4,1.47,6);
  for(const s of [902,923,951,1005])board(track,b,s,-1,14,2.13,1.38,4.4);
  const m=point(track,925,anchors(track,925,-1,9.4));
  b.box(m.x,-.82,m.z,14,1.55,9,C.concrete,m.a);
  b.box(m.x,1.22,m.z,4.8,2.8,3.1,C.ivory,m.a);
  b.box(m.x,2.85,m.z,5.3,.36,3.5,C.red,m.a);
  b.box(m.x,1.92,m.z,4.8,.88,3.16,C.glass,m.a);
  b.sign(924,-25.75,2.2,3.06,1.08,15);
  for(let s=952;s<1014;s+=4.13){
    const p=point(track,s,anchors(track,s,-1,2.31));
    for(let j=0;j<3;j++)b.box(p.x,.24+j*.47,p.z,3.82,.42,1.31,j===2?C.shadow:C.rubber,p.a);
    b.box(p.x,.37,p.z,3.79,.12,1.49,C.yellow,p.a);
  }
  stand(track,b,1028,-1,39.4);
  const q=point(track,1081,anchors(track,1081,-1,9.2));
  b.box(q.x,-.69,q.z,13,1.4,8.5,C.concrete,q.a);
  for(const [dx,dz] of [[-2,-2],[2,-2],[2,2],[-2,2]]){
    const j=rot(dx,dz,q.a);b.beam([q.x+j[0],-.18,q.z+j[1]],[q.x+j[0]*.56,8.29,q.z+j[1]*.56],.22,C.iron);
  }
  b.box(q.x,8.22,q.z,4.71,.72,3.86,C.dark,q.a);
  b.box(q.x,9.18,q.z,4.12,1.1,3.36,C.glass,q.a);
  b.box(q.x,9.87,q.z,4.99,.30,4.12,C.gold,q.a);
  b.shadeCasters.push({x:q.x,z:q.z,width:4.7,depth:3.97,height:8.3,yaw:-q.a});
}
function marine(track,b){
  const r=rng(192881);
  for(const [s,length] of [[1159,44],[1239,55],[1326,52],[1416,67],[1502,55],[1578,59],[1635,37]]){
    const u=anchors(track,s,-1,10.4),p=point(track,s,u);
    // Short quays line the inner bay even where the old native 5m apron ends.
    b.box(p.x,-.72,p.z,length,1.44,7.5,C.end,p.a);
    b.box(p.x,.02,p.z,length,.12,6.86,C.deck,p.a);
    for(let i=-2;i<=2;i++){
      const k=rot(i*length/5,1.78,p.a);
      b.model(i%2===0?'palm'+((r()*3)|0):'lamp',p.x+k[0],.08,p.z+k[1],r()*TAU,[.72,.82,.72]);
    }
    for(const d of [-.38,0,.38]){
      const landing=rot(length*d,-4.16,p.a);
      b.model('bollard',p.x+landing[0],-.05,p.z+landing[1]);
    }
    if(s!==1635){
      const v=point(track,s,anchors(track,s,-1,24));
      b.box(v.x,-.42,v.z,8.5,.53,28.44,C.iron,p.a);
      b.box(v.x,-.10,v.z,8.05,.23,28,C.deck,p.a);
      for(let k=-1;k<=1;k++){
        const a=rot(k*2.3,-12,p.a);
        b.model('bollard',v.x+a[0],.014,v.z+a[1]);
      }
      const boats=s===1159?1:2;
      for(let i=0;i<boats;i++){
        const d=rot(i===0?8.1:-8.3,-7.6,p.a);
        if(b.model(i%2===0&&s%2===1?'sloop':'yacht',v.x+d[0],-.38,v.z+d[1],p.a+Math.PI*.51,[.93+ r()*.18,.9,.87])){
          b.coastPoints.push({x:v.x+d[0],z:v.z+d[1],radius:9,longitudinal:p.a+1.6});
        }
      }
    }
  }
  for(const [s,id] of [[1174,9],[1312,25],[1450,9],[1594,9]])board(track,b,s,-1,id,6,1.31,7);
  const t=point(track,1517,anchors(track,1517,-1,19));
  b.box(t.x,-.55,t.z,19,1.50,14.8,C.concrete,t.a);
  for(let y=1;y<13;y+=1.45)b.box(t.x,y,t.z,4.0-y*.11,1.44,4.0-y*.11,(y/.7|0)%2?C.ivory:C.red,t.a+.44);
  b.box(t.x,13.1,t.z,3.19,1.64,3.19,C.glass,t.a+.44);
  b.box(t.x,14.06,t.z,4.10,.29,4.10,C.red,t.a+.44);
}
function city(track,b){
  const r=rng(15014);
  for(const [from,to] of [[1669,1813],[1834,2004],[2024,2179]]){
    for(let s=from+k0(from);s<to;s+=23+(r()*7|0)){
      const side=1,u=anchors(track,s,side,15.8+r()*5.8),p=point(track,s,u),a=p.a;
      const wide=14.3+r()*7.8,depth=9.47+r()*4.51,floor=2+(r()*5|0),height=2.8+floor*2.81;
      const col=[C.ivory,C.red,0xb8c6b0,0xb3bfbd,C.end,C.blue][(r()*6)|0];
      b.box(p.x,-1.06,p.z,wide+3.7,2.1,depth+3.5,C.concrete,a);
      b.box(p.x,1.44,p.z,wide+1.1,2.91,depth+1.31,C.concrete,a);
      b.box(p.x,1.5+height/2,p.z,wide,height,depth,col,a);
      const roof=2.96+height;
      b.box(p.x,roof,p.z,wide+.35,.36,depth+.37,s%2?C.red:C.deep,a);
      b.box(p.x,roof+1.23,p.z,wide*.42,2.11,depth*.51,s%2?C.ivory:C.blue,a);
      for(let j=0;j<floor;j++){
        const v=rot(0,-depth/2-.07,a);
        b.box(p.x+v[0],3.84+j*2.38,p.z+v[1],wide*.85,1.59,.08,C.glass,a);
        b.box(p.x+v[0],3.02+j*2.38,p.z+v[1],wide*.96,.17,.64,C.ivory,a);
      }
      for(let n=-2;n<=2;n++){
        const v=rot(wide*.17*n,-depth/2-.18,a);
        b.box(p.x+v[0],height/2+2.88,p.z+v[1],.11,height-.8,.07,C.end,a);
      }
      const j0=rot(0,-depth/2-.38,a);
      b.signXYZ(p.x+j0[0],p.z+j0[1],2.76,wide*.70,1.43,s%4===0?28:30,a-Math.PI/2);
      if(s%4<2)b.shadeCasters.push({x:p.x,z:p.z,width:wide,depth,height:roof,yaw:-a});
    }
  }
  function k0(s){return s%4;}
  for(let s=1657;s<2187;s+=27.4){
    const p=point(track,s,anchors(track,s,1,5.88));
    b.box(p.x,-.78,p.z,21.6,1.52,4.25,C.concrete,p.a);
    b.box(p.x,.01,p.z,21.62,.18,3.75,C.deck,p.a);
    if(s%2<1)b.model('lamp',p.x,.10,p.z,p.a);
    else b.model('palm'+((r()*3)|0),p.x,.08,p.z,p.a,[.56,.77,.56]);
  }
  for(const [s,sg] of [[1705,10],[1823,6],[1967,28],[2105,30],[2164,1]])board(track,b,s,1,sg,5.24,1.32,7.1);
  for(const [s,side,kind] of [[1720,1,'safety_truck'],[1901,1,'port_truck'],[2168,1,'medic_van']]){
    const t=point(track,s,anchors(track,s,side,23));
    b.box(t.x,-.58,t.z,12,1.18,5.72,C.concrete,t.a);
    b.model(kind,t.x,.023,t.z,t.a,[.87,.93,.88]);
  }
  stand(track,b,2181,1,36.4);
}

export function installAG05Districts({renderer,scene,track,meshes,ag04Landscape}){
  if(!meshes?.asphalt?.geometry||!meshes?.wall?.geometry)throw new Error('AG05 requires canonical Harbor mesh data');
  if(Math.abs(track.length-2302.399898)>.05||track.count!==1151)throw new Error('AG05 Harbor art must not attach to another course');
  const b=builder(renderer,track,scene);
  mainAndPit(track,b);terminal(track,b);port(track,b);hairpin(track,b);marine(track,b);city(track,b);
  // Intentional openings support bay views/marshal gates. Preserve existing
  // AG04 near-grid north/south fences and join without doubling them.
  for(const [from,to,side,net] of [
    [228,370,-1,true],[375,521,-1,true],[528,705,-1,true],[710,839,-1,true],
    [842,910,-1,true],[911,951,-1,true],[1016,1130,-1,false],
    [231,300,1,false],[375,455,1,false],[516,554,1,false],[605,638,1,false],[721,768,1,false],[812,834,1,false],
    [850,896,1,false],[908,1069,1,false],[1091,1166,1,false],[1171,1242,1,false],
    [1138,1285,-1,false],[1290,1426,-1,false],[1431,1606,-1,false],[1615,1839,-1,false],
    [1659,1855,1,true],[1861,2050,1,true],[2056,2196,1,true],[2201,2204,1,true],
    [1850,1957,-1,false],[1993,2089,-1,false],[2118,2203,-1,false],
  ])rails(track,b,from,to,side,net);
  const result=b.finish();
  result.preservedAG04=Boolean(ag04Landscape?.group??scene.getObjectByName('ag04-waterfront-details'));
  return result;
}
