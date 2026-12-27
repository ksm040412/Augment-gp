// 시너지 규칙 2 · 그리드 계약 화면 검사 (Chromium, 소프트웨어 WebGL. 실기기 결과가 아니다)
//   AGP_RULES_ONLY=legacy  실제 v0.2.81(341d9bb) 파일로 저장한 시즌 경기를 새 코드로 이어 달린다
//   AGP_RULES_ONLY=rules2  실제 v0.2.91(4e25d1e) 파일로 저장한 시즌 경기를 옛 카드 수치로 이어 달린다
//   AGP_RULES_ONLY=choice  선택 화면의 1단계·완성 문구, L03 카드, HUD 작동 표시
//   AGP_RULES_ONLY=sprint  4랩 경기의 2장 완성: 선택 화면·HUD·결과 화면
//   AGP_RULES_SHOTS=폴더   사진 저장
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const only=process.env.AGP_RULES_ONLY,shots=process.env.AGP_RULES_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const root=new URL('..',import.meta.url),server=await startServer(0),origin='http://127.0.0.1:'+server.address().port,base=origin+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const errors=[],prefix='augment-gp.championship.checkpoint.v1.';
const HOOK=`window.__rulesQa=(()=>{const stop=()=>{if(raf)cancelAnimationFrame(raf);raf=0;};let draw=true,policy=null,api=null,carry=[0,0,0];
  // 시즌 저장은 사람 입력을 기록해 되풀이하므로 운전자를 바꾸지 않고 버튼 입력만 넣는다
  const press=()=>{const r=drive.race,c=r.byId[drive.carId];if(r.tick<=api.goTickOf(r.lights)+10)return drive.setInput({steer:0,steerHeld:false,throttle:0,manualThrottle:false,brake:0});
    const f=policy.peek({tick:r.tick+1,state:api.sessionView(c.session),lead:api.carAhead(r,c),traffic:api.nearbyTraffic(r,c)});policy.commit();
    const [steer,t,b]=[f.steer,f.throttle,f.brake].map((x,k)=>{carry[k]+=x;const d=carry[k]>=.5?1:carry[k]<=-.5?-1:0;carry[k]-=d;return d;});
    drive.setInput({steer,steerHeld:steer!==0,throttle:t>0?1:0,manualThrottle:t>0,brake:b>0?1:0});if(f.recover)drive.requestRecover();};
  return {
  draw:()=>draw,race:()=>drive.race,
  async attach(){stop();frameStepForTest=1000/60;const [{setDriver},{createAiDriver}]=await Promise.all([import('../sim/race.js'),import('../sim/ai.js')]);
    setDriver(drive.race,drive.carId,createAiDriver(drive.carId,drive.race.track,{pace:1}),{log:false});},
  async pilot(){stop();frameStepForTest=1000/60;const [a,b,c,d]=await Promise.all([import('../sim/ai.js'),import('../sim/session.js'),import('../sim/contact.js'),import('../sim/race.js')]);api={...b,...c,...d};policy=a.createAiDriver(drive.carId,drive.race.track,{pace:1});},
  run(n){stop();for(let i=0;i<n;i++){draw=i===n-1;if(policy&&!preparing()&&!paused&&!drive.selection.held)press();loop(performance.now());stop();if(drive.selection.held)break;}draw=true;return drive.race.tick;}};})();`;
