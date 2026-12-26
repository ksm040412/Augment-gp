# AG07 경기 진입 로딩 화면

기준 `11b6d85`, v0.2.77. **버전과 실제 패치노트 데이터는 유지.** 3D 렌더러·차량 자산·sim·저장 구조 수정 없음. 다음 출시 문구는 PR 본문에만 적는다.

## 구현
- 메뉴의 공식 3D 링크는 클릭/탭 직후 기존 메뉴 위에 전체 화면을 놓고 원래 주소로 이동한다. 시즌은 기존 저장 성공 조건을 유지하며 저장을 확인하는 동안 같은 덮개를 사용한다. 돌아가기 후 늦게 도착한 시즌 저장 성공이 경기를 열지 않는다.
- `index.html`은 외부 CSS·모듈 전 초기 CSS와 작은 로더를 인라인 실행한다. 원래 조향/페달/정지/진단/HUD/canvas는 부모 단위로 opacity·visibility·pointer-events를 막는다. 읽기 전용 브리핑은 실제 10코스 자료 및 메뉴의 기존 팁으로 생성되며, UI 글자는 textContent로만 주입한다. 정적 shell은 DOMParser로 읽는다. 새 외부 의존성이나 이미지 파일 없음.
- `css/race-loading.css`, `js/ui/race-loading-entry.js`, `tools/race-loading-build.mjs`: 메뉴와 첫 화면 디자인을 같은 원본에서 생성. 기본 main.css는 3D에서 비동기 로드하되 장면/HUD 구성 전 성공 확인. 본문이 흰 화면이나 스타일 없는 조작부를 보여 주지 않도록 초기 네이비 배경을 사용한다.
- 실제 완료 단계 5개: 페이지 shell → 공식 track+scene module → 그래픽/스타일(기존 허용 fallback 포함) → HUD·씬 구성 및 resize → 실제 그리기 성공. 진행 바는 완료 신호만 반영한다. 모드/난이도는 진입 주소, 시즌 이어하기 표시는 체크포인트 확인/복원 결과. 첫 렌더 동안 `inputBlocked`로 물리/입력/카운트다운 정지. 그린 즉시 blocked 해제, 이전 입력 비우고 시계 epoch 재설정. 페이드는 280ms CSS 효과뿐, 물리나 입력을 지연시키지 않는다. reduced motion 즉시 제거.
- 8초 후 안내. 완료 단계, 실제 체크포인트 replay yield 및 앱 경로 내 Resource Timing 완료 응답마다 45초 무응답 감시를 갱신한다(완료 막대는 실제 단계만 표시). 숨김 탭은 감시를 멈추고 복귀 시 재설정한다. Resource Timing은 큰 단일 파일의 중간 수신량을 알 수 없으므로 45초 무응답은 오류 확정이 아닌 대기 안내(계속 기다리기 / 다시 시도 / 돌아가기)로 표시한다. 대기 중에도 입력/경기 시계는 막힌 채 로딩을 완료할 수 있다. 명시적인 실패 및 사용자 복귀·재시도에는 종전 오류/취소 경계를 유지한다.
- 외부 파일 로드 실패 시 기존 AG07 허용 축소그래픽은 그대로 유지. CSS/필수 모듈/코스 실패 시 이유와 재시도/복귀. 로딩 이미지 실패는 장식만 숨기고 경기 로드를 중단하지 않는다.

- **두 번 누르기 보호 (v0.2.94):** 출발 버튼과 '돌아가기'는 같은 자리에 있다. 로딩 화면이 처음 그려진 뒤 0.7초(`BACK_GUARD_MS`, 사용자 결정) 동안 누른 '돌아가기'만 무시한다. 메뉴 위의 로딩 화면과 페이지가 바뀐 뒤의 로딩 화면이 각각 따로 잰다. 화면이 바빠 늦게 처리돼도 실제로 누른 시각(`event.timeStamp`)으로 잰다. 오류 화면의 버튼은 막지 않는다. 검사: `tests/double-tap.check.mjs`.

## 증거
[5개 요구 해상도+세로](evidence/race-loading/layouts.jpg) · [메뉴 전환](evidence/race-loading/menu-transition.jpg) · [모듈 실패](evidence/race-loading/module-failure.jpg) · [CSS 실패](evidence/race-loading/style-failure.jpg) · [코스 실패](evidence/race-loading/course-failure.jpg) · [무응답](evidence/race-loading/timeout.jpg).
[배치 원자료](evidence/race-loading/layout.json) · [느린 네트워크 프레임 원자료](evidence/race-loading/slow-timeline.json) · [실제 시간표기 연속 캡처](evidence/race-loading/slow-sequence.jpg).

