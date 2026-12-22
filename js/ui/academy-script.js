// 수업별 단계표 (사용자 확인 2026-12-22). 시간·거리·속도 수치는 모두 제안이며 근거는 docs/DRIVING-ACADEMY.md 에 있다.
// 단계는 실제 주행 결과만 보고 통과를 정한다. 조작을 대신하거나 차를 밀지 않는다.
// 단계 모양: { mode, name, goal, hint, control, brief, build(x) → 준비값, enter(x), step(x) → true(통과) | {fail:'이유'} , info(x), progress(x), marks }
import {LESSON_1} from './academy-lesson-1.js';
import {LESSON_2} from './academy-lesson-2.js';
import {LESSON_3} from './academy-lesson-3.js';
import {LESSON_4} from './academy-lesson-4.js';
import {LESSON_5} from './academy-lesson-5.js';
import {LESSON_6} from './academy-lesson-6.js';
import {LESSON_7} from './academy-lesson-7.js';
import {LESSON_8} from './academy-lesson-8.js';

export const SCRIPTS=Object.freeze({1:LESSON_1,2:LESSON_2,3:LESSON_3,4:LESSON_4,5:LESSON_5,6:LESSON_6,7:LESSON_7,8:LESSON_8});
