// 첫 진입 파일. 주소에 따라 어느 화면을 불러올지만 정한다.
// - 옵션 없음 → 앱 홈(app.html). index.html 첫 스크립트가 이미 옮기는 중이라 여기서는 아무것도 불러오지 않는다.
// - ?race=1 / ?solo=1 / ?check=input 등 → 기존 2D 화면(main.js). 3D 파일은 내려받지 않는다.
// - ?view=3d → 3D-0 호환성 시험 화면 (PRD 14쪽). 기존 경기 계산과 연결하지 않는다.
const params = new URLSearchParams(location.search);
const VIEW = params.get('view');
const raceLoading=window.__agpRaceLoading?.get();
// A season launch must never fall silently back to an unofficial 2D race.
const CHAMPIONSHIP = params.has('season') || params.has('seasonRound');

// 실제 3D 경기에서 돌아올 때만 시즌과 경기 설정을 보존한다. 화면 옵션은 들고 가지 않는다.
// 3D 모듈 자체가 로드되지 않아도 같은 주소를 쓸 수 있도록 이곳에서 정한다.
function backTo2dHref() {
  if (CHAMPIONSHIP) return './season.html';
  if (params.get('race') !== '1' || params.get('scene') === 'straight') return './?race=1';
  const query = new URLSearchParams({ race: '1' });
  for (const key of ['seasonSeed', 'round', 'diff']) if (params.has(key)) query.set(key, params.get(key));
  return `./?${query}`;
}

// 모듈 파일을 못 받았을 때 빈 화면으로 두지 않는다.
// 3D 시험 화면이면 '2D 화면으로'(주소에서 ?view=3d 를 뺀 같은 하위 경로)와 '다시 시도'를 함께 보여 준다.
function showLoadError(what, err, { to2d = false, toSeason = false } = {}) {
  const box = document.createElement('div');
  box.className = 'boot-error';
  box.setAttribute('role', 'alert');
  const add = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; box.append(e); return e; };
  add('p', 'title', `${what} 파일을 불러오지 못했습니다.`);
  add('p', '', to2d ? '인터넷 연결을 확인하고 다시 시도해 주세요. 2D 게임은 그대로 쓸 수 있습니다.' : '인터넷 연결을 확인하고 다시 시도해 주세요.');
  add('p', 'detail', `원인: ${String((err && err.message) || err)}`);
  const row = document.createElement('div');
  row.className = 'row';
  if (to2d || toSeason) {
    const back = document.createElement('a');
    back.className = 'btn';
    // 2D 로 돌아갈 때는 로딩 화면의 기본 주소 대신 시즌·경기·난이도를 그대로 가진 주소를 쓴다
    const course=raceLoading?.backHref?.(),menu=course?.startsWith('./?')?null:course;
    back.href = menu??backTo2dHref();
    back.textContent = toSeason ? '시즌 메뉴로' : menu?.includes('academy.html') ? '← 교육 목록으로' : menu?.includes('ag07.html') ? '← 서킷 선택으로' : '← 2D 화면으로';
    row.append(back);
  }
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = '다시 시도';
  retry.addEventListener('click', () => location.reload());
  row.append(retry);
  box.append(row);
  document.body.dataset.bootError = what;
  if(!raceLoading?.fail(String(err?.message??err),box))document.body.append(box);
}

if (!location.search) {
  // 앱 홈으로 옮기는 중
} else if (CHAMPIONSHIP && (VIEW !== '3d' || params.get('race') !== '1')) {
  showLoadError('시즌 경기', new Error('시즌 메뉴에서 지원되는 3D 경기로 다시 들어가세요.'), { toSeason: true });
} else if (VIEW === '3d') {
  import('./ui/view3d.js?v=0.2.73-free1-loading')
    .then((m) => {
      if (CHAMPIONSHIP && m.CHAMPIONSHIP_ROUTE_VERSION !== 3) throw new Error('이전 버전의 경기 파일이 섞였습니다. 시즌 점수는 변경되지 않았습니다.');
      if(raceLoading?.failed())return;
      return m.startView3d({ backTo2d: backTo2dHref(), raceLoading });
    })
    .catch((e) => showLoadError(CHAMPIONSHIP ? '시즌 경기' : '3D 시험 화면', e, { to2d: !CHAMPIONSHIP, toSeason: CHAMPIONSHIP }));
} else {
  Promise.resolve(window.__agpMainStylesReady).then(()=>import('./main.js')).catch((e) => showLoadError('게임', e));
}
