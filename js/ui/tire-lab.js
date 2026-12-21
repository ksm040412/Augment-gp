import { AG07_COURSES } from './ag07-courses.js';
const select=document.getElementById('tire-course');
const initial=select.value;
select.replaceChildren(...AG07_COURSES.map(c=>new Option(c.ko,c.id)));
select.value=initial;
