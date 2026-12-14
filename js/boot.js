// 첫 진입 파일. 주소에 따라 어느 화면을 불러올지만 정한다.
// - 기본 / ?solo=1 / ?check=input → 기존 2D 화면(main.js). 3D 파일은 내려받지 않는다.
// - ?view=3d → 3D-0 호환성 시험 화면 (PRD 14쪽). 기존 경기 계산과 연결하지 않는다.
const VIEW = new URLSearchParams(location.search).get('view');

function showLoadError(what, err) {
  // 모듈 파일을 못 받았을 때 빈 화면으로 두지 않는다
  const box = document.createElement('div');
  box.className = 'boot-error';
  box.setAttribute('role', 'alert');
  const h = document.createElement('p');
  h.textContent = `${what} 파일을 불러오지 못했습니다. 새로고침해 주세요.`;
  const d = document.createElement('p');
  d.className = 'detail';
  d.textContent = String((err && err.message) || err);
  box.append(h, d);
  document.body.append(box);
}

if (VIEW === '3d') {
  import('./ui/view3d.js')
    .then((m) => m.startView3d())
    .catch((e) => showLoadError('3D 시험 화면', e));
} else {
  import('./main.js').catch((e) => showLoadError('게임', e));
}
