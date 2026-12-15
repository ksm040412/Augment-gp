# 증강 GP 작업 규칙

## 기준
- 최종 기준은 `docs/PRD.md` **v1.7**(= `docs/source/Augment-GP-PRD-v1.7.pdf`, 16쪽)이다. 'N쪽'은 PRD의 `(N쪽)` 제목을 뜻한다.
  - 2026-12-15 사용자가 v1.7 개정안 Markdown 4개(`docs/PRD.md`, `docs/AUGMENTS.md`, `docs/SYNERGIES.md`, `docs/BALANCE.md`)와 PDF(16쪽)를 전달했다. 모두 받은 파일 그대로 넣었다. PDF와 PRD.md는 16쪽 모두 숫자·기호가 같다(`npm run check:prd`). 한글 낱말도 쪽별로 비교했고 표 칸 줄바꿈으로 붙거나 갈라진 3곳(10·12·13쪽) 말고는 같다(2026-12-15 일회성 비교, PROGRESS.md).
  - 개별 카드·진화·시너지·밸런스 명세는 AUGMENTS.md·SYNERGIES.md·BALANCE.md에 있다. **PRD 본문과 충돌하면 본문을 따른다**(1쪽). 카드 ID·개수는 `npm run check:augments`가 검사한다.
- 이전 기준은 보존하고 고치지 않는다: v1.6 = `docs/PRD-v1.6.md` + `docs/source/Augment-GP-PRD-v1.6.pdf`, v1.4 = `docs/PRD-v1.4.md` + `…-v1.4.pdf`, v1.3 = `docs/PRD-v1.3.md` + `…-v1.3.pdf`. 게임 버전과 문서 버전은 따로 관리한다.
- v1.7 핵심 (기획 변경이다. 구현 완료가 아니다. 문서는 목표를 정한다, 9쪽):
  - **[확정] (1·5쪽):** 정식 출시 카드 60종(일반 20·희귀 22·전설 18), 장기 100종 이상. 진화 대상 10종(장착 뒤 조건을 채우면 자동 진화, 카드마다 한 번, AI도 같음, 경기마다 초기화). 시너지 계열 10·특수 15·궁극 8종을 설계한다. 단계 목표: 3단계 17종 → 4단계 20종(진화 기초) → 6단계 35종 → 7단계 45종·진화·세 시너지 유형 → 8단계 60종·진화 10·시너지 33 (10쪽).
  - **[제안]:** 시너지 자동 발동 방식(5쪽), 신규 카드 40종과 수치·아이콘·AI 선호(AUGMENTS.md), 시너지 효과 수치, 진화 조건 수치, 추첨 확률. 코드에 넣을 때도 **제안**으로 표시한다.
  - **[검증 필요]:** 콕핏 중앙 기둥만 불투명도 25% 시험(14쪽, 3D-3a 보완에서 구현했고 실기기 판단은 아직이다). AUGMENTS.md·SYNERGIES.md·BALANCE.md의 [검증 필요] 항목.
  - **v1.6에서 그대로:** 10전 챔피언십, 경기마다 10랩, 출발 전 + 2·4·6랩 직후 증강 선택(차량당 4장), 경기마다 증강 초기화, AI 7대도 같은 등급 순서, 전설 0~4장, 6단계 타이어 3종·선택 피트 최대 1회·슬립스트림(16쪽). 정지·재개는 3단계, 랩 카드와 2초 카운트다운은 4단계. 포인트 배점, 첫 출시 3개 코스, 기본 물리와 60Hz, 차량별 제어권, T-Cam 기본·콕핏 선택, 3D 전환 순서(14쪽)와 검증표(15쪽).
  - **협업(9쪽):** ChatGPT/Codex는 아트·콘텐츠 제안과 독립 검토를 맡고 공식 파일 편집·커밋·푸시·PR 댓글은 하지 않는다. 공식 통합은 Claude 한 명이다.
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
- HTML·CSS·JavaScript ES 모듈과 3D 렌더러를 쓴다 (PRD 8쪽). `npm install`이나 빌드 없이 `index.html`을 열면 실행된다.
  - 3D 렌더러는 **제안**: Three.js와 WebGL 2를 3D-0에서 먼저 검증한다. 채택하면 버전을 고정하고 모듈과 라이선스를 저장소 안에 넣어 상대 경로로 불러온다. 외부 CDN은 쓰지 않는다.
  - 3D 전환 설계(의존 관계, 좌표, 카메라, HUD, 성능, 기술 비교)는 `docs/3D-MIGRATION.md`에 있다.
  - 기존 Canvas 2D 화면은 비교·디버깅용으로 남긴다. 대체 화면이 열리는 것만으로 3D 통과로 보지 않는다 (PRD 14쪽).
