// Hand-drawn local sign atlas. Built once per teaching scene; never puts HTML over the road.
import * as THREE from '../../../vendor/three/three.module.js';
const panels=[
 ['100','BRAKING','ZONE','100','m','#ff7357'],['50','BRAKING','ZONE','50','m','#ff9b47'],
 ['0','BRAKING','ZONE','0','m','#ff5459'],['target','TARGET','ZONE','◎','','#42eee8'],
 ['end','ZONE','END','▥','','#e3f8f7'],['control','DRIVER','CONTROL','01','','#42eee8'],
 ['steer','STEERING','DRILL','↔','','#42eee8'],['launch','LIGHTS','OUT','02','','#ff6558'],
 ['apex','APEX','GATE','03','','#35eee6'],['exit','CORNER','EXIT','↗','','#35eee6'],
 ['pass','PASSING','LANE','04','','#35eee6'],['yield','YIELD','SPACE','04','','#5ebcfc'],
 ['augment','AUGMENT','SELECT','05','','#41e6df'],['evolve','ENGINE','SYNERGY','06','','#ac99fe'],
 ['repair','CLEAN','DRIVE','07','','#f6bc5e'],['brake','BRAKING','ZONE','STOP','','#ff6557']
];
export function createRoadInk(renderer){
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=1024;
  const g=canvas.getContext('2d'),slices={};
  function box(id,x,y,w,h){
    slices[id]=[(x+1)/1024,1-(y+h-1)/1024,(x+w-1)/1024,1-(y+1)/1024];
    g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();return()=>g.restore();
  }
  panels.forEach(([id,top,bottom,big,unit,accent],i)=>{
    const W=128,H=272,done=box(id,(i%8)*W,Math.floor(i/8)*H,W,H);
    const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#293a46');bg.addColorStop(.55,'#13232e');bg.addColorStop(1,'#22343c');
    g.fillStyle=bg;g.fillRect(0,0,W,H);
    g.strokeStyle='#617381';g.lineWidth=4;g.strokeRect(3,3,W-6,H-6);
    g.fillStyle=accent;g.fillRect(7,7,114,6);g.fillRect(7,258,114,5);
    g.fillStyle='#15222b';g.fillRect(10,18,108,78);g.fillStyle=accent;g.globalAlpha=.2;g.fillRect(10,18,108,78);g.globalAlpha=1;
    g.textAlign='center';g.fillStyle='#f6fcfd';g.font='900 24px sans-serif';g.fillText(top,64,49,100);g.fillText(bottom,64,77,100);
    g.font='900 50px sans-serif';g.fillText(big+unit,64,164,105);
    g.strokeStyle=accent;g.lineWidth=2;g.beginPath();g.moveTo(15,190);g.lineTo(113,190);g.stroke();
    g.fillStyle='#b5c6cf';g.font='bold 11px sans-serif';g.fillText('DRIVING ACADEMY',64,231,105);
    g.fillStyle=accent;for(let j=0;j<8;j++)g.fillRect(17+j*12,241,j%3?6:9,3);
    done();
  });
  {
    const done=box('banner',0,554,768,128);
    g.fillStyle='#172530';g.fillRect(0,0,768,128);g.fillStyle='#00bdbc';
    g.beginPath();g.moveTo(0,0);g.lineTo(68,0);g.lineTo(10,128);g.lineTo(0,128);g.fill();
    g.fillRect(0,121,768,4);g.fillStyle='#edf8fa';g.textAlign='center';g.font='italic 900 51px sans-serif';g.fillText('AUGMENT GP',390,66);
    g.font='bold 21px sans-serif';g.fillStyle='#62e4e2';g.fillText('D R I V I N G   A C A D E M Y',390,99);done();
  }
  for(const [i,[id,label]] of [['road-stop','STOPPING ZONE'],['road-apex','APEX'],['road-exit','EXIT']].entries()){
    const done=box(id,0,690+i*100,768,94);
    g.font='italic 900 76px sans-serif';g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='rgba(21,43,49,.65)';g.fillText(label,386,50,731);
    g.fillStyle=id==='road-stop'?'#fff5eb':'#b3fff6';g.fillText(label,384,47,731);done();
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.name='Academy trackside & tarmac lettering';
  map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return {map,slices};
}
