# Driving Academy visual overhaul (검수 후보)

기준: 공식 main `377bdba`, #145 `5b39fcf` (기존 판정 보완 포함). #143 → #144 → #145 위에 별도 작업 브랜치. 공식 배포나 병합은 하지 않는다.

## 레퍼런스 구현
- 기준 1280×720. 메뉴는 실제 AG07 차량 메시를 사용해 별도 Blender 장면을 만든 차고 배경, 어두운 그래디언트, 공식 로고, 분할된 8칸 라이선스(건너뛰기 제외), 두 페이지의 2×2 강의 카드와 실제 링크/진행 상태를 사용한다. 이미지에 UI를 합성하지 않고 실제 HTML/CSS 요소를 렌더한다. 여덟 썸네일은 별도 로컬 WebP이며, 제작 원본은 `tools/academy-art/`의 재현 가능한 Blender 스크립트다.
- 기존 8강의 ID/순서/저장 키는 유지. 전체 8강이 실제로 완료된 경우에만 라이선스 발급. 8강만 완료하거나 건너뛰는 것은 라이선스 획득으로 표시하지 않는다.
- 실제 교육 주행에서만 새 HUD 스타일을 적용한다. 상단 로고/실시간 한국어·영문 안내/카메라·일시정지·재시작·사운드, 오른쪽 목표/실제 진행률, 하단 공식 속도계·기존 페달·기존 포인터 입력을 사용한다. 일반 경기나 온라인에 교육 CSS/가이드가 설치되지 않는다.
- 1강은 사용자가 요청한 실제 정지 구역과 일치하도록 Harbor 공식 중심선 250–340m, 15m 폭의 노면 구간을 지정했다. 단순 0.9m/s 미만 정차만 인정하던 기존 판정을 보완하여 구간 안 실제 노면과 전체 속도를 검사한다. 범위는 교육 전용 **제안값**이며 물리나 정규 경기 규칙은 바뀌지 않는다. 실제 거리/구역 진입 여부를 HUD에 표시한다. 3강 제동/정점/탈출 판정은 기존 범위(730–915/980–1035/1050–1170m)를 유지하고 그 좌표를 가이드와 공유한다.
- 월드 가이드: Three.js 트랙 아크 좌표의 노면 화살표, 제동 색 변화와 구역 경계, 도로 표기와 콘·거리 표지·배너. 4강은 추월 및 양보의 안전 측방 유도, 5/6/7강 실제 카드/진화/시너지/수리 연결, 8강은 정규 경기 화면과 최소 코치만 유지. 오브젝트는 시각화 전용, 충돌 모델과 AI에 전달되지 않는다.

## 차이점과 한계
첨부 레퍼런스와 구도·배치·크기·글자 위계·청록색/유리 패널을 정밀 비교하되, 레퍼런스에만 있던 가짜 0.25초 반응 조건, 80% 라인 일치 판정, RPM/기어/저장 코드 버튼, 임의 점수를 넣지 않았다. 실제 AG07 Harbor 및 게임 내 콕핏/카메라는 바꾸지 않았으므로 환경 건물, 경기장 원근, 핸들과 장갑, 차량 모델의 디테일은 레퍼런스의 콘셉트 이미지와 다르다. 실제 속도와 교육 상태에 따라 색과 표시가 다르며, 레퍼런스 자체의 배경 사용·투명 버튼 합성은 하지 않았다.

## 재현 명령
```sh
node --test tests/academy-driving.test.mjs tests/academy-storage.test.mjs tests/academy-road-guides.test.mjs tests/single-rule-stack.test.mjs
node tests/academy-ui.check.mjs
node tests/academy-drive-ui.check.mjs
node --test --test-concurrency=2 tests/*.test.mjs
node tools/serve.mjs 8123
# /Augment-gp/academy.html 로 시작
```
브라우저 전용 검사 환경의 Playwright/Chromium은 개발 QA에만 사용. 실제 사용자는 설치·빌드가 필요 없다.

