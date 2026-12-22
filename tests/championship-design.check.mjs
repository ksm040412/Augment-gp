// Visual-refresh checks. UI fixture results here are not game simulation evidence.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0);
const address='http://127.0.0.1:'+server.address().port+BASE+'season.html';
let browser;
const layoutErrors=[];
const seasonKey='augment-gp.championship.v1';
try{
 browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
 for(const [width,height] of [[667,320],[844,390],[930,400],[1024,420],[1024,472],[1194,834],[1536,864]]){
  const mobile=width<=1194,c=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
  const p=await c.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(address);
  const rail=p.getByRole('navigation',{name:'시즌 10전 서킷 미리보기'});
  const buttons=rail.getByRole('button'),s=()=>p.evaluate(k=>localStorage.getItem(k),seasonKey);
  const click=async x=>mobile?x.tap():x.press('Enter');
  const current=p.locator('#preview-round'), map=()=>current.getByRole('img').getAttribute('aria-label');
  await current.getByRole('img',{name:/하버 링/}).waitFor();
  assert.equal(await buttons.count(),10);
  assert.equal(await buttons.first().getAttribute('aria-pressed'),'true');
  const distance=await current.locator('.track-length').textContent();
  const exact=await p.evaluate(async()=>{
    const [{buildTrack},defs]=await Promise.all([import('./js/sim/track.js'),fetch('./data/tracks.json').then(x=>x.json())]);
    return (buildTrack(defs.tracks['harbor-ring']).length/1000).toFixed(2)+' km';
  });
  assert.equal(distance,exact);
  assert.ok(await p.locator('.garage-image').evaluate(async i=>{try{await i.decode();return i.naturalWidth>0;}catch{return false;}}));
  assert.equal(await current.locator('.harbor-art').count(),1);
  const before=await s();
  await click(buttons.last());
  await current.getByRole('img',{name:/메리디언 GP/}).waitFor();
  assert.match(await map(),/메리디언 GP/);
  assert.equal(await buttons.last().getAttribute('aria-pressed'),'true');
  assert.equal(await current.locator('.harbor-art').count(),0,'never label Harbor imagery as another circuit');
  assert.equal(await s(),before,'round preview must not create or skip a save');
  assert.equal(await p.getByRole('button',{name:/이어하기/}).isDisabled(),true);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'document horizontal overflow');
  assert.ok(await buttons.evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().height>=44)));
  assert.equal(await p.locator('.garage-image').evaluate(i=>getComputedStyle(i).objectFit),'contain','full vehicle image must not be cropped');
  if(width>=930){
    await p.evaluate(()=>window.scrollTo(0,0));
    const layout=await p.evaluate(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect().toJSON();
      return {rail:box('.season-rail'),sheet:box('.round-sheet'),deck:box('.action-deck'),garage:box('.garage-stage'),viewport:innerHeight};
    });
    assert.ok(layout.rail.right<=layout.garage.left && layout.rail.bottom<=layout.sheet.top && layout.sheet.bottom<=layout.deck.top,'reference order on landscape/tablet: timeline and track left of garage; actions below');
    if(layout.deck.bottom>layout.viewport)layoutErrors.push(width+'×'+height+': action deck must fit the viewport, bottom '+layout.deck.bottom);
  }
  if(width<930){
    await p.evaluate(()=>window.scrollTo(0,0));
    const deck=p.locator('.action-deck');
    // 나머지 크기도 모두 검사한 뒤 끝에서 실패시킨다
    const top=await deck.evaluate(d=>d.getBoundingClientRect().top);if(top+44>height)layoutErrors.push(width+'×'+height+': primary controls must be reachable in the first viewport, top '+top);
    assert.ok(await p.evaluate(()=>Boolean(document.querySelector('.action-deck').compareDocumentPosition(document.querySelector('.season-rail')) & Node.DOCUMENT_POSITION_FOLLOWING)),'compact tab order follows visual order');
  }
  assert.equal(await p.getByRole('link',{name:/단일 경기/}).getAttribute('href'),'./ag07.html');
  assert.deepEqual(errors,[]);
  console.log(width+'×'+height+' — '+(mobile?'touch':'keyboard')+', 10 previews, real track length, garage, no storage rewrite');
  await c.close();
 }
 // Seed a synthetic display-only completed round to verify that preview and current race are independent.
 const p=await browser.newPage({viewport:{width:1194,height:834}});
 await p.goto(address);
 const id=await p.evaluate(async()=>{
   const {createChampionship,recordChampionshipResult}=await import('./js/sim/championship.js');
   const {saveChampionshipLocked}=await import('./js/ui/championship-storage.js');
   const s=createChampionship({seed:137,difficulty:'hard',id:'design-fixture'});
   const a=await saveChampionshipLocked(s,{expectedState:null});if(!a.ok)throw Error(a.error);
   const entries=[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,elapsedTime:400+i,finishTime:406+i,bestLap:36,augments:['L04','R05','L01','C01']}));
   const ns=recordChampionshipResult(s,{round:1,trackId:'harbor-ring',result:{pointsTotal:39,entries}});
   const b=await saveChampionshipLocked(ns,{expectedState:s});if(!b.ok)throw Error(b.error);
   return b.state.id;
 });
 await p.reload();
 const rail=p.getByRole('navigation',{name:'시즌 10전 서킷 미리보기'});
 await rail.locator('[aria-current=step]').waitFor();
 assert.match(await rail.locator('[aria-current=step]').getAttribute('aria-label'),/에어로 필드/);
 const first=rail.getByRole('button',{name:/하버 링/});assert.match(await first.getAttribute('aria-label'),/완료/);
 await rail.getByRole('button',{name:/메리디언 GP/}).click();
 assert.match(await rail.locator('[aria-current=step]').getAttribute('aria-label'),/에어로 필드/);
 await p.getByRole('button',{name:/이어하기/}).click();
 await p.getByRole('button',{name:'2전 경기 소개'}).waitFor();
 assert.match(new URL(p.url()).searchParams.get('id')??'',new RegExp(id));
 console.log('Saved-round display — timeline preview never changes which round Continue opens.');
 assert.deepEqual(layoutErrors,[]);
}finally{
 await browser?.close();
 await new Promise(r=>server.close(r));
}
