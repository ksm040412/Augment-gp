// Real menu/persistence/navigation; one UI-only result fixture verifies cross-page routing.
// Full authentic race completion is separately covered by championship-browser.check.mjs.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),srv=await startServer(0);
const base='http://127.0.0.1:'+srv.address().port+BASE;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),p=await context.newPage();
 p.setDefaultTimeout(20000);
 await context.addInitScript(()=>{
   const get=Storage.prototype.getItem;
   Storage.prototype.getItem=function(k){if(this===localStorage&&k==='augment-gp.championship.v1'&&window.name==='blocked-read')throw new DOMException('test blocked','SecurityError');return get.call(this,k);};
 });
 const btn=n=>p.getByRole('button',{name:n,exact:true});
 const newSeason=async()=>{await p.getByRole('button',{name:/^새 시즌/}).tap();await btn('시즌 생성').tap();await p.getByRole('heading',{name:'시즌 일정'}).waitFor();return p.evaluate(async()=>(await import('./js/ui/championship-storage.js')).readChampionship().state.id);};
 await p.goto(base+'season.html');console.log('Opened mobile championship menu');const A=await newSeason();await btn('메인 메뉴').tap();
 await p.evaluate(()=>window.name='blocked-read');await p.reload();const B=await newSeason();assert.notEqual(A,B);console.log('Created A and separate temporary B');
 await btn('1전 경기 소개').tap();await btn('경기 시작').tap();await p.waitForURL(u=>u.searchParams.get('season')===B);
 const result=await p.evaluate(async()=>{
   const m=await import('./js/ui/championship-storage.js'),{admitChampionshipRace}=await import('./js/ui/championship-race.js'),{recordChampionshipResult}=await import('./js/sim/championship.js');
   const u=new URL(location.href),ad=admitChampionshipRace(u.searchParams);if(ad.kind!=='race')throw Error('actual race entry not admitted');
   window.name='';const state=m.readChampionship();if(state.state.id!==ad.state.id)throw Error('saved branch replaced during a live race');
   const entries=[10,8,6,5,4,3,2,1].map((points,i)=>({carId:'car-'+i,rank:i+1,points,elapsedTime:400+i,finishTime:405+i,bestLap:38,augments:['C01','L04','R05','C03']}));
   const next=recordChampionshipResult(ad.state,{round:1,trackId:'harbor-ring',result:{pointsTotal:39,entries}});
   const saved=await m.saveChampionshipLocked(next,{expectedState:ad.state});
   if(!saved.ok||!saved.volatile)throw Error('wrong settlement slot');return m.readChampionship(localStorage).state.results.length;
 });assert.equal(result,0);console.log('B admitted while blocked; permission restored and A kept at zero results');
 await p.goto(base+'season.html?result=1&id='+B);await p.getByRole('heading',{name:'하버 링 결과'}).waitFor();
 await btn('저장 후 메인 메뉴').tap();await btn('저장본 선택 및 복구').tap();
 const temp=p.locator('section').filter({has:p.getByRole('heading',{name:/^이 탭 임시 ·/})}),
   dur=p.locator('section').filter({has:p.getByRole('heading',{name:/^기기 영구 ·/})});
 await temp.locator('summary').tap();await dur.locator('summary').tap();
 for(const [name,id,n] of [['기기 영구',A,0],['이 탭 임시',B,1]]){
   const code=await p.getByLabel(name+' 저장 코드',{exact:true}).inputValue();
   const state=await p.evaluate(async code=>(await import('./js/ui/championship-storage.js')).importChampionshipCode(code),code);
   assert.equal(state.id,id);assert.equal(state.results.length,n);
 }
 console.log('Exported and decoded A/B independently');await dur.getByRole('button',{name:'이 기록으로 이어하기'}).tap();await btn('1전 경기 소개').waitFor();
 await btn('메인 메뉴').tap();await btn('저장본 선택 및 복구').tap();
 await temp.getByRole('button',{name:'기기에 영구 저장'}).tap();await p.getByText('영구 저장했습니다. 다른 기록도 그대로 보관했습니다.').waitFor();
 const fresh=await context.newPage();await fresh.goto(base+'season.html');
 await fresh.getByRole('button',{name:/이어하기/}).tap();await fresh.getByRole('button',{name:'2전 경기 소개'}).waitFor();
 assert.equal(await fresh.evaluate(async()=>(await import('./js/ui/championship-storage.js')).readChampionship().state.id),B);
 await fresh.getByRole('button',{name:'메인 메뉴'}).tap();await fresh.getByRole('button',{name:'저장본 선택 및 복구'}).tap();
 await fresh.locator('section').filter({has:fresh.getByRole('heading',{name:/기기 영구 · .*0\/10/})}).getByRole('button',{name:'이 기록으로 이어하기'}).tap();
 await fresh.getByRole('button',{name:'1전 경기 소개'}).waitFor();
 console.log('PASS mobile Chromium: blocked reads → new B → actual race URL, permission restore → B-only fixture settlement; export A/B → select A → promote B → reopen both on a fresh tab');
}finally{await browser?.close();await new Promise(r=>srv.close(r));}
