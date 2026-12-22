// 아카데미 수업을 화면 없이 60Hz 로 운전하는 검사 도우미. 입력만 넣고 결과·위치·기록을 고치지 않는다.
import {readFileSync} from 'node:fs';
import {createAcademyDrive,createAcademySession} from '../../js/ui/academy-session.js';
import {buildTrack} from '../../js/sim/track.js';
import {enableSynergies} from '../../js/sim/synergy-runtime.js';
import {racePaces,raceStyles} from '../../js/ui/race-setup.js';
import {AI_BASIC,aiDecide} from '../../js/sim/ai.js';
export const track=buildTrack(JSON.parse(readFileSync(new URL('../../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
export const raceOptions={paces:racePaces({round:1,difficulty:'easy'}),styles:raceStyles(),
  selectAugments:true,selectOpponentAugments:true,catalog30:true,legendaryTrial:'candidate',
  legendaryOverrides:{l04:'c',l08:'17'},evolution:true,extendedEvolution:true,enableSynergy:enableSynergies};
export function stagedRig(n){
  const drive=createAcademyDrive(track,raceOptions,n),lesson=createAcademySession(n,drive);
  let now=0,frames=0;drive.frame(now,true,true);lesson.update();
  const r={drive,lesson,get frames(){return frames;},get phase(){return lesson.snapshot().phase;},
    step(input={}){
      drive.setInput(input);now+=1000/60;frames++;
      drive.frame(now,!lesson.stopped&&!lesson.holding,true);return lesson.update();
    },
    run(input,max,until=()=>false){for(let i=0;i<max&&!lesson.stopped&&!until();i++)r.step(typeof input==='function'?input(i):input);return lesson.snapshot();},
    // 라인을 따라 달리는 운전. k = 목표 속도 비율 (0.6 = 처음 하는 사람에 가까운 조심스러운 운전)
    line:(k=.8,offset=null)=>()=>aiDecide(track,drive.session.params,drive.view(),AI_BASIC,k,null,offset,Infinity,0),
    begin(){const ok=lesson.begin();lesson.update();return ok;},
    retry(){const ok=lesson.retry();lesson.update();return ok;},
    choose(id){const ok=lesson.choose(id);lesson.update();return ok;}};
  return r;
}