- 모든 경로는 상대 경로(`./js/...`)로 쓴다. GitHub Pages 하위 경로(`/Augment-gp/`)에서 열린다.
- 외부 주소(http, https, CDN)를 배포 파일에 넣지 않는다. `tests/static.test.mjs`가 검사한다.
  - 예외: `vendor/three/`(Three.js 원본, 주석 속 설명 주소만 있음)는 글자 검사에서 빼고, `tests/stage3d-0.test.mjs`가 sha256 고정값을, `tests/view3d.check.mjs`가 실제 외부 요청 0건을 검사한다. vendor 파일은 고치지 않는다.
- 첫 진입 파일은 `js/boot.js`다. `?view=3d`일 때만 3D 파일을 동적으로 불러온다. 기본 2D 화면이 Three.js를 내려받지 않게 유지한다.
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
- 지금 필요한 만큼만 만든다. 온라인 전용 기능(서버, 방 코드, 동기화)은 미리 만들지 않는다.

## 단계
- 한 번에 한 단계만 한다. 단계 목록과 통과 조건은 PRD 10쪽에 있다. 현재 단계는 PROGRESS.md 맨 위에 있다.
- 순서 (PRD v1.7 10·14쪽, v1.4와 같음): 2-1a → **3D-0 호환성 → 3D-1 하버 링 → 3D-2 T-Cam → 3D-3 콕핏 → 3D-4 검증** → 2-1c 순위 → AI → 충돌·추월 → 결과 → 통합 검증. 2단계 경쟁의 경기 길이는 v1.6부터 10랩이다(10쪽).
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
- 3D-3c HUD·입력·전환 통합(v0.2.23). 계기판 글자는 `js/ui/hud3d.js` `dashState`(순수, **제안**)만 계산하고 `view3d.js`는 그 결과만 쓴다. 계기판은 **T-Cam·콕핏 둘 다** 같은 자리(화면 아래 가운데 = 내 차 몸체 자리)에 보인다. 랩 칸: 잠금(`session.locked`) '출발 대기' / 결승선 전 '결승선 전' / 넘은 뒤 '랩 N'. '출발 전'은 쓰지 않는다. 정지·자동 가속 표시 줄. 3D 주행 조작 버튼 너비는 `clamp(56px, (100vw − 좌우 여백 − 148px) / 4, 96px)`(Codex P2, 안전 영역 반영, 높이 그대로)이고 2D 버튼은 그대로다. 브라우저 검사는 실제 시간(`wait(ms)`)으로 물리 결과를 기다리지 않는다. 물리 상태 조건 또는 고정 틱 재생(`playInputs`)으로 기다린다(Codex P3). `tools/augment-check.py` 카드 ID는 앞뒤가 영문·숫자가 아닐 때만 찾는다(한글 조사 O, C99Turbo X) (`tests/stage3d-3c.test.mjs`, `tests/hud3d-3c.check.mjs`, `docs/3D-MIGRATION.md` 22절).
- 3D 화면은 그리기 전용이다. 경기 계산(`js/sim/`)·입력·난수 순서를 바꾸지 않는다. 평면 좌표 (x, y)를 3D (x, 0, y)에 대응시키고, 카메라는 차량 ID로 추적 대상을 찾는다 (PRD 11·14쪽).
- 한 작업이 30~60분보다 크면 검증 가능한 작은 작업으로 나누고, 첫 미완료 작업만 끝낸다.
- 온라인 구현은 8단계를 통과한 뒤 O0(무료 서버 조사와 사지방 연결 시험)부터 한다.
- 게임 물리는 1단계부터, 서버는 O0 이후에 만든다.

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

