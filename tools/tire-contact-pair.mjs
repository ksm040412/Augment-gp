// No injection: reuse the repository's paired rear-contact scenario and driver.
import assert from 'node:assert/strict';
import {runScene,SCENES} from './damage-compare.mjs';
import {enableTires,tireView} from '../js/sim/tires.js';
import {damageTrialOptions} from '../js/sim/damage.js';
import {enableDamageRecovery} from '../js/sim/damage-recovery.js';
for(const style of ['clean','exploit']){
  let exit=null,last=null;
  const result=runScene({...SCENES['hairpin-steady'],gap:28},{
    style,damage:true,config:damageTrialOptions('guard'),
    configure(r){
      enableTires(r,{compound:'soft'});
      enableDamageRecovery(r,{mode:'both',trackLength:r.track.length,balance:{autoAmount:5}});
    },
    sample({race,tRear}){
      last=tireView(race,'car-0');
      if(!exit&&tRear.length)exit=last;
    }
  });
  assert.ok(result.finished && exit && last);
  console.log(JSON.stringify({style,cornerS:result.corner,cornerPlusTwoLapsS:result.total,
    contact:result.contact,penalty:result.penalty,frontWing:result.damage.rear.frontWing,
    exitWear:exit.wear,exitMetres:exit.distanceM,exitLoadMetres:exit.loadDistanceM,
    finalSampleWear:last.wear}));
}
