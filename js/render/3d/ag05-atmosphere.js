// AG05 D/E render-only Mediterranean atmosphere for the existing Harbor scene.
// All art is authored procedurally here; the stock world, shader timing and
// camera/render count are unmodified outside the explicitly opted-in AG05 art.
import * as T from '../../../vendor/three/three.module.js';
import {offsetPoint} from './track-geometry.js';
import {poseAt} from '../../sim/track.js';

const SUN=new T.Vector3(.38,.80,.46).normalize();
const SKY=0xc8dfec;
const ACROSS=1;
const WIDTH=128;
const TAU=Math.PI*2;
const sat=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
const byte=x=>Math.round(sat(x/255)*255);
const dist2=(x,z)=>x*x+z*z;
function hash(x,y,seed){
  let n=(Math.imul(x+0x5a93,0x27d4eb2d)^Math.imul(y+0x8c1f,0x165667b1)^seed)>>>0;
  n=Math.imul(n^(n>>>16),0x85ebca6b)>>>0;
  n=Math.imul(n^(n>>>13),0xc2b2ae35)>>>0;
  return ((n^(n>>>16))>>>0)/4294967295;
}
function bitmap(width,height,fn){
  const data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=4*(y*width+x);
    data[k+3]=255;
    fn(data,k,x,y);
  }
  return data;
}
function texture(renderer,name,w,h,fn,{srgb=false,repeat=false,mips=false,equirect=false}={}){
  const out=new T.DataTexture(bitmap(w,h,fn),w,h);
  out.name=name;
  out.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
  out.magFilter=T.LinearFilter;
  out.minFilter=mips?T.LinearMipmapLinearFilter:T.LinearFilter;
  out.generateMipmaps=mips;
  out.wrapS=out.wrapT=repeat?T.RepeatWrapping:T.ClampToEdgeWrapping;
  out.anisotropy=Math.min(repeat?4:1,renderer?.capabilities.getMaxAnisotropy()??1);
  if(equirect)out.mapping=T.EquirectangularReflectionMapping;
  out.needsUpdate=true;
  return out;
}

function lightDome(renderer,radiance=false){
  const w=radiance?128:384,h=w/2;
  const horizon=radiance?[198,221,234]:[213,232,243];
  const zenith=radiance?[112,170,205]:[108,172,218];
  const nadir=radiance?[67,78,84]:[112,149,169];
  const cloud=[
    // Longitude, elevation, breadth, thickness, alpha and separated puffs.
    [.14,.23,.29,.036,.57],
    [1.37,.17,.29,.024,.51],
    [-1.81,.24,.38,.047,.55],
    [2.95,.29,.29,.050,.66],
  ];
  return texture(renderer,radiance?'ag05-coast-ibl-source':'ag05-mediterranean-sky',w,h,(data,k,x,y)=>{
    const lon=(x/(w-1)-.5)*TAU,lat=(y/(h-1)-.5)*Math.PI;
    const iy=Math.sin(lat),ic=Math.cos(lat),sx=Math.cos(lon)*ic,sz=Math.sin(lon)*ic;
    const up=iy>=0?Math.pow(iy,.68):Math.pow(-iy,.25);
    const solar=Math.max(0,sx*SUN.x+iy*SUN.y+sz*SUN.z);
    const spill=radiance?.69*Math.pow(solar,21):.16*Math.pow(solar,13);
    let cloudAmount=0,cloudShade=0;
    if(!radiance&&iy>.04){
      for(let i=0;i<cloud.length;i++){
        const [a,b,v,z,o]=cloud[i];
        let p=Math.atan2(Math.sin(lon-a),Math.cos(lon-a))/v;
        if(Math.abs(p)>2.5)continue;
        const around=Math.sin(p*6+i)*.25+Math.sin(p*12-i)*.13;
        const top=(iy-b)/z-.20*around;
        const ellipse=Math.exp(-p*p*1.10-top*top*(top>0?2.3:3.7));
        const puffs=.70+.27*Math.cos(8*p+i)+.08*Math.sin(27*p+i);
        const mask=o*ellipse*smooth(.12,.54,puffs);
        cloudAmount=1-(1-cloudAmount)*(1-mask);
        cloudShade+=mask*sat(.40-top*.5);
      }
    }
    const base=iy>=0?zenith:nadir;
    const warmth=[249,239,224], cloudColor=[243,246,246];
    for(let c=0;c<3;c++){
      const d=lerp(horizon[c],base[c],up);
      data[k+c]=byte(lerp(lerp(d,warmth[c],spill),cloudColor[c],cloudAmount)-cloudShade*[7,6,4][c]);
    }
  },{srgb:true,equirect:true});
}

