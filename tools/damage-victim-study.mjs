// Independent instrumentation of the #111 matched Harbor Ring pair; observed states, not an in-game rule.
import { SCENES, runScene } from './damage-compare.mjs';
import { forwardSpeed } from '../js/sim/car.js';
import { damageTrialOptions } from '../js/sim/damage.js';
const round=v=>Number.isFinite(v)?+v.toFixed(3):null;
const state=c=>({v:round(forwardSpeed(c.session.car)),s:round(c.session.s),lat:round(c.session.lateral),surface:c.session.surface,spin:c.spin.active,spins:c.spin.count,recoveries:c.session.recoveries});
export function probe(name,style,damage,config={}, scene=SCENES[name]) {
 let first=null, prev=null, after=null, peak=null, grass=0, spin=0, trackReturn=null, inGrass=false, braking=0, stopped=0, intervals=[], grassStart=null, peakLateral=0, hits=[], walls=[], lap=0, lapClock=[], speedTrace={}, lowSpeed=null; const reports=[];
 const out=runScene(scene,{style,damage,config,sample({lead, rear, ticks, hit, race,tLead}) {
  const s=lead.session; const v=forwardSpeed(s.car);
  if(hit){ hits.push({tick:ticks,impulse:round(hit.impulse)}); if(!first){first=ticks;after=state(lead);peak={before:prev,after};} }
  if(s.wallHit)walls.push({tick:ticks,vn:round(s.wallHit.vn)});
  if(first && ticks-first <600){const age=ticks-first;if([0,15,30,60,120,180,240,300,420,599].includes(age))speedTrace[age]={v:round(v),lat:round(s.lateral),spin:!!lead.spin.active,surface:s.surface};}
  if(tLead.length===0){peakLateral=Math.max(peakLateral,Math.abs(s.lateral)); if(s.surface==='grass')grass++; if(lead.spin.active)spin++; if(s.held.brake>0.5)braking++; if(Math.abs(v)<1)stopped++; if(first!==null && (lowSpeed===null || lowSpeed>v))lowSpeed=v;
   if(!inGrass && s.surface==='grass'){grassStart=ticks;inGrass=true;}
   if(inGrass && s.surface==='asphalt'){inGrass=false;trackReturn=ticks;intervals.push([grassStart,ticks]);}
  }
  if(s.lap>lap){lap=s.lap;lapClock.push(s.lapStart);}
  prev=state(lead);
  if(tLead.length===0 && ticks%30===0)reports.push([ticks,round(v),round(s.s),s.surface,lead.spin.active]);
 }});
 return {scene:name,style,damage,config,finished:out.finished,attacker:[out.corner,...out.laps,out.total,out.penalty],victim:[out.leadCorner,out.leadTotal],stage:out.damage?.leadPerf,parts:out.damage?.lead,first,impact:peak,lowSpeed:round(lowSpeed),grassSeconds:round(grass/60),spinSeconds:round(spin/60),brakeSeconds:round(braking/60),stoppedSeconds:round(stopped/60),recoveryCount:prev?.recoveries,spinCount:prev?.spins,peakLateral:round(peakLateral),trackReturnTicks:intervals,speedTrace,hits,walls,lapClock:lapClock.map(round),reports};
}
// --holdout: preselected offsets/speeds not used to select the pair protection.
// --sweep: same controlled scene, protection alone varied, no change to physics step or race clock.
if(process.argv[1]?.endsWith('damage-victim-study.mjs')) {
 const holdout=process.argv.includes('--holdout'), sweep=process.argv.includes('--sweep');
 const fixtures=holdout?[[867,21,51],[889,21,50],[899,17,49],[2030,19,48],[2053,26,53]].map(([s,gap,u])=>{
   const n=s>2000?'return-bend':'hairpin-entry';return [n+'@'+s,{...SCENES[n],s,gap,u}];
 }):Object.entries(SCENES);
 for(const [name,scene] of fixtures){
  const configs=sweep?[['share0',{rearVictim:0}],['share10',{rearVictim:.1}],...([.7,.5,.35,.2,0].map(v=>['angular'+v,{rearVictim:.1,victimYawScale:v}]))]:
     ['control','guard','soft','candidate'].map(k=>[k,damageTrialOptions(k)]);
  for(const [profile,style,damage,cfg] of [['clean','clean',true,{}],['off','exploit',false,{}],...configs.map(([p,c])=>[p,'exploit',true,c])]) {
    const x=probe(name,style,damage,cfg,scene); delete x.reports;
    const wallHits=x.walls; x.wallPeak=wallHits.length?wallHits.reduce((a,b)=>a.vn>b.vn?a:b):null; delete x.walls;
    console.log(JSON.stringify({profile,...x}));
  }
 }
}
