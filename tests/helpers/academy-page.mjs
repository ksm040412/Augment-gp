// 실제 AG07 화면에서 아카데미 수업을 여는 브라우저 검사 도우미. 화면 반복만 손으로 돌리고(60Hz), 판정·물리·저장은 그대로 둔다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {startServer,BASE} from '../../tools/serve.mjs';
export async function academySite(){
  const {chromium}=createRequire(import.meta.url)('playwright'),srv=await startServer(0),origin='http://127.0.0.1:'+srv.address().port+BASE;
  const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
  async function open({width=844,height=390,touch=true,scale=1}={}){
    const ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce',deviceScaleFactor:scale}),page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));page.setDefaultTimeout(90000);
    const source=readFileSync(new URL('../../js/ui/view3d.js',import.meta.url),'utf8'),site="  if (document.hidden) st.status = 'hidden';",draw="    scene.frame(dt, rearViewFrame(now));";
    assert.equal(source.split(site).length,2);assert.equal(source.split(draw).length,2);
    const body=source.replace(draw,"    if(!window.__ac||window.__ac.paint)scene.frame(dt,rearViewFrame(now));").replace(site,`
  window.__ac={paint:false,driver:null,held:new Set(),
    // 운전자는 원하는 값만 정하고, 실제로는 게임의 키 처리에 누름·뗌으로 넣는다. 조향은 앞바퀴가 원하는 각에 닿을 때까지 누른다
    key(code,on){if(this.held.has(code)===on)return;on?this.held.add(code):this.held.delete(code);window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code,bubbles:true}));},
    want(){return this.driver?.(this)??{};},
    turn(w){const gap=(w.steer??0)-drive.session.car.steer;return gap>.06?1:gap<-.06?-1:0;},
    press(w){const t=this.turn(w);
      this.key('ArrowLeft',t<0);this.key('ArrowRight',t>0);this.key('ArrowUp',(w.throttle??0)>.05);this.key('ArrowDown',(w.brake??0)>.05);},
    free(){for(const c of [...this.held])this.key(c,false);},
    get g(){return {drive,academy,track,s:drive.session.s,v:drive.view().forward,info:drive.raceInfo()};},
    async drive(body){const {aiDecide,AI_BASIC}=await import('../sim/ai.js');const {deltaS}=await import('../sim/track.js');this.mem={};
      const line=(k=.8,o=null)=>aiDecide(track,drive.session.params,drive.view(),AI_BASIC,k,null,o,Infinity,0),fn=new Function('g','line','m','deltaS',body);this.driver=body?()=>fn(this.g,line,this.mem,deltaS):null;},
    run(n,paint=false,until=null){frameStepForTest=1000/60;const stop=until&&new Function('a','d','return '+until);let i=0;
      for(;i<n;i++){if(raf){cancelAnimationFrame(raf);raf=0;}if(stop&&stop(academy.snapshot(),drive))break;
        if(this.driver&&!academy.stopped&&!academy.holding&&!drive.selection?.held)this.press(this.want());this.paint=paint&&i===n-1;loop(performance.now());}
      if(this.driver&&(academy.stopped||academy.holding||drive.selection?.held))this.free();
      if(raf){cancelAnimationFrame(raf);raf=0;}this.paint=false;return i;}};
`+site);
    await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'application/javascript',body}));
    const api={page,ctx,errors,
      run:(n,paint=false,until=null)=>page.evaluate(([n,p,u])=>__ac.run(n,p,u),[n,paint,until]),
      state:()=>page.evaluate(()=>__agp3d.snapshot()),
      lesson:()=>page.evaluate(()=>__agp3d.snapshot().academy),
      drive:body=>page.evaluate(b=>__ac.drive(b),body),
      async enter(n){await page.goto(origin+'?view=3d&race=1&academy='+n,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__ac&&document.getElementById('academy-coach'));await api.run(2);},
      async shot(path){await page.evaluate(()=>document.fonts.ready);await api.run(1,true);await page.screenshot({path});},
      // 안내 창은 0.35초 뒤부터 입력을 받는다
      async go(how='tap'){await page.waitForTimeout(400);if(how==='tap')await page.locator('#ac-go').tap();else if(how==='click')await page.locator('#ac-go').click();else await page.keyboard.press(how);await api.run(1);}};
    return api;
  }
  return {origin,open,async close(){await browser.close();srv.close();}};
}
