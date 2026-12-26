# 증강 GP 작업 규칙

## 기준
- 기획 기준은 `docs/PRD.md` **v1.9 개정안**이다. 쪽 번호는 기존 문서와 대조할 절 번호다. v1.8·v1.9 PDF는 아직 없다.
  - 사용자 결정(2026-12-16): PR #61 병합(main `ea885ac`) 뒤 **PRD v1.9를 공식 기획 기준으로 사용한다.** v1.8은 `docs/PRD-v1.8.md`(main `001740d` 본문 그대로)로 보존한다.
  - 사용자 결정(2026-12-24): 단일 경기 10·7·4랩, 온라인 방장 선택(기본 7랩)을 v1.9 본문에 더했다. 더하기 전 본문은 `docs/PRD-v1.9.md`다.
  - 이전 결정(2026-12-15): PR #37 병합(main `d1353c4`) 뒤 v1.8을 공식 기준으로 썼다. v1.7은 `docs/PRD-v1.7.md`로 보존한다.
  - 싱글플레이는 차량당 경기 기본 리롤 4회, 선택한 한 장만 같은 등급으로 교체한다. C18·R17은 일반 잔액 1회당 2%, R20은 추가분과 무료분을 구분한다. R16은 예비, R23은 돌연변이다.
  - 개별 카드·진화·시너지·밸런스 명세는 AUGMENTS.md·SYNERGIES.md·BALANCE.md에 있다. **PRD 본문과 충돌하면 본문을 따른다**(1쪽). 카드 ID·개수는 `npm run check:augments`가 검사한다.
- 이전 기준은 보존하고 고치지 않는다: v1.8 = `docs/PRD-v1.8.md`(PDF 없음), v1.7 = `docs/PRD-v1.7.md` + `docs/source/Augment-GP-PRD-v1.7.pdf`, v1.6 = `docs/PRD-v1.6.md` + `docs/source/Augment-GP-PRD-v1.6.pdf`, v1.4 = `docs/PRD-v1.4.md` + `…-v1.4.pdf`, v1.3 = `docs/PRD-v1.3.md` + `…-v1.3.pdf`. 게임 버전과 문서 버전은 따로 관리한다.
- v1.9 핵심 (기획 변경이다. 구현 완료가 아니다):
  - **서킷 10곳 (1·2·7쪽):** 첫 출시부터 기존 3곳 + 새 7곳. 한 시즌 = 10코스 · 10전 · 100랩, 코스마다 한 번씩 고정 순서로 달린다: 1전 하버 링 `harbor-ring` → 2전 에어로 필드 `aero-field` → 3전 리지 파크 `ridge-park` → 4전 코퍼 웍스 `copper-works` → 5전 솔트 런 `salt-run` → 6전 크레센트 베이 `crescent-bay` → 7전 레드 쿼리 `red-quarry` → 8전 루멘 시티 `lumen-city` → 9전 글라스 게이트 `glass-gate` → 10전 메리디언 GP `meridian-gp`. 시드·난이도로 순서를 섞지 않는다. 체감 난이도 1~5는 제안 안내값이고 코스별 그립·날씨·경사 물리나 AI 규칙은 더하지 않는다.
  - **저장 (11쪽):** 현재 코스 ID와 10개 코스 순서를 저장한다. 예전 3코스 반복 일정 저장본을 10코스 일정으로 치환하지 않는다. 코스 ID 누락·중복·경기 번호 불일치는 거부하고 기존 기록을 보존한다.
  - **5단계 (10쪽):** 10개 서킷의 코스 데이터와 Blender 배경(GLB, 그림 전용·판정 없음)을 공식 연결한다. 통과 조건은 두 기기에서 10코스를 순서대로 완주. 저장소의 `vendor/three`에는 GLB 로더가 없으므로 그때 같은 버전의 부품을 저장소 안에 추가해야 한다(외부 CDN 금지). 코스 데이터·3D 자산 연결은 5단계 전에는 하지 않는다.
  - PRD에 적힌 'Track Test 05' 시범판 결과는 저장소 밖 빌드라 미검증이다.
  - 그대로: 아래 v1.8 핵심 중 '첫 출시 3개 코스'를 뺀 나머지(카드·리롤·포인트·물리·60Hz·3D 시점).
- v1.8 핵심 (v1.9에서 코스 수만 바뀜. 기획 변경이다. 구현 완료가 아니다. 문서는 목표를 정한다, 9쪽):
  - **[확정] (1·5쪽):** 정식 출시 카드 60종(일반 20·희귀 22·전설 18), 장기 100종 이상. 진화 대상 10종(장착 뒤 조건을 채우면 자동 진화, 카드마다 한 번, AI도 같음, 경기마다 초기화). 시너지 계열 10·특수 15·궁극 8종을 설계한다. 단계 목표: 3단계 17종 → 4단계 20종(진화 기초) → 6단계 35종 → 7단계 45종·진화·세 시너지 유형 → 8단계 60종·진화 10·시너지 33 (10쪽).
  - **[제안]:** 궁극 대체 카드 7종, 시너지 효과, 개별 카드와 진화 수치, 등급 확률은 밸런스 검증 전이다.
  - **[검증 필요]:** 콕핏 중앙 기둥만 불투명도 25% 시험(14쪽, 3D-3a 보완에서 구현했고 실기기 판단은 아직이다). AUGMENTS.md·SYNERGIES.md·BALANCE.md의 [검증 필요] 항목.
  - **v1.6에서 그대로:** 10전 챔피언십, 경기마다 10랩, 출발 전 + 2·4·6랩 직후 증강 선택(차량당 4장), 경기마다 증강 초기화, AI 7대도 같은 등급 순서, 전설 0~4장, 6단계 타이어 3종·슬립스트림(16쪽). 경기 중 피트·정비는 2026-12-19 후속 결정으로 폐기했으며 대체 수리 기능은 없다. 정지·재개는 3단계, 랩 카드와 2초 카운트다운은 4단계. 포인트 배점, 기본 물리와 60Hz(첫 출시 코스 수는 v1.9에서 10곳으로 바뀜), 차량별 제어권, T-Cam 기본·콕핏 선택, 3D 전환 순서(14쪽)와 검증표(15쪽).
  - **협업(9쪽):** ChatGPT/Codex는 아트·콘텐츠 제안과 독립 검토를 맡고 공식 파일 편집·커밋·푸시·PR 댓글은 하지 않는다. 공식 통합은 Claude 한 명이다.
  - **임시 담당 변경(사용자 승인, 2026-12-17):** Claude 복귀 전에는 Codex 개발 세션이 승인 범위에서 구현·문서·작업 브랜치·PR을 담당한다. 독립 검토는 별도 Codex 검토 세션, 실기기 확인과 병합은 사용자가 맡는다.
  - PRD 9쪽의 '개정 기준 main a56a141, 게임 v0.2.19'는 문서를 쓴 시점의 기준이다. 실제 반영 시점 main은 `90376b3`(v0.2.20, 3D-3a 보완 병합)이다. 최신 구현 상태는 PROGRESS.md를 따른다.
- v1.4부터 이어진 핵심: 첫 출시부터 로우폴리 3D 온보드 시점(기본 T-Cam, 선택 콕핏). 탑다운 2D는 비교·디버깅용으로 남긴다. 3D 전환 작업은 14쪽, 검증표는 15쪽.
- v1.2의 DRS와 '온라인 병행 일정'은 폐기됐다. DRS는 만들지 않는다.
- PRD에 없는 값은 코드·문서에 **제안**으로 표시하고 PROGRESS.md에 근거를 남긴다.
- Racing-Manager 저장소와 그 저장 데이터는 건드리지 않는다.

## 사용자와 환경
- 사용자는 코딩을 거의 모르고 아이패드와 사지방 PC를 쓴다. 설명은 쉬운 한국어로 한다.
- 대상 기기: M1 iPad Safari(가로), 사지방 PC Chrome·Edge.
- 비용 0원. 유료 API·호스팅·데이터를 쓰지 않는다. 무료 한도를 넘으면 기능을 멈춘다.
- 비밀 키는 코드에 쓰지 않고 GitHub Secrets에만 둔다.
- 실제 팀·선수·서킷·로고와 'F1', 'Formula 1' 이름은 쓰지 않는다.

## 실행 방식 (설치·빌드·외부 CDN 없음)
- HTML·CSS·JavaScript ES 모듈과 3D 렌더러를 쓴다 (PRD 8쪽). `npm install`이나 빌드 없이 실행된다. 옵션 없는 첫 주소(`index.html`)는 앱 홈(`app.html`)으로 옮기고, 게임은 옵션이 붙은 주소에서 연다.
  - 3D 렌더러는 **제안**: Three.js와 WebGL 2를 3D-0에서 먼저 검증한다. 채택하면 버전을 고정하고 모듈과 라이선스를 저장소 안에 넣어 상대 경로로 불러온다. 외부 CDN은 쓰지 않는다.
  - 3D 전환 설계(의존 관계, 좌표, 카메라, HUD, 성능, 기술 비교)는 `docs/3D-MIGRATION.md`에 있다.
  - 기존 Canvas 2D 화면은 비교·디버깅용으로 남긴다. 대체 화면이 열리는 것만으로 3D 통과로 보지 않는다 (PRD 14쪽).
