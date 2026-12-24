// Render-only detailing for the nine alternative courses. All textures are local,
// deterministic, built once, shared for the current scene, and mip-filtered.
import * as T from '../../../vendor/three/three.module.js';
const tau=Math.PI*2, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,x)=>a+(b-a)*x;
const fade=t=>t*t*(3-2*t);
function hash(i,j,seed){
  let n=Math.imul(i,374761393)^Math.imul(j,668265263)^Math.imul(seed,69069);
  n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;
}
function field(x,y,nx,ny,seed){
  const X=x*nx,Y=y*ny,i=Math.floor(X),j=Math.floor(Y),u=fade(X-i),v=fade(Y-j);
  const h=(a,b)=>hash((a%nx+nx)%nx,(b%ny+ny)%ny,seed);
  return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
function texture(data,w,h,name,renderer,repeat=true){
  const t=new T.DataTexture(data,w,h);t.name=name;t.colorSpace=T.SRGBColorSpace;
  t.wrapS=T.RepeatWrapping;t.wrapT=repeat?T.RepeatWrapping:T.ClampToEdgeWrapping;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;
  t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());t.needsUpdate=true;return t;
}
// Packed whole-lap wear. Cross-track coordinates follow the original two edges,
// not fixed world axes; markings and playable geometry are not edited.
export function roadInk(track){
  const w=1024,h=64,data=new Uint8Array(w*h*4);
  for(let x=0,i=0;x<w;x++){
    const u=(x+.5)/w,s=u*track.length;
    while(i<track.count-1 && track.cum[i+1]<s)i++;
    const k=track.curvature[i]*70,turn=clamp(k,-1,1);
    const lane=.48+.19*turn+.08*Math.sin(tau*(3*u+.06));
    const joint=.28+.04*Math.sin(tau*2*u)+.007*Math.sin(tau*21*u);
    const patchPhase=u*17+.19*Math.sin(tau*2*u),patch=Math.floor(patchPhase);
    const patchEdge=hash(patch,0,23)*.4+.25,wearEnv=.55+.35*Math.sin(tau*5*u);
    const transverse=Math.abs(patchPhase-Math.round(patchPhase))*track.length/17;
    for(let y=0;y<h;y++){
      const v=(y+.5)/h,dist=Math.abs(v-lane),i4=4*(y*w+x);
      const rubber=6*Math.exp(-((dist/.135)**2))+(6+8*Math.abs(turn))*Math.exp(-(((dist-.055)/.018)**2));
      const seam=8*Math.exp(-(((v-joint)/.012)**2))*wearEnv+
        (v>patchEdge-.19&&v<patchEdge+.18?7*Math.max(0,1-transverse/2.6):0);
      const patchTone=Math.abs(v-patchEdge)<.18 ? (hash(patch,19,32)-.5)*9 : 0;
      const c=clamp(Math.round(245+patchTone-rubber-seam),195,252);
      data.set([c,c,c,255],i4);
    }
  }
  return {w,h,data};
}
function makeGrain(renderer){
  const w=128,h=128,a=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const c=clamp(Math.round(243+18*(hash(x,y,31)-.5)+12*(field(x/w,y/h,19,8,12)-.5)),212,255);
    a.set([c,c,c,255],4*(y*w+x));
  }
  return texture(a,w,h,'AG07 mineral / ground grain',renderer);
}
// A smooth continuous map without touching a single canonical position/index:
// interpolate sin/cos along track (rather than interpolating 1→0 at the seam).
function bindRoad(road,track,grain,renderer){
  const pos=road.geometry.attributes.position,attr=new Float32Array(pos.count*3);
  for(let j=0;j<pos.count;j++){
    const i=j>>1,angle=tau*track.cum[i]/track.length;
    attr.set([Math.cos(angle),Math.sin(angle),j%2?1:0],j*3);
  }
  road.geometry.setAttribute('courseInk',new T.BufferAttribute(attr,3));
  const {w,h,data}=roadInk(track),atlas=texture(data,w,h,'AG07 lap joint / rubber',renderer,false);
  road.material.onBeforeCompile=shader=>{
    shader.uniforms.agInk={value:atlas};shader.uniforms.agGrain={value:grain};
    shader.vertexShader='attribute vec3 courseInk; varying vec3 vAgInk; varying vec2 vAgFloor;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvAgInk=courseInk; vAgFloor=position.xz;');
    shader.fragmentShader='uniform sampler2D agInk; uniform sampler2D agGrain; varying vec3 vAgInk; varying vec2 vAgFloor;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float u = atan(vAgInk.y,vAgInk.x)*0.15915494;
      // Wrapped circular angle has a single derivative seam. Explicit gradients
      // follow its continuous tangent and keep the atlas sharp across that seam.
      vec2 unitDir=normalize(vAgInk.xy);
      vec2 tangent=vec2(-unitDir.y,unitDir.x)*0.15915494;
      vec2 uv=vec2(u,vAgInk.z);
      vec2 dx=vec2(dot(tangent,dFdx(vAgInk.xy)),dFdx(uv.y));
      vec2 dy=vec2(dot(tangent,dFdy(vAgInk.xy)),dFdy(uv.y));
      diffuseColor.rgb*=textureGrad(agInk,uv,dx,dy).rgb * mix(vec3(1.),texture2D(agGrain,vAgFloor/8.).rgb,0.46);`);
  };
  road.material.customProgramCacheKey=()=>'ag07-course-rubber-1';
  road.material.needsUpdate=true;return atlas;
}
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
function makeClouds(course,renderer){
  const w=256,h=128,a=new Uint8Array(w*h*4),sky=hex(course.palette.sky),haze=hex(course.palette.haze);
  const night=course.id==='lumen-city',ridge=course.id==='ridge-park',seed=course.order*11+3, to=night?[140,151,180]:[249,250,247];
  // Latitude rises from just below the horizon to zenith. Seamless noise in
  // longitude gives banks rather than a screen-locked painted cloud overlay.
  for(let y=0;y<h;y++){
    const v=(y+.5)/h,alt=v*1.06-.06,up=fade(clamp(alt/(ridge?.34:.60))),belt=clamp(alt/.08)*clamp((.77-alt)/.25);
    for(let x=0;x<w;x++){
      const u=(x+.5)/w,warp=field(u,v,5,5,seed+7)*.055;
      const f=.49*field(u+warp,v,9,8,seed)+.30*field(u,v+warp,19,17,seed+1)+
        .15*field(u,v,36,29,seed+2)+.06*field(u,v,84,61,seed+3);
      const veil=fade(clamp((f-.38)*2.9))*belt*(night?.29:ridge?.48:.62);
      const j=4*(y*w+x);for(let k=0;k<3;k++)a[j+k]=mix(mix(haze[k],sky[k],up),to[k],veil);a[j+3]=255;
    }
  }
  const t=texture(a,w,h,'AG07 fixed cloud bank',renderer,false);
  const geo=new T.SphereGeometry(1,32,8,0,tau,0,Math.PI*.53);
  const mat=new T.MeshBasicMaterial({map:t,side:T.BackSide,depthWrite:false,fog:false,toneMapped:false});
  mat.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position.z=gl_Position.w*.99999;`);};
  const dome=new T.Mesh(geo,mat);dome.name='ag07-cloud-dome';dome.frustumCulled=false;dome.renderOrder=-100;
  return {dome,texture:t};
}
function fitUV(mesh,scale,groundPlane=false){
  const p=mesh.geometry.attributes.position,uv=new Float32Array(2*p.count);
  for(let i=0;i<p.count;i++){
    uv[i*2]=(p.getX(i)+(groundPlane?mesh.position.x:0))/scale;
    uv[i*2+1]=((groundPlane?-p.getY(i):p.getZ(i))+(groundPlane?mesh.position.z:0))/scale;
  }
  mesh.geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
}
export function installRaceSurfaces({renderer,scene,track,meshes,sea},course,scenery){
  const night=course.id==='lumen-city',p=course.palette;
  // Keep no shader closure/map/attribute pointing at a disposed texture when
  // a host reuses this scene. GPU attributes must be released BEFORE replacing
  // them: WebGLGeometries only sees the attributes still attached on dispose.
  const restore=[];
  function remember(mesh,name,ridgeColor=false){
    const g=mesh.geometry,m=mesh.material,old=g.getAttribute(name),map=m.map,color=m.color.clone(),oldColor=ridgeColor?g.getAttribute('color'):null,oldVertexColors=m.vertexColors;
    const program=m.onBeforeCompile,cacheKey=m.customProgramCacheKey;
    restore.push(()=>{g.dispose();if(old)g.setAttribute(name,old);else g.deleteAttribute(name);
      if(ridgeColor){if(oldColor)g.setAttribute('color',oldColor);else g.deleteAttribute('color');m.vertexColors=oldVertexColors;}
      m.map=map;m.color.copy(color);m.onBeforeCompile=program;m.customProgramCacheKey=cacheKey;m.needsUpdate=true;});
  }
  remember(meshes.asphalt,'courseInk');remember(meshes.grass,'uv',course.id==='ridge-park');
  if(p.sea===p.grass)remember(sea,'uv');
  // Keep each base pigment's hue; lift only road albedo, not the common lamp
  // powers, AG07 optics, painted lines, HUD or the whole scene exposure.
  const roadTint=new T.Color(p.asphalt).lerp(new T.Color(night?'#7c8396':'#888a88'),night?.48:.73);
  meshes.asphalt.material.color.copy(roadTint);
  const grain=makeGrain(renderer),ink=bindRoad(meshes.asphalt,track,grain,renderer);
  const ground=meshes.grass,stony=/^(salt-run|red-quarry|copper-works)$/.test(course.id);
  const g=128,a=new Uint8Array(g*g*4);
  for(let y=0;y<g;y++)for(let x=0;x<g;x++){
    const u=x/g,v=y/g,n=.38*field(u,v,5,6,19)+.32*field(u,v,15,13,20)+.2*field(u,v,stony?48:60,stony?39:26,21)+.1*hash(x,y,29);
    const stripe=stony?0:Math.sin(tau*(u*2+v))*2.1;
    const c=clamp(Math.round(242+(n-.5)*(stony?42:49)+stripe),215,255);
    a.set([c,clamp(c+1,0,255),clamp(c-(stony?1:4),0,255),255],4*(y*g+x));
  }
  const groundTab=texture(a,g,g,'AG07 terrain flecks / field bands',renderer);
  fitUV(ground,stony?12:23);ground.material.map=groundTab;ground.material.needsUpdate=true;
  if(course.id==='ridge-park'){
    // Continuous world-space pigment, evaluated once at the canonical grass
    // ribbon vertices. Alternating pine duff, meadow and earthen shoulders
    // have irregular boundaries; no repeating UV checker or new pass.
    const pos=ground.geometry.attributes.position,c=new Float32Array(pos.count*3);
    const lawn=new T.Color('#8da54e'),pine=new T.Color('#5d783a'),dry=new T.Color('#b5a36c'),soil=new T.Color('#a08a65'),v=new T.Color();
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i),b=field(x/1400,z/1400,24,24,61),k=field(x/1400,z/1400,78,67,63),detail=field(x/1400,z/1400,170,137,67);
      const forest=fade(clamp((b-.38)*1.7)),edge=(i%(track.count*2))%2===0; // strip outer/inner vertices
      v.copy(lawn).lerp(pine,forest*.74).lerp(dry,fade(clamp((k-.46)*2.6))*.55)
        .lerp(soil,fade(clamp((detail-.6)*2.3))*(edge?.38:.24));
      c.set([v.r,v.g,v.b],i*3);
    }
    ground.geometry.setAttribute('color',new T.BufferAttribute(c,3));
    ground.material.color.setHex(0xffffff);ground.material.vertexColors=true;ground.material.needsUpdate=true;
  }
  // Only matching floor/shoulder pigments designate land; never texture the
  // ocean outside coastal circuits, the lake at Ridge, or named airfield asphalt.
  if(p.sea===p.grass){fitUV(sea,stony?12:23,true);sea.material.map=groundTab;sea.material.needsUpdate=true;}
  // Preserve authored apron, runway, kerbs, buildings, water and cliffs.
  // A subtle variation is eligible only for low, near-horizontal turf/soil
  // pigments, leaving the existing Blender vertex colors as the primary tint.
  const restored=new Set();
  scenery?.traverse(o=>{
    if(!o.geometry?.attributes.color||!o.geometry?.attributes.normal||!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(restored.has(m)||!m.isMeshStandardMaterial)continue;
      restored.add(m);
      const program=m.onBeforeCompile,cacheKey=m.customProgramCacheKey;
      restore.push(()=>{m.onBeforeCompile=program;m.customProgramCacheKey=cacheKey;m.needsUpdate=true;});
      m.onBeforeCompile=s=>{
        s.uniforms.agField={value:groundTab};
        s.vertexShader='varying vec3 vAgLand;\n'+s.vertexShader;
        s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vec3 wp=(modelMatrix*vec4(position,1.0)).xyz;
          float facing=dot(normalize(mat3(modelMatrix)*normal),vec3(0.,1.,0.));
          vAgLand=vec3(wp.xz,smoothstep(.8,.96,facing)*(1.-smoothstep(1.0,3.0,abs(wp.y))));
        `);
        const pigment=stony?'smoothstep(.03,.13,vColor.r-vColor.b)':'smoothstep(.007,.045,vColor.g-max(vColor.r,vColor.b))';
        s.fragmentShader='uniform sampler2D agField; varying vec3 vAgLand;\n'+s.fragmentShader;
        s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          diffuseColor.rgb *= mix(vec3(1.), texture2D(agField,vAgLand.xy/21.).rgb,
            .65*vAgLand.z*${pigment});
          #endif
        `);
      };
      m.customProgramCacheKey=()=>stony?'ag07-ground-earth-1':'ag07-ground-turf-1';m.needsUpdate=true;
    }
  });
  const clouds=makeClouds(course,renderer);scene.add(clouds.dome);
  const textures=[grain,ink,groundTab,clouds.texture];
  let disposed=false;
  return {stats:{asphalt:roadTint.getHexString(),skyTriangles:clouds.dome.geometry.index.count/3,
    textures:textures.length,textureBaseBytes:textures.reduce((s,t)=>s+t.image.width*t.image.height*4,0)},
    dispose(){if(disposed)return;disposed=true;for(const fn of restore)fn();restore.length=0;clouds.dome.removeFromParent();clouds.dome.geometry.dispose();clouds.dome.material.dispose();
      for(const t of textures)t.dispose();}};
}
