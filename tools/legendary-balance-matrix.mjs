// Primary scenarios fixed before observing candidate deltas; followUp is explicitly post-hoc. Each row is a real 8×10-lap race.
import {runBench} from './legendary-race-bench.mjs';
const [group='existing',mode='official',slice='all']=process.argv.slice(2);
const H='harbor-ring',F='aero-field',S='lumen-city';
const rows={
 // Follow-up because L04 slowed and L08 overshot the relative-value goal on Harbor.
 followUp:[[F,'L04:3'],[S,'L04:3'],[F,'L08:1'],[S,'L08:1']],
 controls:[[H,'-'],[F,'-'],[S,'-']],
 existing:[[H,'L01:1'],[H,'L04:3'],[H,'L05:5'],[H,'L06:7'],[H,'L08:1'],[H,'L09:3']],
 timing:[[H,'L06:1'],[H,'L06:3'],[H,'L06:5']],
 combos:[[H,'L01:1,L13:3,C01:5'],[H,'L12:1,R02:3'],[H,'L04:1,R05:3'],[H,'L04:1,L06:3,R04:5'],[H,'L05:1,C04:3'],[H,'C12:1,L05:3,C16:5'],[H,'L01:1,L04:3,L06:5,L08:7']],
 new:[[H,'L12:1'],[H,'L13:1'],[F,'L12:1'],[F,'L13:1'],[S,'L12:1'],[S,'L13:1']],
 newTiming:[[H,'L12:3'],[H,'L12:5'],[H,'L12:7'],[H,'L13:3'],[H,'L13:5'],[H,'L13:7']],
 probes:[[H,'L12:1','yield'],[H,'L13:1','coast'],[H,'L13:1','wall']],
 controlProbes:[[H,'-','yield'],[H,'-','coast'],[H,'-','wall']],
 classicCombos:[[H,'L04:1,R05:3'],[H,'L04:1,L06:3,R04:5'],[H,'L05:1,C04:3'],[H,'C12:1,L05:3,C16:5'],[H,'L01:1,L04:3,L06:5,L08:7']],
};
if(!Object.hasOwn(rows,group))throw Error('Unknown group');
for(const [i,[course,spec,probe]] of rows[group].entries()){
 if(slice!=='all'&&!slice.split(',').includes(String(i)))continue;
 console.log(JSON.stringify(runBench(course,mode,spec,9,probe)));
}
