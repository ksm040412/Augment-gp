// Focused last-sector fixtures. These deliberately arrange cars on lap ten;
// the separate damage-final-lap replay drives every checkpoint from the normal grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRace, setDriver, stepRace } from '../js/sim/race.js';
import { createSession } from '../js/sim/session.js';
import { createHumanDriver } from '../js/sim/drivers.js';
import { buildTrack, poseAt } from '../js/sim/track.js';
import { enableSportingReview, sportingReviewOf } from '../js/sim/sporting-review.js';
const track=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const place=(c,at,offset,speed)=>{
  const s=createSession(track,{carId:c.id,start:{s:at,lateral:offset}});
  s.started=true;s.lap=9;s.lastCp=15;s.nextCp=0;s.wallContact=Infinity;
  const h=poseAt(track,at).heading;s.car.vx=Math.cos(h)*speed;s.car.vy=Math.sin(h)*speed;c.session=s;
};
function trial({offset=0,gap=10,a=36,b=36,brake=false,chain=false,where=track.length-65}) {
  const r=createRace(track,{startLights:false});enableSportingReview(r,{finishReview:true});
  for(const [i,c] of r.cars.entries()){setDriver(r,c.id,createHumanDriver(c.id));place(c,800+i*100,0,0);}
  const rear=r.byId['car-0'], lead=r.byId['car-1'];
  place(rear,where,0,a);place(lead,where+gap,offset,b);
  if(chain)place(r.byId['car-2'],where+gap+4.8,offset,0);
  rear.driver.setInput({throttle:1});lead.driver.setInput(brake?{brake:1}:{});
  for(let i=0;i<120;i++)stepRace(r);
  return {r,rear,lead,hit:r.contact.log.some(e=>e.type==='start'&&[e.a,e.b].includes(rear.id)&&[e.a,e.b].includes(lead.id))};
}
test('finish sector: sudden lead braking, light/side contact and a short unavoidable gap are not treated as severe fault',()=>{
  for(const o of [{brake:true,where:track.length-30},{gap:5.2,a:26,b:25},{gap:11,a:45,b:23,offset:1.6,where:track.length-25},{gap:8,a:45,b:23},{gap:14,a:45,b:23,chain:true}]){
    const g=trial(o);assert.ok(g.hit,JSON.stringify(o));
    for(const c of [g.rear,g.lead])assert.equal(sportingReviewOf(g.r,c.id)?.seconds??0,0,JSON.stringify(o));
  }
});
test('a clean pass across the physical finish line is not evidence of contact or an infraction',()=>{
  const g=trial({where:track.length-17,gap:10,a:58,b:18,offset:3.7});
  assert.ok(g.rear.finished&&g.lead.finished);
  assert.ok(g.rear.finishTime<g.lead.finishTime);
  assert.equal(g.hit,false);assert.equal(sportingReviewOf(g.r,g.rear.id),null);
});
