// 4강 방지 규칙 (#146 검수 후속 유지): 읽는 동안 정지, 자동 가속 불가, 시작 속도·무입력으로는 추월·양보를 인정하지 않음.
// 실제 화면의 버튼·키·터치만 쓴다. 화면 반복만 60Hz 로 손수 돌린다.
import assert from 'node:assert/strict';
import {academySite} from './helpers/academy-page.mjs';
const site=await academySite();
const cars=p=>p.page.evaluate(()=>{const {drive}=__ac.g;return {tick:drive.race.tick,cars:drive.race.cars.map(({id,session:s})=>[id,s.car.x,s.car.y,s.car.heading,s.car.vx,s.car.vy,s.dist]),
  shown:[{id:drive.carId,...drive.poses()},...drive.others()].map(({id,prev,cur})=>[id,[prev.x,prev.y,prev.heading],[cur.x,cur.y,cur.heading]]),passes:drive.race.overtakes.log.map(o=>[o.passerId,o.passedId])};});
const btn=(p,name)=>p.page.getByRole('button',{name,exact:true}),pass=p=>p.page.evaluate(()=>localStorage.getItem('agp:academy:v1:pass4'));
const official=p=>p.page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>!k.startsWith('agp:academy:'))));
async function settings(p,use){await p.page.locator('#view3d-pause').tap();await btn(p,'설정').tap();const t=p.page.locator('[data-ag06-setting="autoAccel"]');await t.scrollIntoViewIfNeeded();
  const v=await use(t);await btn(p,'일시정지 메뉴로 돌아가기').tap();await btn(p,'경기 재개').tap();await p.run(2);return v;}
const blocked=p=>settings(p,async t=>{const b=await t.boundingBox();await p.page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);assert.equal(await t.getAttribute('aria-checked'),'false');assert.ok(await t.isDisabled());assert.match(await t.getAttribute('title'),/수동|직접/);});
async function frozen(p,before,n){await p.run(n);const now=await cars(p);assert.deepEqual(now,before,'읽는 동안 차·AI·시간이 움직이면 안 된다');for(const [id,a,b] of now.shown){const c=now.cars.find(c=>c[0]===id).slice(1,4);assert.deepEqual(a,c);assert.deepEqual(b,c);}}
async function guard(){
  const p=await site.open(),{page}=p;await p.enter(4);const saved=await official(p),first=await cars(p);
  await frozen(p,first,140);await blocked(p);await frozen(p,first,655);
  await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowDown');await frozen(p,first,12);await page.keyboard.up('ArrowLeft');await page.keyboard.up('ArrowDown');
  await frozen(p,first,1800);assert.equal((await p.lesson()).holding,true);
  // 시작 버튼만 누르고 아무 조작도 하지 않는다. 자동 가속도 켤 수 없다
  await p.go();await blocked(p);await p.run(3000,false,'a.failed||a.phase>0');let l=await p.lesson();assert.deepEqual([l.phase,l.failed,l.done],[0,true,false]);
  // 앞 단계를 실제로 끝낸 뒤 추월 단계도 무입력으로는 통과하지 못한다
  await p.go();await p.go();
  await p.drive("const c=g.drive.race.byId['car-1'].session,w=Math.hypot(c.car.vx,c.car.vy)+(deltaS(g.track,g.s,c.s)-24.9)*.4;return {...line(1),throttle:g.v<w?1:0,brake:g.v>w+4?1:0}");
  await p.run(3000,false,'a.failed||a.phase>0');await p.drive('');await p.run(1);assert.equal((await p.lesson()).phase,1);
  await p.go();await p.run(3000,false,'a.failed||a.phase>1');l=await p.lesson();assert.deepEqual([l.phase,l.failed],[1,true],l.goal);
  assert.equal(await pass(p),null);assert.deepEqual(await official(p),saved);assert.deepEqual(p.errors,[]);
  console.log('PASS 4강 읽는 동안 0틱 · 자동 가속 불가 · 무입력으로는 따라가기·추월 통과 없음');
}
async function selectable(label,query){ // 다른 수업과 일반 경기의 자동 가속은 그대로다
  const p=await site.open(),{page}=p;await page.goto(site.origin+query);await page.waitForFunction(()=>window.__ac&&window.__agp3d?.snapshot().ag06);await p.run(2);
  await settings(p,async t=>{assert.ok(await t.isEnabled());await t.tap();assert.equal(await t.getAttribute('aria-checked'),'true');});
  if(query.includes('academy')){assert.equal((await p.lesson()).holding,true,'자동 가속이 안내를 넘기지 않는다');await p.go();}
  await p.run(query.includes('academy')?10:380);const d=(await p.state()).drive;assert.equal(d.input.throttle,1,label);assert.equal(d.frameInput.throttle,1,label);
  assert.deepEqual(p.errors,[]);console.log('PASS '+label+': 자동 가속 그대로');
}
try{
  const r=await Promise.allSettled([guard(),selectable('3강','?view=3d&race=1&academy=3'),selectable('일반 연습 경기','?view=3d&race=1&track=aero-field&catalog=20&launchSeed=59')]);
  for(const x of r)if(x.status==='rejected'){console.error(x.reason);process.exitCode=1;}
}finally{await site.close();}