function hooked(source){
  const at="  if (document.hidden) st.status = 'hidden';",draw='    scene.frame(dt, rearViewFrame(now));';
  assert.equal(source.split(at).length,2);assert.equal(source.split(draw).length,2);
  return source.replace(draw,'    if(!window.__rulesQa||window.__rulesQa.draw())scene.frame(dt,rearViewFrame(now));').replace(at,HOOK+at);
}
async function context(storageState){
  const c=await browser.newContext({storageState,hasTouch:true,isMobile:true,viewport:{width:844,height:390},deviceScaleFactor:shots?2:1,serviceWorkers:'block'});
  await c.addInitScript(()=>{if(!location.pathname.endsWith('/season.html'))return;const orig=crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto,'getRandomValues',{value(b){if(b instanceof Uint32Array&&b.length===1){b[0]=93;return b;}return orig(b);}});});
  return c;
}
async function useOld(c,OLD){
  await c.route(url=>url.href.startsWith(base),async route=>{
    const path=decodeURIComponent(new URL(route.request().url()).pathname.slice(BASE.length))||'index.html';
    if(!/\.(?:js|mjs|html|css|json)$/.test(path))return route.continue();
    let body;try{body=execFileSync('git',['show',OLD+':'+path],{cwd:root,maxBuffer:1<<26,stdio:['ignore','pipe','ignore']});}catch{return route.fulfill({status:404,body:''});}
    if(path==='js/ui/view3d.js')body=hooked(body.toString());
    const type=/\.m?js$/.test(path)?'text/javascript':path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'application/json';
    return route.fulfill({contentType:type+'; charset=utf-8',body});
  });
}
const useNew=c=>c.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:hooked(readFileSync(new URL('js/ui/view3d.js',root),'utf8'))}));
async function open(c){const p=await c.newPage();p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));return p;}
const ready=p=>p.waitForFunction(()=>window.__rulesQa&&window.__agp3d?.snapshot()?.firstFrameMs!=null,null,{timeout:120000});
const cards=p=>p.locator('#race-augment-overlay .card[data-card-id]');
const pick=async(p,id)=>{await (id?p.locator('#race-augment-overlay .card[data-card-id='+id+']'):cards(p).first()).evaluate(n=>n.click());await p.locator('#race-augment-overlay #confirm').evaluate(n=>n.click());};
const saved=p=>p.evaluate(k=>{const n=Object.keys(localStorage).find(x=>x.startsWith(k));return n?JSON.parse(localStorage.getItem(n)):null;},prefix);
const rules=p=>p.evaluate(async()=>{const r=__rulesQa.race(),{legendaryOverridesOf}=await import('./js/sim/augment.js');return {rules:r.synergyTrial?.rules??1,l03:legendaryOverridesOf(r)?.l03??null,set:legendaryOverridesOf(r)?.rules??null};});
async function drive(p,until,max=90){let last;for(let i=0;i<max;i++){const x=await p.evaluate(()=>{__rulesQa.run(300);const s=__agp3d.snapshot();return {held:!!s.raceSelection?.offer,tick:s.drive.tick};});last=x;if(until(x))return x;}throw Error('도달하지 못함 '+JSON.stringify([last,await p.evaluate(()=>{const s=__rulesQa.race().byId['car-0'].session;return [s.lap,s.s,document.body.innerText.slice(0,300)];})]));}

