// Candidate-only analysis. Never imported by the browser; never approves a
// power zone. Samples committed service braking on the shipped course geometry.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTrack,deltaS,poseAt,powerZonesForTrack } from '../js/sim/track.js';
import { createRace,setDriver,stepRace,goTickOf } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { createRaceFinish,getRaceResult } from '../js/sim/race-results.js';
import { augmentationView,grantTrialAugment } from '../js/sim/augment.js';
import { forwardSpeed } from '../js/sim/car.js';
import { DT } from '../js/sim/params.js';
import { raceGridSettings,racePaces,raceStyles,parseRaceSetup } from '../js/ui/race-setup.js';

const definitions=JSON.parse(readFileSync(new URL('../data/ag07-courses.json',import.meta.url))).tracks;
const styles=raceStyles(), binSize=20, clip=(v,a,b)=>Math.min(Math.max(v,a),b);
export const observations=[{seed:9,diff:'normal'},{seed:2718,diff:'hard'}];
const round1=n=>Math.round(n*10)/10;

export function observe(definition,{seed,diff},{zones=null,owner='car-0',pickLap=7}={}){
 const t=buildTrack(zones?{...definition,l05PowerZones:zones}:definition);
 if(zones)assert.ok(powerZonesForTrack(t));
 const params=new URLSearchParams({seasonSeed:String(seed),round:'3',diff});
 const r=createRace(t,{order:raceGridSettings(params).order,seed:1});
 const paces=racePaces(parseRaceSetup(params)), configs=new Map();
 for(const c of r.cars){
   const d=createAiDriver(c.id,t,{pace:paces[c.id]??1,style:styles[c.id]}),peek=d.peek;
   const m={brake:0,recover:false,decel:0};
   d.peek=x=>{const f=peek(x);m.brake=f.kind==='hold'?c.session.held.brake:f.brake;
     m.recover=f.kind==='hold'?c.session.held.recover:f.recover;m.decel=(x.effectiveParams??c.session.params).brakeDecel;return f;};
   configs.set(c.id,m); setDriver(r,c.id,d,{log:false});
 }
 const finish=createRaceFinish(r), go=goTickOf(r.lights), samples=[], boosts=[];
 let installed=false, maxCharge=0, lastStart=null;
 while(r.finishOrder.length<8&&r.tick<60000){
   const car=r.byId[owner];
   if(zones&&!installed&&car.session.lap+1===pickLap&&!car.finished){assert.ok(grantTrialAugment(r,owner,'L05'));installed=true;}
   const prior=r.cars.map(c=>[c.finished,c.session.s,c.session.lap,c.session.started,c.session.surface,c.ghost,c.spin.active,c.session.recoveries,c.contact.count,c.contact.active.length,forwardSpeed(c.session.car)]);
   if(r.byId['car-0'].finished) assert.equal(finish.advance(1),1); else stepRace(r);
   if(r.tick<=go)continue;
   if(installed&&!car.finished){
     const fx=augmentationView(r,owner).cards[0]?.progress[0];
     if(fx){
       maxCharge=Math.max(maxCharge,fx.chargeMps);
       if(fx.remainingTicks>0&&fx.startsAt!==lastStart){lastStart=fx.startsAt;boosts.push({lap:car.session.lap+1,startTick:fx.startsAt,s:round1(car.session.s)});}
     }
   }
   if(zones)continue;
   for(const [i,c] of r.cars.entries()){
     const [ended,s,lap,started,surface,ghost,spin,recover,contacts,active,u]=prior[i], now=c.session, m=configs.get(c.id);
     if(ended||c.finished||!started||!now.started||lap!==now.lap||surface!=='asphalt'||now.surface!=='asphalt'
       ||ghost||c.ghost||spin||c.spin.active||recover!==now.recoveries||contacts!==c.contact.count||active||c.contact.active.length
       ||now.wallContact===0||m.recover||m.brake<=0||u<0.3)continue;
     const distance=deltaS(t,s,now.s);
     if(distance<=0||distance>5)continue;
     const loss=Math.min(u,m.decel*m.brake*DT);
     if(loss>0)samples.push({s,lap:lap+1,id:c.id,seed,loss});
   }
 }
 const result=getRaceResult(r);
 assert.ok(r.cars.every(c=>c.finished&&c.session.lap===10&&c.session.lapTimes.length===10),definition.name);
 assert.equal(result.pointsTotal,39);
 return {samples,boosts,maxCharge,finish:result.entries.find(e=>e.carId===owner).elapsedTime,points:39,
   contacts:r.contact.log.filter(e=>e.type==='start').length,spins:r.cars.reduce((n,c)=>n+c.spin.count,0),
   recoveries:r.cars.reduce((n,c)=>n+c.session.recoveries,0)};
}

export function suggestPowerZones(definition,samples){
 const t=buildTrack(definition), n=Math.ceil(t.length/binSize);
 const bins=Array.from({length:n},()=>0);
 for(const m of samples)bins[Math.floor(m.s/binSize)]+=m.loss;
 const ranks=bins.map((v,i)=>({i,value:v+(bins[i-1]??0)+(bins[i+1]??0)})).sort((a,b)=>b.value-a.value||a.i-b.i);
 const k=s=>Math.abs(t.curvature[poseAt(t,s).index]);
 const keep=[];
 for(const {i,value} of ranks){
   if(value<15||keep.length===2)break;
   const center=(i+.5)*binSize;
   if(center<50||center>t.length-135)continue;
   let apex=center+20;for(let s=center+25;s<=Math.min(center+140,t.length-44);s+=5)if(k(s)>k(apex))apex=s;
   if(k(apex)<1/145)continue;
   let exit=apex+25;
   while(exit<apex+135&&exit+12<t.length-15&&Math.max(k(exit),k(exit+6),k(exit+12))>Math.max(1/200,k(apex)*.53))exit+=5;
   if(exit+20>=t.length)continue;
   const start=clip(i*binSize-40,5,t.length-30), end=Math.min((i+1)*binSize+35,apex+5,exit-10);
   if(end-start<27||keep.some(z=>start<z.exitS+25&&exit+25>z.brakeStart))continue;
   const clean=samples.filter(m=>m.s>=start&&m.s<end);
   if(new Set(clean.map(m=>m.id)).size<4||new Set(clean.map(m=>m.seed)).size<2)continue;
   keep.push({id:'candidate-'+(keep.length+1),brakeStart:start,brakeEnd:end,exitS:exit,apex,
     cleanKmh:round1(clean.reduce((s,x)=>s+x.loss*3.6,0)),episodes:new Set(clean.map(x=>x.seed+':'+x.id+':'+x.lap)).size});
 }
 return keep.sort((a,b)=>a.brakeStart-b.brakeStart);
}

if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 for(const [id,detail] of Object.entries(definitions)){
   if(process.argv.length>2&&!process.argv.includes(id))continue;
   const baseline=observations.map(s=>observe(detail,s));
   const proposals=suggestPowerZones(detail,baseline.flatMap(x=>x.samples));
   const trials=proposals.length?observations.map((setting,i)=>{
      const a=observe(detail,setting,{zones:proposals});
      return {seed:setting.seed,lap:7,activation:a.boosts.length,maxChargeKmh:round1(a.maxCharge*3.6),
          playerDeltaSeconds:round1(a.finish-baseline[i].finish),contacts:a.contacts,spins:a.spins,recoveries:a.recoveries,points:a.points};
   }):[];
   console.log(JSON.stringify({id,length:round1(buildTrack(detail).length),proposals,trials}));
 }
}