- 모든 경로는 상대 경로(`./js/...`)로 쓴다. GitHub Pages 하위 경로(`/Augment-gp/`)에서 열린다.
- 외부 주소(http, https, CDN)를 배포 파일에 넣지 않는다. `tests/static.test.mjs`가 검사한다.
  - 예외: `vendor/three/`(Three.js 원본, 주석 속 설명 주소만 있음)는 글자 검사에서 빼고, `tests/stage3d-0.test.mjs`가 sha256 고정값을, `tests/view3d.check.mjs`가 실제 외부 요청 0건을 검사한다. vendor 파일은 고치지 않는다.
- 첫 진입 파일은 `js/boot.js`다. `?view=3d`일 때만 3D 파일을 동적으로 불러온다. 2D 화면(`?race=1` 등)이 Three.js를 내려받지 않게 유지한다.
- 브라우저 저장 키는 반드시 `augment-gp.`로 시작한다. 같은 github.io 주소의 다른 게임과 저장 공간을 함께 쓰기 때문이다. 다른 키를 읽거나 지우지 않는다. `localStorage.clear()`는 금지다.

## 공통 구조 (PRD 11쪽, 0단계부터 적용)
- **화면·입력·경기 계산을 분리한다.**
  - `js/sim/`: 경기 계산. DOM, Canvas, `window`, `Date.now()`, `Math.random()`을 쓰지 않는다. 화면 없이 Node에서 실행할 수 있어야 한다.
  - `js/input/`: 키보드·터치를 같은 조향(−1~1), 가속·제동(0~1) 값으로 바꾼다.
  - `js/render/`: 그리기만 한다. 상태를 바꾸지 않는다.
  - `js/ui/`: 메뉴, HUD, 화면 흐름을 맡는다.
- **입력은 입력 프레임으로 넘긴다** (`js/sim/input-frame.js`).
  - 항목: 차량 ID, 계산 순번(tick), 입력 순번(seq), 조향, 가속, 제동.
  - `kind: 'set'`은 새 값, `kind: 'hold'`는 이전 값 유지를 뜻한다. 둘을 구분한다.
- **차량마다 고유 ID를 둔다** (2단계). 운전자 유형(사람·AI·자동주행)만 바꿔 끼운다.
- **카드 상태는 참가자별로 둔다** (3~4단계). 보유, 리롤, 후보, 선택 상태가 여기에 들어간다. 선택 중 전체 정지 여부는 모드가 정한다.
- **시간과 난수**
  - 초당 60회 고정 간격으로 계산한다 (`js/sim/clock.js`).
  - 숨긴 탭의 경과 시간은 따라잡지 않는다.
  - 카드 추첨 난수와 AI 난수는 시드가 있는 별도 생성기를 쓴다.
- **저장 형식**: 저장 형식 버전과 경기 규칙 버전을 따로 기록한다 (5단계).
- 지금 필요한 만큼만 만든다. 정식 온라인 기능은 미리 만들지 않는다. 2026-12-21 사용자 승인 O0는 별도 로컬 시험 도구에만 둔다.

