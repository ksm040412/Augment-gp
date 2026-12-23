// Generated brief is derived from real course geometry and roster, not kept
// as a second editable source of lengths, paths or advice. No build at play.
import fs from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const write=(p,s)=>fs.writeFileSync(new URL('../'+p,import.meta.url),s);
const old=JSON.parse(read('data/tracks.json')).tracks,defs={...old,...JSON.parse(read('data/ag07-courses.json')).tracks};
const brief=Object.fromEntries(AG07_COURSES.map(c=>{
  const t=buildTrack(defs[c.id]),x0=Math.min(...t.xs),x1=Math.max(...t.xs),y0=Math.min(...t.ys),y1=Math.max(...t.ys);
  const k=Math.min(172/Math.max(1,x1-x0),82/Math.max(1,y1-y0)),coord=i=>[(96+(t.xs[i]-(x1+x0)/2)*k).toFixed(1),(49+(t.ys[i]-(y1+y0)/2)*k).toFixed(1)];
  const pts=[];for(let i=0;i<t.count;i+=22)pts.push(coord(i).join(','));
  return [c.id,{id:c.id,ko:c.ko,en:c.en,hint:c.hint,length:+t.length.toFixed(3),d:'M'+pts.join('L')+'Z',start:coord(0)}];
}));
const file='js/ui/race-loading-entry.js',html='index.html';
const script=read(file).replace(/(\/\/ BEGIN GENERATED BRIEF\n)[\s\S]*?(\n  \/\/ END GENERATED BRIEF)/,(_,a,b)=>a+'  const COURSES='+JSON.stringify(brief)+';'+b);
const index=read(html)
  .replace(/(<style id="race-loading-critical">\n)[\s\S]*?(<\/style>)/,(_,a,b)=>a+read('css/race-loading.css')+b)
  .replace(/(<script id="race-loading-inline">\n)[\s\S]*?(<\/script>)/,(_,a,b)=>a+script+b);
if(process.argv.includes('--check')){if(script!==read(file)||index!==read(html))throw Error('Race loading brief / critical shell out of date');}
else{write(file,script);write(html,index);}