## 검사 명령 (개발용, 게임 실행에는 필요 없음)
| 명령 | 내용 |
|---|---|
| `npm test` | 단위·정적 검사. Node 22 이상, 설치할 것 없음 |
| `npm run test:browser` | Chromium 브라우저 검사 (0단계 입력 확인 `?check=input` + 단독 주행 `?solo=1` + 8대 경기·출발 신호 + 3D-0 직선 시험 `?view=3d&scene=straight` + 휴대폰 크기 3D·2D 배치 + 3D-1 하버 링 `?view=3d`, 결승선·거리판 포함 + 3D-2 차량·T-Cam `?view=3d&cam=tcam` + 3D-2 실제 주행 `?view=3d&drive=1`, 화면 손실·초기화 실패 포함 + 3D-3a 콕핏 `?view=3d&drive=1&cam=cockpit` + 3D-3b 핸들·계기판 + 3D-3c HUD·입력·전환 통합 `hud3d-3c`). **반드시 순차 실행한다** (병렬로 돌리면 실제 시간에 기대는 30FPS·0.8초 검사가 CPU 부족으로 가끔 실패할 수 있다). playwright가 있는 환경에서 실행. 이 환경의 WebGL은 SwiftShader(소프트웨어)라 FPS는 실기기 성능이 아니다 |
| `node tools/measure.mjs` | 가속·제동·최고속도·잔디 수치와 하버 링 길이·자동 운전 랩 시간 출력 |
| `node tools/curb-layout.mjs` | 하버 링 연석 배치도를 `docs/images/3d-1-curb-layout.png`로 다시 그림 (playwright 필요) |
| `npm run check:prd` | PDF(v1.7)와 docs/PRD.md 대조. poppler-utils의 pdftotext가 필요함. `npm run check:prd:old`는 보존한 v1.6·v1.4·v1.3 대조 |
| `npm run check:augments` | AUGMENTS.md·SYNERGIES.md·PRD 6쪽의 카드 60종(20·22·18), 진화 10종, 시너지 10·15·8과 참조 ID 검사 (`tools/augment-check.py`) |
| `npm run serve` | http://localhost:8123/Augment-gp/ 로 하위 경로 실행 (기본 = 8대 경기, `?solo=1` = 1단계 단독 주행, `?check=input` = 0단계 입력 확인 화면, `?view=3d` = 3D-1 하버 링 시험(도로·경계선·연석·결승선·제동 거리판), `?view=3d&cam=tcam` = 3D-2 차량·T-Cam 시험(순회), `?view=3d&drive=1` = 3D-2 실제 주행·T-Cam 시험(C 키로 콕핏), `?view=3d&drive=1&cam=cockpit` = 콕핏(3D-3b 핸들·계기판 포함)으로 주행 시작, `?view=3d&scene=straight` = 3D-0 직선 호환성 시험) |

Chromium 검사는 iPad Safari 실기기 검사를 대신하지 않는다. Chromium 모바일 에뮬레이션은 iPhone Safari·Android 실기기 결과가 아니다.

## 화면 크기 (제안)
- 짧은 변 600px 미만을 작은 화면(휴대폰)으로 본다: `js/render/layout.js` `isCompactScreen` 과 CSS `@media (max-width: 599px), (max-height: 599px)` 가 같은 기준이다. iPad·PC 배치는 이 기준 밖이라 바뀌지 않는다.
- 작은 화면 중 세로 320px 미만(예: 667×280)은 '낮은 화면'(`isLowScreen`)이다. 기록 상자 아래 작은 글씨 줄을 상자 안 한 줄로 줄이고 출발 신호 상자를 낮게 그린다. 속도·랩·출발 신호는 그대로 보인다.
- 스크롤이 필요한 창(⚙ 조절 패널, 기록 표 등)에는 `data-scroll`을 붙인다. 전역 터치 차단(`js/input/dom-bindings.js`)의 예외가 된다. 조절 패널 안 버튼은 `touch-action: pan-y`로 위아래 밀기를 스크롤에 넘긴다. 주행 조작 버튼은 `touch-action: none` 그대로 둔다.
- 휴대폰은 PRD 공식 대상 기기가 아니다. 배치 보완만 하고 대상 기기 목록은 바꾸지 않는다.
