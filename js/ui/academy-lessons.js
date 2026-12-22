// UI syllabus; the simulation controller, not these labels, decides completion.
export const LESSONS = Object.freeze([
  ['기본 조작','CAR CONTROL','가속하고, 고깔 사이를 지나고, 정해진 구역에 멈춰 보세요. 마지막에는 한 번에 이어서 달립니다.'],
  ['스타트','LIGHTS OUT','다섯 개의 출발등이 꺼진 뒤 가속하세요. 세 번 출발하며 내 반응 시간을 잽니다.'],
  ['코너 공략','CORNER ENTRY','감속하고 안쪽을 지나 가속하세요. 헤어핀을 두 번 돌아 처음과 비교합니다.'],
  ['추월과 경기 매너','RACECRAFT','안전거리를 지키고, 두 곳에서 추월하고, 블루 플래그가 뜨면 길을 비켜 주세요.'],
  ['증강','AUGMENT PICK','한 장만 리롤하고 장착하세요. 장착 전후의 제동 거리를 직접 재서 비교합니다.'],
  ['진화와 시너지','EVOLUTION','마지막 엔진 카드를 직접 장착해 시너지를 켜고, 달려서 진화시켜 보세요.'],
  ['차량 파손과 수리','CLEAN DRIVING','멀쩡한 차와 부서진 차를 비교하고, 응급 수리와 자동 수리를 해 보세요.'],
  ['졸업 경기','FINAL TEST','하버 링 1랩. 정상 출발하고 코너를 안전하게 통과하세요. 증강을 사용해 완주하면 됩니다.']
]);
export const lessonHref = n => {
  if (!Number.isInteger(n) || n < 1 || n > LESSONS.length) throw RangeError('lesson');
  return './?view=3d&race=1&academy='+n;
};
export const lessonTag = n => n===8?'FINAL TEST':'LESSON '+String(n).padStart(2,'0');
export function element(tag,cls,text) { const node=document.createElement(tag); if(cls)node.className=cls; if(text!=null)node.textContent=text; return node; }
export function link(text,href,cls) { const a=element('a',cls,text); a.href=href; return a; }
