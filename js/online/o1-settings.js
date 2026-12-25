// 온라인 8대 경기의 방 설정 (서킷·경기 길이). 순수 — 서버와 화면이 같은 표로 검사하고 같은 글을 보여 준다.
// 서킷 목록은 ag07-courses.js, 랩 수·증강 장수·선택 랩은 race-format.js 그대로다. 온라인용 값은 기본 선택과 시간 여유뿐이다.
import {AG07_COURSES,ag07CourseFor} from '../ui/ag07-courses.js';
import {RACE_FORMATS,estimatedMinutes,formatSummary,raceFormat} from '../sim/race-format.js';

// 기본 7랩은 사용자 결정(2026-12-24), 하버 링은 2026-12-25 지시
export const DEFAULT_SETTINGS=Object.freeze({trackId:'harbor-ring',laps:7});
export const ONLINE_COURSES=AG07_COURSES,ONLINE_FORMATS=RACE_FORMATS;
export const courseName=id=>ag07CourseFor(id)?.ko??'';
// 틀린 값의 이유. 맞으면 null. 정해진 이름의 글자와 정해진 길이의 정수만 받는다.
export const settingsFault=({trackId,laps}={})=>!ag07CourseFor(trackId)?'invalid-course':!raceFormat(laps)?'invalid-laps':null;

// 이 경기를 시작하려면 방에 남아 있어야 하는 시간(ms, 제안).
// AI 평균 주행 시간의 1.25배(사람은 더 느릴 수 있다) + 선택 시간을 다 쓴 경우 + 재개 대기 + 출발 신호·결과 1분
const SLOW=1.25,EXTRA_MS=60_000;
export function neededMs({trackId,laps},{pickMs=20_000,resumeMs=3_000}={}){
  const {cards}=raceFormat(laps);
  return estimatedMinutes(laps,trackId)*60_000*SLOW+cards*pickMs+(cards-1)*resumeMs+EXTRA_MS;
}
const shortest=Math.min(...RACE_FORMATS.map(f=>f.laps));
export const leastMs=options=>Math.min(...AG07_COURSES.map(c=>neededMs({trackId:c.id,laps:shortest},options)));
export const settingsText=({trackId,laps})=>courseName(trackId)+' · '+formatSummary(laps,trackId);