function oceanNoise(renderer){
  const N=WIDTH;
  return texture(renderer,'ag05-ocean-ripples-packed',N,N,(p,k,x,y)=>{
    const u=x/N*TAU,v=y/N*TAU;
    const a=3*u+10*v,b=-7*u+14*v,c=16*u+19*v,d=24*u-12*v;
    const dx=.37*Math.cos(a)+.34*Math.cos(b)+.09*Math.cos(c)+.08*Math.cos(d);
    const dz=.27*Math.cos(a)-.36*Math.cos(b)+.16*Math.cos(c)-.08*Math.cos(d);
    const wave=.46+.25*Math.sin(a)+.11*Math.sin(b)+.11*Math.sin(c)+.07*Math.sin(d);
    p[k]=byte(127+124*dx);p[k+1]=byte(127+124*dz);p[k+2]=byte(wave*255);
  },{repeat:true,mips:true});
}

function validatedCoastPoints(input=[]){
  return Array.isArray(input)?input.filter(p=>p&&[p.x,p.z,p.radius].every(Number.isFinite)&&p.radius>1&&p.radius<85)
    .slice(0,48).map(p=>({x:p.x,z:p.z,radius:p.radius,longitudinal:Math.min(5,Math.max(1,p.aspect??1.65)),
      yaw:Number.isFinite(p.yaw)?p.yaw:Number.isFinite(p.longitudinal)?p.longitudinal:0})): [];
}
function buildShoreAtlas(renderer,track,hints){
  const xs=track.xs, zs=track.ys, hw=track.hw;
  const x0=Math.min(...xs)-240,z0=Math.min(...zs)-210, sx=Math.max(...xs)+240-x0, sz=Math.max(...zs)+210-z0;
  const w=256,h=128;
  // Samples only from the existing course. This bounds the inshore mixing;
  // it does not create a new coast/track polygon. Visible foam is only from
  // supplied vetted real shoreline anchors/boats, never arbitrary ring noise.
  const samples=[];
  for(let i=0;i<xs.length;i+=4)samples.push([xs[i],zs[i],hw[i]+track.grass]);
  const water=texture(renderer,'ag05-harbor-depth-foam-atlas',w,h,(data,k,i,j)=>{
    const x=x0+(i+.5)*sx/w, z=z0+(j+.5)*sz/h;
    let sq=Number.POSITIVE_INFINITY,edge=0,foam=0;
    for(const [rx,rz,e] of samples){
      const d=dist2(rx-x,rz-z);
      if(d<sq){sq=d;edge=e;}
    }
    const littoral=Math.sqrt(sq)-edge;
    let t=1-smooth(18,165,littoral);
    const drift=.58+.16*Math.sin(x*.013+1.7*Math.sin(z*.009))+.12*Math.sin(z*.018-x*.006);
    t*=drift;
    for(const h of hints){
      const dx=x-h.x,dz=z-h.z;
      if(Math.abs(dx)>h.radius*(h.longitudinal+1)||Math.abs(dz)>h.radius*(h.longitudinal+1))continue;
      const ca=Math.cos(h.yaw),sa=Math.sin(h.yaw);
      const along=dx*ca-dz*sa, across=dx*sa+dz*ca;
      const m=Math.hypot(along/(h.radius*h.longitudinal),across/h.radius);
      const wisps=smooth(.43,.79,m)*(1-smooth(.97,1.42,m));
      foam=Math.max(foam,wisps*.82);
      t=Math.max(t,(1-smooth(.85,3.4,m))*.73);
    }
    data[k]=byte(255*t);data[k+1]=byte(255*foam);data[k+2]=byte(255*drift);
  },{mips:true});
  return {water,domain:new T.Vector4(x0,z0,1/sx,1/sz)};
}

