import {paintSet,isSet,pearl} from './ag07-set-ink.js';
// One shared, Blender-authored AG07 chassis; only the owner's painted panels
// get this removable vinyl. Wheels, glass, halo, carbon and instruments stay stock.
import * as T from '../../../vendor/three/three.module.js';
import {findGarageLivery} from '../../sim/garage-liveries.js';

const charts=['side','top'];
function drawChart(ctx,row,chart){
 const [base,deep,accent,light]=row.colors;
 // Each chart is drawn in a logical 500 × 100 mm design space. X: nose → tail.
 // Top chart is one half, mirrored about the spine. Side chart: roof → floor.
 const top=chart==='top';
 const poly=(color,...points)=>{ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);ctx.closePath();ctx.fill();};
 const line=(color,w,...points)=>{ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineJoin='miter';ctx.beginPath();ctx.moveTo(points[0],points[1]);for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);ctx.stroke();};
 const rect=(color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
 const v=top?9:48;
 if(isSet(row.id))return paintSet(ctx,row.id);
 switch(row.id){
 case 'arctic-white':
   // Long uninterrupted white surfaces; the hairline splits into two at the intake.
   poly(deep,0,94,164,88,241,65,316,61,385,36,500,33,500,104,0,104);
   line(accent,2.2,0,92,164,86,240,63,315,59,385,34,500,31);
   line(light,1.2,187,88,245,71,323,66,385,43,419,42);
   if(top){line(accent,2,8,13,117,13,150,23,186,23);rect(deep,408,2,92,5);}
   break;
 case 'carbon-black':
   // Masked diagonal twill, not a screen-space overlay: it turns with the shell.
   ctx.save();ctx.beginPath();ctx.moveTo(15,96);ctx.lineTo(186,48);ctx.lineTo(356,22);ctx.lineTo(497,5);ctx.lineTo(500,96);ctx.closePath();ctx.clip();
   rect(deep,0,0,500,100);ctx.globalAlpha=.44;for(let i=-45;i<560;i+=8){line(base,3,i,110,i+65,-5);line(base,1,i+3,110,i+68,-5);}ctx.restore();
   line(accent,2,14,97,186,48,356,22,497,5);line(light,1,180,55,357,28,491,12);
   if(top)line(accent,1.3,13,4,109,4,140,10);
   break;
 case 'crimson-edge':
   poly(deep,3,97,128,77,262,13,221,57,346,19,274,66,466,37,500,42,500,105,0,105);
   poly(light,69,90,196,57,163,75,236,48,174,80);
   for(const j of [0,1,2]){const x=205+j*61;poly(deep,x-23,70,x+45,24-j*6,x+32,41-j*6,x+4,66);}
   line(accent,2.8,17,v+13,121,v+9,180,v-4);line(accent,2,275,63,346,35,312,59,410,43);
   break;
 case 'electric-blue':
   poly(deep,0,88,152,65,271,43,337,18,490,0,500,0,500,104,0,104);
   poly(light,54,80,191,56,166,70,291,31,263,50,433,14,332,47,365,32,220,70,245,51);
   poly(accent,24,84,177,55,151,67,293,23,258,45,467,0,353,36,373,26,201,68,228,49);
   line(light,1.8,95,v,165,v-4,186,v+4,226,v-3);
   break;
 case 'solar-flare':
   poly(deep,0,98,155,85,308,63,448,19,500,12,500,103,0,103);
   for(const [i,w] of [[0,15],[1,8],[2,4]]){const y=80-i*13;
     poly(i===1?light:accent,14+i*38,y+9,185+i*22,y-3,398+i*28,y-43,291+i*22,y-13+w,196,y+4+w);}
   if(top)line(deep,3,56,6,156,6,201,13,303,5);
   break;
 case 'jade-racing':
   poly(deep,0,97,98,90,198,69,310,59,420,29,500,24,500,104,0,104);
   for(const dy of [0,5])line(accent,dy?1:2.4,0,94+dy,97,87+dy,198,66+dy,310,56+dy,420,26+dy,500,21+dy);
   // Blank tapered ivory field preserves the kit's genuine race-number lettering.
   if(!top)poly(light,213,47,270,37,259,63,203,69);
   if(top){rect(accent,28,2,143,2);rect(accent,37,6,125,.9);}
   break;
 case 'nebula':
   for(const [col,p] of [[deep,[46,91,232,32,174,94]],[accent,[139,71,262,16,214,69]],[light,[177,69,241,53,229,64]],[deep,[221,91,344,9,299,80]],[accent,[318,67,400,14,379,48]],[light,[347,65,453,37,399,59]]])poly(col,...p);
   line(light,1.8,80,89,226,35,190,60,289,36);if(top)line(accent,3,20,8,99,8,136,21,169,7);break;
 case 'ghost':
   poly(light,0,52,158,36,208,21,176,59,66,70);poly(deep,104,87,226,40,280,42,205,75);
   poly(light,225,43,305,5,353,1,282,40);poly(deep,261,78,377,41,452,28,383,58);
   poly(accent,80,58,169,43,136,58);line(accent,1.2,184,67,228,45,280,46,317,32);break;
 case 'apex-hunter':
   for(let i=0;i<4;i++){const x=96+i*72,y=(top?27:58)-i*3;
     poly(i===3?light:accent,x+54,y-25,x+21,y,x+48,y+15,x+19,y+12,x-13,y,x+23,y-23);}
   line(deep,4,0,95,97,82,212,84,386,48,500,45);line(accent,2,0,98,98,85,211,87,385,51,500,48);
   break;
 case 'world-champion':{
   // Black satin saddle with a double gold trim; a pair of real leaf fans
   // forms a laurel down each upper sidepod. No commercial team insignia.
   poly(deep,0,101,20,79,134,65,190,29,315,15,409,24,475,47,500,49,500,104);
   line(accent,2,7,87,134,63,190,27,315,13,408,22,477,45,500,47);
   line(light,1.5,45,84,139,66,193,32,315,20,407,28);
   const lx=top?225:213,ly=top?55:59;
   for(let i=0;i<8;i++){const x=lx+i*13,y=ly-i*2.3;
     poly(i%2?accent:base,x,y,x+6,y-8,x+17,y-14,x+13,y-6);
     poly(i%2?base:accent,x+2,y+1,x+11,y+7,x+20,y+6,x+10,y+1);}
   line(base,1.4,lx-10,ly+3,lx+105,ly-18);
   if(top){rect(deep,25,4,111,5);rect(accent,27,5,110,1.1);}
   break;}
 case 'augment-legend':{
   poly(deep,47,95,180,43,295,16,266,43,373,26,353,44,468,24,404,59,153,95);
   // Hand-drawn AG ligature. When seen over the shoulder the central notch
   // and open-sided G remain separate from the faceted energy crystals.
   const x=top?242:229,y=top?39:53;
   poly(light,x-23,y+8,x-9,y-14,x-4,y-14,x+9,y+8,x+1,y+8,x-7,y-6,x-16,y+8);
   poly(accent,x+10,y-13,x+32,y-13,x+29,y-8,x+13,y-8,x+9,y-2,x+31,y-2,x+23,y+9,x+8,y+9,x+5,y+4,x+20,y+4,x+23,y+1,x+1,y+1);
   for(const [cx,cy,s] of [[112,69,23],[162,51,15],[330,36,25],[390,42,12]]){
     poly(accent,cx-s,cy,cx+8,cy-s*.56,cx+s,cy-2,cx-6,cy+s*.45);
     poly(deep,cx-s+3,cy,cx+8,cy-s*.56+2,cx+2,cy+1);
     line(light,1.7,cx-6,cy+s*.45,cx+2,cy+1,cx+s,cy-2);}
   line(light,1.8,10,v+12,90,v+9,136,v-2,188,v-5);break;}
 }
}