## 단계
- 한 번에 한 단계만 한다. 단계 목록과 통과 조건은 PRD 10쪽에 있다. 현재 단계는 PROGRESS.md 맨 위에 있다.
- 순서 (PRD v1.9 10·14쪽, v1.4와 같음): 2-1a → **3D-0 호환성 → 3D-1 하버 링 → 3D-2 T-Cam → 3D-3 콕핏 → 3D-4 검증** → 2-1c 순위 → AI → 충돌·추월 → 결과 → 통합 검증. 2단계 경쟁의 경기 길이는 v1.6부터 10랩이다(10쪽).
  - 2-1b(출발 신호·8대 화면)는 v1.4를 받기 전에 이미 구현·병합됐다(PR #15). 사용자 결정(2026-12-14)으로 그대로 두고, 3D 전환 뒤 3D 화면에서 다시 확인한다.
- 3D 코스 형상은 `js/render/3d/track-geometry.js`가 `buildTrack()` 결과로 계산한다(Three.js 없음, `tests/stage3d-1.test.mjs`가 화면 없이 검사). 코스 좌표를 따로 정의하지 않는다. 3D 재질은 앞면만 그린다(양면 재질로 삼각형 방향 오류를 숨기지 않는다).
- 3D 색은 `js/render/3d/harbor-palette.js` 한 곳에만 둔다(장면 파일에 색 숫자 금지). 경계선·연석은 도로 폭(hw) 안에 그려 물리 판정(아스팔트)과 같게 둔다. 연석에 물리 효과를 주지 않는다 (`docs/3D-MIGRATION.md` 9절). 연석 배치는 코너마다 진입(바깥)·정점(안쪽)·탈출(바깥)이고, 곡률·누적 회전각으로 `curbPlan`이 계산한다. 좌표를 직접 적지 않는다 (사용자 디자인 결정 2026-12-14, 11절).
- 결승선 체크무늬(`finishLine`)와 제동 거리판(`brakeBoardGeometry`)도 코스 자료에서 계산한다. 거리판 위치는 2D `brakeBoardPoints`(`data/tracks.json` `brakeBoards`)를 그대로 쓰고, 그림만 있다(충돌·물리 없음). 결승선은 경계선·연석과 한 덩어리로 그린다(칸마다 Mesh 금지) (`docs/3D-MIGRATION.md` 12절).
- 3D 검사용 `window.__agp3d.probe(spec)`는 요청 줄로 처리한다(동시 요청이 서로 지우지 않음, `frames: N`은 이어지는 N 프레임, `travel: m`은 순회가 그만큼 움직이면 멈춤). 요청이 없으면 게임에서 픽셀을 읽지 않는다. 연속 프레임 검사는 프레임 수가 아니라 거리로 멈추고, FPS 흉내(`setTourStep`, 검사 전용)로 저FPS·30·60·120FPS를 함께 검사한다 (`docs/3D-MIGRATION.md` 13·14절).
- 3D 확인용 카메라(전체 제외)는 `js/render/3d/chase-camera.js`의 그리기용 진행 방향(앞뒤 ±2m 중앙 차분)을 쓴다. 물리 `poseAt().heading`(2m 구간마다 바뀜)을 카메라 위치에 직접 쓰지 않는다 (`tests/stage3d-1-camera.test.mjs`, `docs/3D-MIGRATION.md` 10절).
- 3D-2 차량 형상은 `js/render/3d/car-model.js`(모양과 색 칸 이름만), 색은 `js/render/3d/car-livery.js`(리버리 자료)에 둔다. 모델·장면 파일에 색 숫자를 쓰지 않는다. 차 1대는 점 색으로 칠해 그리기 1번으로 유지한다. T-Cam 위치·화각(**제안**)은 `js/render/3d/tcam.js`의 `TCAM` 한 곳에서만 조절한다. 순회 차(`?view=3d&cam=tcam`)의 T-Cam은 그리기용 매끄러운 방향을 쓴다 (`tests/stage3d-2.test.mjs`, `tests/tcam3d.check.mjs`, `docs/3D-MIGRATION.md` 15절).
- 3D-2 실제 주행 모드(`?view=3d&drive=1`)는 `js/sim/drive-loop.js`(차량 ID `car-0` 세션 + 60Hz 시계 + 입력 프레임, 순수)로 2D 단독 주행과 같은 계산·입력 부품을 쓴다. T-Cam은 물리 차 자세를 마지막 두 계산 사이 보간(`lerpPose`, 시계 `alpha`)으로만 따른다. 예측·따로 부드럽게 하기는 하지 않는다. 복구·정지 때는 prev = cur 로 두어 튀지 않게 한다. `?view=3d&cam=tcam`은 표시용 순회 그대로 둔다 (`tests/stage3d-2b.test.mjs`, `tests/drive3d.check.mjs`, `docs/3D-MIGRATION.md` 16절). WebGL 화면 손실·초기화 실패·안내창 표시 중에는 주행 입력(조향·가속·제동·복구·정지 해제)을 받지 않고 비우며 계산을 멈춘다. 자동 가속 설정은 유지한다. 안내창은 조작 버튼보다 위에 두고 안내 중 주행 버튼을 숨긴다 (`tests/drive3d-lost.check.mjs`, 17절).
- 3D-3a 콕핏(`?view=3d&drive=1&cam=cockpit`, 주행 중 C 키·`👁` 버튼으로 T-Cam ↔ 콕핏)은 `js/render/3d/cockpit.js`의 `COCKPIT`(화각·near·내려다보기, **제안**) 한 곳에서 조절하고, 눈 위치는 차 모델의 `keyPoints.driverEye`에서 읽는다. T-Cam과 콕핏은 같은 그린 차 자세(`poseOf`)를 쓴다. 시점 전환은 장면 시점 이름만 바꾸고 주행 계산·입력·정지 상태를 건드리지 않는다. 헤일로 가운데 기둥은 유지하되, 콕핏에서 **내 차 기둥만** 반투명(`COCKPIT.pillarOpacity` 0.25, **제안**)으로 그린다. 바깥 고리·T-Cam·다른 차는 불투명. 반투명 기둥 형상·재질은 처음 한 번만 만들고 시점을 바꿀 때 drawRange·보이기만 바꾼다(Codex 3D-3a 검토 P1, 19절). 시점 버튼은 그 버튼에서 누른 손가락이 버튼 안에서 떨어질 때만 전환한다(취소·밖에서 떼기 무시, P2). 버튼 click 은 `js/input/click-source.js` `acceptClick`으로 출처를 가려 터치 뒤 따라온 click 만 0.8초 무시하고, 키보드(detail 0)·마우스 click 은 터치 직후라도 받는다(재검토, 20절) (`tests/stage3d-3a.test.mjs`, `tests/cockpit3d.check.mjs`, `docs/3D-MIGRATION.md` 18·19·20절).
- 3D-3b 콕핏 임시 핸들(`js/render/3d/cockpit-wheel.js` `WHEEL`, **제안**)과 간단한 계기판(`#view3d-dash`). 핸들은 물리의 실제 조향 상태 `car.steer`를 마지막 두 계산 사이 보간(`drive-loop.js` `prevSteer·curSteer`, `lerpSteer`)해서만 돌린다. 계기판은 기존 물리 상태(속력 ×3.6, 완료 랩 + 1, 후진)만 읽는다. 물리에 없는 기어·RPM은 표시하지 않는다. **새로 그리는 핸들·계기판은 원래 내 차 몸체가 가리던 화면 안에만 둔다**(도로·앞차·거리판·신호 시야 손실 0, 화면 세 장 비교 `setTestHide`로 검사). 콕핏에서만 보이고 계기판은 손가락을 가로채지 않으며 안내창 중 숨긴다. 주행 모드는 진단 창을 접고 시작한다 (`tests/stage3d-3b.test.mjs`, `tests/cockpit3d-3b.check.mjs`, `docs/3D-MIGRATION.md` 21절).
- 3D-3c HUD·입력·전환 통합(v0.2.23). 계기판 글자는 `js/ui/hud3d.js` `dashState`(순수, **제안**)만 계산하고 `view3d.js`는 그 결과만 쓴다. 계기판은 **T-Cam·콕핏 둘 다** 같은 자리(화면 아래 가운데 = 내 차 몸체 자리)에 보인다. 랩 칸: 잠금(`session.locked`) '출발 대기' / 결승선 전 '결승선 전' / 넘은 뒤 '랩 N'. '출발 전'은 쓰지 않는다. 정지·자동 가속 표시 줄. 3D 주행 조작 버튼 너비는 `clamp(56px, (100vw − 좌우 여백 − 148px) / 4, 96px)`(Codex P2, 안전 영역 반영, 높이 그대로)이고 2D 버튼은 그대로다. 브라우저 검사는 실제 시간(`wait(ms)`)으로 물리 결과를 기다리지 않는다. 물리 상태 조건 또는 고정 틱 재생(`playInputs`)으로 기다린다(Codex P3). 계기판 가로 위치는 좌우 안전 여백 사이 가운데(`left: calc(50% + (좌 여백 − 우 여백) / 2)`, v0.2.24 Codex P2, 23절)이고 진단창은 완료 랩을 '완료 N랩'으로 쓴다. `tools/augment-check.py` 카드 ID는 앞뒤가 영문·숫자가 아닐 때만 찾는다(한글 조사 O, C99Turbo X) (`tests/stage3d-3c.test.mjs`, `tests/hud3d-3c.check.mjs`, `docs/3D-MIGRATION.md` 22절).
- 3D-4 성능 검증(v0.2.25): 주소로만 켜는 시험 경로 `&mock=8`(같은 모형 7대를 그림으로만 더함, 경기 계산·충돌과 무관), `&perf=1`(주행 시작 시각부터 **고정 1000ms 구간**마다 실제 그린 프레임 수를 세어, 프레임 없는 구간은 0FPS, 반올림 전 값으로 PRD 15쪽 기준 30 이상 57개를 판정. 정지·세로·안내창·탭 숨김이 걸친 구간과 그 상태가 이어지는 동안의 구간은 프레임이 없어도 제외(상태는 바뀌는 순간 `setExcluded`·`suspend`·`resume`으로 알림), 유효 구간 정확히 60개 뒤 판정, v0.2.26 Codex P1·v0.2.27 P2, 25·26절), `&dpr=1|1.5|2`(해상도 상한, 기본 1.5)를 `js/ui/perf3d.js`(순수, **제안**)가 해석한다. 기본 주소 화면은 바꾸지 않는다. Chromium(SwiftShader) FPS는 참고값이고 통과 판정은 실기기로만 한다 (`tests/stage3d-4.test.mjs`, `tests/perf3d-4.check.mjs`, `docs/3D-MIGRATION.md` 24절).
- **움직이는 차 그리기 (v0.2.28, 사용자 실기기·Codex 분석, 3D-MIGRATION 27절):** 차·물체를 코스 점 index 위치(`offsetPoint(track, i, …)`, `track.xs[i]`, 약 2m 간격)로 그리지 않는다(60FPS에서 여러 프레임 멈춰 끊겨 보인다). 실제 AI·다른 차는 내 차처럼 마지막 두 물리 계산 자세 사이 보간(`lerpPose`)으로, 진행 거리만 있는 표시용 물체는 `offsetPointAt`(인접 두 점 연속 보간, 결승선 연속)·`smoothHeading`으로 그린다 (`tests/mock3d-motion.check.mjs`).
- **2-1c 체크포인트·랩·순위 (v0.2.29):** 랩 판정은 세션 계산(`session.js` `crossCheckpoints`) 그대로 쓴다. 경기 길이 `RACE_LAPS` 10(PRD 10쪽). 완주 시각 = 마지막 선을 넘은 보간 시각, 같은 계산이면 보간 시각순 → 출발 칸(**제안**). 순위 `raceStandings` = 완주 순서 → 완료 랩 → 유효 진행 거리(`validProgress`, 다음 체크포인트를 넘는 거리는 세지 않음, **제안**) → 출발 칸. 유효 진행 거리는 결승선을 넘은 뒤 `완료 랩 × 길이 + 마지막 체크포인트 위치 + 그 뒤 진행 거리(anchorDist 기준)`로, 결승선 전에는 실제 투영 위치로 잰다. 출발 칸 이름 거리(`start.s`)를 진행 거리 기준으로 쓰지 않는다(v0.2.30 Codex P2). 순위 계산은 읽기 전용이다. 브라우저 검사의 출발 순번은 화면 관측 순번이 아니라 화면 없는 계산 기록과 진행 거리를 비교해 판정한다(P3). 2D 8대 경기 첫 줄은 `drive-hud.js` `headline`. 3D 8대 경기(2-2c)는 계기판 순위 칸, 3D 단독 주행은 순위 없음 (`tests/stage2-1c.test.mjs`, `tests/race.check.mjs`).
- **2-2a 기본 AI (v0.2.31):** `js/sim/ai.js` `createAiDriver(carId, track, { carParams })`는 사람과 같은 입력 프레임만 내고 차는 플레이어와 같은 물리로 움직인다. 판단(`aiDecide`, 설정 `AI_BASIC` **제안**)은 코스와 자기 차 상태(`sessionView`)만 본다(2-3a부터 경기 계산이 넘기는 '바로 앞차' 요약 `lead`, 2-3b-1부터 주변 차 요약 `traffic`을 더 본다). 그 밖의 다른 차 정보·플레이어 입력·난수·시계·화면을 쓰지 않고 차를 직접 움직이지 않는다. 경기 계산의 기본 운전자는 그대로 테스트용 정지이고, 2D 경기 화면(`main.js`)만 경쟁 차량 7대에 AI를 넣는다. 팀 계수는 2-2b, 충돌·추월은 2-3이다. 3D 실제 경기 연결은 2-2c 단계에서 한다(사용자 승인 2026-12-15: 2-2b 뒤, 2-3a 전). Node와 브라우저의 AI 위치 비교는 1µm 허용 오차로 한다(엔진마다 `Math.atan2`·`Math.sin`이 1ulp 다를 수 있음) (`tests/stage2-2a.test.mjs`, `tests/race.check.mjs`).
- **2-2b 팀별 AI 속도 계수 (v0.2.32):** 계수 = 팀 등급 × 진행 × 난이도(`js/sim/teams.js`, PRD 263행 값). 계수는 AI 목표 속도(직선 목표·코너 속도)에만 곱하고(**제안**) 차 물리 수치에는 곱하지 않는다(증강 보너스와 이중 적용 금지, 271행). 계수는 경기 시작 전에 정해 경기 내내 고정하고 순위·간격·다른 차를 보지 않는다(러버밴딩 금지). 7개 팀 이름·배정, 기본 1전·보통, 주소 `&round=1~10&diff=easy|normal|hard`(`js/ui/race-setup.js`)는 **제안**. AI는 코스 반대 방향이면 감속 뒤 돌아선다(Codex v0.2.31 P2, `AI_BASIC.turnAngle` 등). 승인된 순서(2026-12-15): 2-2b → **2-2c 3D 실제 경기 연결** → 사용자 실기기 승인 → 2-3a 충돌 (`tests/stage2-2b.test.mjs`).
- **2-2c 3D 실제 경기 연결 (v0.2.33):** `?view=3d&race=1`(제안)은 `js/sim/race-loop.js` `createRaceLoop`(60Hz 시계 + 사람 car-0 + AI 7대 `racePaces` + `stepRace`, 순수)로 2D 경기와 같은 계산을 쓴다. `drive-loop.js` 와 같은 모양이고 `?view=3d&drive=1` 단독 세션은 그대로 둔다. 경쟁 차 7대는 장면 `rivals`에 내 차와 같은 alpha 의 `lerpPose` 자세만 넘겨 그린다(장면은 경기 계산을 읽지 않음, 색 `RIVAL_LIVERIES` 임시·제안). 경기 모드는 `&mock`을 무시한다(모형 차와 실제 AI 중복 금지, 장면은 둘을 함께 받으면 오류). 계기판 순위 칸·출발 신호 상자는 `hud3d.js` `raceLabels`·`lightsState`로만 계산하고 그리기 전에 맞춘다. 신호 상자는 큰 화면(가로 1100 초과) 위 가운데, 중간 크기(가로 600~1100·세로 600 이상)는 오른쪽 버튼 두 줄 아래(v0.2.33 Codex P2, `race3d-layout` 화면 15종×시점 2×여백 2), 작은 화면은 위쪽 줄 진단 버튼 오른쪽(가로 520 미만은 상자만 작게, v0.2.34 Codex P3). `aiPace` 는 표의 자체 이름만 받는다(v0.2.32 P3). 사용자 실기기 승인 전 2-3a 충돌 보류 (`tests/stage2-2c.test.mjs`, `tests/race3d.check.mjs`, `docs/3D-MIGRATION.md` 28절).
- **2-2d 바퀴 조향·회전 (v0.2.35):** 바퀴 4개는 차 몸체 형상과 따로 `js/render/3d/car-wheels.js`(형상·조향각·굴림 회전, **제안**)가 만들고, 색은 `car-livery.js` `WHEEL_LOOK`에만 둔다. 8대 32개 바퀴는 `InstancedMesh` 두 덩어리(무늬·흐린 바퀴)로 그리고 매 프레임 행렬만 바꾼다(형상 재생성 금지). 앞바퀴 = 보간한 `car.steer` × 20°, 굴림 = 경기 고리의 그리기용 굴린 거리(`prevRoll·curRoll`, 앞 방향 이동 누적, 복구 계산은 쌓지 않음, 멈추면 prev = cur)를 같은 alpha 로 보간. 표시 전용이라 물리 값을 바꾸거나 되돌려 쓰지 않는다. 한 프레임 회전이 무늬 주기 40%를 넘으면 바로 흐린 바퀴, 28% 밑 프레임이 6프레임 연속일 때만 무늬로 복귀(v0.2.36 Codex P3, 불규칙 프레임 깜빡임 방지)해 고속 역회전 착시를 줄인다 (`tests/stage2-2d.test.mjs`, `tests/wheels3d.check.mjs`, `docs/3D-MIGRATION.md` 29절).
- **2-3a 차량 간 충돌 (v0.2.37, 사용자·Codex 확정 기획 2026-12-16):** `js/sim/contact.js`(순수). 계산 순서는 8대 `moveSession`(입력·물리·벽) → `resolveContacts` → 8대 `settleSession`(진행 거리·체크포인트, '계산 시작 위치 → 최종 위치' 한 구간) → 완주 기록 → `updateGhosts`. 단독 주행 `stepSession`은 둘을 바로 이어 불러 이전과 같다. 승인값: OBB 판정 4.9×1.95m(그림 크기 그대로), 같은 질량·반발계수 0.10(접근 속도에만, 멀어지면 충격 없음), 겹침 보정 4회부터, 복구 고스트 1.5초. 제안값: 접촉 시작 계산에만 속도 손실 0.10×|vn|, 후방 추돌 앞차 이득 첫 충격 2m/s·지속 밀기 0·보정은 뒤차만, 1mm 넘게 남으면 최대 8회 더, 고스트 최대 5초 뒤 충격 없이 계산당 0.1m 로 풂, 접촉 여유 3cm·종료 0.1초. 충돌 순간 방향각을 직접 바꾸지 않는다(파손·페널티 없음, 회전은 2-3a-2 각속도). 진행 거리·체크포인트·완주는 실제 주행 이동만 얻고, 보정으로 앞으로 밀린 거리는 `pushAhead` 로 따로 둔다(진행 기준 위치 = s − pushAhead, 다음 실제 통과 누락 없음, v0.2.38 Codex P1). 실제 주행 구간이 선을 넘으면 실제 위치로 판정하고 pushAhead 해제, 평소엔 실제 주행의 10%씩 갚음(v0.2.39 Codex v0.2.38 P2). 실제 이동 = min(차 물리 이동, 시작 → 최종 위치)라서 뒤로 밀려 최종 위치가 선 앞이면 pushAhead 유무와 관계없이 통과 아님(v0.2.40 Codex v0.2.39 P1). 고스트 중 수동 복구 요청은 버리고 최대 시간은 처음 값 유지(마지막 복구 뒤 1.5초는 보장, P2). 완주 차·고스트·출발 잠금은 제외. AI 는 `carAhead`(같은 방향 바로 앞차)로 앞차 뒤 3m 에 맞추는 최소 감속만 한다(추월·방어는 2-3b). 접촉 기록 `race.contact.log`(시작·종료·고스트)·차마다 `contact`(횟수·지금 상대·마지막 방향·크기)은 L14·R03·L05 연결 준비(효과 없음). 고스트·완주 차는 2D·3D 반투명(`GHOST_LOOK` 0.4, 3D 바퀴 숨김, 콕핏 내 차 제외). `createRace({ contacts: false })` 는 겹쳐 지나가는 기존 검사 전용이고 게임 화면은 쓰지 않는다. 사용자 실기기 승인 전 2-3b 보류 (`tests/stage2-3a.test.mjs`, `tests/collision3d.check.mjs`, `docs/3D-MIGRATION.md` 30절).
- **2-3a-2 충돌 스핀·자세 회복 (v0.2.39, 사용자·Codex 승인 2026-12-16, 스핀 보류 해제):** 충격(쌍마다 한 번)의 접촉점(`contactPoint`)이 차 중심에서 벗어나면 회전 각속도 `car.yaw` 를 준다(접촉 시작·2m/s 이상 새 충격에만, 위치 보정은 회전 없음, 40km/h 이하 억제, 뒤쪽 접촉 ×1.0·앞쪽 ×0.35, 조향 중 최대 ×1.5, tanh 로 눌러 상한 5rad/s, 무작위 없음). `car.js` 는 `yaw` 가 있을 때만 방향각을 돌리고 그립으로 줄인다(`spinDamp` 4rad/s², 반대 조향 최대 ×2·같은 방향 ×0.5, 조작 잠금 없음, 정해진 각도로 바꾸지 않음). `yaw` 0 이면 이전 계산과 같다(무접촉 경기 v0.2.38 과 비트 동일). AI 는 같은 규칙, 스핀 중 가속을 떼고 목표점 추종(= 카운터 스티어). 복구하면 `yaw` 0. 기록: 차마다 `spin`, 로그 `spin`·`spin-end`, 차 수치 `spinResist`·`spinRecover`(증강 연결 지점, 1). 체감 목표(승인): 약 5~15°·중 15~45°·강 45~90°·심각 90~180°. 모든 스핀 수치는 제안 (`tests/stage2-3a-2.test.mjs`, `tests/spin3d.check.mjs`, `tools/spin-measure.mjs`, `docs/3D-MIGRATION.md` 31절).
- **2-3b-1 AI 라인 변경·빈 공간 추월 (v0.2.41, 사용자 승인 2026-12-16):** 2-3b 는 2-3b-1(이번: 주변 차 요약·빈 공간 추월·흔들림 방지·나란한 차 존중·막히면 따라가기) → 2-3b-2(방어·코너 레이싱 라인) → 2-3b-3(추월 기록 0.5초·통합 검증)으로 나눈다. 경기 계산이 AI 에 `contact.js` `nearbyTraffic` 요약(앞뒤·빈 거리·옆 거리·코스 방향 속도, 완주·고스트 제외)을 넘기고, AI(`ai.js` `planPass`·`laneLead`, 설정 `AI_PASS` 모두 **제안**)는 목표 라인(옆 거리)을 2.5m/s 로만 옮긴다. 추월 시작: 같은 줄 앞차가 그 자리 내 목표 속도보다 1m/s 넘게 느림(줄 맨 앞 차도), 다가가는 중, 30m/s 이상, 0.5초 쌓임, 앞 (제동 거리 + 40m + 끝낼 거리) 안 반지름 150m 미만 없음. 후보 = 앞차 ±3m 중 빈 줄, 둘 다 막히면 따라감. 코너가 다가오는데 못 앞서면 접고 뒤로 빠짐(tuck). 반대 방향 1.5초 금지·0.3m 데드밴드, 나란한 차(앞뒤 5.6m)와 옆 2.3m(코너 3.0m) 유지·내 쪽으로 비킴(밀어내기 금지), 거의 멈춰 벽을 보면 후진 탈출. 순위·간격·난수·플레이어 입력은 보지 않고, 차 물리·충돌·스핀·카메라는 그대로, 주변 차가 없으면 2-3a 와 같은 계산. v0.2.42(Codex v0.2.41 P2): 멈춘 차(10km/h 이하) 뒤 7m 에서 기다렸다가 5m/s 미만 1.5초 넘게 막히면 멈춘 줄 전체를 바깥 ±3m 빈 줄로 4m/s 이하로 돈다(줄 맨 앞 앞 30m 비어야, 한 번에 한 대, 양쪽 막히면 기다림, 너무 가까우면 뒤가 빌 때만 물러남, 다시 출발하면 접음, 출발 칸·스핀 중 제외, 일반 추월 조건 그대로, 멈춘 차 없는 경기는 v0.2.41 과 비트 동일). v0.2.43(Codex v0.2.42 P2): 멈춘 차는 코스 방향 속도와 실제 속력이 둘 다 10km/h 이하인 차다. 방향과 관계없이 내 길(지금 옆 거리 ~ 목표 라인)을 차지하면 정지 장애물(`obstacleLead`)로 미리 감속한다(같은 방향 앞차 규칙 `carAhead` 는 그대로). 10° 넘게 틀어진 차는 실제로 차지하는 폭·길이(`footprint`)로 비키고, 더 떨어져 기다리며, 꼬리 쪽으로 돈다. v0.2.46(2-3b-1 후속): 달려서 다가가는 AI 는 내 길의 멈춘 차(달리는 앞차 너머 포함) 옆 우회 라인이 안전하고(옆·앞 멈춘 차·뒤 8m·뒤 2초 안 빠른 차 없음) 비켜 끝낼 수 있으면 서기 전에 미리 옮기고, 조향 목표점 모형(`dodgeCap`)으로 필요한 만큼만 감속한다. 막히거나 끝낼 수 없게 되면 접고 기존 기다림·저속 우회로(대기 시간 단축 아님, `AI_PASS.dodge` 0 이면 v0.2.45 그대로, 멈춘 차 없는 경기 비트 동일, 측정 `tools/stop-measure.mjs`). 빠져나오기(2026-12-22, 사용자 승인): 멈춘 차 뒤에서 끼이면 그 차를 기억하고(`plan.escape`) 코스 방향으로 펴질 때까지 물러난 뒤 돈다. 3번 실패하거나 10초 막히면 입력 프레임 `recover`(사람과 같은 복구·고스트)를 쓴다. 멈춘 차 없는 경기는 비트 동일해야 한다(`tools/parked-measure.mjs` `none`, `tests/stage2-3b-1-escape.test.mjs`). Codex 검토·사용자 승인 전 2-3b-2 보류 (`tests/stage2-3b-1.test.mjs`, `tests/stage2-3b-1-stopped.test.mjs`, `tests/stage2-3b-1-obstacle.test.mjs`, `tests/stage2-3b-1-dodge.test.mjs`, `docs/3D-MIGRATION.md` 32절).
- **P1 터치 입력 고착 안전망 (v0.2.44, 실기기 확인 전):** 주행 조작 버튼은 pointerup·pointercancel·lostpointercapture 로 해제하고, 보조로 window touchstart·touchend·touchcancel(capture, passive)의 실제 활성 터치(`e.touches`의 `Touch.target`)를 버튼별로 세어 기록이 더 많은 버튼만 오래된 기록부터 지운다(`pointer-tracker.js` `reconcile`, ID 비교 없음, 터치만, 읽은 뒤 생긴 기록 제외). 시간 제한 해제·매 프레임 DOM 검색·한 손가락 뗌에 전체 비우기는 하지 않는다. 전체 초기화는 `bindTouchButtons()`가 돌려주는 `clear()`(tracker + 보조 기록)를 `clearAll`에서 쓰고, 정지·재개·blur·회전·탭 숨김·pagehide·pageshow·화면 손실·복구에서 부른다. 자동 가속 설정·물리는 그대로. v0.2.45(독립 검수 P3): `clear()` 때 화면에 닿아 있던 손가락(Touch.identifier, TouchEvent 끼리만 비교)은 떨어질 때까지 손가락 수에서 뺀다(정지·재개 전부터 누르던 손가락이 새 손가락 해제를 막지 않게, 방금 닿은 손가락은 제외 목록에서 뺌). 검사용 진단은 `snapshot().touchDiag`(일반 화면에는 표시 안 함) (`tests/input.test.mjs`, `tests/touch-stuck.check.mjs`, `docs/3D-MIGRATION.md` 입력 고착 방지).
- **2-3b-2a 후속(v0.2.51):** 앞차 감지 여부와 경로 비율을 분리하고 안전 상한을 페달 혼합보다 우선한다. 주변 목록이 없는 운전자도 앞차 요약 거리로 자유 경로를 제한한다. `docs/3D-MIGRATION.md` 33.1절과 `tests/stage2-3b-2a.test.mjs` 참고. 2-3b-2b~2d는 장시간 추종 개선이 필수다. 각 단계마다 `node tools/traffic-measure.mjs`로 직전 버전과 동일 조건 비교(PROGRESS.md의 측정 정의)를 남긴다.
- **2-3b-2a AI 레이싱 라인(v0.2.50):** `js/sim/ai.js`의 `racingRoute`는 코스별 경로, `racingProfile`은 차량 수치·계수별 속도표를 계산한다. 자유 주행 시에만 적용한다. 기존 `freeTarget`은 추월 대상 판정과 혼잡·복구 구간에 남긴다. `createAiDriver`의 복귀 비율은 commit에서 확정한다. 설계는 `docs/3D-MIGRATION.md` 33절, 비교 결과·명령은 `docs/AI-LINE.md`, 집중 검사는 `tests/stage2-3b-2a.test.mjs`. 2-3b-2b는 독립 검토와 사용자 승인 뒤 진행한다.
- **터치 보완 (v0.2.47~v0.2.49, 실기기 확인 전):** 화면 정지(⏸) 버튼은 click 만 듣지 않고 `js/input/tap-button.js` `bindTapButton`(터치·펜은 버튼 안에서 뗄 때 한 번, 따라온 click 0.8초 무시, 마우스·키보드 click 그대로)으로 듣는다(가속을 누른 채 다른 손가락으로 눌러도 정지, 2D·3D). 짧은 조향 탭은 `js/sim/tap-latch.js`(순수)가 두 계산 사이에 누르고 뗀 조향을 다음 계산 한 번에만 싣는다(길게 누르기·왼쪽+오른쪽 동시·취소·정지·초기화는 싣지 않음, 조향만). 고리·화면은 `setInput({ …, steerHeld })`·`clearTap()` 를 쓴다. v0.2.48(독립 검토 P2): 복구(2D·3D)·자동 가속(3D) 버튼도 `bindTapButton`. 왼쪽+오른쪽 동시 입력 상태는 조향 버튼·키를 모두 뗄 때만 푼다(계산마다 풀지 않음). v0.2.49(독립 검토 P3): 터치 취소·해제 안전망(cancel·sync)은 조향 손가락(`left`·`right`)일 때만 탭 기억을 지운다(페달 취소는 이미 뗀 조향 탭을 지우지 않음, 전체 초기화 `clearAll` 은 그대로). 브라우저 검사는 '뗀 뒤 실은 탭 수'만 보지 않고 실제 계산에 실린 조향 횟수(`tapApplied`, 검사용)로 탭마다 누르는 중/뗀 뒤 한 번/누락/중복을 나눈다 (`tests/tap-button.test.mjs`, `tests/tap-latch.test.mjs`, `tests/pause-tap.check.mjs`, `tests/button-tap.check.mjs`, `tests/steer-tap.check.mjs`).
- **서킷 트레이닝·자유주행 (2026-12-22, 사용자 요청):** `ag07.html`은 카드로 고른 뒤 출발 버튼으로만 시작한다. 코스 이름·길이·윤곽·증강 수·8대·10랩은 게임 자료에서 읽고 화면에 숫자를 적지 않는다. AI 없음은 `?view=3d&free=1&track=<ID>`이고 `js/sim/free-drive.js`(순수)가 `drive-loop.js`를 감싼다(차 1대, 첫 가속에 출발, 끝없는 랩, 증강·신호·순위·저장 없음). `race=1`이나 시즌 주소가 있으면 자유주행이 아니다. 기존 `?view=3d&drive=1`은 그대로 둔다 (`tests/free-drive*.mjs`, `tests/circuit-training.check.mjs`, 화면 검사 도우미 `tests/helpers/circuit-menu.mjs`).
- **시너지 규칙 2·그리드 계약 (2026-12-24, 수치는 제안):** 계열 7종은 2장 1단계·3장 완성이고 한 차에 하나만 작동한다. 수치는 `js/sim/synergy-runtime.js` `SYNERGY_TUNING` 한 곳에서만 고친다. L03은 리롤 최대 2개, 현재 3위 이내일 때만 능력치를 준다. `js/sim/synergy-runtime-v1.js`는 v0.2.81까지의 저장을 이어 가기 위한 동결 사본이므로 고치지 않는다. 랩 저장에 `synergyRules: 2`가 없으면 옛 규칙으로 이어 간다. 규칙을 또 바꾸면 번호를 올리고 이전 규칙을 남긴다. 측정은 `tools/synergy-measure.mjs` (`tests/synergy-rules-2.test.mjs`, `tests/synergy-rules-ui.check.mjs`, `docs/SYNERGY-MEASURE-2026-12-24.md`).
- **경기 길이 10·7·4랩 (v0.2.83, 2026-12-24 사용자 결정):** 랩 수·증강 랩·장수·리롤·마지막 구간 랩은 `js/sim/race-format.js`(순수) 한 곳에만 둔다. 다른 파일에 랩 번호(`[1,3,5,7]`·`8`·`10`)를 다시 적지 않는다. 짧은 경기는 랩 번호만 옮기고 카드 수치는 바꾸지 않는다. 시즌은 10랩이고 저장본에 `laps` 칸을 쓰지 않는다(없으면 10랩). 온라인은 방장이 고르고 기본 7랩, 구현은 M2다. 10랩 계산이 그대로인지는 `tools/race-format-measure.mjs --compare`로 본다 (`tests/race-format.test.mjs`, `tests/race-length-run.test.mjs`, `tests/race-length.check.mjs`, `docs/RACE-LENGTH.md`).
- **화면 이동 (2026-12-24, 사용자 요청):** '메인 메뉴'는 어디서나 앱 홈(`app.html`) 하나다. 시즌 안의 이동은 '시즌 메뉴'로 부른다. 경기를 끝내거나 멈춘 모든 상태에 나갈 버튼이 있어야 한다. 시즌 결과가 저장되기 전에는 나가는 버튼을 보이지 않는다(`race-results.js` `canLeave`). 증강 선택 중 나가기 창은 선택 API를 부르지 않는다. 2D 경기와 '기존 비교'(`ag07.html?catalog=20`)는 주소로만 연다. 팀 이름은 지어낸 이름(**제안**)이고 저장에는 ID만 쓴다 (`tests/menu-flow.check.mjs`, `docs/MENU-FLOW.md`).
- **차량 파손 시험판 (v0.2.69, 기본 꺼짐, 사용자 요청 2026-12-19):** `js/sim/damage.js`(순수)는 `&damage=1`에서만 켠다. 접촉 시작 기록과 벽 법선 속도(`session.wallHit`, 관측 전용)만 보고, 4부위 파손·단계·성능 계수를 증강 합산·상하한 **뒤** 별도로 곱한다(같은 항목 최대 15%). 꺼진 경기는 비트 동일. 피해 보호는 후방 가해 100%·피해 20%, 측면 다가간 몫, 연쇄 25%이고 사람·AI 같은 규칙. 경기 중 정비와 검증용 수리 경로 모두 폐기. 마지막 차량 완주 후 라이브 손상을 초기화하고 불변 경기 요약만 남긴다. 기존 경기 심사 시험판은 그대로. PRD −20% 하한과의 충돌은 사용자 결정 전 변경 금지. 수치는 모두 제안 (`docs/AG07-DAMAGE-TRIAL.md`, `tests/damage*.test.mjs`, `tests/ag07-damage.check.mjs`).
- **에어로 필드 블렌더 모델 (2026-12-23, 시범):** 모양은 `tools/aero-models/`(bpy, 저장소 밖 가상환경)에서 고치고 `art/ag07/aero-field-models.glb`를 다시 만든다. GLB를 손으로 고치지 않는다. 배치는 `AIRSIDE_STATIONS` 그대로, 전환 거리는 `NEAR_MARGIN`(**제안**) 한 곳. GLB가 없으면 #159 모델이 나와야 한다. 예산은 24지점만 보지 말고 5m 간격 검사로 본다 (`tests/ag07-aero-field-models*.mjs`, `docs/AG07-AERO-FIELD-MODELS.md`).
- **리지 파크 설산 협곡 배경 (2026-12-24 전면 개선):** 모양은 `tools/ridge-models/`(`canyon`·`alpine`·`ridge_models.py`), 구간별 자리는 `plan.mjs`에서 고치고 `build.py`(bpy, 저장소 밖 가상환경)·`bake.mjs`로 다시 만든다. 땅·물·코너 안쪽 낮은 땅은 `ag07-ridge-land.js`, 하늘·물·벽 그림은 `ag07-ridge-paint.js`. GLB와 `ag07-ridge-park-sites.js`는 손으로 고치지 않는다. 한 프레임 75만 삼각형·280회 이하(차 8대·미러 포함, 사용자 결정), GLB 4MB 이하. 철교·케이블카는 도로 위 6.5m 이상. 물가의 1m 벽은 나무 난간처럼 **그리기만** 하고 충돌은 벽 그대로다. 옛 방향 화살표는 제자리에 쓴다. GLB가 없으면 원래 배경이 나와야 한다. 다른 9개 코스는 바뀌지 않아야 한다 (`tests/ag07-ridge-park*.mjs`, `docs/AG07-RIDGE-PARK.md`).
- **하버 링 항구 도시 배경 (2026-12-23):** 모양은 `tools/harbor-models/`의 구역별 파일(`port`·`coast`·`marina`·`town`), 자리는 `plan.mjs`에서 고치고 `build.py`(bpy, 저장소 밖 가상환경)·`bake.mjs`로 다시 만든다. GLB와 `ag07-harbor-ring-sites.js`는 손으로 고치지 않는다. 잔디·벽 색은 `ag07-harbor-ground.js` `TURF_ZONES`·`WALLS`(**제안**)만 고치고 형상은 건드리지 않는다. 8대+미러 한 프레임 80만 삼각형·300회(한도 100만·350회), GLB 4MB 이하를 지킨다. 작은 장식은 `ag07-harbor-decor` 묶음에만 둔다. GLB가 없으면 원래 배경이 나와야 한다 (`tests/ag07-harbor-ring*.mjs`, `docs/AG07-HARBOR-RING.md`).
- **코퍼 웍스 공장 배경 (2026-12-23):** 모양은 `tools/copper-models/copper_models.py`, 구간별 자리는 `plan.mjs`에서 고치고 `build.py`(bpy, 저장소 밖 가상환경)·`bake.mjs`로 다시 만든다. GLB와 `ag07-copper-works-sites.js`는 손으로 고치지 않는다. 작은 장식은 `setTrim`으로 따로 끌 수 있게 유지한다. 한 프레임 목표 80만·300회(차 8대·미러 포함). GLB가 없으면 원래 배경과 색이 나와야 한다 (`tests/ag07-copper-works*.mjs`, `docs/AG07-COPPER-WORKS.md`).
- **새 배경 서킷 7곳 (v0.2.81, 2026-12-24):** 에어로 필드·솔트 런·크레센트 베이·레드 쿼리·루멘 시티·글라스 게이트·메리디언 GP. 그림 전용이고 코스 모양·물리·AI·기록·카메라는 그대로다.
  - 모양과 자리는 각 도구 폴더에서 고치고 `build.py`(bpy, 저장소 밖 가상환경)·`bake.mjs`로 다시 만든다: `tools/aero-show`(→ `aero-field-show.glb`), `salt-models`, `crescent-models`, `red-quarry-models`, `lumen-models`, `glass-models`, `meridian-models`. GLB와 `ag07-<코스>-sites.js`는 손으로 고치지 않는다.
  - 새 모델은 실패·8초 무응답이면 이전 배경과 색으로 진행하고, 나갈 때 하늘·조명·땅 색을 되돌린다. 에어로 필드만 실패하면 `aero-field-models.glb` 배경으로 넘어간다(두 GLB를 모두 유지한다).
  - 한 프레임 80만 삼각형·300회 이하(차 8대·미러 포함, 사용자 결정). 코퍼 웍스도 같은 한도이고(리지 파크는 75만·280회) `ag07-background-phase1`의 `NEW_SCENERY`가 검사한다. 하버 링은 넣지 않는다. 시야·겹침·표지 검사는 완화하지 않는다.
  - 크레센트 베이의 좁은 절벽 길은 1m 벽을 난간처럼 **그리기만** 한다(`openWall`, **제안**). 충돌은 벽 그대로다. 글라스 게이트는 옛 01·02 문과 공용 시설을 숨긴다.
  - 연결은 `ag07-course-art.js`의 코스별 블록과 stats 이름표 한 줄이다. 코스를 더할 때 다른 블록을 지우지 않는다 (`tests/ag07-<코스>*.mjs`, `docs/AG07-<코스>.md`).
- **블렌더 레이싱카·콕핏 (2026-12-23):** 모양은 `tools/race-car-models/`(bpy, 저장소 밖 가상환경)에서 고치고 `art/ag07/race-car.glb`·`race-cockpit.*`를 다시 만든다. 색·거칠기는 `car-livery.js` `RACE_CAR_FINISH`(**제안**)만 고친다. 차와 콕핏은 한 벌이라 하나라도 못 불러오면 둘 다 AG04 차·예전 콕핏으로 돌아간다. 내 차 8만(차·헬멧·콕핏 합계)·바로 앞차 2대만 3만·다른 가까운 차 15,312·먼 차 4,652 삼각형, 차 파일 3.2MB 예산과 전후 가림 측정(`shoot.mjs sight`)을 지킨다. 바로 앞차 전환 거리는 `CLOSE_CARS`(**제안**) 한 곳, 차 반사는 `carDaylight` 그림 한 장뿐이다(매 프레임 주변 촬영 금지) (`tests/ag07-race-car*.mjs`, `docs/AG07-RACE-CAR-MODELS.md`).
- 3D 화면은 그리기 전용이다. 경기 계산(`js/sim/`)·입력·난수 순서를 바꾸지 않는다. 평면 좌표 (x, y)를 3D (x, 0, y)에 대응시키고, 카메라는 차량 ID로 추적 대상을 찾는다 (PRD 11·14쪽).
- 한 작업이 30~60분보다 크면 검증 가능한 작은 작업으로 나누고, 첫 미완료 작업만 끝낸다.
- 2026-12-21 예외: 온라인 기획 개정과 O0(무료 서버 조사·로컬 기술 검증)를 먼저 수행한다. O1 이후 정식 구현·외부 배포는 별도 승인 대상이다.
- **온라인 M0 (2026-12-24, 사용자 결정):** 서버는 Cloudflare Workers Free + SQLite Durable Objects로 확정, Render·Oracle은 사용 안 함(기록만 보존). 경기 규칙·메시지 처리는 `tools/online-o0/`의 `room.mjs`·`room-host.mjs`·`entry.mjs` 한 벌을 Node(로컬 검사용)와 `tools/online-cloudflare/`가 함께 쓴다. 상한은 `src/limits.mjs`(**제안**) 한 곳. 접속 키는 Cloudflare Secret `ONLINE_ACCESS_KEY`에만 둔다. 배포는 사용자가 `cloudflare-release` 브랜치로만 한다. 서버나 `js/sim/`을 바꾸면 `npm test --prefix tools/online-cloudflare`도 돌린다 (`docs/ONLINE-CLOUDFLARE.md`, `docs/ONLINE-CLOUDFLARE-DEPLOY.md`).
- **온라인 M0 보완 (2026-12-24, 실기기 확인 전):** 온라인 주행 화면은 `js/online/o1-gestures.js`로 확대를 막는다. 밀거나 글자를 고르는 칸에는 `data-scroll`을 붙이고 입력 글자는 16px 이상으로 둔다. 끊긴 뒤 돌아오는 판단과 안내 문구는 `js/online/o1-return.js`(순수) 한 곳에서만 고친다. 직접 해제·방 나가기 뒤에는 자동 재접속하지 않는다 (`tools/online-o0/o1-return.test.mjs`, `o1-return.check.mjs`).
- **온라인 M1 (2026-12-24, 2026-12-25 사용자 실기기: 아이폰·아이패드 양호, 사지방 PC는 렉 심함·원인 미확인):** 2명 + AI 6대는 `room.mjs`의 `grid`(`aiCount: 6`)이다. 스냅샷은 `js/online/o1-wire.js` 이진 형식이고 바꾸면 `WIRE_VERSION`을 올린다. 상대 차 보간·충돌 보정은 `js/online/o1-motion.js`에서만 고치고 `node tools/online-o0/o1m-lag.mjs`로 전후를 비교한다. 유예는 주행 15초·대기실 2분(`room.mjs`와 `o1-return.js`가 같은 값). 8대 경기에서 완주한 차는 기권이 아니고, 60초 멈춘 채 조작이 없으면 AI가 몰다가 누르면 돌려준다(`room.mjs` `IDLE`, `o1-grid-idle.test.mjs`) (`docs/ONLINE-M1.md`, `tools/online-o0/o1-grid*.test.mjs`, `o1m-grid.check.mjs`).
- **온라인 M2-1 (2026-12-25, 배포·실기기 확인 전):** 8대 방의 증강은 싱글의 `js/sim` 코드가 그대로 계산한다. 온라인용 효과를 따로 만들지 않는다. 사람 2명을 위한 차이는 `js/sim/shared-stage.js`(공통 선택 단계)와 `room.mjs` `commitGrid` 두 곳뿐이다. `js/sim`을 바꾸면 `node tools/online-o0/o1m2-single-same.mjs <이전 폴더>`로 싱글 결과가 같은지, `o1m2-rules-1~4.test.mjs`로 온라인이 싱글과 같은지 본다. 화면은 `js/online/o1-augments.js`가 싱글 선택 창·보유 카드·알림에 서버 자료를 넘긴다(효과 계산 금지). 1대1은 예전 규칙이다. 두 사람이 함께 그리드 계약을 고르면 먼저 확정한 사람이 3번 칸, 나중 사람이 4번 칸이다(사용자 결정 2026-12-25). 값(`BLOCKED`, 상대 카드 공개 시점)은 **제안** (`docs/ONLINE-M2.md`, `o1m2-*.test.mjs`, `o1m2-augment.check.mjs`, `o1m2-lag.mjs`).
- **온라인 M2-2 (2026-12-25, 배포·실기기 확인 전):** 8대 방은 방장이 서킷 10곳과 10·7·4랩을 고른다(기본 하버 링 7랩). 허용 값·기본값·남은 시간 계산은 `js/online/o1-settings.js`(순수) 한 곳이고 서버와 화면이 함께 쓴다. 서킷·랩 번호를 다른 온라인 파일에 다시 적지 않는다. 설정이 바뀌면 `rev`가 오르고 두 사람의 `loaded`·`ready`가 풀린다. 출발은 지금 `rev`의 서킷을 두 기기가 다 불러왔다고 알린 뒤에만 한다. '다시 경기'는 대기실로 돌아간다. 1대1 방은 하버 링 10랩 그대로다 (`docs/ONLINE-M2.md` 8절, `o1m22-*.test.mjs`, `o1m22-lobby.check.mjs`, `o1m22-cost.mjs`).
- **온라인 M3-1 (2026-12-25, 배포·실기기 확인 전):** 메인 메뉴 '멀티플레이' → 방 만들기·코드 참가·초대 링크(`#room=코드`). 경기 입장에는 접속 키를 쓰지 않는다(키는 연결 시험·비상 스위치만). 외부 주소는 `js/online/o1-server.js`의 `ONLINE_SERVER` 한 줄만 허용한다. 서버로 보내는 저장 데이터는 닉네임·스킨·헬멧 세 칸뿐이고 `o1-people.js` `cleanPerson`으로 양쪽에서 검사한다. 방 코드 규칙은 `o1-code.js`, 반복 제한 값은 `src/limits.mjs`(**제안**) 한 곳이다. 온라인 결과 화면은 싱글 부품을 쓰고(`o1-result-view.js`) 커리어에 저장하지 않는다. 상대 스킨은 `rivals.skinned`를 넘길 때만 켜져 싱글은 그대로다. 온라인 파일은 오프라인 저장 목록에 넣지 않는다. 혼자 친구를 기다리는 방은 방장이 끊겨도 10분 남긴다(`room.mjs` `LOBBY_WAIT_MS`와 `o1-return.js`가 같은 값, 빈 방은 `room-object.mjs` 알람이 깨워 둔다). 검사는 실제 온라인 서버에 요청을 보내지 않는다 (`docs/ONLINE-M3.md`, `tools/online-cloudflare/test/doors.test.mjs`, `test/friends.check.mjs`, `o1-friends.test.mjs`, `o1-wait.test.mjs`).
- **온라인 렉 (v0.2.88~v0.2.90, 2026-12-26, 실기기 확인 전):** 상대 차 여유·끊김 값은 `o1-motion.js` 맨 위에서만 고치고(**제안**) `node tools/online-o0/o1m-rough.mjs <옛 o1-motion.js>`로 전후를 비교한다. 작은 덜컥임(60FPS 한 장에 5cm 초과)은 `node tools/online-o0/o1m-jolt.mjs <옛 파일>`로 재고 30·60·120FPS와 불규칙한 화면에서 0.5% 이하를 지킨다. 상대의 목표 자리가 스스로 움직이는 속도(`ev`·`hr`·`rel`)를 바꾸면 `ease`가 아는 값도 함께 바꾼다. 남은 차이를 겹침 때문에 통째로 버리지 않는다. 자동 화질과 원인 안내는 `js/online/o1-auto-quality.js`(순수) 한 곳이다. 빨라지지 않으면 되돌리고, 처음 해상도에서 거울만 한 번 꺼 본 뒤 그만둔다(v0.2.91). 올리기와 다시 켜 보기는 한 번뿐이고, 묶인 30FPS 기기는 처음 화질과 거울로 돌아와야 한다. 진단 글에 방 코드·닉네임·키를 넣지 않는다. 화질을 고정한 비교는 `?check=1&quality=fixed`로 한다 (`docs/ONLINE-LAG.md`, `o1-jolt.test.mjs`, `o1-rough.test.mjs`, `o1-auto-quality.test.mjs`, `o1m-trouble.check.mjs`).
- 로컬 O0 서버를 공식 진입점이나 싱글플레이에서 호출하지 않는다. 물리는 기존 js/sim을 재사용한다.

## 작업 순서 (Claude = 공식 코드 통합 담당)
1. 목표, 영향 파일, 통과 조건을 먼저 적는다.
2. 작업 브랜치에서 구현하고 검증한다. 작게 커밋한다.
3. 사용자 변경을 보존한다. 직접 병합하거나 배포 설정(Pages 등)을 바꾸지 않는다. 병합과 배포 설정은 사용자가 한다.
   - 작업이 끝나면 작업 브랜치 → main 병합 요청(PR)을 Claude가 만든다 (사용자 지시, 2026-12-13). 이미 열린 PR이 있으면 새로 만들지 않고 그 PR에 이어 올린다.
   - PR 본문에 변경 요약, 실행한 테스트와 결과, 미검증 항목, 실기기 확인 절차를 적는다. 'Merge pull request'는 사용자가 누른다.
4. PROGRESS.md에 기록한다. 기록할 항목은 아래와 같다.
   - 변경 이유
   - 실행 명령과 결과
   - 미검증 항목
   - 다음 작업
5. 실행하지 않은 테스트는 '통과'로 쓰지 않는다. '미실행' 또는 '확인 불가'로 쓴다.
6. 끝나면 Codex에 넘길 정보를 정리한다.
   - 브랜치
   - 기준 커밋과 대상 커밋
   - 테스트 방법
   - 실기기 확인 절차
7. 사용자가 직접 할 일은 아이패드에서 누르는 순서대로 안내한다.

## 검사 운영 원칙 (사용자 지시 2026-12-15, 3D-3c 이후 작업부터)
1. 전체 단위 검사(`npm test`)는 작업마다 실행한다.
2. 브라우저 검사는 바뀐 기능의 검사와 관련 회귀 검사 위주로 실행한다(예: 콕핏 HUD를 고치면 `cockpit3d-3b`·`hud3d-3c`, 휴대폰 배치를 고치면 `mobile3d`).
3. 전체 브라우저 검사(`npm run test:browser`)는 다음 경우에만 실행한다: 주요 단계 완료, 공통 구조 변경(`js/sim/`·입력·`view3d.js` 흐름·공통 CSS), 넓은 회귀 위험.
4. 문서만 바꿨으면 관련 문서 검사(`check:prd`·`check:augments`와 문서를 읽는 단위 검사) 위주로 한다.
5. 검사가 실패해서 고치면, 실패한 항목과 관련 검사부터 다시 실행한다. 필요 없는 전체 반복 검사는 하지 않는다.
6. 검증 강도를 낮추거나 실패를 숨기지 않는다. 실패와 고친 내용은 PROGRESS.md에 그대로 적는다.
7. 실행하지 않은 검사는 '미실행'이라고 분명히 쓴다. 어떤 검사를 왜 골랐는지도 PROGRESS.md에 적는다.
8. 긴 로그는 요약한다(실패 줄·개수·시간). 같은 파일을 되풀이해 분석하는 일은 줄인다.

## 검사 명령 (개발용, 게임 실행에는 필요 없음)
| 명령 | 내용 |
|---|---|
| `npm test` | 단위·정적 검사. Node 22 이상, 설치할 것 없음 |
| `npm run app:pack` | **실행 파일(html·js·css·art·data 등)을 바꾸면 반드시 실행하고 `ag-worker.js`·`app.html`을 함께 커밋한다.** 오프라인 저장 목록 갱신. 잊으면 `npm test` 실패 (`docs/APP-PWA.md`) |
| 패치노트 | `js/version.js`의 `VERSION`을 올리면 `data/patch-notes.json` 맨 위에 같은 버전 항목을 추가한다. 없으면 `npm test` 실패 (`docs/APP-PWA.md`) |
| `npm run test:browser` | Chromium 브라우저 검사 (0단계 입력 확인 `?check=input` + 단독 주행 `?solo=1` + 8대 경기·출발 신호·2-1c 순위·랩 표시·2-2a AI 7대·2-2b 계수 + 3D-0 직선 시험 `?view=3d&scene=straight` + 휴대폰 크기 3D·2D 배치 + 3D-1 하버 링 `?view=3d`, 결승선·거리판 포함 + 3D-2 차량·T-Cam `?view=3d&cam=tcam` + 3D-2 실제 주행 `?view=3d&drive=1`, 화면 손실·초기화 실패 포함 + 3D-3a 콕핏 `?view=3d&drive=1&cam=cockpit` + 3D-3b 핸들·계기판 + 3D-3c HUD·입력·전환 통합 `hud3d-3c`·비대칭 안전 영역 `hud3d-3c-safearea` + 3D-4 성능 시험 경로 `perf3d-4`, 60초 측정 4회로 약 5분 + 측정 구간 집계 `perf3d-4b`, 약 1분 20초 + 모형 차 움직임 연속성 `mock3d-motion`, 약 15초 + 2-2c 3D 8대 경기 `race3d`, 60초 측정 포함 약 2분 + 신호 상자 배치 `race3d-layout`, 약 1분 + 2-2d 바퀴 조향·회전 `wheels3d`, 약 1분 30초 + 2-3a 3D 충돌·고스트 `collision3d`, 약 2분 30초 + 2-3a-2 3D 스핀·회복 `spin3d`, 약 3분 + P1 터치 해제 누락 `touch-stuck`, 약 1분 + v0.2.47 화면 정지 버튼 `pause-tap`·v0.2.48 복구·자동 가속 버튼 `button-tap`(약 5분)·짧은 조향 탭 `steer-tap`, 각 약 1~2분). **반드시 순차 실행한다** (병렬로 돌리면 실제 시간에 기대는 30FPS·0.8초 검사가 CPU 부족으로 가끔 실패할 수 있다). playwright가 있는 환경에서 실행. 이 환경의 WebGL은 SwiftShader(소프트웨어)라 FPS는 실기기 성능이 아니다 |
| `node tools/measure.mjs` | 가속·제동·최고속도·잔디 수치와 하버 링 길이·자동 운전 랩 시간 출력 |
| `node tools/curb-layout.mjs` | 하버 링 연석 배치도를 `docs/images/3d-1-curb-layout.png`로 다시 그림 (playwright 필요) |
| `node tests/menu-flow.check.mjs [844x390] [touch\|keys] [stop\|finish\|season\|root]` | 단일·자유주행·시즌·아카데미에서 앱 홈까지 실제로 눌러 돌아오는 검사. 전부 돌리면 길어 크기별로 나눠 실행한다 |
| `npm run check:prd` | 보존한 v1.7 PDF와 PRD-v1.7.md 대조(pdftotext 필요), v1.8 명세(리롤 4회 등)·v1.9 명세(7쪽 10코스 순서, 10코스·10전·100랩, 기존 저장본 보호) 검사. `npm run check:prd:old`는 v1.6·v1.4·v1.3 대조 |
| `npm run check:augments` | AUGMENTS.md·SYNERGIES.md·PRD 6쪽의 카드 60종(20·22·18), 진화 10종, 시너지 10·15·8과 참조 ID 검사 (`tools/augment-check.py`) |
| `npm run serve` | http://localhost:8123/Augment-gp/ 로 하위 경로 실행 (옵션 없음 = 앱 홈, `?race=1` = 2D 8대 경기·순위·AI 7대 1전·보통, `&round=3&diff=hard` 등으로 계수 비교, `?solo=1` = 1단계 단독 주행, `?check=input` = 0단계 입력 확인 화면, `?view=3d` = 3D-1 하버 링 시험(도로·경계선·연석·결승선·제동 거리판), `?view=3d&cam=tcam` = 3D-2 차량·T-Cam 시험(순회), `?view=3d&drive=1` = 3D-2 실제 주행·T-Cam 시험(C 키로 콕핏), `?view=3d&drive=1&cam=cockpit` = 콕핏(3D-3b 핸들·계기판 포함)으로 주행 시작, `?view=3d&race=1` = 2-2c 3D 8대 경기(실제 AI 7대, `&cam=cockpit`·`&round=`·`&diff=`·`&perf=1` 가능), `?view=3d&scene=straight` = 3D-0 직선 호환성 시험, 주행 주소 뒤 `&mock=8&perf=1`(`&dpr=1`) = 3D-4 성능 측정) |

Chromium 검사는 iPad Safari 실기기 검사를 대신하지 않는다. Chromium 모바일 에뮬레이션은 iPhone Safari·Android 실기기 결과가 아니다.

## 화면 크기 (제안)
- 짧은 변 600px 미만을 작은 화면(휴대폰)으로 본다: `js/render/layout.js` `isCompactScreen` 과 CSS `@media (max-width: 599px), (max-height: 599px)` 가 같은 기준이다. iPad·PC 배치는 이 기준 밖이라 바뀌지 않는다.
- 작은 화면 중 세로 320px 미만(예: 667×280)은 '낮은 화면'(`isLowScreen`)이다. 기록 상자 아래 작은 글씨 줄을 상자 안 한 줄로 줄이고 출발 신호 상자를 낮게 그린다. 속도·랩·출발 신호는 그대로 보인다.
- 스크롤이 필요한 창(⚙ 조절 패널, 기록 표 등)에는 `data-scroll`을 붙인다. 전역 터치 차단(`js/input/dom-bindings.js`)의 예외가 된다. 조절 패널 안 버튼은 `touch-action: pan-y`로 위아래 밀기를 스크롤에 넘긴다. 주행 조작 버튼은 `touch-action: none` 그대로 둔다.
- 휴대폰은 PRD 공식 대상 기기가 아니다. 배치 보완만 하고 대상 기기 목록은 바꾸지 않는다.
