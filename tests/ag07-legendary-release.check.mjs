// Software Chromium route and mixed-cache checks with real AG07 boot.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const repo=new URL('../',import.meta.url);
const publicBase=process.env.AGP_PUBLIC;
const server=publicBase?null:await startServer(0),base=publicBase??('http://127.0.0.1:'+server.address().port+BASE);
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try {
  const paths=[
    ['default',{},'', 'harbor-ring',32,'integrated','c','17',['L13','L12','L07']],
    ['other circuit',{},'', 'lumen-city',31,'integrated','c','17'],
    ['comparison OFF',{},'&legendary=0','harbor-ring',30,null],
    ['older B/−15',{},'&legendary=candidate','harbor-ring',32,null],
    ['cached previous view',{'/js/ui/view3d.js':'cb20ad2'},'','harbor-ring',30,null],
    ['cached previous route resolver',{'/js/ui/ag07-race-options.js':'cb20ad2'},'','harbor-ring',30,null],
    ['cached old runtime and comparison rules',{'/js/sim/race-loop.js':'e6ebed9'},'','harbor-ring',30,null],
    ['cached pre-factor picker',{'/js/ui/race-augment-selection.js':'c0ed06a'},'','harbor-ring',30,null],
  ];
  for (const [label,stale,suffix,track,size,preset,l04,l08,candidates] of paths.filter(x=>!publicBase||Object.keys(x[1]).length===0)){
    const page=await browser.newPage({viewport:{width:1194,height:834},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    for(const [path,sha] of Object.entries(stale)){
      const body=execFileSync('git',['show',sha+':'+path.slice(1)],{cwd:repo,encoding:'utf8'});
      await page.route(url=>url.pathname.endsWith(path),r=>r.fulfill({contentType:'text/javascript',body}));
    }
    await page.goto(base+'?view=3d&race=1&track='+track+'&seasonSeed=10&launchSeed=59'+suffix,{waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>document.body.dataset.bootError||window.__agp3d?.snapshot().raceSelection?.offer,{},{timeout:120000});
    const state=await page.evaluate(()=>({err:document.body.dataset.bootError,ag:window.__agp3d?.snapshot().ag07,
      offer:window.__agp3d?.snapshot().raceSelection?.offer,boot:[...document.scripts].at(-1)?.src}));
    assert.equal(state.err,undefined,label+JSON.stringify(errors));assert.deepEqual(errors,[],label);
    assert.equal(state.ag.catalogSize,size,label);assert.equal(state.ag.legendaryPreset??null,preset,label);
    if(l04)assert.deepEqual(state.ag.legendaryOverrides,{l04,l08},label);
    if(candidates)assert.deepEqual(state.offer.candidates,candidates,label);
    console.log(label,JSON.stringify({size,arm:state.ag.legendaryOverrides,mode:state.ag.legendaryTrial,offer:state.offer.candidates}));
    await page.close();
  }
  for(const [suffix,sizes] of [['',[32,31]],['?legendary=0',[30,29]],['?legendary=candidate',[32,31]],['?catalog=20',[20,0]]]){
    const page=await browser.newPage();
    await page.goto(base+'ag07.html'+suffix,{waitUntil:'domcontentloaded',timeout:120000});
    const grid=page.locator('#ag07-course-grid[aria-busy=false]');await grid.waitFor({timeout:120000});
    const entries=await grid.locator('a.course').evaluateAll(ns=>ns.map(a=>[a.search,a.querySelector('.availability').textContent]));
    assert.equal(entries.length,10);assert.equal(entries[0][1],'증강 '+sizes[0]+'종');
    for(const [q,label] of entries.slice(1))assert.equal(label,sizes[1]?'증강 '+sizes[1]+'종':'연습 · 증강 없음',q);
    assert.equal(new URLSearchParams(entries[0][0]).get('legendary'),new URLSearchParams(suffix).get('legendary'));
    console.log('chooser',suffix||'default',sizes);await page.close();
  }
}finally{await browser.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}}
