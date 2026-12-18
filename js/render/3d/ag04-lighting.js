// AG04 coastal daylight, material textures and tonal balance. Render only.
// The renderer retains the procedural equirect source and builds its normal
// cached PMREM; no real-time reflection/shadow camera, external asset or pass.
import * as THREE from '../../../vendor/three/three.module.js';

export const AG04_DAYLIGHT = Object.freeze({
  // On Harbor's start straight the rays arrive from ahead and screen right.
  direction: Object.freeze([0.35, 0.82, 0.45]),
  sunColor: 0xfff3e0,
  sunIntensity: 2.44,
  skyFill: 0xebf4ff,
  groundFill: 0xb1aca0,
  fillIntensity: 1.03,
  environmentIntensity: 0.55,
  fogColor: 0xc3dbe7,
  fogDensity: 0.00167,
  exposure: 1.025,
});

const clampByte = value => Math.max(0, Math.min(255, Math.round(value)));
const blend = (a,b,t) => a + (b-a)*t;
const smooth = t => t*t*(3-2*t);
function hash(x, y, seed) {
  let n = (Math.imul(x + 0x5a93, 0x27d4eb2d) ^ Math.imul(y + 0x8c1f, 0x165667b1) ^ seed) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function tileNoise(x,y, span, cells, seed) {
  let sx=x*cells/span, sy=y*cells/span;
  const a=Math.floor(sx), b=Math.floor(sy), wrap=k=>((k%cells)+cells)%cells;
  sx=smooth(sx-a);sy=smooth(sy-b);
  return blend(blend(hash(wrap(a),wrap(b),seed),hash(wrap(a+1),wrap(b),seed),sx),
    blend(hash(wrap(a),wrap(b+1),seed),hash(wrap(a+1),wrap(b+1),seed),sx),sy);
}
function bitmap(width, height, paint) {
  const data = new Uint8Array(width * height * 4);
  for (let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const k=(y*width+x)*4;
    paint(data,k,x,y);
    data[k+3]=255;
  }
  return data;
}
function texture(name, data, width, height, renderer, opts={}) {
  const map=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);
  map.name=name;
  map.colorSpace=opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=opts.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  map.generateMipmaps=Boolean(opts.mips);
  map.wrapS=opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  map.wrapT=map.wrapS;
  map.anisotropy=Math.min(opts.aniso??1,renderer?.capabilities?.getMaxAnisotropy?.()??1);
  map.needsUpdate=true;
  return map;
}

function sky(renderer, reflection) {
  // Tiny neutral daylight gradients fed to Three via its existing cache. In
  // an equirect DataTexture row 0 is nadir; the two end columns use identical
  // directions so processing can't create a seam at the back of the course.
  const width=reflection?128:256, height=width/2;
  const skyHorizon=reflection?[197,220,233]:[220,237,247];
  const skyTop=reflection?[106,168,212]:[153,197,229], nadir=[64,75,82];
  const sun=new THREE.Vector3(...AG04_DAYLIGHT.direction).normalize();
  const data=bitmap(width,height,(buf,k,x,y)=>{
    const lon=(x/(width-1)-0.5)*2*Math.PI, lat=(y/(height-1)-0.5)*Math.PI;
    const ux=Math.cos(lat)*Math.cos(lon), uy=Math.sin(lat), uz=Math.cos(lat)*Math.sin(lon);
    const day=uy>=0?Math.pow(uy,.6):Math.pow(-uy,.20);
    const base=uy>=0?skyTop:nadir;
    const sunward=Math.max(0,sun.x*ux+sun.y*uy+sun.z*uz);
    // No painted sun disc / exaggerated bloom. A very broad source appears
    // only as warm highlights on the scene approximated in the illumination map.
    const dome=reflection ? 0.67*Math.pow(sunward,23) : 0.09*Math.pow(sunward,8);
    const smear=(cx,h,s,e)=>Math.exp(-Math.pow(Math.sin((lon-cx)/2)/s,2)
      -Math.pow((uy-h+0.018*Math.sin((lon-cx)*7))/e,2));
    const cloud=reflection||uy<0?0:0.18*smear(1.55,0.143,.105,.029)+0.08*smear(-0.35,.237,.18,.032);
    for(let q=0;q<3;q++) {
      const c=blend(skyHorizon[q],base[q],day);
      buf[k+q]=clampByte(blend(c,[251,242,226][q],dome)+([240,247,251][q]-c)*cloud);
    }
  });
  const tex=texture(reflection?'ag04-daylight-radiance':'ag04-coastal-sky',data,width,height,renderer,{srgb:true});
  tex.mapping=THREE.EquirectangularReflectionMapping;
  return tex;
}

