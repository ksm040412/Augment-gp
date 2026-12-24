// Distance from the course centre line to the walls (plain numbers, no Three.js). Harbor Ring's
// baker and test use it. Ridge Park's own ground is in ag07-ridge-land.js.
import {WALL} from './track-geometry.js';
const mix=(a,b,t)=>a+(b-a)*t;
// Distance from the course centre line minus the outer face of its wall.
export function wallClearance(track){
  const step=2,cell=40,grid=new Map(),key=(i,j)=>i*4096+j;
  for(let k=0;k<track.count;k+=step){const c=key(Math.floor(track.xs[k]/cell),Math.floor(track.ys[k]/cell));if(!grid.has(c))grid.set(c,[]);grid.get(c).push(k);}
  return (x,z,limit=200)=>{
    const I=Math.floor(x/cell),J=Math.floor(z/cell);let best=limit;
    for(let r=0;r<=Math.ceil(limit/cell)+1&&(r-1)*cell<best+20;r++)for(let i=I-r;i<=I+r;i++)for(let j=J-r;j<=J+r;j++){
      if(Math.max(Math.abs(i-I),Math.abs(j-J))!==r)continue;
      for(const k of grid.get(key(i,j))??[]){
        // nearest point of the two segments that meet at k
        for(const n of [k-step,k+step]){
          const m=(n+track.count)%track.count,ax=track.xs[k],az=track.ys[k],bx=track.xs[m]-ax,bz=track.ys[m]-az;
          const t=Math.max(0,Math.min(1,((x-ax)*bx+(z-az)*bz)/(bx*bx+bz*bz||1)));
          best=Math.min(best,Math.hypot(x-ax-bx*t,z-az-bz*t)-mix(track.hw[k],track.hw[m],t)-track.grass-WALL.thickness);
        }
      }
    }
    return best;
  };
}
