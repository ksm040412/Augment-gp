# AG07 경기 진입 로딩 화면

기준 `11b6d85`, v0.2.77. **버전과 실제 패치노트 데이터는 유지.** 3D 렌더러·차량 자산·sim·저장 구조 수정 없음. 다음 출시 문구는 PR 본문에만 적는다.

## 구현
- 메뉴의 공식 3D 링크는 클릭/탭 직후 기존 메뉴 위에 전체 화면을 놓고 원래 주소로 이동한다. 시즌은 기존 저장 성공 조건을 유지하며 저장을 확인하는 동안 같은 덮개를 사용한다. 돌아가기 후 늦게 도착한 시즌 저장 성공이 경기를 열지 않는다.
- `index.html`은 외부 CSS·모듈 전 초기 CSS와 작은 로더를 인라인 실행한다. 원래 조향/페달/정지/진단/HUD/canvas는 부모 단위로 opacity·visibility·pointer-events를 막는다. 읽기 전용 브리핑은 실제 10코스 자료 및 메뉴의 기존 팁으로 생성되며, UI 글자는 textContent로만 주입한다. 정적 shell은 DOMParser로 읽는다. 새 외부 의존성이나 이미지 파일 없음.
- `css/race-loading.css`, `js/ui/race-loading-entry.js`, `tools/race-loading-build.mjs`: 메뉴와 첫 화면 디자인을 같은 원본에서 생성. 기본 main.css는 3D에서 비동기 로드하되 장면/HUD 구성 전 성공 확인. 본문이 흰 화면이나 스타일 없는 조작부를 보여 주지 않도록 초기 네이비 배경을 사용한다.
- 실제 완료 단계 5개: 페이지 shell → 공식 track+scene module → 그래픽/스타일(기존 허용 fallback 포함) → HUD·씬 구성 및 resize → 실제 그리기 성공. 진행 바는 완료 신호만 반영한다. 모드/난이도는 진입 주소, 시즌 이어하기 표시는 체크포인트 확인/복원 결과. 첫 렌더 동안 `inputBlocked`로 물리/입력/카운트다운 정지. 그린 즉시 blocked 해제, 이전 입력 비우고 시계 epoch 재설정. 페이드는 280ms CSS 효과뿐, 물리나 입력을 지연시키지 않는다. reduced motion 즉시 제거.
- 8초 후 안내, 45초 동안 완료 단계/검증 실제 작업 진행이 없는 foreground 무응답 시 오류. 숨김 탭은 응답 제한을 멈추고 복귀 시 재설정. 체크포인트 복원은 실제 replay yield마다 응답을 확인하되 완료 막대를 앞당기지 않는다. 오류 화면에서 기존 원인·재시도·복귀 경로와 체크포인트 초기화 확인을 그대로 제공, 늦은 모듈은 경기를 시작하지 못함.
- 외부 파일 로드 실패 시 기존 AG07 허용 축소그래픽은 그대로 유지. CSS/필수 모듈/코스 실패 시 이유와 재시도/복귀. 로딩 이미지 실패는 장식만 숨기고 경기 로드를 중단하지 않는다.

## 증거
[5개 요구 해상도+세로](evidence/race-loading/layouts.jpg) · [메뉴 전환](evidence/race-loading/menu-transition.jpg) · [모듈 실패](evidence/race-loading/module-failure.jpg) · [CSS 실패](evidence/race-loading/style-failure.jpg) · [코스 실패](evidence/race-loading/course-failure.jpg) · [무응답](evidence/race-loading/timeout.jpg).
[배치 원자료](evidence/race-loading/layout.json) · [느린 네트워크 프레임 원자료](evidence/race-loading/slow-timeline.json) · [실제 시간표기 연속 캡처](evidence/race-loading/slow-sequence.jpg).