// was: 1 = v0.2.81(규칙 표시 없음), 2 = v0.2.91(synergyRules 2)
async function legacy(was){
  const mark=was===1?undefined:2,said=was===1?'이전 시너지 규칙으로 이어집니다':'이전 카드 규칙으로 이어집니다';
  const a=await context();await useOld(a,was===1?'341d9bb':'4e25d1e');const p=await open(a);await p.goto(base+'season.html');
  await p.getByRole('button',{name:/새 시즌/}).click();
  for(const name of ['시즌 생성','1전 경기 소개','경기 시작'])await p.getByRole('button',{name,exact:true}).click();
  await p.waitForURL('**/*seasonRound=1*');const url=p.url();await ready(p);
  await pick(p);await p.waitForFunction(k=>{const n=Object.keys(localStorage).find(x=>x.startsWith(k));return n&&JSON.parse(localStorage.getItem(n)).payload?.rows?.length>0;},prefix);
  const before=await saved(p);assert.equal(before.payload.synergyRules,mark,'옛 저장의 규칙 표시');
  const owned=before.payload.rows.find(r=>r[0]==='e')[1],storage=await a.storageState();await a.close();

  const b=await context(storage);await useNew(b);const q=await open(b);await q.goto(url);
  await q.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});await ready(q);
  assert.deepEqual(await rules(q),was===1?{rules:1,l03:null,set:null}:{rules:2,l03:'2',set:null});
  await q.evaluate(()=>__rulesQa.run(0)); // 그리기를 쉬어 느린 소프트웨어 렌더링이 안내 8초를 다 쓰지 않게 한다
  const notice=q.getByText(said,{exact:false});await notice.waitFor();
  assert.deepEqual(await q.evaluate(()=>{const a=document.querySelector('#view3d-checkpoint-status').getBoundingClientRect();return [...document.querySelectorAll('#view3d-pause,#pads button,#lights,.ag07-minimap')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top;}).map(n=>n.id||n.className);}),[],'안내가 버튼·HUD를 덮지 않는다');
  if(shots)await q.screenshot({path:shots+'/legacy-notice-'+was+'.png'});
  assert.deepEqual(await q.evaluate(()=>__agp3d.snapshot().raceSelection.owned),[owned]);
  await q.evaluate(()=>__rulesQa.pilot());await drive(q,x=>x.held);await pick(q);
  await q.waitForFunction(([k,n])=>{const x=Object.keys(localStorage).find(y=>y.startsWith(k));return JSON.parse(localStorage.getItem(x)).sequence>n;},[prefix,before.sequence]);
  const after=await saved(q);assert.equal(after.payload.synergyRules,mark,'이어 달린 뒤에도 예전 규칙으로 저장');
  // 한 번 더 닫았다 열어도 예전 규칙으로 이어진다
  await q.goto(url);await q.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});await ready(q);assert.equal((await rules(q)).rules,was);
  // 이 경기를 처음부터 다시 하면 새 규칙이다
  await b.close();const c=await context();await useNew(c);const n=await open(c);await n.goto(base+'season.html');
  await n.getByRole('button',{name:/새 시즌/}).click();
  for(const name of ['시즌 생성','1전 경기 소개','경기 시작'])await n.getByRole('button',{name,exact:true}).click();
  await n.waitForURL('**/*seasonRound=1*');await ready(n);assert.deepEqual(await rules(n),{rules:3,l03:'2',set:'3'});
  await pick(n);await n.waitForFunction(k=>{const x=Object.keys(localStorage).find(y=>y.startsWith(k));return x&&JSON.parse(localStorage.getItem(x)).payload?.rows?.length>0;},prefix);
  assert.equal((await saved(n)).payload.synergyRules,3);
  const u=n.url();await n.goto(u);await n.waitForSelector('[data-checkpoint-restored="true"]',{state:'attached',timeout:120000});await ready(n);assert.equal((await rules(n)).rules,3);
  assert.equal(await n.getByText(/이전 (시너지|카드) 규칙으로/).count(),0);await c.close();
  console.log('PASS 실제 '+(was===1?'v0.2.81':'v0.2.91')+' 저장 → 옛 규칙으로 이어하기·재저장·재개, 새 시즌은 새 규칙');
}
async function choice(){
  const c=await context();await useNew(c);const p=await open(c),cdp=await c.newCDPSession(p);
  const url=s=>base+'?view=3d&race=1&art=ag07&track=harbor-ring&dpr=1&launchSeed=59&seasonSeed='+s;
  // 첫 선택에 L03이 나오는 시즌 시드를 게임과 같은 계산으로 찾는다
  const {createTrialSelection,openTrialOffer}=await import('../js/sim/augment-selection.js'),{raceCardSeed}=await import('../js/ui/race-setup.js'),{courseTrack}=await import('../tools/find-synergy-seeds.mjs');
  const track=courseTrack('harbor-ring'),order=['car-1','car-2','car-3','car-4','car-5','car-6','car-7','car-0'];
  const offer=seed=>openTrialOffer(createTrialSelection({raceId:'x',seed:raceCardSeed(seed,1,59),catalog30:true,legendaryTrial:'candidate',legendaryOverrides:{l04:'c',l08:'17',l03:'2',rules:'3'}}),{raceId:'x',carId:'car-0',lap:1,context:{track,preStart:true,initialOrder:order,order}}).offer.candidates;
  let seed=1;while(!offer(seed).includes('L03'))seed++;
  await p.goto(url(seed));await cards(p).first().waitFor();await ready(p);
  const card=p.locator('#race-augment-overlay .card[data-card-id=L03]');
  assert.match((await card.locator('.effect').innerText()).replace(/\s+/g,' '),/리롤 최대 2개.*3위 이내 속도·가속 \+3%$/);
  const fits=()=>p.locator('#race-augment-overlay').evaluate(h=>[...h.shadowRoot.querySelectorAll('.card')].flatMap(c=>{
    const bad=[],box=n=>c.querySelector(n)?.getBoundingClientRect(),t=box('.cardtitle'),a=box('.category.combo'),e=c.querySelector('.effect'),r=e.getBoundingClientRect(),f=c.getBoundingClientRect();
    if(a&&a.bottom>t.top+.5)bad.push(c.dataset.cardId+' 시너지 줄이 이름을 덮음');if(r.left<f.left||r.right>f.right+.5||r.bottom>f.bottom)bad.push(c.dataset.cardId+' 효과 글자 넘침');
    const fx=c.querySelector('.combo-fx');if(fx&&fx.getBoundingClientRect().height<7)bad.push(c.dataset.cardId+' 효과 줄이 안 보임');
    const cat=c.querySelector('.category.combo');if(cat&&fx&&fx.getBoundingClientRect().bottom>cat.getBoundingClientRect().bottom+1)bad.push(c.dataset.cardId+' 효과 줄 잘림');return bad;}));
  const sizes=[[667,320,59,21],[844,390,47,21],[932,430,59,21],[956,440,62,21],[1194,834,0,0],[1366,768,0,0]];
  const each=async(name,test)=>{for(const [width,height,lr,bottom] of sizes){await p.setViewportSize({width,height});await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:lr,right:lr,top:0,bottom}});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));if(shots)await p.screenshot({path:shots+'/'+name+'-'+width+'.png'});await test(width+'x'+height);}};
  // L03 요약은 두 줄이고, 나가기 버튼(44px)과 글자는 위쪽 띠 안에 있고, 아래 버튼까지 한 화면에 들어온다
  const neat=()=>p.locator('#race-augment-overlay').evaluate((h,inset)=>{const q=n=>h.shadowRoot.querySelector(n),box=n=>q(n).getBoundingClientRect(),
    lines=n=>{const g=document.createRange();g.selectNodeContents(n);return new Set([...g.getClientRects()].map(x=>Math.round(x.top))).size;};
    const t=box('.top'),b=box('#leave'),s=box('.topright .status'),mid=(t.top+t.bottom)/2,off=getComputedStyle(q('.topright .status')).display==='none';
    return {lines:[...q('.card[data-card-id=L03] .effect').children].map(lines),leave:b.height>=44&&b.width>=44&&b.top>=t.top&&b.bottom<=t.bottom,status:off||Math.abs((s.top+s.bottom)/2-mid)<=1.5,foot:box('.nav').bottom<=innerHeight-inset+.5};},
    p.viewportSize().height<500?21:0);
  await each('choice-l03',async n=>{assert.deepEqual(await fits(),[],n);const r=await neat();assert.deepEqual([r.leave,r.status],[true,true],n+' '+JSON.stringify(r));
    assert.ok(r.foot,n+' 아래 버튼이 화면 밖');if(/^(667|844|932|956)/.test(n))assert.deepEqual(r.lines,[1,1],n);});
  // 전체 효과는 상세 창에 그대로 있다
  await card.evaluate(n=>n.click());await p.locator('#race-augment-overlay #detail').evaluate(n=>n.click());
  assert.match(await p.locator('#race-augment-overlay #dialog').innerText(),/최고속도 \+3%, 가속 \+3%\./);await p.locator('#race-augment-overlay #detail-back').evaluate(n=>n.click());
  await p.evaluate(()=>__rulesQa.attach());await pick(p,'L03');
  assert.equal(await p.evaluate(()=>__agp3d.snapshot().raceSelection.remainingRerolls),2);
  // 이어지는 선택: 1단계·완성 문구를 실제 선택 화면에서 본다
  let ready1=0,ready2=0;const chosen=['L03'];
  for(const lap of [3,5,7]){
    await drive(p,x=>x.held);
    const seen=await cards(p).evaluateAll(list=>list.map(c=>({id:c.dataset.cardId,stage:c.querySelector('.category')?.dataset.ready??null,text:c.querySelector('.category')?.textContent??''})));
    await each('choice-lap'+lap,async n=>assert.deepEqual(await fits(),[],lap+'랩 '+n));
    for(const s of seen){if(s.stage==='1'){ready1++;assert.match(s.text,/1단계/);assert.match(s.text,/[+%]/);}if(s.stage==='2'){ready2++;assert.match(s.text,/완성/);}}
    const best=seen.find(s=>s.stage==='2')??seen.find(s=>s.stage==='1')??seen[0];chosen.push(best.id);await pick(p,best.id);
    await p.evaluate(()=>__rulesQa.run(400));
    const hud=await p.evaluate(()=>({strip:[...document.querySelectorAll('.ag07-combo-strip>span')].map(n=>[n.dataset.stage,n.dataset.active,n.title]),done:__agp3d.snapshot().ag07.synergy.completed.map(x=>[x.id,x.stage??2,x.active]),
      rank:__agp3d.snapshot().ag06.owned.find(c=>c.id==='L03')}));
    if(shots)await p.screenshot({path:shots+'/hud-lap'+lap+'.png'});
    if(hud.done.length)assert.ok(hud.strip.length>0,'작동 표시가 있어야 한다');
    console.log(lap+'랩',chosen.join(' '),JSON.stringify(hud.strip),'L03',hud.rank?.stateText);
  }
  assert.ok(ready1+ready2>0,'이 시드에서 시너지 후보가 한 번은 나와야 한다');
  // HUD 아이콘이 작은 화면에서도 버튼·앞쪽 시야를 가리지 않는다
  await each('hud',async n=>{const bad=await p.evaluate(()=>{const s=document.querySelector('.ag07-combo-strip')?.getBoundingClientRect();if(!s)return 'none';
    const hit=[...document.querySelectorAll('#pads button,#view3d-pause')].some(b=>{const r=b.getBoundingClientRect();return r.width&&s.left<r.right&&s.right>r.left&&s.top<r.bottom&&s.bottom>r.top;});return hit?'button':null;});assert.equal(bad,null,n);});
  console.log('PASS 선택 화면 문구(1단계 '+ready1+'·완성 '+ready2+'), L03 카드·리롤 2개, HUD 표시, 화면 6종');
}
// 4랩: 두 번째 선택에서 같은 계열을 고르면 '1단계' 없이 바로 완성이다. 완주 결과 화면까지 같은 말을 한다.
async function sprint(){
  const c=await context();await useNew(c);const p=await open(c);
  const url=s=>base+'?view=3d&race=1&art=ag07&track=harbor-ring&dpr=1&launchSeed=59&laps=4&seasonSeed='+s;
  for(let seed=1,done=false;!done;seed++){
    assert.ok(seed<12,'같은 계열 두 장이 나오는 시드를 찾지 못함');
    await p.goto(url(seed));await cards(p).first().waitFor();await ready(p);await p.evaluate(()=>__rulesQa.attach());
    const first=await cards(p).evaluateAll(l=>l.map(n=>({id:n.dataset.cardId,text:n.querySelector('.category')?.textContent??''})));
    for(const x of first)assert.doesNotMatch(x.text,/\d\/3/,'4랩은 3장을 말하지 않는다');
    await pick(p,(first.find(x=>/1\/2/.test(x.text))??first[0]).id);await drive(p,x=>x.held);
    const seen=await cards(p).evaluateAll(l=>l.map(n=>({id:n.dataset.cardId,stage:n.querySelector('.category')?.dataset.ready??null,text:n.querySelector('.category')?.textContent??''})));
    for(const x of seen)assert.doesNotMatch(x.text,/1단계/);
    const full=seen.find(x=>x.stage==='2');if(!full)continue;
    assert.match(full.text,/완성/);if(shots)await p.screenshot({path:shots+'/sprint-choice.png'});
    await pick(p,full.id);await p.evaluate(()=>__rulesQa.run(120));
    const hud=await p.evaluate(()=>({strip:[...document.querySelectorAll('.ag07-combo-strip>span')].map(n=>[n.dataset.stage,n.title]),done:__agp3d.snapshot().ag07.synergy.completed.map(x=>[x.id,x.type,x.stage??2])}));
    assert.ok(hud.done.length&&hud.done.every(x=>x[2]===2),JSON.stringify(hud));assert.ok(hud.strip.length&&hud.strip.every(x=>!/1단계/.test(x[1])));
    if(shots)await p.screenshot({path:shots+'/sprint-hud.png'});
    const view=p.locator('#race-results-open');for(let i=0;i<60&&!await view.isVisible();i++)await p.evaluate(()=>__rulesQa.run(300));
    if(!await p.locator('#race-results[open]').count())await p.waitForTimeout(1500);if(!await p.locator('#race-results[open]').count())await view.click();
    await p.getByRole('button',{name:'증강 조합 보기'}).click();await p.locator('.race-results-combo').first().waitFor();
    const result=await p.locator('.race-results-combo').allTextContents();assert.ok(result.length);assert.doesNotMatch(result.join(' '),/1단계/);
    if(shots)await p.screenshot({path:shots+'/sprint-result.png'});
    console.log('PASS 4랩 2장 완성: 시드 '+seed,full.text,JSON.stringify(hud.strip),result.join(' / '));done=true;
  }
  await c.close();
}
try{const want=x=>!only||only===x;if(want('legacy'))await legacy(1);if(want('rules2'))await legacy(2);if(want('choice'))await choice();if(want('sprint'))await sprint();assert.deepEqual(errors,[]);}
finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
