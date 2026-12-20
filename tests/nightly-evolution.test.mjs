import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack} from '../js/sim/track.js';
import {evolutionPreview,createEvolution,settleEvolution,evolutionView,evolvedTrialEffect,evolvedProjection,evolvedWindow} from '../js/sim/evolution.js';
import {evolutionCorners,observeCornerPassage,precisionCorners} from '../js/sim/evolution-corners.js';
import {createRaceLoop} from '../js/sim/race-loop.js';
import {createRace,raceStandings} from '../js/sim/race.js';
import {grantTrialAugment,augmentationView,isExtendedEvolutionRace} from '../js/sim/augment.js';
const load=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url))).tracks;
const def=load('tracks.json')['harbor-ring'],track=buildTrack(def),other=buildTrack(load('ag07-courses.json')['aero-field']);
const ext=(rank=1,t=track)=>({extended:true,rank,track:t});
test('extended recognition requires explicit scope, actual course geometry and true acquisition rank',()=>{
 for(const id of ['R02','R06','C03'])assert.equal(evolutionPreview(id,7).available,false);
 assert.equal(evolutionPreview('R02',7,ext(-1)).available,false);
 assert.equal(evolutionPreview('R02',1,ext(2)).required,1);
 assert.equal(evolutionPreview('R02',1,ext(8)).goalRank,5);
 assert.deepEqual([1,3,5,7].map(l=>evolutionPreview('R02',l,ext(1)).required),[5,4,3,2]);
 assert.equal(evolutionPreview('R02',7,ext(1,other)).required,2);
 assert.equal(evolutionPreview('R02',7,ext(5,other)).goalRank,4);
 assert.equal(evolutionPreview('R06',1,ext(1,other)).required,5);
 assert.equal(evolutionPreview('C03',7,ext(1,other)).required,3);
 assert.equal(evolutionPreview('C03',1,ext(1,other)).available,false);
 assert.deepEqual([1,3,5,7].map(l=>evolutionPreview('C03',l,ext()).required),[12,10,8,5]);
 assert.deepEqual(evolutionCorners(buildTrack({...def,name:'wrong'})),[]);
});
test('fresh, game-owned scope before AI receipts; no progress from offers or paused frames',()=>{
 const old=createRaceLoop(track,{catalog30:true,evolution:true,selectAugments:true,selectOpponentAugments:true});
 assert.equal(isExtendedEvolutionRace(old.race),false);
 const d=createRaceLoop(track,{catalog30:true,evolution:true,extendedEvolution:true,selectAugments:true,selectOpponentAugments:true});
 assert.equal(isExtendedEvolutionRace(d.race),true);const r=d.race,c=r.byId['car-0'];assert.deepEqual(augmentationView(r,c.id).cards,[]);
 assert.ok(grantTrialAugment(r,c.id,'R02'));const e=augmentationView(r,c.id).cards[0].evolution;
 assert.equal(e.available,true);assert.equal(e.required,3);assert.equal(e.current,0);assert.equal(d.selection.held,true);
 d.frame(0,true,true);d.frame(10000,true,true);assert.equal(r.tick,0);assert.deepEqual(augmentationView(r,c.id).cards[0].evolution,e);
});
test('R02 advances at a full, checkpoint-valid lap only; no retroactive, transient or duplicate rank award',()=>{
 const r=createRace(track),c=r.byId['car-0'],s=c.session;s.lap=6;s.started=true;s.time=40;s.lapStart=0;
 const e=createEvolution('R02',c,r,ext(3));assert.equal(e.required,1);let rank=2;
 const standings=()=>[{id:c.id,position:rank}];
 const finish=(tick,{valid=true,contact=false,cross=true}={})=>{
  const lap=s.lap;
  if(cross){s.lap++;s.lapTimes=Array(s.lap).fill(40);s.nextCp=1;s.lastCp=valid?0:5;}
  settleEvolution(e,c,r,tick,{started:true,lap,s:track.length-0.3,recoveries:s.recoveries,motion:{s:.2,moved:true,touched:contact}},[],standings);
 };
 finish(1,{cross:false});assert.equal(e.evolvedTick,null);
 finish(2,{valid:false});assert.equal(e.evolvedTick,null);
 finish(3);assert.equal(e.evolvedTick,null,'partial grant lap was never credited');
 rank=3;finish(4);assert.equal(e.evolvedTick,null);rank=2;finish(5,{contact:true});assert.equal(e.evolvedTick,null);
 finish(6);assert.equal(e.evolvedTick,6);finish(7);assert.equal(e.evolvedTick,6);assert.equal(evolutionView(e).current,1);
});
// Observer test supplies post-physics telemetry; full unscripted races are in tools/nightly-evolution-races.mjs.
function fixture(mode={}){
 const r=createRace(track),c=r.byId['car-0'],t=r.byId['car-1'],s=c.session;
 s.started=t.session.started=true;s.lap=t.session.lap=0;r.tick=0;const state={};
 let rank=4,gap=9,otherRank=false;
 function one(from,to,opt={}){
   if(opt.rank)rank=opt.rank;if(opt.gap!==undefined)gap=opt.gap;
   const speed=opt.speed??25;s.s=to;s.car.vx=t.session.car.vx=speed;s.car.heading=t.session.car.heading=0;s.car.vy=t.session.car.vy=0;
   r.tick++;r.overtakes.tick=r.tick;r.overtakes.prev=[
     {id:c.id,lap:s.lap,motion:to-from,progress:s.lap*track.length+to},
     {id:t.id,lap:s.lap,motion:to-from,progress:s.lap*track.length+to-gap}];
   const standings=()=>[...Array.from({length:rank-1},(_,i)=>({id:'unused'+i,position:i+1})),{id:c.id,position:rank},{id:t.id,position:rank+1}];
   return observeCornerPassage(state,c,r,{s:from,lap:s.lap,started:true,surface:'asphalt',recoveries:s.recoveries,contacts:c.contact.count,
    motion:{moved:true,s:to,surface:opt.grass?'grass':'asphalt',touched:opt.touched,wall:false,serviceBrake:opt.brakeLoss??0,evolutionBeforeSpeed:opt.before??speed}},standings,mode);
 }
 function pass(g,opt={}){
   let res;for(let i=g.entry-1;i<g.exit;i++)res=one(i,i+1,i===g.entry+2?opt:{});
   return res;
 }
 return {r,c,s,t,state,one,pass};
}
const [g1,g2]=evolutionCorners(track);
test('actual distinct clean entry/exit; 12m defence eligibility is not ordinary 10m buff; no repeated tailgating',()=>{
 const f=fixture();f.one(g1.entry-2,g1.entry-1,{gap:11.9});
 assert.equal(f.pass(g1).defended,true);
 assert.equal(f.pass(g2).defended,false,'same continuously following opponent was not a second engagement');
 f.s.lap=1;f.one(g1.entry-3,g1.entry-2,{gap:25});f.one(g1.entry-2,g1.entry-1,{gap:11});
 assert.equal(f.pass(g1).defended,true);
 assert.equal(f.pass(g1),null,'same lap/gate cannot be recounted');
});
test('no credit for mid-corner grant, grass, contact, discontinuity, rank cycling or crawling',()=>{
 let f=fixture();assert.equal(f.one(g1.exit-1,g1.exit),null);
 for(const opt of [{grass:true},{touched:true}]){
   f=fixture();assert.equal(f.pass(g1,opt),null);
 }
 f=fixture();f.one(g1.entry-1,g1.entry);assert.equal(f.one(g1.exit-1,g1.exit),null);
 f=fixture();assert.equal(f.pass(g1,{speed:2}).defended,false);
 // C03 needs no excursion, not R03's separate no-contact rule. A non-correcting
 // brush can qualify only when the authoritative motion/position witness survived.
 assert.ok(fixture({defence:false,allowIncidental:true}).pass(g1,{touched:true}));
 f=fixture();f.one(g1.entry-1,g1.entry);f.one(g1.entry,g1.entry+1,{rank:5});
 let receipt;for(let n=g1.entry+1;n<g1.exit;n++)receipt=f.one(n,n+1,{rank:4});
 assert.equal(receipt.defended,false,'repassing the challenger before the exit cannot restore defence eligibility');
});

