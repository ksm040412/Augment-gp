// 막으면 안 되는 시선: 공식 제동판, T-Cam·콕핏 → 앞 도로 150m(가운데·양 끝), 코너 방향 화살표.
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../ridge-models/sight.mjs';
import {SOURCE} from '../../js/render/3d/ag07-copper-works-land.js';
export const copperSightRays=(track,{position,index})=>[
  ...officialSightRays(track,'copper-works').map(r=>r.slice(0,6)),
  ...ridgeSightRays(track,{position,index:index.slice(SOURCE.arrows*3)},{buildings:0,triangles:SOURCE.triangles-SOURCE.arrows}),
];
