// Generate the test route from measured PC full mirror frames. Use after any
// scenery/car changes. Never derives a phone budget from the PC run.
import {readFileSync,writeFileSync} from 'node:fs';
import {AG07_COURSES} from '../js/ui/ag07-courses.js';
const source=process.argv[2]||'docs/evidence/gpu-test/scan.json';
const basis=process.argv[3]||'unrecorded';
const rows=JSON.parse(readFileSync(source,'utf8'));
for(const c of AG07_COURSES)for(const view of ['tcam','cockpit']){
  const set=new Set(rows.filter(r=>r.course===c.id&&r.view===view&&r.triangles>0&&r.calls>0).map(r=>r.fraction));
  if(set.size<3)throw Error('서킷 표본 부족: '+c.id+'/'+view);
}
const max=rows.filter(r=>r.view==='tcam').sort((a,b)=>b.triangles-a.triangles||b.calls-a.calls)[0];
const course=AG07_COURSES.find(x=>x.id===max.course);
const plan={course:course.id,name:course.ko,tick:max.tick,s:max.s,drawTris:1000000,basis};
writeFileSync('js/gpu-test/plan.js','// Generated from measured PC full rear-refresh frames; never a device budget.\nexport const PLAN='+JSON.stringify(plan)+';\n');
console.log(plan);
