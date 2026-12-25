import {sets} from '../../sim/garage-sets.js';
const palette=new Map(sets.map(([id,,colors])=>[id,colors]));
export const isSet=id=>palette.has(id);

// Nose to tail or forehead to nape. Compensate for the shorter helmet arc.
export function paintSet(g,id,helmet=false){
 const [base,b,c,d]=palette.get(id);
 const w=helmet?180:500;
 g.save();g.scale(500/w,1);
 const rect=(color,x,y,width,height)=>{g.fillStyle=color;g.fillRect(x,y,width,height);};
 const oval=(color,x,y,r,h=r,a=0)=>{
   g.beginPath();g.ellipse(x,y,r,h,a,0,2*Math.PI);g.fillStyle=color;g.fill();
 };
 rect(base,0,0,w,100);
 switch(id){
 case 'bubblegum':
   for(let x=0;x<=w+40;x+=115){
     oval(c,x,28,35);oval(b,x,28,29);oval(c,x+44,15,7);
     oval(c,x+56,93,39);oval(b,x+56,93,33);oval(c,x+10,74,6);
   }break;
 case 'retro-sunset':
   for(const y of [6,62]){
     rect(b,0,y,w,10);rect(c,0,y+10,w,9);rect(d,0,y+19,w,7);
     rect(d,0,y-3,w,1.4);rect(b,0,y+28,w,1.5);
     rect(base,0,y+9,w,.8);rect(base,0,y+18,w,.8);
   }break;
 case 'citrus':
   for(let x=0;x<=w+60;x+=140){
     oval(b,x,85,71);oval(base,x,85,42);oval(b,x,85,37);
     for(let i=0;i<8;i++){
       g.beginPath();g.moveTo(x,85);g.arc(x,85,32,i*.785+.06,i*.785+.72);g.fillStyle=base;g.fill();
     }
   }break;
 case 'checkered':
   for(let i=0;i<w/18;i++)for(let j=0;j<6;j++){
     const a=18*(1-.94*Math.max(0,i*18/w-.19)**1.1);
     const drift=(18-a)*.39;
     if((i+j)%2===0)rect(b,i*18+(helmet?0:9)-a/2+drift*Math.sin(j*2),
       j*18+9-a/2+drift*Math.sin(i+j),a,a);
   }break;
 case 'tidal':
   for(let j=0;j<3;j++)for(let x=-90+j*28;x<w+60;x+=90){
     const y=16+j*32;
     g.beginPath();g.moveTo(x-48,y+24);g.bezierCurveTo(x,y+27,x-21,y-24,x+25,y-8);
     g.bezierCurveTo(x-2,y-6,x+7,y+26,x+49,y+24);
     g.strokeStyle=d;g.lineWidth=4;g.stroke();
     g.lineTo(x+49,105);g.lineTo(x-48,105);
     g.fillStyle=[b,c,base][j];g.fill();
     oval(d,x+16,y+6,4.5);oval(d,x+25,y-2,3);oval(d,x+33,y+3,1.8);
   }break;
 case 'sakura-night':
   for(let i=0;i<w/6;i++){
     const x=i*6,y=(i*37+23)%100;
     oval(i%2?b:c,x,y,6,2.5,Math.sin(i));
     if(i%13===0){
       for(let n=0;n<5;n++){
         const a=n*2*Math.PI/5;
         oval(b,x+10*Math.cos(a),y+10*Math.sin(a),10,6,a);
         oval(c,x+5*Math.cos(a),y+5*Math.sin(a),6,2,a);
       }oval(d,x,y,3);
     }
   }break;
 case 'prism':
   for(let x=0;x<=w+50;x+=66)for(let y=0;y<=100;y+=50){
     g.beginPath();g.moveTo(x,y);g.lineTo(x+66,y);g.lineTo(x+28,y+47);
     g.fillStyle=['#31CFCD','#8262ED','#FF7ABB'][(x/66+y/50)%3];g.fill();
     g.lineTo(x,y);g.strokeStyle=base;g.lineWidth=2;g.stroke();
     g.beginPath();g.moveTo(x+28,y+47);g.lineTo(x+29,y);g.lineTo(x+63,y);
     g.fillStyle='#ffffff66';g.fill();
   }break;
 case 'dragon':
   for(let j=0;j<6;j++)for(let x=-(j%2)*18;x<w+20;x+=36){
     const y=103-j*19;
     oval(c,x,y,19,24);oval(base,x,y-2,18,23);
     oval(b,x,y-3,16,20);oval(d,x,y-2,12,15);oval(base,x,y-6,12,16);
   }break;
 }
 g.restore();
}

// Standard material's view-space normal, no extra pass or texture.
export function pearl(shader){
 shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
   #include <normal_fragment_maps>
   float turn=1.0-abs(dot(normal,normalize(vViewPosition)));
   vec3 pearl=mix(vec3(.18,1.,.92),vec3(.57,.27,1.),smoothstep(.04,.44,turn));
   pearl=mix(pearl,vec3(1.,.32,.65),smoothstep(.44,.92,turn));
   diffuseColor.rgb=mix(diffuseColor.rgb,pearl,.39);
 `);
}