function normalMap(name,size,heightAt,strength,renderer,aniso) {
  const map=texture(name,bitmap(size,size,(buf,k,x,y)=>{
    const dx=(heightAt((x+1)%size,y)-heightAt((x+size-1)%size,y))*strength;
    const dy=(heightAt(x,(y+1)%size)-heightAt(x,(y+size-1)%size))*strength;
    const len=Math.hypot(dx,dy,1);
    buf[k]=clampByte(127.5-127.5*dx/len);
    buf[k+1]=clampByte(127.5-127.5*dy/len);
    buf[k+2]=clampByte(127.5+127.5/len);
  }),size,size,renderer,{mips:true,repeat:true,aniso});
  return map;
}
function scalarField(size,fn) {
  const field=new Float32Array(size*size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) field[y*size+x]=fn(x,y);
  return (x,y)=>field[y*size+x];
}

function buildAsphalt(renderer) {
  const size=256;
  const options={srgb:true,mips:true,repeat:true,aniso:4};
  const height=scalarField(size,(x,y)=>.64*hash(x,y,0x311dc)+.36*tileNoise(x,y,size,73,0x9d715));
  const data=bitmap(size,size,(buf,k,x,y)=>{
    // Less high-amplitude speckle than AG03. Aggregate, meso variation and
    // diffuse coarse-patch drift differ; there are no drawn tire tracks here.
    const micro=height(x,y);
    const fine=tileNoise(x,y,size,67,0x3f636);
    const coarse=tileNoise(x,y,size,7,0x53151);
    const specks=micro>.872?3:0;
    const grey=97+8*(micro-.5)+7*(fine-.5)+12*(coarse-.5)+specks;
    buf[k]=clampByte(grey+1);buf[k+1]=clampByte(grey+.5);buf[k+2]=clampByte(grey-2);
  });
  const map=texture('ag04-tarmac-aggregate',data,size,size,renderer,options);
  const normal=normalMap('ag04-tarmac-normal',size,height,.31,renderer,4);
  return {map,normal};
}
function buildWater(renderer) {
  const size=64;
  const h=(x,y)=>Math.sin(2*Math.PI*(5*x+2*y)/size)*.38+Math.sin(2*Math.PI*(2*x+9*y)/size)*.13;
  const normal=normalMap('ag04-harbor-water-normal',size,h,.60,renderer,2);
  normal.repeat.set(190,245);
  return normal;
}

// Optional close art kit. Lazily generated, unlike installing normal maps on
// 8x LODs or aliased meshes. The loader must opt in only when the mesh has UVs.
export function createAG04MaterialMaps(renderer) {
  const cache=new Map();
  function lookup(key, make) {
    if(!cache.has(key))cache.set(key,make());
    return cache.get(key);
  }
  const wave=(x,n)=>Math.sin(2*Math.PI*x/n);
  const carbon=(x,y)=>{
    // Diagonal twill: adjacent bundles alternate over two/under two.
    const bundle=((Math.floor(x/8)+Math.floor(y/8))&3)<2;
    return .45 + .28*wave(bundle?x:y,8) + .09*wave(bundle?y:x,2);
  };
  return Object.freeze({
    get carbonColor(){return lookup('carbon-color',()=>texture('ag04-carbon-twill',
      bitmap(64,64,(buf,k,x,y)=>{
        const shade=clampByte(166+67*carbon(x,y));
        buf[k]=shade;buf[k+1]=shade+4;buf[k+2]=shade+8;
      }),64,64,renderer,{srgb:true,mips:true,repeat:true,aniso:2}));},
    get carbonNormal(){return lookup('carbon-normal',()=>normalMap('ag04-carbon-normal',64,carbon,.28,renderer,2));},
    get rubberNormal(){return lookup('rubber-normal',()=>normalMap('ag04-slick-rubber-normal',64,
      (x,y)=>hash(x,y,0x334db)*.72+wave(y,8)*.06,.34,renderer,2));},
    get clothNormal(){return lookup('cloth-normal',()=>normalMap('ag04-glove-knit-normal',64,
      (x,y)=>.18*wave(x+y,8)+.14*wave(x-y,4)+.095*hash(x,y,0x42319),.38,renderer,2));},
    used:()=>Object.freeze([...cache.keys()]),
    dispose:()=>{for(const map of cache.values())map.dispose();cache.clear();},
  });
}