// Allocate exactly one 512×256 RGBA atlas only while a custom skin is mounted.
// No fetch, external image, GLB duplication, font or asynchronous decode.
function vinyl(row){
 const canvas=globalThis.document?.createElement('canvas')??(typeof OffscreenCanvas==='function'?new OffscreenCanvas(512,256):null);
 if(!canvas)throw new Error('No canvas for livery atlas');
 canvas.width=512;canvas.height=256;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('2D atlas unavailable');
 for(const [i,chart] of charts.entries()){
   ctx.save();ctx.translate(0,i*128+2);ctx.scale(512/500,124/100);ctx.beginPath();ctx.rect(0,0,500,100);ctx.clip();drawChart(ctx,row,chart);ctx.restore();
 }
 const map=new T.CanvasTexture(canvas);map.name='AG07 vinyl · '+row.id;map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=2;
 return map;
}

function makeFilm(material,texture,matte,id){
 // clone() intentionally doesn't copy onBeforeCompile: explicitly compose the
 // physical kit's per-face roughness + the AG04 normal-map adapter first.
 const m=material.clone(),before=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
 if(matte){m.clearcoat=.09;m.clearcoatRoughness=.59;}
 m.onBeforeCompile=function(shader,renderer){
   before(shader,renderer);shader.uniforms.agVinyl={value:texture};
   shader.vertexShader='varying vec3 agVinylPos; varying vec3 agVinylNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nagVinylPos=position; agVinylNormal=normal;');
   shader.fragmentShader='varying vec3 agVinylPos; varying vec3 agVinylNormal; uniform sampler2D agVinyl;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float agU=clamp((2.5-agVinylPos.x)*0.2,0.001,0.999);
      bool agRoof=abs(normalize(agVinylNormal).y)>0.64;
      float agY=agRoof?clamp(abs(agVinylPos.z)/0.99,0.0,1.0):clamp((1.08-agVinylPos.y)/1.05,0.0,1.0);
      ${isSet(id)?`
      // Continuous distance over the body, mirrored at the outer wing.
      float wrap=abs(agVinylPos.z)+(1.08-agVinylPos.y);
      agY=1.0-abs(1.0-wrap);`:''}
      vec4 agInk=texture2D(agVinyl,vec2(agU,(agRoof?0.5:0.0)+0.008+0.484*agY));
      diffuseColor.rgb=mix(diffuseColor.rgb,agInk.rgb,agInk.a);`);
   if(id==='prism')pearl(shader);
 };m.customProgramCacheKey=()=>key+'-ag07-vinyl-1'+(id==='prism'?'pearl':isSet(id)?'wrap':'');return m;
}
function roleColors(row){
 const [main,deep,accent,detail]=row.colors;
 const secondary={'arctic-white':main,'carbon-black':deep,'crimson-edge':main,'electric-blue':deep,'solar-flare':main,'jade-racing':main,nebula:deep,ghost:detail,'apex-hunter':deep,'world-champion':main,'augment-legend':main}[row.id]??main;
 const wing={'arctic-white':deep,'carbon-black':deep,'crimson-edge':deep,'electric-blue':main,'solar-flare':deep,'jade-racing':deep,nebula:main,ghost:deep,'apex-hunter':deep,'world-champion':main,'augment-legend':deep}[row.id]??main;
 return Object.fromEntries(Object.entries({main,secondary,wing,ink:accent,dark:deep,light:row.id==='world-champion'?accent:detail}).map(([key,v])=>[key,new T.Color(v)]));
}

// Each owner has its own color attribute; shared positions, indices, normals,
// UVs and other teams' material objects are never modified. No per-frame writes.
export function createAG07Livery(nodes){
 const targets=nodes.filter(n=>n.role==='paint'),custom=new Map(),original=new Map();
 let row=findGarageLivery(null),texture=null;
 function disposeFilm(){for(const m of custom.values())m.dispose();custom.clear();texture?.dispose();texture=null;}
 function set(id){
   let next=findGarageLivery(id);if(next===row)return row.id;
   let replacement=null;
   if(next.id!=='original'){try{replacement=vinyl(next);}catch{next=findGarageLivery(null);}}
   disposeFilm();texture=replacement;row=next;
   for(const node of targets){
     const attribute=node.m.geometry.getAttribute('color');
     if(!original.has(node))original.set(node,attribute.array.slice());
     if(!texture)attribute.array.set(original.get(node));
     else{
       const colors=roleColors(row);
       if(node.overlay&&isSet(row.id)){
         colors.dark=new T.Color('#101520');colors.light=new T.Color('#FFFFFF');
         colors.ink=new T.Color('#F8FCFF');
       }
       for(const {start,count,role} of node.tags){
         const c=colors[role];if(!c)continue;
         for(let i=start;i<start+count;i++)c.toArray(attribute.array,i*3);
       }
     }attribute.needsUpdate=true;
   }
   return row.id;
 }
 function material(base,node){
   if(!texture||node.role!=='paint'||node.overlay)return base;
   if(!custom.has(base))custom.set(base,makeFilm(base,texture,row.id==='carbon-black',row.id));
   return custom.get(base);
 }
 return {set,material,dispose:disposeFilm,current:()=>row.id};
}
