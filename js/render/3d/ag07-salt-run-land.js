// Salt Run only: parts of the lap, run-off colours and the model kinds. Plain numbers,
// no Three.js, so tools/salt-models can use the same rules. All values are 제안.
export const SOURCE={triangles:18503};            // the canonical salt-run.glb this replaces
export const GROUND={y:-.62};                     // same level as the shared trackside kit
// [name, from, to, sand share, tint] in metres from the start line.
export const ZONES=[
  ['camp',2600,300,.75,0xfbf6f0],['record',300,650,.55,0xfbf6f0],['brine',650,980,.3,0xfcf1f0],
  ['works',980,2050,.25,0xfdfaf7],['train',2050,2600,.6,0xf8efe4],
];
export const zoneAt=s=>ZONES.find(([,a,b])=>a<b?s>=a&&s<b:s>=a||s<b);
export const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export const mix=(a,b,t)=>a+(b-a)*t;
export const linear=h=>[16,8,0].map(k=>{const c=(h>>k&255)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const mix3=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t)),SAND=linear(0xb0946f),DAMP=linear(0x9a8468);
const hash=(i,j)=>{let n=Math.imul(i,374761393)^Math.imul(j,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;};
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
// Flat run-off: darker sand and packed salt beside the asphalt (so the white line and
// the white boards stand out), clean white salt only at the wall.
export function shoulderTone(track,i,side,atWall){
  const s=track.cum[i%track.count],L=track.length,at=(zoneAt(s)),blend=[-30,-10,10,30].map(d=>zoneAt((s+d+L)%L)),tint=[0,1,2].map(k=>blend.reduce((a,z)=>a+linear(z[4])[k],0)/4);
  const share=at[3],n=noise(s/13+side*9,2.5),m=noise(s/5,side*3+7);
  const road=mix3(SAND,DAMP,smooth(.45,.8,m)*.7);
  return atWall?mix3(tint,SAND,smooth(1-share*.7,1.15,n)*.3).map(c=>c*(1.3+.06*m)):mix3(road,tint,.08+.16*n);
}
// The salt plain is level around the course and climbs very slowly towards the hills, so it
// shows as a wide white band above the course wall. Distance is measured to the course's bounding box.
export const PLAIN={flat:70,slope:.034,rings:[20,50,85,125,170,220,280,350,440,550,690,860,1080,1350,1800],turns:96};
export function plainBox(track){const f=a=>[Math.min(...a),Math.max(...a)],[x0,x1]=f(track.xs),[z0,z1]=f(track.ys);return {x0,x1,z0,z1};}
const climb=d=>{const t=Math.max(0,d-PLAIN.flat);return GROUND.y+PLAIN.slope*t*t/(t+120);};
export function plainHeight(track,x,z,b=plainBox(track)){return climb(Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.z0-z,0,z-b.z1)));}
export function buildPlain(track){
  const b=plainBox(track),n=PLAIN.turns,pos=[],uv=[],idx=[],col=[],WHITE=linear(0xfffaf4),PINK=linear(0xf7dcd8),LAKE=linear(0xb5d6ec);
  for(const d of PLAIN.rings)for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2,c=Math.cos(a),s=Math.sin(a);   // quarter circles round the four corners of the box
    const q=Math.floor(i/(n/4)),cx=q===0||q===3?b.x1:b.x0,cz=q<2?b.z1:b.z0,x=cx+c*d,z=cz+s*d;
    pos.push(x,climb(d),z);uv.push(x/12,z/12);
    // Long pale streaks: rosy salt and thin sheets of water far out on the plain.
    const w=smooth(.62,.8,noise(i*.22+9,d/170))*smooth(110,220,d)*smooth(1200,700,d),rosy=smooth(.5,.8,noise(i*.31,d/120+30))*.8;
    col.push(...mix3(mix3(WHITE,PINK,rosy),LAKE,w*.85).map(c=>c*1.22));
  }
  for(let j=0;j+1<PLAIN.rings.length;j++)for(let i=0;i<n;i++){const k=(i+1)%n,p=j*n+i,q=j*n+k;idx.push(p,q,q+n,p,q+n,p+n);}
  return {pos,uv,idx,col};
}
