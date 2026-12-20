// Mounted production UI with receipt fixtures, not a physics/performance/device test.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
try{
  for(const [width,height,lr,bottom] of [[667,320,59,21],[844,390,47,21],[1194,834,0,0],[1366,768,0,0]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:lr,right:lr,top:0,bottom}});
    await page.route(base+'check.html',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang=ko><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel=stylesheet href=css/main.css><link rel=stylesheet href=css/ag06-hud.css><link rel=stylesheet href=css/ag06-augments.css><body><div id=view3d class="ag06 ag07" data-ag06-view=cockpit><div id=view3d-left-hud><div class="ag06-rank ag06-panel">P1</div></div><div class="ag06-timing ag06-panel">LAP</div></div></body></html>`}));
    await page.goto(base+'check.html');
    const result=await page.evaluate(async()=>{
      const {createRaceAugmentSelectionView}=await import('./js/ui/race-augment-selection.js');
      const {mountAG07AugmentFeedback}=await import('./js/ui/ag07-augment-feedback.js');
      const comboUi=await import('./js/ui/ag07-synergy-view.js');
      const raceRoot=document.querySelector('#view3d');
      const v={offer:{id:'fixture',candidates:['C01','C04','C06'],tier:'common',lap:3,rerollLocks:[]},gapMetres:null,remainingRerolls:4,totalLaps:10,owned:['L04'],position:2};
      const combo={id:'engine',type:'family',label:'고속 영역',effect:'상한 내',ingredients:['C01']};
      const sel=await createRaceAugmentSelectionView({raceRoot,selection:{snapshot:()=>v,trackName:'하버 링'},confirm(){},onTransition(){},catalog30:true,catalogSize:30,evolution:true,comboUi,comboPreview:()=>({completes:[combo]})});
      sel.sync(v,true);await document.fonts.ready;
      const intersect=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
      const rect=e=>e.getBoundingClientRect();
      const shadow=sel.host.shadowRoot;
      const coll=[];
      for(const c of shadow.querySelectorAll('.card')){
        for(const [a,b] of [['.evo-choice','.pic'],['.pic','.category'],['.category','.cardtitle'],['.cardtitle','.effect'],['.evo-choice','.num'],['.evo-choice','.badge']]){
          const px=intersect(rect(c.querySelector(a)),rect(c.querySelector(b)));
          if(px>1)coll.push([a,b,Math.round(px)]);
        }
      }
      sel.sync(v,false);
      const feedback=mountAG07AugmentFeedback(raceRoot,comboUi.createComboNotices());
      const view={cursor:1,tick:2,states:[{id:'L04',benefit:true,delta:[0,3500,-800,0]}],events:[{id:'L04',sequence:1,tick:2,kind:'effect',delta:[0,3500,-800,0]}]};
      const card={id:'C06',tier:'common',evolution:{id:'C06',available:true,evolved:true,evolvedTick:2,name:'재점화',reward:'실제 진화'}};
      const combos={completed:[{...combo,completedTick:1,active:true}]};
      const update=(tick,now,live=true,defer=false)=>feedback.update({...view,tick},{live,defer,now,tick,cards:[card],combos,motion:false});
      const visible=()=>[...raceRoot.querySelectorAll('.ag07-notice-deck:not([hidden]) .notice-card')].map(e=>e.dataset.event);
      const overlaps=[];
      const checkBounds=()=>{for(const r of raceRoot.querySelectorAll('.ag07-notice-deck:not([hidden]) .notice-card'))for(const k of ['.ag06-rank','.ag06-timing'])if(intersect(rect(r),rect(raceRoot.querySelector(k)))>1)overlaps.push(k);};
      update(2,0,true,true); const blocked=visible();
      update(14,210,true,true);update(302,5000,true,true);const cues=[],seen=[];
      for(const [t,now] of [[303,5016],[393,6516],[453,7516],[573,9516],[723,12016]]){
        const cue=update(t,now);if(cue)cues.push(cue.token);seen.push(...visible());checkBounds();
      }
      update(724,12032,false);const post=update(725,12048);
      return {coll,blocked,overlaps,cues,seen,post};
    });
    console.log(width+'×'+height,JSON.stringify(result));
    await page.close();
    assert.deepEqual(result.coll,[],'card labels overlap artwork, selection or effect');
    assert.deepEqual(result.overlaps,[]);assert.deepEqual(result.blocked,[]);
    for(const type of ['evolution','synergy','effect'])assert.ok(result.seen.includes(type),'missed '+type);
    assert.equal(result.post,null,'pause replayed a combo cue');
  }
}finally{await browser.close();server.close();}
