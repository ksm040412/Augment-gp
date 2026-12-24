// 2-5: complete the actual 3D route using deterministic, accelerated replay.
// The renderer/HUD draw at checkpoints. This is not continuous real-device FPS.
import { stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { racePaces, raceStyles, raceGridSettings } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const track = buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json', import.meta.url))).tracks['harbor-ring']);
const model = createRaceLoop(track, { paces: racePaces({round:1,difficulty:'normal'}), styles:raceStyles(), order:raceGridSettings().order });
const driver = createTestDriver(track, DEFAULT_CAR);
const pre = [60,300,360,1200,3600,7200,14400,21600];
const courseSnapshot = race=>race.cars.map(c=>{
  const s=c.session, p=s.car;
  return [c.id,s.tick,s.lap,s.nextCp,s.recoveries,s.dist,p.x,p.y,p.vx,p.vy,p.heading];
});
const plan=[], witness=new Map();
model.frame(0,true,true);
for(let tick=1;tick<=36000&&!model.race.byId['car-0'].finished;tick++){
  plan.push(driver(model.session));
  model.playInputs([plan.at(-1)]);
  model.frame(tick*1000/60+.001,true,true);
  if(pre.includes(tick) || model.race.byId['car-0'].finished) witness.set(tick,courseSnapshot(model.race));
}
assert.ok(model.race.byId['car-0'].finished);
const stop = model.race.byId['car-0'].finishTick;
const finish=createRaceFinish(model.race);
while(finish.snapshot().phase==='settling')finish.advance();
const expected=finish.snapshot().result;
assert.equal(expected.pointsTotal,39);
const server=await startServer(0), addr=`http://127.0.0.1:${server.address().port}${BASE}?view=3d&race=1&art=classic&dpr=1`;
const custom=process.env.AGP_CHROMIUM;
const browser=await chromium.launch(custom?{executablePath:custom,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:undefined);
// Browser and Node native trig can round differently after thousands of ticks;
 // keep a five-millimetre/millisecond cap across engines and require exact equality
 // between Chromium camera/mirror replays on the same V8 build.
 const near=(a,b)=>Math.abs(a-b)<=5e-3;
 const browserWitness=new Map();
 let canonicalResult;
try{
 for(const [hz,view,mirror] of [[60,'tcam',false],[30,'cockpit',true]]){
  const p=await browser.newPage({viewport:{width:844,height:390}}), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
    const res=await route.fetch(), body=await res.text(), marker='    ({ lerpPose }';
    assert.ok(body.includes(marker));
    await route.fulfill({response:res,body:stage2TrackOnly(body).replace(marker,'    drive.playInputs([]); window.__stage2Drive = () => drive;\n'+marker)});
  });
  await p.goto(addr+`&cam=${view}`);
  await p.waitForFunction(()=>window.__agp3d?.snapshot().status==='running'&&window.__agp3d.snapshot().frames>1);
  const rear=p.locator('#view3d-rear-toggle');
  assert.equal(await rear.getAttribute('aria-pressed'),'false');
  if(mirror)await rear.click();
  assert.equal(await rear.getAttribute('aria-pressed'),String(mirror));
  await p.waitForFunction(v=>window.__agp3d.snapshot().view===v,view);
  let from=0;
  for(const [until,ref] of witness){
    const cars=await p.evaluate(({inputs,stride,until})=>{
      const d=window.__stage2Drive();
      d.hide();d.show();d.frame(0,true,true);
      d.playInputs(inputs);
      for(let i=0;i<inputs.length;){i+=Math.min(stride,inputs.length-i);d.frame(i*1000/60+.001,true,true);}
      d.playInputs([]);d.hide();d.show();
      if(d.race.tick!==until)throw new Error(`Replay tick ${d.race.tick} not ${until}`);
      return d.race.cars.map(c=>{const s=c.session,p=s.car;return [c.id,s.tick,s.lap,s.nextCp,s.recoveries,s.dist,p.x,p.y,p.vx,p.vy,p.heading];});
    },{inputs:plan.slice(from,until),stride:60/hz,until});
    if(mirror)assert.deepEqual(cars,browserWitness.get(until),`Both views same pose at ${until}`);
    else browserWitness.set(until,cars);
    for(let i=0;i<8;i++){
      assert.deepEqual(cars[i].slice(0,5),ref[i].slice(0,5));
      assert.ok(cars[i].slice(5).every((v,j)=>near(v,ref[i][j+5])),`${view} @ tick ${until}: ${cars[i]} / ${ref[i]}`);
    }
    if(until===300||until===360){
      const lit=until===300;
      await p.waitForFunction(on=>{const s=window.__agp3d.snapshot();return s.drive.race.lightsShown===on&&s.drive.race.lightsLit===(on?5:0);},lit);
    }
    from=until;
  }
  await p.locator('#race-results[open]').waitFor({timeout:40000});
  const outcome=await p.evaluate(()=>{
    const race=window.__stage2Drive().race;
    return {result:window.__agp3d.snapshot().raceResult.result,laps:race.cars.map(c=>[c.session.lap,c.session.lapTimes.length]),
      over:race.overtakes.log, contacts:race.contact.log};
  });
  assert.ok(outcome.laps.every(([lap,n])=>lap===10&&n===10));
  assert.equal(outcome.result.pointsTotal,39);
  assert.deepEqual(outcome.result.entries.map(x=>[x.carId,x.rank,x.points]),expected.entries.map(x=>[x.carId,x.rank,x.points]));
  assert.ok(outcome.result.entries.every((x,i)=>near(x.finishTime,expected.entries[i].finishTime)&&near(x.bestLap,expected.entries[i].bestLap)));
  assert.ok(outcome.over.length>0&&outcome.over.every(x=>x.tick-x.passTick===30));
  assert.deepEqual(outcome.over,model.race.overtakes.log);
  assert.deepEqual(outcome.contacts.map(x=>[x.type,x.tick,x.a,x.b]),model.race.contact.log.map(x=>[x.type,x.tick,x.a,x.b]));
  if(mirror)assert.deepEqual(outcome,canonicalResult);
  else canonicalResult=outcome;
  await p.getByRole('button',{name:'화면 보기'}).click();
  await p.locator('#race-results-open').click();
  assert.deepEqual(await p.evaluate(()=>window.__agp3d.snapshot().raceResult.result),outcome.result);
  assert.deepEqual(errors,[]);
  console.log(`${view} ${hz}Hz 호출 묶음 · 미러 ${mirror?'켬':'끔'} · ${witness.size}개 시점/8대 대조 · 10랩·39점 · 추월 ${outcome.over.length}건 · 접촉 ${outcome.contacts.filter(x=>x.type==='start').length}건`);
  await p.close();
 }
} finally {await browser.close();server.close();}
