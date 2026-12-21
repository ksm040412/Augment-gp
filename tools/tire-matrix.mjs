// Output one complete attested race per line. Reusable baselines are never
// counted as additional observations. Running --shard 0/2 & 1/2 is optional.
import {matchedTireRace} from './tire-race-bench.mjs';
import {CHAMPIONSHIP_SCHEDULE} from '../js/sim/championship.js';
const reps=['harbor-ring','aero-field','lumen-city'];
const others=CHAMPIONSHIP_SCHEDULE.filter(id=>!reps.includes(id));
const args=process.argv.slice(2),phase=args[0]??'screen';
const modes=['off','soft','medium','hard'];
const phases={
 baseline:[reps,['off'],['none'],['balanced']],
 screen:[reps,modes.slice(1),['none'],['balanced']],
 alternate:[reps,['medium','hard'],['none'],['draft']],
 natural:[reps,modes,['natural'],['balanced']],
 naturalOn:[reps,modes.slice(1),['natural'],['balanced']],
 breadth:[others,['medium','hard'],['none'],['balanced']],
 remaining:[others,modes,['none','natural'],['balanced']],
};
if(!Object.hasOwn(phases,phase))throw Error('Use: '+Object.keys(phases).join('|'));
const [courses,compounds,augmentations,profiles]=phases[phase];
const shard=args[1]??'0/1';
if(!/^\d+\/[1-9]\d*$/.test(shard))throw Error('Invalid shard');
const [idx,count]=shard.split('/').map(Number);if(idx>=count)throw Error('Invalid shard');
let j=0;
for(const augmentation of augmentations)for(const course of courses)for(const profile of profiles)for(const compound of compounds){
 if(j++%count!==idx)continue;
 const row=await matchedTireRace({course,compound,augmentation,profile});
 console.log(JSON.stringify(row));
}
