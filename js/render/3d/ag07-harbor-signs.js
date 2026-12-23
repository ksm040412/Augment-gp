// Harbor Ring sign faces: one canvas atlas, one mesh. Every name is made up for this game.
import * as THREE from '../../../vendor/three/three.module.js';

export const SIGN_TEXTS=Object.freeze([
  ['AUGMENT GP','#12293a','#36d3cb'],['HARBOR RING','#12293a','#f4a340'],['RACE CONTROL','#22394a','#57d9ce'],['MERIDIAN FREIGHT','#1b4a5a','#f4a340'],
  ['SALTWIND TERMINAL','#c95a2c','#ffe2b0'],['PELAGO MARINA','#17466a','#9fdbe6'],['LANTERN POINT','#a8372c','#ffe2b0'],['BELVISTA','#7c3d2c','#f6cf93'],
  ['VIA DEL PORTO','#305c56','#e9d9a7'],['CAFFE ANCORA','#173a4e','#f2d7a0'],['GELATO','#d0607a','#fff0dc'],['PANETTERIA','#8a5a2c','#ffe9c0'],
  ['LIBRERIA','#2d5a49','#f4e4b8'],['TRATTORIA','#7a2b2b','#ffdfae'],['FIORI','#5b7a3a','#fff3cc'],['MARE ALTA HOTEL','#24435c','#f4d79c'],
  ['>>>','#f7f4ea','#d0392b'],['<<<','#f7f4ea','#d0392b'],['','#4c585e','#5f6b71'],
]);
const COLS=2,ROWS=10,W=512,H=128;
function arrows(g,x,y,left,color){          // three bold chevrons for a corner
  g.fillStyle=color;
  for(let k=0;k<3;k++){
    const a=x+70+k*140,q=(u,v)=>[left?2*x+W-(a+u):a+u,y+v];
    g.beginPath();[[0,20],[52,20],[106,64],[52,108],[0,108],[54,64]].forEach((p,i)=>g[i?'lineTo':'moveTo'](...q(...p)));g.fill();
  }
}
function atlas(renderer){
  const c=document.createElement('canvas');c.width=COLS*W;c.height=ROWS*H;const g=c.getContext('2d');
  SIGN_TEXTS.forEach(([text,back,edge],i)=>{
    const x=i%COLS*W,y=Math.floor(i/COLS)*H;
    g.fillStyle=back;g.fillRect(x,y,W,H);g.fillStyle=edge;g.fillRect(x+8,y+9,W-16,5);g.fillRect(x+8,y+H-14,W-16,5);
    if(/^[<>]+$/.test(text)){arrows(g,x,y,text[0]==='<',edge);return;}
    g.fillStyle='#fdf8ea';g.textAlign='center';g.textBaseline='middle';g.font='900 74px system-ui, sans-serif';g.fillText(text,x+W/2,y+H/2+4,W-46);
  });
  const t=new THREE.CanvasTexture(c);t.name='AG07 Harbor sign faces';t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
// SIGNS [x, height of the centre, z, yaw of the front, width, height, text]
export function installSigns({renderer},SIGNS){
  if(!SIGNS.length)return null;
  const pos=[],uv=[],idx=[],e=2/(COLS*W),f=2/(ROWS*H);
  for(const [x,y,z,yaw,w,h,text] of SIGNS){
    const at=pos.length/3,ux=Math.sin(yaw)*w/2,uz=-Math.cos(yaw)*w/2,u0=text%COLS/COLS,v1=1-Math.floor(text/COLS)/ROWS;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){pos.push(x+ux*a,y+b*h/2,z+uz*a);uv.push(a<0?u0+e:u0+1/COLS-e,b<0?v1-1/ROWS+f:v1-f);}
    idx.push(at,at+1,at+2,at,at+2,at+3);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(idx);geometry.computeBoundingSphere();
  const material=new THREE.MeshBasicMaterial({map:atlas(renderer),side:THREE.FrontSide}),mesh=new THREE.Mesh(geometry,material);mesh.name='ag07-harbor-signs';mesh.matrixAutoUpdate=false;
  return {mesh,dispose(){mesh.removeFromParent();geometry.dispose();material.map.dispose();material.dispose();}};
}