초기 실제 Chromium 145 SwiftShader 검사: 667×320, 844×390, 932×430, 1194×834, 1536×864, 회전 390×844. 59px 좌우·21px 하단 **합성 CSS env 대체** (실기기 노치가 아님), 요소 잘림/겹침/스크롤 초과 0, 복귀 버튼 44px 이상. 8초 안내 및 복귀 통과. 실제 터치 메뉴에서 네이티브 이동 전에 로딩 0/5 표시, 그림/지도·길이 표시. 3초 CSS 지연·모듈 응답 8.5초 이상 보류, 실제 680 rAF에서 옛 HUD/버튼 노출 0. 100ms 간격 스크린샷 시도 25회(실제 간격 최소 143ms/중앙값 404ms/최대 10,086ms, 소프트웨어 브라우저 정체 포함; 정확한 10fps 연속 녹화 아님). 첫 실제 증강 선택 lap1, 물리 tick0, 가속 입력0. 자유주행 첫 화면 tick0, 기다림 유지. 모듈/CSS/코스 실패 오류·재시도 및 45초 무응답/늦은 응답/복귀 통과. 최종 실제 에어로 그림 및 GLB 동시 차단에서도 자유주행 원래 코스·대체 화면·tick0 통과.

## 재현
```sh
node tools/race-loading-build.mjs --check
npm run app:pack
npm run app:check
npm test
node tests/race-loading.check.mjs
AGP_ONLY=layout node tests/race-loading.check.mjs
AGP_ONLY=slow node tests/race-loading.check.mjs
AGP_ONLY=faults node tests/race-loading.check.mjs
AGP_ONLY=routes node tests/race-loading.check.mjs
AGP_ONLY=routes AGP_ROUTE_ONLY=season node tests/race-loading.check.mjs
AGP_ONLY=assets node tests/race-loading.check.mjs
node tests/race3d.check.mjs
AGP_ONLY=courses node tests/app-offline.check.mjs
node tests/academy-ui.check.mjs
```
별도 브라우저 / 실기기 Safari 확인 필요. 버전 및 출시 데이터 수정 금지, 공식 병합 및 배포 금지.

### 회귀 검사 기록
- 첫 전체 Node 1191/1192: 기존 `innerHTML` 금지 구조 단언 1개 실패. 고정 shell을 DOMParser + importNode로 변경(모든 동적 값은 textContent 유지), 해당 검사 및 정적/패키지/신규 집중 재검사 통과. 최종 전체 `npm test` **1194/1194 통과**, 실패 0.
- 원본 race3d 실제 Chromium 151에서 8대 진입·제어권/AI 설정·8대 렌더 3개 단언 통과. 이후 대량의 실제 그리기 검사 소프트웨어 부하로 중지(전체 통과 아님, 검사는 변경 없음).
- app-offline courses 처음 2회 다운로드 시점 시간 초과(374/374 및 330/374; 브라우저 동시 부하, 원인 확정 아님). 동일 원본 명령 최종 재시험 **PASS**: 서버 종료/브라우저 재시작 후 10코스와 자유주행 2코스, 실제 요청 205개 전부 캐시 목록 안. app:pack/check 및 모든 앱 목록 포함 검사 통과.
- 실제 자유주행 및 아카데미 2강 진입·회전·탭 복귀 tick0 확인. 시즌 실제 진입과 기존 시즌 state 동일, 초기 tick0 통과. 실제 pre-grid 체크포인트를 시즌 메뉴 → 이어하기 → 1전 경기 소개 → 경기 이어하기로 복원, 기존 저장 원문·tick 0 유지 통과.

- 오프라인 패키지 374개, 24,812,049B (기준 24,749,313B 대비 +62,736B), rev `bd54951319bfd3cf` (버전 문자열은 0.2.77 유지).

- 아카데미 원본 메뉴 검사: 첫 시도 reload load-event 시간초과. 다른 검사가 끝난 뒤 원본 명령 단독 재실행 **5/5 PASS** (667×320, 844×390, 1194×834, 1280×720, 1366×768), 수업 8개 동선·교육 HUD fixture·졸업 이동·저장과 다중 창 유지. 실제 아카데미 2강 진입/회전/탭 복귀 및 아카데미 Node 통과. 전체 교육 실제 완주 브라우저 매트릭스 미실행.
- 최종 재검사 중 일부 화면 캡처는 소프트웨어 브라우저 정체로 screenshot 제한시간에 걸리거나 중지되었다. 앞서 성공한 6해상도·680 실제 rAF 결과를 사용했으며 실기기 100ms 캡처 및 성능을 주장하지 않는다.
