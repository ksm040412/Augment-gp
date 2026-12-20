// Integration of the existing AG06 receipt HUD in the official AG07 Harbor race.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { streamSeed } from '../js/sim/rng.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { racePaces, raceStyles, raceGridSettings } from '../js/ui/race-setup.js';
import { TRIAL_AUGMENTS } from '../js/sim/augment-catalog.js';
import { AG06_RARITIES } from '../js/ui/ag06-augments.js';
import { createTestDriver } from './helpers/driver.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const grid=raceGridSettings(), setup={round:1,difficulty:'normal'};
const model=createRaceLoop(track,{order:grid.order,paces:racePaces(setup),styles:raceStyles(),selectAugments:true,
  selectionSeed:streamSeed(grid.seasonSeed,'race-card:1')});
const pilot=createTestDriver(track,DEFAULT_CAR), ms=1000/60, plan=[], options=[];
let t=0;
model.frame(t,true,true);
while(options.length<4&&model.race.tick<30000){
  if(model.selection.held){
    const o=model.selection.snapshot().offer;
    const id=o.candidates.find(c=>!['L02','L03'].includes(c))??o.candidates[0];
    options.push({lap:o.lap,id,tick:model.race.tick});
    assert.ok(model.confirmSelection({offerId:o.id,cardId:id}).ok);
    model.frame(t,true,true);
  }
  const controls=pilot(model.session);
  plan.push(controls);model.playInputs([controls]);model.frame(t+=ms,true,true);
}
assert.deepEqual(options.map(({lap,id})=>[id,lap]),[['L06',1],['L05',3],['C01',5],['C05',7]]);
const exe=process.env.AGP_CHROMIUM, server=await startServer(0), base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({...(exe&&{executablePath:exe}),args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{
  const p=await browser.newPage({viewport:{width:667,height:320},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
  const errors=[],outside=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))outside.push(r.url());});
  // Advance the official loop deterministically. Only heavy draw calls are
  // thinned between checkpoints; real input, selection, physics and DOM are intact.
  await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const response=await route.fetch(), source=await response.text();
    const render='    scene.frame(dt, rearViewFrame(now));';
    const locate='  if (document.hidden) st.status';
    assert.equal(source.split(render).length,2);
    assert.equal(source.split(locate).length,2);
    const body=source.replace(render,'    if(!window.__hudQA || st.frames%675===0 || window.__hudDraw)scene.frame(dt, rearViewFrame(now));')
      .replace(locate,[
        '    window.__hudAttach=()=>{',
        '      const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};',
        '      stop(); frameStepForTest=1000/60;',
        '      window.__hudQA={frame(draw=false){stop();window.__hudDraw=draw;loop(performance.now());stop();},',
        '        offer(){return drive.selection.held;},tick(){return drive.race.tick;}};',
        '    };',
        locate,
      ].join('\n'));
    await route.fulfill({response,body});
  });
  const offer=p.locator('#race-augment-overlay'), hud=p.locator('.ag06-owned-cards'), menu=p.locator('#ag06-pause-menu');
  const control=key=>menu.locator('[data-ag06-action="'+key+'"]:visible');
  const shot=async tag=>{if(process.env.AGP_OWNED_SHOTS)await p.screenshot({path:process.env.AGP_OWNED_SHOTS+'-'+tag+'.png'});};
  const snap=()=>p.evaluate(()=>__agp3d.snapshot());
  const advance=(n,draw=false)=>p.evaluate(([count,wantDraw])=>{for(let i=0;i<count;i++)__hudQA.frame(wantDraw&&i===count-1);},[n,draw]);
  await p.goto(base+'?view=3d&race=1&dpr=1&launchSeed=59&stage4=0&cam=tcam');
  await offer.locator('.card').first().waitFor();
  await p.evaluate(()=>window.__hudAttach());
  await p.evaluate(frames=>__agp3d.playInputs(frames),plan);
  assert.equal((await snap()).art,'ag07');
  assert.equal(await hud.locator(':scope > li').count(),0);
  const pads=()=>p.locator('#pads button').evaluateAll(nodes=>nodes.map(n=>{
    const r=n.getBoundingClientRect();return [n.dataset.control,r.x,r.y,r.width,r.height];
  }));
  const own=async entries=>{
    assert.deepEqual((await snap()).ag06.owned.map(c=>[c.id,c.acquiredLap]),entries);
    const rows=await hud.locator(':scope > li').evaluateAll(nodes=>nodes.map(x=>{
      const i=x.querySelector('img');
      return [x.dataset.cardId,x.dataset.tier,x.querySelectorAll('.ag06-owned-cuts i').length,
        i.complete&&i.naturalWidth>0,new URL(i.src).pathname,x.getAttribute('aria-label')];
    }));
    assert.deepEqual(rows.map(r=>r.slice(0,5)),entries.map(([id])=>{
      const tier=TRIAL_AUGMENTS[id].tier;
      return [id,tier,AG06_RARITIES[tier].cuts,true,BASE+'art/ag06/icons/augment-'+id.toLowerCase()+'.svg'];
    }));
    for(const row of rows)assert.ok(row[5].includes(TRIAL_AUGMENTS[row[0]].name));
  };
  const held=[];
  let originalPads=null;
  for(const {id,lap,tick} of options){
    await p.evaluate(({want})=>{for(let i=0;i<16000&&__hudQA.tick()<want&&!__hudQA.offer();i++)__hudQA.frame();},{want:tick});
    const before=await snap();
    assert.equal(before.raceSelection.offer?.lap,lap,JSON.stringify({expected:tick, observed:before.drive.tick, car:before.drive.race.cars[0], offer:before.raceSelection.offer}));
    assert.equal((await snap()).drive.tick,tick);
    await offer.locator('.card[data-card-id='+id+']').tap();
    assert.deepEqual((await snap()).raceSelection.owned,held.map(x=>x[0]),'preview is not ownership');
    await offer.locator('#confirm').tap();
    await advance(lap===1?2:151,true);
    held.push([id,lap]);
    await hud.locator('img').evaluateAll(nodes=>Promise.all(nodes.map(n=>n.decode())));
    await own(held);
    console.log('actual confirmed receipt',id,lap,tick);
    if(lap===1){
      originalPads=await pads();
    }
  }

  assert.deepEqual(await pads(),originalPads);
  const checkLayout=()=>p.evaluate(()=>{
    const rect=(s)=>{const {left,right,top,bottom,x,y,width,height}=document.querySelector(s).getBoundingClientRect();return {left,right,top,bottom,x,y,width,height};};
    const a=rect('#view3d-rear-mirror'), b=rect('#pads button[data-control=brake]'), c=rect('.ag06-owned-cards');
    const intersects=(u,v)=>u.left<v.right&&u.right>v.left&&u.top<v.bottom&&u.bottom>v.top;
    const hit=(x,y)=>document.elementFromPoint(x,y)?.closest('#pads button')?.dataset.control;
    return {overlap:intersects(b,a)||intersects(b,c)||intersects(a,c),a,b,c,
      hits:[hit(b.x+b.width/2,b.y+b.height/2),hit(b.x+3,b.y+b.height/2),hit(b.right-3,b.y+b.height/2),hit(b.x+b.width/2,b.bottom-3)]};
  });
  for(const mode of ['tcam','cockpit']){
    assert.equal((await snap()).view,mode);
    await p.locator('#view3d-pause').tap();
    const paused=await snap();
    await control('owned').tap();
    const details=menu.locator('.ag06-owned-full-card');
    await details.last().waitFor();
    assert.deepEqual(await details.evaluateAll(nodes=>nodes.map(n=>[n.dataset.cardId,n.querySelector('.ag06-owned-lap').textContent,
      n.querySelector('.ag06-owned-tier-label').textContent,n.querySelector('h3').textContent,n.querySelector('.ag06-owned-description').textContent])),
      held.map(([id,lap])=>[id,lap+'랩 획득',AG06_RARITIES[TRIAL_AUGMENTS[id].tier].label,TRIAL_AUGMENTS[id].name,TRIAL_AUGMENTS[id].desc]));
    const frozen=await menu.locator('.ag06-owned-details').innerText();
    await advance(40);
    assert.equal((await snap()).drive.tick,paused.drive.tick);
    assert.equal(await menu.locator('.ag06-owned-details').innerText(),frozen);
    await shot('owned-'+mode);
    await p.keyboard.press('Escape');
    await control('settings').tap();
    const mirror=menu.locator('[data-ag06-setting=rearView]');
    if((await mirror.getAttribute('aria-checked'))==='false')await mirror.tap();
    await p.keyboard.press('Escape');
    await control('resume').tap();
    await advance(2,true);
    assert.equal((await snap()).ag06.settings.rearView,true);
    assert.ok(await p.locator('#view3d-rear-mirror').isVisible());
    const {overlap,a,b,c,hits}=await checkLayout();
    assert.ok(b.width>=44&&b.height>=44);
    assert.ok(a.width>0&&a.height>0&&c.width>0&&c.height>0);
    assert.equal(overlap,false);
    assert.deepEqual(hits,['brake','brake','brake','brake']);
    assert.deepEqual(await pads(),originalPads,'no touch-area shrink, even with four equipped');
    await shot('mirror-'+mode);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:7}]});
    assert.equal((await snap()).drive.input.brake,1);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal((await snap()).drive.input.brake,0);
    console.log(mode,'667×320 (59px sides, 21px bottom): 4 badges, rear and brake separate; real brake press/release',JSON.stringify({a,b,c}));
    if(mode==='tcam'){
      await p.locator('#view3d-view').tap();
      await advance(2,true);
    }
  }
  await p.locator('#view3d-pause').tap();await control('restart').tap();
  await Promise.all([p.waitForNavigation(),control('restart-confirm').tap()]);
  await offer.locator('.card').first().waitFor();
  assert.deepEqual((await snap()).ag06.owned,[]);
  assert.equal(await hud.locator(':scope > li').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('four real 1/3/5/7-lap receipts; canonical names, rarity, icons, details and pause; restart clears ownership');
}finally{await browser.close();server.close();}
