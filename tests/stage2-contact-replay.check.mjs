// Start on the actual product race route and replay a deliberately unclean line.
// Fast-forward input calculation only; the usual renderer draws each sampled state.
import { stage2TrackOnly } from './helpers/stage2-track-only.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, BASE } from '../tools/serve.mjs';
import { buildTrack } from '../js/sim/track.js';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { goTickOf } from '../js/sim/race.js';
import { carAhead, CONTACT } from '../js/sim/contact.js';
import { DEFAULT_CAR } from '../js/sim/params.js';
import { racePaces, raceStyles, raceGridSettings } from '../js/ui/race-setup.js';
import { createTestDriver } from './helpers/driver.mjs';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const expected=createRaceLoop(track,{paces:racePaces({round:1,difficulty:'normal'}),styles:raceStyles(),order:raceGridSettings().order});
const driver=createTestDriver(track,DEFAULT_CAR);
const inputs=[], ghostAt=2160;
let spin,spinEnd;
expected.frame(0,true);
for(let tick=1;tick<=ghostAt+91;tick++){
  const me=expected.race.byId['car-0'], ahead=carAhead(expected.race,me);
  let input=driver(expected.session);
  if(ahead&&ahead.space<25&&tick>goTickOf()&&!spin){
    const rival=expected.race.byId[ahead.id].session.car,c=me.session.car,side=(tick>>7)&1?1:-1;
    const x=rival.x-Math.cos(rival.heading)*2.2-Math.sin(rival.heading)*side*1.3;
    const y=rival.y-Math.sin(rival.heading)*2.2+Math.cos(rival.heading)*side*1.3;
    const angle=Math.atan2(y-c.y,x-c.x)-c.heading;
    input={steer:Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(angle),Math.cos(angle)))),throttle:1,brake:0};
  }
  inputs.push({...input,recover:tick===ghostAt?1:0});
  expected.playInputs([inputs.at(-1)]);
  expected.frame(tick*1000/60+.001,true);
  spin??=expected.race.contact.log.find(x=>x.type==='spin'&&x.a==='car-0');
  spinEnd??=expected.race.contact.log.find(x=>x.type==='spin-end'&&x.a==='car-0');
}
assert.ok(spin&&spinEnd&&Math.abs(spin.yaw)>=CONTACT.spinMark);
const { chromium }=createRequire(import.meta.url)('playwright');
const server=await startServer(0),url=`http://127.0.0.1:${server.address().port}${BASE}?view=3d&race=1&art=classic&dpr=1`;
const custom=process.env.AGP_CHROMIUM;
const browser=await chromium.launch(custom?{executablePath:custom,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']}:{});
try{
  for(const view of ['tcam','cockpit']){
    const page=await browser.newPage({viewport:{width:844,height:390}}), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/\/js\/ui\/view3d\.js(?:\?.*)?$/,async route=>{
      const response=await route.fetch(),source=await response.text(),marker='    ({ lerpPose }';
      assert.ok(source.includes(marker));
      await route.fulfill({response,body:stage2TrackOnly(source).replace(marker,'    drive.playInputs([]); window.__contactReplayDrive=()=>drive;\n'+marker)});
    });
    await page.goto(url+'&cam='+view);
    await page.waitForFunction(v=>window.__agp3d?.snapshot().status==='running'&&window.__agp3d.snapshot().view===v,view);
    if(view==='cockpit')await page.locator('#view3d-rear-toggle').click();
    const snapshot=()=>page.evaluate(()=>window.__agp3d.snapshot());
    let from=0;
    async function advance(to){
      await page.evaluate(list=>{
        const d=window.__contactReplayDrive();
        d.hide();d.show();d.frame(0,true,true);d.playInputs(list);
        for(let t=1;t<=list.length;t++)d.frame(t*1000/60+.001,true,true);
        d.playInputs([]);d.hide();d.show();
      },inputs.slice(from,to));
      from=to;
      const s=await snapshot(),car=s.drive.race.cars.find(c=>c.isPlayer);
      assert.equal(s.drive.race.tick,to);
      return {s,car};
    }
    const point=spin.tick+3;
    let {s,car}=await advance(point);
    assert.equal(car.spinning,true);
    assert.ok(car.yaw!==0&&s.drive.race.contact.starts>0);
    const yaw=car.yaw;
    await page.locator('#view3d-pause').click();
    await page.evaluate(()=>window.__agp3d.probe({frames:2}));
    const pause=await snapshot();
    assert.ok(pause.drive.paused&&pause.drive.race.tick===point);
    assert.equal(pause.drive.race.cars.find(x=>x.isPlayer).yaw,yaw);
    await page.locator('#view3d-pause').click();
    ({car}=await advance(spinEnd.tick+3));
    assert.ok(!car.spinning&&car.yaw===0);
    ({s,car}=await advance(ghostAt+30));
    assert.ok(car.ghost&&car.recoveries===1);
    assert.equal(s.ghost.own,view==='tcam');
    ({s,car}=await advance(ghostAt+91));
    assert.ok(!car.ghost&&!s.ghost.own);
    const log=await page.evaluate(()=>window.__contactReplayDrive().race.contact.log);
    const keys=events=>events.map(({type,tick,a,b})=>[type,tick,a,b]);
    assert.deepEqual(keys(log),keys(expected.race.contact.log));
    assert.deepEqual(errors,[]);
    console.log(`${view}: contact ${s.drive.race.contact.starts}, spin ${spin.tick}→${spinEnd.tick}, pause in spin, virtual ghost ${ghostAt}..+${90} PASS`);
    await page.close();
  }
} finally{await browser.close();server.close();}
