# 야간 작업 P0 · 3D 입력 안정성 독립 검증

- 기준: 공식 main `8cb161d2657142e5f1cb529305c0f8dd2b48f2a7` (PR #97 병합). 기본 AG07 하버 링 실제 경기, 콕핏 667×320, Chromium 138.0.7204.0. CDP/Playwright 입력 자체는 브라우저가 만든 `isTrusted` 이벤트지만 물리 기기가 아니다.
- `Page.setWebLifecycleState` frozen→active: 좌 조향+브레이크 입력/활성 포인터 2개가 전후 동일(`-1 / 0 / 1`), 시뮬레이션 383틱 그대로. 이벤트 계측에 `visibilitychange`, `blur`, `pagehide`, DOM `freeze`/`resume` 모두 0건. 이는 해당 CDP 동작을 재현한 것이지 앱 전환 결함을 재현한 것이 아니다. 손을 떼는 실제 입력 이벤트 뒤에는 두 입력이 정상 해제됐다.
- 신뢰 `blur` 별도 확인: 실제 클릭으로 같은 페이지 내 프레임에 브라우징 포커스가 넘어가며 경기 window가 native `blur` 수신. held 조향/브레이크와 활성 포인터 0으로 초기화, 반복 키는 새 입력이 되지 않음. 실제 현재 탭에서 서킷 목록으로 이동하여 native `pagehide` 및 `visibilitychange:hidden` 모두 별도 관찰(387틱, 이미 모든 입력·포인터 0). 이 환경 전환은 BFCache가 아닌 페이지 이탈(`persisted=false`).
- 같은 Chromium의 두 탭 전환/복귀는 문서가 계속 visible/포커스 true였고 native 이벤트를 내지 않아 실제 배경 탭 왕복으로 인정하지 않았다. 물리 iPhone/iPad Safari의 앱 전환·복귀, 실제 배경 탭과 BFCache 복귀, 운영체제 회전은 실기기에서 확인할 필요가 있다.
- 브라우저 검사: 10개 확인, 위 두 번째 탭 케이스는 1개 미검증으로 따로 집계. 조향+가속/제동, 영역 밖 해제·부분 해제·취소, `gotpointercapture` 뒤 실제 `lostpointercapture` 단독 해제, 세로 전환 및 일시정지 수동 재개, 두 번째 손가락으로 메뉴 진입, 실제 키 반복/새 재입력, 자동 가속+수동 제동 우선, 실제 WebGL 손실/회복과 재개, 공식 체크포인트 랩3 선택 및 정확한 2→1→GO에서 새 유지 입력만 적용, 위 실제 blur/페이지 이탈.
- 테스트용 가상 프레임과 소프트웨어 렌더 건너뛰기는 경기 틱을 생략하지 않는다. 랩3 경계에서는 플레이어만 유효 결승선 직전 배치한 집중 시험이며 자연 주행 완주 또는 FPS 시험으로 계산하지 않는다.
- 관련 Node 검사 58/58. `node --test tests/input.test.mjs tests/click-source.test.mjs tests/stage3-3b.test.mjs tests/stage3-3c.test.mjs tests/stage3d-3b.test.mjs tests/stage3d-3c.test.mjs`. 브라우저 검사: 기존 Playwright 환경에서 `AGP_CHROMIUM=/path/to/chromium node tests/nightly-p0-input.check.mjs` (기본 Playwright Chromium을 쓰려면 환경 변수 생략).
- 공식 코드 변경 없음. 관찰된 시뮬레이션 조건만으로 입력 구조를 변경하지 않는다. 사용자 확인 시 실제 기기에서 조향+브레이크를 누르고 앱을 바꿔 복귀한 후, 새 조작을 하기까지 고착이 없는지 확인하고 증강 2초 준비·일시정지·회전과 조합을 우선 점검한다.
