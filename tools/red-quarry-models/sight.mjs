// 막으면 안 되는 시선: 공식 제동판, T-Cam·콕핏 → 앞 도로 150m(가운데·양 끝, 코너 정점과 앞차가 있는 자리).
// 레드 쿼리의 옛 배경 파일에는 방향 화살표가 없어서 화살표 시선은 없다.
import {officialSightRays} from '../course-scenery/sightlines.mjs';
import {ridgeSightRays} from '../ridge-models/sight.mjs';
export const quarrySightRays=track=>[...officialSightRays(track,'red-quarry').map(r=>r.slice(0,6)),...ridgeSightRays(track,{position:[],index:[]},{buildings:0,triangles:0})];
