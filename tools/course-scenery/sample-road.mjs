// CPU-only companion to the six-station browser capture. Samples near-road
// pixels in the REAL frame; never infer the road color from shader constants.
// Uses the same optional PNG reader as tests/race-rear-mirror.check.mjs.
import fs from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {buildTrack,poseAt} from '../../js/sim/track.js';
import {offsetPointAt} from '../../js/render/3d/track-geometry.js';
import {projectTcam,tcamPose,tcamFov} from '../../js/render/3d/tcam.js';
import {cockpitPose,cockpitFov} from '../../js/render/3d/cockpit.js';
import {cockpitView,tcamView} from '../../js/render/3d/ag05-cockpit.js';
const {PNG}=createRequire(import.meta.url)('pngjs'),root=new URL('../../',import.meta.url);
const defs={...JSON.parse(fs.readFileSync(new URL('data/tracks.json',root))).tracks,
  ...JSON.parse(fs.readFileSync(new URL('data/ag07-courses.json',root))).tracks};
const dir=process.argv[2];if(!dir)throw Error('Usage: node tools/course-scenery/sample-road.mjs <capture-root>');
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
const rgbMedian=a=>[0,1,2].map(i=>median(a.map(v=>v[i])));
const results={};for(const [id,d] of Object.entries(defs)){
  const t=buildTrack(d),before=[],after=[];let pairs=0;
  for(let i=0;i<6;i++)for(const view of ['tcam','cockpit']){
    const f=id+'-'+i+'-'+view+'.png',files=['before','after'].map(v=>join(dir,v,f));
    if(files.some(p=>!fs.existsSync(p)))continue;
    const ims=files.map(p=>PNG.sync.read(fs.readFileSync(p))),[W,H]=[ims[0].width,ims[0].height];
    if(ims[1].width!==W||ims[1].height!==H)throw Error('Viewport mismatch '+f);
    const s=t.length*i/6,p=poseAt(t,s),eye=view==='tcam'?tcamPose(p,tcamView.optics):cockpitPose(p,cockpitView.eye,cockpitView.optics);
    const fov=view==='tcam'?tcamFov(W/H,tcamView.optics):cockpitFov(W/H,cockpitView.optics),samples=[[],[]];
    // Our seven fixture opponents run within 16% of half-width. Measure two
    // off-centre road bands well INSIDE the edges, not kerbs, AI or tyre skins.
    for(const dx of [12,15,22,25,29,34,37])for(const frac of [-.66,-.48,.48,.66]){
      const q=poseAt(t,s+dx),pt=offsetPointAt(t,s+dx,frac*q.halfWidth);
      const uv=projectTcam(eye,fov,W/H,{x:pt.x,y:pt.y,h:.01});
      if(uv.z<1||uv.u<.08||uv.u>.92||uv.v<.19||uv.v>.61)continue;
      const x=Math.round(uv.u*W),y=Math.round(uv.v*H);
      ims.forEach((im,index)=>{
        const pixels=[];for(let yy=y-1;yy<=y+1;yy++)for(let xx=x-1;xx<=x+1;xx++){const j=4*(yy*W+xx);pixels.push([im.data[j],im.data[j+1],im.data[j+2]]);}
        samples[index].push(rgbMedian(pixels));
      });
    }
    if(samples[0].length>3){before.push(rgbMedian(samples[0]));after.push(rgbMedian(samples[1]));pairs++;}
  }
  if(pairs)results[id]={pairs,before:rgbMedian(before),after:rgbMedian(after)};
}
console.log(JSON.stringify(results,null,2));
