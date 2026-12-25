import {sets} from '../../sim/garage-sets.js';
import {paintSet,isSet} from './ag07-set-ink.js';
// Hand-drawn wrap in UV space. x: rear seam → left → face → right → rear seam;
// y: crown → jaw. All liveries use the same shells. No remote artwork, brand marks,
// particle effects, or per-frame rasterisation.
export const HELMET_FINISH=Object.freeze({
 ...Object.fromEntries(sets.map(([id,,colors,,visor])=>['helmet-'+id,[...colors,visor]])),
 'helmet-original':['#15bdbb','#eef9f5','#07505d','#101b25','#8d9ca7'],
 polar:['#f6f7f7','#a6c1d0','#16c4c5','#2b3c49','#93d9ee'],
 midnight:['#1d242d','#0d151d','#20cfcb','#44525e','#485059'],
 redline:['#ae0d2e','#fa3852','#fcf3dc','#171c23','#b6404b'],
 voltage:['#1555c9','#91ebff','#f1ffff','#0b2256','#4081db'],
 inferno:['#ed5914','#ffb532','#ffe588','#22202a','#d08a32'],
 emerald:['#08674d','#d5b667','#ecf4eb','#0c342e','#529782'],
 supernova:['#5d2da2','#ee52ab','#79e5ef','#281846','#a258c5'],
 phantom:['#c5cbd0','#768290','#f4f7fa','#34434e','#39444f'],
 venom:['#201f2b','#c6f410','#f3ffd5','#414a37','#99ac3c'],
 crown:['#d2aa58','#f7e1a8','#ebbd58','#131c23','#cea451'],
 ascension:['#14203a','#2ce1d4','#e8bd63','#e4f1f7','#7392b9']
});
const W=1024,H=512;
export function safeHelmetInk(id){return Object.hasOwn(HELMET_FINISH,id)?id:'helmet-original';}
function draw(g,id){
 const [base,high,lin,low]=HELMET_FINISH[id];const poly=(color,ps)=>{g.fillStyle=color;g.beginPath();ps.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();};
 const line=(color,ps,w=3)=>{g.strokeStyle=color;g.lineWidth=w;g.lineJoin='bevel';g.beginPath();ps.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();};
 const band=(color,f,b)=>{const p=[];for(let x=0;x<=W;x+=8)p.push([x,f(x)]);for(let x=W;x>=0;x-=8)p.push([x,b(x)]);poly(color,p);};
 const stripe=(color,f,w)=>band(color,f,x=>f(x)+w);
 const mirror=(fn)=>{g.save();fn();g.translate(W,0);g.scale(-1,1);fn();g.restore();};
 const chevron=(color,x,y,w,h)=>poly(color,[[x-w,y-h],[x,y],[x+w,y-h],[x+w*.74,y+h*.10],[x,y+h],[x-w*.74,y+h*.10]]);
 const mark=(x,y,scale,ink,second)=>{g.save();g.translate(x,y);g.scale(scale,scale);poly(ink,[[-32,13],[-14,-16],[-7,-16],[9,13],[-2,13],[-11,-4],[-21,13]]);poly(second??ink,[[1,-16],[28,-16],[24,-9],[6,-9]]);poly(ink,[[11,-5],[26,-5],[15,14],[7,10],[12,2],[7,2]]);g.restore();};
 const rear=(drawRear)=>{for(const x of [0,W]){g.save();g.translate(x,0);drawRear();g.restore();}};
 const ridge=x=>Math.cos(x/W*2*Math.PI);
 g.fillStyle=base;g.fillRect(0,0,W,H);
 const setId=id.slice(7);
 if(isSet(setId)){
   for(const sign of [-1,1]){
     g.save();g.translate(W/2,0);g.scale(sign*W/1000,H/100);
     g.beginPath();g.rect(0,0,500,100);g.clip();paintSet(g,setId,true);g.restore();
   }
 }else
 if(id==='helmet-original'){
   band(high,x=>-8,x=>77+17*ridge(x));// From behind: one tapering spine and two sweeps that climb into the white crown. No level band.
   rear(()=>{poly(lin,[[-74,88],[74,88],[50,190],[35,330],[0,352],[-35,330],[-50,190]]);poly(high,[[-64,76],[64,76],[42,190],[28,320],[0,338],[-28,320],[-42,190]]);});
   mirror(()=>{poly(high,[[146,206],[300,136],[439,78],[490,90],[334,186],[236,206]]);line(lin,[[132,218],[238,218],[338,198],[446,132]],5);poly(low,[[0,380],[153,362],[371,295],[486,335],[470,368],[310,352],[158,409],[0,434]]);});
   poly(high,[[460,0],[571,0],[552,130],[528,161],[476,160],[463,136]]);mark(512,100,1.06,low,base);rear(()=>mark(0,262,.62,low,base));chevron(high,512,396,93,27);
 }else if(id==='polar'){
   for(let k=-1;k<=12;k++){const x=k*W/12;poly('#dfe7e9',[[x,155],[x+68,110],[x+34,140],[x+88,141],[x+5,198],[x+44,161]]);}
   mirror(()=>{poly(high,[[0,362],[173,376],[312,296],[442,207],[375,286],[296,346],[176,405],[0,401]]);line(lin,[[0,414],[185,409],[322,341],[421,268]],7);line('#d4dee4',[[54,134],[135,89],[245,88],[336,46]],5);});mark(512,109,.8,'#8298a6',lin);rear(()=>{poly(high,[[-17,70],[17,70],[8,310],[0,336],[-8,310]]);poly(lin,[[-8,70],[8,70],[3,300],[0,318],[-3,300]]);});
 }else if(id==='midnight'){
   g.save();g.beginPath();g.rect(0,120,W,350);g.clip();for(let y=130;y<500;y+=13){for(let x=-30;x<W+20;x+=29){const k=(Math.floor(y/13)%2)*14;line('#313b42',[[x+k,y],[x+k+9,y-4]],2);}}g.restore();
   mirror(()=>{poly(high,[[0,30],[173,29],[350,95],[415,133],[278,103],[143,164],[0,148]]);line(lin,[[0,325],[140,342],[251,301],[396,274]],4);line('#78878e',[[0,338],[139,355],[222,324]],2);});stripe(lin,x=>64+14*ridge(x),3);mark(512,115,.75,'#607078',lin);rear(()=>mark(0,245,.7,lin));
 }else if(id==='redline'){
   mirror(()=>{poly(low,[[74,40],[128,72],[322,250],[422,307],[422,347],[304,306],[190,232]]);poly(high,[[0,0],[58,0],[320,214],[425,279],[295,220],[92,72],[0,63]]);poly(high,[[0,245],[120,237],[302,340],[421,360],[291,375],[61,291],[0,302]]);line(lin,[[158,212],[271,297],[355,327]],6);});chevron(high,512,95,73,37);chevron(lin,512,120,43,18);rear(()=>{poly(low,[[-30,84],[30,84],[15,300],[0,344],[-15,300]]);poly(lin,[[-5,96],[5,96],[2,290],[-2,290]]);});rear(()=>chevron(lin,0,366,54,20));
 }else if(id==='voltage'){
   mirror(()=>{poly(low,[[98,24],[252,142],[393,215],[455,304],[302,251],[186,204]]);poly(high,[[132,82],[214,171],[168,171],[323,252],[281,212],[442,297],[339,280],[373,320],[196,245],[228,243]]);line(lin,[[176,122],[222,163],[300,205]],5);poly(high,[[0,348],[99,277],[207,324],[173,323],[284,375],[115,326],[94,340],[0,378]]);});mark(512,103,.9,high,lin);chevron(lin,512,387,105,38);
   rear(()=>{poly(low,[[-30,34],[56,34],[22,146],[58,146],[-30,352],[-6,188],[-46,188]]);poly(high,[[-18,48],[36,48],[4,158],[34,158],[-18,300],[8,176],[-30,176]]);});
 }else if(id==='inferno'){
   mirror(()=>{poly(low,[[0,65],[105,122],[63,150],[269,234],[217,227],[400,301],[456,371],[230,309],[258,339],[0,274]]);poly(high,[[0,80],[137,153],[91,162],[304,259],[201,228],[244,261],[104,214],[128,240],[0,199]]);poly(lin,[[0,122],[81,164],[58,170],[155,216],[32,175],[0,178]]);poly(low,[[0,347],[149,310],[276,369],[199,354],[220,382],[86,368],[0,406]]);});mark(512,110,.8,low,lin);chevron(high,512,384,105,22);
 }else if(id==='emerald'){
   rear(()=>{poly(high,[[-105,0],[105,0],[65,110],[115,172],[101,291],[0,350],[-101,291],[-115,172],[-65,110]]);poly(lin,[[-98,0],[98,0],[57,111],[107,176],[93,286],[0,340],[-93,286],[-107,176],[-57,111]]);mark(0,215,1.6,low,base);});
   mirror(()=>{line(high,[[86,105],[174,165],[265,152],[368,122],[447,117]],6);line(high,[[94,123],[177,179],[270,165],[425,128]],2);poly(low,[[0,398],[143,415],[324,317],[455,312],[490,345],[329,345],[155,447],[0,441]]);line(high,[[0,410],[146,430],[326,332],[447,326]],3);});mark(512,95,.9,high);
 }else if(id==='supernova'){
   for(const x of [189,835]){for(let i=0;i<30;i++){const a=i*Math.PI/15,b=a+(i%2?.071:.028),r=80+(i*197%220);for(const o of [-W,0,W])poly([high,lin,'#8d69ed','#ed8dd1'][i%4],[[x+o,232],[x+o+Math.cos(a)*r,232+Math.sin(a)*r*.75],[x+o+Math.cos(b)*r,232+Math.sin(b)*r*.75]]);}poly(lin,[[x-10,230],[x,214],[x+6,229],[x+20,234],[x+4,237],[x-3,253],[x-5,237],[x-24,232]]);}
   band(low,x=>398+28*ridge(x),x=>H);stripe(high,x=>400+28*ridge(x),5);mark(512,97,.83,lin,high);
 }else if(id==='phantom'){
   for(let k=-2;k<7;k++){const x=k*W/6;poly(high,[[x-20,67],[x+109,95],[x+178,173],[x+21,239],[x+65,143]]);poly('#939fa8',[[x+9,231],[x+142,198],[x+91,282],[x+154,347],[x-17,330]]);poly(low,[[x+12,407],[x+182,294],[x+103,377],[x+129,413],[x+60,428]]);}
   line(lin,[[0,362],[165,305],[192,309],[367,227],[431,176]],5);mark(512,99,.87,low,high);rear(()=>mark(0,266,.85,lin));
 }else if(id==='venom'){
   mirror(()=>{poly(low,[[92,30],[150,48],[341,173],[409,243],[219,172],[168,166]]);poly(high,[[140,82],[294,176],[211,164],[366,293],[293,259],[344,340],[200,205],[215,245]]);poly(lin,[[236,164],[330,232],[268,204]]);poly(high,[[0,373],[101,341],[182,365],[249,322],[197,387],[171,423],[165,387],[74,382],[0,415]]);});chevron(high,512,100,87,49);chevron(lin,512,118,43,26);rear(()=>{poly(low,[[-52,40],[52,40],[32,190],[0,352],[-32,190]]);poly(high,[[-34,52],[34,52],[20,180],[0,322],[-20,180]]);});mirror(()=>poly(high,[[386,345],[460,371],[482,425],[420,386]]));
 }else if(id==='crown'){
   band(low,x=>171+50*ridge(x),x=>376+26*ridge(x));stripe(high,x=>159+50*ridge(x),7);stripe(high,x=>383+26*ridge(x),5);
   mirror(()=>{line(high,[[60,327],[127,323],[203,293],[260,263],[310,215]],4);for(let i=0;i<8;i++){const x=81+i*29,y=323-2*i-i*i*1.7;poly(i%2?base:high,[[x,y],[x+3,y-14],[x+24,y-27],[x+14,y-8]]);poly(i%2?high:base,[[x+6,y],[x+35,y-10],[x+25,y+2],[x+9,y+7]]);}});
   poly(low,[[446,137],[429,78],[473,104],[511,54],[550,104],[593,78],[575,137]]);line(high,[[440,95],[473,114],[511,70],[548,114],[580,95]],5);line(low,[[454,147],[569,147]],6);rear(()=>{mark(0,265,1.45,high);chevron(high,0,301,44,11);});chevron(low,512,411,85,18);
 }else if(id==='ascension'){
   for(let k=-1;k<6;k++){const x=k*204;poly('#273553',[[x-23,296],[x+130,146],[x+79,254],[x+10,354]]);poly('#375478',[[x+138,152],[x+167,134],[x+115,242],[x+78,263]]);}
   poly(high,[[0,389],[70,322],[175,298],[318,128],[279,218],[413,130],[293,265],[323,253],[202,344],[91,354],[0,425]]);
   poly(lin,[[10,372],[84,291],[173,270],[257,183],[187,280],[91,305]]);poly(low,[[38,345],[133,231],[252,170],[175,241],[227,225],[143,286],[100,285]]);
   poly(high,[[1024,389],[946,334],[877,309],[752,170],[806,196],[709,115],[857,203],[915,283],[969,295],[1024,345]]);
   poly(lin,[[1024,323],[953,271],[917,269],[839,192],[911,234],[982,251],[1024,278]]);poly(low,[[967,291],[898,261],[821,188],[900,235],[927,237]]);
   rear(()=>{poly(lin,[[0,107],[56,180],[40,235],[0,282],[-51,228],[-61,186]]);poly(high,[[0,118],[47,181],[0,252],[-47,184]]);poly('#356480',[[0,118],[0,252],[-47,184]]);line(low,[[-47,184],[0,173],[47,181]],4);});mark(512,99,1.75,low,lin);chevron(lin,512,395,104,21);chevron(high,512,413,66,14);
 }
 // Narrow lower seam and tiny AG07 tech bars identify this as a common physical shell.
 stripe('#202733',x=>456+7*ridge(x),8);
 for(const x of [323,693]){for(let i=0;i<3;i++)poly(id==='midnight'?'#52696b':lin,[[x-14+i*8,400],[x-10+i*8,400],[x-13+i*8,412],[x-17+i*8,412]]);}
}
export function makeHelmetCanvas(id,res=512){
 const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(res,res/2):typeof document!=='undefined'?document.createElement('canvas'):null;
 if(!canvas)return null;canvas.width=res;canvas.height=res/2;const g=canvas.getContext('2d');if(!g)return null;
 g.scale(res/W,(res/2)/H);draw(g,safeHelmetInk(id));return canvas;
}
