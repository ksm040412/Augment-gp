import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {CORNER_TARGETS,STOP_TARGET,insideStopTarget} from '../js/ui/academy-targets.js';
import {roadPlan,cornerLine,advisoryStoppingDistance} from '../js/render/3d/academy-road-plan.js';

const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
test('without a lesson target the renderer cannot advertise a guessed stop',()=>{
  const p=roadPlan(track,1);assert.equal(p.patches.length,0);assert.equal(p.brakeFrom,null);assert.ok(p.arrows.length);
  assert.ok(!p.boards.some(x=>['100','50','0','target','end'].includes(x.ink)));
});
test('the fixed stop paint agrees with both acceptance edges, surface and real longitudinal position',()=>{
  {
    const z=STOP_TARGET,p=roadPlan(track,1,z);
    assert.deepEqual(p.patches,[{kind:'stop',start:z.start,end:z.end}]);
    for(const d of [-.01,0,.01,z.end-z.start,z.end-z.start+.01]){
      const arc=z.start+d;
      assert.equal(insideStopTarget(z,z.startDist+d,'asphalt'),arc>=z.start&&arc<=z.end);
    }
    assert.equal(insideStopTarget(z,z.startDist,'grass'),false);
    assert.equal(insideStopTarget(z,z.startDist,'asphalt',z.start-.1),false);
    assert.equal(insideStopTarget(z,z.startDist+track.length,'asphalt',z.start),false);
    assert.deepEqual(p.boards.slice(0,3).map(b=>z.start-b.s),[100,50,0]);
    assert.equal(p.boards.find(b=>b.ink==='end').s,z.end);
  }
});
test('corner paint comes from exactly the shared brake/apex/exit arc intervals and stays on asphalt',()=>{
  const p=roadPlan(track,3);
  assert.deepEqual(p.patches.map(({kind,...range})=>range),Object.values(CORNER_TARGETS));
  assert.ok(p.arrows.every(a=>Math.abs(a.l)+1.07<poseAt(track,a.s).halfWidth));
  assert.ok(cornerLine(775,7)<0&&cornerLine(1008,7)>0&&cornerLine(1158,7)<0);
});
test('brake advice varies with speed/deceleration; lane requests never cross the staged slow opponent',()=>{
  assert.ok(advisoryStoppingDistance(40,20)>advisoryStoppingDistance(20,20));
  assert.ok(advisoryStoppingDistance(40,27)<advisoryStoppingDistance(40,19));
  assert.equal(advisoryStoppingDistance(-2,20),0);
  assert.ok(roadPlan(track,4).arrows.every(a=>a.l<0));
  const p=roadPlan(track,8);assert.equal(p.arrows.length+p.boards.length+p.cones.length+p.patches.length,0);
});
