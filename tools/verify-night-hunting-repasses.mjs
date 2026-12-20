// Test-only balance observation: unchanged selection, authority, AI and car physics.
// node tools/verify-night-hunting-repasses.mjs
import assert from 'node:assert/strict';
import {DEMOS,raceExample} from './verify-night-synergy-races.mjs';
import {PLAYER_ID} from '../js/sim/race.js';

function auditPassLog(rows,cut){
  const prev=new Map(), phase=()=>({passes:0,quick5:0,repeatedPair:0,playerPasses:0,playerPassed:0,playerQuick5:0});
  const all=phase(),after=phase(),lastLap=phase(),quickEvents=[];
  for(const e of rows){
    const key=[e.passerId,e.passedId].sort().join(':'),p=prev.get(key),player=key.split(':').includes(PLAYER_ID);
    const quick=!!p&&p.passerId!==e.passerId&&e.tick-p.tick<=300;
    const postRecipe=e.passTick>cut;
    for(const bin of [all,...(postRecipe?[after]:[]),...(e.lap===10?[lastLap]:[])]){
      bin.passes++;
      if(p)bin.repeatedPair++;
      if(quick){bin.quick5++;if(player)bin.playerQuick5++;}
      if(e.passerId===PLAYER_ID)bin.playerPasses++;
      if(e.passedId===PLAYER_ID)bin.playerPassed++;
    }
    if(quick)quickEvents.push({key,passedBy:e.passerId,tick:e.tick,gapTicks:e.tick-p.tick,postRecipe});
    prev.set(key,e);
  }
  return {all,after,lastLap,quickEvents};
}
for(const difficulty of ['normal','hard','easy']){
  const onOff=[];
  for(const on of [false,true]){
    let audit;
    const report=await raceExample('hunting-season',{...DEMOS['hunting-season'],difficulty,observeFinished({race,result,choices}){
      const {tick:cut}=choices[2], log=race.overtakes.log;
      audit={completionLapTick:cut,official:auditPassLog(log,cut),
        beforeRecipe:log.filter(e=>e.tick<=cut).map(e=>[e.passerId,e.passedId,e.tick]),
        eligiblePlayerPasses:log.filter(e=>e.passerId===PLAYER_ID&&e.passTick>cut),
        classified:result.entries.map(e=>({id:e.carId,rank:e.rank,seconds:+e.elapsedTime.toFixed(3)})),
        contactStarts:race.contact.log.filter(e=>e.type==='start').map(e=>({ids:[e.a,e.b],tick:e.tick,impulse:e.impulse})),
      };
    }},on);
    assert.ok(audit);
    onOff.push({...report,...audit});
  }
  const [off,on]=onOff;
  const choices=x=>x.choices.map(c=>[c.offer,c.pick]);
  assert.deepEqual(choices(off),choices(on));
  console.log(JSON.stringify({difficulty,off,on,
    beforeRecipeIdentical:off.completionLapTick===on.completionLapTick&&JSON.stringify(off.beforeRecipe)===JSON.stringify(on.beforeRecipe),
    aiDeckChanges:Object.keys(off.aiDecks).filter(id=>JSON.stringify(off.aiDecks[id])!==JSON.stringify(on.aiDecks[id]))}));
}