## 시각 비교 기준 (1280×720, Chromium 실제 요소)
- 레퍼런스는 1536×864에서 1280×720으로 환산해 비교했다. 메뉴 첫 카드 제안 x32/y367, 600×128, 실제 x32/y365, 600×129. 썸네일 약 166×100. 우측 진행 패널과 메뉴 바도 같은 그리드에 맞춘다.
- 주행 목표 패널은 약 x1023/y98·230px 폭, 좌측 조향 버튼은 약 x38/x204, 하단 속도 박스는 중앙 정렬. 원본 AG07 화면의 실제 주행에 적용했다.
- 레퍼런스는 제동 구역 120m 및 133km/h인 예시로 보이지만 그 값을 강제로 재현하지 않았다. 실제 물리에서 거리/속도/화살표 색이 변하는 장면을 여러 위치에서 캡처했다.

## 직접 실행한 검사
- #145 시작 기준 유효성: 아카데미 엔진·저장·혼합 체크포인트 29/29. 최종 해당 세 그룹 및 월드 가이드·정적 검사 42/42. 1강은 구역 전 정차 실패/같은 고정 좌표 안 정차 성공/구역을 지나면 재도전, 4강 무입력·1틱 입력의 부당 수료 거부 재검증. 기존 판정은 유지하고 4강 최초에 가속 페달을 실제 필요 입력으로 강조한다.
- 전체 Node 최종 실행 1093/1099. 기존 #145의 1087/1093과 동일한 6개 정적 구조 단언 실패, 신규 테스트 6개 통과(새 실패 0). 자세한 기존 실패는 [STATIC-ASSERTIONS-6](STATIC-ASSERTIONS-6.md).
- Chromium 사용 화면 667×320, 844×390, 1194×834, 1280×720, 1366×768. 메뉴 두 페이지·이미지 8종·실제 저장/건너뛰기/라이선스·구버전 HTML·복수 탭 확인. 실제 3D 주행에서 터치/키/취소/회전/카메라/정지 구역/정상 스타트/4강 실패와 실제 추월·양보/증강 리롤·선택·효과/진화·시너지/수리/실제 1랩 졸업(스크립트 운전 대행)과 공식 저장 불변 확인. 초보자의 실제 전체 연속 수료 시간이나 실기기 조작은 별도 검증한다.
- 실제 동일 자세 Chromium WebGL 비교: L1 219→224 draw calls, 324,603→333,563 triangles (+8,960, +2.76%); L3 219→224, 324,607→327,127 (+2,520). L8 및 일반 경기 219→219, 삼각형 동일, 일반 경기 교육 가이드 모듈 다운로드 0. 가이드 아틀라스 1024² 1개(이론상 RGBA8+밉 5.33MiB, 실제 GPU 점유 측정 아님), 콘 한 번의 인스턴싱, 후처리 추가 패스 0. 메뉴 배경/8 썸네일 WebP 합계 161,580B, 3D 메뉴 배경용 WebGL 렌더러 없음. 지속 iOS FPS·실제 GPU 메모리·사용자 눈높이의 디자인 일치도는 미검증.

## 실제 재현 캡처
- [메뉴 1페이지](evidence/academy-visual/academy-hub-1280x720-p1.jpg) / [2페이지](evidence/academy-visual/academy-hub-1280x720-p2.jpg) / [모바일 1페이지](evidence/academy-visual/academy-hub-844x390-p1.jpg)
- [1강 가속](evidence/academy-visual/lesson01-accelerate-1280.jpg) / [133km/h 제동 전 색 전환](evidence/academy-visual/lesson01-braking-transition-1280.jpg) / [실제 정지 구역 21m 접근](evidence/academy-visual/lesson01-braking-approach-1280.jpg) / [수료](evidence/academy-visual/lesson01-complete-1280.jpg)
- [3강 정점](evidence/academy-visual/lesson03-apex-1280.jpg) / [4강 추월](evidence/academy-visual/lesson04-pass-1280.jpg) / [블루 플래그 양보](evidence/academy-visual/lesson04-yield-1280.jpg) / [5강 실제 카드](evidence/academy-visual/lesson05-cards-1280.jpg) / [8강 졸업 경기 실제 결과](evidence/academy-visual/lesson08-final-1280.jpg)
- [원본 8종 아트 시트](evidence/academy-visual/academy-art-sheet.jpg): 차고 및 썸네일은 기존 모델의 별도 Blender 제작 컷(실제 경기 캡처와 구분). 사용자 제공 레퍼런스 자체는 공개 저장소에 포함하지 않았다.

추가 렌더 비교 재현: `node tests/academy-road-render.check.mjs`.
