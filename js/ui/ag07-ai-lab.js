import { AG07_COURSES } from './ag07-courses.js';

const field=document.getElementById('circuit');
const initialCircuit=field.value;
field.replaceChildren(...AG07_COURSES.map(course=>new Option(course.ko,course.id)));
if(initialCircuit)field.value=initialCircuit;

// Set the actual GET field for the four named comparison arms immediately
// before native serialization. Previous policies keep their separate switch.
const drafting=document.getElementById('drafting');
if(drafting)drafting.form.addEventListener('submit',event=>{
  const fixed=event.submitter?.dataset.slipstream;
  if(fixed==='0'||fixed==='1')drafting.value=fixed;
});

// These reproduce the paired-race benchmark inputs; the player still drives
// and chooses cards normally. Presets update fields but never start a race.
const presets={
  glass:['glass-gate','normal',30871],
  harbor:['harbor-ring','normal',43921],
  meridian:['meridian-gp','normal',59371],
  salt:['salt-run','hard',81729],
  aero:['aero-field','hard',90613],
  lumen:['lumen-city','hard',288713009],
  copper:['copper-works','normal',68143],
};
const preset=document.getElementById('comparison-preset');
if(preset){
  const difficulty=document.getElementById('difficulty'), seasonSeed=document.getElementById('season-seed');
  const launchSeed=document.getElementById('launch-seed'), round=document.getElementById('round');
  preset.addEventListener('change',()=>{
    if(!Object.hasOwn(presets,preset.value))return;
    const [track,diff,seed]=presets[preset.value];
    field.value=track; difficulty.value=diff; seasonSeed.value=String(seed);
    launchSeed.value='59'; round.value='3';
  });
  for(const input of [field,difficulty,seasonSeed,launchSeed,round]){
    input.addEventListener('input',()=>{preset.value='';});
  }
}
