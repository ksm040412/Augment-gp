// Query four tyre *centre lines* on the canonical painted strip. We deliberately
// do not guess tyre contact patch size, award a near miss, or treat grass as curb.
import {isCatalog30Track,project} from './track.js';
import {curbStrips,CURB_LINE,CURB_TAPER,WHEELS} from './evolution-curb-data.js';
const profiles=new WeakMap();
function bands(track){
 if(profiles.has(track))return profiles.get(track);
 const id=Object.keys(curbStrips).find(k=>isCatalog30Track(track,k));
 if(!id)return null;
 const left=new Float64Array(track.count),right=new Float64Array(track.count);
 for(const [side,from,len,w] of curbStrips[id]){
   const a=side<0?left:right;
   for(let q=0;q<len;q++){const i=(from+q)%a.length;a[i]=Math.max(a[i],w*Math.min(1,q/CURB_TAPER,(len-1-q)/CURB_TAPER));}
 }
 const p={left,right};profiles.set(track,p);return p;
}
export function wheelOnCourseCurb(track,s){
 // Maximum tyre-centre offset from chassis centre <1.75m. Keep >0.5m
 // extra for curvature / the moving width before the four exact projections.
 if(!s?.car||s.surface!=='asphalt'||!Number.isFinite(s.lateral)||
    s.halfWidth-Math.abs(s.lateral)>3.65)return false;
 const lines=bands(track);if(!lines)return false;
 const c=s.car,cs=Math.cos(c.heading),sn=Math.sin(c.heading);
 for(const [x,z] of WHEELS){
   const p=project(track,c.x+x*cs-z*sn,c.y+x*sn+z*cs,s.index,3);
   const i=p.index,j=(i+1)%track.count,t=(p.s-track.cum[i])/(track.cum[i+1]-track.cum[i]);
   const band=p.lateral<0?lines.left:lines.right;
   const width=band[i]+t*(band[j]-band[i]),edge=p.halfWidth-Math.abs(p.lateral);
   if(width>0&&edge>=CURB_LINE&&edge<CURB_LINE+width)return true;
 }
 return false;
}
