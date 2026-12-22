// 드라이빙 아카데미의 입구: 수업 번호를 확인하고 단계표 수업을 연다.
// 단계 내용은 academy-lesson-1~8.js, 단계 진행은 academy-stage.js, 교육용 경기 준비는 academy-rig.js 에 있다.
// 시즌·커리어·업적·프로필 저장과 연결하지 않는다.
import {createScriptDrive,createScriptSession} from './academy-stage.js';

export function createAcademyDrive(track,base,lesson){
  if(!Number.isInteger(lesson)||lesson<1||lesson>8||track.name!=='하버 링')throw new Error('지원하지 않는 교육 세션');
  return createScriptDrive(track,base,lesson);
}
export const createAcademySession=createScriptSession;
// 가속이 곧 통과 조건인 수업에서는 자동 가속을 쓰지 않는다. 설정 값은 바꾸지 않는다. 코너가 중심인 3·7강과 졸업 경기는 쓸 수 있다.
export const manualOnly=lesson=>[1,2,4,5,6].includes(lesson);
