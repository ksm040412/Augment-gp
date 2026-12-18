// Isolated L05 research only. No approved corner data or live grant is changed.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir=process.env.AGPDIR??resolve(import.meta.dirname,'..');
const src=p=>import(pathToFileURL(resolve(dir,'js',p+'.js')));
const [{buildTrack,deltaS,powerZonesForTrack},{createRace,setDriver,stepRace,goTickOf},{createAiDriver},{createRaceFinish,getRaceResult},{forwardSpeed},{DT},{grantTrialAugment,augmentationView},{raceGridSettings,racePaces,parseRaceSetup,raceStyles},{TRIAL_AUGMENTS}]=await Promise.all([
 'sim/track','sim/race','sim/ai','sim/race-results','sim/car','sim/params','sim/augment','ui/race-setup','sim/augment-catalog'].map(src));
const raw=JSON.parse(readFileSync(resolve(dir,'data/tracks.json'))).tracks['harbor-ring'];
const runs=[
 {gridSeed:1,round:1,diff:'normal'},
 {gridSeed:42,round:2,diff:'easy'},
 {gridSeed:2718,round:3,diff:'hard'},
 {gridSeed:4294967295,round:3,diff:'hard'},
];
const fixedRaceSeed=1, target=TRIAL_AUGMENTS.L05.effects.find(e=>e.mechanic==='power-bank').chargeMps;
const arms={
 none:null,
 fixture1080:[{id:'fixture-hairpin',brakeStart:740,brakeEnd:900,exitS:1080}],
 proposal:process.env.ZONES?JSON.parse(process.env.ZONES):null,
 official:raw.l05PowerZones??null,
};
const arm=process.env.ARM??'none';
assert.ok(Object.hasOwn(arms,arm)&&(arm==='none'||arms[arm]));
const T=buildTrack(arm==='official'?raw:{...raw,l05PowerZones:arms[arm]??undefined});
const round6=n=>+(n.toFixed(6));
const fields=(a)=>({tick:a.session.tick,s:a.session.s,lap:a.session.lap,started:a.session.started,ghost:!!a.ghost,
  recoveries:a.session.recoveries,surface:a.session.surface,contact:a.contact.count,active:a.contact.active.length>0,
  spin:a.spin.active,u:forwardSpeed(a.session.car),speed:Math.hypot(a.session.car.vx,a.session.car.vy),finished:a.finished});