const PROFILE=Object.freeze({
  paint:Object.freeze({roughness:.41,metalness:.19}),
  carbon:Object.freeze({roughness:.63,metalness:.12}),
  rubber:Object.freeze({roughness:.91,metalness:0}),
  metal:Object.freeze({roughness:.38,metalness:.61}),
  mirror:Object.freeze({roughness:.24,metalness:.82}),
  glass:Object.freeze({roughness:.27,metalness:.22}),
  cloth:Object.freeze({roughness:.87,metalness:0}),
});

export function applyAG04MaterialProfile(material, profile, maps = null) {
  const p=PROFILE[profile];
  if(!Object.hasOwn(PROFILE,profile) || !material?.isMeshStandardMaterial)return material;
  // Do not alter author-defined pigment, atlas, transparency, emissive,
  // render depth, or the 25% central halo opacity.
  if(!material.roughnessMap)material.roughness=p.roughness;
  if(!material.metalnessMap)material.metalness=p.metalness;
  if(maps && !material.normalMap) {
    if(profile==='carbon') {material.map ??= maps.carbonColor;material.normalMap=maps.carbonNormal;}
    if(profile==='rubber')material.normalMap=maps.rubberNormal;
    if(profile==='cloth')material.normalMap=maps.clothNormal;
    if(material.normalMap)material.normalScale.set(.7,.7);
  }
  material.needsUpdate=true;
  return material;
}

export function applyAG04Lighting({renderer,scene,track,meshes,ambient,sun,sea,maps}) {
  const oldEnvironment=scene.environment, oldBackground=scene.background;
  const oldRoadMap=meshes.asphalt.material?.map;
  scene.background=sky(renderer,false);
  const radiance=sky(renderer,true);
  scene.environment=radiance;
  scene.environmentIntensity=AG04_DAYLIGHT.environmentIntensity;
  scene.fog=new THREE.FogExp2(AG04_DAYLIGHT.fogColor,AG04_DAYLIGHT.fogDensity);
  // This renderer is unique to the opted-in race. Full rear render targets
  // still use the existing renderer's target / composition code.
  renderer.toneMapping=THREE.NeutralToneMapping;
  renderer.toneMappingExposure=AG04_DAYLIGHT.exposure;
  ambient.color.setHex(AG04_DAYLIGHT.skyFill);
  ambient.groundColor.setHex(AG04_DAYLIGHT.groundFill);
  ambient.intensity=AG04_DAYLIGHT.fillIntensity;
  sun.color.setHex(AG04_DAYLIGHT.sunColor);
  sun.position.set(...AG04_DAYLIGHT.direction).multiplyScalar(45);
  sun.intensity=AG04_DAYLIGHT.sunIntensity;

  // AG03 supplies world-planar UV at 14m per repeat; reuse it, and never
  // rewrite either authoritative track geometry or the position/normal data.
  const {map,normal}=buildAsphalt(renderer);
  const road=meshes.asphalt.material;
  road.color.setHex(0xffffff);
  road.map=map;
  if(meshes.asphalt.geometry.getAttribute('uv'))road.normalMap=normal;
  road.normalScale.set(.65,.65);
  road.roughness=.91;road.metalness=.015;
  road.needsUpdate=true;
  meshes.grass.material.color.setHex(0x80984a);
  meshes.wall.material.color.setHex(0xaebbc4);
  meshes.wall.material.roughness=.68;
  const scuffs=scene.getObjectByName('ag03-asphalt-rubber');
  if(scuffs?.material)scuffs.material.opacity=.42;
  sea.material.color.setHex(0x398da9);
  sea.material.roughness=.48;
  sea.material.metalness=.08;
  sea.material.normalMap=buildWater(renderer);
  sea.material.normalScale.set(.42,.42);
  sea.material.needsUpdate=true;
  // These are AG03's per-instance assets that have not reached a renderer
  // frame in the AG04 route. No module-level or cross-route sharing.
  for(const asset of new Set([oldEnvironment,oldBackground,oldRoadMap]))if(asset?.isTexture)asset.dispose();

  const artMaps=maps??createAG04MaterialMaps(renderer);
  return Object.freeze({
    maps:artMaps,
    stats:()=>Object.freeze({tone:'neutral',weather:'clear coast',roughnessMap:false,
      sky:[256,128],radiance:[128,64],tarmac:[256,256],water:[64,64],
      roadNormal:road.normalMap===normal,optionalMaps:artMaps.used(),
      logicalSourceTextureKiB:688,extraFramePasses:0,trackVertices:track?.count??null,
      shadows:'existing contact / AG04 scenic decals; no world shadow pass'}),
  });
}