function createSea(renderer,track,hints){
  const waves=oceanNoise(renderer),{water,domain}=buildShoreAtlas(renderer,track,hints);
  const uniforms=T.UniformsUtils.merge([T.UniformsLib.fog,{
    tide:{value:0},wavePattern:{value:null},shoreAtlas:{value:null},shoreDomain:{value:domain},
    directSun:{value:SUN},deep:{value:new T.Color(0x28658e)},shallow:{value:new T.Color(0x4fa9ba)},
    haze:{value:new T.Color(0x9fc4d8)},foamTint:{value:new T.Color(0xcde8eb)}
  }]);
  uniforms.wavePattern.value=waves;uniforms.shoreAtlas.value=water;
  const sea=new T.ShaderMaterial({
    name:'AG05 animated coastal water',uniforms, fog:true,
    polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec3 vCoastWorld;
      #include <fog_pars_vertex>
      void main(){
        vec4 pos=modelMatrix*vec4(position,1.0);
        vCoastWorld=pos.xyz;
        vec4 mvPosition=viewMatrix*pos;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      varying vec3 vCoastWorld;
      uniform float tide;
      uniform sampler2D wavePattern;
      uniform sampler2D shoreAtlas;
      uniform vec4 shoreDomain;
      uniform vec3 directSun,deep,shallow,haze,foamTint;
      #include <fog_pars_fragment>
      void main(){
        vec2 p=vCoastWorld.xz;
        vec3 viewVec=cameraPosition-vCoastWorld;
        float dist=length(viewVec);
        vec3 eye=viewVec/max(dist,0.01);
        vec2 uv=(p-shoreDomain.xy)*shoreDomain.zw;
        vec2 border=smoothstep(vec2(0.),vec2(.085),uv)*(1.-smoothstep(vec2(.915),vec2(1.),uv));
        vec3 coast=texture2D(shoreAtlas,uv).rgb;
        float region=border.x*border.y;
        float fine=1.-smoothstep(24.,295.,dist);
        vec2 drift=vec2(tide/60.,-tide/120.);
        vec3 wave=texture2D(wavePattern,p*vec2(.14,.098)+drift).rgb;
        vec3 rip=texture2D(wavePattern,vec2(p.y,-p.x)*.051-drift*.60).rgb;
        vec3 n=normalize(vec3((wave.x-.5)*.31*fine,1.,(wave.y-.5)*.35*fine));
        float fres=pow(1.-clamp(eye.y,0.,1.),3.);
        float glint=pow(max(0.,dot(reflect(-directSun,n),eye)),16.)
          *fine*(.08+max(0.,wave.z-.51)*.75);
        float forwardGlow=pow(max(0.,dot(normalize(vec3(eye.x,.008,eye.z)),normalize(vec3(-directSun.x,.005,-directSun.z)))),12.);
        float lee=.06*(rip.z-.5)+fine*.055*(wave.z-.5);
        vec3 water=mix(deep,shallow,clamp(coast.r*region+lee,0.,1.));
        water=mix(water,haze,clamp(.17*fres+.30*smoothstep(120.,980.,dist),0.,.57));
        water+=vec3(.025,.030,.034)*forwardGlow*(.15+.85*pow(max(.01,wave.z),3.))*fine
             +vec3(.33,.34,.29)*glint;
        float foam=coast.g*region*smoothstep(.51,.89, .54*wave.z+.46*rip.z)
                  *(1.-.82*smoothstep(26.,200.,dist));
        water=mix(water,foamTint,foam*.72);
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });
  return {sea,uniforms,resource:[waves,water]};
}

// Contact atlas exact to AG04's existing 6.4 × 2.8m instanced plane and
// immutable axle mounts. Tyre contact nuclei, broad car penumbra and displaced
// floor feedback are painted once, not a new mesh per tyre/car.
function contactTexture(renderer){
  const n=128;
  return texture(renderer,'ag05-four-patch-contact',n,n,(p,k,x,y)=>{
    const u=(x+.5)/n-.5,v=(y+.5)/n-.5;
    const ell=(a,b,rx,ry)=>Math.exp(-dist2((u-a)/rx,(v-b)/ry)*2);
    let a=.53*ell(-.014,0,.41,.312)+.30*ell(-.025,0,.31,.22);
    for(const dir of [-1,1])for(const lane of [-1,1]){
      const wheelU=dir*1.55/6.4, wheelV=lane*(dir===1?.80:.78)/2.8;
      a=Math.max(a,.66*ell(wheelU,wheelV,.090,.090)+.63*ell(wheelU,wheelV,.046,.056));
    }
    const edge=(1-smooth(.40,.5,Math.abs(u)))*(1-smooth(.40,.5,Math.abs(v)));
    p[k]=10;p[k+1]=18;p[k+2]=25;
    p[k+3]=byte(Math.min(.94,a)*edge*247);
  },{srgb:true,mips:true});
}

function shadeMask(renderer){
  const n=64;
  return texture(renderer,'ag05-soft-projected-roof-mask',n,n,(p,k,x,y)=>{
    const q=Math.max(Math.abs((x+.5)/n-.5),Math.abs((y+.5)/n-.5));
    p[k]=19;p[k+1]=31;p[k+2]=44;
    p[k+3]=byte(91*(1-smooth(.36,.50,q)));
  },{srgb:true,mips:true});
}

function candidateCasters(input=[]){
  const boxes=[];
  for(const p of Array.isArray(input)?input:[]){
    const {x,z,width,depth,height,yaw=0}=p??{};
    if([x,z,width,depth,height,yaw].some(n=>!Number.isFinite(n))||width<.4||depth<.4
      ||height<.5||height>95||width>135||depth>135 || boxes.length>=56)continue;
    const co=Math.cos(yaw), si=Math.sin(yaw);
    const q={x:x-SUN.x/SUN.y*height,z:z-SUN.z/SUN.y*height,co,si,
      w:width/2+Math.min(.48,.095*height),h:depth/2+Math.min(.48,.095*height)};
    boxes.push({...q,minX:q.x-Math.abs(q.w*co)-Math.abs(q.h*si),
      maxX:q.x+Math.abs(q.w*co)+Math.abs(q.h*si),
      minZ:q.z-Math.abs(q.w*si)-Math.abs(q.h*co),
      maxZ:q.z+Math.abs(q.w*si)+Math.abs(q.h*co)});
  }
  return boxes;
}
const point=(p)=>[p.x,p.y];
function terrainBands(track){
  const rows=[];
  for(let i=0;i<track.count;i+=ACROSS){
    const k=(i+ACROSS)%track.count;
    // Final cell must stop exactly at the original closed seam.
    const end=i+ACROSS>=track.count?0:k;
    const a=track.hw[i]+track.grass,b=track.hw[end]+track.grass;
    const corner=[point(offsetPoint(track,i,-a)),point(offsetPoint(track,i,a)),
      point(offsetPoint(track,end,b)),point(offsetPoint(track,end,-b))];
    const signed=corner.reduce((s,p,i)=>s+p[0]*corner[(i+1)%4][1]-p[1]*corner[(i+1)%4][0],0);
    if(signed<0)corner.reverse();
    const xs=corner.map(p=>p[0]),zs=corner.map(p=>p[1]);
    rows.push({cell:Math.floor(i/64),corner,minX:Math.min(...xs),maxX:Math.max(...xs),
      minZ:Math.min(...zs),maxZ:Math.max(...zs)});
  }
  return rows;
}
function clip(polygon,corners){
  for(let j=0;j<corners.length&&polygon.length;j++){
    const a=corners[j],b=corners[(j+1)%corners.length];
    const cross=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
    const p=polygon;polygon=[];
    for(let i=0;i<p.length;i++){
      const f=p[i],g=p[(i+1)%p.length], af=cross(f),ag=cross(g);
      if(af>=0)polygon.push(f);
      if((af>=0)!==(ag>=0)){
        const t=af/(af-ag);
        polygon.push([lerp(f[0],g[0],t),lerp(f[1],g[1],t)]);
      }
    }
  }
  return polygon;
}
function shadowGeometry(renderer,scene,track,casters){
  const rows=terrainBands(track),tiles=new Map(), relevant=[];
  for(const c of casters){
    const polygon=[[-c.w,-c.h],[-c.w,c.h],[c.w,c.h],[c.w,-c.h]].map(([x,z])=>
      [c.x+x*c.co+z*c.si,c.z-x*c.si+z*c.co]);
    let used=false;
    for(const t of rows){
      if(c.minX>t.maxX||c.maxX<t.minX||c.minZ>t.maxZ||c.maxZ<t.minZ)continue;
      const p=clip(polygon,t.corner);
      if(p.length<3)continue;
      used=true;
      if(!tiles.has(t.cell))tiles.set(t.cell,{xyz:[],uv:[],idx:[]});
      const arr=tiles.get(t.cell),base=arr.xyz.length/3;
      for(const [x,z] of p){
        const dx=x-c.x,dz=z-c.z;
        arr.xyz.push(x,.010,z);
        arr.uv.push(.5+(dx*c.co-dz*c.si)/(2*c.w),.5+(dx*c.si+dz*c.co)/(2*c.h));
      }
      for(let n=1;n<p.length-1;n++)arr.idx.push(base,base+n,base+n+1);
    }
    if(used)relevant.push(c);
  }
  if(!tiles.size)return {batches:0,triangles:0,relevant,map:null};
  const map=shadeMask(renderer);
  const material=new T.MeshBasicMaterial({map,fog:true,side:T.FrontSide,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,opacity:.77});
  const layer=new T.Group();
  layer.name='ag05-clipped-world-shadows';
  let triangles=0;
  for(const [id,buf] of tiles){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(buf.xyz,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(buf.uv,2));
    g.setIndex(buf.idx);g.computeBoundingSphere();
    const m=new T.Mesh(g,material);
    m.name='ag05-static-shadow-'+id;m.renderOrder=1;
    layer.add(m);
    triangles+=buf.idx.length/3;
  }
  scene.add(layer);
  return {batches:tiles.size,triangles,relevant,map};
}

function shallowGeometry(g){
  const n=new T.BufferGeometry();
  for(const [key,value] of Object.entries(g.attributes))n.setAttribute(key,value);
  if(g.index)n.setIndex(g.index);
  for(const k of g.groups)n.addGroup(k.start,k.count,k.materialIndex);
  n.setDrawRange(g.drawRange.start,g.drawRange.count);
  n.boundingBox=g.boundingBox;n.boundingSphere=g.boundingSphere;
  return n;
}
const isGhost=actor=>typeof actor.ghost==='function'?actor.ghost():!!actor.ghost;
function installReceivers(roots,casters){
  const values=new Float32Array(8),shaders=new WeakSet(),attributeOwner=new WeakMap();
  const attributes=new Map(),liveRoots=roots.slice(0,8),receivers=[];
  for(let i=0;i<liveRoots.length;i++){
    const actor=liveRoots[i];
    actor.root?.traverse(node=>{
      if(node===actor.root||!node.isMesh||!node.geometry||!node.material?.isMeshStandardMaterial||node.isInstancedMesh)return;
      let g=node.geometry;
      if(attributeOwner.has(g)&&attributeOwner.get(g)!==i){g=shallowGeometry(g);node.geometry=g;}
      attributeOwner.set(g,i);
      const count=g.getAttribute('position')?.count;
      if(!count)return;
      const key=count*8+i;
      if(!attributes.has(key))attributes.set(key,new T.BufferAttribute(new Uint8Array(count).fill(i),1));
      g.setAttribute('ag05Receiver',attributes.get(key));
      receivers.push(node);
    });
  }
  function linkMaterial(mat){
    if(!mat?.isMeshStandardMaterial||shaders.has(mat))return;
    const original=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey();
    // 이미 이 코드를 가진 재질을 복사해 만든 스킨 재질이면 한 번 더 넣지 않는다(두 번 넣으면 그려지지 않는다).
    if(cacheKey.includes(';AG05-local-light-v1')){shaders.add(mat);return;}
    mat.onBeforeCompile=function(shader,renderer){
      original.call(this,shader,renderer);
      shader.uniforms.ag05VehicleShade={value:values};
      shader.vertexShader=
        'attribute float ag05Receiver; uniform float ag05VehicleShade[8]; varying float vAG05VehicleShade;\n'+
        shader.vertexShader.replace('#include <project_vertex>',
          'vAG05VehicleShade=ag05VehicleShade[int(clamp(ag05Receiver,0.,7.))];\n#include <project_vertex>');
      shader.fragmentShader='varying float vAG05VehicleShade;\n'+
        shader.fragmentShader.replace('#include <lights_fragment_end>',
          '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= (1.-vAG05VehicleShade); reflectedLight.directSpecular *= (1.-vAG05VehicleShade*.84);');
    };
    mat.customProgramCacheKey=()=>cacheKey+';AG05-local-light-v1';
    shaders.add(mat);
  }
  let darkened=0,maxRatio=0;
  function update(){
    darkened=0;maxRatio=0;
    for(const node of receivers)linkMaterial(node.material);
    for(let i=0;i<liveRoots.length;i++){
      const actor=liveRoots[i], root=actor.root;
      if(!root?.visible||isGhost(actor)){values[i]=0;continue;}
      const x=root.position.x,z=root.position.z;
      let shade=0,overlap=0;
      for(const c of casters){
        if(x+1<c.minX||x-1>c.maxX||z+1<c.minZ||z-1>c.maxZ)continue;
        const dx=x-c.x,dz=z-c.z;
        const extent=Math.max(Math.abs(dx*c.co-dz*c.si)/(c.w+.8),Math.abs(dx*c.si+dz*c.co)/(c.h+.48));
        shade=Math.max(shade,.38*(1-smooth(.72,1.05,extent)));
      }
      for(let j=0;j<liveRoots.length;j++){
        if(i===j)continue;
        const n=liveRoots[j];
        if(!n.root?.visible||isGhost(n))continue;
        const dx=x-n.root.position.x,dz=z-n.root.position.z;
        if(dist2(dx,dz)>34)continue;
        // One low chassis/cockpit proxy is cast from the *actual other*
        // entity's fixed model envelope onto the neighbouring render pose.
        // Offset in fixed sunlight direction, not follower position.
        const ax=dx+(SUN.x/SUN.y)*.78,az=dz+(SUN.z/SUN.y)*.78;
        const a=n.root.rotation.y, co=Math.cos(a),si=Math.sin(a);
        const level=Math.max(Math.abs(ax*co-az*si)/4.45,Math.abs(ax*si+az*co)/1.99);
        overlap=Math.max(overlap,.17*(1-smooth(.55,1.05,level)));
      }
      values[i]=Math.max(shade,overlap);
      darkened+=values[i]>.025?1:0;
      maxRatio=Math.max(maxRatio,values[i]);
    }
  }
  return {update,finish:linkMaterial,stats:()=>({shadeActors:liveRoots.length,receiveMeshes:receivers.length,
    currentlyShaded:darkened,strongestDirectAttenuation:+maxRatio.toFixed(3)})};
}

export function installAG05Atmosphere({renderer,scene,track,meshes,ambient,sun,sea,vehicleRoots=[],
  landscape=null,shadeCasters=null,coastPoints=null}){
  if(!scene||!renderer||!track||!meshes?.asphalt||!ambient||!sun||!sea)throw new Error('AG05 atmosphere requires a Harbor scene');
  const legacy=new Set([scene.environment,scene.background,sea.material?.normalMap]);
  const sky=lightDome(renderer),radiance=lightDome(renderer,true);
  scene.background=sky; scene.environment=radiance; scene.environmentIntensity=.57;
  scene.fog=new T.FogExp2(SKY,.00130);
  ambient.color.setHex(0xeaf6ff);ambient.groundColor.setHex(0xb7ac98);ambient.intensity=1.15;
  sun.color.setHex(0xfff4e3);sun.intensity=2.56;sun.position.copy(SUN).multiplyScalar(45);
  renderer.toneMapping=T.NeutralToneMapping; renderer.toneMappingExposure=1.020;

  const shore=validatedCoastPoints(coastPoints??landscape?.coastPoints);
  const water=createSea(renderer,track,shore),oldSea=sea.material;
  sea.material=water.sea;
  // Baked Harbor sea at -0.90m; quay roofs are only -0.16 to -0.36m.
  // Only this visual plane moves; restoring the apparent low waterline reveals
  // existing authored freight/asphalt margins. World floor remains unchanged.
  sea.position.y=-.84;
  oldSea?.dispose();
  for(const map of legacy)if(map?.isTexture)map.dispose();

  const shadow=scene.getObjectByName('ag04-contact-shadows');
  let contact=null;
  if(shadow?.material){
    const old=shadow.material.map;
    contact=contactTexture(renderer);shadow.material.map=contact;
    shadow.material.opacity=.93;shadow.material.needsUpdate=true;
    old?.dispose();
  }
  const gates=[];
  // Retain AG04's actual two overhead props and recognize their source mesh.
  // This casts the thickness of their physically vertical plate against the
  // sun, instead of copying the old offset art-only ground stripe.
  const oldGantry=scene.getObjectByName('ag04-static-gantry-shade');
  if(oldGantry)for(const [s,span,plate,height] of [[41,25.2,3.44,6.32],[152,20,2.25,5.68]]){
    const q=poseAt(track,s),yaw=-q.heading,co=Math.cos(yaw),si=Math.sin(yaw);
    const dx=Math.abs(SUN.x*co-SUN.z*si)/SUN.y, dz=Math.abs(SUN.x*si+SUN.z*co)/SUN.y;
    gates.push({x:q.x,z:q.y,width:.56+dx*plate,depth:span+dz*plate,height,yaw});
  }
  const sourceCasters=shadeCasters??landscape?.shadeCasters??[];
  const rawCasters=[...gates,...(Array.isArray(sourceCasters)?sourceCasters:[])];
  const casters=candidateCasters(rawCasters);
  const cast=shadowGeometry(renderer,scene,track,casters);
  if(oldGantry&&gates.length&&cast.relevant.length>=gates.length)oldGantry.visible=false;
  const receive=installReceivers(vehicleRoots,cast.relevant);
  const maps=[sky,radiance,...water.resource,...[contact,cast.map].filter(Boolean)];
  const bytes=maps.reduce((a,m)=>a+m.image.data.byteLength,0);
  let tide=-1;
  const stats=()=>({waterHeight:sea.position.y,waveHz:12,coastFoamHints:shore.length,
    daylightProfile:'Mediterranean clear noon',groundContactAtlas:!!contact,
    shadowCasterInputs:rawCasters.length,groundProjectableCasters:cast.relevant.length,
    extraShadowMeshes:cast.batches,extraShadowTriangles:cast.triangles,extraScenePasses:0,
    proceduralSourceKiB:bytes/1024,...receive.stats()});
  return {update({now=0}={}){
    // Quantised purely visual texture phase, no render-driven physics/timer.
    // Pausing only freezes race; water can drift with the normal render clock.
    const n=Number.isFinite(now)?Math.floor(Math.max(0,now)*.012)%7200:0;
    if(n!==tide){tide=n;water.uniforms.tide.value=tide/12;}
    receive.update();
  },finish:receive.finish,stats,textureSources:()=>maps.slice()};
}
