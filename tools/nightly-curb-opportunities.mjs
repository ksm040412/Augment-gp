// Natural opportunity survey only; does not award a single card or change a driver
// input. Observe the same clean traversal receipt on all eight ordinary AI lines.
import fs from 'node:fs';import assert from 'node:assert/strict';
import {buildTrack} from '../js/sim/track.js';
import {createRace,setDriver,stepRace,raceStandings} from '../js/sim/race.js';
import {createAiDriver} from '../js/sim/ai.js';
import {getRaceResult} from '../js/sim/race-results.js';
import {enableDamage,damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
import {observeCornerPassage} from '../js/sim/evolution-corners.js';
import {wheelOnCourseCurb} from '../js/sim/evolution-curb.js';
import {raceGridSettings,racePaces,raceStyles,parseRaceSetup} from '../js/ui/race-setup.js';
const defs=Object.assign({},...['tracks.json','ag07-courses.json'].map(f=>JSON.parse(fs.readFileSync(new URL('../data/'+f,import.meta.url))).tracks));
const p=new URLSearchParams({seasonSeed:9,round:3,diff:'normal'}),grid=raceGridSettings(p),setup=parseRaceSetup(p),styles=raceStyles(),paces=racePaces(setup);
for(const [id,d] of Object.entries(defs)){
 if(process.argv.length>2&&!process.argv.includes(id))continue;
 const t=buildTrack(d),race=createRace(t,{order:grid.order,seed:1}),states=new Map(),counts={},clean={},total={},laps={};let maximum=0;
 enableDamage(race,damageTrialOptions('guard'));enableDamageRecovery(race,{mode:'both',trackLength:t.length});
 for(const c of race.cars){setDriver(race,c.id,createAiDriver(c.id,t,{pace:paces[c.id]??1,style:styles[c.id]}),{log:false});
   states.set(c.id,{});counts[c.id]=0;total[c.id]=0;laps[c.id]=0;}
 while(race.tick<65000&&race.finishOrder.length<8){
   const past=race.cars.map(c=>{const s=c.session;return {s:s.s,lap:s.lap,surface:s.surface,started:s.started,recoveries:s.recoveries,contacts:c.contact.count,
     hadContact:!!c.contact.active.length,spinning:c.spin.active,ghost:c.ghost};});
   stepRace(race);
   for(const [i,c] of race.cars.entries()){
     if(c.finished)continue;
     const s=c.session,row=past[i],m=race.overtakes.prev.find(v=>v?.id===c.id);
     row.motion=m?{s:s.s,moved:true,surface:s.surface,touched:false,wall:s.wallContact===0}:null;
     if(m&&wheelOnCourseCurb(t,s))total[c.id]++;
     const event=observeCornerPassage(states.get(c.id),c,race,row,()=>raceStandings(race),{defence:false,curb:true});
     if(event){
       clean[event.cornerId]=(clean[event.cornerId]??0)+1;
       if(event.curb){counts[c.id]++;if(event.lap>=7)laps[c.id]++;maximum=Math.max(maximum,counts[c.id]);}
     }
   }
 }
 assert.equal(getRaceResult(race).pointsTotal,39);assert.ok(race.cars.every(c=>c.session.lap===10&&c.finished));
 console.log(JSON.stringify({id,finish:8,carLaps:80,points:39,maximum,counts,late7to10:laps,clean,rawCurbSamples:total}));
}
