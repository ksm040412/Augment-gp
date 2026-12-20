// Fast offline integrity check of the published observations, not a replacement for replaying physics.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const read=(s)=>fs.readFileSync(new URL('../docs/measurements/'+s,import.meta.url),'utf8').trim();
const rows=read('ag07-legendary-first-wave.jsonl').split('\n').map(s=>JSON.parse(s));
const designated=rows.filter(r=>r.spec),natural=rows.filter(r=>r.target),identities=new Set();
for(const r of rows){
 assert.equal(r.points,39);assert.equal(r.vehicleLaps,80);
 assert.equal(r.rank>=1&&r.rank<=8,true);
 if(!r.spec){assert.equal(r.aiReceipts,28);assert.equal(r.rerollsUsedPlayer,0);assert.deepEqual(r.choices.map(c=>c.lap),[1,3,5,7]);
  assert.equal(r.choices[0].pick,r.target);assert.ok(r.choices.every(c=>c.offer.includes(c.pick)&&c.offer.length===3));continue;}
 const key=[r.course,r.mode,r.spec,r.probe,r.seasonSeed].join('|');assert.ok(!identities.has(key));identities.add(key);
 assert.equal(r.finishers,8);assert.equal(r.grid,8);assert.ok(r.time>0&&r.quick<=r.passes);
 const cards=r.spec==='-'?[]:r.spec.split(',').map(s=>s.split(':')[0]);
 assert.deepEqual(r.acquisition.map(e=>e.id),cards);
 for(const e of Object.values(r.effects))assert.ok(e.applied<=e.equipped&&e.benefit<=e.equipped);
 for(const v of r.clippedBpMean)assert.ok(v>=0&&Number.isFinite(v));
}
assert.deepEqual(natural.map(r=>r.target).sort(),['L12','L13']);
const racers=['harbor-ring','aero-field','lumen-city'];
for(const c of racers)for(const m of ['reference','candidate'])for(const id of ['L12','L13'])assert.ok(identities.has([c,m,id+':1','normal',9].join('|')));
for(const mode of ['official','balance'])for(const lap of [1,3,5,7])assert.ok(identities.has(['harbor-ring',mode,'L06:'+lap,'normal',9].join('|')));
for(const id of ['L12','L13'])for(const lap of [1,3,5,7])assert.ok(identities.has(['harbor-ring','candidate',id+':'+lap,'normal',9].join('|')));
const w=JSON.parse(read('ag07-legendary-natural-rivals.json'));assert.equal(w.aiReceipts,7);
for(const id of ['L12','L13']){assert.ok(w.evidence[id].carId!=='car-0');assert.ok(w.evidence[id].actualBp.vmax>0);}
console.log(JSON.stringify({designated:designated.length,natural:natural.length,vehicleLaps:rows.length*80,shortRivalWitnesses:2}));
