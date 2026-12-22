// Independent frozen input trace. Compare actual 8-car authoritative physics;
// no renderer, browser, or stored data is involved. The baseline comes from
// the named commit, not an expected digest calculated by the new checkout.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url)),base=process.env.AGP_COMPARE_BASE||'2fb9cbdf9adfeb5c9ffb183204eb48df8a57bc60';
const ids=['harbor-ring','aero-field','ridge-park','copper-works','salt-run','crescent-bay','red-quarry','lumen-city','glass-gate','meridian-gp'];
const b=mkdtempSync(join(tmpdir(),'ag07-physics-'));
async function sample(dir){
 const imp=f=>import(pathToFileURL(join(dir,'js/sim/'+f+'.js')));
 const [{buildTrack},{createRaceLoop},{raceStandings}]=await Promise.all(['track','race-loop','race'].map(imp));
 const byId=Object.assign({},...['tracks','ag07-courses'].map(f=>JSON.parse(readFileSync(join(dir,'data/'+f+'.json'))).tracks));
 const proofs={};
 for(const id of ids){
  const track=buildTrack(byId[id]),live=createRaceLoop(track,{seed:5711}),H=createHash('sha256');
  const race=live.race;
  live.frame(0,true,true);
  for(let n=1;n<=1500;n++){
   live.setInput({throttle:(n%477)<381?1:0,brake:(n%477)>=382?.8:0,steer:n%520<111?.27:n%520>440?-.34:0});
   live.frame(n*1000/60,true,true);
   const row=race.cars.map(({id,session:s,finished,contact,spin})=>[id,s.tick,s.lap,s.lastCp,s.nextCp,s.s,s.surface,s.car.x,s.car.y,s.car.vx,s.car.vy,s.car.heading,s.car.steer,finished,contact.count,spin.count]);
   H.update(JSON.stringify(row)+'\n');
  }
  assert.equal(race.cars.length,8); assert.ok(race.cars.slice(1).some(c=>c.session.dist>100));
  proofs[id]={ticks:race.tick,cars:race.cars.length,metres:+track.length.toFixed(4),allFrames:H.digest('hex'),order:raceStandings(race).map(e=>e.id??e.carId)};
 }
 return proofs;
}
try{
 execFileSync('tar',['xf','-','-C',b],{input:execFileSync('git',['-C',root,'archive',base,'js/sim','data','package.json'],{maxBuffer:64e6})});
 const old=await sample(b),now=await sample(root);assert.deepEqual(now,old);
 const changed=execFileSync('git',['-C',root,'diff','--name-only',base,'--','js/sim','data/ag07-courses.json','data/tracks.json','js/render/3d/track-geometry.js','js/render/3d/ag07-distance-boards.js','js/render/3d/ag07-board-plan.js','js/render/3d/tcam.js','js/render/3d/rear-mirror.js'],{encoding:'utf8'}).trim();
 assert.equal(changed,'','Protected simulation, track, or distance-board source changed');
 const proof={base,workingTreeHead:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),method:'1500 deterministic frames, seeded player inputs and seven unchanged AI',tracks:now};
 if(process.env.AGP_BG_SIM_JSON)writeFileSync(process.env.AGP_BG_SIM_JSON,JSON.stringify(proof,null,2)+'\n');
 console.log('PASS',JSON.stringify(proof));
}finally{rmSync(b,{recursive:true,force:true});}