아래는 최초 PR 구현의 역사적 증거(타임아웃 UX는 후속 보완 항목 참조)이다. 초기 실제 Chromium 145 SwiftShader 검사: 667×320, 844×390, 932×430, 1194×834, 1536×864, 회전 390×844. 59px 좌우·21px 하단 **합성 CSS env 대체** (실기기 노치가 아님), 요소 잘림/겹침/스크롤 초과 0, 복귀 버튼 44px 이상. 8초 안내 및 복귀 통과. 실제 터치 메뉴에서 네이티브 이동 전에 로딩 0/5 표시, 그림/지도·길이 표시. 3초 CSS 지연·모듈 응답 8.5초 이상 보류, 실제 680 rAF에서 옛 HUD/버튼 노출 0. 100ms 간격 스크린샷 시도 25회(실제 간격 최소 143ms/중앙값 404ms/최대 10,086ms, 소프트웨어 브라우저 정체 포함; 정확한 10fps 연속 녹화 아님). 첫 실제 증강 선택 lap1, 물리 tick0, 가속 입력0. 자유주행 첫 화면 tick0, 기다림 유지. 모듈/CSS/코스 실패 오류·재시도 및 45초 무응답/늦은 응답/복귀 통과. 최종 실제 에어로 그림 및 GLB 동시 차단에서도 자유주행 원래 코스·대체 화면·tick0 통과.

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
AGP_ONLY=throttled node tests/race-loading.check.mjs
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

### #163 독립 검수 후속 — 느린 네트워크 오탐
- 원인: 단계 2에서 여러 파일을 받아도 단계 완료 전 `arm()`이 갱신되지 않았다. 동일 앱 경로에서 로더 시작 후 완료된 Resource Timing 응답을 관찰하고, 45초 감시를 다시 시작한다. 이미 완료한 단계는 그대로 유지한다.
- 단일 파일 다운로드에는 완료 이벤트가 오기 전 진행 정보를 얻을 수 없다. 45초에 [대기 안내](evidence/race-loading/wait-for-download.png)를 표시하되 로딩 상태/입력 차단을 유지한다. 다시 기다리거나 실제 파일이 완료되면 감시가 다시 진행되며, 준비 완료 시 그대로 첫 화면에 진입한다. 실제 오류는 기존 오류/재시도 흐름을 유지한다. Observer 미지원 환경도 같은 비종료 안내를 사용한다.
- Chromium 145 SwiftShader, CDP 다운로드/업로드 100,000 또는 50,000 B/s, 지연 150ms, 캐시 끔·서비스 워커 차단, 사용자 재현 주소 `?view=3d&race=1&catalog=20&track=ridge-park&dpr=1`. 두 조건 모두 실제 리지 파크 8대, 기존 비교 카탈로그 연습 모드, 첫 화면 tick 0. 오류 전환 0회. 기존 공식 증강 카탈로그에는 영향을 주지 않는다.

| 제한 | 실제 진입 | 단계 2→3 | 최장 파일 요청 | 결과 |
| --- | ---: | ---: | ---: | --- |
| [100 KB/s](evidence/race-loading/throttled-100kb.json) | 112.7s | 65.6s | 58.0s | 감시 오탐 없음 |
| [50 KB/s](evidence/race-loading/throttled-50kb.json) | 201.4s | 128.3s | 115.0s | 157.6s에 안내, 190.0s 실제 응답 시 단계 2로 자동 복귀·최종 진입 |

- 두 시험 모두 Resource Timing 149개, 총 전송량 9,585,745B. 첫 시험의 잘못된 단언(비하버 `catalog=20` 연습 모드에서 증강 선택 1랩이 떠야 한다고 가정)을 실제 기존 경로의 8대/연습/선택 없음 조건으로 수정한 후 두 속도 연속 PASS. 런타임 변경 없이 검사만 바로잡았다.
- 완전 무응답 실제 45초 경계: 같은 단계에서 실제 파일 수신 후 재측정(기존 타이머라면 이미 실패했을 시점에도 로딩 유지), 대기 안내·계속 기다리기·다음 45초 안내·늦은 모듈 자동 준비·tick0, 별도 무응답에서 돌아가기 후 늦은 요청 진입 방지 모두 PASS. 필수 모듈/스타일/코스 오류/재시도도 유지.
- 최종 `npm test` 1194/1194, `app:pack` 및 `app:check` PASS(374개, 24,817,223B, revision `89485e1019c95405`). 실제 iOS Safari 미검증.
- 브라우저 전체 6개 그룹 검증: 기존 `layout/slow/faults/routes/assets` 5개 그룹을 전체 명령에서 모두 통과(6화면, 느린 메뉴 진입 758 rAF 기존 HUD 노출 0, 오류/대기·복귀, 자유주행/아카데미/시즌/체크포인트, 그림/GLB fallback). 실행 중 발견한 비교 카탈로그 단언 오류를 고친 `AGP_ONLY=throttled`는 별도로 100/50 KB/s 연속 PASS(종료 0). 기존 전체 프로세스는 5개 그룹 통과 후 이전 단언이 있는 중복 속도 시험 구간에서 중지(종료 130); 단일 명령 최종 종료 0으로 보고하지 않는다. 모든 그룹의 런타임은 동일하며 최종 브라우저 시험 소스의 나머지 그룹은 변경하지 않았다.