const stateOf=(r,id)=>augmentationView(r,id).cards.find(c=>c.id==='L05')?.progress.find(o=>typeof o.chargeMps==='number')??null;
function run(setting,arm,zones){
 const params=new URLSearchParams({seasonSeed:String(setting.gridSeed),round:String(setting.round),diff:setting.diff});
 const race=createRace(T,{order:raceGridSettings(params).order,seed:fixedRaceSeed,startLights:true,contacts:true});
 const pace=racePaces(parseRaceSetup(params)),style=raceStyles(), selected=new Set();
 const frames=new Map(), a=Object.fromEntries(race.cars.map(c=>[c.id,{id:c.id,pace:pace[c.id]??1,style:style[c.id]??null,
  serviceBrakeMps:0,validMps:0,invalidMps:0,creditedMps:0,unusedMps:0,unusedArmed:false,
  chargeStarts:0,thresholds:[],releases:[],boostTicks:0,observedCleanBrakeTicks:0,
  serviceBrakeTicks:0,rawEpisodes:[],rawBins:{},stall:0,wall:0,grass:0,everMoving:false,begin:null}]));
 for(const c of race.cars){
  const driver=createAiDriver(c.id,T,{pace:a[c.id].pace,style:a[c.id].style}), peek=driver.peek;
  driver.peek=(context)=>{
    const out=peek(context);
    const brake=out.kind==='hold'?c.session.held.brake:out.brake;
    frames.set(c.id,{brake,recover:out.recover,brakeDecel:(context.effectiveParams??c.session.params).brakeDecel});
    return out;
  };
  setDriver(race,c.id,driver,{log:false});
  const xs=process.env.OWNERS??'all';
  if(zones&&(xs==='all'||xs.split(',').includes(c.id)))selected.add(c.id);
 }
 const chooseAt=+(process.env.LAP_AT??1), finish=createRaceFinish(race), go=goTickOf(race.lights), installed=new Set();
 while(race.finishOrder.length<8&&race.tick<39000){
  for(const c of race.cars){
   if(selected.has(c.id)&&!installed.has(c.id)&&c.session.lap+1===chooseAt&&!c.finished){
    // Historical #88 checkout still took explicit fixture context. Current grants only use the loaded track.
    assert.ok(powerZonesForTrack?grantTrialAugment(race,c.id,'L05'):grantTrialAugment(race,c.id,'L05',{cornerZones:zones}));
    installed.add(c.id);a[c.id].begin=race.tick;
   }
  }
  const prior=race.cars.map(c=>fields(c));
  const available=race.cars.map(c=>installed.has(c.id)&&!c.finished?stateOf(race,c.id):null);
  if(race.byId['car-0'].finished)assert.equal(finish.advance(1),1);
  else stepRace(race);
  if(race.tick<=go)continue;
  for(const [i,c] of race.cars.entries()){
    const s=fields(c),old=prior[i], m=a[c.id], f=frames.get(c.id);
    if(old.finished)continue;
    if(s.speed>=5)m.everMoving=true;
    if(s.speed<1&&m.everMoving)m.stall++;
    if(c.session.wallContact===0)m.wall++;
    if(s.surface==='grass')m.grass++;
    const before=available[i],after=installed.has(c.id)?stateOf(race,c.id):null;
    if(before?.remainingTicks>0)m.boostTicks++;
    if(before&&after){
     const d=after.chargeMps-before.chargeMps;
     if(d>0){
      m.creditedMps+=d;
      if(before.chargeMps===0)m.chargeStarts++;
     }
     if(!before.armed&&after.armed)m.thresholds.push([race.tick,s.lap+1,round6(s.s),round6(after.chargeMps)]);
     if(after.remainingTicks===240&&after.startsAt===race.tick+1){
      assert.ok(before.armed,'normal distinct installation windows cannot charge up and exit same tick');
      m.releases.push([race.tick,s.lap+1,round6(s.s),round6(before.chargeMps)]);
      assert.ok(after.chargeMps===0&&!after.armed,'bank resets upon real discharge');
     }
    }
    else if(before&&c.finished){m.unusedMps=before.chargeMps;m.unusedArmed=before.armed;}
    if(f.brake>0&&old.u>0.3&&old.surface==='asphalt'){
      const actual=old.u-Math.max(0,old.u-f.brakeDecel*f.brake*DT);
      m.serviceBrakeMps+=actual;m.serviceBrakeTicks++;
      const ds=deltaS(T,old.s,s.s);
      const eligible=old.started&&s.started&&!s.finished&&old.lap===s.lap&&old.surface==='asphalt'&&s.surface==='asphalt'&&
        !old.ghost&&!s.ghost&&!old.spin&&!s.spin&&old.recoveries===s.recoveries&&old.contact===s.contact&&
        !old.active&&!s.active&&c.session.wallContact>0&&ds>0;
      if(eligible){
       m.validMps+=actual;m.observedCleanBrakeTicks++;
       const bin=20*Math.floor(old.s/20);
       m.rawBins[bin]=(m.rawBins[bin]??0)+actual;
       let last=m.rawEpisodes.at(-1);
       if(!last||last.until!==race.tick-1||last.lap!==s.lap+1){
        last={id:c.id,lap:s.lap+1,start:race.tick,until:race.tick,s0:old.s,s1:s.s,lossMps:0};
        m.rawEpisodes.push(last);
       }
       last.until=race.tick;last.s1=s.s;last.lossMps+=actual;
      }else m.invalidMps+=actual;
    }
  }
 }
 assert.equal(race.finishOrder.length,8);
 assert.ok(race.cars.every(c=>c.session.lap===10&&c.session.lapTimes.length===10));
 const result=getRaceResult(race);assert.equal(result.pointsTotal,39);
 const times=Object.fromEntries(result.entries.map(o=>[o.carId,round6(o.elapsedTime)]));
 const damage={contacts:race.contact.log.filter(e=>e.type==='start').length,
  spin:race.contact.log.filter(e=>e.type==='spin').length,recoveries:race.cars.reduce((s,c)=>s+c.session.recoveries,0),
  walls:Object.values(a).reduce((s,c)=>s+c.wall,0),grass:Object.values(a).reduce((s,c)=>s+c.grass,0),stall:Object.values(a).reduce((s,c)=>s+c.stall,0)};
 const total=k=>Object.values(a).reduce((s,v)=>s+v[k],0);
 const details={cars:Object.values(a),times,selected:[...selected],installed:[...installed],raceTick:race.tick,damage,contactLog:race.contact.log,zones};
 const summary={setting,arm,chooseAt,cars:8,selected:[...selected],finishTick:race.tick,points:39,
  cleanBrakeKmh:round6(total('validMps')*3.6),validBrakeTicks:total('observedCleanBrakeTicks'),creditedKmh:round6(total('creditedMps')*3.6),
  thresholdTotal:Object.values(a).map(v=>v.thresholds.length),releases:Object.values(a).map(v=>v.releases.length),
  carNames:Object.keys(a),boostTicks:total('boostTicks'),chargeStarts:total('chargeStarts'),unusedKmh:round6(total('unusedMps')*3.6),
  unusedArmed:Object.values(a).filter(v=>v.unusedArmed).length,finish:race.finishOrder,damage};
 return {summary,details};
}
const details={};
for(const setup of runs){
 const {summary,details:d}=run(setup,arm,arms[arm]);
 details[setup.gridSeed]=d;console.log(JSON.stringify(summary));
}
if(process.env.OUT)writeFileSync(process.env.OUT,JSON.stringify({arm,target,Tlen:T.length,details}));
