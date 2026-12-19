import { AG07_COURSES } from './ag07-courses.js';
import { readAG07Preferences, resolveAG07Preferences, saveAG07Preference } from './ag07-preferences.js';
import { buildTrack } from '../sim/track.js';

const grid=document.querySelector('#ag07-course-grid');
const NS='http://www.w3.org/2000/svg';
const el=(tag,cn,text)=>{const n=document.createElement(tag);if(cn)n.className=cn;if(text)n.textContent=text;return n;};
const menuOptions=key=>document.querySelector('input[name='+key+']:checked')?.value;
const links=[];
const params=new URLSearchParams(location.search);
const cameraControls=[...document.querySelectorAll('input[name=camera]')];
const incomingCamera=params.get('cam');
let explicitCamera=cameraControls.some(node=>node.value===incomingCamera)?incomingCamera:null;
const initialCamera=resolveAG07Preferences(new URLSearchParams(),readAG07Preferences()).camera;
for(const control of cameraControls){
  control.checked=control.value===(explicitCamera??initialCamera);
  control.addEventListener('change',()=>{
    if(!control.checked)return;
    explicitCamera=control.value;
    saveAG07Preference('camera',explicitCamera);
    updateLinks();
  });
}
function updateLinks(){
  for(const [a,c] of links) {
    const q=new URLSearchParams({view:'3d',race:'1',art:'ag07',track:c.id});
    if(explicitCamera)q.set('cam',explicitCamera);
    const diff=menuOptions('difficulty');
    if(diff==='easy'||diff==='hard')q.set('diff',diff);
    a.href='./?'+q;
  }
}
function map(t){
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox','0 0 80 52');
  svg.setAttribute('aria-hidden','true');
  if(!t)return svg;
  let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity;
  for(let i=0;i<t.count;i++){loX=Math.min(loX,t.xs[i]);hiX=Math.max(hiX,t.xs[i]);loY=Math.min(loY,t.ys[i]);hiY=Math.max(hiY,t.ys[i]);}
  const w=hiX-loX,h=hiY-loY,k=Math.min(68/Math.max(1,w),40/Math.max(1,h));
  const coords=[];
  for(let i=0;i<t.count;i+=7)coords.push(((t.xs[i]-(loX+hiX)/2)*k+40).toFixed(1)+','+((t.ys[i]-(loY+hiY)/2)*k+26).toFixed(1));
  const d='M'+coords.join('L')+'Z';
  for(const cn of ['halo','track']){
    const path=document.createElementNS(NS,'path');path.setAttribute('class',cn);path.setAttribute('d',d);svg.append(path);
  }
  return svg;
}
function card(c,t){
  const a=el('a','course');a.setAttribute('aria-label',c.ko+' 경기 열기');
  a.style.setProperty('--accent',c.accent);
  const tBits=el('div','');
  tBits.append(el('span','badge',String(c.order).padStart(2,'0')+' · '+c.label),el('h2','',c.ko),el('span','latin',c.en),
    el('span','meta',(t?(t.length/1000).toFixed(2)+' km · ':'')+c.tag));
  const art=el('div','');art.append(map(t),el('div','arrow','▶'));
  a.append(tBits,art);links.push([a,c]);return a;
}
async function courseTable(){
  const definitions={};
  await Promise.allSettled([
    fetch('./data/tracks.json').then(r=>r.json()).then(r=>{definitions['harbor-ring']=r.tracks['harbor-ring'];}),
    fetch('./data/ag07-courses.json').then(r=>r.json()).then(r=>Object.assign(definitions,r.tracks)),
  ]);
  const nodes=[];
  for(const c of AG07_COURSES){
    let track=null;
    try{if(definitions[c.id])track=buildTrack(definitions[c.id]);}catch{}
    nodes.push(card(c,track));
  }
  grid.replaceChildren(...nodes);grid.setAttribute('aria-busy','false');updateLinks();
}
for(const control of document.querySelectorAll('input[name=difficulty]'))control.addEventListener('change',updateLinks);
courseTable();
