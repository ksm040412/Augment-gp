// Development-only comparison: no browser runtime import, no skipped physics.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { setDriver, validProgress } from '../js/sim/race.js';
import { createAiDriver } from '../js/sim/ai.js';
import { buildTrack } from '../js/sim/track.js';
import { damageLog, enableDamage, applyDamage, damageTrialOptions, archivedDamage } from '../js/sim/damage.js';
import { archivedRepair, enableDamageRecovery, readRepair } from '../js/sim/damage-recovery.js';
import { opponentAugmentReport } from '../js/sim/opponent-augments.js';
import { createRaceFinish } from '../js/sim/race-results.js';
import { ag07LaunchPlan } from '../js/ui/ag07-launch.js';
import { raceCardSeed, raceGridSettings, parseRaceSetup, racePaces, raceStyles } from '../js/ui/race-setup.js';
import { SCENES, runScene } from './damage-compare.mjs';
const read = file => JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url))).tracks;
const definitions={...read('tracks.json'),...read('ag07-courses.json')};
const modes={A:'off',B:'auto',C:'emergency',D:'both'};
const player='car-0', ai='car-2';
const incidents={none:[],early:[0.20],mid:[4.30],late:[7.25],repeat:[0.20,2.30,4.30,7.25]};
const rounded = n => +n.toFixed(3);
const sum = a => a.reduce((u,v)=>u+v,0);
const repairSummary = hist => ({
  recovered:rounded(sum(hist.filter(e=>e.type!=='reset').map(e=>e.before-e.after))),
  automatic:hist.filter(e=>e.type==='auto').length,
  emergency:hist.filter(e=>e.type==='emergency').map(({lap,part,before,after,remainingRerollsAfter})=>
    ({lap,part,before,after,remainingRerollsAfter})),
  reset:hist.filter(e=>e.type==='reset').map(({reason,tick})=>({reason,tick})),
});
function qualify(course, key, scene, seed=9, diff='normal',balance) {
  const track=buildTrack(definitions[course]), params=new URLSearchParams({seasonSeed:String(seed),launchSeed:'59',diff});
  const grid=raceGridSettings(params), launch=ag07LaunchPlan(params,null), setup=parseRaceSetup(params);
  const d=createRaceLoop(track,{catalog30:true,selectAugments:true,selectOpponentAugments:true,lights:launch.lights,
    order:grid.order,paces:racePaces(setup),styles:raceStyles(),selectionSeed:raceCardSeed(grid.seasonSeed,1,launch.seed)});
  const r=d.race, a=r.byId[player];
  setDriver(r,player,createAiDriver(player,track),{log:false});
  assert.ok(enableDamage(r,damageTrialOptions('guard')));
  if(key!=='A') assert.ok(enableDamageRecovery(r,{mode:modes[key],trackLength:track.length,balance}));
  let frame=0, injections=0, trainSamples=0, contactStarts=[], moving=new Set(), stops=0, logAt=0;
  const picks=[], faults=[];
  const clock=()=>{d.hide();d.show();frame=0;d.frame(frame,true,true)};
  clock();
  function observe() {
    for(const c of r.cars) {
      if(c.finished||!c.session.started)continue;
      const v=Math.hypot(c.session.car.vx,c.session.car.vy);
      if(v>5)moving.add(c.id);
      else if(v<1&&moving.delete(c.id))stops++;
    }
    const pos=r.cars.map(c=>validProgress(r,c)), active=r.cars.map(c=>!c.finished && c.session.started && !c.ghost);
    const next=r.cars.map((a,i)=>{
      if(!active[i])return -1;
      let j=-1, minimum=Math.min(40,Math.hypot(a.session.car.vx,a.session.car.vy));
      for(let k=0;k<r.cars.length;k++){
        const gap=pos[k]-pos[i];
        if(k!==i&&active[k]&&gap>=5&&gap<=minimum&&Math.abs(a.session.lateral-r.cars[k].session.lateral)<2.4){j=k;minimum=gap;}
      }
      return j;
    });
    if(next.some(k=>k>=0&&next[k]>=0))trainSamples++;
  }
  function collect() {
    if(logAt<r.contact.log.length){contactStarts.push(...r.contact.log.slice(logAt).filter(e=>e.type==='start'));logAt=r.contact.log.length;}
    if(r.tick%15===0)observe();
  }
  while(!a.finished&&r.tick<60000) {
    if(d.selection.held) {
      const s=d.selection.snapshot(), o=s.offer;
      assert.equal(s.error,null); assert.equal(o.lap,[1,3,5,7][picks.length]);
      const choice=o.candidates.find(c=>c!=='L03');
      let use=null;
      if(s.emergencyRepair?.canUse&&s.emergencyRepair.before>=35) {
        const res=d.selection.emergencyRepair({offerId:o.id}); assert.ok(res.ok,res.error); use=res.receipt.part;
      }
      const now=d.selection.snapshot();
      assert.deepEqual(now.offer,o);
      assert.ok(d.confirmSelection({offerId:o.id,cardId:choice,actionToken:now.actionToken}).ok);
      picks.push({lap:o.lap,offers:[...o.candidates],choice,use,rerolls:now.remainingRerolls});
      clock();
    }
    const p=validProgress(r,a)/track.length;
    if(injections<incidents[scene].length && p>=incidents[scene][injections]) {
      // Explicit matched damage fixture. It does not pose or shove either car,
      // count as a dangerous contact, or claim to reproduce collision physics.
      const amt=scene==='repeat'?48:73;
      assert.ok(applyDamage(r,player,'frontWing',amt,{source:'balance-fixture'}));
      assert.ok(applyDamage(r,ai,'sidepod',amt,{source:'balance-fixture'}));
      faults.push({tick:r.tick,at:rounded(p),amt}); injections++;
    }
    d.frame(++frame*1000/60,true,true);
    collect();
  }
  assert.equal(injections,incidents[scene].length);
  assert.equal(picks.length,4);
  const finish=createRaceFinish(r);
  for(let q=0; q<60000&&finish.snapshot().phase==='settling'; q++){assert.ok(finish.advance(1)>0);collect();}
  const out=finish.snapshot().result, rivals=opponentAugmentReport(r), final=archivedRepair(r), dmg=archivedDamage(r);
  assert.equal(out?.pointsTotal,39); assert.equal(r.finishOrder.length,8);
  assert.ok(r.cars.every(c=>c.session.lap===10&&c.session.lapTimes.length===10));
  assert.equal(rivals.receipts.length,28); assert.deepEqual(rivals.errors,[]);
  return {type:'race',mode:key,course,scene,seed,diff,balance,finishes:8,laps:80,points:39,
    time:out.entries.find(c=>c.carId===player).finishTime, rank:r.finishOrder.indexOf(player)+1,
    aiTime:out.entries.find(c=>c.carId===ai).finishTime,
    trainSecondsApprox:trainSamples/4,contacts:contactStarts.length,spins:sum(r.cars.map(c=>c.spin.count)),
    stops, recoveries:sum(r.cars.map(c=>c.session.recoveries)), faults,picks,
    aiEmergency:rivals.receipts.filter(e=>e.emergencyRepair).map(e=>({carId:e.carId,lap:e.lap,picked:e.cardId,
      offered:e.candidates,rerolls:e.spentRerolls,...repairSummary([{type:'emergency',...e.emergencyRepair}]).emergency[0]})),
    totalHits:dmg.hits, recovery:Object.fromEntries(r.cars.map(c=>[c.id,repairSummary(final?.[c.id]?.history??[])])),
    damage:Object.fromEntries(r.cars.map(c=>[c.id,dmg.cars[c.id].parts])),
  };
}
function duel(name, mode, style, balance) {
  let end=null, meterRecords=[];
  const x=runScene(SCENES[name],{style,damage:true,config:damageTrialOptions('guard'),
    configure(r){if(mode!=='A') enableDamageRecovery(r,{mode:modes[mode],trackLength:r.track.length,balance});},
    sample({race,rear,lead,ticks,hit,tRear}){
      if(hit)meterRecords.push({ticks,attacker:readRepair(race,rear.id)?.meters,victim:readRepair(race,lead.id)?.meters});
      end=()=>({attacker:repairSummary(readRepair(race,rear.id)?.history??[]),
        victim:repairSummary(readRepair(race,lead.id)?.history??[])});
    }});
  return {type:'duel',name,mode,style,balance,total:x.total,penalty:x.penalty,corner:x.corner,victim:x.leadTotal,
    contact:x.contact, finished:x.finished, recovery:end?.(), meterRecords,damage:x.damage};
}
const flags=process.argv.slice(2);
if(flags.includes('--duels')) {
  for(const name of Object.keys(SCENES)) for(const mode of ['A','D']) for(const style of ['clean','exploit'])
    console.log(JSON.stringify(duel(name,mode,style)));
} else if(flags.includes('--courses')) {
  for(const id of Object.keys(definitions))console.log(JSON.stringify(qualify(id,'D','early')));
} else if(flags.includes('--variants')) {
  for(const balance of [{autoAmount:5},{autoAmount:10},{fraction:1,autoAmount:15},{emergencyAmount:25},{wallThreshold:20}])
    console.log(JSON.stringify(qualify('harbor-ring','D','early',9,'normal',balance)));
} else {
  const scenes = flags.filter(x=>Object.hasOwn(incidents,x));
  for(const scene of scenes.length?scenes:Object.keys(incidents))for(const key of Object.keys(modes))
    console.log(JSON.stringify(qualify('harbor-ring',key,scene)));
}
