import { AG07_COURSES } from './ag07-courses.js';

const field=document.getElementById('circuit');
field.replaceChildren(...AG07_COURSES.map(course=>new Option(course.ko,course.id)));
