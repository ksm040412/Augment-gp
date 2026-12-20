// UI-only fixtures: do not count these as driven laps. Real race/checkpoint tests are separate.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
import {createChampionship,recordChampionshipResult} from '../js/sim/championship.js';
const {chromium}=createRequire(import.meta.url)('playwright'),server=await startServer(0);
const url='http://127.0.0.1:'+server.address().port+BASE+'season.html';
const key='augment-gp.championship.v1',s=createChampionship({id:'same-id',seed:59371});
const finish=offset=>{let v=s;for(let i=0;i<10;i++)v=recordChampionshipResult(v,{round:i+1,trackId:v.schedule[i],result:{
  pointsTotal:39,entries:[10,8,6,5,4,3,2,1].map((points,j)=>({carId:'car-'+((j+offset)%8),rank:j+1,points,finishTime:400+j,
  elapsedTime:390+j,bestLap:36,augments:['C01','R05','L04','R02']}))}});return v;};
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(15000);p.on('pageerror',e=>console.error('pageerror:',e.message));
  const button=name=>p.getByRole('button',{name,exact:true}), heading=name=>p.getByRole('heading',{name,exact:true});
  await p.goto(url);const raw=JSON.stringify({version:2,state:s,archive:[],retained:[finish(0),finish(1)]});
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw]);await p.reload();await button('저장본 선택 및 복구').tap();
  await button('이 기록의 결산 보기').first().tap();await heading('시즌 챔피언 · 플레이어').waitFor();
  console.log('Opened completed legacy branch');const finalUrl=p.url();assert.ok(new URL(finalUrl).searchParams.get('branch'));await p.reload();await heading('시즌 챔피언 · 플레이어').waitFor();
  console.log('Reloaded first final');const settled=p.getByRole('button',{name:'10전 종합 기록'});await settled.tap();await p.locator('details summary').first().tap();
  await button('경기 상세').first().tap();const resultUrl=p.url();await p.reload();await heading('하버 링 결과').waitFor();
  assert.equal(new URL(resultUrl).searchParams.get('branch'),new URL(finalUrl).searchParams.get('branch'));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw,'viewing/reloading shall not write/activate a branch');
  await p.goto(url+'?id=same-id#final');await heading('저장본 선택 및 복구').waitFor();
  await button('이 기록의 결산 보기').last().tap();assert.notEqual(p.url(),finalUrl);
  const winner2=await p.locator('h1').innerText();assert.notEqual(winner2,'시즌 챔피언 · 플레이어');await p.reload();await heading(winner2).waitFor();
  await p.goto(finalUrl.replace(/branch=[^&#]+/,'branch=unrelated'));await heading('시즌 챔피언십').waitFor();
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.results.length,key),0);
  console.log('PASS Chromium: forked finals remain distinct through reload, round-detail navigation and ambiguous legacy URL; inactive read does not modify either record.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
