// 실제 AG07 화면에서 8개 수업을 끝까지 한다. 입력은 게임의 키 처리·실제 터치로만 넣고, 물리·판정·저장은 진짜 코드다.
// 화면 반복만 60Hz 로 손수 돌린다 (소프트웨어 WebGL 의 느린 그리기와 관계없이 같은 계산). 사람이 직접 한 플레이 기록이 아니다.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {academySite} from './helpers/academy-page.mjs';
const evidence=process.env.AGP_ACADEMY_CAPTURES;if(evidence)await mkdir(evidence,{recursive:true});
const only=process.argv[2]??null; // touch · keys-a · keys-b · keys-c · layout
const site=await academySite();
const shot=async(p,name)=>{if(evidence)await p.shot(evidence+'/'+name+'.png');};
const records=p=>p.page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
const passed=(p,n)=>p.page.evaluate(n=>localStorage.getItem('agp:academy:v1:pass'+n),n);
const LINE='return line(.8)';
// 수업마다 단계별 운전자 (문자열: 화면 안에서 실행)
const DRIVERS={
  2:[0,1,2].map(()=>"if(g.info.lights.phase!=='go')return {};m.n=(m.n??0)+1;return m.n>14?{throttle:1}:{}"),
  3:[LINE,LINE,LINE],
  4:["const c=g.drive.race.byId['car-1'].session,w=Math.hypot(c.car.vx,c.car.vy)+(deltaS(g.track,g.s,c.s)-24.9)*.4;return {...line(1),throttle:g.v<w?1:0,brake:g.v>w+4?1:0}",
    "return {...line(1,-4),throttle:1,brake:0}","return line(1,g.s<2060?4:null)",
    "return g.drive.race.blueFlags?.get('car-0')?{...line(.5,-5),throttle:0,brake:0}:line(.5,-5)"],
  5:Array(6).fill("if(!m.h&&g.v>=57)m.h=1;if(m.h===1&&g.v<22)m.h=2;return m.h===2?line(.8):{...line(1),throttle:m.h?0:1,brake:m.h?1:0}"),
  6:[null,LINE,'return line(1)',"const a=line(.9);return g.s<760||g.s>1600&&g.s<1960?{...a,throttle:1,brake:0}:a",'return line(1)'],
  7:[LINE,null,LINE,LINE,LINE,LINE],
  8:["return g.info.lights.phase==='go'?line(.45,4):{}"],
};
async function act(p,n,l,tap){ // 화면에서 고르는 단계. 실제로 누른다
  const o=p.page.locator('#race-augment-overlay'),c=id=>tap(p.page.locator('[data-choice='+id+']'));
  if(n===5&&l.phase===1){await c('common');await p.run(1);assert.match(await p.page.locator('.ac-note').innerText(),/한 단계 더/);return c('legendary');}
  if(n===6&&l.phase===0)return c('speed');
  if(n===7&&l.phase===1){await shot(p,'7-damage-hud');return c('frontWing');}
  if(n===5&&l.phase===5){
    await tap(p.page.locator('#view3d-pause'));await p.page.getByRole('dialog').waitFor();await tap(p.page.getByRole('button',{name:/^보유 증강/}));await p.run(2);
    assert.match(await p.page.getByRole('dialog').innerText(),/카본 브레이크/);await shot(p,'5-owned');
    await tap(p.page.getByRole('button',{name:'일시정지 메뉴로 돌아가기'}));assert.equal((await p.lesson()).done,false);await tap(p.page.getByRole('button',{name:'경기 재개'}));return p.run(3);
  }
  const s=(await p.state()).raceSelection;if(!s?.offer)return false;
  await p.page.waitForTimeout(350);
  const pick=async i=>{await tap(o.locator('[data-pick="'+i+'"]'));await tap(o.locator('#confirm'));await p.page.waitForTimeout(150);},at=id=>s.offer.candidates.indexOf(id);
  await shot(p,n+'-picker-'+(l.phase+1));
  if(n===5&&l.phase===2){await pick(at('C04'));assert.match(await o.locator('#notice').innerText(),/먼저/);await tap(o.locator('[data-roll="'+at('C04')+'"]'));assert.match(await o.locator('#notice').innerText(),/다른 카드/);await tap(o.locator('[data-roll="0"]'));}
  else if(n===5){assert.match(await o.locator('.brand').innerText(),/연습 4 \/ 6/);await pick(at('C04'));}
  else if(n===6)await pick(at('C01'));
  else if(n===7){await tap(o.locator('#repair-offer'));await p.page.waitForTimeout(250);await tap(o.locator('#repair-apply'));}
  else await pick(0);
  await p.run(3);return true;
}
async function complete(p,n,{touch=false,begin='button',until=99}={}){
  const tap=l=>touch?l.tap():l.click();await p.enter(n);
  for(let guard=0;guard<40;guard++){
    let l=await p.lesson();if(l.done||l.phase>=until)return l;assert.equal(l.failed,false,n+'강 '+l.stageNo+': '+l.goal);
    const open=!!(await p.state()).raceSelection?.offer; // 증강 화면이 열리면 진행 표시는 그 화면 위쪽에 있다
    if(open)assert.ok(n===8||(await p.page.locator('#race-augment-overlay .brand').innerText()).includes('연습 '+l.stageNo+' / '+l.stageCount));
    else assert.equal(await p.page.locator('#ac-step').innerText(),n===8?'졸업 경기':'연습 '+l.stageNo+' / '+l.stageCount);
    if(l.canBegin){await shot(p,n+'-'+l.stageNo+'-brief');await p.go(begin==='button'?(touch?'tap':'click'):begin);l=await p.lesson();assert.equal(l.holding,false,n+'강 시작');}
    if(l.holding||(await p.state()).raceSelection?.offer){if(l.holding||await p.page.evaluate(()=>!!__agp3d.snapshot().raceSelection?.offer)){await act(p,n,l,tap);await p.run(1);continue;}}
    await p.drive(DRIVERS[n][l.phase]);const phase=l.phase;
    await p.run(90,false,'a.phase!=='+phase+'||a.failed||d.selection?.held');await shot(p,n+'-'+l.stageNo+'-drive');
    await p.run(9000,false,'a.done||a.phase!=='+phase+'||a.failed||d.selection?.held');await p.run(1);await p.drive('');
  }
  throw new Error(n+'강이 끝나지 않음');
}
async function finish(p,n,opts){
  await p.enter(n);const before=await records(p),l=await complete(p,n,opts);assert.equal(l.done,true);
  await p.page.locator('.ac-done').waitFor();const items=await p.page.locator('.ac-result-list li').allInnerTexts();assert.deepEqual(items,l.detail);
  await shot(p,n+'-done');
  const nav=await p.page.locator('.ac-done nav').boundingBox(),view=p.page.viewportSize();assert.ok(nav.y+nav.height<=view.height+1,n+'강 완료 버튼이 화면 안에 있다');
  assert.equal(await passed(p,n),'1');assert.deepEqual(await records(p),before,'시즌·커리어·설정 저장 없음');assert.deepEqual(p.errors,[]);
  console.log('PASS '+n+'강 완료 '+view.width+'×'+view.height+' · '+items.join(' / '));
}
const input=async p=>(await p.state()).drive.input;
const parts={
  // 1강 전체를 실제 터치로. 실패 → 이 단계 다시, 손가락을 댄 채 실패해도 다음 시도에 남지 않는다
  async touch(){
    const p=await site.open({width:667,height:320}),{page}=p,cdp=await p.ctx.newCDPSession(page);await p.enter(1);
    const box=Object.fromEntries(await page.locator('#pads [data-control]').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return [e.dataset.control,{x:r.x+r.width/2,y:r.y+r.height/2}];})));
    const ids={left:1,right:2,throttle:3,brake:4};let held=[];
    const touch=async next=>{ // 손가락 하나씩 실제로 대고 뗀다
      if(next.join()===held.join())return;const point=k=>({...box[k],id:ids[k]});
      if(held.some(k=>!next.includes(k))){held=[];await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});} // 하나라도 떼면 모두 뗐다가 남길 것만 다시 댄다 (계산은 그 사이 진행하지 않음)
      for(const k of next.filter(k=>!held.includes(k))){held=[...held,k];await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:held.map(point)});}
      await page.waitForFunction(n=>__agp3d.snapshot().drive.pointers===n,held.length,{timeout:5000}).catch(async()=>{throw new Error('손가락 수 다름 '+held+' '+JSON.stringify((await p.state()).drive.touchDiag??(await p.state()).drive.pointers)+JSON.stringify(await p.lesson()));});
    };
    const fingers=async(body,until)=>{
      await p.drive(body);await page.evaluate(()=>{__ac.press=()=>{};});
      for(let i=0;i<900;i++){
        const st=await page.evaluate(()=>{const a=__agp3d.snapshot().academy;if(a.done||a.failed||a.holding)return {a};const w=__ac.want();return {a,t:__ac.turn(w),w};});
        if(until(st.a)||!st.w)return;await touch([st.t<0?'left':st.t>0?'right':null,st.w.brake>.05?'brake':st.w.throttle>.05?'throttle':null].filter(Boolean));await p.run(3);
      }
    };
    await p.go();await fingers('return {throttle:1}',a=>a.phase===1);assert.equal((await p.lesson()).phase,1);
    // 손가락을 가속에 댄 채 단계가 바뀌었다: 멈춰 있고, 새 단계로 입력이 넘어가지 않는다
    assert.equal((await p.lesson()).holding,true);assert.equal((await input(p)).throttle,0);const tick=(await p.state()).drive.race.tick;await p.run(30);assert.equal((await p.state()).drive.race.tick,tick);
    await touch([]);await p.go();await touch(['throttle','right']);await p.run(900,false,'a.failed');
    let l=await p.lesson();assert.equal(l.failed,true);assert.equal(l.phase,1);assert.match(await page.locator('.ac-brief').innerText(),/놓쳤|벽|벗어/);await shot(p,'1-failed');
    assert.equal((await input(p)).throttle,0);assert.equal((await input(p)).steer,0);
    for(const name of ['다시 도전','건너뛰기','수업 목록'])assert.equal(await page.locator('.ac-tools').getByText(name,{exact:true}).count(),1);
    await p.go();l=await p.lesson();assert.deepEqual([l.phase,l.failed,l.holding],[1,false,true]);assert.equal((await input(p)).throttle,0);await touch([]);
    const calm="const v=25,c=(o,w)=>({...line(.8,o),throttle:g.v<w?1:0,brake:g.v>w+4?1:0});";
    for(const [i,body] of [[1,calm+"const n=[[150,-3.5],[250,3.5],[350,-3.5],[450,3.5]].find(q=>q[0]>g.s);return c(n?n[1]:0,v)"],
      [2,"return {...line(.8),throttle:g.v<18&&g.s<570?1:0,brake:g.s>575?1:0}"],[3,"return {...line(.8),throttle:g.v<18&&g.s<545?1:0,brake:g.s>554?1:0}"],
      [4,calm+"const n=[[190,-3.5],[290,3.5]].find(q=>q[0]>g.s);return g.s>422?{...line(.8,3.5),throttle:0,brake:1}:c(n?n[1]:3.5,v+3)"]]){
      await p.go();await shot(p,'1-'+(i+1));await fingers(body,a=>a.phase!==i);await touch([]);l=await p.lesson();assert.equal(l.phase,i+1,JSON.stringify([l.goal,l.info,await input(p),(await p.state()).drive.speed,(await p.state()).drive.pointers]));
    }
    await page.getByRole('heading',{name:'기본 조작 완료'}).waitFor();assert.equal(await passed(p,1),'1');assert.deepEqual(p.errors,[]);
    console.log('PASS 1강 실제 터치 667×320: 단계 전환·실패·다시 뒤 입력 남지 않음 · 완료');
  },
  async 'keys-a'(){const p=await site.open({width:844,height:390});await finish(p,2,{touch:true});await finish(p,4,{touch:true});},
  async 'keys-b'(){const p=await site.open({width:1366,height:768,touch:false});await finish(p,3,{begin:'Enter'});await finish(p,7);await finish(p,5);},
  async 'keys-c'(){const p=await site.open({width:1194,height:834});await finish(p,6,{touch:true});await p.page.setViewportSize({width:667,height:320});await finish(p,8,{touch:true});
    assert.match(await p.page.locator('.ac-license-remaining').innerText(),/2 \/ 8/);},
  // 정지·회전·재시도와 네 화면 크기의 배치
  async layout(){
    const p=await site.open({width:844,height:390}),{page}=p;
    await page.goto(site.origin+'academy.html');await page.evaluate(()=>{for(const n of [3,7])localStorage.setItem('agp:academy:v1:pass'+n,'1');});
    await complete(p,7,{touch:true,until:1});
    const sizes=[[667,320],[844,390],[1194,834],[1366,768]];
    const boxes=async label=>{for(const [width,height] of sizes){
      await page.setViewportSize({width,height});await p.run(2);
      const b=await page.evaluate(()=>{const f=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];},vis=e=>e.checkVisibility()&&e.getBoundingClientRect().width>0;
        const card=document.querySelector('.ac-card');
        return {coach:f(document.querySelector('.ac-coach')),step:document.querySelector('#ac-step').checkVisibility(),pads:[...document.querySelectorAll('#pads [data-control],#view3d-drive button')].filter(vis).map(f),
          buttons:card.hidden?[]:[...card.querySelectorAll('button')].filter(vis).map(f),scroll:card.scrollHeight-card.clientHeight};});
      const [x,y,X,Y]=b.coach,at=label+' '+width+'×'+height;assert.ok(b.step,at);assert.ok(x>=0&&y>=0&&X<=width+1&&Y<=height+1,at);
      assert.ok(x>width*.6,at+' 도로 가운데를 가리지 않는다: '+x);
      for(const [x1,y1,x2,y2] of b.pads)assert.ok(x>=x2||x1>=X||y>=y2||y1>=Y,at+' 조작 버튼을 가리지 않는다');
      for(const q of b.buttons)assert.ok(q[0]>=x&&q[2]<=X&&q[3]<=Y+1&&q[3]-q[1]>=29,at+' 버튼이 창 안에 있다 '+q);
      assert.ok(b.scroll<=8,at+' 안내가 스크롤 없이 보인다 '+b.scroll);
    }await page.setViewportSize({width:844,height:390});await p.run(2);};
    await boxes('파손 확인');await page.locator('[data-choice=frontWing]').tap();await p.run(1);await boxes('안내');
    // 읽는 동안 정지, 일시정지 메뉴, 회전
    let tick=(await p.state()).drive.race.tick;await p.run(120);assert.equal((await p.state()).drive.race.tick,tick);
    await page.waitForTimeout(400);await page.keyboard.down('ArrowUp');await p.run(20);assert.equal((await p.lesson()).holding,false,'가속 키로도 시작한다');await boxes('주행');
    await page.locator('#view3d-pause').tap();await page.getByRole('dialog').waitFor();tick=(await p.state()).drive.race.tick;await p.run(30);assert.equal((await p.state()).drive.race.tick,tick);
    await page.keyboard.up('ArrowUp');await page.getByRole('button',{name:'경기 재개'}).tap();await p.run(5);assert.ok((await p.state()).drive.race.tick>tick);assert.equal((await input(p)).throttle,0);
    await page.keyboard.down('ArrowUp');await p.run(5);await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);await p.run(2);tick=(await p.state()).drive.race.tick;await p.run(30);
    assert.equal((await p.state()).drive.race.tick,tick,'세로 화면에서는 멈춘다');await page.setViewportSize({width:844,height:390});await page.waitForTimeout(150);await p.run(2);assert.equal((await input(p)).throttle,0,'회전 뒤 입력이 남지 않는다');
    await page.keyboard.up('ArrowUp');if((await p.state()).paused||await page.getByRole('dialog').count())await page.getByRole('button',{name:'경기 재개'}).tap().catch(()=>{});
    // 누른 채 실패 → 이 단계 다시 → 입력 없음, 수료 기록 그대로
    await page.keyboard.down('ArrowUp');await page.keyboard.down('ArrowLeft');await p.run(1500,false,'a.failed');assert.equal((await p.lesson()).failed,true);await boxes('실패');
    const phase=(await p.lesson()).phase;await p.go();let l=await p.lesson();assert.deepEqual([l.phase,l.holding,l.failed],[phase,true,false]);assert.equal((await input(p)).throttle,0);
    await p.go();await p.run(10);assert.equal((await input(p)).throttle,0,'다시 시작한 뒤 예전 누름이 남지 않는다');assert.equal((await input(p)).steer,0);
    assert.equal(await passed(p,7),'1');assert.equal(await passed(p,3),'1');
    // 실패 뒤 Enter 로도 다시, 수업 목록과 건너뛰기
    await page.locator('.ac-tools summary').tap();await page.locator('.ac-tools').getByText('건너뛰기').tap();await page.waitForURL(/academy=8/);assert.equal(await passed(p,7),'1','건너뛰어도 수료 유지');
    await page.goto(site.origin+'academy.html');await page.waitForFunction(()=>document.querySelector('#academy-count').textContent==='2 / 8');
    assert.deepEqual(p.errors,[]);console.log('PASS 배치 4개 화면 × 4상태, 정지·회전·재시도·건너뛰기, 기존 수료 기록 보존');
  },
};
try{
  const names=only?only.split(','):Object.keys(parts);
  const results=await Promise.allSettled(names.map(n=>parts[n]()));
  const bad=results.flatMap((r,i)=>r.status==='rejected'?[names[i]+': '+(r.reason.stack??r.reason).slice(0,900)]:[]);if(bad.length){console.error(bad.join('\n\n'));process.exitCode=1;}
}finally{await site.close();}