test('evolved R02 retains distinct rank-based top speed, R06 only upgrades an actually active base 10m effect, C03 removes the top-speed cost',()=>{
 assert.deepEqual(evolvedTrialEffect('R02',{stat:{vmax:0}}).stat,{vmax:0,engineAccel:1500});
 assert.deepEqual(evolvedTrialEffect('R02',{stat:{vmax:700}}).stat,{vmax:700,engineAccel:1500});
 assert.deepEqual(evolvedTrialEffect('R06',{stat:null}),{stat:null});
 assert.deepEqual(evolvedTrialEffect('R06',{stat:{grip:800,brakeDecel:1200}}).stat,{grip:1500,brakeDecel:2000,engineAccel:1000});
 assert.deepEqual(evolvedProjection('C03').map(([stat,bp])=>[stat,bp]),[['grip',1200]]);
});

test('C04 needs both real service-brake work and a 100km/h net speed drop, followed by a clean exit',()=>{
 const z=precisionCorners(track)[0];
 assert.equal(precisionCorners(other).length,0);assert.equal(evolutionPreview('C04',7,ext()).required,3);
 const pass=(f,{service=true,real=true,dirty=false}={})=>{
   let res;for(let at=z.entry-1;at<z.exit;at++){
     const elapsed=Math.max(0,Math.min(120,at-z.entry)),braking=at>=z.entry&&at<z.brakeEnd;
     const before=60-(real?elapsed*.25:0),speed=before-(real&&braking?.25:0);
     res=f.one(at,at+1,{speed,before,brakeLoss:braking&&service?.25:0,grass:dirty&&at===z.exit-2});
   }
   return res;
 };
 assert.equal(pass(fixture({defence:false,precision:true})).precise,true);
 assert.equal(pass(fixture({defence:false,precision:true}),{service:false}).precise,false);
 assert.equal(pass(fixture({defence:false,precision:true}),{real:false}).precise,false);
 assert.equal(pass(fixture({defence:false,precision:true}),{dirty:true}),null);
 const e={id:'C04',evolvedTick:100,pulseFrom:101,pulseUntil:221};
 assert.deepEqual(evolvedProjection('C04',null,100,null,e).map(x=>x[0]),['brakeDecel']);
 assert.deepEqual(evolvedProjection('C04',null,101,null,e).map(x=>x[1]),[2000,1000]);
 assert.deepEqual(evolvedProjection('C04',null,220,null,e).map(x=>x[1]),[2000,1000]);
 assert.equal(evolvedWindow(e,100).queued,true);assert.equal(evolvedWindow(e,100).remainingTicks,120);
 assert.equal(evolvedWindow(e,220).active,true);assert.equal(evolvedWindow(e,221).active,false);
 assert.deepEqual(evolvedProjection('C04',null,221,null,e).map(x=>x[1]),[2000]);
});

