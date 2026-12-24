// 막으면 안 되는 시선: 공식 제동판, T-Cam·콕핏 → 앞 도로 150m(가운데·양 끝). 에어로 필드에는 방향 화살표가 없다.
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../ridge-models/sight.mjs';
export const aeroSightRays=track=>[
  ...officialSightRays(track,'aero-field').map(r=>r.slice(0,6)),
  ...ridgeSightRays(track,{position:[],index:[]},{buildings:0,triangles:0}),
];
