/* Classic script. Exact copy is inlined immediately after index.html's body
   starts, so the cover does not depend on a module, CSS, network or Three.js.
   Menu pages load it deferred, before their existing launch handlers. */
(() => {
  'use strict';
  // BEGIN GENERATED BRIEF
  const COURSES={"harbor-ring":{"id":"harbor-ring","ko":"하버 링","en":"Harbor Ring","hint":"직선 끝 거리판을 보며 헤어핀 제동 시점을 익혀 보세요.","length":2302.4,"d":"M22.3,25.2L29.6,25.1L36.9,25.2L44.2,25.2L51.5,25.2L58.8,25.2L66.1,25.2L73.4,25.2L80.7,25.2L88.0,25.2L95.3,25.2L102.6,25.2L109.9,25.2L117.2,25.2L124.5,25.2L131.8,25.2L139.1,25.2L146.4,25.2L153.7,25.2L161.0,25.2L168.3,25.1L175.6,25.6L181.1,29.9L181.2,36.9L175.8,41.4L168.6,41.9L161.3,42.0L154.0,42.3L146.7,43.3L139.7,45.1L133.3,48.5L127.0,52.3L121.0,56.5L115.2,60.8L109.1,65.0L102.8,68.5L95.9,71.0L88.8,72.5L81.5,72.9L74.2,72.9L66.9,72.2L59.7,71.0L52.7,69.1L45.8,66.6L39.2,63.7L32.8,60.1L26.7,56.1L21.0,51.5L15.9,46.4L11.8,40.3L10.0,33.3L13.1,27.0L20.0,25.2Z","start":["22.3","25.2"]},"aero-field":{"id":"aero-field","ko":"에어로 필드","en":"Aero Field","hint":"넓은 고속 곡선에서 브레이크보다 미리 방향을 잡아 속도를 이어가세요.","length":2698.94,"d":"M63.3,12.6L70.0,12.6L76.7,12.6L83.4,12.6L90.2,12.6L96.9,12.6L103.6,12.6L110.3,12.6L117.0,12.6L123.7,12.7L130.4,13.1L137.1,14.2L143.6,15.7L150.0,17.8L156.2,20.4L162.2,23.5L167.8,27.1L173.0,31.3L177.3,36.5L180.5,42.4L182.0,48.9L180.6,55.4L175.6,59.8L169.6,62.8L163.2,64.8L156.6,65.8L149.9,65.8L143.2,65.2L136.4,65.2L129.8,66.0L123.3,67.8L117.2,70.5L111.3,73.8L105.6,77.3L99.8,80.6L93.6,83.3L87.0,84.4L80.3,84.5L73.6,84.9L66.8,85.2L60.1,85.4L53.4,85.1L46.8,84.1L40.5,81.9L34.6,78.5L29.3,74.5L24.4,69.8L20.1,64.7L16.5,59.0L13.8,52.9L11.7,46.5L10.2,40.0L10.4,33.3L12.7,27.0L16.5,21.5L21.6,17.2L27.7,14.4L34.3,13.0L41.0,12.6L47.7,12.6L54.4,12.6L61.1,12.6Z","start":["63.3","12.6"]},"ridge-park":{"id":"ridge-park","ko":"리지 파크","en":"Ridge Park","hint":"연속 S자에서는 다음 코너를 위해 첫 코너 출구에 여유를 두세요.","length":2742.266,"d":"M52.2,8.2L59.2,8.2L66.2,8.2L73.2,8.2L80.2,8.2L87.2,8.2L94.0,9.3L99.9,13.0L104.4,18.3L110.1,22.3L117.0,22.6L123.2,19.5L129.7,17.1L136.6,17.9L142.3,21.9L147.4,26.7L153.2,30.5L159.9,32.3L166.9,32.9L173.3,35.5L177.8,40.8L178.8,47.6L176.6,54.2L171.8,59.2L165.5,62.2L158.6,63.1L151.7,62.5L144.9,60.6L138.5,57.9L132.2,54.8L125.9,51.8L119.4,49.3L112.5,48.2L105.7,49.3L99.8,53.0L96.1,58.9L94.2,65.6L92.4,72.4L89.6,78.8L85.3,84.2L79.6,88.2L72.8,89.9L65.9,89.4L59.3,87.1L54.0,82.6L51.2,76.3L48.8,69.7L44.6,64.2L38.5,61.0L31.5,60.0L24.8,58.4L19.1,54.5L16.4,48.2L16.7,41.2L15.5,34.3L13.4,27.7L13.7,20.8L16.9,14.6L22.4,10.4L29.0,8.2L36.0,8.2L43.0,8.2L50.0,8.2Z","start":["52.2","8.2"]},"copper-works":{"id":"copper-works","ko":"코퍼 웍스","en":"Copper Works","hint":"짧은 직선에선 늦게 제동하는 것보다 차를 일찍 펴고 가속하는 게 중요해요.","length":2828.844,"d":"M70.4,15.7L77.2,15.7L84.0,15.7L90.9,15.7L97.7,15.7L104.6,15.7L111.4,15.7L118.3,15.7L125.1,15.7L131.9,15.7L138.8,15.7L145.6,16.0L150.6,20.4L151.5,27.1L151.5,33.9L153.1,40.4L158.7,44.0L165.6,44.1L172.4,44.1L178.8,46.2L181.9,52.1L182.0,58.9L182.0,65.8L182.0,72.6L179.8,79.0L174.0,82.2L167.2,82.3L160.3,82.3L153.5,82.3L146.6,82.3L139.8,82.3L132.9,82.4L126.4,80.9L122.6,75.3L122.4,68.5L122.4,61.7L118.8,56.1L112.2,55.0L105.3,55.0L98.5,55.0L91.6,55.0L84.8,55.0L78.0,55.0L71.1,55.0L64.3,54.7L58.6,51.1L56.5,44.7L54.7,38.3L49.2,34.4L42.4,34.0L35.5,34.0L28.7,34.0L21.8,34.0L15.1,33.5L10.4,28.8L10.1,22.0L13.9,16.6L20.6,15.7L27.4,15.7L34.3,15.7L41.1,15.7L48.0,15.7L54.8,15.7L61.7,15.7L68.5,15.7Z","start":["70.4","15.7"]},"salt-run":{"id":"salt-run","ko":"솔트 런","en":"Salt Run","hint":"앞 코너 탈출 속도가 다음 직선 내내 이어져요. 출구를 넓게 쓰세요.","length":2956.044,"d":"M92.4,34.2L97.9,34.2L103.4,34.2L108.9,34.2L114.5,34.2L120.0,34.2L125.5,34.2L131.0,34.2L136.5,34.2L142.0,34.2L147.5,34.2L153.1,34.2L158.6,34.2L164.1,34.6L169.4,35.9L174.4,38.3L178.5,42.0L181.3,46.6L181.8,52.1L179.0,56.7L174.6,60.0L169.6,62.3L164.2,63.6L158.7,63.8L153.2,63.8L147.7,63.8L142.2,63.8L136.6,63.8L131.1,63.8L125.6,63.8L120.1,63.8L114.6,63.8L109.1,63.8L103.6,63.8L98.0,63.8L92.5,63.8L87.0,63.8L81.5,63.8L76.0,63.8L70.5,63.8L65.0,63.8L59.4,63.8L53.9,63.8L48.4,63.8L42.9,63.8L37.4,63.8L31.9,63.8L26.4,63.8L20.9,63.3L15.6,61.8L11.5,58.2L10.0,53.0L12.7,48.3L17.7,46.2L22.9,44.3L26.9,40.5L31.3,37.2L36.3,35.0L41.8,34.2L47.3,34.2L52.8,34.2L58.3,34.2L63.8,34.2L69.3,34.2L74.9,34.2L80.4,34.2L85.9,34.2L91.4,34.2Z","start":["92.4","34.2"]},"crescent-bay":{"id":"crescent-bay","ko":"크레센트 베이","en":"Crescent Bay","hint":"긴 곡선은 갈수록 조여요. 초반에 안쪽으로 붙기보다 나중에 안쪽을 찍으세요.","length":2371.983,"d":"M65.7,8.0L73.3,8.0L80.9,8.0L88.5,8.0L96.1,8.0L103.7,8.0L111.3,8.2L118.9,8.8L126.4,10.0L133.6,12.2L140.6,15.2L147.2,19.0L153.4,23.3L159.2,28.3L164.4,33.8L168.8,40.0L172.3,46.7L174.7,53.9L175.8,61.4L175.6,69.0L173.6,76.3L169.4,82.6L163.3,87.0L156.1,89.4L148.6,90.0L141.0,89.0L133.7,87.0L126.6,84.4L119.5,81.6L112.5,78.8L105.3,76.2L97.9,74.6L90.3,74.3L82.8,74.9L75.3,76.2L67.8,77.4L60.2,78.1L52.6,77.9L45.1,76.9L37.8,74.8L31.0,71.5L25.3,66.6L21.1,60.3L18.3,53.2L16.6,45.8L16.1,38.2L16.9,30.7L19.5,23.6L23.9,17.4L29.3,12.1L36.1,8.8L43.6,8.0L51.2,8.0L58.8,8.0Z","start":["65.7","8.0"]},"red-quarry":{"id":"red-quarry","ko":"레드 쿼리","en":"Red Quarry","hint":"첫 헤어핀을 빠져나올 때부터 반대편 두 번째 헤어핀을 준비하세요.","length":2753.602,"d":"M80.8,8.0L87.9,8.0L94.9,8.0L101.9,8.0L109.0,8.0L116.0,8.2L122.8,9.9L128.2,14.3L130.6,20.7L128.1,27.1L121.9,30.3L114.9,30.9L107.9,30.8L100.9,30.9L94.0,32.1L88.7,36.5L87.5,43.2L90.7,49.4L97.0,52.2L104.0,52.6L111.1,52.5L118.1,52.2L125.1,52.0L132.1,52.4L139.1,53.4L145.9,55.1L152.4,57.8L158.1,61.8L161.9,67.6L162.4,74.6L159.5,80.9L154.1,85.3L147.6,87.8L140.7,89.0L133.7,89.6L126.6,89.9L119.6,90.0L112.6,89.8L105.6,89.1L98.7,88.0L91.8,86.5L85.0,84.9L78.2,83.1L71.4,81.3L64.5,79.6L57.6,78.3L50.8,76.6L44.3,74.0L38.5,70.0L34.0,64.7L31.0,58.3L29.7,51.4L29.4,44.4L30.0,37.4L31.5,30.6L34.1,24.1L37.8,18.1L42.7,13.1L48.8,9.6L55.6,8.1L62.6,8.0L69.7,8.0L76.7,8.0Z","start":["80.8","8.0"]},"lumen-city":{"id":"lumen-city","ko":"루멘 시티","en":"Lumen City","hint":"긴 직선 뒤 좁아지는 코너에 대비해 일찍 감속하세요.","length":3058.419,"d":"M82.6,16.1L88.9,16.1L95.2,16.1L101.5,16.1L107.7,16.1L114.0,16.1L120.3,16.1L126.5,16.1L132.8,16.1L139.1,16.1L145.4,16.1L151.6,16.1L157.9,16.1L164.2,16.1L170.4,16.7L173.8,21.6L174.2,27.8L177.8,32.8L181.7,37.6L180.6,43.5L175.1,46.0L168.8,45.9L162.5,45.9L156.3,45.9L150.0,45.9L143.7,45.9L137.4,45.9L131.2,45.9L124.9,45.9L119.0,47.7L116.6,53.3L115.9,59.5L115.1,65.7L114.3,71.9L112.3,77.7L107.0,81.0L100.9,80.2L95.4,77.2L89.9,74.3L83.9,72.6L78.0,74.5L72.7,77.9L67.3,81.1L61.2,81.9L54.9,81.9L48.6,81.9L42.3,81.9L36.1,81.9L29.8,81.9L23.5,81.9L17.3,81.9L11.6,79.7L10.2,73.9L14.3,69.4L19.8,66.5L25.4,63.6L28.9,58.6L29.2,52.4L29.3,46.1L31.8,40.6L36.7,36.6L41.2,32.3L42.5,26.3L43.4,20.1L48.2,16.4L54.4,16.1L60.7,16.1L67.0,16.1L73.2,16.1L79.5,16.1Z","start":["82.6","16.1"]},"glass-gate":{"id":"glass-gate","ko":"글라스 게이트","en":"Glass Gate","hint":"첫 시케인의 리듬을 두 번째에 그대로 쓰지 마세요. 코너 사이 간격이 달라요.","length":3582.325,"d":"M51.7,8.1L58.2,8.1L64.7,8.1L71.2,8.1L77.7,8.1L84.2,8.0L90.5,9.4L95.3,13.8L98.9,19.2L102.8,24.4L108.3,27.7L114.8,28.2L121.3,28.1L127.8,27.6L134.1,26.2L139.7,22.9L144.0,18.0L148.1,13.0L153.6,9.6L160.0,9.7L165.2,13.3L168.0,19.2L169.0,25.6L167.9,32.0L164.7,37.6L159.6,41.6L153.7,44.4L148.8,48.6L147.8,54.8L151.5,59.9L157.5,62.5L163.8,64.1L169.6,66.9L173.0,72.3L172.9,78.8L169.6,84.2L163.8,86.9L157.3,87.3L150.8,87.2L144.2,87.2L137.8,87.0L132.7,83.1L128.9,77.9L122.7,76.2L116.2,76.1L109.8,77.3L104.4,80.8L100.0,85.6L94.6,89.2L88.3,89.7L82.7,86.5L79.8,80.8L78.7,74.4L75.8,68.6L70.6,64.8L64.2,64.7L58.1,67.0L52.7,70.7L47.2,74.1L41.0,75.9L34.5,75.8L28.4,73.7L23.4,69.6L19.9,64.1L18.6,57.7L19.1,51.3L21.7,45.4L27.0,41.6L33.3,40.0L39.7,39.0L45.5,36.2L47.4,30.4L42.8,26.2L36.4,24.9L29.9,24.2L23.8,22.1L20.9,16.6L23.6,10.9L29.5,8.3L36.0,8.1L42.5,8.1L49.0,8.1Z","start":["51.7","8.1"]},"meridian-gp":{"id":"meridian-gp","ko":"메리디언 GP","en":"Meridian GP","hint":"고속 곡선, 정밀 제동, 연속 전환을 지나 마지막 추월 직선의 탈출 속도를 살리세요.","length":3247.579,"d":"M56.5,8.0L62.6,8.0L68.6,8.0L74.6,8.0L80.6,8.0L86.6,8.0L92.7,8.0L98.7,8.0L104.7,8.0L110.7,8.0L116.8,8.0L122.8,8.0L128.8,8.0L134.8,8.0L140.8,8.0L146.9,8.0L152.8,8.7L157.8,12.0L163.2,14.3L169.3,14.3L174.9,15.8L176.9,21.3L176.8,27.3L176.8,33.3L176.8,39.3L175.5,45.1L172.0,50.0L169.2,55.3L168.4,61.3L168.4,67.3L168.4,73.3L168.4,79.3L167.7,85.2L163.5,89.3L157.5,90.0L151.5,90.0L145.5,90.0L139.7,88.7L137.3,83.4L137.3,77.4L135.3,72.0L129.5,70.5L123.6,69.7L119.1,66.0L118.5,60.1L118.3,54.1L115.7,48.8L110.4,46.0L104.4,45.8L98.4,45.8L92.4,45.8L86.3,45.8L80.4,45.0L76.4,40.7L75.7,34.8L73.0,29.6L67.5,27.6L61.5,27.6L55.5,27.6L49.4,27.6L43.4,27.6L37.4,27.6L31.4,27.6L25.4,27.6L19.4,26.9L15.5,22.5L15.1,16.5L16.4,10.8L21.5,8.0L27.5,8.0L33.6,8.0L39.6,8.0L45.6,8.0L51.6,8.0Z","start":["56.5","8.0"]}};
  // END GENERATED BRIEF
  const STAGES=['경기 페이지 준비','코스 및 엔진 확인','그래픽 자산 및 스타일 확인','경기 화면 구성','첫 주행 화면 준비'];
  const BACK_GUARD_MS=700; // 제안
  const markup=`
    <header class="rl-top"><div class="rl-brand"><svg viewBox="0 0 68 46" aria-hidden="true"><path fill="#edf7f8" d="M2 43 25 3l22 40H36L25 23 13 43Z"/><path fill="#eefbfa" d="M36 19h27L48 43h-9l10-16H39Z"/><path fill="#00ccca" d="M36 3h31l-5 8H42l-5 8-5-8Z"/><path fill="#00aeb6" d="M24 35h7l4 8H19Z"/><path fill="#6de9e8" opacity=".6" d="M38 3h29l-1.2 2H37Z"/></svg> AUGMENT GP</div><div class="rl-tag">AG07 / RACE LOADING</div></header>
    <div class="rl-main">
      <div class="rl-info"><div class="rl-kicker">RACE BRIEFING</div><h1>경기 준비 중</h1><div class="rl-en">PREPARING RACE</div><div class="rl-meta"><span data-rl-mode></span><span data-rl-length hidden></span><span data-rl-diff hidden></span></div></div>
      <div class="rl-visual"><img alt="" hidden decoding="async"><div class="rl-map" hidden><svg viewBox="0 0 192 98" role="img" aria-label="서킷 지도"><path class="base"/><path class="line"/><circle r="3.8"/></svg><small>CIRCUIT MAP</small></div></div>
      <section class="rl-error" hidden data-scroll><div class="rl-generic-error"><h2>경기를 불러오지 못했습니다</h2><p class="rl-reason"></p><p class="rl-help">연결 상태를 확인한 뒤 다시 시도하거나 메뉴로 돌아가세요.</p><div class="rl-actions"><button type="button" data-rl-wait hidden>계속 기다리기</button><button type="button" data-rl-retry>다시 시도</button><button type="button" data-rl-back>돌아가기</button></div></div></section>
    </div>
    <footer class="rl-bottom"><div class="rl-status" role="status" aria-live="polite"><span data-rl-status>경기 진입 중</span><span class="rl-count">0 / 5</span></div>
      <div class="rl-progress" role="progressbar" aria-label="완료한 로딩 단계" aria-valuemin="0" aria-valuemax="5" aria-valuenow="0"><i></i><i></i><i></i><i></i><i></i></div>
      <p class="rl-slow" hidden>조금 더 걸리고 있어요. 연결과 그래픽 자산을 확인하고 있습니다.</p>
      <div class="rl-foot"><p class="rl-tip"><b>DRIVING TIP</b><span></span></p><button type="button" data-rl-back>돌아가기</button></div>
    </footer>`;
  const $= (node,sel)=>node.querySelector(sel);
  const ownRace=url=>url.origin===location.origin&&url.searchParams.get('view')==='3d'&&(url.pathname.endsWith('/')||url.pathname.endsWith('/index.html'));
  const courseData=url=>{
    const q=url.searchParams,academy=q.has('academy'),season=!academy&&(q.has('season')||q.has('seasonRound')),free=!academy&&!season&&q.get('race')!=='1'&&q.get('free')==='1';
    const ag07=!academy&&(free||q.get('race')==='1'&&(!q.has('art')||q.get('art')==='ag07'));
    const id=academy||!ag07?'harbor-ring':q.get('track')||'harbor-ring';
    const c=Object.hasOwn(COURSES,id)?COURSES[id]:null;
    const round=q.get('seasonRound')||q.get('round'),mode=academy?('아카데미 · '+(/^[1-8]$/.test(q.get('academy'))?q.get('academy')+'강':'수업')):season?('시즌 챔피언십'+(/^(?:[1-9]|10)$/.test(round)?' · '+round+'전':'')):free?'자유주행':q.get('race')==='1'?'단일 경기':'주행 시험';
    const difficulty=free?'AI 없음':academy?'쉬움':q.get('diff')==='hard'?'어려움':q.get('diff')==='easy'?'쉬움':'보통';
    const back=academy?'./academy.html':season?'./season.html':ag07?'./ag07.html?'+new URLSearchParams({...(c?{track:id}:{}),...(['easy','hard'].includes(q.get('diff'))?{diff:q.get('diff')}:{}),...(free?{ai:'off'}:{})}):'./?race=1';
    return {c,mode,difficulty,back,academy,season,free};
  };
  let current=null;
  function create(url,{source=false,waitingSave=false,resume=false}={}){
    if(current)current.cancel(false);
    const started=performance.now();
    const data=courseData(url),node=document.createElement('section');
    node.id='race-loading';node.setAttribute('aria-label','경기 로딩');node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');node.setAttribute('data-scroll','');node.dataset.state='loading';
    // Parse only the fixed, authored shell. Course/route text is assigned below
    // using textContent; no URL, storage or user values enter the markup.
    const shell=new DOMParser().parseFromString(markup,'text/html');
    node.append(...[...shell.body.children].map(child=>document.importNode(child,true)));
    const c=data.c;
    if(c){
      $(node,'h1').textContent=c.ko;$(node,'.rl-en').textContent=c.en.toUpperCase();
      const image=$(node,'img');image.addEventListener('error',()=>{image.hidden=true;},{once:true});image.src='./art/ag07/circuits/'+c.id+'.webp';image.hidden=false;
      const map=$(node,'.rl-map');map.hidden=false;
      for(const p of map.querySelectorAll('path'))p.setAttribute('d',c.d);
      const dot=$(map,'circle');dot.setAttribute('cx',c.start[0]);dot.setAttribute('cy',c.start[1]);
      $(node,'[data-rl-length]').textContent=(c.length/1000).toFixed(2)+' km';$(node,'[data-rl-length]').hidden=false;
      $(node,'.rl-tip span').textContent=c.hint;
    }else{
      $(node,'h1').textContent='서킷 확인 중';$(node,'.rl-en').textContent='CIRCUIT CHECK';$(node,'.rl-tip span').textContent='앞차와의 안전거리를 유지하고 코너 진입 전에 감속하세요.';
    }
    const modeNode=$(node,'[data-rl-mode]');modeNode.textContent=data.mode+(resume?' · 이어하기':'');
    const diff=$(node,'[data-rl-diff]');diff.textContent=data.difficulty;diff.hidden=false;
    let back=data.back,stage=0,state='loading',watch=0,slow=0,fade=0,stalled=false,observer=null;
    document.body.append(node);const html=document.documentElement;html.dataset.raceLoading='active';
    // 출발 버튼을 두 번 누르면 두 번째 손가락이 같은 자리에 막 나온 '돌아가기'에 닿는다. 화면이 나온 뒤
    // BACK_GUARD_MS 동안의 누름만 무시한다. 화면이 늦게 처리해도 실제로 누른 시각(event.timeStamp)으로 잰다.
    let shown=started;requestAnimationFrame(()=>{shown=performance.now();});
    const tooSoon=event=>state==='loading'&&event.timeStamp-shown<BACK_GUARD_MS;
    // Do not alter the race selection overlay's own inert state. The initial
    // CSS hides all underlying body children, and the early capture guard
    // prevents control/focus leakage without changing game-owned attributes.
    node.tabIndex=-1;node.focus({preventScroll:true});
    const box=$(node,'.rl-error'), generic=$(box,'.rl-generic-error');
    const waitButton=$(box,'[data-rl-wait]');
    const stopTimers=()=>{clearTimeout(watch);clearTimeout(slow);observer?.disconnect();observer=null;};
    // A resource timing entry arrives only when a request finishes, not for
    // each byte. Keep the real 45s inactivity warning, but never treat silence
    // as proof of failure: a single large download can legitimately take longer.
    function showStall(){
      if(state!=='loading'||document.hidden)return;
      stalled=true;node.dataset.state='stalled';
      box.hidden=false;generic.hidden=false;waitButton.hidden=false;
      $(box,'h2').textContent='경기 로딩이 지연되고 있습니다';
      $(box,'.rl-reason').textContent='응답이 없어 준비가 지연되고 있습니다. 마지막 완료 단계: '+(stage?STAGES[stage-1]:'경기 진입');
      $(box,'.rl-help').textContent='큰 파일을 받는 중일 수 있어요. 준비가 끝나면 자동으로 경기에 진입합니다.';
      waitButton.focus({preventScroll:true});
    }
    function arm(){
      clearTimeout(watch);
      if(state==='loading'&&!stalled&&!document.hidden)watch=setTimeout(showStall,45000);
    }
    function activity(){
      if(state!=='loading')return;
      if(stalled){stalled=false;node.dataset.state='loading';box.hidden=true;waitButton.hidden=true;node.focus({preventScroll:true});}
      arm();
    }
    const onVisible=()=>{if(document.hidden)clearTimeout(watch);else arm();};
    document.addEventListener('visibilitychange',onVisible);
    // Only completed app-local requests since this cover opened count. Do
    // not count buffered menu resources, unrelated origins, or synthetic
    // progress percentages. Observer support is optional (Safari fallback:
    // stage/activity signals and the non-terminal wait prompt still work).
    if(typeof PerformanceObserver==='function'){
      try{
        const base=new URL('./',location.href);
        observer=new PerformanceObserver(list=>{
          if(list.getEntries().some(entry=>{
            if(entry.entryType!=='resource'||!(entry.responseEnd>=started))return false;
            try{const u=new URL(entry.name);return u.origin===base.origin&&u.pathname.startsWith(base.pathname);}
            catch{return false;}
          }))activity();
        });
        observer.observe({type:'resource',buffered:true});
      }catch{observer?.disconnect();observer=null;}
    }
    slow=setTimeout(()=>{if(state==='loading')$(node,'.rl-slow').hidden=false;},8000);arm();
    function release(){
      stopTimers();document.removeEventListener('visibilitychange',onVisible);
      delete html.dataset.raceLoading;
    }
    function cleanup(){clearTimeout(fade);release();node.remove();if(current===api)current=null;}
    function cancel(stop=true){if(stop&&source){window.stop();}state='cancelled';cleanup();}
    function step(n,label){
      if(state!=='loading'||!Number.isInteger(n)||n<stage||n>5)return false;
      if(n>stage){stage=n;activity();}
      $(node,'[data-rl-status]').textContent=label??(n<5?STAGES[n]+' 중':'경기 준비 완료');
      $(node,'.rl-count').textContent=n+' / 5';
      const progress=$(node,'.rl-progress');progress.setAttribute('aria-valuenow',String(n));[...progress.children].forEach((el,i)=>el.classList.toggle('done',i<n));
      return true;
    }
    function fail(reason,legacy){
      if(state!=='loading')return false;
      state='error';stopTimers();html.dataset.raceLoading='error';node.dataset.state='error';
      box.hidden=false;waitButton.hidden=true;
      $(box,'h2').textContent='경기를 불러오지 못했습니다';
      $(box,'.rl-help').textContent='연결 상태를 확인한 뒤 다시 시도하거나 메뉴로 돌아가세요.';
      if(legacy){generic.hidden=true;box.append(legacy);}
      else $(box,'.rl-reason').textContent=String(reason||'경기 파일을 준비하지 못했습니다.');
      return true;
    }
    function complete(){
      if(state!=='loading'||source||stage!==4)return false;
      step(5);state='ready';node.dataset.state='ready';release();node.dataset.leaving='';node.setAttribute('aria-hidden','true');node.inert=true;
      // The scene, input and clocks are ready NOW. The fade is only decoration.
      if(matchMedia('(prefers-reduced-motion: reduce)').matches){cleanup();return true;}
      node.addEventListener('transitionend',cleanup,{once:true});fade=setTimeout(cleanup,320);
      return true;
    }
    function goBack(){if(source){cancel();return;}state='cancelled';stopTimers();location.assign(back);}
    node.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(button?.hasAttribute('data-rl-back')){if(!tooSoon(event))goBack();}
      else if(button?.hasAttribute('data-rl-wait'))activity();
      else if(button?.hasAttribute('data-rl-retry')){state='cancelled';stopTimers();location.reload();}
    });
    const api={node,step,fail,complete,cancel,blocks:()=>state==='loading'||state==='error'||state==='cancelled',failed:()=>state==='error'||state==='cancelled',
      activity,setBack:href=>{back=href;},backHref:()=>back,resume:()=>{if(data.season)modeNode.textContent=data.mode+' · 이어하기';},active:()=>state==='loading',navigate:()=>{waitingSave=false;step(0,'경기 페이지 여는 중');}};
    current=api;step(source?0:1,source?(waitingSave?'시즌 저장 확인 중':'경기 페이지 여는 중'):undefined);
    return api;
  }
  // Register the capture guard before the menu handler. The actual link
  // navigation happens at bubble time, only after other click handlers agree.
  for(const type of ['keydown','keyup','pointerdown','pointerup','click','touchstart','touchend'])window.addEventListener(type,e=>{
    if(!current?.blocks())return;
    const inside=e.target instanceof Node&&current.node.contains(e.target);
    if(type.startsWith('key')){
      if(e.key==='Tab'||e.metaKey||e.ctrlKey||e.altKey)return;
      if(inside&&type==='keydown'&&!e.repeat&&['Enter',' '].includes(e.key)&&e.target instanceof HTMLElement&&e.target.matches('button,a')){
        e.preventDefault();e.stopImmediatePropagation();e.target.click();return;
      }
      e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();return;
    }
    if(inside)return;
    e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();
  },{capture:true,passive:false});
  window.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const link=e.target instanceof Element&&e.target.closest('a[href]');if(!link||link.download||(link.target&&link.target!=='_self'))return;
    const u=new URL(link.href);if(!ownRace(u)||current?.blocks())return;
    e.preventDefault();create(u,{source:true});location.assign(u.href);
  });
  window.addEventListener('pageshow',e=>{if(e.persisted&&current&&!ownRace(new URL(location.href)))current.cancel(false);});
  window.__agpRaceLoading={begin:(href,opts)=>create(new URL(href,location.href),{source:true,...opts}),get:()=>current};
  if(ownRace(new URL(location.href)))create(new URL(location.href));
})();