test('C05 tyre-centre witnesses use actual tesselated curb widths, not grass or a fixed edge strip',async()=>{
 const {wheelOnCourseCurb}=await import('../js/sim/evolution-curb.js');
 const {curbPlan,roadProfile}=await import('../js/render/3d/track-geometry.js');
 const {poseAt,project}=await import('../js/sim/track.js'),p=curbPlan(track);
 const s={surface:'asphalt',car:{}},wheels=[[1.55,.8],[1.55,-.8],[-1.55,.78],[-1.55,-.78]];
 let hits=0,misses=0;
 for(let z=5;z<track.length;z+=11){
   const a=poseAt(track,z);
   for(const lateral of [0,a.halfWidth-.65,a.halfWidth-1.25,-a.halfWidth+1.10]){
     Object.assign(s,{s:z,index:a.index,halfWidth:a.halfWidth,lateral});
     Object.assign(s.car,{x:a.x-Math.sin(a.heading)*lateral,y:a.y+Math.cos(a.heading)*lateral,heading:a.heading});
     const truth=wheels.some(([x,q])=>{
        const wx=s.car.x+x*Math.cos(a.heading)-q*Math.sin(a.heading),wy=s.car.y+x*Math.sin(a.heading)+q*Math.cos(a.heading);
        const b=project(track,wx,wy,s.index),i=b.index,j=(i+1)%track.count,t=(b.s-track.cum[i])/(track.cum[i+1]-track.cum[i]);
        const A=roadProfile(track,p,i),B=roadProfile(track,p,j),lerp=k=>A[k]+t*(B[k]-A[k]);
        return (b.lateral>=lerp('lineL')&&b.lateral<lerp('curbL'))||(b.lateral>lerp('curbR')&&b.lateral<=lerp('lineR'));
     });
     assert.equal(wheelOnCourseCurb(track,s),truth);if(truth)hits++;else misses++;
     assert.equal(wheelOnCourseCurb(track,{...s,surface:'grass'}),false);
   }
 }
 assert.ok(hits>20&&misses>100);
 assert.deepEqual([1,3,5,7].map(l=>evolutionPreview('C05',l,ext()).required),[8,7,5,4]);
 const e={id:'C05',evolvedTick:18,pulseFrom:19,pulseUntil:139};
 assert.deepEqual(evolvedProjection('C05',null,19,null,e).map(x=>x[1]),[1000]);
 assert.equal(evolvedWindow(e,139).active,false);assert.deepEqual(evolvedProjection('C05',null,139,null,e),[]);
});
