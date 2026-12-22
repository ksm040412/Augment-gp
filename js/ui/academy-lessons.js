// UI syllabus; the simulation controller, not these labels, decides completion.
export const LESSONS = Object.freeze([
  ['기본 조작','CAR CONTROL','가속·좌우 조향으로 구간을 통과하고 브레이크로 멈추세요.'],
  ['스타트','LIGHTS OUT','다섯 개의 출발등이 꺼진 뒤 가속하세요. 먼저 누르면 출발이 1초 늦어집니다.'],
  ['코너 공략','CORNER ENTRY','직선에서 감속하고 코너 안쪽을 지난 뒤 출구에서 가속하세요.'],
  ['추월과 경기 매너','RACECRAFT','느린 차를 안전하게 추월하고 블루 플래그가 뜨면 뒤차에 공간을 주세요.'],
  ['증강','AUGMENT PICK','실버(일반)·골드(희귀)·전설 등급과 후보 3장을 살펴보세요. 한 장을 리롤하고 장착해 효과를 경험하세요.'],
  ['진화와 시너지','EVOLUTION','준비된 공식 조합으로 진화 조건을 채우고 시너지 발동을 확인하세요.'],
  ['차량 파손과 수리','CLEAN DRIVING','파손 표시를 확인하고 접촉·이탈 없이 달려 자동 수리를 완료하세요.'],
  ['졸업 경기','FINAL TEST','하버 링 1랩. 정상 출발하고 코너를 안전하게 통과하세요. 증강을 사용해 완주하면 됩니다.']
]);
export const lessonHref = n => {
  if (!Number.isInteger(n) || n < 1 || n > LESSONS.length) throw RangeError('lesson');
  return './?view=3d&race=1&academy='+n;
};
export const lessonTag = n => n===8?'FINAL TEST':'LESSON '+String(n).padStart(2,'0');
export function element(tag,cls,text) { const node=document.createElement(tag); if(cls)node.className=cls; if(text!=null)node.textContent=text; return node; }
export function link(text,href,cls) { const a=element('a',cls,text); a.href=href; return a; }
